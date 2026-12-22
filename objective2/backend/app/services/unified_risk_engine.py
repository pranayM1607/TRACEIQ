from decimal import Decimal, ROUND_HALF_UP
from math import isfinite
from typing import Any, Dict, List, Optional, Set, Tuple

from ..models.schemas import (
    ArchitectureEntity,
    ArchitectureModel,
    ArchitectureRelationship,
    ModeledRiskFactorItem,
    ComponentRiskAttribution,
    ComponentRiskSummary,
    Objective2AnalysisResult,
    RiskAssessmentStatus,
    RiskDimensionKey,
    RiskDimensionScore,
    RiskLevel,
    RiskSourceLocation,
    UnifiedRiskAssessment,
    UnifiedRiskFinding,
)
from .classifier_service import classify_component
from .graph_projection_service import GraphProjectionService

UNIFIED_RISK_FORMULA_VERSION = "phase2-unified-7dim-v1"

UNIFIED_RISK_WEIGHTS: Dict[str, int] = {
    "coupling": 16,
    "criticality": 16,
    "spof": 20,
    "cycles": 16,
    "external_exposure": 8,
    "depth_propagation": 10,
    "broken_fragile": 14,
}

UNIFIED_RISK_THRESHOLDS = {
    "CRITICAL": 70.0,
    "HIGH": 50.0,
    "MEDIUM": 25.0,
}

_SPOF_SEVERITY_WEIGHT: Dict[str, float] = {
    "CRITICAL": 1.0,
    "HIGH": 0.75,
    "MEDIUM": 0.45,
    "LOW": 0.25,
    "NONE": 0.0,
}


def round_half_up(val: float, decimals: int = 2) -> float:
    q = Decimal(10) ** (-decimals)
    d = Decimal(str(float(val)))
    res = float(d.quantize(q, rounding=ROUND_HALF_UP))
    return 0.0 if res == 0.0 else res


def clamp01(val: float) -> float:
    if val != val:  # NaN check
        return 0.0
    return max(0.0, min(1.0, float(val)))


def classify_risk_level(score_0_to_100: float) -> RiskLevel:
    s = float(score_0_to_100 or 0.0)
    if s >= UNIFIED_RISK_THRESHOLDS["CRITICAL"]:
        return "CRITICAL"
    if s >= UNIFIED_RISK_THRESHOLDS["HIGH"]:
        return "HIGH"
    if s >= UNIFIED_RISK_THRESHOLDS["MEDIUM"]:
        return "MEDIUM"
    return "LOW"


def classify_normalized_risk_level(norm_0_to_1: float) -> RiskLevel:
    return classify_risk_level(round_half_up(clamp01(norm_0_to_1) * 100.0, 2))


def _get_effective_weights(
    override: Optional[Dict[str, float]] = None
) -> Dict[str, float]:
    if not override:
        return dict(UNIFIED_RISK_WEIGHTS)

    merged: Dict[str, float] = {
        k: float(override.get(k, w))
        for k, w in UNIFIED_RISK_WEIGHTS.items()
    }

    for key, value in merged.items():
        if not isfinite(value):
            raise ValueError(f"Risk weight '{key}' must be finite.")

    effective_weights = {
        key: max(0.0, value)
        for key, value in merged.items()
    }

    total = sum(effective_weights.values())

    if total <= 0:
        return dict(UNIFIED_RISK_WEIGHTS)

    if abs(total - 100.0) <= 1e-9:
        return effective_weights

    scale = 100.0 / total

    return {
        key: round_half_up(value * scale, 4)
        for key, value in effective_weights.items()
    }

def _extract_confidence_info(rel: ArchitectureRelationship) -> Tuple[Optional[str], Optional[float]]:
    label: Optional[str] = None
    score: Optional[float] = None

    if isinstance(rel.confidence, (int, float)) and not isinstance(rel.confidence, bool):
        score = float(rel.confidence)
    elif isinstance(rel.confidence, str) and rel.confidence.strip():
        label = rel.confidence.strip().upper()

    if rel.confidence_score is not None:
        score = float(rel.confidence_score)
    elif rel.sourceEvidence and rel.sourceEvidence.confidence_score is not None:
        score = float(rel.sourceEvidence.confidence_score)
    elif (
        rel.sourceEvidence
        and isinstance(rel.sourceEvidence.confidence, (int, float))
        and not isinstance(rel.sourceEvidence.confidence, bool)
        and score is None
    ):
        score = float(rel.sourceEvidence.confidence)

    if rel.confidence_label and rel.confidence_label.strip():
        label = rel.confidence_label.strip().upper()
    elif not label and rel.sourceEvidence and rel.sourceEvidence.confidence_label and rel.sourceEvidence.confidence_label.strip():
        label = rel.sourceEvidence.confidence_label.strip().upper()
    elif not label and rel.sourceEvidence and isinstance(rel.sourceEvidence.confidence, str) and rel.sourceEvidence.confidence.strip():
        label = rel.sourceEvidence.confidence.strip().upper()

    return label, score


def _build_rel_source_location(rel: ArchitectureRelationship) -> Optional[RiskSourceLocation]:
    ev = rel.sourceEvidence
    label, score = _extract_confidence_info(rel)
    conf_val: Optional[Any] = label if label is not None else score
    res_status = (rel.resolutionStatus or (ev.resolutionStatus if ev else None)) or None
    file_path = (ev.file if ev and ev.file else None)
    line_start = ev.line if (ev and isinstance(ev.line, int)) else None
    line_end = ev.lineEnd if (ev and isinstance(ev.lineEnd, int)) else line_start
    line_range = (
        (ev.lineRange if ev and ev.lineRange else None)
        or (
            f"{line_start}-{line_end}"
            if (line_start is not None and line_end is not None and line_end != line_start)
            else (f"{line_start}" if line_start is not None else None)
        )
    )
    method = (
        (ev.method or ev.extractionMethod or ev.detectionMethod) if ev else None
    ) or rel.extractionMethod or None
    raw_snippet = (ev.snippet or ev.evidenceSnippet) if ev else None
    snippet = (
        f"{raw_snippet[:277]}..."
        if raw_snippet and len(raw_snippet) > 280
        else (raw_snippet or None)
    )
    if not file_path and not method and conf_val is None and not res_status and not snippet:
        return None
    return RiskSourceLocation(
        relationship_id=rel.id,
        file=file_path,
        line_start=line_start,
        line_end=line_end,
        line_range=line_range,
        snippet=snippet,
        extraction_method=method,
        confidence=conf_val,
        resolution_status=res_status,
    )


def _build_entity_source_location(entity: ArchitectureEntity) -> Optional[RiskSourceLocation]:
    ev = entity.sourceEvidence
    meta = entity.metadata or {}
    file_path = (ev.file if ev and ev.file else None) or meta.get("filePath") or None
    if not file_path:
        return None
    line_start = (
        ev.line
        if (ev and isinstance(ev.line, int))
        else (meta.get("line") if isinstance(meta.get("line"), int) else None)
    )
    line_end = (
        ev.lineEnd
        if (ev and isinstance(ev.lineEnd, int))
        else (meta.get("endLine") if isinstance(meta.get("endLine"), int) else line_start)
    )
    line_range = (
        (ev.lineRange if ev and ev.lineRange else None)
        or meta.get("lineRange")
        or (
            f"{line_start}-{line_end}"
            if (line_start is not None and line_end is not None and line_end != line_start)
            else (f"{line_start}" if line_start is not None else None)
        )
    )
    method = ((ev.method or ev.extractionMethod or ev.detectionMethod) if ev else None) or None
    raw_snippet = ((ev.snippet or ev.evidenceSnippet) if ev else None) or meta.get("snippet") or None
    snippet = (
        f"{raw_snippet[:277]}..."
        if raw_snippet and len(raw_snippet) > 280
        else (raw_snippet or None)
    )
    return RiskSourceLocation(
        component_id=entity.id,
        file=file_path,
        line_start=line_start,
        line_end=line_end,
        line_range=line_range,
        snippet=snippet,
        extraction_method=method,
    )


def _dedupe_source_locations(
    locs: List[Optional[RiskSourceLocation]], max_items: int = 12
) -> List[RiskSourceLocation]:
    seen: Set[str] = set()
    out: List[RiskSourceLocation] = []
    for loc in locs:
        if loc is None:
            continue
        key = f"{loc.relationship_id or ''}\0{loc.component_id or ''}\0{loc.file or ''}\0{loc.line_range or ''}"
        if key in seen:
            continue
        seen.add(key)
        out.append(loc)
        if len(out) >= max_items:
            break
    return out


def _summarize_provenance(
    rels: List[ArchitectureRelationship],
    entity_id_set: Set[str],
    check_missing_prov: bool,
    fallback_entities: Optional[List[ArchitectureEntity]] = None,
    is_codebase_input: bool = False,
) -> Tuple[str, float]:
    fb = fallback_entities or []
    if not rels:
        if not fb:
            return "UNAVAILABLE", 0.0
        if not is_codebase_input:
            return "MEDIUM", 1.0
        with_loc = sum(
            1
            for e in fb
            if bool((e.sourceEvidence and e.sourceEvidence.file) or (e.metadata or {}).get("filePath"))
        )
        return ("HIGH" if with_loc > 0 else "UNAVAILABLE"), round_half_up(with_loc / len(fb), 2)

    buckets: Set[str] = set()
    complete_count = 0
    for r in rels:
        label, score = _extract_confidence_info(r)
        if label in ("HIGH", "MEDIUM", "LOW"):
            buckets.add(label)
        elif score is not None:
            buckets.add("HIGH" if score >= 0.8 else ("MEDIUM" if score >= 0.5 else "LOW"))
        res_status = str(
            r.resolutionStatus or (r.sourceEvidence.resolutionStatus if r.sourceEvidence else "") or ""
        ).upper()
        is_dangling = r.source not in entity_id_set or r.target not in entity_id_set
        is_unresolved = res_status in ("UNRESOLVED", "AMBIGUOUS")
        has_file = bool(r.sourceEvidence and r.sourceEvidence.file)
        has_conf = label is not None or score is not None
        if not is_dangling and not is_unresolved and (not check_missing_prov or has_file or has_conf):
            complete_count += 1

    if len(buckets) == 1:
        confidence = next(iter(buckets))
    elif len(buckets) > 1:
        confidence = "MIXED"
    else:
        confidence = "UNAVAILABLE"
    return confidence, round_half_up(complete_count / len(rels), 2)


def _compute_cyclic_nodes(analysis: Objective2AnalysisResult) -> Set[str]:
    cyclic_nodes: Set[str] = set()
    metrics = analysis.component_metrics or {}
    node_ids = sorted(metrics.keys())
    if not node_ids:
        for c in (analysis.complexity.simple_cycles if analysis.complexity else []):
            cyclic_nodes.update(c)
        return cyclic_nodes

    out_adj: Dict[str, List[str]] = {}
    for nid in node_ids:
        deps = list(metrics[nid].direct_dependencies or [])
        out_adj[nid] = deps
        if nid in deps:
            cyclic_nodes.add(nid)

    idx_counter = [0]
    indices: Dict[str, int] = {}
    lowlink: Dict[str, int] = {}
    stack: List[str] = []
    on_stack: Set[str] = set()

    def strong_connect(v: str) -> None:
        indices[v] = idx_counter[0]
        lowlink[v] = idx_counter[0]
        idx_counter[0] += 1
        stack.append(v)
        on_stack.add(v)

        for w in out_adj.get(v, []):
            if w not in indices:
                strong_connect(w)
                lowlink[v] = min(lowlink[v], lowlink[w])
            elif w in on_stack:
                lowlink[v] = min(lowlink[v], indices[w])

        if lowlink[v] == indices[v]:
            scc: List[str] = []
            while True:
                w = stack.pop()
                on_stack.remove(w)
                scc.append(w)
                if w == v:
                    break
            if len(scc) >= 2:
                cyclic_nodes.update(scc)

    for v in node_ids:
        if v not in indices:
            strong_connect(v)

    for c in (analysis.complexity.simple_cycles if analysis.complexity else []):
        cyclic_nodes.update(c)

    return cyclic_nodes


