import pytest
import networkx as nx
from app.services.graph_service import GraphService
from app.services.metrics_service import MetricsService
from app.services.spof_service import SpofService
from app.services.complexity_service import ComplexityService
from app.services.pipeline_service import AnalysisPipeline
from app.data.demo_architecture import DEMO_ARCHITECTURE
from app.models.schemas import ArchitectureModel, ArchitectureEntity, ArchitectureRelationship
from app.services.unified_risk_engine import round_half_up

def test_metrics_consistency_direct_callers_and_dependencies():
    G = GraphService.build_networkx_graph(DEMO_ARCHITECTURE)
    metrics_map = MetricsService.calculate_all_metrics(G, DEMO_ARCHITECTURE.entities)

    for node_id, metrics in metrics_map.items():
        # In-degree must equal number of distinct predecessors in a simple DiGraph
        assert metrics.in_degree == metrics.direct_callers_count
        assert len(metrics.direct_callers) == metrics.in_degree

        # Out-degree must equal number of distinct successors
        assert metrics.out_degree == metrics.direct_dependencies_count
        assert len(metrics.direct_dependencies) == metrics.out_degree

        # Total degree must equal in + out
        assert metrics.total_degree == metrics.in_degree + metrics.out_degree

        # Downstream path starts with this node
        assert metrics.longest_downstream_path[0] == node_id
        # Upstream path ends with this node
        assert metrics.longest_upstream_path[-1] == node_id

        # If terminal sink (out_degree == 0), downstream depth must be 0
        if metrics.out_degree == 0:
            assert metrics.max_dependency_depth == 0
            assert metrics.longest_downstream_path == [node_id]

        # If entrypoint (in_degree == 0), upstream propagation depth must be 0
        if metrics.in_degree == 0:
            assert metrics.max_propagation_depth == 0
            assert metrics.longest_upstream_path == [node_id]

def test_spof_explanation_and_concrete_severed_paths():
    G = GraphService.build_networkx_graph(DEMO_ARCHITECTURE)
    spofs = SpofService.detect_spofs(G, DEMO_ARCHITECTURE.entities)

    true_spofs = [s for s in spofs if s.is_spof]
    assert len(true_spofs) > 0

    for s in true_spofs:
        assert s.spof_type in ("TRANSIT", "SHARED_DATASTORE")
        assert s.affected_components_count > 0
        assert len(s.severed_components) == s.affected_components_count
        assert len(s.severed_paths) > 0

        # Each concrete severed path must be a non-empty sequence of component IDs
        for p in s.severed_paths:
            assert len(p) >= 2
            assert all(isinstance(node, str) for node in p)

def test_complexity_formula_explanation():
    G = GraphService.build_networkx_graph(DEMO_ARCHITECTURE)
    comp = ComplexityService.analyze_complexity(G)

    assert comp.weakly_connected_components >= 1
    assert "E - V + P" in comp.formula_explanation
    assert "McCabe" not in comp.formula_explanation
    assert comp.cycle_rank == comp.cyclomatic_complexity
    assert comp.cycle_rank == max(0, comp.undirected_edge_count - comp.node_count + comp.weakly_connected_components)
    assert comp.average_degree == comp.average_total_degree
    assert comp.average_degree == round_half_up(
        (2.0 * comp.edge_count) / comp.node_count, 2
    )
    assert comp.density == round(comp.edge_count / (comp.node_count * (comp.node_count - 1)), 4)

def test_pipeline_execution_with_explanations():
    result = AnalysisPipeline.execute_analysis(DEMO_ARCHITECTURE, project_id="test-explanations")

    assert len(result.critical_components) > 0
    assert len(result.spofs) > 0
    assert len(result.high_risk_dependencies) > 0

    for dep in result.high_risk_dependencies:
        assert len(dep.propagation_path) >= 2
        assert dep.propagation_path[-1] == dep.target_id

    for cid, m in result.component_metrics.items():
        assert m.direct_callers_count == len(m.direct_callers)
        assert m.direct_dependencies_count == len(m.direct_dependencies)


