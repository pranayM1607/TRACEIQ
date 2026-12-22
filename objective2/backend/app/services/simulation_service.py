import hashlib
from typing import List, Dict, Any, Set, Tuple, Optional

from ..models.schemas import (
    ALLOWED_CHANGE_ACTIONS,
    SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE,
    ArchitectureModel,
    ArchitectureEntity,
    ArchitectureRelationship,
    ArchitectureStats,
    Objective2AnalysisResult,
    ProposedChange,
    DimensionDeltaItem,
    ModeledRiskFactorItem,
    SequentialSimulationStep,
    ChangeStoryStep,
    ChangeSimulationResult,
)
from .pipeline_service import AnalysisPipeline
from .unified_risk_engine import UnifiedRiskEngine, round_half_up, classify_risk_level
from .graph_projection_service import GraphProjectionService


class SimulationValidationError(ValueError):
    """Raised when an Objective 3 mutation batch fails atomic pre/step validation."""


def _sha256_prefix(seed: str, length: int = 8) -> str:
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()[:length]


def _deterministic_sim_id(prefix: str, step_index: int, seed: str) -> str:
    return f"{prefix}-{step_index}-{_sha256_prefix(f'{prefix}|{step_index}|{seed}', 8)}"


def recalculate_architecture_stats(
    entities: List[ArchitectureEntity],
    relationships: List[ArchitectureRelationship],
) -> ArchitectureStats:
    return ArchitectureStats(
        services=sum(1 for e in entities if e.type in ("Service", "Application")),
        apis=sum(1 for e in entities if e.type == "API"),
        databases=sum(1 for e in entities if e.type in ("Database", "Queue")),
        modules=sum(1 for e in entities if e.type in ("Module", "Package")),
        libraries=sum(1 for e in entities if e.type == "Library"),
        externalSystems=sum(1 for e in entities if e.type == "External System"),
        totalEntities=len(entities),
        totalRelationships=len(relationships),
        detectedCount=sum(1 for e in entities if e.source == "Detected"),
        userProvidedCount=sum(1 for e in entities if e.source == "User-provided"),
    )


def _normalize_change_item(raw_change: Any, step_index: int) -> ProposedChange:
    if isinstance(raw_change, ProposedChange):
        return raw_change
    if isinstance(raw_change, dict):
        if "action" not in raw_change or not isinstance(raw_change.get("action"), str):
            raise SimulationValidationError(
                f"Step {step_index}: Malformed mutation payload: 'action' string is required."
            )
        try:
            return ProposedChange(**raw_change)
        except Exception as exc:
            raise SimulationValidationError(
                f"Step {step_index}: Malformed mutation payload ({exc})."
            ) from exc
    raise SimulationValidationError(
        f"Step {step_index}: Malformed mutation payload: expected object or ProposedChange."
    )


def _coerce_entity(raw_comp: Any, step_index: int, system_name: str) -> ArchitectureEntity:
    if isinstance(raw_comp, ArchitectureEntity):
        comp_dict = raw_comp.model_dump()
    elif isinstance(raw_comp, dict):
        comp_dict = dict(raw_comp)
    else:
        raise SimulationValidationError(
            f"Step {step_index}: Malformed add_component payload: 'component' object is required."
        )

    name = comp_dict.get("name")
    comp_type = comp_dict.get("type")
    if not isinstance(name, str) or not name.strip():
        raise SimulationValidationError(
            f"Step {step_index}: Malformed add_component payload: non-empty component 'name' is required."
        )
    if not isinstance(comp_type, str) or not comp_type.strip():
        raise SimulationValidationError(
            f"Step {step_index}: Malformed add_component payload: non-empty component 'type' is required."
        )

    raw_id = comp_dict.get("id")
    if raw_id is not None and not isinstance(raw_id, str):
        raise SimulationValidationError(
            f"Step {step_index}: Malformed add_component payload: component 'id' must be a string."
        )
    comp_id = raw_id.strip() if isinstance(raw_id, str) and raw_id.strip() else _deterministic_sim_id(
        "sim-comp",
        step_index,
        f"{system_name}|{name.strip()}|{comp_type.strip()}",
    )

    comp_dict["id"] = comp_id
    comp_dict["name"] = name.strip()
    comp_dict["type"] = comp_type.strip()
    if not comp_dict.get("technology"):
        comp_dict["technology"] = "Generic"
    if not comp_dict.get("source"):
        comp_dict["source"] = "User-provided"

    try:
        return ArchitectureEntity(**comp_dict)
    except Exception as exc:
        raise SimulationValidationError(
            f"Step {step_index}: Malformed component fields ({exc})."
        ) from exc


