import copy
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.schemas import (
    ArchitectureModel,
    ArchitectureEntity,
    ArchitectureRelationship,
    ProposedChange,
    SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE,
)
from app.services.simulation_service import SimulationService, SimulationValidationError


@pytest.fixture
def sample_arch() -> ArchitectureModel:
    """
    Creates a sample microservices architecture:
    API Gateway -> Order Service -> Payment Service -> Payment DB
    """
    entities = [
        ArchitectureEntity(id="api-gw", name="API Gateway", type="API", technology="Kong"),
        ArchitectureEntity(id="order-svc", name="Order Service", type="Service", technology="Node.js"),
        ArchitectureEntity(id="payment-svc", name="Payment Service", type="Service", technology="Python"),
        ArchitectureEntity(id="payment-db", name="Payment DB", type="Database", technology="PostgreSQL"),
    ]
    relationships = [
        ArchitectureRelationship(id="r1", source="api-gw", target="order-svc", type="CALLS", protocol="REST"),
        ArchitectureRelationship(id="r2", source="order-svc", target="payment-svc", type="CALLS", protocol="gRPC"),
        ArchitectureRelationship(id="r3", source="payment-svc", target="payment-db", type="USES", protocol="PostgreSQL"),
    ]
    return ArchitectureModel(
        systemName="Retail Core",
        version="1.0.0",
        entities=entities,
        relationships=relationships,
    )


def test_simulation_add_component_and_dependency(sample_arch):
    """
    Test Objective 3 simulation: Adding 'Fraud Service' and 'Payment Service -> Fraud Service'
    """
    orig_entity_count = len(sample_arch.entities)
    orig_rel_count = len(sample_arch.relationships)

    fraud_entity = ArchitectureEntity(
        id="fraud-svc", name="Fraud Service", type="Service", technology="Go"
    )
    new_rel = ArchitectureRelationship(
        id="r-fraud", source="payment-svc", target="fraud-svc", type="CALLS", protocol="gRPC"
    )

    changes = [
        ProposedChange(action="add_component", component=fraud_entity),
        ProposedChange(action="add_dependency", relationship=new_rel),
    ]

    result = SimulationService.simulate_change(sample_arch, changes)

    # 1. Non-mutation of original architecture
    assert len(sample_arch.entities) == orig_entity_count
    assert len(sample_arch.relationships) == orig_rel_count
    assert "fraud-svc" not in [e.id for e in sample_arch.entities]

    # 2. Hypothetical architecture contains new node & edge
    assert len(result.hypothetical_architecture.entities) == orig_entity_count + 1
    assert len(result.hypothetical_architecture.relationships) == orig_rel_count + 1
    assert "fraud-svc" in [e.id for e in result.hypothetical_architecture.entities]

    # 3. Directly affected nodes contain added component and connected node
    direct_ids = [e.id for e in result.directly_affected_nodes]
    assert "fraud-svc" in direct_ids
    assert "payment-svc" in direct_ids

    # 4. Upstream dependency propagation: order-svc and api-gw depend transitively on payment-svc
    # Since payment-svc acquired a new downstream dependency, upstream dependents are traced
    indirect_ids = [e.id for e in result.indirectly_affected_nodes]
    assert "order-svc" in indirect_ids or "api-gw" in indirect_ids

    # 5. Causal Risk Ledger contains entries explaining coupling points
    assert len(result.causal_risk_ledger) > 0
    factors = [item.factor for item in result.causal_risk_ledger]
    assert any("Coupling" in f for f in factors)

    # 6. Change Story contains structured narrative steps
    assert len(result.change_story) >= 3