@pytest.mark.parametrize(
    "name,node_ids,edges,exp_v,exp_edir,exp_eundir,exp_p,exp_rank,exp_tot_deg,exp_out_deg",
    [
        ("linear_chain", ["A", "B", "C", "D"], [("r1", "A", "B", "CALLS"), ("r2", "B", "C", "CALLS"), ("r3", "C", "D", "CALLS")], 4, 3, 3, 1, 0, 1.50, 0.75),
        ("star_inbound", ["A", "B", "C", "D"], [("r1", "A", "B", "CALLS"), ("r2", "C", "B", "CALLS"), ("r3", "D", "B", "CALLS")], 4, 3, 3, 1, 0, 1.50, 0.75),
        ("directed_cycle", ["A", "B", "C"], [("r1", "A", "B", "CALLS"), ("r2", "B", "C", "CALLS"), ("r3", "C", "A", "CALLS")], 3, 3, 3, 1, 1, 2.00, 1.00),
        ("independent_pairs", ["A", "B", "C", "D"], [("r1", "A", "B", "CALLS"), ("r2", "C", "D", "CALLS")], 4, 2, 2, 2, 0, 1.00, 0.50),
        ("single_isolated", ["A"], [], 1, 0, 0, 1, 0, 0.00, 0.00),
        ("empty_graph", [], [], 0, 0, 0, 0, 0, 0.00, 0.00),
        ("reciprocal_dependency", ["A", "B"], [("r1", "A", "B", "CALLS"), ("r2", "B", "A", "CALLS")], 2, 2, 1, 1, 0, 2.00, 1.00),
    ],
)
def test_phase6_seven_canonical_topologies(
    name, node_ids, edges, exp_v, exp_edir, exp_eundir, exp_p, exp_rank, exp_tot_deg, exp_out_deg
):
    model = ArchitectureModel(
        systemName=f"phase6-{name}",
        entities=[
            ArchitectureEntity(id=nid, name=nid, type="Service", technology="Python", source="Detected")
            for nid in node_ids
        ],
        relationships=[
            ArchitectureRelationship(id=rid, source=s, target=t, type=rtype)
            for rid, s, t, rtype in edges
        ],
    )
    res = AnalysisPipeline.execute_analysis(model, project_id=f"phase6-{name}")
    c = res.complexity
    assert c.node_count == exp_v
    assert c.edge_count == exp_edir
    assert c.unique_dependency_pairs_count == exp_edir
    assert c.undirected_edge_count == exp_eundir
    assert c.weakly_connected_components == exp_p
    assert c.cycle_rank == exp_rank
    assert c.cyclomatic_complexity == c.cycle_rank
    assert c.average_total_degree == exp_tot_deg
    assert c.average_degree == c.average_total_degree
    assert c.average_out_degree == exp_out_deg
    assert "McCabe" not in (c.formula_explanation or "")
    assert "McCabe" not in (c.summary or "")


