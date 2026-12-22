import pytest
from app.models.schemas import (
    ArchitectureEntity,
    ArchitectureModel,
    ArchitectureRelationship,
    ProposedChange,
)
from app.services.pipeline_service import AnalysisPipeline
from app.services.simulation_service import SimulationService
from app.services.unified_risk_engine import (
    UNIFIED_RISK_WEIGHTS,
    UnifiedRiskEngine,
    _get_effective_weights,
    classify_risk_level,
    round_half_up,
)


def _ent(eid: str, etype: str = "Service", metadata=None) -> ArchitectureEntity:
    return ArchitectureEntity(
        id=eid,
        name=eid,
        type=etype,  # type: ignore[arg-type]
        technology="PostgreSQL" if etype == "Database" else "Java",
        source="Detected",
        metadata=metadata or {},
    )


def _rel(rid: str, src: str, tgt: str, rtype: str = "CALLS", **kwargs) -> ArchitectureRelationship:
    return ArchitectureRelationship(
        id=rid,
        source=src,
        target=tgt,
        type=rtype,  # type: ignore[arg-type]
        confidence=kwargs.pop("confidence", "HIGH"),
        extractionMethod="pytest_phase2",
        **kwargs,
    )


def test_weights_and_thresholds_canonical():
    assert sum(UNIFIED_RISK_WEIGHTS.values()) == 100
    assert classify_risk_level(70.0) == "CRITICAL"
    assert classify_risk_level(69.9) == "HIGH"
    assert classify_risk_level(50.0) == "HIGH"
    assert classify_risk_level(49.9) == "MEDIUM"
    assert classify_risk_level(25.0) == "MEDIUM"
    assert classify_risk_level(24.9) == "LOW"
    assert classify_risk_level(0.0) == "LOW"


def test_isolated_nodes_zero_risk():
    model = ArchitectureModel(
        systemName="Isolated",
        entities=[_ent("S1"), _ent("S2"), _ent("S3")],
        relationships=[],
    )
    res = AnalysisPipeline.execute_analysis(model)
    assert res.system_risk is not None
    assert res.system_risk.score == 0.0
    assert res.system_risk.risk_level == "LOW"
    assert len(res.system_risk.dimensions) == 7


def test_parallel_edges_from_single_caller_no_inflation():
    base = ArchitectureModel(
        systemName="SingleCallerBase",
        entities=[_ent("Svc"), _ent("DB", "Database")],
        relationships=[_rel("r1", "Svc", "DB", "QUERIES")],
    )
    parallel = ArchitectureModel(
        systemName="SingleCallerParallel",
        entities=[_ent("Svc"), _ent("DB", "Database")],
        relationships=[
            _rel("r1", "Svc", "DB", "QUERIES"),
            _rel("r2", "Svc", "DB", "USES"),
            _rel("r3", "Svc", "DB", "CALLS"),
        ],
    )
    r_base = AnalysisPipeline.execute_analysis(base)
    r_par = AnalysisPipeline.execute_analysis(parallel)
    assert r_base.system_risk is not None and r_par.system_risk is not None
    assert r_par.system_risk.score == r_base.system_risk.score
    assert all(not s.is_spof for s in r_par.spofs)


def test_dto_and_api_excluded_from_operational_spof_risk():
    model = ArchitectureModel(
        systemName="ArtifactFilter",
        entities=[
            _ent("C1"),
            _ent("C2"),
            _ent("C3"),
            _ent("CoreSvc"),
            _ent("StudentDTO", "Module", {"role": "entity", "annotations": ["Entity"]}),
            _ent("RouteAPI", "API", {"endpoints": ["/students"]}),
        ],
        relationships=[
            _rel("r1", "C1", "CoreSvc", "CALLS"),
            _rel("r2", "C2", "CoreSvc", "CALLS"),
            _rel("r3", "C3", "CoreSvc", "CALLS"),
            _rel("r4", "C1", "StudentDTO", "USES"),
            _rel("r5", "C2", "StudentDTO", "USES"),
            _rel("r6", "C1", "RouteAPI", "EXPOSES"),
        ],
    )
    res = AnalysisPipeline.execute_analysis(model)
    spof_map = {s.component_id: s for s in res.spofs}
    assert spof_map["CoreSvc"].is_spof is True
    assert spof_map["StudentDTO"].is_spof is False
    assert spof_map["RouteAPI"].is_spof is False


def test_missing_or_incomplete_evidence_never_zero_risk():
    # Case A: Unavailable / empty architecture
    empty_risk = UnifiedRiskEngine.compute_unified_risk(
        None, ArchitectureModel(systemName="Empty", entities=[], relationships=[])
    )
    assert empty_risk.assessment_status == "UNAVAILABLE"
    assert empty_risk.evidence_completeness == 0.0
    assert empty_risk.score > 0.0

    # Case B: Unresolved + dangling + limited architecture flag
    partial = ArchitectureModel(
        systemName="Partial",
        inputType="codebase",
        isLimitedArchitecture=True,
        limitedArchitectureReason="Missing SQL schema files",
        entities=[_ent("Gateway"), _ent("Worker")],
        relationships=[
            ArchitectureRelationship(
                id="r1", source="Gateway", target="Worker", type="CALLS", resolutionStatus="UNRESOLVED", confidence="LOW"
            ),
            ArchitectureRelationship(
                id="r2", source="Worker", target="NonExistentDB", type="QUERIES"
            ),
        ],
    )
    res = AnalysisPipeline.execute_analysis(partial)
    assert res.system_risk is not None
    assert res.system_risk.assessment_status == "INCOMPLETE_EVIDENCE"
    assert res.system_risk.evidence_completeness < 1.0
    dim7 = next(d for d in res.system_risk.dimensions if d.key == "broken_fragile")
    assert dim7.weighted_score >= 6.0