def test_simulation_remove_dependency(sample_arch):
    """
    Test Objective 3 simulation: Removing 'order-svc -> payment-svc' edge
    """
    orig_rel_count = len(sample_arch.relationships)

    changes = [
        ProposedChange(action="remove_dependency", relationship_id="r2"),
    ]

    result = SimulationService.simulate_change(sample_arch, changes)

    # Original model intact
    assert len(sample_arch.relationships) == orig_rel_count

    # Hypothetical model has 1 fewer relationship
    assert len(result.hypothetical_architecture.relationships) == orig_rel_count - 1

    # Ledger acknowledges decoupling
    assert any("Decoupling" in item.description or "Decommissioned" in item.description or item.points <= 0
               for item in result.causal_risk_ledger)


def test_simulation_remove_component_cascades(sample_arch):
    """
    Test removing 'payment-svc': should remove entity and attached relationships (r2, r3) in hypothetical
    """
    changes = [
        ProposedChange(action="remove_component", component_id="payment-svc"),
    ]

    result = SimulationService.simulate_change(sample_arch, changes)

    # Original intact
    assert len(sample_arch.entities) == 4
    assert len(sample_arch.relationships) == 3

    # Hypothetical has 3 entities, and relationships connected to payment-svc are removed
    assert len(result.hypothetical_architecture.entities) == 3
    assert len(result.hypothetical_architecture.relationships) == 1
    assert result.hypothetical_architecture.relationships[0].id == "r1"


# ==============================================================================
# PHASE 5 (P0-SIM-01) TESTS: SEQUENTIAL STEPS, VALIDATION, ATTRIBUTION & STATE
# ==============================================================================


def test_single_mutation_sequential_step_and_aliases(sample_arch):
    res = SimulationService.simulate_change(
        sample_arch,
        [ProposedChange(action="remove_dependency", relationship_id="r2")],
        project_id="single-step",
    )
    assert len(res.sequential_steps) == 1
    step = res.sequential_steps[0]
    assert step.step_index == 1
    assert step.mutation_type == "remove_dependency"
    assert round(step.current_risk_score - step.previous_risk_score, 1) == step.risk_delta
    assert res.risk_delta == step.risk_delta
    assert res.modeled_risk_ledger == res.causal_risk_ledger
    assert len(res.modeled_risk_ledger) == 1
    assert res.modeled_risk_ledger[0].step_index == 1
    assert res.modeled_risk_ledger[0].points == step.risk_delta
    assert res.is_order_dependent is True
    assert res.attribution_methodology_note == SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE


def test_two_and_three_sequential_mutations_reconcile_deltas(sample_arch):
    changes = [
        ProposedChange(
            action="add_component",
            component=ArchitectureEntity(
                id="ext-stripe", name="Stripe Gateway", type="External System", technology="REST"
            ),
        ),
        ProposedChange(
            action="add_dependency",
            relationship=ArchitectureRelationship(
                id="r-stripe", source="payment-svc", target="ext-stripe", type="CONNECTS_TO", protocol="HTTPS"
            ),
        ),
        ProposedChange(
            action="add_dependency",
            relationship=ArchitectureRelationship(
                id="r-cycle", source="payment-svc", target="order-svc", type="CALLS", protocol="gRPC"
            ),
        ),
    ]

    res = SimulationService.simulate_change(sample_arch, changes, project_id="seq-3")
    assert len(res.sequential_steps) == 3
    assert len(res.modeled_risk_ledger) == 3
    assert res.modeled_risk_ledger == res.causal_risk_ledger

    # Verify M_0 -> M_1 -> M_2 -> M_3 chain and exact telescoping Sum(Delta_R_i) == R(M_n) - R(M_0)
    assert res.sequential_steps[0].previous_risk_score == res.current_risk_score
    assert res.sequential_steps[1].previous_risk_score == res.sequential_steps[0].current_risk_score
    assert res.sequential_steps[2].previous_risk_score == res.sequential_steps[1].current_risk_score
    assert res.sequential_steps[2].current_risk_score == res.hypothetical_risk_score

    for s in res.sequential_steps:
        assert round(s.current_risk_score - s.previous_risk_score, 1) == s.risk_delta
        assert s.snapshot_stats.totalEntities == len(s.snapshot.entities)
        assert s.snapshot_stats.totalRelationships == len(s.snapshot.relationships)

    sum_deltas = round(sum(s.risk_delta for s in res.sequential_steps), 1)
    total_delta = round(res.hypothetical_risk_score - res.current_risk_score, 1)
    assert abs(sum_deltas - total_delta) <= 0.1
    assert res.risk_delta == total_delta
    assert any(s.risk_delta > 0 for s in res.sequential_steps)
    assert any(s.severity_change != f"UNCHANGED ({s.current_severity})" for s in res.sequential_steps) or res.sequential_steps[-1].current_risk_score > res.current_risk_score


