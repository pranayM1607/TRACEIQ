import pytest
from app.models.schemas import (
    ArchitectureEntity,
    ArchitectureModel,
    ArchitectureRelationship,
    SourceEvidence,
)
from app.services.graph_service import GraphService
from app.services.pipeline_service import AnalysisPipeline
from app.services.spof_service import SpofService


def _entity(eid: str, name: str | None = None, etype: str = "Service") -> ArchitectureEntity:
    return ArchitectureEntity(
        id=eid,
        name=name or eid,
        type=etype,
        technology="Java" if etype != "Database" else "MySQL",
    )


def _rel(
    rid: str,
    source: str,
    target: str,
    rtype: str = "CALLS",
    confidence: str | float = "HIGH",
    line: int = 12,
    line_range: str = "12-12",
    extraction_method: str = "regex_pattern",
) -> ArchitectureRelationship:
    return ArchitectureRelationship(
        id=rid,
        source=source,
        target=target,
        type=rtype,
        confidence=confidence,
        sourceEvidence=SourceEvidence(
            file="src/App.java",
            line=line,
            lineRange=line_range,
            confidence=confidence,
            extractionMethod=extraction_method,
        ),
    )


class TestPhase11ConfidenceContract:
    """P0-1: Preserve label and numeric confidence without fabricated conversions."""

    def test_string_confidence_preserved_without_numeric_fabrication(self):
        rel = _rel("r1", "a", "b", "USES", confidence="MEDIUM", line=25, line_range="25-27")
        assert rel.confidence == "MEDIUM"
        assert rel.confidence_label == "MEDIUM"
        assert rel.confidence_score is None
        assert rel.sourceEvidence.confidence == "MEDIUM"
        assert rel.sourceEvidence.confidence_label == "MEDIUM"
        assert rel.sourceEvidence.confidence_score is None
        assert rel.sourceEvidence.lineRange == "25-27"
        assert rel.sourceEvidence.extractionMethod == "regex_pattern"

    def test_numeric_confidence_preserved_without_label_fabrication(self):
        rel = _rel("r2", "a", "b", "CALLS", confidence=0.82, line=40, line_range="40-41")
        assert rel.confidence == 0.82
        assert rel.confidence_score == 0.82
        assert rel.confidence_label is None
        assert rel.sourceEvidence.confidence == 0.82
        assert rel.sourceEvidence.confidence_score == 0.82
        assert rel.sourceEvidence.confidence_label is None

    def test_ts_generated_payload_roundtrip_and_pipeline(self):
        payload = {
            "systemName": "ts-payload-test",
            "entities": [
                {"id": "studentcontroller", "name": "StudentController", "type": "Service", "technology": "Spring Boot"},
                {"id": "studentservice", "name": "StudentService", "type": "Service", "technology": "Spring Boot"},
                {"id": "studentrepo", "name": "StudentRepo", "type": "Repository", "technology": "Spring Data JPA"},
                {"id": "mysql-db", "name": "MySQL", "type": "Database", "technology": "MySQL"},
                {"id": "ep-get", "name": "GET /students", "type": "API Endpoint", "technology": "REST"},
            ],
            "relationships": [
                {
                    "id": "rel-1",
                    "source": "studentcontroller",
                    "target": "studentservice",
                    "type": "USES",
                    "confidence": "HIGH",
                    "sourceEvidence": {
                        "file": "StudentController.java",
                        "line": 14,
                        "lineRange": "14-14",
                        "confidence": "HIGH",
                        "extractionMethod": "spring_di_injection",
                    },
                },
                {
                    "id": "rel-2",
                    "source": "studentservice",
                    "target": "studentrepo",
                    "type": "USES",
                    "confidence": "HIGH",
                    "sourceEvidence": {
                        "file": "StudentService.java",
                        "line": 11,
                        "lineRange": "11-11",
                        "confidence": "HIGH",
                        "extractionMethod": "spring_di_injection",
                    },
                },
                {
                    "id": "rel-3",
                    "source": "studentservice",
                    "target": "studentrepo",
                    "type": "CALLS",
                    "confidence": "MEDIUM",
                    "sourceEvidence": {
                        "file": "StudentService.java",
                        "line": 22,
                        "lineRange": "22-24",
                        "confidence": "MEDIUM",
                        "extractionMethod": "method_invocation",
                    },
                },
                {
                    "id": "rel-4",
                    "source": "studentrepo",
                    "target": "mysql-db",
                    "type": "QUERIES",
                    "confidence": "HIGH",
                    "sourceEvidence": {
                        "file": "application.properties",
                        "line": 2,
                        "lineRange": "2-2",
                        "confidence": "HIGH",
                        "extractionMethod": "config_datasource",
                    },
                },
                {
                    "id": "rel-5",
                    "source": "studentcontroller",
                    "target": "ep-get",
                    "type": "EXPOSES",
                    "confidence": "HIGH",
                    "sourceEvidence": {
                        "file": "StudentController.java",
                        "line": 18,
                        "lineRange": "18-19",
                        "confidence": "HIGH",
                        "extractionMethod": "spring_mapping",
                    },
                },
            ],
        }
        model = ArchitectureModel(**payload)
        result = AnalysisPipeline.execute_analysis(model, project_id="ts-payload-test")

        # P0-1 & P0-2 & P0-4 & P0-5 & P0-6 assertions on TS-shaped payload
        assert result.complexity.total_relationships_count == 5
        assert result.complexity.dependency_relationships_count == 4
        assert result.complexity.unique_dependency_pairs_count == 3
        assert result.complexity.edge_count == 3
        assert "McCabe" not in result.complexity.formula_explanation
        assert "E - V + P" in result.complexity.formula_explanation

        repo_metrics = result.component_metrics["studentrepo"]
        assert repo_metrics.direct_callers_count == 1
        assert repo_metrics.in_degree == 1
        assert repo_metrics.incoming_relationship_count == 2
        assert repo_metrics.direct_callers == ["studentservice"]

        # Parallel edges aggregated into one high-risk dependency pair without dropping mechanisms
        pair_findings = [
            d for d in result.high_risk_dependencies
            if d.source_id == "studentservice" and d.target_id == "studentrepo"
        ]
        assert len(pair_findings) == 1
        assert pair_findings[0].supporting_relationship_count == 2
        assert set(pair_findings[0].supporting_relationship_types) == {"USES", "CALLS"}
        assert len(pair_findings[0].supporting_evidence) == 2


