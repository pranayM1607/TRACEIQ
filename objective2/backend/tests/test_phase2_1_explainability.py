import json
from fastapi.testclient import TestClient

from app.main import app
from app.models.schemas import (
    ArchitectureEntity,
    ArchitectureModel,
    ArchitectureRelationship,
    ArchitectureStats,
    SourceEvidence,
)
from app.services.pipeline_service import AnalysisPipeline
from app.services.unified_risk_engine import UNIFIED_RISK_FORMULA_VERSION, UnifiedRiskEngine
from app.assistant.context_retrieval_service import ContextRetrievalService

client = TestClient(app)


def _entity(eid: str, name: str, etype: str = "Service", **kwargs) -> ArchitectureEntity:
    return ArchitectureEntity(
        id=eid,
        name=name,
        type=etype,
        technology="MySQL" if etype == "Database" else ("REST API" if etype == "External System" else "Python"),
        source="Detected",
        sourceEvidence=kwargs.pop(
            "sourceEvidence",
            SourceEvidence(
                file=f"src/{eid}.py",
                line=10,
                lineEnd=30,
                lineRange="10-30",
                snippet=f"class {name}: pass",
                method="Python AST",
                confidence="HIGH",
                resolutionStatus="RESOLVED_INTERNAL",
            ),
        ),
        **kwargs,
    )


def _rel(rid: str, src: str, tgt: str, rtype: str = "CALLS", **kwargs) -> ArchitectureRelationship:
    conf = kwargs.pop("confidence", "HIGH")
    res_status = kwargs.pop("resolutionStatus", "RESOLVED_INTERNAL")
    method = kwargs.pop("extractionMethod", "Python AST Call")
    return ArchitectureRelationship(
        id=rid,
        source=src,
        target=tgt,
        type=rtype,
        confidence=conf,
        resolutionStatus=res_status,
        extractionMethod=method,
        sourceEvidence=kwargs.pop(
            "sourceEvidence",
            SourceEvidence(
                file=f"src/{src}.py",
                line=22,
                lineEnd=24,
                lineRange="22-24",
                snippet=f"{tgt}.run()",
                method=method,
                confidence=conf,
                resolutionStatus=res_status,
            ),
        ),
        **kwargs,
    )


def _model(name: str, entities, relationships, **extra) -> ArchitectureModel:
    return ArchitectureModel(
        systemName=name,
        version="1.0.0",
        inputType="codebase",
        entities=entities,
        relationships=relationships,
        stats=ArchitectureStats(
            services=sum(1 for e in entities if e.type == "Service"),
            databases=sum(1 for e in entities if e.type == "Database"),
        ),
        **extra,
    )


def test_formula_metadata_matches_executed_calculation():
    m = _model(
        "FormulaSync",
        [_entity("a", "A"), _entity("b", "B"), _entity("c", "C")],
        [_rel("r1", "a", "b"), _rel("r2", "b", "c")],
    )
    res = AnalysisPipeline.execute_analysis(m, project_id="formula-sync")
    sr = res.system_risk
    assert sr is not None
    dim_map = {d.key: d for d in sr.dimensions}
    assert "0.45*min(1, avg_deg/5)" in dim_map["coupling"].formula
    assert "weakly_connected_components" in dim_map["coupling"].inputs
    assert "forest_edges" in dim_map["coupling"].inputs
    assert "in_deg_cap" in dim_map["criticality"].inputs
    assert "min(8, 0.4*N_eligible)" in dim_map["spof"].formula
    assert "spof_prevalence_cap" in dim_map["spof"].inputs
    assert "0.75*unresolved" in dim_map["broken_fragile"].formula


def test_seven_dimension_findings_and_attribution_parity():
    m = _model(
        "MultiDimPy",
        [
            _entity("edge", "EdgeGateway"),
            _entity("core", "CoreService"),
            _entity("worker", "WorkerService"),
            _entity("ext", "StripeAPI", etype="External System"),
        ],
        [
            _rel("r1", "edge", "core"),
            _rel("r2", "core", "worker"),
            _rel("r3", "worker", "core"),
            _rel("r4", "core", "ext", rtype="CONNECTS_TO"),
        ],
    )
    res = AnalysisPipeline.execute_analysis(m, project_id="multi-dim-py")
    sr = res.system_risk
    assert sr is not None
    dims_seen = {f.dimension for f in sr.findings}
    assert {"coupling", "criticality", "cycles", "external_exposure", "depth_propagation"}.issubset(dims_seen)
    for f in sr.findings:
        assert f.calculation_version == UNIFIED_RISK_FORMULA_VERSION
        assert f.dimension_weighted_score is not None
        assert f.triggering_condition
    assert "core" in sr.component_attributions
    core_attr = sr.component_attributions["core"]
    assert core_attr.local_score_0_to_100 == round(res.component_risks["core"].risk_score * 100, 1)
    assert res.component_risks["core"].attribution_basis == "local_7dim_exposure_v1"


def test_broken_fragile_granular_and_no_legacy_floor():
    # Isolated nodes with complete evidence must have 0.0 component risk (no legacy 0.1 floor)
    m_clean = _model("CleanIsolated", [_entity("a", "ServiceA"), _entity("b", "ServiceB")], [])
    res_clean = AnalysisPipeline.execute_analysis(m_clean, project_id="clean-isolated")
    assert res_clean.system_risk is not None
    assert res_clean.system_risk.score == 0.0
    assert res_clean.system_risk.findings == []
    assert res_clean.component_risks["a"].risk_score == 0.0

    # Dangling + Unresolved + Low-confidence
    m_frag = _model(
        "FragileMix",
        [_entity("a", "ServiceA"), _entity("b", "ServiceB")],
        [
            _rel("r-dang", "a", "missing-target", rtype="QUERIES"),
            _rel("r-amb", "a", "b", resolutionStatus="AMBIGUOUS", confidence="LOW"),
        ],
    )
    res_frag = AnalysisPipeline.execute_analysis(m_frag, project_id="fragile-mix")
    assert res_frag.system_risk is not None
    fids = {f.id for f in res_frag.system_risk.findings}
    assert {"broken-fragile-dangling", "broken-fragile-unresolved", "broken-fragile-low-confidence"}.issubset(fids)


def test_api_endpoints_and_assistant_context_include_verified_findings():
    m = _model(
        "ApiAssistantTest",
        [_entity("s1", "Gateway"), _entity("s2", "Billing"), _entity("db", "OrdersDB", etype="Database")],
        [_rel("r1", "s1", "s2"), _rel("r2", "s2", "db", rtype="QUERIES")],
    )
    payload = json.loads(m.model_dump_json())

    resp_analyze = client.post("/api/v1/analyze?project_id=api-test-21", json=payload)
    assert resp_analyze.status_code == 200
    body = resp_analyze.json()
    assert len(body["system_risk"]["findings"]) > 0
    assert "source_locations" in body["system_risk"]["findings"][0]
    assert "component_attributions" in body["system_risk"]

    resp_risk = client.get("/api/v1/projects/api-test-21/risk-analysis")
    assert resp_risk.status_code == 200
    risk_body = resp_risk.json()
    assert "system_risk" in risk_body
    assert risk_body["system_risk"]["formula_version"] == UNIFIED_RISK_FORMULA_VERSION

    ctx = ContextRetrievalService.build_grounded_context(
        active_route="risk",
        selected_node="Billing",
        project_id="api-test-21",
        client_architecture=payload,
    )
    assert "Verified Risk Findings & Provenance:" in ctx
    assert "src/s1.py:22-24" in ctx
    assert "Selected Component Structural Exposure (`Billing`)" in ctx