def test_multiple_mutations_affecting_same_component_and_opposing_mutations(sample_arch):
    # Opposing mutations: add an edge (positive/non-zero delta), then remove that exact edge (cancels back to R0)
    changes = [
        ProposedChange(
            action="add_dependency",
            relationship=ArchitectureRelationship(
                id="r-temp-loop", source="payment-svc", target="api-gw", type="CALLS", protocol="HTTP"
            ),
        ),
        ProposedChange(
            action="remove_dependency",
            relationship_id="r-temp-loop",
        ),
    ]
    res = SimulationService.simulate_change(sample_arch, changes, project_id="opposing")
    assert len(res.sequential_steps) == 2
    s1, s2 = res.sequential_steps
    assert s1.risk_delta > 0.0
    assert s2.risk_delta < 0.0
    assert round(s1.risk_delta + s2.risk_delta, 1) == 0.0
    assert res.hypothetical_risk_score == res.current_risk_score
    assert res.risk_delta == 0.0
    assert len(res.hypothetical_architecture.relationships) == len(sample_arch.relationships)
    assert len(res.aggregate_dimension_deltas) == 1
    assert res.aggregate_dimension_deltas[0].factor == "Neutral Architecture Adjustment"
    assert res.aggregate_dimension_deltas[0].points == 0.0
    assert res.aggregate_dimension_deltas[0].evidenceCount == 0


def test_component_removal_followed_by_dependency_creation_rejected(sample_arch):
    changes = [
        ProposedChange(action="remove_component", component_id="payment-db"),
        ProposedChange(
            action="add_dependency",
            relationship=ArchitectureRelationship(
                id="r-dangling", source="order-svc", target="payment-db", type="QUERIES"
            ),
        ),
    ]
    with pytest.raises(SimulationValidationError, match="removed earlier"):
        SimulationService.simulate_change(sample_arch, changes)


def test_empty_mutation_list_is_valid_noop(sample_arch, monkeypatch):
    call_count = 0
    orig_exec = __import__("app.services.pipeline_service", fromlist=["AnalysisPipeline"]).AnalysisPipeline.execute_analysis

    def counted_exec(*args, **kwargs):
        nonlocal call_count
        call_count += 1
        return orig_exec(*args, **kwargs)

    monkeypatch.setattr(
        "app.services.simulation_service.AnalysisPipeline.execute_analysis",
        counted_exec,
    )

    res = SimulationService.simulate_change(sample_arch, [], project_id="noop")
    assert call_count == 1, "Empty no-op must not perform duplicate Objective 2 evaluations"
    assert res.current_risk_score == res.hypothetical_risk_score
    assert res.risk_delta == 0.0
    assert res.modeled_risk_ledger == []
    assert res.causal_risk_ledger == []
    assert res.sequential_steps == []
    assert res.hypothetical_architecture.stats is not None
    assert res.hypothetical_architecture.stats.totalEntities == len(sample_arch.entities)


