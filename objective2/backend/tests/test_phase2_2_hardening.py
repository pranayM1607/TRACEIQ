import copy
import json
from typing import Dict, List, Set, Tuple
import networkx as nx
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.main import app
from app.database.session import Base, get_db
from app.models.database import ProjectRecord, AnalysisRecord
from app.models.schemas import (
    ArchitectureEntity,
    ArchitectureModel,
    ArchitectureRelationship,
    ArchitectureStats,
)
from app.services.graph_service import GraphService
from app.services.spof_service import SpofService
from app.services.pipeline_service import AnalysisPipeline
from app.api.endpoints import _LATEST_ANALYSIS_CACHE


def _mk_entity(eid: str, name: str, etype: str = "Service") -> ArchitectureEntity:
    return ArchitectureEntity(
        id=eid,
        name=name,
        type=etype,
        technology="MySQL" if etype == "Database" else "Python",
        source="Detected",
    )


def _mk_rel(rid: str, src: str, tgt: str, rtype: str = "CALLS") -> ArchitectureRelationship:
    return ArchitectureRelationship(
        id=rid,
        source=src,
        target=tgt,
        type=rtype,
        confidence=0.9,
        extractionMethod="AST Call Analyzer",
    )


def _mk_model(name: str, entities: List[ArchitectureEntity], rels: List[ArchitectureRelationship]) -> ArchitectureModel:
    return ArchitectureModel(
        systemName=name,
        version="1.0.0",
        inputType="codebase",
        entities=entities,
        relationships=rels,
        stats=ArchitectureStats(
            services=sum(1 for e in entities if e.type == "Service"),
            databases=sum(1 for e in entities if e.type == "Database"),
            totalFiles=len(entities),
        ),
    )


def _naive_transitively_severed_reference(G: nx.DiGraph, v: str) -> Tuple[List[Tuple[str, str]], List[List[str]]]:
    """
    Independent brute-force counterfactual SPOF reference matching the pre-Phase-2.2
    nx.has_path over G.copy().remove_node(v) implementation.
    """
    nodes = sorted(G.nodes())
    baseline_pairs: List[Tuple[str, str]] = []
    for s in nodes:
        for t in sorted(nx.descendants(G, s)):
            baseline_pairs.append((s, t))

    G_sub = G.copy()
    G_sub.remove_node(v)
    severed_pairs: List[Tuple[str, str]] = []
    sample_paths: List[List[str]] = []
    for s, t in baseline_pairs:
        if s == v or t == v:
            continue
        if not nx.has_path(G_sub, s, t):
            severed_pairs.append((s, t))
            if len(sample_paths) < 6:
                p = nx.shortest_path(G, s, t)
                if v in p:
                    sample_paths.append(p)
    return severed_pairs, sample_paths


def _skip_dag_model(n: int) -> ArchitectureModel:
    entities = [_mk_entity(f"n-{i:03d}", f"Svc{i:03d}") for i in range(n)]
    rels: List[ArchitectureRelationship] = []
    idx = 0
    for i in range(n - 1):
        rels.append(_mk_rel(f"r-{idx}", entities[i].id, entities[i + 1].id))
        idx += 1
        if i + 3 < n:
            rels.append(_mk_rel(f"r-{idx}", entities[i].id, entities[i + 3].id))
            idx += 1
    return _mk_model(f"SkipDAG-{n}", entities, rels)


