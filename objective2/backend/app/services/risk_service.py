from typing import Dict, List, Set, Tuple
import networkx as nx
from ..models.schemas import (
    HighRiskDependency,
    SupportingEvidenceObservation,
    ComponentRiskSummary,
    ArchitectureRelationship,
    ArchitectureEntity,
    CriticalComponent,
    SpofAnalysis,
    ComplexityAnalysis,
    RiskLevel,
)
from .graph_service import select_primary_relationship
from .unified_risk_engine import classify_normalized_risk_level

class RiskService:
    @classmethod
    def analyze_dependency_risks(
        cls,
        G: nx.DiGraph,
        relationships: List[ArchitectureRelationship],
        entities: List[ArchitectureEntity],
        critical_components: List[CriticalComponent],
        spof_results: List[SpofAnalysis],
        complexity: ComplexityAnalysis,
    ) -> Tuple[List[HighRiskDependency], Dict[str, ComponentRiskSummary]]:
        """
        Evaluates risk for both individual relationships (edges) and components (nodes).
        All risk levels and factors are derived from mathematical graph evidence.
        """
        entity_map = {e.id: e for e in entities}
        crit_map = {c.component_id: c for c in critical_components}
        spof_map = {s.component_id: s for s in spof_results}

        # Identify all edges that participate in circular dependency cycles
        cycle_edges: Set[Tuple[str, str]] = set()
        cycle_nodes: Set[str] = set()

        for cycle in complexity.simple_cycles:
            cycle_nodes.update(cycle)
            for i in range(len(cycle)):
                u = cycle[i]
                v = cycle[(i + 1) % len(cycle)]
                cycle_edges.add((u, v))

        high_risk_dependencies: List[HighRiskDependency] = []

        # Aggregate dependency relationships by unique ordered (source, target) pair
        # so multi-edge mechanisms (e.g. USES + CALLS) preserve all evidence without
        # double-counting the same underlying structural risk condition.
        grouped_pairs: Dict[Tuple[str, str], List[ArchitectureRelationship]] = {}
        for rel in relationships:
            grouped_pairs.setdefault((rel.source, rel.target), []).append(rel)

        for (src_id, tgt_id), pair_rels in grouped_pairs.items():
            rel = select_primary_relationship(pair_rels)

            src_entity = entity_map.get(src_id)
            tgt_entity = entity_map.get(tgt_id)

            src_name = src_entity.name if src_entity else src_id
            tgt_name = tgt_entity.name if tgt_entity else tgt_id

            tgt_crit = crit_map.get(tgt_id)
            tgt_crit_score = tgt_crit.criticality_score if tgt_crit else 0.2

            tgt_spof = spof_map.get(tgt_id)
            is_target_spof = tgt_spof.is_spof if tgt_spof else False

            is_in_cycle = (src_id, tgt_id) in cycle_edges

            # Calculate edge risk factors once per unique dependency pair
            risk_factors: List[str] = []
            risk_score = 0.15  # baseline

            if is_target_spof:
                risk_score += 0.35
                risk_factors.append(
                    f"Target '{tgt_name}' is a Single Point of Failure; disruption halts upstream processes."
                )

            if tgt_crit and tgt_crit.criticality_tier == "CRITICAL":
                risk_score += 0.25
                risk_factors.append(
                    f"Dependent on top-tier Critical component '{tgt_name}' (Score: {tgt_crit_score})."
                )
            elif tgt_crit and tgt_crit.criticality_tier == "HIGH":
                risk_score += 0.15
                risk_factors.append(f"Dependent on high-centrality service '{tgt_name}'.")

            if is_in_cycle:
                risk_score += 0.30
                risk_factors.append(
                    "Participates in a circular dependency loop, risking lock contention and recursion."
                )

            # Check if target has high fan-in (congested resource)
            if G.has_node(tgt_id) and G.in_degree(tgt_id) >= 4:
                risk_score += 0.15
                risk_factors.append(
                    f"Target is heavily shared ({G.in_degree(tgt_id)} inbound connections), creating a concurrency bottleneck."
                )

            risk_score = round(min(1.0, risk_score), 3)

            # Unified Risk level categorization (>=0.70 CRITICAL, >=0.50 HIGH, >=0.25 MEDIUM, <0.25 LOW)
            risk_lvl: RiskLevel = classify_normalized_risk_level(risk_score)

            if not risk_factors:
                risk_factors.append("Standard service-to-service communication with normal redundancy.")

            prop_path = [src_id, tgt_id]
            try:
                ancestors = sorted(list(nx.ancestors(G, src_id)))
                if ancestors:
                    sp = nx.shortest_path(G, ancestors[0], src_id)
                    prop_path = sp + [tgt_id]
            except Exception:
                pass

            supporting_ids = [r.id for r in pair_rels]
            supporting_types: List[str] = []
            supporting_protocols: List[str] = []
            supporting_obs: List[SupportingEvidenceObservation] = []
            for r in pair_rels:
                if r.type not in supporting_types:
                    supporting_types.append(r.type)
                proto = r.protocol or "Default"
                if proto not in supporting_protocols:
                    supporting_protocols.append(proto)
                ev = r.sourceEvidence
                supporting_obs.append(
                    SupportingEvidenceObservation(
                        relationship_id=r.id,
                        type=r.type,
                        protocol=r.protocol,
                        file=ev.file if ev else None,
                        line=ev.line if ev else None,
                        lineRange=ev.lineRange if ev else (str(ev.line) if ev and ev.line else None),
                        method=(ev.method or ev.detectionMethod or ev.extractionMethod) if ev else r.extractionMethod,
                        confidence=r.confidence if r.confidence is not None else (ev.confidence if ev else None),
                        snippet=(ev.snippet or ev.evidenceSnippet) if ev else None,
                    )
                )

            high_risk_dependencies.append(
                HighRiskDependency(
                    relationship_id=rel.id,
                    source_id=src_id,
                    source_name=src_name,
                    target_id=tgt_id,
                    target_name=tgt_name,
                    type=rel.type,
                    protocol=rel.protocol,
                    supporting_relationship_ids=supporting_ids,
                    supporting_relationship_types=supporting_types,
                    supporting_protocols=supporting_protocols,
                    supporting_relationship_count=len(pair_rels),
                    supporting_evidence=supporting_obs,
                    risk_level=risk_lvl,
                    risk_score=risk_score,
                    risk_factors=risk_factors,
                    is_part_of_cycle=is_in_cycle,
                    is_target_spof=is_target_spof,
                    target_criticality=tgt_crit_score,
                    propagation_path=prop_path,
                )
            )

        # Sort dependencies deterministically by risk descending, then source/target ID
        high_risk_dependencies.sort(key=lambda d: (-d.risk_score, d.source_id, d.target_id))

        # Component Composite Risk Summaries placeholder (populated canonically by UnifiedRiskEngine in pipeline_service)
        component_risks: Dict[str, ComponentRiskSummary] = {}

        for entity in entities:
            cid = entity.id
            crit = crit_map.get(cid)
            spof = spof_map.get(cid)
            is_spof = spof.is_spof if spof else False
            is_critical = crit.criticality_tier in ("CRITICAL", "HIGH") if crit else False
            is_in_cycle = cid in cycle_nodes

            component_risks[cid] = ComponentRiskSummary(
                component_id=cid,
                name=entity.name,
                type=entity.type,
                risk_level="LOW",
                risk_score=0.0,
                is_spof=is_spof,
                is_critical=is_critical,
                is_in_cycle=is_in_cycle,
                evidence=["Pending canonical 7-dimension component attribution."],
                attribution_basis="local_7dim_exposure_v1",
            )

        return high_risk_dependencies, component_risks