def test_simulation_remove_target_separates_caller_breakage_and_conserves_canonical_ledger():
    arch = ArchitectureModel(
        systemName="Chain",
        entities=[_ent("API"), _ent("OrderSvc"), _ent("OrderDB", "Database")],
        relationships=[_rel("r1", "API", "OrderSvc"), _rel("r2", "OrderSvc", "OrderDB", "QUERIES")],
    )
    sim = SimulationService.simulate_change(
        arch, [ProposedChange(action="remove_component", component_id="OrderDB")]
    )
    # 1. Canonical M_1 score matches pure Objective 2 evaluation of hypothetical topology (API -> OrderSvc)
    pure_hypo = AnalysisPipeline.execute_analysis(sim.hypothetical_architecture)
    assert pure_hypo.system_risk is not None
    assert sim.hypothetical_risk_score == pure_hypo.system_risk.score
    expected_canonical_delta = round(pure_hypo.system_risk.score - sim.current_risk_score, 1)
    assert sim.risk_delta == expected_canonical_delta

    # 2. Modeled ledger & sequential steps reconcile strictly to canonical R(M_1) - R(M_0)
    ledger_sum = round(sum(item.points for item in sim.modeled_risk_ledger), 1)
    alias_sum = round(sum(item.points for item in sim.causal_risk_ledger), 1)
    assert ledger_sum == sim.risk_delta
    assert alias_sum == sim.risk_delta

    # 3. Separate caller-breakage exposure flags the severed OrderSvc -> OrderDB contract above baseline
    assert len(sim.broken_dependencies) == 1
    assert sim.broken_dependencies[0]["callerName"] == "OrderSvc"
    assert sim.broken_dependencies[0]["missingTargetName"] == "OrderDB"
    assert sim.caller_breakage_exposure.has_unresolved_callers is True
    assert sim.caller_breakage_exposure.broken_dependency_count == 1
    assert sim.caller_breakage_exposure.exposure_delta_from_baseline > 0.0
    assert sim.caller_breakage_exposure.exposure_adjusted_score > sim.current_risk_score

    # 4. Direct helper call with removed_entities must also preserve pure canonical Objective 2 score & delta
    helper_out = UnifiedRiskEngine.compute_delta_and_ledger(
        arch,
        sim.current_analysis,
        sim.hypothetical_architecture,
        pure_hypo,
        removed_entities=[arch.entities[2]],
    )
    assert helper_out["hypothetical_risk_score"] == pure_hypo.system_risk.score
    assert helper_out["hypothetical_assessment"].score == pure_hypo.system_risk.score
    assert helper_out["risk_delta"] == expected_canonical_delta
    assert len(helper_out["broken_dependencies"]) == 1
    assert helper_out["caller_breakage_exposure"].exposure_adjusted_score == sim.caller_breakage_exposure.exposure_adjusted_score


def test_round_half_up_positive_negative_halfway_boundaries():
    import math

    # Positive & negative midpoint / half-way cases (must tie away from zero, not ties-to-even)
    assert round_half_up(0.125, 2) == 0.13
    assert round_half_up(0.375, 2) == 0.38
    assert round_half_up(1.225, 2) == 1.23
    assert round_half_up(2.5, 0) == 3.0
    assert round_half_up(0.05, 1) == 0.1
    assert round_half_up(-0.125, 2) == -0.13
    assert round_half_up(-1.225, 2) == -1.23
    assert round_half_up(-2.5, 0) == -3.0

    # Just-below-midpoint & boundary cases
    assert round_half_up(0.004, 2) == 0.0
    assert round_half_up(0.005, 2) == 0.01
    assert round_half_up(-0.004, 2) == 0.0
    assert not math.copysign(1.0, round_half_up(-0.004, 2)) < 0  # never -0.0
    assert round_half_up(-0.0, 2) == 0.0
    assert not math.copysign(1.0, round_half_up(-0.0, 2)) < 0
    assert round_half_up(99.995, 2) == 100.0
    assert round_half_up(100.0, 1) == 100.0
    assert round_half_up(1.23455, 4) == 1.2346


def test_custom_weights_clamp_negative_values_when_effective_total_is_100():
    weights = _get_effective_weights({
        "coupling": -10,
        "criticality": 20,
        "spof": 20,
        "cycles": 20,
        "external_exposure": 10,
        "depth_propagation": 10,
        "broken_fragile": 20,
    })

    assert weights["coupling"] == 0.0
    assert all(value >= 0 for value in weights.values())
    assert abs(sum(weights.values()) - 100.0) < 0.001


def test_custom_weights_normalize_after_clamping_negative_values():
    weights = _get_effective_weights({
        "coupling": -10,
        "criticality": 20,
        "spof": 20,
        "cycles": 20,
        "external_exposure": 20,
        "depth_propagation": 20,
        "broken_fragile": 30,
    })

    assert weights["coupling"] == 0.0
    assert all(value >= 0 for value in weights.values())
    assert abs(sum(weights.values()) - 100.0) < 0.001


def test_custom_all_zero_weights_fall_back_to_defaults():
    weights = _get_effective_weights({
        key: 0 for key in UNIFIED_RISK_WEIGHTS
    })

    assert weights == UNIFIED_RISK_WEIGHTS


@pytest.mark.parametrize("invalid", [float("nan"), float("inf"), float("-inf")])
def test_custom_non_finite_weights_are_rejected(invalid):
    with pytest.raises(ValueError, match="must be finite"):
        _get_effective_weights({"coupling": invalid})