class UnifiedRiskEngine:
    @classmethod
    def compute_unified_risk(
        cls,
        analysis: Optional[Objective2AnalysisResult],
        model: Optional[ArchitectureModel] = None,
        broken_dependencies_count: int = 0,
        broken_dependencies: Optional[List[Dict[str, str]]] = None,
        missing_metrics_signals: Optional[List[str]] = None,
        weights_override: Optional[Dict[str, float]] = None,
    ) -> UnifiedRiskAssessment:
        weights = _get_effective_weights(weights_override)
        active_model = model or (analysis.architecture if analysis else None)
        entities: List[ArchitectureEntity] = active_model.entities if active_model else []
        all_relationships: List[ArchitectureRelationship] = (
            active_model.relationships if active_model else []
        )
        missing_signals: List[str] = list(missing_metrics_signals or [])

        if (
            active_model is None
            or len(entities) == 0
            or analysis is None
            or analysis.complexity is None
            or analysis.component_metrics is None
        ):
            if active_model is None or len(entities) == 0:
                missing_signals.append("Architecture model contains no entities to evaluate.")
            if analysis is None or analysis.complexity is None or analysis.component_metrics is None:
                missing_signals.append("Graph topology/complexity telemetry is unavailable.")

            fallback_dims = [
                RiskDimensionScore(
                    key="coupling",
                    label="Dependency Coupling",
                    weight=int(round(weights["coupling"])),
                    normalized_score=0.0,
                    weighted_score=0.0,
                    severity="LOW",
                    formula="Unavailable (insufficient topology telemetry)",
                    inputs={"node_count": len(entities), "edge_count": 0},
                    evidence=[],
                    limitations="Coupling cannot be measured without graph nodes and edges.",
                ),
                RiskDimensionScore(
                    key="criticality",
                    label="Dependency Criticality",
                    weight=int(round(weights["criticality"])),
                    normalized_score=0.0,
                    weighted_score=0.0,
                    severity="LOW",
                    formula="Unavailable (insufficient centrality telemetry)",
                    inputs={"evaluated_components": 0},
                    evidence=[],
                    limitations="Centrality hubs cannot be computed without graph metrics.",
                ),
                RiskDimensionScore(
                    key="spof",
                    label="Structural Articulation & SPOF Candidates",
                    weight=int(round(weights["spof"])),
                    normalized_score=0.0,
                    weighted_score=0.0,
                    severity="LOW",
                    formula="Unavailable (insufficient SPOF telemetry)",
                    inputs={"operational_spof_candidates": 0},
                    evidence=[],
                    limitations="Articulation analysis requires populated entities and topology.",
                ),
                RiskDimensionScore(
                    key="cycles",
                    label="Cyclic Dependencies",
                    weight=int(round(weights["cycles"])),
                    normalized_score=0.0,
                    weighted_score=0.0,
                    severity="LOW",
                    formula="Unavailable (insufficient SCC telemetry)",
                    inputs={"cycles_count": 0},
                    evidence=[],
                    limitations="Cycle enumeration requires dependency projection edges.",
                ),
                RiskDimensionScore(
                    key="external_exposure",
                    label="External Dependency Exposure",
                    weight=int(round(weights["external_exposure"])),
                    normalized_score=0.0,
                    weighted_score=0.0,
                    severity="LOW",
                    formula="Unavailable (insufficient boundary telemetry)",
                    inputs={"external_systems": 0},
                    evidence=[],
                    limitations="External SLA exposure requires boundary entities.",
                ),
                RiskDimensionScore(
                    key="depth_propagation",
                    label="Dependency Depth & Propagation",
                    weight=int(round(weights["depth_propagation"])),
                    normalized_score=0.0,
                    weighted_score=0.0,
                    severity="LOW",
                    formula="Unavailable (insufficient propagation telemetry)",
                    inputs={"max_dependency_depth": 0},
                    evidence=[],
                    limitations="Chain depth requires acyclic condensation traversal.",
                ),
                RiskDimensionScore(
                    key="broken_fragile",
                    label="Broken or Fragile Dependencies",
                    weight=int(round(weights["broken_fragile"])),
                    normalized_score=0.75,
                    weighted_score=round_half_up(0.75 * weights["broken_fragile"], 2),
                    severity=classify_normalized_risk_level(0.75),
                    formula="Unavailable telemetry conservative uncertainty prior = 0.75",
                    inputs={"available": False, "missing_signal_count": len(missing_signals)},
                    evidence=list(missing_signals),
                    limitations="Missing metrics/entities cannot be certified as zero risk.",
                ),
            ]
            score = round_half_up(sum(d.weighted_score for d in fallback_dims), 1)
            unavailable_weight = round_half_up(0.75 * weights["broken_fragile"], 2)
            unavailable_attributions: Dict[str, ComponentRiskAttribution] = {}
            for ent in entities:
                cls_info = classify_component(ent)
                ent_loc = _build_entity_source_location(ent)
                unavailable_attributions[ent.id] = ComponentRiskAttribution(
                    component_id=ent.id,
                    component_name=ent.name,
                    component_type=ent.type,
                    component_category=cls_info["component_category"],
                    is_runtime_component=bool(cls_info["is_runtime_component"]),
                    operational_spof_eligible=bool(cls_info["operational_spof_eligible"]),
                    local_score_0_to_100=round_half_up(unavailable_weight, 1),
                    risk_level=classify_risk_level(unavailable_weight),
                    dimension_scores={
                        "coupling": 0.0,
                        "criticality": 0.0,
                        "spof": 0.0,
                        "cycles": 0.0,
                        "external_exposure": 0.0,
                        "depth_propagation": 0.0,
                        "broken_fragile": unavailable_weight,
                    },
                    evidence_completeness=0.0,
                    finding_ids=["finding-unavailable-telemetry"],
                    source_locations=[ent_loc] if ent_loc else [],
                    attribution_basis="unavailable_telemetry_prior",
                    limitations="Topology metrics are unavailable; broken_fragile retains 0.75 conservative prior.",
                )
            return UnifiedRiskAssessment(
                score=score,
                risk_level=classify_risk_level(score),
                assessment_status="UNAVAILABLE",
                evidence_completeness=0.0,
                missing_signals=list(dict.fromkeys(missing_signals)),
                formula_version=UNIFIED_RISK_FORMULA_VERSION,
                weights={k: int(round(v)) for k, v in weights.items()},
                dimensions=fallback_dims,
                findings=[
                    UnifiedRiskFinding(
                        id="finding-unavailable-telemetry",
                        dimension="broken_fragile",
                        title="Incomplete or Unavailable Architecture Telemetry",
                        severity=classify_normalized_risk_level(0.75),
                        related_component_ids=sorted([e.id for e in entities]),
                        risk_contribution=unavailable_weight,
                        dimension_weighted_score=unavailable_weight,
                        dimension_weight=int(round(weights["broken_fragile"])),
                        triggering_condition="Missing architecture entities or topology/complexity telemetry",
                        description=f"Cannot verify architectural safety: {' '.join(missing_signals)}",
                        explanation="Missing entities or graph metrics apply a conservative 0.75 prior on broken_fragile so unverified architectures never report zero risk.",
                        evidence_refs=["telemetry-unavailable"],
                        supporting_relationship_ids=[],
                        source_locations=[],
                        confidence="UNAVAILABLE",
                        evidence_completeness=0.0,
                        limitations="Missing inputs do not imply low operational risk.",
                        calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                    )
                ],
                component_attributions=unavailable_attributions,
                summary=f"Assessment UNAVAILABLE ({score}/100): missing architecture/topology telemetry prevents zero-risk certification.",
            )

        entity_map: Dict[str, ArchitectureEntity] = {e.id: e for e in entities}
        entity_id_set: Set[str] = set(entity_map.keys())
        cls_cache = {e.id: classify_component(e) for e in entities}

        runtime_entities = [e for e in entities if cls_cache[e.id]["is_runtime_component"]]
        spof_eligible_entities = [e for e in entities if cls_cache[e.id]["operational_spof_eligible"]]
        eval_entities = runtime_entities if len(runtime_entities) > 0 else entities
        eval_id_set = {e.id for e in eval_entities}

        dep_rels = GraphProjectionService.get_dependency_relationships(active_model)
        complexity = analysis.complexity
        metrics_map = analysis.component_metrics

        N = max(1, complexity.node_count or len(entities))
        E_unique = max(0, complexity.edge_count or 0)
        wcc = max(1, complexity.weakly_connected_components or 1)
        avg_degree = max(0.0, float(complexity.average_degree or 0.0))
        density = max(0.0, float(complexity.density or 0.0))

        # DIMENSION 1: Dependency Coupling
        dim1_norm = 0.0
        forest_edges = max(0, N - wcc)
        excess_edges = max(0, E_unique - forest_edges)
        avg_deg_norm = clamp01(avg_degree / 5.0)
        density_damped = clamp01((density * min(1.0, N / 6.0)) / 0.25)
        excess_edge_norm = clamp01(excess_edges / max(2.0, float(N)))
        if E_unique > 0 and N > 1:
            dim1_norm = clamp01(0.45 * avg_deg_norm + 0.30 * excess_edge_norm + 0.25 * density_damped)
        dim1_weighted = round_half_up(dim1_norm * weights["coupling"], 2)

        # DIMENSION 2: Dependency Criticality
        hub_scores: List[Dict[str, Any]] = []
        in_deg_cap = max(3.0, min(8.0, 0.35 * max(1, N - 1)))
        blast_cap = max(3.0, min(10.0, 0.5 * max(1, N - 1)))
        for ent in eval_entities:
            m = metrics_map.get(ent.id)
            in_deg = m.in_degree if m else 0
            betweenness = m.betweenness_centrality if m else 0.0
            upstream = m.upstream_callers_count if m else 0
            in_deg_norm = min(1.0, in_deg / in_deg_cap)
            blast_norm = min(1.0, upstream / blast_cap)
            hub_score = clamp01(0.35 * in_deg_norm + 0.35 * betweenness + 0.30 * blast_norm)
            hub_scores.append(
                {
                    "id": ent.id,
                    "name": ent.name,
                    "score": hub_score,
                    "in_deg": in_deg,
                    "betweenness": betweenness,
                    "upstream": upstream,
                }
            )
        hub_scores.sort(key=lambda h: (-h["score"], h["id"]))

        dim2_norm = 0.0
        peak_hub_score = 0.0
        mean_top3_hub_score = 0.0
        if E_unique > 0 and hub_scores:
            peak_hub_score = float(hub_scores[0]["score"])
            top_k = hub_scores[: min(3, len(hub_scores))]
            mean_top3_hub_score = sum(float(h["score"]) for h in top_k) / len(top_k)
            dim2_norm = clamp01(0.60 * peak_hub_score + 0.40 * mean_top3_hub_score)
        dim2_weighted = round_half_up(dim2_norm * weights["criticality"], 2)

        # DIMENSION 3: Structural Articulation & SPOF Candidates
        op_spofs = [
            s
            for s in (analysis.spofs or [])
            if (s.is_operational_spof_candidate if hasattr(s, "is_operational_spof_candidate") else s.is_spof)
        ]
        non_op_articulation_count = sum(
            1
            for s in (analysis.spofs or [])
            if (s.is_structural_articulation_point or s.is_dependency_critical)
            and not s.is_operational_spof_candidate
        )
        spof_prev_cap = max(3.0, min(8.0, 0.4 * max(1, len(spof_eligible_entities))))
        spof_reach_cap = max(2.0, min(12.0, float(N - 1)))
        dim3_norm = 0.0
        peak_spof_reach = 0.0
        if op_spofs:
            sev_sum = sum(_SPOF_SEVERITY_WEIGHT.get(s.severity, 0.5) for s in op_spofs)
            spof_prev = clamp01(sev_sum / spof_prev_cap)
            peak_spof_reach = clamp01(
                max((s.affected_components_count or 0) / spof_reach_cap for s in op_spofs)
            )
            dim3_norm = clamp01(0.60 * spof_prev + 0.40 * peak_spof_reach)
        dim3_weighted = round_half_up(dim3_norm * weights["spof"], 2)

        # DIMENSION 4: Cyclic Dependencies
        cyclic_nodes = _compute_cyclic_nodes(analysis)
        cycles_count = max(0, complexity.cycles_count or 0)
        cycle_part_ratio = clamp01(len(cyclic_nodes) / N)
        dim4_norm = 0.0
        if cycles_count > 0 or len(cyclic_nodes) > 0:
            dim4_norm = clamp01(
                0.55 * clamp01(cycle_part_ratio / 0.50)
                + 0.45 * clamp01(max(cycles_count, 1 if len(cyclic_nodes) > 0 else 0) / 4.0)
            )
        dim4_weighted = round_half_up(dim4_norm * weights["cycles"], 2)

        # DIMENSION 5: External Dependency Exposure
        external_entities = [
            e
            for e in entities
            if e.type == "External System"
            or cls_cache[e.id]["component_category"] == "EXTERNAL_SYSTEM"
        ]
        ext_id_set = {e.id for e in external_entities}
        internal_caller_to_ext: Set[str] = set()
        for rel in dep_rels:
            if rel.source in entity_id_set and rel.target in entity_id_set:
                if rel.target in ext_id_set and rel.source not in ext_id_set:
                    internal_caller_to_ext.add(rel.source)

        dim5_norm = 0.0
        eval_ext_count = sum(1 for e in eval_entities if e.id in ext_id_set)
        internal_pool_count = max(1, len(eval_entities) - eval_ext_count)
        if external_entities:
            ext_ratio_norm = clamp01(
                len(external_entities) / max(3.0, 0.35 * max(1, len(eval_entities)))
            )
            caller_exp_norm = clamp01(len(internal_caller_to_ext) / internal_pool_count)
            dim5_norm = clamp01(0.55 * ext_ratio_norm + 0.45 * caller_exp_norm)
        dim5_weighted = round_half_up(dim5_norm * weights["external_exposure"], 2)

        # DIMENSION 6: Dependency Depth & Propagation
        max_depth = max(0, complexity.max_dependency_depth or 0)
        eval_metric_list = [
            m for m in metrics_map.values() if not eval_id_set or m.component_id in eval_id_set
        ]
        mean_blast_ratio = (
            sum((m.upstream_callers_count or 0) / max(3.0, N - 1) for m in eval_metric_list)
            / len(eval_metric_list)
            if eval_metric_list and N > 1
            else 0.0
        )
        dim6_norm = 0.0
        if E_unique > 0:
            depth_norm = clamp01(max(0, max_depth - 1) / 5.0)
            prop_norm = clamp01(mean_blast_ratio / 0.50)
            dim6_norm = clamp01(0.60 * depth_norm + 0.40 * prop_norm)
        dim6_weighted = round_half_up(dim6_norm * weights["depth_propagation"], 2)

        # DIMENSION 7: Broken or Fragile Dependencies & Incomplete Evidence
        dangling_rels = [
            r for r in all_relationships if r.source not in entity_id_set or r.target not in entity_id_set
        ]
        valid_dep_rels = [
            r for r in dep_rels if r.source in entity_id_set and r.target in entity_id_set
        ]
        extra_broken = max(0, int(broken_dependencies_count or 0))
        broken_count = len(dangling_rels) + extra_broken

        unresolved_count = 0
        low_conf_count = 0
        missing_ev_count = 0

        check_missing_prov = (
            (active_model.inputType == "codebase")
            or any(
                (r.sourceEvidence and bool(r.sourceEvidence.file))
                or r.confidence is not None
                or r.confidence_label is not None
                or r.confidence_score is not None
                or r.resolutionStatus is not None
                for r in valid_dep_rels
            )
        )

        for rel in valid_dep_rels:
            res_status = str(
                rel.resolutionStatus
                or (rel.sourceEvidence.resolutionStatus if rel.sourceEvidence else "")
                or ""
            ).upper()
            if res_status in ("UNRESOLVED", "AMBIGUOUS"):
                unresolved_count += 1
            label, score = _extract_confidence_info(rel)
            if label == "LOW" or (score is not None and score < 0.5):
                low_conf_count += 1
            has_file = bool(rel.sourceEvidence and rel.sourceEvidence.file)
            has_conf = label is not None or score is not None
            if check_missing_prov and not has_file and not has_conf:
                missing_ev_count += 1

        is_limited_arch = bool(active_model.isLimitedArchitecture)
        if is_limited_arch:
            missing_signals.append(
                active_model.limitedArchitectureReason
                or "Limited architecture extraction coverage reported."
            )
        if dangling_rels:
            missing_signals.append(
                f"{len(dangling_rels)} relationship(s) reference missing source or target entities."
            )
        if extra_broken > 0:
            missing_signals.append(
                f"{extra_broken} required dependency target(s) removed while callers remain active."
            )
        if unresolved_count > 0:
            missing_signals.append(
                f"{unresolved_count} dependency relationship(s) marked UNRESOLVED or AMBIGUOUS."
            )
        if missing_ev_count > 0:
            missing_signals.append(
                f"{missing_ev_count} dependency relationship(s) lack both file evidence and confidence score."
            )

        denom = max(1, len(valid_dep_rels) + broken_count)
        broken_sev = (
            clamp01(0.45 + 0.55 * clamp01(broken_count / max(2.0, 0.30 * max(1, len(valid_dep_rels)))))
            if broken_count > 0
            else 0.0
        )
        fragile_weight = (
            0.75 * unresolved_count + 0.50 * low_conf_count + 0.35 * missing_ev_count
        ) / max(2.0, float(denom))
        limited_penalty = 0.30 if is_limited_arch else 0.0
        signal_penalty = 0.25 if (missing_metrics_signals and len(missing_metrics_signals) > 0) else 0.0

        dim7_norm = clamp01(
            broken_sev + min(1.0 - broken_sev, fragile_weight + limited_penalty + signal_penalty)
        )
        dim7_weighted = round_half_up(dim7_norm * weights["broken_fragile"], 2)

        evidence_completeness = 1.0
        if missing_metrics_signals and len(missing_metrics_signals) > 0:
            evidence_completeness = max(0.0, 1.0 - 0.25 * len(missing_metrics_signals))
        elif is_limited_arch:
            evidence_completeness = 0.5
        elif check_missing_prov and (len(valid_dep_rels) + broken_count) > 0:
            degraded = broken_count + unresolved_count + missing_ev_count
            evidence_completeness = clamp01(1.0 - degraded / max(1, len(valid_dep_rels) + broken_count))
        elif broken_count > 0:
            evidence_completeness = clamp01(1.0 - broken_count / denom)
        evidence_completeness = round_half_up(evidence_completeness, 2)

        assessment_status: RiskAssessmentStatus = "COMPLETE"
        if (missing_metrics_signals and len(missing_metrics_signals) > 0) or is_limited_arch or broken_count > 0:
            assessment_status = "INCOMPLETE_EVIDENCE"
        elif unresolved_count > 0 or missing_ev_count > 0:
            assessment_status = "PARTIAL_EVIDENCE"

        dimensions: List[RiskDimensionScore] = [
            RiskDimensionScore(
                key="coupling",
                label="Dependency Coupling",
                weight=int(round(weights["coupling"])),
                normalized_score=round_half_up(dim1_norm, 4),
                weighted_score=dim1_weighted,
                severity=classify_normalized_risk_level(dim1_norm),
                formula="0.45*min(1, avg_deg/5) + 0.30*min(1, excess_edges/max(2, N)) + 0.25*min(1, (density*min(1, N/6))/0.25) [0 if E_unique=0 or N<=1]",
                inputs={
                    "node_count": N,
                    "unique_dependency_edges": E_unique,
                    "weakly_connected_components": wcc,
                    "forest_edges": forest_edges,
                    "excess_edges": excess_edges,
                    "average_degree": round_half_up(avg_degree, 2),
                    "density": round_half_up(density, 4),
                },
                evidence=[
                    f"{E_unique} unique directed dependency pair(s) across {N} node(s) (density {density * 100:.1f}%, avg degree {avg_degree:.2f})."
                ],
                limitations="Static dependency edge counts reflect unique declared pairs, not runtime request volume.",
            ),
            RiskDimensionScore(
                key="criticality",
                label="Dependency Criticality",
                weight=int(round(weights["criticality"])),
                normalized_score=round_half_up(dim2_norm, 4),
                weighted_score=dim2_weighted,
                severity=classify_normalized_risk_level(dim2_norm),
                formula="0.60*peak_hub(v) + 0.40*mean_top3_hub(v); hub(v)=0.35*min(1, in_deg/in_deg_cap) + 0.35*betweenness + 0.30*min(1, upstream/blast_cap)",
                inputs={
                    "evaluated_components": len(eval_entities),
                    "in_deg_cap": round_half_up(in_deg_cap, 2),
                    "blast_cap": round_half_up(blast_cap, 2),
                    "peak_hub_score": round_half_up(peak_hub_score, 4),
                    "mean_top3_hub_score": round_half_up(mean_top3_hub_score, 4),
                },
                evidence=(
                    [
                        f"{h['name']}: hub={h['score']:.2f} (in={h['in_deg']}, betw={h['betweenness']:.2f}, blast={h['upstream']})"
                        for h in hub_scores[:3]
                    ]
                    if (hub_scores and E_unique > 0)
                    else ["No structural dependency hubs identified."]
                ),
                limitations="Excludes binary SPOF flags to prevent double-counting; evaluates topological leverage only.",
            ),
            RiskDimensionScore(
                key="spof",
                label="Structural Articulation & SPOF Candidates",
                weight=int(round(weights["spof"])),
                normalized_score=round_half_up(dim3_norm, 4),
                weighted_score=dim3_weighted,
                severity=classify_normalized_risk_level(dim3_norm),
                formula="0.60*min(1, sum(sev_weight)/max(3, min(8, 0.4*N_eligible))) + 0.40*max(min(1, affected_components/max(2, min(12, N-1))))",
                inputs={
                    "operational_spof_count": len(op_spofs),
                    "spof_eligible_components": len(spof_eligible_entities),
                    "spof_prevalence_cap": round_half_up(spof_prev_cap, 2),
                    "reach_cap": round_half_up(spof_reach_cap, 2),
                    "excluded_artifact_articulations": non_op_articulation_count,
                    "peak_severed_reach": round_half_up(peak_spof_reach, 4),
                },
                evidence=(
                    [
                        f"{s.name} [{s.severity}]: affects {s.affected_components_count} component(s), {s.disconnected_paths_count} severed path(s)"
                        for s in op_spofs[:5]
                    ]
                    if op_spofs
                    else ["No operational runtime Single Points of Failure detected."]
                ),
                limitations="Static analysis identifies structural single points without replica/failover cluster telemetry.",
            ),
            RiskDimensionScore(
                key="cycles",
                label="Cyclic Dependencies",
                weight=int(round(weights["cycles"])),
                normalized_score=round_half_up(dim4_norm, 4),
                weighted_score=dim4_weighted,
                severity=classify_normalized_risk_level(dim4_norm),
                formula="0.55*min(1, (cyclic_nodes/N)/0.50) + 0.45*min(1, max(cycles_count, cyclic_nodes>0?1:0)/4)",
                inputs={
                    "cycles_count": cycles_count,
                    "cyclic_nodes_count": len(cyclic_nodes),
                    "cycle_participation_ratio": round_half_up(cycle_part_ratio, 4),
                },
                evidence=(
                    [
                        f"Cycle: {' -> '.join(c + [c[0]])}"
                        for c in (complexity.simple_cycles or [])[:4]
                    ]
                    if cycles_count > 0
                    else ["No directed circular dependency loops detected (acyclic topology)."]
                ),
                limitations="Reflects static directed dependency loops; runtime call conditions may skip feedback edges.",
            ),
            RiskDimensionScore(
                key="external_exposure",
                label="External Dependency Exposure",
                weight=int(round(weights["external_exposure"])),
                normalized_score=round_half_up(dim5_norm, 4),
                weighted_score=dim5_weighted,
                severity=classify_normalized_risk_level(dim5_norm),
                formula="0.55*min(1, ext_count/max(3, 0.35*N_eval)) + 0.45*min(1, internal_callers_to_ext/max(1, N_eval-ext_in_eval))",
                inputs={
                    "external_systems_count": len(external_entities),
                    "internal_callers_exposed": len(internal_caller_to_ext),
                },
                evidence=(
                    [f"External boundary: {e.name} ({e.technology})" for e in external_entities[:5]]
                    if external_entities
                    else ["No external third-party system boundaries detected."]
                ),
                limitations="Measures boundary exposure without SLA uptime, circuit-breaker, or timeout verification.",
            ),
            RiskDimensionScore(
                key="depth_propagation",
                label="Dependency Depth & Propagation",
                weight=int(round(weights["depth_propagation"])),
                normalized_score=round_half_up(dim6_norm, 4),
                weighted_score=dim6_weighted,
                severity=classify_normalized_risk_level(dim6_norm),
                formula="0.60*min(1, max(0, max_depth-1)/5) + 0.40*min(1, mean_blast_ratio/0.50)",
                inputs={
                    "max_dependency_depth": max_depth,
                    "mean_blast_ratio": round_half_up(mean_blast_ratio, 4),
                },
                evidence=(
                    [
                        f"Longest DAG chain depth: {max_depth} hop(s); mean transitive caller ratio: {mean_blast_ratio * 100:.1f}%."
                    ]
                    if E_unique > 0
                    else ["Zero propagation chains (isolated components)."]
                ),
                limitations="Assumes synchronous failure propagation unless asynchronous decoupling is explicitly modeled.",
            ),
            RiskDimensionScore(
                key="broken_fragile",
                label="Broken or Fragile Dependencies",
                weight=int(round(weights["broken_fragile"])),
                normalized_score=round_half_up(dim7_norm, 4),
                weighted_score=dim7_weighted,
                severity=classify_normalized_risk_level(dim7_norm),
                formula="broken_sev + min(1 - broken_sev, (0.75*unresolved + 0.50*low_conf + 0.35*missing_ev)/max(2, denom) + 0.30*is_limited + 0.25*has_missing_metrics)",
                inputs={
                    "broken_count": broken_count,
                    "dangling_relationships": len(dangling_rels),
                    "unresolved_or_ambiguous": unresolved_count,
                    "low_confidence_edges": low_conf_count,
                    "missing_evidence_edges": missing_ev_count,
                    "limited_architecture": is_limited_arch,
                },
                evidence=(
                    missing_signals
                    + ([f"{low_conf_count} low-confidence dependency edge(s) detected."] if low_conf_count > 0 else [])
                    if (missing_signals or low_conf_count > 0)
                    else ["All modeled dependencies resolve to known components with complete evidence."]
                ),
                limitations="Static resolution gaps reflect unverified code paths or removed dependency targets.",
            ),
        ]

        total_weighted_decimal = sum(
            (Decimal(str(d.weighted_score)) for d in dimensions),
            Decimal("0"),
        )
        total_score = max(
            0.0,
            min(100.0, round_half_up(float(total_weighted_decimal), 1)),
        )
        overall_level = classify_risk_level(total_score)

        incoming_by_target: Dict[str, List[ArchitectureRelationship]] = {}
        pair_rels_map: Dict[Tuple[str, str], List[ArchitectureRelationship]] = {}
        for rel in valid_dep_rels:
            incoming_by_target.setdefault(rel.target, []).append(rel)
            pair_rels_map.setdefault((rel.source, rel.target), []).append(rel)
        is_codebase_input = active_model.inputType == "codebase"

        findings: List[UnifiedRiskFinding] = []

        # 1. Dependency Coupling
        if dim1_weighted > 0:
            top_coupled_rels = sorted(
                valid_dep_rels,
                key=lambda r: (
                    -((metrics_map[r.source].total_degree if r.source in metrics_map else 0)
                      + (metrics_map[r.target].total_degree if r.target in metrics_map else 0)),
                    r.source,
                    r.target,
                    r.id,
                ),
            )[:12]
            rel_ids = sorted(list({r.id for r in top_coupled_rels}))
            related_comp_ids = sorted(list({cid for r in top_coupled_rels for cid in (r.source, r.target)}))
            top_node = min(
                entities,
                key=lambda e: (-(metrics_map[e.id].total_degree if e.id in metrics_map else 0), e.id),
            ) if entities else None
            conf_str, comp_ratio = _summarize_provenance(
                top_coupled_rels,
                entity_id_set,
                check_missing_prov,
                [entity_map[cid] for cid in related_comp_ids if cid in entity_map],
                is_codebase_input,
            )
            findings.append(
                UnifiedRiskFinding(
                    id="finding-coupling-topology",
                    dimension="coupling",
                    title=f"Structural Coupling Profile ({E_unique} unique pairs, avg degree {avg_degree:.2f})",
                    severity=classify_normalized_risk_level(dim1_norm),
                    component_id=top_node.id if top_node else None,
                    component_name=top_node.name if top_node else None,
                    related_component_ids=related_comp_ids,
                    risk_contribution=dim1_weighted,
                    dimension_weighted_score=dim1_weighted,
                    dimension_weight=int(round(weights["coupling"])),
                    triggering_condition=f"E_unique={E_unique} > 0 and N={N} > 1 (avg_degree={avg_degree:.2f}, excess_edges={excess_edges}, density={density * 100:.1f}%)",
                    description=f"{E_unique} unique directed dependency pair(s) connect {N} components with {excess_edges} edge(s) beyond an acyclic forest (density {density * 100:.1f}%).",
                    explanation=f"Normalized coupling score {dim1_norm * 100:.1f}/100 combines average degree ({avg_degree:.2f}/5), excess edges ({excess_edges}/{max(2, N)}), and size-damped density.",
                    evidence_refs=rel_ids[:6],
                    supporting_relationship_ids=rel_ids,
                    source_locations=_dedupe_source_locations([_build_rel_source_location(r) for r in top_coupled_rels], 12),
                    confidence=conf_str,
                    evidence_completeness=comp_ratio,
                    limitations="Static dependency edge counts reflect unique declared pairs, not runtime request volume.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        # 2. Dependency Criticality (top structural hubs)
        if dim2_weighted > 0 and E_unique > 0:
            top_hubs = [h for h in hub_scores[: min(3, len(hub_scores))] if h["score"] > 0]
            for hub in top_hubs:
                inc_rels = sorted(incoming_by_target.get(hub["id"], []), key=lambda r: r.id)
                hub_ent = entity_map.get(hub["id"])
                m_hub = metrics_map.get(hub["id"])
                related_ids = sorted(list(set(m_hub.direct_callers if m_hub else [])))
                rel_ids = sorted(list({r.id for r in inc_rels}))
                conf_str, comp_ratio = _summarize_provenance(
                    inc_rels,
                    entity_id_set,
                    check_missing_prov,
                    [hub_ent] if hub_ent else [],
                    is_codebase_input,
                )
                locs = _dedupe_source_locations(
                    [_build_rel_source_location(r) for r in inc_rels]
                    + ([_build_entity_source_location(hub_ent)] if hub_ent else []),
                    12,
                )
                findings.append(
                    UnifiedRiskFinding(
                        id=f"crit-{hub['id']}",
                        dimension="criticality",
                        title=f"Structural Criticality Hub: {hub['name']}",
                        severity=classify_normalized_risk_level(hub["score"]),
                        component_id=hub["id"],
                        component_name=hub["name"],
                        related_component_ids=related_ids,
                        risk_contribution=dim2_weighted if len(top_hubs) == 1 else None,
                        dimension_weighted_score=dim2_weighted,
                        dimension_weight=int(round(weights["criticality"])),
                        triggering_condition=f"hub(v)=0.35*min(1,{hub['in_deg']}/{round_half_up(in_deg_cap, 2)}) + 0.35*{hub['betweenness']:.2f} + 0.30*min(1,{hub['upstream']}/{round_half_up(blast_cap, 2)}) = {hub['score']:.4f}",
                        description=f"{hub['name']} has structural hub leverage {hub['score']:.2f} ({hub['in_deg']} direct callers, betweenness {hub['betweenness']:.2f}, {hub['upstream']} upstream callers).",
                        explanation=(
                            f"Sole critical hub contributes {dim2_weighted:.2f}/{int(round(weights['criticality']))} weighted points."
                            if len(top_hubs) == 1
                            else f"Top-{len(top_hubs)} hub participating in 0.60*peak + 0.40*mean_top3 aggregation ({dim2_weighted:.2f}/{int(round(weights['criticality']))} dimension pts; non-additive across hubs)."
                        ),
                        evidence_refs=related_ids[:6],
                        supporting_relationship_ids=rel_ids,
                        source_locations=locs,
                        confidence=conf_str,
                        evidence_completeness=comp_ratio,
                        limitations="Excludes binary SPOF flags to prevent double-counting; evaluates topological leverage only.",
                        calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                    )
                )

        # 3. Structural Articulation & SPOF Candidates
        for spof in op_spofs:
            inc_rels = sorted(incoming_by_target.get(spof.component_id, []), key=lambda r: r.id)
            spof_ent = entity_map.get(spof.component_id)
            related_ids = sorted(list(set(spof.severed_components or [])))
            rel_ids = sorted(list({r.id for r in inc_rels}))
            conf_str, comp_ratio = _summarize_provenance(
                inc_rels,
                entity_id_set,
                check_missing_prov,
                [spof_ent] if spof_ent else [],
                is_codebase_input,
            )
            locs = _dedupe_source_locations(
                [_build_rel_source_location(r) for r in inc_rels]
                + ([_build_entity_source_location(spof_ent)] if spof_ent else []),
                12,
            )
            findings.append(
                UnifiedRiskFinding(
                    id=f"spof-{spof.component_id}",
                    dimension="spof",
                    title=f"Operational SPOF Candidate: {spof.name}",
                    severity="LOW" if spof.severity == "NONE" else spof.severity,  # type: ignore[arg-type]
                    component_id=spof.component_id,
                    component_name=spof.name,
                    related_component_ids=related_ids,
                    risk_contribution=dim3_weighted if len(op_spofs) == 1 else None,
                    dimension_weighted_score=dim3_weighted,
                    dimension_weight=int(round(weights["spof"])),
                    triggering_condition=(
                        f"Shared terminal sink with {spof.distinct_direct_callers_count} distinct callers (out_deg=0)"
                        if spof.spof_type == "SHARED_DATASTORE"
                        else f"Counterfactual removal severs {spof.disconnected_paths_count} directed path(s) affecting {spof.affected_components_count} component(s)"
                    ),
                    description=spof.explanation,
                    explanation=(
                        f"Sole operational SPOF contributes {dim3_weighted:.2f}/{int(round(weights['spof']))} weighted points."
                        if len(op_spofs) == 1
                        else f"One of {len(op_spofs)} operational SPOFs sharing {dim3_weighted:.2f}/{int(round(weights['spof']))} dimension pts via capped severity prevalence and max severed reach."
                    ),
                    evidence_refs=list(spof.severed_component_names[:4]),
                    supporting_relationship_ids=rel_ids,
                    source_locations=locs,
                    confidence=conf_str,
                    evidence_completeness=comp_ratio,
                    limitations="Static structural articulation does not verify active-active failover replicas.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )
        excluded_articulations = [
            s
            for s in (analysis.spofs or [])
            if (s.is_structural_articulation_point or s.is_dependency_critical)
            and not s.is_operational_spof_candidate
        ]
        for art in excluded_articulations:
            inc_rels = sorted(incoming_by_target.get(art.component_id, []), key=lambda r: r.id)
            art_ent = entity_map.get(art.component_id)
            related_ids = sorted(list(set(art.severed_components or [])))
            rel_ids = sorted(list({r.id for r in inc_rels}))
            conf_str, comp_ratio = _summarize_provenance(
                inc_rels,
                entity_id_set,
                check_missing_prov,
                [art_ent] if art_ent else [],
                is_codebase_input,
            )
            locs = _dedupe_source_locations(
                [_build_rel_source_location(r) for r in inc_rels]
                + ([_build_entity_source_location(art_ent)] if art_ent else []),
                12,
            )
            findings.append(
                UnifiedRiskFinding(
                    id=f"spof-artifact-{art.component_id}",
                    dimension="spof",
                    title=f"Structural Articulation Artifact (Non-Runtime): {art.name}",
                    severity="LOW",
                    component_id=art.component_id,
                    component_name=art.name,
                    related_component_ids=related_ids,
                    risk_contribution=0.0,
                    dimension_weighted_score=dim3_weighted,
                    dimension_weight=int(round(weights["spof"])),
                    triggering_condition=f"Excluded from operational SPOF score ({art.component_category or 'artifact'}): bridges {art.disconnected_paths_count} static path(s)",
                    description=art.explanation,
                    explanation="Classified as non-runtime code/type/route artifact; contributes 0.0 operational SPOF points.",
                    evidence_refs=list(art.severed_component_names[:4]),
                    supporting_relationship_ids=rel_ids,
                    source_locations=locs,
                    confidence=conf_str,
                    evidence_completeness=comp_ratio,
                    limitations="Excluded from operational SPOF scoring because artifact is not an independently deployable runtime process.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        # 4. Cyclic Dependencies
        simple_cycles = complexity.simple_cycles or []
        single_unique_cycle = len(simple_cycles) == 1 and len(cyclic_nodes) <= len(simple_cycles[0])
        for i, cycle in enumerate(simple_cycles):
            names = [entity_map[cid].name if cid in entity_map else cid for cid in cycle]
            cycle_rels: List[ArchitectureRelationship] = []
            for k in range(len(cycle)):
                u = cycle[k]
                v = cycle[(k + 1) % len(cycle)]
                cycle_rels.extend(pair_rels_map.get((u, v), []))
            cycle_rels.sort(key=lambda r: r.id)
            rel_ids = sorted(list({r.id for r in cycle_rels}))
            related_ids = sorted(list(set(cycle)))
            conf_str, comp_ratio = _summarize_provenance(
                cycle_rels,
                entity_id_set,
                check_missing_prov,
                [entity_map[cid] for cid in related_ids if cid in entity_map],
                is_codebase_input,
            )
            findings.append(
                UnifiedRiskFinding(
                    id=f"cycle-{i}",
                    dimension="cycles",
                    title=f"Circular Dependency Loop ({len(cycle)} components)",
                    severity="CRITICAL" if dim4_norm >= 0.7 else ("HIGH" if dim4_norm >= 0.5 else "MEDIUM"),
                    component_id=cycle[0] if cycle else None,
                    component_name=names[0] if names else None,
                    related_component_ids=related_ids,
                    risk_contribution=dim4_weighted if single_unique_cycle else None,
                    dimension_weighted_score=dim4_weighted,
                    dimension_weight=int(round(weights["cycles"])),
                    triggering_condition=f"Directed feedback cycle of {len(cycle)} component(s); cyclic_nodes={len(cyclic_nodes)}/{N}",
                    description=f"Directed feedback cycle: {' -> '.join(names + [names[0]])}.",
                    explanation=(
                        f"Sole cycle contributes {dim4_weighted:.2f}/{int(round(weights['cycles']))} weighted points."
                        if single_unique_cycle
                        else f"Part of {len(simple_cycles)} cycle(s) sharing {dim4_weighted:.2f}/{int(round(weights['cycles']))} dimension pts."
                    ),
                    evidence_refs=list(cycle),
                    supporting_relationship_ids=rel_ids,
                    source_locations=_dedupe_source_locations([_build_rel_source_location(r) for r in cycle_rels], 12),
                    confidence=conf_str,
                    evidence_completeness=comp_ratio,
                    limitations="Reflects static directed dependency loops; runtime call conditions may skip feedback edges.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )
        if cyclic_nodes and not simple_cycles:
            sorted_cyclic = sorted(list(cyclic_nodes))
            scc_rels = sorted(
                [r for r in valid_dep_rels if r.source in cyclic_nodes and r.target in cyclic_nodes],
                key=lambda r: r.id,
            )
            rel_ids = sorted(list({r.id for r in scc_rels}))
            conf_str, comp_ratio = _summarize_provenance(
                scc_rels,
                entity_id_set,
                check_missing_prov,
                [entity_map[cid] for cid in sorted_cyclic if cid in entity_map],
                is_codebase_input,
            )
            findings.append(
                UnifiedRiskFinding(
                    id="cycle-scc-0",
                    dimension="cycles",
                    title=f"Strongly Connected Cycle Component ({len(sorted_cyclic)} components)",
                    severity=classify_normalized_risk_level(dim4_norm),
                    component_id=sorted_cyclic[0],
                    component_name=entity_map[sorted_cyclic[0]].name if sorted_cyclic[0] in entity_map else sorted_cyclic[0],
                    related_component_ids=sorted_cyclic,
                    risk_contribution=dim4_weighted,
                    dimension_weighted_score=dim4_weighted,
                    dimension_weight=int(round(weights["cycles"])),
                    triggering_condition=f"Tarjan SCC identified {len(sorted_cyclic)} cyclic node(s)",
                    description=f"Circular dependency subgraph involving: {', '.join(entity_map[cid].name if cid in entity_map else cid for cid in sorted_cyclic)}.",
                    evidence_refs=sorted_cyclic,
                    supporting_relationship_ids=rel_ids,
                    source_locations=_dedupe_source_locations([_build_rel_source_location(r) for r in scc_rels], 12),
                    confidence=conf_str,
                    evidence_completeness=comp_ratio,
                    limitations="Reflects static directed dependency loops; runtime call conditions may skip feedback edges.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        # 5. External Dependency Exposure
        if external_entities:
            ext_items = []
            for ext in external_entities:
                ext_rels = sorted(
                    [r for r in valid_dep_rels if r.target == ext.id and r.source not in ext_id_set],
                    key=lambda r: r.id,
                )
                callers = sorted(list({r.source for r in ext_rels}))
                ext_items.append((ext, ext_rels, callers))
            ext_items.sort(key=lambda tup: (-len(tup[2]), tup[0].id))

            for ext, ext_rels, callers in ext_items:
                rel_ids = sorted(list({r.id for r in ext_rels}))
                conf_str, comp_ratio = _summarize_provenance(
                    ext_rels, entity_id_set, check_missing_prov, [ext], is_codebase_input
                )
                locs = _dedupe_source_locations(
                    [_build_rel_source_location(r) for r in ext_rels]
                    + [_build_entity_source_location(ext)],
                    12,
                )
                findings.append(
                    UnifiedRiskFinding(
                        id=f"ext-{ext.id}",
                        dimension="external_exposure",
                        title=f"External Boundary Exposure: {ext.name}",
                        severity=classify_normalized_risk_level(dim5_norm),
                        component_id=ext.id,
                        component_name=ext.name,
                        related_component_ids=callers,
                        risk_contribution=dim5_weighted if len(external_entities) == 1 else None,
                        dimension_weighted_score=dim5_weighted,
                        dimension_weight=int(round(weights["external_exposure"])),
                        triggering_condition=f"External boundary entity targeted by {len(callers)} internal caller(s)",
                        description=(
                            f"External system {ext.name} ({ext.technology}) is called by {len(callers)} internal component(s): {', '.join(entity_map[c].name if c in entity_map else c for c in callers)}."
                            if callers
                            else f"External boundary {ext.name} ({ext.technology}) declared with 0 mapped internal callers."
                        ),
                        explanation=(
                            f"Sole external boundary contributes {dim5_weighted:.2f}/{int(round(weights['external_exposure']))} weighted points."
                            if len(external_entities) == 1
                            else f"One of {len(external_entities)} external boundaries contributing {dim5_weighted:.2f}/{int(round(weights['external_exposure']))} dimension pts."
                        ),
                        evidence_refs=rel_ids[:6] if rel_ids else [ext.name],
                        supporting_relationship_ids=rel_ids,
                        source_locations=locs,
                        confidence=conf_str,
                        evidence_completeness=comp_ratio,
                        limitations="Measures boundary exposure without SLA uptime, circuit-breaker, or timeout verification.",
                        calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                    )
                )

        # 6. Dependency Depth & Propagation
        if dim6_weighted > 0 and E_unique > 0:
            candidate_pool = eval_entities if eval_entities else entities
            peak_ent = None
            peak_depth_val = -1
            peak_up_val = -1
            for ent in candidate_pool:
                m = metrics_map.get(ent.id)
                d_val = max(m.max_dependency_depth if m else 0, m.max_propagation_depth if m else 0)
                u_val = m.upstream_callers_count if m else 0
                if (
                    peak_ent is None
                    or d_val > peak_depth_val
                    or (d_val == peak_depth_val and u_val > peak_up_val)
                    or (d_val == peak_depth_val and u_val == peak_up_val and ent.id < peak_ent.id)
                ):
                    peak_depth_val = d_val
                    peak_up_val = u_val
                    peak_ent = ent
            peak_metrics = metrics_map.get(peak_ent.id) if peak_ent else None
            chain = (
                list(peak_metrics.longest_upstream_path)
                if (peak_metrics and (peak_metrics.max_propagation_depth or 0) > (peak_metrics.max_dependency_depth or 0))
                else (list(peak_metrics.longest_downstream_path) if peak_metrics else [])
            )
            chain_rels: List[ArchitectureRelationship] = []
            for k in range(len(chain) - 1):
                chain_rels.extend(pair_rels_map.get((chain[k], chain[k + 1]), []))
            chain_rels.sort(key=lambda r: r.id)
            rel_ids = sorted(list({r.id for r in chain_rels}))
            related_ids = sorted(list(set(chain)))
            conf_str, comp_ratio = _summarize_provenance(
                chain_rels,
                entity_id_set,
                check_missing_prov,
                [entity_map[cid] for cid in related_ids if cid in entity_map],
                is_codebase_input,
            )
            findings.append(
                UnifiedRiskFinding(
                    id="finding-depth-propagation",
                    dimension="depth_propagation",
                    title=f"Deep Dependency Propagation Chain (Max Depth {max_depth} hops)",
                    severity=classify_normalized_risk_level(dim6_norm),
                    component_id=peak_ent.id if peak_ent else None,
                    component_name=peak_ent.name if peak_ent else None,
                    related_component_ids=related_ids,
                    risk_contribution=dim6_weighted,
                    dimension_weighted_score=dim6_weighted,
                    dimension_weight=int(round(weights["depth_propagation"])),
                    triggering_condition=f"max_dependency_depth={max_depth}, mean_blast_ratio={mean_blast_ratio * 100:.1f}%",
                    description=(
                        f"Longest DAG chain spans {max_depth} hop(s) along {' -> '.join(entity_map[cid].name if cid in entity_map else cid for cid in chain)} (mean transitive caller ratio {mean_blast_ratio * 100:.1f}%)."
                        if len(chain) > 1
                        else f"Longest DAG chain spans {max_depth} hop(s) with mean transitive caller ratio {mean_blast_ratio * 100:.1f}%."
                    ),
                    explanation=f"Full propagation dimension contributes {dim6_weighted:.2f}/{int(round(weights['depth_propagation']))} weighted points.",
                    evidence_refs=rel_ids[:6] if rel_ids else chain,
                    supporting_relationship_ids=rel_ids,
                    source_locations=_dedupe_source_locations([_build_rel_source_location(r) for r in chain_rels], 12),
                    confidence=conf_str,
                    evidence_completeness=comp_ratio,
                    limitations="Assumes synchronous failure propagation unless asynchronous decoupling is explicitly modeled.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        # 7. Broken or Fragile Dependencies & Evidence Gaps (granular sub-findings)
        unresolved_rels: List[ArchitectureRelationship] = []
        low_conf_rels: List[ArchitectureRelationship] = []
        missing_ev_rels: List[ArchitectureRelationship] = []
        for rel in valid_dep_rels:
            res_status = str(
                rel.resolutionStatus
                or (rel.sourceEvidence.resolutionStatus if rel.sourceEvidence else "")
                or ""
            ).upper()
            if res_status in ("UNRESOLVED", "AMBIGUOUS"):
                unresolved_rels.append(rel)
            label, score = _extract_confidence_info(rel)
            if label == "LOW" or (score is not None and score < 0.5):
                low_conf_rels.append(rel)
            has_file = bool(rel.sourceEvidence and rel.sourceEvidence.file)
            has_conf = label is not None or score is not None
            if check_missing_prov and not has_file and not has_conf:
                missing_ev_rels.append(rel)

        broken_deps_list = broken_dependencies or []
        broken_sub_count = sum(
            [
                extra_broken > 0,
                len(dangling_rels) > 0,
                len(unresolved_rels) > 0,
                len(low_conf_rels) > 0,
                len(missing_ev_rels) > 0,
                is_limited_arch,
            ]
        )
        broken_risk_contrib = dim7_weighted if broken_sub_count == 1 else None

        if extra_broken > 0:
            caller_names = {b["callerName"] for b in broken_deps_list}
            caller_entities = [e for e in entities if e.name in caller_names]
            broken_pairs_txt = ", ".join(
                f"{b['callerName']} -> {b['missingTargetName']}" for b in broken_deps_list
            )
            findings.append(
                UnifiedRiskFinding(
                    id="broken-fragile-removed",
                    dimension="broken_fragile",
                    title=f"Broken Required Dependency Targets ({extra_broken})",
                    severity=classify_normalized_risk_level(max(dim7_norm, 0.5)),
                    component_id=caller_entities[0].id if caller_entities else None,
                    component_name=caller_entities[0].name if caller_entities else None,
                    related_component_ids=sorted([e.id for e in caller_entities]),
                    risk_contribution=broken_risk_contrib,
                    dimension_weighted_score=dim7_weighted,
                    dimension_weight=int(round(weights["broken_fragile"])),
                    triggering_condition=f"{extra_broken} required dependency target(s) removed while caller(s) remain active",
                    description=f"Active callers still depend on removed targets: {broken_pairs_txt}.",
                    evidence_refs=[f"{b['callerName']}->{b['missingTargetName']}" for b in broken_deps_list],
                    supporting_relationship_ids=[],
                    source_locations=_dedupe_source_locations([_build_entity_source_location(e) for e in caller_entities], 12),
                    confidence="HIGH",
                    evidence_completeness=1.0 if (not is_codebase_input or any(_build_entity_source_location(e) is not None for e in caller_entities)) else 0.0,
                    limitations="Simulated/diff structural breakage identified from remaining dependency declarations.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        if dangling_rels:
            sorted_dangling = sorted(dangling_rels, key=lambda r: r.id)
            rel_ids = [r.id for r in sorted_dangling]
            related_ids = sorted(
                list({cid for r in sorted_dangling for cid in (r.source, r.target) if cid in entity_id_set})
            )
            findings.append(
                UnifiedRiskFinding(
                    id="broken-fragile-dangling",
                    dimension="broken_fragile",
                    title=f"Dangling Relationship Endpoints ({len(dangling_rels)})",
                    severity=classify_normalized_risk_level(dim7_norm),
                    component_id=related_ids[0] if related_ids else None,
                    component_name=entity_map[related_ids[0]].name if (related_ids and related_ids[0] in entity_map) else None,
                    related_component_ids=related_ids,
                    risk_contribution=broken_risk_contrib,
                    dimension_weighted_score=dim7_weighted,
                    dimension_weight=int(round(weights["broken_fragile"])),
                    triggering_condition=f"{len(dangling_rels)} relationship(s) reference missing source or target entities",
                    description=f"{len(dangling_rels)} relationship(s) reference endpoints absent from entities: {', '.join(rel_ids[:5])}.",
                    evidence_refs=rel_ids[:6],
                    supporting_relationship_ids=rel_ids,
                    source_locations=_dedupe_source_locations([_build_rel_source_location(r) for r in sorted_dangling], 12),
                    confidence="HIGH",
                    evidence_completeness=0.0,
                    limitations="Missing target entities prevent end-to-end topology resolution.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        if unresolved_rels:
            sorted_unres = sorted(unresolved_rels, key=lambda r: r.id)
            rel_ids = [r.id for r in sorted_unres]
            related_ids = sorted(list({cid for r in sorted_unres for cid in (r.source, r.target)}))
            conf_str, _ = _summarize_provenance(sorted_unres, entity_id_set, check_missing_prov, [], is_codebase_input)
            findings.append(
                UnifiedRiskFinding(
                    id="broken-fragile-unresolved",
                    dimension="broken_fragile",
                    title=f"Unresolved or Ambiguous Static References ({len(unresolved_rels)})",
                    severity=classify_normalized_risk_level(dim7_norm),
                    component_id=related_ids[0] if related_ids else None,
                    component_name=entity_map[related_ids[0]].name if (related_ids and related_ids[0] in entity_map) else None,
                    related_component_ids=related_ids,
                    risk_contribution=broken_risk_contrib,
                    dimension_weighted_score=dim7_weighted,
                    dimension_weight=int(round(weights["broken_fragile"])),
                    triggering_condition=f"{len(unresolved_rels)} dependency edge(s) marked UNRESOLVED or AMBIGUOUS",
                    description=f"{len(unresolved_rels)} dependency edge(s) could not be uniquely resolved statically (UNRESOLVED/AMBIGUOUS).",
                    evidence_refs=rel_ids[:6],
                    supporting_relationship_ids=rel_ids,
                    source_locations=_dedupe_source_locations([_build_rel_source_location(r) for r in sorted_unres], 12),
                    confidence=conf_str,
                    evidence_completeness=0.0,
                    limitations="Indicates static symbol resolution ambiguity rather than confirmed runtime invocation failure.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        if low_conf_rels:
            sorted_low = sorted(low_conf_rels, key=lambda r: r.id)
            rel_ids = [r.id for r in sorted_low]
            related_ids = sorted(list({cid for r in sorted_low for cid in (r.source, r.target)}))
            _, comp_ratio = _summarize_provenance(sorted_low, entity_id_set, check_missing_prov, [], is_codebase_input)
            findings.append(
                UnifiedRiskFinding(
                    id="broken-fragile-low-confidence",
                    dimension="broken_fragile",
                    title=f"Low-Confidence Dependency Edges ({len(low_conf_rels)})",
                    severity=classify_normalized_risk_level(dim7_norm),
                    component_id=related_ids[0] if related_ids else None,
                    component_name=entity_map[related_ids[0]].name if (related_ids and related_ids[0] in entity_map) else None,
                    related_component_ids=related_ids,
                    risk_contribution=broken_risk_contrib,
                    dimension_weighted_score=dim7_weighted,
                    dimension_weight=int(round(weights["broken_fragile"])),
                    triggering_condition=f"{len(low_conf_rels)} dependency edge(s) carry LOW confidence or score < 0.5",
                    description=f"{len(low_conf_rels)} dependency edge(s) rely on low-confidence static inference.",
                    evidence_refs=rel_ids[:6],
                    supporting_relationship_ids=rel_ids,
                    source_locations=_dedupe_source_locations([_build_rel_source_location(r) for r in sorted_low], 12),
                    confidence="LOW",
                    evidence_completeness=comp_ratio,
                    limitations="Low-confidence static heuristic links require manual code verification.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        if missing_ev_rels:
            sorted_miss = sorted(missing_ev_rels, key=lambda r: r.id)
            rel_ids = [r.id for r in sorted_miss]
            related_ids = sorted(list({cid for r in sorted_miss for cid in (r.source, r.target)}))
            findings.append(
                UnifiedRiskFinding(
                    id="broken-fragile-missing-evidence",
                    dimension="broken_fragile",
                    title=f"Dependencies Lacking File & Confidence Evidence ({len(missing_ev_rels)})",
                    severity=classify_normalized_risk_level(dim7_norm),
                    component_id=related_ids[0] if related_ids else None,
                    component_name=entity_map[related_ids[0]].name if (related_ids and related_ids[0] in entity_map) else None,
                    related_component_ids=related_ids,
                    risk_contribution=broken_risk_contrib,
                    dimension_weighted_score=dim7_weighted,
                    dimension_weight=int(round(weights["broken_fragile"])),
                    triggering_condition=f"{len(missing_ev_rels)} dependency edge(s) lack both file evidence and confidence metadata",
                    description=f"{len(missing_ev_rels)} dependency edge(s) in provenance-checked model lack source file and confidence attribution.",
                    evidence_refs=rel_ids[:6],
                    supporting_relationship_ids=rel_ids,
                    source_locations=[],
                    confidence="UNAVAILABLE",
                    evidence_completeness=0.0,
                    limitations="Absence of extracted source file and confidence prevents line-level traceability.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        if is_limited_arch:
            findings.append(
                UnifiedRiskFinding(
                    id="broken-fragile-limited-arch",
                    dimension="broken_fragile",
                    title="Limited Architecture Coverage Reported",
                    severity=classify_normalized_risk_level(dim7_norm),
                    related_component_ids=[],
                    risk_contribution=broken_risk_contrib,
                    dimension_weighted_score=dim7_weighted,
                    dimension_weight=int(round(weights["broken_fragile"])),
                    triggering_condition="architecture.isLimitedArchitecture == true (+0.30 Dim 7 penalty)",
                    description=active_model.limitedArchitectureReason or "Limited architecture extraction coverage reported.",
                    evidence_refs=["limited-architecture"],
                    supporting_relationship_ids=[],
                    source_locations=[],
                    confidence="LOW",
                    evidence_completeness=evidence_completeness,
                    limitations="Partial repository coverage means unparsed dependencies may exist outside analyzed files.",
                    calculation_version=UNIFIED_RISK_FORMULA_VERSION,
                )
            )

        # Component-Level Local 7-Dimension Exposure Attributions
        component_attributions: Dict[str, ComponentRiskAttribution] = {}
        valid_rel_by_node: Dict[str, List[ArchitectureRelationship]] = {}
        dangling_by_node: Dict[str, List[ArchitectureRelationship]] = {}
        for rel in valid_dep_rels:
            valid_rel_by_node.setdefault(rel.source, []).append(rel)
            if rel.target != rel.source:
                valid_rel_by_node.setdefault(rel.target, []).append(rel)
        for rel in dangling_rels:
            if rel.source in entity_id_set:
                dangling_by_node.setdefault(rel.source, []).append(rel)
            if rel.target != rel.source and rel.target in entity_id_set:
                dangling_by_node.setdefault(rel.target, []).append(rel)

        op_spof_map = {s.component_id: s for s in op_spofs}
        hub_map = {h["id"]: float(h["score"]) for h in hub_scores}

        for ent in entities:
            cls_info = cls_cache[ent.id]
            m = metrics_map.get(ent.id)
            inc_valid_rels = sorted(valid_rel_by_node.get(ent.id, []), key=lambda r: r.id)
            node_dangling = dangling_by_node.get(ent.id, [])
            node_broken_count = len(node_dangling) + sum(
                1 for b in broken_deps_list if b["callerName"] == ent.name
            )

            c_dim1 = (
                round_half_up(clamp01((m.total_degree if m else 0) / 5.0) * weights["coupling"], 2)
                if (E_unique > 0 and N > 1)
                else 0.0
            )
            c_dim2 = (
                round_half_up(clamp01(hub_map.get(ent.id, 0.0)) * weights["criticality"], 2)
                if (E_unique > 0 and ent.id in eval_id_set)
                else 0.0
            )
            spof_item = op_spof_map.get(ent.id)
            c_dim3 = (
                round_half_up(
                    clamp01(
                        0.60 * _SPOF_SEVERITY_WEIGHT.get(spof_item.severity, 0.5)
                        + 0.40 * clamp01((spof_item.affected_components_count or 0) / spof_reach_cap)
                    )
                    * weights["spof"],
                    2,
                )
                if spof_item
                else 0.0
            )
            c_dim4 = round_half_up(1.0 * weights["cycles"], 2) if ent.id in cyclic_nodes else 0.0

            c_dim5_norm = 0.0
            if ent.id in ext_id_set:
                callers_to_this_ext = {
                    r.source for r in inc_valid_rels if r.target == ent.id and r.source not in ext_id_set
                }
                if callers_to_this_ext:
                    c_dim5_norm = clamp01(0.55 + 0.45 * clamp01(len(callers_to_this_ext) / internal_pool_count))
            else:
                ext_targets = {
                    r.target for r in inc_valid_rels if r.source == ent.id and r.target in ext_id_set
                }
                if ext_targets:
                    c_dim5_norm = clamp01(len(ext_targets) / max(2.0, float(len(external_entities))))
            c_dim5 = round_half_up(c_dim5_norm * weights["external_exposure"], 2)

            c_dim6_norm = 0.0
            if E_unique > 0 and N > 1 and inc_valid_rels:
                node_max_chain = max(m.max_dependency_depth if m else 0, m.max_propagation_depth if m else 0)
                node_blast_ratio = (m.upstream_callers_count if m else 0) / max(3.0, float(N - 1))
                c_dim6_norm = clamp01(
                    0.60 * clamp01(max(0, node_max_chain - 1) / 5.0)
                    + 0.40 * clamp01(node_blast_ratio / 0.50)
                )
            c_dim6 = round_half_up(c_dim6_norm * weights["depth_propagation"], 2)

            node_unres = 0
            node_low_conf = 0
            node_miss_ev = 0
            for r in inc_valid_rels:
                rs = str(
                    r.resolutionStatus or (r.sourceEvidence.resolutionStatus if r.sourceEvidence else "") or ""
                ).upper()
                if rs in ("UNRESOLVED", "AMBIGUOUS"):
                    node_unres += 1
                lbl, scr = _extract_confidence_info(r)
                if lbl == "LOW" or (scr is not None and scr < 0.5):
                    node_low_conf += 1
                has_f = bool(r.sourceEvidence and r.sourceEvidence.file)
                has_c = lbl is not None or scr is not None
                if check_missing_prov and not has_f and not has_c:
                    node_miss_ev += 1

            node_denom = max(1, len(inc_valid_rels) + node_broken_count)
            node_broken_sev = (
                clamp01(0.45 + 0.55 * clamp01(node_broken_count / max(2.0, 0.30 * max(1, len(inc_valid_rels)))))
                if node_broken_count > 0
                else 0.0
            )
            node_fragile_w = (0.75 * node_unres + 0.50 * node_low_conf + 0.35 * node_miss_ev) / max(2.0, float(node_denom))
            c_dim7_norm = clamp01(node_broken_sev + min(1.0 - node_broken_sev, node_fragile_w + limited_penalty + signal_penalty))
            c_dim7 = round_half_up(c_dim7_norm * weights["broken_fragile"], 2)

            dim_scores_map = {
                "coupling": c_dim1,
                "criticality": c_dim2,
                "spof": c_dim3,
                "cycles": c_dim4,
                "external_exposure": c_dim5,
                "depth_propagation": c_dim6,
                "broken_fragile": c_dim7,
            }
            local_total = max(0.0, min(100.0, round_half_up(c_dim1 + c_dim2 + c_dim3 + c_dim4 + c_dim5 + c_dim6 + c_dim7, 1)))

            comp_ev_comp = 1.0
            if is_limited_arch:
                comp_ev_comp = 0.5
            elif check_missing_prov and (len(inc_valid_rels) + node_broken_count) > 0:
                comp_ev_comp = clamp01(1.0 - (node_broken_count + node_unres + node_miss_ev) / max(1, len(inc_valid_rels) + node_broken_count))
            elif node_broken_count > 0:
                comp_ev_comp = clamp01(1.0 - node_broken_count / node_denom)
            elif (
                len(inc_valid_rels) == 0
                and is_codebase_input
                and not (ent.sourceEvidence and ent.sourceEvidence.file)
                and not (ent.metadata or {}).get("filePath")
            ):
                comp_ev_comp = 0.5
            comp_ev_comp = round_half_up(comp_ev_comp, 2)

            related_finding_ids = [
                f.id for f in findings if f.component_id == ent.id or ent.id in (f.related_component_ids or [])
            ]
            comp_locs = _dedupe_source_locations(
                [_build_entity_source_location(ent)]
                + [_build_rel_source_location(r) for r in inc_valid_rels]
                + [_build_rel_source_location(r) for r in node_dangling],
                8,
            )
            component_attributions[ent.id] = ComponentRiskAttribution(
                component_id=ent.id,
                component_name=ent.name,
                component_type=ent.type,
                component_category=cls_info["component_category"],
                is_runtime_component=bool(cls_info["is_runtime_component"]),
                operational_spof_eligible=bool(cls_info["operational_spof_eligible"]),
                local_score_0_to_100=local_total,
                risk_level=classify_risk_level(local_total),
                dimension_scores=dim_scores_map,
                evidence_completeness=comp_ev_comp,
                finding_ids=related_finding_ids,
                source_locations=comp_locs,
                attribution_basis="local_7dim_exposure_v1",
                limitations="Evaluates the 7 Phase 2 dimensions on component-scoped topology and incident edges; global metrics are nonlinear so component scores do not sum to system_risk.score.",
            )

        summary = (
            f"Composite Structural Risk Score: {total_score}/100 [{overall_level}] "
            f"(Status: {assessment_status}, Evidence Completeness: {round(evidence_completeness * 100)}%)."
        )

        return UnifiedRiskAssessment(
            score=total_score,
            risk_level=overall_level,
            assessment_status=assessment_status,
            evidence_completeness=evidence_completeness,
            missing_signals=list(dict.fromkeys(missing_signals)),
            formula_version=UNIFIED_RISK_FORMULA_VERSION,
            weights={k: int(round(v)) for k, v in weights.items()},
            dimensions=dimensions,
            findings=findings,
            component_attributions=component_attributions,
            summary=summary,
        )

    @classmethod
    def build_component_risk_summaries(
        cls,
        analysis: Objective2AnalysisResult,
        assessment: UnifiedRiskAssessment,
    ) -> Dict[str, ComponentRiskSummary]:
        """Projects canonical component_attributions into ComponentRiskSummary records."""
        out: Dict[str, ComponentRiskSummary] = {}
        crit_map = {c.component_id: c for c in (analysis.critical_components or [])}
        spof_map = {s.component_id: s for s in (analysis.spofs or [])}
        cyclic_nodes = _compute_cyclic_nodes(analysis)
        attrs = assessment.component_attributions or {}

        for ent in (analysis.architecture.entities if analysis.architecture else []):
            cid = ent.id
            attr = attrs.get(cid)
            crit = crit_map.get(cid)
            is_spof = spof_map[cid].is_spof if cid in spof_map else False
            is_critical = (crit.criticality_tier in ("CRITICAL", "HIGH")) if crit else False
            is_in_cycle = cid in cyclic_nodes
            local_score = attr.local_score_0_to_100 if attr else 0.0
            risk_score_norm = round_half_up(min(1.0, local_score / 100.0), 3)
            risk_lvl: RiskLevel = attr.risk_level if attr else classify_risk_level(local_score)

            ev: List[str] = []
            if attr:
                ds = attr.dimension_scores
                if ds.get("spof", 0) > 0:
                    ev.append(f"Operational SPOF candidate exposure ({ds['spof']:.1f}/20 pts).")
                if ds.get("cycles", 0) > 0:
                    ev.append(f"Participates in a circular dependency cycle ({ds['cycles']:.1f}/16 pts).")
                if ds.get("criticality", 0) > 0:
                    ev.append(f"Structural hub criticality leverage ({ds['criticality']:.1f}/16 pts).")
                if ds.get("broken_fragile", 0) > 0:
                    ev.append(f"Broken, dangling, or incomplete dependency evidence ({ds['broken_fragile']:.1f}/14 pts).")
                if ds.get("depth_propagation", 0) > 0:
                    ev.append(f"Propagation chain & upstream blast exposure ({ds['depth_propagation']:.1f}/10 pts).")
                if ds.get("external_exposure", 0) > 0:
                    ev.append(f"External third-party boundary exposure ({ds['external_exposure']:.1f}/8 pts).")
                if ds.get("coupling", 0) > 0:
                    ev.append(f"Component dependency coupling ({ds['coupling']:.1f}/16 pts).")
            if not ev:
                ev.append("No structural risk dimensions triggered (isolated or zero incident risk).")

            out[cid] = ComponentRiskSummary(
                component_id=cid,
                name=ent.name,
                type=ent.type,
                risk_level=risk_lvl,
                risk_score=risk_score_norm,
                is_spof=is_spof,
                is_critical=is_critical,
                is_in_cycle=is_in_cycle,
                evidence=ev,
                dimension_scores=dict(attr.dimension_scores) if attr else {},
                evidence_completeness=attr.evidence_completeness if attr else None,
                attribution_basis=attr.attribution_basis if attr else "local_7dim_exposure_v1",
            )
        return out

    @classmethod
    def compute_delta_and_ledger(
        cls,
        current_model: ArchitectureModel,
        current_analysis: Objective2AnalysisResult,
        hypothetical_model: ArchitectureModel,
        hypothetical_analysis: Objective2AnalysisResult,
        removed_entities: Optional[List[ArchitectureEntity]] = None,
    ) -> Dict[str, Any]:
        curr_assessment = current_analysis.system_risk or cls.compute_unified_risk(
            current_analysis, current_model
        )

        hypo_entity_ids = {e.id for e in hypothetical_model.entities}
        curr_entity_map = {e.id: e for e in current_model.entities}
        broken_dependencies: List[Dict[str, str]] = []
        seen_broken: Set[str] = set()
        current_dep_rels = GraphProjectionService.get_dependency_relationships(current_model)

        for rem in removed_entities or []:
            for rel in current_dep_rels:
                if rel.target == rem.id and rel.source in hypo_entity_ids:
                    caller_name = curr_entity_map[rel.source].name if rel.source in curr_entity_map else rel.source
                    key = f"{caller_name}->{rem.name}"
                    if key not in seen_broken:
                        seen_broken.add(key)
                        broken_dependencies.append(
                            {"callerName": caller_name, "missingTargetName": rem.name}
                        )
        broken_dependencies.sort(key=lambda b: (b["callerName"], b["missingTargetName"]))

        # Canonical Objective 2 risk evaluates strictly the target/hypothetical model.
        # Unresolved baseline caller contracts are surfaced via broken_dependencies and caller_breakage_exposure separately.
        hypo_assessment = hypothetical_analysis.system_risk or cls.compute_unified_risk(
            hypothetical_analysis,
            hypothetical_model,
        )

        curr_score = curr_assessment.score
        hypo_score = hypo_assessment.score
        risk_delta = round_half_up(hypo_score - curr_score, 1)
        ledger: List[ModeledRiskFactorItem] = []
        curr_dim_map = {d.key: d for d in curr_assessment.dimensions}

        for h_dim in hypo_assessment.dimensions:
            c_dim = curr_dim_map.get(h_dim.key)
            c_weighted = c_dim.weighted_score if c_dim else 0.0
            pts = round_half_up(h_dim.weighted_score - c_weighted, 1)

            if abs(pts) < 0.05:
                continue

            if h_dim.key == "coupling":
                ev_cnt = abs(
                    int(h_dim.inputs.get("unique_dependency_edges", 0))
                    - int((c_dim.inputs.get("unique_dependency_edges", 0) if c_dim else 0))
                )
                ledger.append(
                    ModeledRiskFactorItem(
                        factor="Increased Dependency Coupling" if pts > 0 else "Reduced Dependency Coupling",
                        points=pts,
                        description=(
                            f"Dependency coupling contribution shifted from {c_weighted:.1f} to {h_dim.weighted_score:.1f} pts."
                            if pts > 0
                            else f"Decoupled dependency graph wiring ({c_weighted:.1f} -> {h_dim.weighted_score:.1f} pts)."
                        ),
                        evidenceCount=ev_cnt,
                    )
                )
            elif h_dim.key == "criticality":
                ledger.append(
                    ModeledRiskFactorItem(
                        factor="Increased Centrality Concentration" if pts > 0 else "Reduced Centrality Concentration",
                        points=pts,
                        description=f"Structural hub criticality shifted from {c_weighted:.1f} to {h_dim.weighted_score:.1f} pts.",
                        evidenceCount=1,
                    )
                )
            elif h_dim.key == "spof":
                diff_spof = int(h_dim.inputs.get("operational_spof_count", 0)) - int(
                    (c_dim.inputs.get("operational_spof_count", 0) if c_dim else 0)
                )
                ledger.append(
                    ModeledRiskFactorItem(
                        factor=(
                            "Single Point of Failure Exposure Increased"
                            if pts > 0
                            else "Single Point of Failure Exposure Reduced"
                        ),
                        points=pts,
                        description=f"Operational SPOF exposure shifted from {c_weighted:.1f} to {h_dim.weighted_score:.1f} pts.",
                        evidenceCount=abs(diff_spof) or 1,
                    )
                )
            elif h_dim.key == "cycles":
                diff_cyc = int(h_dim.inputs.get("cycles_count", 0)) - int(
                    (c_dim.inputs.get("cycles_count", 0) if c_dim else 0)
                )
                ledger.append(
                    ModeledRiskFactorItem(
                        factor="Circular Dependency Loop Created" if pts > 0 else "Circular Dependency Resolved",
                        points=pts,
                        description=f"Directed cycle risk shifted from {c_weighted:.1f} to {h_dim.weighted_score:.1f} pts.",
                        evidenceCount=abs(diff_cyc) or 1,
                    )
                )
            elif h_dim.key == "external_exposure":
                diff_ext = int(h_dim.inputs.get("external_systems_count", 0)) - int(
                    (c_dim.inputs.get("external_systems_count", 0) if c_dim else 0)
                )
                ledger.append(
                    ModeledRiskFactorItem(
                        factor=(
                            "Third-Party External Exposure Added"
                            if pts > 0
                            else "External Dependency Exposure Decommissioned"
                        ),
                        points=pts,
                        description=f"External boundary risk shifted from {c_weighted:.1f} to {h_dim.weighted_score:.1f} pts.",
                        evidenceCount=abs(diff_ext) or 1,
                    )
                )
            elif h_dim.key == "depth_propagation":
                ledger.append(
                    ModeledRiskFactorItem(
                        factor="Dependency Chain Depth Increased" if pts > 0 else "Dependency Propagation Depth Reduced",
                        points=pts,
                        description=f"Transitive depth & blast propagation shifted from {c_weighted:.1f} to {h_dim.weighted_score:.1f} pts.",
                        evidenceCount=1,
                    )
                )
            elif h_dim.key == "broken_fragile":
                ledger.append(
                    ModeledRiskFactorItem(
                        factor="Dependency Evidence Stability Shift",
                        points=pts,
                        description=f"Broken/fragile dependency contribution shifted from {c_weighted:.1f} to {h_dim.weighted_score:.1f} pts.",
                        evidenceCount=1,
                    )
                )

        if ledger:
            ledger_sum = round_half_up(sum(item.points for item in ledger), 1)
            reconciliation_residual = round_half_up(risk_delta - ledger_sum, 1)
            if abs(reconciliation_residual) >= 0.05:
                ledger[0].points = round_half_up(ledger[0].points + reconciliation_residual, 1)
                ledger_sum = round_half_up(sum(item.points for item in ledger), 1)
                reconciliation_residual = round_half_up(risk_delta - ledger_sum, 1)
        else:
            ledger.append(
                ModeledRiskFactorItem(
                    factor="Neutral Architecture Adjustment",
                    points=risk_delta,
                    description="Proposed changes produced negligible shift across the 7 canonical structural risk dimensions.",
                    evidenceCount=0,
                )
            )
            reconciliation_residual = 0.0

        caller_breakage_exposure = cls.compute_caller_breakage_exposure(
            curr_score, hypo_score, broken_dependencies
        )

        return {
            "current_assessment": curr_assessment,
            "hypothetical_assessment": hypo_assessment,
            "current_risk_score": curr_score,
            "hypothetical_risk_score": hypo_score,
            "risk_delta": risk_delta,
            "current_risk_level": curr_assessment.risk_level,
            "hypothetical_risk_level": classify_risk_level(hypo_score),
            "broken_dependencies": broken_dependencies,
            "caller_breakage_exposure": caller_breakage_exposure,
            "ledger": ledger,
            "reconciliation_residual": reconciliation_residual,
        }

    @classmethod
    def compute_caller_breakage_exposure(
        cls,
        baseline_score: float,
        canonical_score: float,
        broken_dependencies: List[Dict[str, str]],
    ):
        from ..models.schemas import CallerBreakageExposure

        count = len(broken_dependencies)
        callers = sorted({b["callerName"] for b in broken_dependencies if b.get("callerName")})
        targets = sorted({b["missingTargetName"] for b in broken_dependencies if b.get("missingTargetName")})
        if count == 0:
            adj = round_half_up(canonical_score, 1)
            return CallerBreakageExposure(
                broken_dependency_count=0,
                broken_dependencies=[],
                affected_callers=[],
                removed_targets=[],
                contract_breakage_penalty=0.0,
                exposure_adjusted_score=adj,
                exposure_delta_from_baseline=round_half_up(adj - baseline_score, 1),
                exposure_severity="NONE",
                has_unresolved_callers=False,
                summary="All baseline caller contracts remain resolved.",
            )

        penalty = round_half_up(min(25.0, count * 8.0), 1)
        floor_score = min(100.0, round_half_up(baseline_score + penalty, 1))
        adj_score = round_half_up(max(canonical_score, floor_score), 1)
        exp_delta = round_half_up(adj_score - baseline_score, 1)
        sev = "CRITICAL" if count >= 2 else "HIGH"
        pairs = ", ".join(f'{b["callerName"]} -> {b["missingTargetName"]}' for b in broken_dependencies)
        return CallerBreakageExposure(
            broken_dependency_count=count,
            broken_dependencies=list(broken_dependencies),
            affected_callers=callers,
            removed_targets=targets,
            contract_breakage_penalty=penalty,
            exposure_adjusted_score=adj_score,
            exposure_delta_from_baseline=exp_delta,
            exposure_severity=sev,
            has_unresolved_callers=True,
            summary=(
                f"{count} unresolved baseline caller contract(s) severed ({pairs}). "
                f"Canonical structural risk of remaining topology is {canonical_score:.1f}; "
                f"separate caller-breakage exposure-adjusted reference is {adj_score:.1f} (+{exp_delta:.1f} vs baseline)."
            ),
        )