def test_spof_optimization_matches_brute_force_reference():
    topologies = [
        # Linear chain
        _mk_model(
            "Linear",
            [_mk_entity("A", "A"), _mk_entity("B", "B"), _mk_entity("C", "C"), _mk_entity("D", "D")],
            [_mk_rel("r1", "A", "B"), _mk_rel("r2", "B", "C"), _mk_rel("r3", "C", "D")],
        ),
        # Overlapping 3-cycle + external branch
        _mk_model(
            "CyclesAndBranch",
            [_mk_entity("A", "A"), _mk_entity("B", "B"), _mk_entity("C", "C"), _mk_entity("D", "D"), _mk_entity("DB", "DB", "Database")],
            [
                _mk_rel("r1", "A", "B"),
                _mk_rel("r2", "B", "C"),
                _mk_rel("r3", "C", "A"),
                _mk_rel("r4", "B", "D"),
                _mk_rel("r5", "C", "DB", "QUERIES"),
                _mk_rel("r6", "D", "DB", "QUERIES"),
            ],
        ),
        # Diamond with bypass + shared choke point
        _mk_model(
            "DiamondBypass",
            [_mk_entity("GW", "GW"), _mk_entity("S1", "S1"), _mk_entity("S2", "S2"), _mk_entity("Core", "Core"), _mk_entity("DB", "DB", "Database")],
            [
                _mk_rel("r1", "GW", "S1"),
                _mk_rel("r2", "GW", "S2"),
                _mk_rel("r3", "S1", "Core"),
                _mk_rel("r4", "S2", "Core"),
                _mk_rel("r5", "Core", "DB", "QUERIES"),
            ],
        ),
        # Disconnected components
        _mk_model(
            "Disconnected",
            [_mk_entity("A", "A"), _mk_entity("B", "B"), _mk_entity("C", "C"), _mk_entity("D", "D"), _mk_entity("E", "E")],
            [_mk_rel("r1", "A", "B"), _mk_rel("r2", "B", "C"), _mk_rel("r3", "D", "E")],
        ),
        # Non-trivial skip-DAG N=25
        _skip_dag_model(25),
    ]

    for model in topologies:
        G = GraphService.build_networkx_graph(model)
        spof_results = SpofService.detect_spofs(G, model.entities)
        assert len(spof_results) == len(model.entities)

        for spof in spof_results:
            ref_pairs, ref_paths = _naive_transitively_severed_reference(G, spof.component_id)
            direct_callers = sorted(list(G.predecessors(spof.component_id)))
            ancestors: Set[str] = set(nx.ancestors(G, spof.component_id))
            entity = next(e for e in model.entities if e.id == spof.component_id)
            is_shared_sink = (
                (entity.type in ("Database", "External System") or G.out_degree(spof.component_id) == 0)
                and len(direct_callers) >= 2
            )
            expected_disconnected = len(ref_pairs) + (len(ancestors) if is_shared_sink else 0)
            assert spof.disconnected_paths_count == expected_disconnected, (
                f"{model.systemName} node={spof.component_id}: {spof.disconnected_paths_count} != {expected_disconnected}"
            )
            if not is_shared_sink:
                assert spof.severed_paths[:6] == ref_paths, (
                    f"{model.systemName} node={spof.component_id}: severed_paths mismatch"
                )