def _coerce_relationship(raw_rel: Any, step_index: int) -> ArchitectureRelationship:
    if isinstance(raw_rel, ArchitectureRelationship):
        rel_dict = raw_rel.model_dump()
    elif isinstance(raw_rel, dict):
        rel_dict = dict(raw_rel)
    else:
        raise SimulationValidationError(
            f"Step {step_index}: Malformed add_dependency payload: 'relationship' object is required."
        )

    src = rel_dict.get("source")
    tgt = rel_dict.get("target")
    rtype = rel_dict.get("type")
    if not isinstance(src, str) or not src.strip():
        raise SimulationValidationError(
            f"Step {step_index}: Missing source component ID in add_dependency."
        )
    if not isinstance(tgt, str) or not tgt.strip():
        raise SimulationValidationError(
            f"Step {step_index}: Missing target component ID in add_dependency."
        )
    if not isinstance(rtype, str) or not rtype.strip():
        raise SimulationValidationError(
            f"Step {step_index}: Missing relationship 'type' in add_dependency."
        )

    raw_id = rel_dict.get("id")
    if raw_id is not None and not isinstance(raw_id, str):
        raise SimulationValidationError(
            f"Step {step_index}: Malformed add_dependency payload: relationship 'id' must be a string."
        )
    proto = rel_dict.get("protocol") or ""
    rel_id = raw_id.strip() if isinstance(raw_id, str) and raw_id.strip() else _deterministic_sim_id(
        "sim-rel",
        step_index,
        f"{src.strip()}|{tgt.strip()}|{rtype.strip()}|{proto}",
    )

    rel_dict["id"] = rel_id
    rel_dict["source"] = src.strip()
    rel_dict["target"] = tgt.strip()
    rel_dict["type"] = rtype.strip()

    try:
        return ArchitectureRelationship(**rel_dict)
    except Exception as exc:
        raise SimulationValidationError(
            f"Step {step_index}: Malformed relationship fields ({exc})."
        ) from exc


def _extract_dimension_map(analysis: Objective2AnalysisResult) -> Dict[str, Tuple[str, float]]:
    out: Dict[str, Tuple[str, float]] = {}
    if analysis.system_risk:
        for d in analysis.system_risk.dimensions:
            out[d.key] = (d.label, float(d.weighted_score))
    return out


def _compute_step_dimension_changes(
    prev_dims: Dict[str, Tuple[str, float]],
    curr_dims: Dict[str, Tuple[str, float]],
) -> List[DimensionDeltaItem]:
    changes: List[DimensionDeltaItem] = []
    for key, (name, curr_raw) in curr_dims.items():
        prev_val = round_half_up(prev_dims.get(key, (name, 0.0))[1], 2)
        curr_val = round_half_up(curr_raw, 2)
        delta = round_half_up(curr_val - prev_val, 1)
        if abs(delta) >= 0.05:
            changes.append(
                DimensionDeltaItem(
                    key=key,
                    name=name,
                    previous_score=prev_val,
                    current_score=curr_val,
                    delta=delta,
                )
            )
    return changes


def _build_step_factor_and_explanation(
    step_index: int,
    action: str,
    affected_target: str,
    prev_score: float,
    curr_score: float,
    step_delta: float,
    dim_changes: List[DimensionDeltaItem],
    step_broken: List[Dict[str, str]],
) -> Tuple[str, str]:
    action_labels = {
        "add_component": "Add Component",
        "remove_component": "Remove Component",
        "add_dependency": "Add Dependency",
        "remove_dependency": "Remove Dependency",
    }
    action_label = action_labels.get(action, action)

    def _dim_tag(dim: DimensionDeltaItem) -> str:
        if dim.key == "coupling":
            return "Increased Dependency Coupling" if dim.delta > 0 else "Reduced Dependency Coupling"
        if dim.key == "spof":
            return "SPOF Exposure Increased" if dim.delta > 0 else "SPOF Exposure Reduced"
        if dim.key == "cycles":
            return "Cycle Risk Increased" if dim.delta > 0 else "Cycle Risk Resolved"
        if dim.key == "external_exposure":
            return "External Exposure Added" if dim.delta > 0 else "External Exposure Reduced"
        if dim.key == "criticality":
            return "Centrality Concentration Increased" if dim.delta > 0 else "Centrality Concentration Reduced"
        if dim.key == "depth_propagation":
            return "Dependency Depth Increased" if dim.delta > 0 else "Dependency Depth Reduced"
        if dim.key == "broken_fragile":
            return "Broken/Fragile Dependency Risk Increased" if dim.delta > 0 else "Broken/Fragile Dependency Risk Reduced"
        return dim.name

    ranked_dims = sorted(dim_changes, key=lambda d: (-abs(d.delta), d.key))
    tags: List[str] = []
    if step_broken and step_delta > 0:
        tags.append("Broken Required Dependency Detected")
    for d in ranked_dims[:2]:
        tag = _dim_tag(d)
        if tag not in tags:
            tags.append(tag)
    coupling_dim = next((d for d in ranked_dims if d.key == "coupling"), None)
    if coupling_dim and _dim_tag(coupling_dim) not in tags:
        tags.append(_dim_tag(coupling_dim))

    driver_tag = " & ".join(tags) if tags else "No Net Dimension Shift"

    factor = f"Step {step_index}: {action_label} — {driver_tag}"

    if dim_changes:
        dim_summary = ", ".join(f"{d.name} ({d.delta:+.1f} pts)" for d in dim_changes)
    else:
        dim_summary = "no measurable shift across canonical dimensions"

    if action == "remove_dependency":
        modeled_action_note = f"Modeled decoupling of {affected_target}"
    elif action == "remove_component":
        modeled_action_note = f"Modeled decommissioning of {affected_target}"
    elif action == "add_dependency":
        modeled_action_note = f"Modeled new dependency {affected_target}"
    else:
        modeled_action_note = f"Modeled addition of {affected_target}"

    if step_broken:
        broken_str = ", ".join(
            f'"{b["callerName"]}" missing "{b["missingTargetName"]}"' for b in step_broken
        )
        explanation = (
            f"{modeled_action_note} shifted canonical Objective 2 risk from {prev_score:.1f} to {curr_score:.1f} "
            f"({step_delta:+.1f} pts); {dim_summary}. Caller-breakage exposure alert (tracked separately): {broken_str}."
        )
    else:
        explanation = (
            f"{modeled_action_note} shifted canonical Objective 2 risk from {prev_score:.1f} to {curr_score:.1f} "
            f"({step_delta:+.1f} pts); primary modeled shifts: {dim_summary}."
        )

    return factor, explanation