class TestPhase11SpofTopologies:
    """P0-3: Required 7-case SPOF verification suite."""

    def _run_spof(self, entities, rels):
        model = ArchitectureModel(systemName="spof-test", entities=entities, relationships=rels)
        G = GraphService.build_networkx_graph(model, projection="dependency")
        spofs = SpofService.detect_spofs(G, entities)
        return G, {s.component_id: s for s in spofs}

    def test_case_1_linear_chain(self):
        # A -> B -> C: B is TRANSIT SPOF; A and C are not
        entities = [_entity("A"), _entity("B"), _entity("C")]
        rels = [_rel("r1", "A", "B"), _rel("r2", "B", "C")]
        _, by_id = self._run_spof(entities, rels)
        assert by_id["B"].is_spof is True
        assert by_id["B"].spof_type == "TRANSIT"
        assert by_id["B"].disconnected_paths_count == 1
        assert by_id["A"].is_spof is False
        assert by_id["C"].is_spof is False

    def test_case_2_directed_cycle_and_alternate_path(self):
        # Single directed ring A -> B -> C -> A: removing any single hop severs 2-hop directed reachability
        entities = [_entity("A"), _entity("B"), _entity("C")]
        rels = [_rel("r1", "A", "B"), _rel("r2", "B", "C"), _rel("r3", "C", "A")]
        _, by_id = self._run_spof(entities, rels)
        assert by_id["A"].is_spof is True
        assert by_id["B"].is_spof is True
        assert by_id["C"].is_spof is True

        # Redundant alternate path A -> B -> D and A -> C -> D: neither B nor C is a SPOF
        entities_alt = [_entity("A"), _entity("B"), _entity("C"), _entity("D")]
        rels_alt = [
            _rel("r1", "A", "B"),
            _rel("r2", "B", "D"),
            _rel("r3", "A", "C"),
            _rel("r4", "C", "D"),
        ]
        _, alt_by_id = self._run_spof(entities_alt, rels_alt)
        assert alt_by_id["B"].is_spof is False
        assert alt_by_id["C"].is_spof is False

    def test_case_3_shared_database_dependency(self):
        # Svc1 -> DB, Svc2 -> DB, Svc3 -> DB: DB is SHARED_DATASTORE SPOF
        entities = [
            _entity("Svc1"),
            _entity("Svc2"),
            _entity("Svc3"),
            _entity("DB", "OrdersDB", etype="Database"),
        ]
        rels = [
            _rel("r1", "Svc1", "DB", "QUERIES"),
            _rel("r2", "Svc2", "DB", "QUERIES"),
            _rel("r3", "Svc3", "DB", "QUERIES"),
        ]
        _, by_id = self._run_spof(entities, rels)
        assert by_id["DB"].is_spof is True
        assert by_id["DB"].spof_type == "SHARED_DATASTORE"
        assert by_id["DB"].distinct_direct_callers_count == 3
        assert by_id["Svc1"].is_spof is False

    def test_case_4_parallel_edges_from_single_caller_do_not_trigger_spof(self):
        # Svc1 --(USES, CALLS)--> Repo1 (only 1 distinct caller, no downstream targets)
        entities = [
            _entity("Svc1"),
            _entity("Repo1", etype="Database"),
        ]
        rels = [
            _rel("r1", "Svc1", "Repo1", "USES"),
            _rel("r2", "Svc1", "Repo1", "CALLS"),
        ]
        G, by_id = self._run_spof(entities, rels)
        assert G.number_of_edges() == 1
        assert by_id["Repo1"].distinct_direct_callers_count == 1
        assert by_id["Repo1"].incoming_relationship_count == 2
        assert by_id["Repo1"].is_spof is False

    def test_case_5_two_distinct_callers_to_one_sink_target(self):
        # Svc1 -> SharedSvc, Svc2 -> SharedSvc (terminal sink with 2 distinct callers)
        entities = [_entity("Svc1"), _entity("Svc2"), _entity("SharedSvc")]
        rels = [
            _rel("r1", "Svc1", "SharedSvc", "CALLS"),
            _rel("r2", "Svc2", "SharedSvc", "CALLS"),
        ]
        _, by_id = self._run_spof(entities, rels)
        assert by_id["SharedSvc"].distinct_direct_callers_count == 2
        assert by_id["SharedSvc"].incoming_relationship_count == 2
        assert by_id["SharedSvc"].is_spof is True
        assert by_id["SharedSvc"].spof_type == "SHARED_DATASTORE"

    def test_case_6_disconnected_components(self):
        # Component 1: A -> B -> C (B is TRANSIT SPOF)
        # Component 2: D -> E (isolated pair; neither D nor E is SPOF)
        entities = [_entity("A"), _entity("B"), _entity("C"), _entity("D"), _entity("E")]
        rels = [
            _rel("r1", "A", "B"),
            _rel("r2", "B", "C"),
            _rel("r3", "D", "E"),
        ]
        _, by_id = self._run_spof(entities, rels)
        assert by_id["B"].is_spof is True
        assert by_id["B"].severed_components == ["A", "C"]
        assert by_id["D"].is_spof is False
        assert by_id["E"].is_spof is False

    def test_case_7_api_exposure_edges_excluded(self):
        # Ctrl --EXPOSES--> EP1, Ctrl --EXPOSES--> EP2, Ctrl --CALLS--> Svc
        # Without excluding EXPOSES, Ctrl would connect EP1/EP2 or count 3 outbound links.
        # In dependency projection, EXPOSES is excluded so neither Ctrl nor EP1/EP2 are SPOFs.
        entities = [
            _entity("Ctrl"),
            _entity("Svc"),
            _entity("EP1", etype="API Endpoint"),
            _entity("EP2", etype="API Endpoint"),
        ]
        rels = [
            _rel("r1", "Ctrl", "EP1", "EXPOSES"),
            _rel("r2", "Ctrl", "EP2", "EXPOSES"),
            _rel("r3", "Ctrl", "Svc", "CALLS"),
        ]
        G, by_id = self._run_spof(entities, rels)
        assert G.number_of_edges() == 1
        assert by_id["Ctrl"].is_spof is False
        assert by_id["Svc"].is_spof is False
        assert by_id["EP1"].is_spof is False
        assert by_id["EP2"].is_spof is False