def test_legacy_sqlite_record_detection_and_non_mutating_reanalysis(tmp_path):
    db_file = tmp_path / "test_legacy_compat.db"
    test_engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    model = _mk_model(
        "LegacyApp",
        [_mk_entity("ctrl", "Controller"), _mk_entity("svc", "Service"), _mk_entity("db", "AppDB", "Database")],
        [_mk_rel("r1", "ctrl", "svc"), _mk_rel("r2", "svc", "db", "QUERIES")],
    )
    baseline = AnalysisPipeline.execute_analysis(model, project_id="proj-legacy-pre2")

    # Construct authentic pre-Phase-2 payload (no system_risk key) and Phase 2.0 payload (no component_attributions)
    pre_phase2_dict = copy.deepcopy(baseline.model_dump())
    pre_phase2_dict.pop("system_risk", None)
    pre_phase2_dict.pop("analysis_schema_version", None)
    pre_phase2_dict.pop("is_legacy_record", None)
    pre_phase2_dict.pop("legacy_notice", None)

    phase20_dict = copy.deepcopy(baseline.model_dump())
    phase20_dict["system_risk"].pop("component_attributions", None)
    phase20_dict.pop("analysis_schema_version", None)
    phase20_dict.pop("is_legacy_record", None)
    phase20_dict.pop("legacy_notice", None)

    current_dict = copy.deepcopy(baseline.model_dump())
    current_dict["project_id"] = "proj-current-21"

    no_arch_dict = copy.deepcopy(pre_phase2_dict)
    no_arch_dict["project_id"] = "proj-no-arch"

    db = TestingSession()
    try:
        for pid in ("proj-legacy-pre2", "proj-phase20", "proj-current-21", "proj-no-arch"):
            _LATEST_ANALYSIS_CACHE.pop(pid, None)
            if pid != "proj-no-arch":
                db.add(
                    ProjectRecord(
                        id=pid,
                        name=model.systemName,
                        version="1.0.0",
                        architecture_json=model.model_dump_json(),
                    )
                )
        db.add(
            AnalysisRecord(
                id="run-legacy-pre2",
                project_id="proj-legacy-pre2",
                critical_count=1,
                high_risk_count=1,
                spof_count=1,
                complexity_rating="LOW",
                result_json=json.dumps(pre_phase2_dict),
            )
        )
        db.add(
            AnalysisRecord(
                id="run-phase20",
                project_id="proj-phase20",
                critical_count=1,
                high_risk_count=1,
                spof_count=1,
                complexity_rating="LOW",
                result_json=json.dumps(phase20_dict),
            )
        )
        db.add(
            AnalysisRecord(
                id="run-current-21",
                project_id="proj-current-21",
                critical_count=1,
                high_risk_count=1,
                spof_count=1,
                complexity_rating="LOW",
                result_json=json.dumps(current_dict),
            )
        )
        db.commit()

        def override_get_db():
            s = TestingSession()
            try:
                yield s
            finally:
                s.close()

        app.dependency_overrides[get_db] = override_get_db
        client = TestClient(app)

        # 1. Pre-Phase-2 legacy row is readable, flagged explicitly, without fabricated system_risk
        r1 = client.get("/api/v1/projects/proj-legacy-pre2/analysis")
        assert r1.status_code == 200
        j1 = r1.json()
        assert j1["analysis_schema_version"] == "legacy-pre-phase2"
        assert j1["is_legacy_record"] is True
        assert j1["system_risk"] is None
        assert "reanalyze=true" in (j1["legacy_notice"] or "")

        # 2. Risk sub-endpoint exposes legacy flags clearly
        r1_risk = client.get("/api/v1/projects/proj-legacy-pre2/risk-analysis")
        assert r1_risk.status_code == 200
        assert r1_risk.json()["is_legacy_record"] is True
        assert r1_risk.json()["analysis_schema_version"] == "legacy-pre-phase2"
        assert r1_risk.json()["system_risk"] is None

        # 3. ?reanalyze=true recomputes Phase 2.1 in memory WITHOUT mutating historical DB row
        r1_re = client.get("/api/v1/projects/proj-legacy-pre2/analysis?reanalyze=true")
        assert r1_re.status_code == 200
        j1_re = r1_re.json()
        assert j1_re["analysis_schema_version"] == "phase2.1-explainable-v1"
        assert j1_re["is_legacy_record"] is False
        assert j1_re["system_risk"]["formula_version"] == "phase2-unified-7dim-v1"
        assert len(j1_re["system_risk"]["component_attributions"]) == 3

        # Verify historical DB row remained completely unmodified
        db.expire_all()
        row_after = db.query(AnalysisRecord).filter(AnalysisRecord.id == "run-legacy-pre2").first()
        assert row_after is not None
        assert json.loads(row_after.result_json).get("system_risk") is None

        # 4. Phase 2.0 row is flagged distinctly from pre-Phase-2 and Phase 2.1
        r2 = client.get("/api/v1/projects/proj-phase20/analysis")
        assert r2.status_code == 200
        j2 = r2.json()
        assert j2["analysis_schema_version"] == "phase2.0-unified-v1"
        assert j2["is_legacy_record"] is True
        assert j2["system_risk"] is not None

        # 5. Current Phase 2.1 row reports non-legacy status
        r3 = client.get("/api/v1/projects/proj-current-21/analysis")
        assert r3.status_code == 200
        j3 = r3.json()
        assert j3["analysis_schema_version"] == "phase2.1-explainable-v1"
        assert j3["is_legacy_record"] is False
    finally:
        app.dependency_overrides.clear()
        for pid in ("proj-legacy-pre2", "proj-phase20", "proj-current-21", "proj-no-arch"):
            _LATEST_ANALYSIS_CACHE.pop(pid, None)
        db.close()
        test_engine.dispose()