class SimulationService:
    @classmethod
    def calculate_deterministic_risk_score(cls, analysis: Objective2AnalysisResult) -> float:
        """
        Returns the canonical 7-dimension composite structural risk score (0 - 100)
        computed from UnifiedRiskEngine (matching TypeScript Objective2AnalysisEngine).
        """
        if analysis.system_risk is not None:
            return analysis.system_risk.score
        return UnifiedRiskEngine.compute_unified_risk(analysis, analysis.architecture).score

    @classmethod
    def simulate_change(
        cls,
        current_architecture: ArchitectureModel,
        changes: Any,
        project_id: str = "sim-project",
    ) -> ChangeSimulationResult:
        """
        Executes a sequential, deterministic Objective 3 hypothetical change simulation:
        1. Validates mutation list atomically (HTTP 400 / SimulationValidationError on invalid input).
        2. Handles empty mutation list as a zero-delta no-op without duplicate risk evaluations.
        3. Applies each mutation sequentially onto an isolated deep clone M_i.
        4. Recalculates M_i.stats and evaluates canonical Objective 2 risk at each step M_1..M_n.
        5. Computes sequential modeled risk deltas Delta_R_i = R(M_i) - R(M_{i-1}) reconciling
           exactly to Delta_R_total = R(M_n) - R(M_0).
        GUARANTEE: current_architecture and all stored snapshots are NEVER mutated.
        """
        if current_architecture is None or not isinstance(current_architecture.entities, list):
            raise SimulationValidationError("Current architecture must provide a valid entities list.")
        if not isinstance(changes, list):
            raise SimulationValidationError("Proposed changes must be a list of mutation objects.")

        # Normalize & validate structure before execution
        normalized_changes: List[ProposedChange] = [
            _normalize_change_item(raw_c, idx + 1) for idx, raw_c in enumerate(changes)
        ]

        # Baseline deep-isolated evaluation M_0 (computed once)
        baseline_copy = current_architecture.model_copy(deep=True)
        current_analysis = AnalysisPipeline.execute_analysis(
            baseline_copy, project_id=f"{project_id}-baseline"
        )
        if current_analysis.system_risk is None:
            current_analysis.system_risk = UnifiedRiskEngine.compute_unified_risk(
                current_analysis, baseline_copy
            )

        r0 = round_half_up(current_analysis.system_risk.score, 1)
        sev0 = current_analysis.system_risk.risk_level

        # Decision 2: Empty mutation list is a valid no-op with zero duplicate risk evaluations
        if len(normalized_changes) == 0:
            hypo_noop = current_architecture.model_copy(deep=True)
            hypo_noop.stats = recalculate_architecture_stats(hypo_noop.entities, hypo_noop.relationships)
            hypo_analysis_noop = current_analysis.model_copy(deep=True)
            noop_checks = ["No mutations staged; baseline architecture remains unchanged."]
            noop_why = "No proposed changes were provided; modeled baseline structural risk remains unchanged (0.0 pts)."
            return ChangeSimulationResult(
                current_architecture=current_architecture,
                hypothetical_architecture=hypo_noop,
                current_analysis=current_analysis,
                hypothetical_analysis=hypo_analysis_noop,
                directly_affected_nodes=[],
                indirectly_affected_nodes=[],
                propagation_paths=[],
                current_risk_score=r0,
                hypothetical_risk_score=r0,
                risk_delta=0.0,
                current_severity=sev0,
                hypothetical_severity=sev0,
                modeled_risk_ledger=[],
                causal_risk_ledger=[],
                sequential_steps=[],
                aggregate_dimension_deltas=[],
                attribution_methodology_note=SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE,
                is_order_dependent=True,
                change_story=[
                    ChangeStoryStep(
                        step=1,
                        title="No-Op Baseline Evaluation",
                        description="Zero proposed mutations staged; baseline architecture and risk score remain unchanged.",
                        category="Scope & Staging",
                    )
                ],
                broken_dependencies=[],
                caller_breakage_exposure=UnifiedRiskEngine.compute_caller_breakage_exposure(r0, r0, []),
                recommended_checks=noop_checks,
                why_risk_changed=noop_why,
                validation_status="VALID",
            )

        # Working state cloned strictly from baseline
        working = current_architecture.model_copy(deep=True)
        working_entities: List[ArchitectureEntity] = list(working.entities)
        working_relationships: List[ArchitectureRelationship] = list(working.relationships)

        entity_id_map: Dict[str, ArchitectureEntity] = {e.id: e for e in working_entities}
        rel_id_set: Set[str] = {r.id for r in working_relationships}
        baseline_entity_map: Dict[str, ArchitectureEntity] = {e.id: e for e in current_architecture.entities}
        removed_entity_ids: Set[str] = set()
        explicitly_removed_rel_ids: Set[str] = set()
        removed_entities_record: List[ArchitectureEntity] = []

        directly_affected_ids: Set[str] = set()
        directly_affected_entities: List[ArchitectureEntity] = []

        # Baseline dependency edges from M_0 for non-cumulative breakage detection
        baseline_dep_rels = [
            r for r in GraphProjectionService.get_dependency_relationships(current_architecture)
        ]

        # Pre-check & sequential application setup: build staged intermediate states M_1..M_n atomically
        staged_states: List[Dict[str, Any]] = []
        for idx, change in enumerate(normalized_changes, start=1):
            action = (change.action or "").strip()
            if action not in ALLOWED_CHANGE_ACTIONS:
                raise SimulationValidationError(
                    f"Step {idx}: Invalid mutation action '{change.action}'. Allowed actions: {', '.join(ALLOWED_CHANGE_ACTIONS)}."
                )

            affected_target = ""
            step_affected_ids: List[str] = []

            if action == "add_component":
                if change.component is None:
                    raise SimulationValidationError(
                        f"Step {idx}: Missing 'component' payload for add_component."
                    )
                comp = _coerce_entity(change.component, idx, current_architecture.systemName)
                if comp.id in entity_id_map:
                    raise SimulationValidationError(
                        f"Step {idx}: Duplicate entity ID '{comp.id}' already exists in architecture."
                    )
                working_entities.append(comp)
                entity_id_map[comp.id] = comp
                removed_entity_ids.discard(comp.id)
                directly_affected_ids.add(comp.id)
                if not any(e.id == comp.id for e in directly_affected_entities):
                    directly_affected_entities.append(comp.model_copy(deep=True))
                affected_target = f"{comp.name} ({comp.id})"
                step_affected_ids = [comp.id]

            elif action == "remove_component":
                raw_target_id = change.component_id
                if (not raw_target_id) and isinstance(change.component, ArchitectureEntity):
                    raw_target_id = change.component.id
                elif (not raw_target_id) and isinstance(change.component, dict):
                    raw_target_id = change.component.get("id")

                target_id = raw_target_id.strip() if isinstance(raw_target_id, str) else ""
                if not target_id:
                    raise SimulationValidationError(
                        f"Step {idx}: Missing component_id for remove_component."
                    )
                if target_id not in entity_id_map:
                    if target_id in removed_entity_ids:
                        raise SimulationValidationError(
                            f"Step {idx}: Component '{target_id}' was removed earlier in this batch."
                        )
                    raise SimulationValidationError(
                        f"Step {idx}: Component '{target_id}' does not exist in architecture."
                    )

                found = entity_id_map.pop(target_id)
                removed_entity_ids.add(target_id)
                if found.id in baseline_entity_map and not any(r.id == found.id for r in removed_entities_record):
                    removed_entities_record.append(found.model_copy(deep=True))

                directly_affected_ids.add(found.id)
                if not any(e.id == found.id for e in directly_affected_entities):
                    directly_affected_entities.append(found.model_copy(deep=True))

                working_entities = [e for e in working_entities if e.id != found.id]
                kept_rels: List[ArchitectureRelationship] = []
                for r in working_relationships:
                    if r.source == found.id or r.target == found.id:
                        rel_id_set.discard(r.id)
                    else:
                        kept_rels.append(r)
                working_relationships = kept_rels
                affected_target = f"{found.name} ({found.id})"
                step_affected_ids = [found.id]

            elif action == "add_dependency":
                if change.relationship is None:
                    raise SimulationValidationError(
                        f"Step {idx}: Missing 'relationship' payload for add_dependency."
                    )
                rel = _coerce_relationship(change.relationship, idx)
                if rel.source not in entity_id_map:
                    if rel.source in removed_entity_ids:
                        raise SimulationValidationError(
                            f"Step {idx}: Dependency source '{rel.source}' was removed earlier in this batch."
                        )
                    raise SimulationValidationError(
                        f"Step {idx}: Dependency source '{rel.source}' does not exist in architecture."
                    )
                if rel.target not in entity_id_map:
                    if rel.target in removed_entity_ids:
                        raise SimulationValidationError(
                            f"Step {idx}: Dependency target '{rel.target}' was removed earlier in this batch."
                        )
                    raise SimulationValidationError(
                        f"Step {idx}: Dependency target '{rel.target}' does not exist in architecture."
                    )
                if rel.id in rel_id_set:
                    raise SimulationValidationError(
                        f"Step {idx}: Duplicate relationship ID '{rel.id}' already exists in architecture."
                    )

                working_relationships.append(rel)
                rel_id_set.add(rel.id)
                directly_affected_ids.add(rel.source)
                directly_affected_ids.add(rel.target)
                src_ent = entity_id_map[rel.source]
                tgt_ent = entity_id_map[rel.target]
                for ent in (src_ent, tgt_ent):
                    if not any(e.id == ent.id for e in directly_affected_entities):
                        directly_affected_entities.append(ent.model_copy(deep=True))
                affected_target = f"{src_ent.name} -> {tgt_ent.name} ({rel.type})"
                step_affected_ids = [rel.source, rel.target]

            elif action == "remove_dependency":
                rel_id = change.relationship_id.strip() if isinstance(change.relationship_id, str) and change.relationship_id.strip() else None
                matched_rel: Optional[ArchitectureRelationship] = None
                if rel_id:
                    matched_rel = next((r for r in working_relationships if r.id == rel_id), None)
                    if matched_rel is None:
                        raise SimulationValidationError(
                            f"Step {idx}: Relationship '{rel_id}' does not exist or was already removed."
                        )
                elif change.relationship is not None:
                    raw_src = change.relationship.source if isinstance(change.relationship, ArchitectureRelationship) else change.relationship.get("source")
                    raw_tgt = change.relationship.target if isinstance(change.relationship, ArchitectureRelationship) else change.relationship.get("target")
                    if not isinstance(raw_src, str) or not raw_src.strip() or not isinstance(raw_tgt, str) or not raw_tgt.strip():
                        raise SimulationValidationError(
                            f"Step {idx}: Malformed remove_dependency payload: relationship_id or source/target required."
                        )
                    matched_rel = next(
                        (r for r in working_relationships if r.source == raw_src.strip() and r.target == raw_tgt.strip()),
                        None,
                    )
                    if matched_rel is None:
                        raise SimulationValidationError(
                            f"Step {idx}: Dependency '{raw_src.strip()} -> {raw_tgt.strip()}' does not exist or was already removed."
                        )
                else:
                    raise SimulationValidationError(
                        f"Step {idx}: Missing relationship_id for remove_dependency."
                    )

                directly_affected_ids.add(matched_rel.source)
                directly_affected_ids.add(matched_rel.target)
                src_ent = entity_id_map.get(matched_rel.source)
                tgt_ent = entity_id_map.get(matched_rel.target)
                for ent in (src_ent, tgt_ent):
                    if ent and not any(e.id == ent.id for e in directly_affected_entities):
                        directly_affected_entities.append(ent.model_copy(deep=True))

                working_relationships = [r for r in working_relationships if r.id != matched_rel.id]
                rel_id_set.discard(matched_rel.id)
                explicitly_removed_rel_ids.add(matched_rel.id)
                src_name = src_ent.name if src_ent else matched_rel.source
                tgt_name = tgt_ent.name if tgt_ent else matched_rel.target
                affected_target = f"{src_name} -> {tgt_name} ({matched_rel.type})"
                step_affected_ids = [matched_rel.source, matched_rel.target]

            mutation_id = (
                change.id.strip()
                if isinstance(change.id, str) and change.id.strip()
                else _deterministic_sim_id("sim-chg", idx, f"{action}|{affected_target}")
            )
            mutation_desc = change.description or f"{action}: {affected_target}"

            # Build independent deep-cloned snapshot M_i and recalculate stats
            step_entities_copy = [e.model_copy(deep=True) for e in working_entities]
            step_rels_copy = [r.model_copy(deep=True) for r in working_relationships]
            step_stats = recalculate_architecture_stats(step_entities_copy, step_rels_copy)

            snapshot_i = current_architecture.model_copy(deep=True)
            snapshot_i.entities = step_entities_copy
            snapshot_i.relationships = step_rels_copy
            snapshot_i.stats = step_stats

            staged_states.append(
                {
                    "step_index": idx,
                    "mutation_id": mutation_id,
                    "mutation_type": action,
                    "description": mutation_desc,
                    "affected_target": affected_target,
                    "affected_entity_ids": step_affected_ids,
                    "snapshot": snapshot_i,
                    "snapshot_stats": step_stats,
                    "explicitly_removed_rel_ids": set(explicitly_removed_rel_ids),
                }
            )

        # Evaluate each sequential state M_1 .. M_n using canonical Objective 2 scoring
        sequential_steps: List[SequentialSimulationStep] = []
        modeled_risk_ledger: List[ModeledRiskFactorItem] = []

        prev_score = r0
        prev_severity = sev0
        prev_dims = _extract_dimension_map(current_analysis)

        final_snapshot: ArchitectureModel = staged_states[-1]["snapshot"]
        final_analysis: Objective2AnalysisResult = current_analysis
        final_broken_deps: List[Dict[str, str]] = []

        for stage in staged_states:
            idx = stage["step_index"]
            snap_i: ArchitectureModel = stage["snapshot"]
            explicit_rem_rels: Set[str] = stage["explicitly_removed_rel_ids"]

            analysis_i = AnalysisPipeline.execute_analysis(
                snap_i, project_id=f"{project_id}-step-{idx}"
            )
            if analysis_i.system_risk is None:
                analysis_i.system_risk = UnifiedRiskEngine.compute_unified_risk(analysis_i, snap_i)

            # Check non-cumulative broken baseline contracts in state M_i
            snap_ids = {e.id for e in snap_i.entities}
            still_missing_baseline_targets = [
                e for e in current_architecture.entities if e.id not in snap_ids
            ]

            step_broken: List[Dict[str, str]] = []
            seen_b: Set[str] = set()
            for rem in still_missing_baseline_targets:
                for rel in baseline_dep_rels:
                    if rel.id in explicit_rem_rels:
                        continue
                    if rel.target == rem.id and rel.source in snap_ids:
                        caller_name = baseline_entity_map[rel.source].name if rel.source in baseline_entity_map else rel.source
                        key = f"{caller_name}->{rem.name}"
                        if key not in seen_b:
                            seen_b.add(key)
                            step_broken.append({"callerName": caller_name, "missingTargetName": rem.name})

            step_broken.sort(key=lambda b: (b["callerName"], b["missingTargetName"]))
            # Objective 2 separation: every intermediate state M_i strictly uses pure Objective 2 score
            curr_score = round_half_up(analysis_i.system_risk.score, 1)
            curr_severity = analysis_i.system_risk.risk_level
            step_exposure = UnifiedRiskEngine.compute_caller_breakage_exposure(r0, curr_score, step_broken)

            step_delta = round_half_up(curr_score - prev_score, 1)
            curr_dims = _extract_dimension_map(analysis_i)
            dim_changes = _compute_step_dimension_changes(prev_dims, curr_dims)

            sev_change = (
                f"{prev_severity} -> {curr_severity}"
                if prev_severity != curr_severity
                else f"UNCHANGED ({curr_severity})"
            )

            factor, explanation = _build_step_factor_and_explanation(
                step_index=idx,
                action=stage["mutation_type"],
                affected_target=stage["affected_target"],
                prev_score=prev_score,
                curr_score=curr_score,
                step_delta=step_delta,
                dim_changes=dim_changes,
                step_broken=step_broken,
            )

            ev_count = max(len(step_broken), len(dim_changes), 1)
            ledger_entry = ModeledRiskFactorItem(
                factor=factor,
                points=step_delta,
                description=explanation,
                evidenceCount=ev_count,
                step_index=idx,
                mutation_id=stage["mutation_id"],
                mutation_type=stage["mutation_type"],
                affected_target=stage["affected_target"],
                previous_risk_score=prev_score,
                current_risk_score=curr_score,
                risk_delta=step_delta,
                previous_severity=prev_severity,
                current_severity=curr_severity,
                severity_change=sev_change,
                dimension_changes=dim_changes,
                explanation=explanation,
            )
            modeled_risk_ledger.append(ledger_entry)

            sequential_steps.append(
                SequentialSimulationStep(
                    step_index=idx,
                    mutation_id=stage["mutation_id"],
                    mutation_type=stage["mutation_type"],
                    description=stage["description"],
                    affected_target=stage["affected_target"],
                    affected_entity_ids=stage["affected_entity_ids"],
                    previous_risk_score=prev_score,
                    current_risk_score=curr_score,
                    risk_delta=step_delta,
                    previous_severity=prev_severity,
                    current_severity=curr_severity,
                    severity_change=sev_change,
                    dimension_changes=dim_changes,
                    explanation=explanation,
                    broken_dependencies=step_broken,
                    caller_breakage_exposure=step_exposure,
                    snapshot_stats=stage["snapshot_stats"],
                    snapshot=snap_i,
                    analysis=analysis_i,
                )
            )

            prev_score = curr_score
            prev_severity = curr_severity
            prev_dims = curr_dims
            final_snapshot = snap_i
            final_analysis = analysis_i
            final_broken_deps = step_broken

        # Aggregate M_0 -> M_n canonical summary (pure Objective 2 scores, caller-breakage tracked separately)
        effective_hypo_risk = prev_score
        effective_delta = round_half_up(effective_hypo_risk - r0, 1)
        final_exposure = UnifiedRiskEngine.compute_caller_breakage_exposure(
            r0, effective_hypo_risk, final_broken_deps
        )
        aggregate_delta_out = UnifiedRiskEngine.compute_delta_and_ledger(
            current_architecture,
            current_analysis,
            final_snapshot,
            final_analysis,
            removed_entities=[],
        )
        aggregate_dimension_deltas = aggregate_delta_out["ledger"]

        # Deterministic BFS propagation paths (matching TypeScript exactly)
        all_known_entities: Dict[str, ArchitectureEntity] = {}
        for e in current_architecture.entities + final_snapshot.entities + removed_entities_record:
            all_known_entities[e.id] = e

        def _build_reverse_adj(model: ArchitectureModel) -> Dict[str, List[str]]:
            adj: Dict[str, List[str]] = {e.id: [] for e in model.entities}
            for r in GraphProjectionService.get_dependency_relationships(model):
                adj.setdefault(r.target, []).append(r.source)
            for k in adj:
                adj[k] = sorted(set(adj[k]))
            return adj

        in_adj_hypo = _build_reverse_adj(final_snapshot)
        in_adj_curr = _build_reverse_adj(current_architecture)

        indirectly_affected_ids: Set[str] = set()
        propagation_paths: List[Dict[str, Any]] = []
        seen_paths: Set[Tuple[str, ...]] = set()

        for changed_id in sorted(directly_affected_ids):
            changed_name = all_known_entities.get(changed_id, ArchitectureEntity(id=changed_id, name=changed_id, type="Service")).name
            for adj in (in_adj_hypo, in_adj_curr):
                queue: List[Tuple[str, List[str]]] = [(changed_id, [changed_id])]
                visited: Set[str] = {changed_id}
                while queue:
                    curr, path = queue.pop(0)
                    for caller_id in adj.get(curr, []):
                        if caller_id not in visited:
                            visited.add(caller_id)
                            next_path = [caller_id] + path
                            if caller_id not in directly_affected_ids:
                                indirectly_affected_ids.add(caller_id)
                                caller_name = all_known_entities.get(caller_id, ArchitectureEntity(id=caller_id, name=caller_id, type="Service")).name
                                path_names = [
                                    all_known_entities.get(nid, ArchitectureEntity(id=nid, name=nid, type="Service")).name
                                    for nid in next_path
                                ]
                                p_key = tuple(next_path)
                                if p_key not in seen_paths:
                                    seen_paths.add(p_key)
                                    propagation_paths.append(
                                        {
                                            "source": caller_id,
                                            "target": changed_id,
                                            "path_ids": next_path,
                                            "path_names": path_names,
                                            "propagation_type": "Upstream Dependent Impact",
                                            "description": f"'{caller_name}' depends transitively on changed node '{changed_name}' along {' -> '.join(path_names)}.",
                                        }
                                    )
                            queue.append((caller_id, next_path))

        indirectly_affected_entities = [
            all_known_entities[nid] for nid in sorted(indirectly_affected_ids) if nid in all_known_entities
        ]

        # Recommended checks parity with TypeScript
        delta_edges = len(final_snapshot.relationships) - len(current_architecture.relationships)
        curr_spof_ids = {s.component_id for s in current_analysis.spofs if s.is_spof}
        hypo_spof_ids = {s.component_id for s in final_analysis.spofs if s.is_spof}
        new_spof_ids = sorted(hypo_spof_ids - curr_spof_ids)
        delta_cycles = final_analysis.complexity.cycles_count - current_analysis.complexity.cycles_count
        curr_ext_count = sum(1 for e in current_architecture.entities if e.type == "External System")
        hypo_ext_count = sum(1 for e in final_snapshot.entities if e.type == "External System")
        delta_ext = hypo_ext_count - curr_ext_count

        recommended_checks: List[str] = []
        for b in final_broken_deps:
            recommended_checks.append(
                f'Refactor or update upstream caller "{b["callerName"]}" before removing "{b["missingTargetName"]}", or configure fallback stub/mock endpoints.'
            )
        if delta_edges > 0:
            recommended_checks.append(
                f"Perform latency and retry tests on {delta_edges} new dependency integration(s)."
            )
        if new_spof_ids:
            names = ", ".join(all_known_entities[nid].name if nid in all_known_entities else nid for nid in new_spof_ids)
            recommended_checks.append(
                f"Introduce redundant secondary failover or load balancing for newly introduced Single Point of Failure ({names})."
            )
        if delta_cycles > 0:
            recommended_checks.append(
                "Decouple circular dependency loop using asynchronous event queues or Mediator pattern."
            )
        if delta_ext > 0:
            recommended_checks.append(
                "Configure circuit breakers, timeout budgets, and SLA alert monitors for new external boundary system(s)."
            )
        if not recommended_checks:
            recommended_checks.append(
                "Run standard regression integration tests to confirm architecture stability."
            )

        why_risk_changed = (
            "; ".join(f"{item.factor}: {item.description} ({item.points:+.1f} pts)" for item in modeled_risk_ledger)
            if modeled_risk_ledger
            else "No structural risk regressions or improvements detected."
        )
        if final_exposure.has_unresolved_callers:
            why_risk_changed = f"{why_risk_changed} | {final_exposure.summary}"

        # Structured Change Story (zero empirical causal claims)
        top_driver = max(modeled_risk_ledger, key=lambda x: abs(x.points))
        risk_shift_note = (
            f"Canonical risk of remaining topology shifted ({effective_delta:+0.1f}), while {len(final_broken_deps)} broken baseline caller contract(s) raised separate caller-breakage exposure to {final_exposure.exposure_adjusted_score:.1f}."
            if final_broken_deps
            else "Risk increased due to new architectural obligations."
            if effective_delta > 0
            else "Risk reduced via architectural decoupling."
            if effective_delta < 0
            else "Risk posture remains neutral."
        )
        change_story: List[ChangeStoryStep] = [
            ChangeStoryStep(
                step=1,
                title="Sequential Proposed Changes Application",
                description=(
                    f"Applied {len(normalized_changes)} sequential modification(s) across "
                    f"{len(directly_affected_entities)} directly affected entity/entities in isolated intermediate snapshots M_1..M_{len(normalized_changes)}."
                ),
                category="Scope & Staging",
            ),
            ChangeStoryStep(
                step=2,
                title="Dependency Propagation Analysis",
                description=(
                    f"Identified {len(indirectly_affected_entities)} upstream dependent component(s) "
                    f"across {len(propagation_paths)} transitive propagation path(s)."
                    if indirectly_affected_entities
                    else "No upstream dependent services are indirectly impacted by this modification."
                ),
                category="Blast Radius",
            ),
            ChangeStoryStep(
                step=3,
                title="Modeled Structural Risk Shift",
                description=(
                    f"Canonical Objective 2 structural risk transitioned from {r0} to {effective_hypo_risk} "
                    f"(Net Delta: {effective_delta:+0.1f}). {risk_shift_note}"
                ),
                category="Risk Delta",
            ),
            ChangeStoryStep(
                step=4,
                title="Modeled Structural Risk Attribution",
                description=(
                    f"Largest modeled step shift: {top_driver.factor} ({top_driver.points:+.1f} pts) — {top_driver.description}"
                ),
                category="Modeled Risk Attribution",
            ),
        ]

        return ChangeSimulationResult(
            current_architecture=current_architecture,
            hypothetical_architecture=final_snapshot,
            current_analysis=current_analysis,
            hypothetical_analysis=final_analysis,
            directly_affected_nodes=directly_affected_entities,
            indirectly_affected_nodes=indirectly_affected_entities,
            propagation_paths=propagation_paths,
            current_risk_score=r0,
            hypothetical_risk_score=effective_hypo_risk,
            risk_delta=effective_delta,
            current_severity=sev0,
            hypothetical_severity=prev_severity,
            modeled_risk_ledger=modeled_risk_ledger,
            causal_risk_ledger=[item.model_copy(deep=True) for item in modeled_risk_ledger],
            sequential_steps=sequential_steps,
            aggregate_dimension_deltas=aggregate_dimension_deltas,
            attribution_methodology_note=SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE,
            is_order_dependent=True,
            change_story=change_story,
            broken_dependencies=final_broken_deps,
            caller_breakage_exposure=final_exposure,
            recommended_checks=recommended_checks,
            why_risk_changed=why_risk_changed,
            validation_status="VALID",
        )
