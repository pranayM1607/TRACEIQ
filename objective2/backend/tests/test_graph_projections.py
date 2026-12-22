import pytest
from app.models.schemas import (
    ArchitectureModel,
    ArchitectureEntity,
    ArchitectureRelationship,
    SourceEvidence,
)
from app.services.graph_projection_service import GraphProjectionService
from app.services.graph_service import GraphService
from app.services.pipeline_service import AnalysisPipeline


def test_ten_projection_topologies():
    """Validates the 10 core projection topologies in Python matching TypeScript."""
    cases = [
        (1, "CALLS", "dependency", "CALLS"),
        (2, "USES", "dependency", "USES"),
        (3, "DEPENDS_ON", "dependency", "DEPENDS_ON"),
        (4, "CONNECTS_TO", "dependency", "CONNECTS_TO"),
        (5, "QUERIES", "dependency", "QUERIES"),
        (6, "LOADS", "dependency", "LOADS"),
        (7, "CONTAINS", "containment", "CONTAINS"),
        (8, "EXPOSES", "api_exposure", "EXPOSES"),
    ]

    for cid, name, expected_cat, rel_type in cases:
        rel = ArchitectureRelationship(id=f"r{cid}", source="A", target="B", type=rel_type)
        projections = GraphProjectionService.project_relationships([rel])
        cat = GraphProjectionService.classify_relationship(rel)

        assert cat == expected_cat, f"Case {cid} ({name}) category mismatch: got {cat}"
        if expected_cat == "dependency":
            assert len(projections.dependency) == 1
            assert projections.summary.dependency_count == 1
        elif expected_cat == "containment":
            assert len(projections.containment) == 1
            assert projections.summary.containment_count == 1
        elif expected_cat == "apiExposure":
            assert len(projections.apiExposure) == 1
            assert projections.summary.api_exposure_count == 1

        assert projections.summary.total_count == 1


def test_case_insensitivity():
    """Validates case-insensitive classification."""
    variants = ["calls", "Calls", "CALLS", "  cAlLs  ", "depends_on", "Depends_On"]
    for v in variants:
        cat = GraphProjectionService.classify_relationship(v)
        assert cat == "dependency", f"Failed for {v}"


def test_mixed_graph_topology():
    """Validates Topology 9: Mixed graph containing all categories."""
    rels = [
        ArchitectureRelationship(id="m1", source="frontend", target="backend", type="CALLS"),
        ArchitectureRelationship(id="m2", source="backend", target="database", type="QUERIES"),
        ArchitectureRelationship(id="m3", source="backend", target="config", type="IMPORTS"),
        ArchitectureRelationship(id="m4", source="root", target="backend", type="CONTAINS"),
        ArchitectureRelationship(id="m5", source="backend", target="/health", type="EXPOSES"),
        ArchitectureRelationship(id="m6", source="backend", target="/metrics", type="EXPOSES_ROUTE"),
        ArchitectureRelationship(id="m7", source="backend", target="audit-log", type="CUSTOM_AUDIT"),
    ]

    projections = GraphProjectionService.project_relationships(rels)
    s = projections.summary

    assert s.dependency_count == 3
    assert s.containment_count == 1
    assert s.api_exposure_count == 2
    assert s.other_count == 1
    assert s.total_count == 7
    assert s.total_count == s.dependency_count + s.containment_count + s.api_exposure_count + s.other_count


def test_unknown_custom_types_topology():
    """Validates Topology 10: Unknown/custom types safely categorized in 'other'."""
    rels = [
        ArchitectureRelationship(id="u1", source="nodeA", target="nodeB", type="NOTIFIES"),
        ArchitectureRelationship(id="u2", source="nodeB", target="nodeC", type="INHERITS_FROM"),
        ArchitectureRelationship(id="u3", source="nodeC", target="nodeD", type="RANDOM_CUSTOM_RELATION"),
    ]

    projections = GraphProjectionService.project_relationships(rels)
    s = projections.summary

    assert s.dependency_count == 0
    assert s.containment_count == 0
    assert s.api_exposure_count == 0
    assert s.other_count == 3
    assert s.total_count == 3
    assert [r.id for r in projections.other] == ["u1", "u2", "u3"]


def test_metadata_and_provenance_preservation():
    """Verifies that projection does not drop or alter any relationship metadata."""
    evidence = SourceEvidence(
        file="src/main.py",
        lineRange="10-25",
        method="AST Parser",
        evidenceSnippet="requests.post('/data')",
    )
    rel = ArchitectureRelationship(
        id="rel-meta-1",
        source="service-a",
        target="service-b",
        type="CALLS",
        confidence=0.95,
        sourceEvidence=evidence,
    )

    projections = GraphProjectionService.project_relationships([rel])
    preserved = projections.dependency[0]

    assert preserved.id == rel.id
    assert preserved.source == rel.source
    assert preserved.target == rel.target
    assert preserved.type == rel.type
    assert preserved.confidence == rel.confidence
    assert preserved.sourceEvidence.file == "src/main.py"
    assert preserved.sourceEvidence.lineRange == "10-25"
    assert preserved.sourceEvidence.method == "AST Parser"
    assert preserved.sourceEvidence.evidenceSnippet == "requests.post('/data')"


def test_objective2_pipeline_projection_isolation():
    """Verifies that pipeline analysis executes strictly on dependency edges while retaining 100% of the model."""
    entities = [
        ArchitectureEntity(id="repo", name="Repo Root", type="Repository"),
        ArchitectureEntity(id="svc-a", name="Service A", type="Service"),
        ArchitectureEntity(id="svc-b", name="Service B", type="Service"),
        ArchitectureEntity(id="endpoint", name="/login", type="API"),
    ]
    relationships = [
        ArchitectureRelationship(id="r-cont-1", source="repo", target="svc-a", type="CONTAINS"),
        ArchitectureRelationship(id="r-cont-2", source="repo", target="svc-b", type="CONTAINS"),
        ArchitectureRelationship(id="r-api-1", source="svc-a", target="endpoint", type="EXPOSES"),
        ArchitectureRelationship(id="r-dep-1", source="svc-a", target="svc-b", type="CALLS"),
    ]
    model = ArchitectureModel(
        systemName="IsolationApp",
        version="1.0.0",
        entities=entities,
        relationships=relationships,
    )

    result = AnalysisPipeline.execute_analysis(model, project_id="test-iso")

    # Dependency graph should only have the 1 CALLS edge
    assert result.complexity.edge_count == 1

    # Component degree checks: repo and endpoint should have 0 degree in dependency graph
    assert result.component_metrics["repo"].in_degree == 0
    assert result.component_metrics["repo"].out_degree == 0
    assert result.component_metrics["endpoint"].in_degree == 0
    assert result.component_metrics["endpoint"].out_degree == 0

    assert result.component_metrics["svc-a"].out_degree == 1
    assert result.component_metrics["svc-a"].in_degree == 0
    assert result.component_metrics["svc-b"].in_degree == 1
    assert result.component_metrics["svc-b"].out_degree == 0

    # 100% full architecture retained in returned result
    assert len(result.architecture.entities) == 4
    assert len(result.architecture.relationships) == 4
