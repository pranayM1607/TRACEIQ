import hashlib
import json
import re
import logging
from typing import Dict, Any, List, Optional
from ..data.demo_architecture import DEMO_ARCHITECTURE
from ..models.schemas import ArchitectureModel, Objective2AnalysisResult
from ..services.pipeline_service import AnalysisPipeline
from ..services.unified_risk_engine import UNIFIED_RISK_FORMULA_VERSION

logger = logging.getLogger(__name__)

_ANALYSIS_SCHEMA_VERSION = "phase2.1-explainable-v1"


class ContextRetrievalService:
    """
    Retrieves, validates, and sanitizes live TraceIQ project and screen state.
    Executes authoritative backend NetworkX analysis on incoming architectures
    to ensure grounded facts rather than unverified client claims.
    Caches graph analysis results in memory keyed by a canonical SHA-256
    content hash to prevent topology collisions while remaining invariant
    to entity/relationship insertion order.
    """

    MAX_CACHE_ENTRIES = 50
    _analysis_cache: Dict[str, Objective2AnalysisResult] = {}

    @classmethod
    def clear_analysis_cache(cls) -> None:
        """Explicitly invalidates all cached backend graph analyses."""
        cls._analysis_cache.clear()

    @classmethod
    def _canonicalize_value(cls, val: Any) -> Any:
        """Converts nested dictionaries/lists/primitives into deterministic JSON-safe values."""
        if val is None or isinstance(val, (bool, int, str)):
            return val
        if isinstance(val, float):
            if val != val:  # NaN guard
                return None
            return round(val, 6)
        if isinstance(val, dict):
            return {
                str(k): cls._canonicalize_value(val[k])
                for k in sorted(val.keys(), key=lambda x: str(x))
            }
        if isinstance(val, (list, tuple)):
            return [cls._canonicalize_value(item) for item in val]
        if hasattr(val, "model_dump"):
            return cls._canonicalize_value(val.model_dump())
        return str(val)

    @classmethod
    def _canonicalize_source_evidence(cls, ev: Optional[Any]) -> Optional[Dict[str, Any]]:
        if hasattr(ev, "model_dump"):
            ev = ev.model_dump()
        if not ev or not isinstance(ev, dict):
            return None
        conf = ev.get("confidence")
        conf_label = ev.get("confidence_label")
        conf_score = ev.get("confidence_score")
        if isinstance(conf, str) and conf.strip():
            conf = conf.strip().upper()
            if not conf_label:
                conf_label = conf
        elif isinstance(conf, (int, float)) and not isinstance(conf, bool):
            conf = round(float(conf), 6)
            if conf_score is None:
                conf_score = conf
        if isinstance(conf_label, str) and conf_label.strip():
            conf_label = conf_label.strip().upper()
        if isinstance(conf_score, (int, float)) and not isinstance(conf_score, bool):
            conf_score = round(float(conf_score), 6)
        res_status = ev.get("resolutionStatus")
        if isinstance(res_status, str) and res_status.strip():
            res_status = res_status.strip().upper()

        return {
            "file": ev.get("file"),
            "line": ev.get("line"),
            "lineEnd": ev.get("lineEnd"),
            "lineRange": ev.get("lineRange"),
            "snippet": ev.get("snippet") or ev.get("evidenceSnippet"),
            "statement": ev.get("statement"),
            "description": ev.get("description"),
            "method": ev.get("method") or ev.get("extractionMethod") or ev.get("detectionMethod"),
            "folderModule": ev.get("folderModule"),
            "confidence": conf,
            "confidence_label": conf_label,
            "confidence_score": conf_score,
            "resolutionStatus": res_status,
            "unresolvedReason": ev.get("unresolvedReason"),
        }

    @classmethod
    def build_canonical_architecture_payload(
        cls,
        architecture_dict: Dict[str, Any],
        project_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Constructs a canonical, insertion-order-independent dictionary containing
        all architecture, entity, relationship, evidence, and schema-version fields
        that materially affect Objective 2 analysis, Phase 2 risk scoring, or
        Phase 2.1 findings/provenance.
        """
        norm_project_id = project_id.strip() if isinstance(project_id, str) and project_id.strip() else "anon"
        inventory = architecture_dict.get("inventory")
        inventory_dict = inventory if isinstance(inventory, dict) else {}

        is_limited = bool(
            architecture_dict.get("isLimitedArchitecture")
            or inventory_dict.get("is_limited_architecture")
        )
        limited_reason = (
            architecture_dict.get("limitedArchitectureReason")
            or inventory_dict.get("limited_architecture_reason")
        )

        # Canonicalize entities sorted deterministically by ID (and name/type tie-breakers)
        canon_entities: List[Dict[str, Any]] = []
        for raw_ent in architecture_dict.get("entities", []) or []:
            if not isinstance(raw_ent, dict):
                continue
            ev_list_raw = raw_ent.get("evidenceList") or []
            canon_ev_list = [
                ev for ev in (cls._canonicalize_source_evidence(item) for item in ev_list_raw) if ev is not None
            ]
            canon_ev_list.sort(
                key=lambda item: json.dumps(item, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
            )
            assoc_files = sorted(str(f) for f in (raw_ent.get("associatedFiles") or []))
            canon_entities.append(
                {
                    "id": str(raw_ent.get("id") or ""),
                    "name": str(raw_ent.get("name") or ""),
                    "type": str(raw_ent.get("type") or ""),
                    "technology": str(raw_ent.get("technology") or "Generic"),
                    "source": str(raw_ent.get("source") or "Detected"),
                    "description": raw_ent.get("description"),
                    "component_category": raw_ent.get("component_category"),
                    "is_runtime_component": raw_ent.get("is_runtime_component"),
                    "operational_spof_eligible": raw_ent.get("operational_spof_eligible"),
                    "classification_reason": raw_ent.get("classification_reason"),
                    "sourceEvidence": cls._canonicalize_source_evidence(raw_ent.get("sourceEvidence")),
                    "evidenceList": canon_ev_list,
                    "associatedFiles": assoc_files,
                    "metadata": cls._canonicalize_value(raw_ent.get("metadata") or {}),
                }
            )
        canon_entities.sort(key=lambda e: (e["id"], e["name"], e["type"]))

        # Canonicalize relationships sorted deterministically by (source, target, type, id)
        canon_relationships: List[Dict[str, Any]] = []
        for raw_rel in architecture_dict.get("relationships", []) or []:
            if not isinstance(raw_rel, dict):
                continue
            src_ev = cls._canonicalize_source_evidence(raw_rel.get("sourceEvidence"))
            conf = raw_rel.get("confidence")
            conf_label = raw_rel.get("confidence_label")
            conf_score = raw_rel.get("confidence_score")
            if isinstance(conf, str) and conf.strip():
                conf = conf.strip().upper()
                if not conf_label:
                    conf_label = conf
            elif isinstance(conf, (int, float)) and not isinstance(conf, bool):
                conf = round(float(conf), 6)
                if conf_score is None:
                    conf_score = conf
            if isinstance(conf_label, str) and conf_label.strip():
                conf_label = conf_label.strip().upper()
            if isinstance(conf_score, (int, float)) and not isinstance(conf_score, bool):
                conf_score = round(float(conf_score), 6)
            res_status = raw_rel.get("resolutionStatus")
            if isinstance(res_status, str) and res_status.strip():
                res_status = res_status.strip().upper()

            canon_relationships.append(
                {
                    "id": str(raw_rel.get("id") or ""),
                    "source": str(raw_rel.get("source") or ""),
                    "target": str(raw_rel.get("target") or ""),
                    "type": str(raw_rel.get("type") or ""),
                    "protocol": raw_rel.get("protocol"),
                    "confidence": conf,
                    "confidence_label": conf_label,
                    "confidence_score": conf_score,
                    "extractionMethod": raw_rel.get("extractionMethod") or (src_ev["method"] if src_ev else None),
                    "resolutionStatus": res_status,
                    "unresolvedReason": raw_rel.get("unresolvedReason") or (src_ev["unresolvedReason"] if src_ev else None),
                    "description": raw_rel.get("description"),
                    "sourceEvidence": src_ev,
                }
            )
        canon_relationships.sort(key=lambda r: (r["source"], r["target"], r["type"], r["id"]))

        raw_unresolved = architecture_dict.get("unresolvedSymbols") or []
        canon_unresolved = sorted(
            [cls._canonicalize_value(u) for u in raw_unresolved],
            key=lambda u: json.dumps(u, sort_keys=True, separators=(",", ":"), ensure_ascii=False),
        )
        raw_external_deps = (
            architecture_dict.get("externalDependencies")
            or inventory_dict.get("external_dependencies")
            or []
        )
        canon_external_deps = sorted(
            [cls._canonicalize_value(d) for d in raw_external_deps],
            key=lambda d: json.dumps(d, sort_keys=True, separators=(",", ":"), ensure_ascii=False),
        )

        return {
            "project_id": norm_project_id,
            "systemName": str(architecture_dict.get("systemName") or ""),
            "inputType": str(architecture_dict.get("inputType") or "blueprint"),
            "scope": architecture_dict.get("scope"),
            "scopeReason": architecture_dict.get("scopeReason"),
            "isLimitedArchitecture": is_limited,
            "limitedArchitectureReason": limited_reason,
            "risk_formula_version": UNIFIED_RISK_FORMULA_VERSION,
            "analysis_schema_version": _ANALYSIS_SCHEMA_VERSION,
            "entities": canon_entities,
            "relationships": canon_relationships,
            "unresolvedSymbols": canon_unresolved,
            "externalDependencies": canon_external_deps,
            "metadata": cls._canonicalize_value(architecture_dict.get("metadata") or {}),
        }

    @classmethod
    def compute_architecture_cache_key(
        cls,
        architecture_dict: Dict[str, Any],
        project_id: Optional[str] = None,
    ) -> str:
        """
        Generates a deterministic, insertion-order-independent SHA-256 cache key
        scoped by normalized project_id and canonical architecture content.
        """
        canonical_payload = cls.build_canonical_architecture_payload(architecture_dict, project_id=project_id)
        serialized = json.dumps(
            canonical_payload,
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
        )
        digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()
        return f"{canonical_payload['project_id']}:{digest}"

    @staticmethod
    def sanitize_user_input(text: str) -> str:
        """
        Guards against prompt injection, tag breakout, and control character payloads.
        """
        if not text:
            return ""
        # Strip control characters
        sanitized = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
        # Neutralize XML / system-boundary tag breakout attempts
        sanitized = re.sub(r"<\/?(system|untrusted_architecture_context|instruction|admin)[^>]*>", "[TAG_FILTERED]", sanitized, flags=re.IGNORECASE)
        # Limit excessive repeated punctuation
        sanitized = re.sub(r"([!?.=-]){10,}", r"\1\1\1", sanitized)
        # Length cap
        if len(sanitized) > 8000:
            sanitized = sanitized[:8000] + "\n...[truncated]"
        return sanitized.strip()

    @classmethod
    def get_trusted_backend_analysis(
        cls,
        architecture_dict: Optional[Dict[str, Any]],
        project_id: Optional[str] = None,
    ) -> Optional[Objective2AnalysisResult]:
        """
        Retrieves or executes authoritative Objective 2 NetworkX analysis.
        Uses existing backend pipeline services to prevent arbitrary client metric spoofing.
        Caches results by normalized project ID + SHA-256 canonical architecture hash.
        """
        if not architecture_dict or not architecture_dict.get("entities"):
            return None

        cache_key = cls.compute_architecture_cache_key(architecture_dict, project_id=project_id)

        if cache_key in cls._analysis_cache:
            return cls._analysis_cache[cache_key]

        try:
            # Validate into schema
            arch_model = ArchitectureModel(**architecture_dict)
            # Run the deterministic NetworkX analysis pipeline on backend
            analysis_result = AnalysisPipeline.execute_analysis(arch_model)
            # Keep cache size bounded
            if len(cls._analysis_cache) > cls.MAX_CACHE_ENTRIES:
                cls._analysis_cache.clear()
            cls._analysis_cache[cache_key] = analysis_result
            return analysis_result
        except Exception as exc:
            logger.warning("Could not execute authoritative backend graph analysis: %s", exc)
            return None

    @classmethod
    def build_grounded_context(
        cls,
        active_route: Optional[str] = None,
        selected_node: Optional[str] = None,
        project_id: Optional[str] = None,
        is_demo_workspace: bool = False,
        client_architecture: Optional[Dict[str, Any]] = None,
        client_metrics: Optional[Dict[str, Any]] = None,
        simulation_data: Optional[Dict[str, Any]] = None,
    ) -> str:
        """
        Constructs a strictly grounded context block.
        Eliminates silent demo fallback and clearly demarcates data sources.
        """
        sections: List[str] = []

        # 1. Screen / Navigation Context Hints
        screen_desc = "Overview Dashboard"
        route = (active_route or "").lower()
        if "dependenc" in route or "graph" in route:
            screen_desc = "Interactive Dependency Graph & Topology View"
        elif "metric" in route or "quality" in route:
            screen_desc = "Architecture & Component Metrics Dashboard"
        elif "critical" in route:
            screen_desc = "Critical Components & Vulnerability Rankings"
        elif "spof" in route:
            screen_desc = "Single Points of Failure (SPOF) Analysis Panel"
        elif "simulat" in route:
            screen_desc = "Hypothetical Change Impact Simulator (Objective 3)"
        elif "decision" in route:
            screen_desc = "Decision Center & Deployment Impact Analysis"
        elif "inventor" in route:
            screen_desc = "Repository & Artifact Inventory"
        elif "evidence" in route:
            screen_desc = "Source Evidence & Code Verification Matrix"

        sections.append(f"### [FRONTEND NAVIGATION STATE]\n- Active Screen: {screen_desc} (Route: `{active_route or '/'}`)")
        if selected_node:
            safe_node = cls.sanitize_user_input(selected_node)
            sections.append(f"- User Selected Node / Component: **{safe_node}**")
        if project_id:
            sections.append(f"- Active Repository Session ID: `{cls.sanitize_user_input(project_id)}`")

        # 2. Architecture Data Resolution (NO SILENT DEMO FALLBACK)
        has_real_architecture = bool(client_architecture and client_architecture.get("entities"))

        if has_real_architecture:
            data_source_label = "[DATA SOURCE: REAL WORKSPACE REPOSITORY]"
            arch_data = client_architecture
        elif is_demo_workspace:
            data_source_label = "[DATA SOURCE: EXPLICIT DEMO WORKSPACE]"
            arch_data = DEMO_ARCHITECTURE.model_dump()
        else:
            # NO ARCHITECTURE LOADED: Explicitly disclose missing context, DO NOT substitute demo!
            data_source_label = "[DATA SOURCE: NO ARCHITECTURE LOADED / UNAVAILABLE]"
            sections.append(
                f"\n### {data_source_label}\n"
                "- System State: No active repository or architecture model is loaded in this workspace.\n"
                "- Action Required: Inform the user that architecture metrics are unavailable until a codebase ZIP is uploaded or a blueprint JSON is imported."
            )
            return "\n".join(sections)

        entities = arch_data.get("entities", [])
        relationships = arch_data.get("relationships", [])

        sections.append(
            f"\n### {data_source_label}\n"
            f"- System Name: {cls.sanitize_user_input(arch_data.get('systemName', 'Active Workspace'))}\n"
            f"- Total Components: {len(entities)}\n"
            f"- Total Dependencies: {len(relationships)}"
        )

        # Highlight components summary (isolated as untrusted passive data)
        services_list = []
        for e in entities[:25]:
            name = cls.sanitize_user_input(str(e.get("name", "unknown")))
            etype = cls.sanitize_user_input(str(e.get("type", "service")))
            layer = cls.sanitize_user_input(str(e.get("layer", "unknown")))
            meta = e.get("metadata", {})
            file_path = meta.get("filePath") or meta.get("file_path") or e.get("sourceEvidence", {}).get("file") or ""
            safe_path = cls.sanitize_user_input(str(file_path))
            info = f"`{name}` ({etype}, layer: {layer})"
            if safe_path:
                info += f" [path: {safe_path}]"
            services_list.append(info)

        sections.append("- Components Catalog:\n  * " + "\n  * ".join(services_list))

        # 3. Trusted Backend Graph Analysis (Objective 2 NetworkX Engine)
        backend_analysis = cls.get_trusted_backend_analysis(arch_data, project_id=project_id)

        if backend_analysis:
            sections.append("\n### [BACKEND-VERIFIED GRAPH ANALYSIS (NetworkX Topological Engine)]")
            if backend_analysis.system_risk:
                sr = backend_analysis.system_risk
                sections.append(
                    f"- Overall Architecture Risk Score: **{sr.score}/100 [{sr.risk_level}]** "
                    f"(Status: `{sr.assessment_status}`, Evidence Completeness: `{round(sr.evidence_completeness * 100)}%`)"
                )
                dim_summary = ", ".join(
                    f"{d.label}: {d.weighted_score:.1f}/{d.weight}" for d in sr.dimensions
                )
                sections.append(f"- Risk Dimension Breakdown: {dim_summary}")
                if sr.missing_signals:
                    sections.append("- Incomplete Evidence Signals: " + "; ".join(sr.missing_signals))
                if sr.findings:
                    sev_rank = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
                    ordered_findings = sorted(
                        sr.findings,
                        key=lambda f: (sev_rank.get(f.severity, 4), f.dimension, f.id),
                    )
                    finding_lines = []
                    for f in ordered_findings[:12]:
                        safe_title = cls.sanitize_user_input(f.title)
                        contrib_txt = (
                            f"{f.risk_contribution:.2f} pts"
                            if f.risk_contribution is not None
                            else f"shared dim ({f.dimension_weighted_score or 0.0:.2f}/{f.dimension_weight or 0})"
                        )
                        loc_strs = []
                        for loc in (f.source_locations or [])[:3]:
                            if loc.file:
                                lr = f":{loc.line_range}" if loc.line_range else (f":{loc.line_start}" if loc.line_start else "")
                                loc_strs.append(cls.sanitize_user_input(f"{loc.file}{lr}"))
                        rel_txt = f" | Rels: {', '.join(f.supporting_relationship_ids[:4])}" if f.supporting_relationship_ids else ""
                        loc_txt = f" | Sources: {', '.join(loc_strs)}" if loc_strs else " | Sources: unavailable/none"
                        comp_pct = f"{round((f.evidence_completeness or 0.0) * 100)}%"
                        finding_lines.append(
                            f"- [{f.dimension} | {f.severity}] **{safe_title}** (Contribution: `{contrib_txt}`, Confidence: `{f.confidence or 'UNAVAILABLE'}`, Evidence: `{comp_pct}`{rel_txt}{loc_txt})"
                        )
                    sections.append("- Verified Risk Findings & Provenance:\n  " + "\n  ".join(finding_lines))
                if selected_node and sr.component_attributions:
                    sel_lower = selected_node.strip().lower()
                    matched_attr = next(
                        (
                            a
                            for a in sr.component_attributions.values()
                            if a.component_id.lower() == sel_lower or a.component_name.lower() == sel_lower
                        ),
                        None,
                    )
                    if matched_attr:
                        nz_dims = ", ".join(
                            f"{k}: {v:.2f}" for k, v in matched_attr.dimension_scores.items() if v > 0
                        ) or "none"
                        sections.append(
                            f"- Selected Component Structural Exposure (`{cls.sanitize_user_input(matched_attr.component_name)}`): "
                            f"**{matched_attr.local_score_0_to_100}/100 [{matched_attr.risk_level}]** "
                            f"(Basis: `{matched_attr.attribution_basis}`, Evidence: `{round(matched_attr.evidence_completeness * 100)}%`, "
                            f"Dimensions: {nz_dims})"
                        )
            elif backend_analysis.component_risks:
                avg_risk = round(sum(cr.risk_score * 100.0 for cr in backend_analysis.component_risks.values()) / max(len(backend_analysis.component_risks), 1), 1)
                sections.append(f"- Overall Architecture Risk Score: **{avg_risk}/100**")
            comp = backend_analysis.complexity
            avg_total = comp.average_total_degree if comp.average_total_degree or comp.node_count == 0 else comp.average_degree
            avg_out = comp.average_out_degree if (comp.average_out_degree or comp.edge_count == 0 or comp.node_count == 0) else round(comp.edge_count / comp.node_count, 2)
            sections.append(f"- Architectural Complexity Rating: **{comp.complexity_rating}**")
            sections.append(f"- Dependency Graph Cycle Rank (E_undir - V + P): **{comp.cycle_rank}**")
            sections.append(f"- Circular Dependency Cycles: **{comp.cycles_count}**")
            sections.append(
                f"- Graph Density: **{comp.density:.3f}** (Avg Total Degree (2E_dir/V): {avg_total:.2f}, Avg Out-Degree (E_dir/V): {avg_out:.2f})"
            )

            # SPOFs
            true_spofs = [s for s in backend_analysis.spofs if s.is_spof]
            if true_spofs:
                spof_lines = []
                for s in true_spofs:
                    safe_spof_name = cls.sanitize_user_input(s.name)
                    spof_lines.append(f"- **{safe_spof_name}** | Severity: `{s.severity}` | Disconnected Paths: `{s.disconnected_paths_count}`")
                sections.append("- Verified Single Points of Failure (SPOFs):\n  " + "\n  ".join(spof_lines))
            else:
                sections.append("- Verified Single Points of Failure (SPOFs): None detected (Graph is resiliently connected).")

            # Critical Components
            if backend_analysis.critical_components:
                crit_lines = []
                for c in backend_analysis.critical_components[:5]:
                    safe_c_name = cls.sanitize_user_input(c.name)
                    crit_lines.append(f"- **{safe_c_name}** (Criticality: `{c.criticality_score:.2f}`, Tier: `{c.criticality_tier}`, Rank: {c.rank})")
                sections.append("- Top Critical Components:\n  " + "\n  ".join(crit_lines))

        elif client_metrics:
            # Client provided hints, but not verified by backend pipeline
            sections.append("\n### [CLIENT-REPORTED METRICS (Unverified by Backend)]")
            if "overall_risk_score" in client_metrics:
                sections.append(f"- Client Stated Risk Score: {client_metrics['overall_risk_score']}/100")
            if "spofs" in client_metrics:
                sections.append(f"- Client Stated SPOF Count: {len(client_metrics['spofs'])}")

        # 4. Simulation Results (Objective 3 Change Simulator)
        if simulation_data:
            affected = simulation_data.get("affected_components", [])
            delta = simulation_data.get("risk_score_delta", 0.0)
            paths = simulation_data.get("propagation_paths", [])
            modeled_ledger = simulation_data.get("modeled_risk_ledger") or simulation_data.get("causal_risk_ledger") or []
            sections.append("\n### [ACTIVE SIMULATION BLAST RADIUS & MODELED ATTRIBUTION (Objective 3)]")
            sections.append(f"- Modeled Net Structural Risk Delta: `{delta:+0.2f}` (order-dependent modeled shift, not proven real-world causation)")
            sections.append(f"- Impacted Downstream Nodes: {', '.join(cls.sanitize_user_input(str(n)) for n in affected) if affected else 'None'}")
            if modeled_ledger:
                ledger_strs = [
                    f"{cls.sanitize_user_input(str(item.get('factor', 'Step')))}: {float(item.get('points', 0.0)):+0.1f} pts"
                    for item in modeled_ledger[:5]
                    if isinstance(item, dict)
                ]
                if ledger_strs:
                    sections.append(f"- Modeled Structural Risk Attribution Steps: {'; '.join(ledger_strs)}")
            if paths:
                path_strs = [" -> ".join(cls.sanitize_user_input(str(node)) for node in p) for p in paths[:3]]
                sections.append(f"- Sample Propagation Paths: {'; '.join(path_strs)}")

        return "\n".join(sections)