def test_validation_rejects_all_invalid_batches_atomically(sample_arch):
    baseline_snapshot = copy.deepcopy(sample_arch.model_dump())

    invalid_batches = [
        # Missing ID in remove_component
        ([ProposedChange(action="remove_component")], "Missing component_id"),
        # Missing relationship_id in remove_dependency
        ([ProposedChange(action="remove_dependency")], "Missing relationship_id"),
        # Duplicate entity ID
        (
            [
                ProposedChange(
                    action="add_component",
                    component=ArchitectureEntity(id="order-svc", name="Dup", type="Service"),
                )
            ],
            "Duplicate entity ID",
        ),
        # Duplicate relationship ID
        (
            [
                ProposedChange(
                    action="add_dependency",
                    relationship=ArchitectureRelationship(id="r1", source="api-gw", target="payment-db", type="CALLS"),
                )
            ],
            "Duplicate relationship ID",
        ),
        # Nonexistent target entity
        (
            [
                ProposedChange(
                    action="add_dependency",
                    relationship=ArchitectureRelationship(id="r-missing", source="api-gw", target="ghost-svc", type="CALLS"),
                )
            ],
            "does not exist",
        ),
        # Nonexistent component to remove
        ([ProposedChange(action="remove_component", component_id="ghost-svc")], "does not exist"),
        # Invalid mutation action
        ([ProposedChange(action="mutate_magic")], "Invalid mutation action"),
        # Malformed add_component payload
        ([ProposedChange(action="add_component", component={"name": ""})], "non-empty component 'name'"),
        # Valid step 1 followed by invalid step 2 in middle of batch
        (
            [
                ProposedChange(
                    action="add_component",
                    component=ArchitectureEntity(id="cache-1", name="Redis", type="Database"),
                ),
                ProposedChange(
                    action="add_dependency",
                    relationship=ArchitectureRelationship(id="r-bad", source="cache-1", target="missing-node", type="CALLS"),
                ),
                ProposedChange(
                    action="add_dependency",
                    relationship=ArchitectureRelationship(id="r-after", source="api-gw", target="cache-1", type="CALLS"),
                ),
            ],
            "does not exist",
        ),
    ]

    for bad_changes, expected_err in invalid_batches:
        with pytest.raises(SimulationValidationError, match=expected_err):
            SimulationService.simulate_change(sample_arch, bad_changes)
        # Original architecture untouched
        assert sample_arch.model_dump() == baseline_snapshot


def test_intermediate_snapshot_independence_and_determinism(sample_arch):
    # Test omitted IDs generate deterministic identical IDs across repeated calls
    changes = [
        {"action": "add_component", "component": {"name": "Audit Service", "type": "Service"}},
        {
            "action": "add_dependency",
            "relationship": {"source": "order-svc", "target": "payment-db", "type": "QUERIES", "protocol": "TCP"},
        },
    ]
    r1 = SimulationService.simulate_change(sample_arch, changes, project_id="det")
    r2 = SimulationService.simulate_change(sample_arch, changes, project_id="det")

    assert r1.hypothetical_risk_score == r2.hypothetical_risk_score
    assert [e.id for e in r1.hypothetical_architecture.entities] == [e.id for e in r2.hypothetical_architecture.entities]
    assert [r.id for r in r1.hypothetical_architecture.relationships] == [r.id for r in r2.hypothetical_architecture.relationships]
    assert [s.mutation_id for s in r1.sequential_steps] == [s.mutation_id for s in r2.sequential_steps]

    # Intermediate snapshots must remain independent across mutations
    snap1_count = len(r1.sequential_steps[0].snapshot.relationships)
    snap2_count = len(r1.sequential_steps[1].snapshot.relationships)
    assert snap1_count == len(sample_arch.relationships)
    assert snap2_count == len(sample_arch.relationships) + 1

    # Mutating returned step 1 snapshot does not alter step 2 snapshot or original model
    r1.sequential_steps[0].snapshot.entities.clear()
    assert len(r1.sequential_steps[1].snapshot.entities) == len(sample_arch.entities) + 1
    assert len(sample_arch.entities) == 4


