from typing import Dict, List, Any
import networkx as nx
from ..models.schemas import ComplexityAnalysis, ComplexityRating
from .unified_risk_engine import round_half_up

class ComplexityService:
    @classmethod
    def analyze_complexity(
        cls,
        G: nx.DiGraph,
        dependency_relationships_count: int = None,
        total_relationships_count: int = None,
    ) -> ComplexityAnalysis:
        """
        Calculates deterministic dependency-graph complexity metrics.
        Operates on the simple directed dependency projection G_dep = (V, E_dir) and its undirected projection G_undir = (V, E_undir):
        - node_count (V): total components in the dependency graph
        - edge_count / unique_dependency_pairs_count (E_dir): unique directed dependency pairs (u, v) in G_dep
          (parallel raw records on the same ordered pair do not inflate E_dir)
        - undirected_edge_count (E_undir): unique unordered pairs {u, v} in G_undir
          (reciprocal edges A->B, B->A and parallel raw edges collapse to one undirected edge)
        - average_total_degree / average_degree: (2 * E_dir) / V
        - average_out_degree: E_dir / V
        - density: E_dir / (V * (V - 1))
        - cycle_rank (also stored in deprecated cyclomatic_complexity alias): max(0, E_undir - V + P)
          where P = connected components in G_undir
        """
        n = G.number_of_nodes()
        e = G.number_of_edges()
        e_undirected = nx.Graph(G).number_of_edges() if n > 0 else 0
        dep_rel_cnt = (
            dependency_relationships_count
            if dependency_relationships_count is not None
            else G.graph.get("relationship_count", e)
        )
        total_rel_cnt = (
            total_relationships_count
            if total_relationships_count is not None
            else G.graph.get("total_architecture_relationships", dep_rel_cnt)
        )

        if n == 0:
            return ComplexityAnalysis(
                node_count=0,
                edge_count=0,
                undirected_edge_count=0,
                cycle_rank=0,
                unique_dependency_pairs_count=0,
                dependency_relationships_count=dep_rel_cnt,
                total_relationships_count=total_rel_cnt,
                average_degree=0.0,
                average_total_degree=0.0,
                average_out_degree=0.0,
                density=0.0,
                cyclomatic_complexity=0,
                max_dependency_depth=0,
                cycles_count=0,
                simple_cycles=[],
                scc_count=0,
                weakly_connected_components=0,
                formula_explanation="Dependency Graph Cycle Rank (Undirected Projection): cycle_rank = E - V + P = 0",
                complexity_rating="LOW",
                summary="Empty architecture with no components.",
                factors={
                    "directed_edge_count": 0,
                    "undirected_edge_count": 0,
                    "cycle_rank": 0,
                    "average_total_degree": 0.0,
                    "average_out_degree": 0.0,
                },
            )

        # Average Total Degree: (2 * E_dir) / V using deterministic ROUND_HALF_UP (kept identical to average_degree)
        avg_degree = round_half_up((2.0 * e) / n, 2)
        avg_total_degree = avg_degree
        # Average Out-Degree: E_dir / V using identical ROUND_HALF_UP
        avg_out_degree = round_half_up(e / n, 2)

        # Graph density: E_dir / (V * (V - 1)) for simple directed graphs
        density = round(e / (n * (n - 1)), 4) if n > 1 else 0.0

        # Number of connected components (P) in the undirected dependency projection
        num_components = nx.number_weakly_connected_components(G)

        # Standard Undirected Graph Cycle Rank (Circuit Rank / First Betti Number):
        # cycle_rank = E - V + P (where isolated vertices contribute +1 to V and +1 to P => net 0)
        cycle_rank = max(0, e_undirected - n + num_components)

        # Cycles detection (Johnson's simple cycles algorithm), deterministically canonicalized & sorted
        try:
            all_cycles: List[List[str]] = []
            for c in nx.simple_cycles(G):
                if c:
                    min_idx = c.index(min(c))
                    canonical = c[min_idx:] + c[:min_idx]
                    all_cycles.append(canonical)
            all_cycles.sort(key=lambda cyc: (len(cyc), cyc))
            cycles = all_cycles[:10]
        except Exception:
            cycles = []

        cycles_count = len(cycles)

        # Strongly Connected Components (SCC)
        scc_count = nx.number_strongly_connected_components(G)

        # Maximum dependency depth across the architecture
        max_depth = 0
        try:
            # If DAG, use longest path
            if nx.is_directed_acyclic_graph(G):
                max_depth = nx.dag_longest_path_length(G)
            else:
                # Condensation of SCCs forms a DAG
                condensation = nx.condensation(G)
                max_depth = nx.dag_longest_path_length(condensation)
        except Exception:
            max_depth = 3

        # Deterministic Complexity Rating Calculation
        # Base signals: density, cyclomatic index, presence of cycles, and depth
        complexity_score = 0.0

        # Density contribution (0 to 3 points)
        if density > 0.20:
            complexity_score += 3.0
        elif density > 0.12:
            complexity_score += 2.0
        elif density > 0.06:
            complexity_score += 1.0

        # Cycle rank contribution
        if cycle_rank > 10:
            complexity_score += 3.0
        elif cycle_rank > 5:
            complexity_score += 2.0
        elif cycle_rank > 2:
            complexity_score += 1.0

        # Circular dependencies contribution (severe anti-pattern)
        if cycles_count > 0:
            complexity_score += 3.0

        # Depth contribution
        if max_depth >= 5:
            complexity_score += 2.0
        elif max_depth >= 3:
            complexity_score += 1.0

        # Rating classification
        rating: ComplexityRating
        if complexity_score >= 7.0:
            rating = "HIGH"
        elif complexity_score >= 3.5:
            rating = "MEDIUM"
        else:
            rating = "LOW"

        # Construct explainable summary
        summary_parts = []
        summary_parts.append(
            f"Architecture exhibits {rating} structural complexity (Density: {density:.2%}, Cycle Rank: {cycle_rank})."
        )
        if cycles_count > 0:
            summary_parts.append(
                f"ALERT: {cycles_count} circular dependency chain(s) detected, introducing tight coupling and deadlock risks."
            )
        if max_depth >= 4:
            summary_parts.append(
                f"Deep dependency chains present (Maximum chain depth: {max_depth} tiers), increasing end-to-end latency and failure propagation."
            )
        else:
            summary_parts.append(
                f"Dependency depth is well-contained ({max_depth} tiers), allowing clean service isolation."
            )

        summary = " ".join(summary_parts)

        return ComplexityAnalysis(
            node_count=n,
            edge_count=e,
            undirected_edge_count=e_undirected,
            cycle_rank=cycle_rank,
            unique_dependency_pairs_count=e,
            dependency_relationships_count=dep_rel_cnt,
            total_relationships_count=total_rel_cnt,
            average_degree=avg_degree,
            average_total_degree=avg_total_degree,
            average_out_degree=avg_out_degree,
            density=density,
            cyclomatic_complexity=cycle_rank,
            max_dependency_depth=max_depth,
            cycles_count=cycles_count,
            simple_cycles=cycles,
            scc_count=scc_count,
            weakly_connected_components=num_components,
            formula_explanation=f"Dependency Graph Cycle Rank (Undirected Projection): cycle_rank = E - V + P = {e_undirected} - {n} + {num_components} = {cycle_rank} (E_undir={e_undirected}, E_dir={e})",
            complexity_rating=rating,
            summary=summary,
            factors={
                "density_score": round(density, 4),
                "directed_edge_count": e,
                "undirected_edge_count": e_undirected,
                "average_total_degree": avg_total_degree,
                "average_out_degree": avg_out_degree,
                "cycle_rank": cycle_rank,
                "cyclomatic_number": cycle_rank,
                "cycles_penalty": cycles_count * 2.0,
                "chain_depth": max_depth,
                "composite_complexity_points": round(complexity_score, 1),
            },
        )
