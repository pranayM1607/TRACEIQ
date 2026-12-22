from app.models.schemas import (
    ArchitectureEntity,
    ArchitectureModel,
    ArchitectureRelationship,
    SourceEvidence,
)
from app.services.classifier_service import classify_component
from app.services.complexity_service import ComplexityService
from app.services.graph_service import GraphService
from app.services.pipeline_service import AnalysisPipeline
from app.services.spof_service import SpofService


def _entity(eid: str, etype: str = "Service", tech: str = "Python", meta: dict | None = None) -> ArchitectureEntity:
    return ArchitectureEntity(
        id=eid,
        name=eid,
        type=etype,
        technology=tech,
        metadata=meta or {},
    )


def _rel(rid: str, s: str, t: str, rtype: str = "CALLS") -> ArchitectureRelationship:
    return ArchitectureRelationship(
        id=rid,
        source=s,
        target=t,
        type=rtype,
        sourceEvidence=SourceEvidence(file="app.py", line=10, confidence="HIGH"),
    )


class TestPhase12CycleRank:
    """P0-1: Standard undirected cycle_rank = E_undirected - V + P."""

    def test_isolated_vertices_contribute_zero(self):
        entities = [_entity(f"n{i}") for i in range(6)]
        model = ArchitectureModel(systemName="isolated", entities=entities, relationships=[])
        G = GraphService.build_networkx_graph(model, projection="dependency")
        comp = ComplexityService.analyze_complexity(G)
        assert comp.node_count == 6
        assert comp.edge_count == 0
        assert comp.undirected_edge_count == 0
        assert comp.weakly_connected_components == 6
        assert comp.cycle_rank == 0
        assert comp.cyclomatic_complexity == 0
        assert "E - V + P" in comp.formula_explanation
        assert "McCabe" not in comp.formula_explanation

    def test_bidirectional_two_cycle_collapses_to_one_undirected_edge(self):
        entities = [_entity("A"), _entity("B")]
        rels = [_rel("r1", "A", "B"), _rel("r2", "B", "A")]
        model = ArchitectureModel(systemName="two-cycle", entities=entities, relationships=rels)
        G = GraphService.build_networkx_graph(model, projection="dependency")
        comp = ComplexityService.analyze_complexity(G)
        assert comp.edge_count == 2
        assert comp.undirected_edge_count == 1
        assert comp.weakly_connected_components == 1
        assert comp.cycle_rank == 0
        assert comp.cycles_count == 1

    def test_triangle_has_cycle_rank_one_plus_isolated_nodes(self):
        entities = [_entity("A"), _entity("B"), _entity("C"), _entity("ISO1", etype="API")]
        rels = [_rel("r1", "A", "B"), _rel("r2", "B", "C"), _rel("r3", "C", "A")]
        model = ArchitectureModel(systemName="triangle", entities=entities, relationships=rels)
        G = GraphService.build_networkx_graph(model, projection="dependency")
        comp = ComplexityService.analyze_complexity(G)
        assert comp.node_count == 4
        assert comp.undirected_edge_count == 3
        assert comp.weakly_connected_components == 2
        assert comp.cycle_rank == 1  # 3 - 4 + 2 = 1


class TestPhase12RuntimeVsArtifactSpofs:
    """P0-4: Separate runtime SPOF candidates from non-runtime code artifacts."""

    def test_artifact_classification_rules(self):
        dto = _entity("student", etype="Module", tech="Java Domain Entity / DTO", meta={"role": "entity", "filePath": "src/entity/Student.java", "annotations": ["Entity"]})
        proto = _entity("demo_pb2-service", etype="Library", tech="Generated Protobuf / gRPC Stub", meta={"role": "generated", "filePath": "emailservice/demo_pb2.py"})
        ui_comp = _entity("app-service", etype="Module", tech="React Component", meta={"role": "ui_component", "filePath": "src/App.tsx"})
        types_mod = _entity("types-service", etype="Module", tech="TypeScript Type Definitions", meta={"filePath": "src/types.ts"})
        runtime_svc = _entity("orderservice", etype="Service", tech="Java / Spring Boot Service", meta={"role": "service", "annotations": ["Service"], "filePath": "src/OrderService.java"})

        assert classify_component(dto)["component_category"] == "DATA_MODEL_DTO"
        assert classify_component(dto)["operational_spof_eligible"] is False
        assert classify_component(proto)["component_category"] == "LIBRARY_GENERATED"
        assert classify_component(proto)["operational_spof_eligible"] is False
        assert classify_component(ui_comp)["component_category"] == "UI_COMPONENT"
        assert classify_component(ui_comp)["operational_spof_eligible"] is False
        assert classify_component(types_mod)["component_category"] == "SOURCE_MODULE"
        assert classify_component(types_mod)["operational_spof_eligible"] is False
        assert classify_component(runtime_svc)["component_category"] == "RUNTIME_SERVICE"
        assert classify_component(runtime_svc)["operational_spof_eligible"] is True

    def test_spof_three_way_classification_preserves_all_entities(self):
        main_ui = _entity("main-ui", etype="Module", tech="TypeScript Module", meta={"filePath": "src/main.tsx"})
        app_ui = _entity("app-ui", etype="Module", tech="React Component", meta={"role": "ui_component", "filePath": "src/App.tsx"})
        types_file = _entity("types-ts", etype="Module", tech="TypeScript Type Definitions", meta={"filePath": "src/types.ts"})
        backend = _entity("backend-api", etype="Service", tech="Express.js Route Service", meta={"role": "service", "filePath": "server.ts"})
        db = _entity("orders-db", etype="Database", tech="PostgreSQL")

        entities = [main_ui, app_ui, types_file, backend, db]
        rels = [
            _rel("r1", "main-ui", "app-ui", "CALLS"),
            _rel("r2", "app-ui", "backend-api", "CALLS"),
            _rel("r3", "app-ui", "types-ts", "USES"),
            _rel("r4", "main-ui", "types-ts", "USES"),
            _rel("r5", "backend-api", "orders-db", "QUERIES"),
        ]
        model = ArchitectureModel(systemName="mixed-app", entities=entities, relationships=rels)
        res = AnalysisPipeline.execute_analysis(model, project_id="mixed-app")

        # All 5 entities preserved in output model
        assert len(res.architecture.entities) == 5

        by_id = {s.component_id: s for s in res.spofs}
        # React App is a structural articulation point in the module graph, but NOT an operational SPOF
        assert by_id["app-ui"].is_structural_articulation_point is True
        assert by_id["app-ui"].is_dependency_critical is True
        assert by_id["app-ui"].is_operational_spof_candidate is False
        assert by_id["app-ui"].is_spof is False
        assert by_id["app-ui"].spof_classification == "STRUCTURAL_ARTICULATION_ONLY"

        # types.ts is a dependency-critical shared artifact, NOT an operational SPOF
        assert by_id["types-ts"].is_structural_articulation_point is False
        assert by_id["types-ts"].is_dependency_critical is True
        assert by_id["types-ts"].is_operational_spof_candidate is False
        assert by_id["types-ts"].is_spof is False
        assert by_id["types-ts"].spof_classification == "DEPENDENCY_CRITICAL_ARTIFACT"

        # backend-api is a runtime service bridging UI to orders-db -> Operational SPOF candidate
        assert by_id["backend-api"].is_structural_articulation_point is True
        assert by_id["backend-api"].is_operational_spof_candidate is True
        assert by_id["backend-api"].is_spof is True
        assert by_id["backend-api"].spof_classification == "OPERATIONAL_SPOF_CANDIDATE"
        assert "static topology" in by_id["backend-api"].explanation.lower()