def test_api_simulate_returns_400_for_invalid_batches_and_200_parity_fields(sample_arch):
    client = TestClient(app)

    # Invalid action -> HTTP 400
    resp_invalid = client.post(
        "/api/v1/simulate",
        json={
            "current_architecture": sample_arch.model_dump(),
            "changes": [{"action": "bogus_op"}],
        },
    )
    assert resp_invalid.status_code == 400
    assert "Invalid mutation action" in resp_invalid.json()["detail"]

    # Dangling removed target -> HTTP 400
    resp_dangling = client.post(
        "/api/v1/simulate",
        json={
            "current_architecture": sample_arch.model_dump(),
            "changes": [
                {"action": "remove_component", "component_id": "payment-db"},
                {
                    "action": "add_dependency",
                    "relationship": {"id": "r-bad", "source": "payment-svc", "target": "payment-db", "type": "QUERIES"},
                },
            ],
        },
    )
    assert resp_dangling.status_code == 400
    assert "removed earlier" in resp_dangling.json()["detail"]

    # Valid removal of DB -> HTTP 200 exposing canonical score + separate broken_dependencies & caller_breakage_exposure
    resp_valid = client.post(
        "/api/v1/simulate",
        json={
            "current_architecture": sample_arch.model_dump(),
            "changes": [{"action": "remove_component", "component_id": "payment-db"}],
        },
    )
    assert resp_valid.status_code == 200
    data = resp_valid.json()
    assert len(data["broken_dependencies"]) == 1
    assert data["broken_dependencies"][0]["missingTargetName"] == "Payment DB"
    assert data["caller_breakage_exposure"]["has_unresolved_callers"] is True
    assert data["caller_breakage_exposure"]["exposure_adjusted_score"] > data["current_risk_score"]
    assert len(data["recommended_checks"]) >= 1
    assert data["why_risk_changed"]
    assert data["modeled_risk_ledger"] == data["causal_risk_ledger"]
    assert len(data["sequential_steps"]) == 1


def test_deterministic_decimal_rounding_boundaries():
    from app.services.unified_risk_engine import round_half_up

    assert round_half_up(1.225, 2) == 1.23
    assert round_half_up(1.2249999999999999, 2) == 1.22
    assert round_half_up(1.2250000000000001, 2) == 1.23
    assert round_half_up(1.2250000000000003, 2) == 1.23
    assert round_half_up(-1.225, 2) == -1.23
    assert round_half_up(-1.2249999999999999, 2) == -1.22
    assert round_half_up(-1.2250000000000003, 2) == -1.23
    assert round_half_up(-45.05, 1) == -45.1
    assert round_half_up(45.04, 1) == 45.0
    assert round_half_up(45.05, 1) == 45.1
    assert round_half_up((0.35 / 4.0) * 14.0, 2) == 1.22
    assert round_half_up(1.005, 2) == 1.01
    assert round_half_up(-1.005, 2) == -1.01
    assert round_half_up(-0.0, 2) == 0.0


