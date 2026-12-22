from collections import deque
from typing import Dict, List, Set
import networkx as nx
from ..models.schemas import SpofAnalysis, ArchitectureEntity, SpofSeverity
from .classifier_service import classify_component

class SpofService:
    @classmethod
    def detect_spofs(
        cls, G: nx.DiGraph, entities: List[ArchitectureEntity]
    ) -> List[SpofAnalysis]:
        r"""
        Executes counterfactual algorithmic Single Point of Failure (SPOF) detection.
        For each component v:
        1. Analyzes baseline pairwise reachability R_G(s, t).
        2. Simulates removal of v: G' = G \ {v}.
        3. Identifies severed dependency paths and isolated downstream/upstream components.
        4. Classifies potential SPOFs with concrete structural evidence and exact path sequences.
        """
        spof_results: List[SpofAnalysis] = []
        entity_map = {e.id: e for e in entities}
        nodes = list(G.nodes())

        if len(nodes) <= 1:
            return spof_results

        sorted_nodes = sorted(nodes)
        out_adj: Dict[str, List[str]] = {u: sorted(G.successors(u)) for u in sorted_nodes}
        # Precompute sorted ancestors/descendants once per node for exact counterfactual pruning
        desc_map: Dict[str, List[str]] = {u: sorted(nx.descendants(G, u)) for u in sorted_nodes}
        anc_map: Dict[str, Set[str]] = {u: nx.ancestors(G, u) for u in sorted_nodes}

        for entity in entities:
            v = entity.id
            if not G.has_node(v):
                continue

            # Only pairs (s, t) with s in ancestors(v) and t in descendants(v) can lose reachability when v is removed
            cand_sources = sorted(anc_map.get(v, ()))
            cand_targets = set(desc_map.get(v, ()))

            # Check transitively severed paths between other nodes (s -> v -> t)
            transitively_severed_pairs = []
            transitively_severed_targets = set()
            affected_callers = set()
            concrete_severed_paths: List[List[str]] = []

            if cand_sources and cand_targets:
                for s in cand_sources:
                    # Single BFS from s on G \ {v} instead of copying G and running O(|anc|*|desc|) has_path checks
                    visited_without_v: Set[str] = {s}
                    queue = deque([s])
                    while queue:
                        curr = queue.popleft()
                        for nxt in out_adj.get(curr, ()):
                            if nxt != v and nxt not in visited_without_v:
                                visited_without_v.add(nxt)
                                queue.append(nxt)

                    for t in desc_map[s]:
                        if t != v and t in cand_targets and t not in visited_without_v:
                            transitively_severed_pairs.append((s, t))
                            transitively_severed_targets.add(t)
                            affected_callers.add(s)
                            if len(concrete_severed_paths) < 6:
                                try:
                                    # Reconstruct baseline path that traversed v
                                    base_path = nx.shortest_path(G, s, t)
                                    if v in base_path:
                                        concrete_severed_paths.append(base_path)
                                except Exception:
                                    pass

            # Check callers impacted if v itself is a shared dependency or sink
            ancestors = set(nx.ancestors(G, v))
            direct_callers = sorted(list(G.predecessors(v)))
            incoming_rel_count = G.nodes[v].get("incoming_relationship_count", len(direct_callers))

            # Classify component runtime vs code-artifact eligibility
            comp_cls = classify_component(entity)
            comp_category = comp_cls["component_category"]
            op_eligible = bool(comp_cls["operational_spof_eligible"])

            # 1. Structural graph articulation point (directed counterfactual removal G \ {v}):
            is_transit_spof = len(transitively_severed_pairs) > 0

            # 2. Dependency-critical terminal sink (>= 2 distinct callers on DB/External or out-degree == 0):
            # (Parallel edges from a single caller count as 1 distinct caller, never >= 2.)
            is_shared_sink_spof = (
                (entity.type in ("Database", "External System") or G.out_degree(v) == 0)
                and len(direct_callers) >= 2
            )

            is_structural_articulation_point = is_transit_spof
            is_dependency_critical = is_transit_spof or is_shared_sink_spof
            # 3. Operational SPOF candidate (requires runtime/operational eligibility in addition to topology):
            is_operational_spof_candidate = is_dependency_critical and op_eligible
            is_spof = is_operational_spof_candidate

            if is_operational_spof_candidate:
                spof_classification = "OPERATIONAL_SPOF_CANDIDATE"
            elif is_transit_spof:
                spof_classification = "STRUCTURAL_ARTICULATION_ONLY"
            elif is_shared_sink_spof:
                spof_classification = "DEPENDENCY_CRITICAL_ARTIFACT"
            else:
                spof_classification = "NON_SPOF"

            # Total disconnected paths count
            disconnected_count = len(transitively_severed_pairs)
            if is_shared_sink_spof:
                disconnected_count += len(ancestors)
                # Add sample paths from distinct callers to this sink
                for caller in direct_callers[:4]:
                    concrete_severed_paths.append([caller, v])

            # Affected components include both isolated targets and disrupted callers
            affected_ids: Set[str] = set()
            if is_transit_spof:
                affected_ids.update(transitively_severed_targets)
                affected_ids.update(affected_callers)
            if is_shared_sink_spof:
                affected_ids.update(direct_callers)
                affected_ids.update(ancestors)

            severed_component_ids = sorted(list(affected_ids))
            severed_component_names = [
                entity_map[t].name if t in entity_map else t for t in severed_component_ids
            ]

            # Determine severity based on operational candidate status & structural fan-out
            severity: SpofSeverity = "NONE"
            spof_type = "TRANSIT"
            if is_shared_sink_spof and not is_transit_spof:
                spof_type = "SHARED_DATASTORE"

            if is_spof:
                if disconnected_count >= 5 or (is_shared_sink_spof and len(direct_callers) >= 4):
                    severity = "CRITICAL"
                elif disconnected_count >= 2 or len(direct_callers) >= 2:
                    severity = "HIGH"
                else:
                    severity = "MEDIUM"

                if spof_type == "SHARED_DATASTORE":
                    explanation = (
                        f"Operational Shared-Sink SPOF Candidate: '{entity.name}' ({comp_category}) is a shared "
                        f"terminal node depended upon by {len(direct_callers)} distinct caller(s): "
                        f"{', '.join(severed_component_names[:3])}"
                        f"{' and more' if len(severed_component_names) > 3 else ''}. "
                        f"(Derived from static topology; actual availability risk depends on deployment replication and failover.)"
                    )
                else:
                    explanation = (
                        f"Operational Transit SPOF Candidate: Counterfactual removal of '{entity.name}' ({comp_category}) "
                        f"severs {disconnected_count} directed static path(s), affecting {len(severed_component_names)} "
                        f"distinct component(s): {', '.join(severed_component_names[:3])}"
                        f"{' and more' if len(severed_component_names) > 3 else ''}. "
                        f"(Derived from static topology; actual availability risk depends on runtime deployment and redundancy.)"
                    )
            elif spof_classification == "STRUCTURAL_ARTICULATION_ONLY":
                explanation = (
                    f"Structural Articulation Point (Non-Runtime Artifact '{comp_category}'): '{entity.name}' bridges "
                    f"{disconnected_count} static dependency path(s), but is excluded from operational SPOF candidacy "
                    f"({comp_cls['classification_reason']})."
                )
            elif spof_classification == "DEPENDENCY_CRITICAL_ARTIFACT":
                explanation = (
                    f"Dependency-Critical Code Artifact ('{comp_category}'): '{entity.name}' is imported/shared by "
                    f"{len(direct_callers)} distinct dependent(s), but is excluded from operational SPOF candidacy "
                    f"({comp_cls['classification_reason']})."
                )
            else:
                explanation = (
                    f"Component '{entity.name}' has redundant alternative paths or is an edge leaf; "
                    f"static removal does not sever inter-component dependency workflows."
                )

            spof_results.append(
                SpofAnalysis(
                    component_id=v,
                    name=entity.name,
                    type=entity.type,
                    technology=entity.technology,
                    component_category=comp_category,
                    operational_spof_eligible=op_eligible,
                    spof_classification=spof_classification,
                    is_structural_articulation_point=is_structural_articulation_point,
                    is_dependency_critical=is_dependency_critical,
                    is_operational_spof_candidate=is_operational_spof_candidate,
                    is_spof=is_spof,
                    spof_type=spof_type,
                    disconnected_paths_count=disconnected_count,
                    affected_components_count=len(severed_component_ids),
                    distinct_direct_callers_count=len(direct_callers),
                    incoming_relationship_count=incoming_rel_count,
                    severed_components=severed_component_ids,
                    severed_component_names=severed_component_names,
                    severed_paths=concrete_severed_paths,
                    has_alternate_path=not is_spof,
                    severity=severity,
                    explanation=explanation,
                )
            )

        return spof_results