def test_phase6_parallel_and_duplicate_edges_do_not_inflate_counts():
    # Case 1: Different relationship types on same (A, B) + non-dependency EXPOSES/CONTAINS
    diff_types = ArchitectureModel(
        systemName="phase6-diff-types",
        entities=[
            ArchitectureEntity(id="A", name="A", type="Service", technology="Java", source="Detected"),
            ArchitectureEntity(id="B", name="B", type="Database", technology="MySQL", source="Detected"),
            ArchitectureEntity(id="C", name="C", type="Module", technology="Java", source="Detected"),
            ArchitectureEntity(id="EP", name="EP", type="API", technology="HTTP", source="Detected"),
        ],
        relationships=[
            ArchitectureRelationship(id="r1", source="A", target="B", type="USES"),
            ArchitectureRelationship(id="r2", source="A", target="B", type="QUERIES"),
            ArchitectureRelationship(id="r3", source="A", target="C", type="CONTAINS"),
            ArchitectureRelationship(id="r4", source="A", target="EP", type="EXPOSES"),
        ],
    )
    res1 = AnalysisPipeline.execute_analysis(diff_types, project_id="p6-diff")
    c1 = res1.complexity
    assert c1.dependency_relationships_count == 2
    assert c1.total_relationships_count == 4
    assert c1.edge_count == 1
    assert c1.undirected_edge_count == 1
    assert c1.cycle_rank == 0
    assert c1.average_total_degree == 0.50
    assert c1.average_out_degree == 0.25

    # Case 2: Duplicate records of the same relationship type on the same (A, B) pair
    dup_same = ArchitectureModel(
        systemName="phase6-dup-same",
        entities=[
            ArchitectureEntity(id="A", name="A", type="Service", technology="Java", source="Detected"),
            ArchitectureEntity(id="B", name="B", type="Service", technology="Java", source="Detected"),
        ],
        relationships=[
            ArchitectureRelationship(id="r1", source="A", target="B", type="CALLS"),
            ArchitectureRelationship(id="r2", source="A", target="B", type="CALLS"),
        ],
    )
    res2 = AnalysisPipeline.execute_analysis(dup_same, project_id="p6-dup")
    c2 = res2.complexity
    assert c2.dependency_relationships_count == 2
    assert c2.edge_count == 1
    assert c2.undirected_edge_count == 1
    assert c2.cycle_rank == 0
    assert c2.average_total_degree == 1.00
    assert c2.average_out_degree == 0.50


def test_phase6_legacy_complexity_deserialization():
    from app.models.schemas import ComplexityAnalysis

    legacy_payload = {
        "node_count": 3,
        "edge_count": 2,
        "average_degree": 1.33,
        "density": 0.3333,
        "cyclomatic_complexity": 0,
        "max_dependency_depth": 2,
        "cycles_count": 0,
        "simple_cycles": [],
        "scc_count": 3,
        "complexity_rating": "LOW",
        "summary": "Legacy summary",
        "factors": {},
    }
    parsed = ComplexityAnalysis(**legacy_payload)
    assert parsed.average_total_degree == 0.0
    assert parsed.average_out_degree == 0.0
    assert parsed.cyclomatic_complexity == 0


def test_phase6_degree_rounding_boundaries():
    # A. Average Total Degree boundary: V=16, E_dir=1 -> 2/16 = 0.125 -> 0.13 (ROUND_HALF_UP)
    model_16 = ArchitectureModel(
        systemName="phase6-deg-total-boundary-16",
        entities=[
            ArchitectureEntity(id=f"n{i}", name=f"N{i}", type="Service", technology="Python", source="Detected")
            for i in range(16)
        ],
        relationships=[
            ArchitectureRelationship(id="r1", source="n0", target="n1", type="CALLS")
        ],
    )
    res_16 = AnalysisPipeline.execute_analysis(model_16, project_id="p6-deg16")
    c_16 = res_16.complexity
    assert c_16.node_count == 16
    assert c_16.edge_count == 1
    assert c_16.average_total_degree == 0.13
    assert c_16.average_degree == 0.13
    assert c_16.average_out_degree == 0.06  # 1/16 = 0.0625 -> 0.06

    # B. Average Out-Degree boundary: V=8, E_dir=1 -> 1/8 = 0.125 -> 0.13 (ROUND_HALF_UP)
    model_8 = ArchitectureModel(
        systemName="phase6-deg-out-boundary-8",
        entities=[
            ArchitectureEntity(id=f"n{i}", name=f"N{i}", type="Service", technology="Python", source="Detected")
            for i in range(8)
        ],
        relationships=[
            ArchitectureRelationship(id="r1", source="n0", target="n1", type="CALLS")
        ],
    )
    res_8 = AnalysisPipeline.execute_analysis(model_8, project_id="p6-deg8")
    c_8 = res_8.complexity
    assert c_8.node_count == 8
    assert c_8.edge_count == 1
    assert c_8.average_out_degree == 0.13
    assert c_8.average_total_degree == 0.25
    assert c_8.average_degree == 0.25