def test_removal_followed_by_caller_removal_separates_and_clears_exposure(sample_arch):
    from app.services.pipeline_service import AnalysisPipeline

    changes = [
        ProposedChange(action="remove_component", component_id="payment-db"),
        ProposedChange(action="remove_component", component_id="payment-svc"),
    ]
    res = SimulationService.simulate_change(sample_arch, changes, project_id="cascade-clean")
    assert len(res.sequential_steps) == 2
    s1, s2 = res.sequential_steps

    # Step 1: pure Objective 2 score of M1 matches AnalysisPipeline directly, while exposure flags Payment Service -> Payment DB
    pure_m1 = AnalysisPipeline.execute_analysis(s1.snapshot)
    assert pure_m1.system_risk is not None
    assert s1.current_risk_score == pure_m1.system_risk.score
    assert s1.caller_breakage_exposure.has_unresolved_callers is True
    assert s1.caller_breakage_exposure.broken_dependency_count == 1
    assert s1.caller_breakage_exposure.exposure_adjusted_score > res.current_risk_score

    # Step 2: removing Payment Service removes its incoming Order Service -> Payment Service edge! Wait: Order Service survives!
    # Wait: Order Service still called Payment Service in M0, so Step 2 breaks Order Service -> Payment Service!
    assert s2.caller_breakage_exposure.broken_dependencies == [
        {"callerName": "Order Service", "missingTargetName": "Payment Service"}
    ]

    # Now test full caller chain removal (remove Payment DB, then Payment Service, then Order Service, then API Gateway -> 0 callers left)
    full_clear = SimulationService.simulate_change(
        sample_arch,
        [
            ProposedChange(action="remove_component", component_id="payment-db"),
            ProposedChange(action="remove_component", component_id="payment-svc"),
            ProposedChange(action="remove_component", component_id="order-svc"),
        ],
        project_id="full-clear",
    )
    # Wait: API Gateway (type="API") connects via CALLS to Order Service, so remove API Gateway too -> 0 entities = empty
    # Or remove Order Service -> Payment Service edge FIRST, then Payment Service -> 0 broken exposure!
    clean_refactor = SimulationService.simulate_change(
        sample_arch,
        [
            ProposedChange(action="remove_component", component_id="payment-db"),
            ProposedChange(action="remove_dependency", relationship_id="r2"),
            ProposedChange(action="remove_component", component_id="payment-svc"),
        ],
        project_id="clean-refactor",
    )
    # At step 3, payment-svc is gone AND r2 was decoupled; api-gw -> order-svc remains with ZERO unresolved baseline callers!
    last_step = clean_refactor.sequential_steps[-1]
    assert last_step.caller_breakage_exposure.has_unresolved_callers is False
    assert last_step.caller_breakage_exposure.broken_dependency_count == 0
    assert last_step.caller_breakage_exposure.exposure_adjusted_score == last_step.current_risk_score

    # Verify ledger trajectory equals sequential_steps identically and sums exactly to R(Mn) - R(M0)
    assert len(clean_refactor.modeled_risk_ledger) == len(clean_refactor.sequential_steps)
    for entry, step in zip(clean_refactor.modeled_risk_ledger, clean_refactor.sequential_steps):
        assert entry.step_index == step.step_index
        assert entry.mutation_id == step.mutation_id
        assert entry.previous_risk_score == step.previous_risk_score
        assert entry.current_risk_score == step.current_risk_score
        assert entry.points == step.risk_delta
        assert entry.dimension_changes == step.dimension_changes

    assert round(sum(e.points for e in clean_refactor.modeled_risk_ledger), 1) == clean_refactor.risk_delta
    assert clean_refactor.risk_delta == round(clean_refactor.hypothetical_risk_score - clean_refactor.current_risk_score, 1)


def test_dimension_interactions_order_dependence_and_exact_reconciliation(sample_arch):
    order_a = [
        ProposedChange(
            action="add_component",
            component=ArchitectureEntity(id="ext-1", name="Ext Auth", type="External System", technology="OAuth2"),
        ),
        ProposedChange(
            action="add_dependency",
            relationship=ArchitectureRelationship(id="r-ext", source="order-svc", target="ext-1", type="CONNECTS_TO"),
        ),
        ProposedChange(
            action="add_dependency",
            relationship=ArchitectureRelationship(id="r-cyc", source="payment-svc", target="api-gw", type="CALLS"),
        ),
    ]
    order_b = [order_a[2], order_a[0], order_a[1]]

    res_a = SimulationService.simulate_change(sample_arch, order_a, project_id="order-a")
    res_b = SimulationService.simulate_change(sample_arch, order_b, project_id="order-b")

    # Different mutation orders yield identical endpoint R(M_n) and aggregate delta, while intermediate trajectories differ
    assert res_a.hypothetical_risk_score == res_b.hypothetical_risk_score
    assert res_a.risk_delta == res_b.risk_delta
    assert [s.risk_delta for s in res_a.sequential_steps] != [s.risk_delta for s in res_b.sequential_steps]
    assert round(sum(s.risk_delta for s in res_a.sequential_steps), 1) == res_a.risk_delta
    assert round(sum(s.risk_delta for s in res_b.sequential_steps), 1) == res_b.risk_delta
