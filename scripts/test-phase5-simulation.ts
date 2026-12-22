import assert from 'assert';
import {
  ChangeSimulatorEngine,
  SimulationValidationError,
  SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE,
} from '../src/engine/changeSimulatorEngine';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import { roundHalfUp } from '../src/engine/unifiedRiskEngine';
import { createArchitectureSnapshot } from '../src/engine/architectureDiffEngine';
import type { ArchitectureModel, ProposedChange } from '../src/types/architecture';

function mkSampleArch(): ArchitectureModel {
  return {
    systemName: 'Retail Core',
    version: '1.0.0',
    extractedAt: '2026-12-13T00:00:00Z',
    inputType: 'blueprint',
    entities: [
      { id: 'api-gw', name: 'API Gateway', type: 'API', technology: 'Kong', source: 'Detected' },
      { id: 'order-svc', name: 'Order Service', type: 'Service', technology: 'Node.js', source: 'Detected' },
      { id: 'payment-svc', name: 'Payment Service', type: 'Service', technology: 'Python', source: 'Detected' },
      { id: 'payment-db', name: 'Payment DB', type: 'Database', technology: 'PostgreSQL', source: 'Detected' },
    ],
    relationships: [
      { id: 'r1', source: 'api-gw', target: 'order-svc', type: 'CALLS', protocol: 'REST', confidence: 'HIGH' },
      { id: 'r2', source: 'order-svc', target: 'payment-svc', type: 'CALLS', protocol: 'gRPC', confidence: 'HIGH' },
      { id: 'r3', source: 'payment-svc', target: 'payment-db', type: 'USES', protocol: 'PostgreSQL', confidence: 'HIGH' },
    ],
    stats: {
      services: 2,
      apis: 1,
      databases: 1,
      modules: 0,
      libraries: 0,
      externalSystems: 0,
      totalEntities: 4,
      totalRelationships: 3,
      detectedCount: 4,
      userProvidedCount: 0,
    },
  };
}

function run() {
  let passed = 0;

  // 1. Single mutation + backward-compat alias parity
  {
    const arch = mkSampleArch();
    const res = ChangeSimulatorEngine.simulateChange(arch, [
      { action: 'remove_dependency', relationship_id: 'r2' },
    ]);
    assert.strictEqual(res.sequential_steps?.length, 1);
    const step = res.sequential_steps![0];
    assert.strictEqual(step.step_index, 1);
    assert.strictEqual(Number((step.current_risk_score - step.previous_risk_score).toFixed(1)), step.risk_delta);
    assert.strictEqual(res.risk_delta, step.risk_delta);
    assert.deepStrictEqual(res.modeled_risk_ledger, res.causal_risk_ledger);
    assert.strictEqual(res.attribution_methodology_note, SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE);
    assert.strictEqual(res.is_order_dependent, true);
    passed++;
    console.log('[PASS] 1. Single mutation & modeled/causal ledger alias parity');
  }

  // 2. Three sequential mutations & Sum(Delta_R_i) == R(M_n) - R(M_0) reconciliation
  {
    const arch = mkSampleArch();
    const changes: ProposedChange[] = [
      {
        action: 'add_component',
        component: { id: 'ext-stripe', name: 'Stripe Gateway', type: 'External System', technology: 'REST' },
      },
      {
        action: 'add_dependency',
        relationship: { id: 'r-stripe', source: 'payment-svc', target: 'ext-stripe', type: 'CONNECTS_TO', protocol: 'HTTPS' },
      },
      {
        action: 'add_dependency',
        relationship: { id: 'r-cycle', source: 'payment-svc', target: 'order-svc', type: 'CALLS', protocol: 'gRPC' },
      },
    ];
    const res = ChangeSimulatorEngine.simulateChange(arch, changes);
    const steps = res.sequential_steps!;
    assert.strictEqual(steps.length, 3);
    assert.strictEqual(res.modeled_risk_ledger.length, 3);
    assert.strictEqual(steps[0].previous_risk_score, res.current_risk_score);
    assert.strictEqual(steps[1].previous_risk_score, steps[0].current_risk_score);
    assert.strictEqual(steps[2].previous_risk_score, steps[1].current_risk_score);
    assert.strictEqual(steps[2].current_risk_score, res.hypothetical_risk_score);

    const sumDeltas = Number(steps.reduce((acc, s) => acc + s.risk_delta, 0).toFixed(1));
    const totalDelta = Number((res.hypothetical_risk_score - res.current_risk_score).toFixed(1));
    assert.ok(Math.abs(sumDeltas - totalDelta) <= 0.1);
    assert.strictEqual(res.risk_delta, totalDelta);
    for (const s of steps) {
      assert.strictEqual(s.snapshot_stats.totalEntities, s.snapshot.entities.length);
      assert.strictEqual(s.snapshot_stats.totalRelationships, s.snapshot.relationships.length);
    }
    passed++;
    console.log(`[PASS] 2. 3-step sequential delta reconciliation (Sum=${sumDeltas}, Total=${totalDelta})`);
  }

  // 3. Opposing mutations (same component & round-trip cancellation)
  {
    const arch = mkSampleArch();
    const res = ChangeSimulatorEngine.simulateChange(arch, [
      {
        action: 'add_dependency',
        relationship: { id: 'r-temp', source: 'payment-svc', target: 'api-gw', type: 'CALLS', protocol: 'HTTP' },
      },
      {
        action: 'remove_dependency',
        relationship_id: 'r-temp',
      },
    ]);
    const steps = res.sequential_steps!;
    assert.strictEqual(steps.length, 2);
    assert.ok(steps[0].risk_delta > 0);
    assert.ok(steps[1].risk_delta < 0);
    assert.strictEqual(Number((steps[0].risk_delta + steps[1].risk_delta).toFixed(1)), 0);
    assert.strictEqual(res.risk_delta, 0);
    assert.strictEqual(res.hypothetical_risk_score, res.current_risk_score);
    passed++;
    console.log('[PASS] 3. Opposing sequential mutations cancel cleanly back to baseline');
  }

  // 4. Empty mutation list valid no-op without duplicate Objective 2 evaluations
  {
    const arch = mkSampleArch();
    let analyzeCalls = 0;
    const origAnalyze = Objective2AnalysisEngine.analyzeArchitecture.bind(Objective2AnalysisEngine);
    (Objective2AnalysisEngine as any).analyzeArchitecture = (...args: any[]) => {
      analyzeCalls++;
      return (origAnalyze as any)(...args);
    };
    try {
      const res = ChangeSimulatorEngine.simulateChange(arch, []);
      assert.strictEqual(analyzeCalls, 1, 'Empty no-op must invoke Objective2 analysis only once');
      assert.strictEqual(res.current_risk_score, res.hypothetical_risk_score);
      assert.strictEqual(res.risk_delta, 0);
      assert.strictEqual(res.modeled_risk_ledger.length, 0);
      assert.strictEqual(res.causal_risk_ledger.length, 0);
      assert.strictEqual(res.sequential_steps?.length, 0);
      passed++;
      console.log('[PASS] 4. Empty mutation list no-op with single evaluation');
    } finally {
      (Objective2AnalysisEngine as any).analyzeArchitecture = origAnalyze;
    }
  }

  // 5. Atomic validation errors (8 invalid cases + snapshot & baseline immutability)
  {
    const arch = mkSampleArch();
    const snap = createArchitectureSnapshot(arch, 'BaselineSnap', '1.0.0');
    const beforeArchJson = JSON.stringify(arch);
    const beforeSnapJson = JSON.stringify(snap);

    const invalidCases: Array<[any[], RegExp]> = [
      [[{ action: 'remove_component' }], /Missing component_id/],
      [[{ action: 'remove_dependency' }], /Missing relationship_id/],
      [[{ action: 'add_component', component: { id: 'order-svc', name: 'Dup', type: 'Service' } }], /Duplicate entity ID/],
      [[{ action: 'add_dependency', relationship: { id: 'r1', source: 'api-gw', target: 'payment-db', type: 'CALLS' } }], /Duplicate relationship ID/],
      [[{ action: 'add_dependency', relationship: { id: 'r-miss', source: 'api-gw', target: 'ghost', type: 'CALLS' } }], /does not exist/],
      [[{ action: 'remove_component', component_id: 'payment-db' }, { action: 'add_dependency', relationship: { id: 'r-dang', source: 'payment-svc', target: 'payment-db', type: 'QUERIES' } }], /removed earlier/],
      [[{ action: 'unknown_op' }], /Invalid mutation action/],
      [[{ action: 'add_component', component: { name: '' } }], /non-empty component 'name'/],
      [
        [
          { action: 'add_component', component: { id: 'tmp-1', name: 'Tmp', type: 'Service' } },
          { action: 'add_dependency', relationship: { id: 'r-mid-bad', source: 'tmp-1', target: 'missing', type: 'CALLS' } },
        ],
        /does not exist/,
      ],
    ];

    for (const [badBatch, re] of invalidCases) {
      assert.throws(() => ChangeSimulatorEngine.simulateChange(arch, badBatch), (err: any) => {
        return err instanceof SimulationValidationError && re.test(err.message);
      });
      assert.strictEqual(JSON.stringify(arch), beforeArchJson);
      assert.strictEqual(JSON.stringify(snap), beforeSnapJson);
    }
    passed++;
    console.log(`[PASS] 5. Atomic rejection across ${invalidCases.length} invalid mutation batches & baseline/snapshot immutability`);
  }

  // 6. Intermediate snapshot independence & deterministic repeatability
  {
    const arch = mkSampleArch();
    const changes: any[] = [
      { action: 'add_component', component: { name: 'Audit Service', type: 'Service' } },
      { action: 'add_dependency', relationship: { source: 'order-svc', target: 'payment-db', type: 'QUERIES', protocol: 'TCP' } },
    ];
    const r1 = ChangeSimulatorEngine.simulateChange(arch, changes, 'det');
    const r2 = ChangeSimulatorEngine.simulateChange(arch, changes, 'det');

    assert.strictEqual(r1.hypothetical_risk_score, r2.hypothetical_risk_score);
    assert.deepStrictEqual(
      r1.hypothetical_architecture.entities.map((e) => e.id),
      r2.hypothetical_architecture.entities.map((e) => e.id)
    );
    assert.deepStrictEqual(
      r1.hypothetical_architecture.relationships.map((r) => r.id),
      r2.hypothetical_architecture.relationships.map((r) => r.id)
    );
    assert.deepStrictEqual(
      r1.sequential_steps!.map((s) => s.mutation_id),
      r2.sequential_steps!.map((s) => s.mutation_id)
    );

    // Mutate step 1 snapshot and ensure step 2 snapshot & baseline remain untouched
    r1.sequential_steps![0].snapshot.entities.length = 0;
    assert.strictEqual(r1.sequential_steps![1].snapshot.entities.length, arch.entities.length + 1);
    assert.strictEqual(arch.entities.length, 4);
    passed++;
    console.log('[PASS] 6. Intermediate snapshot isolation & deterministic ID repeatability');
  }

  // 7. Exact Decimal ROUND_HALF_UP boundary verification
  {
    assert.strictEqual(roundHalfUp(1.225, 2), 1.23);
    assert.strictEqual(roundHalfUp(1.2249999999999999, 2), 1.22);
    assert.strictEqual(roundHalfUp(1.2250000000000001, 2), 1.23);
    assert.strictEqual(roundHalfUp(1.2250000000000003, 2), 1.23);
    assert.strictEqual(roundHalfUp(-1.225, 2), -1.23);
    assert.strictEqual(roundHalfUp(-1.2249999999999999, 2), -1.22);
    assert.strictEqual(roundHalfUp(-1.2250000000000003, 2), -1.23);
    assert.strictEqual(roundHalfUp(-45.05, 1), -45.1);
    assert.strictEqual(roundHalfUp(45.04, 1), 45.0);
    assert.strictEqual(roundHalfUp(45.05, 1), 45.1);
    assert.strictEqual(roundHalfUp((0.35 / 4.0) * 14.0, 2), 1.22);
    assert.strictEqual(roundHalfUp(1.005, 2), 1.01);
    assert.strictEqual(roundHalfUp(-1.005, 2), -1.01);
    assert.strictEqual(roundHalfUp(-0.0, 2), 0.0);
    passed++;
    console.log('[PASS] 7. Exact Decimal ROUND_HALF_UP boundaries verified');
  }

  // 8. Target removal -> caller decoupling & removal -> caller-breakage exposure separation + ledger trajectory match
  {
    const arch = mkSampleArch();
    const res = ChangeSimulatorEngine.simulateChange(arch, [
      { action: 'remove_component', component_id: 'payment-db' },
      { action: 'remove_dependency', relationship_id: 'r2' },
      { action: 'remove_component', component_id: 'payment-svc' },
    ]);
    assert.strictEqual(res.sequential_steps!.length, 3);
    const s1 = res.sequential_steps![0];
    const s3 = res.sequential_steps![2];

    // Pure Objective 2 score at step 1, while caller_breakage_exposure captures Payment Service -> Payment DB separately
    const pure1 = Objective2AnalysisEngine.analyzeArchitecture(s1.snapshot, 'pure-s1');
    assert.strictEqual(s1.current_risk_score, pure1.system_risk!.score);
    assert.strictEqual(s1.caller_breakage_exposure.has_unresolved_callers, true);
    assert.strictEqual(s1.caller_breakage_exposure.broken_dependency_count, 1);
    assert.ok(s1.caller_breakage_exposure.exposure_adjusted_score > res.current_risk_score);

    // By step 3 (r2 decoupled & payment-svc removed), zero unresolved baseline callers remain
    assert.strictEqual(s3.caller_breakage_exposure.has_unresolved_callers, false);
    assert.strictEqual(s3.caller_breakage_exposure.broken_dependency_count, 0);
    assert.strictEqual(s3.caller_breakage_exposure.exposure_adjusted_score, s3.current_risk_score);

    // Trajectory match + exact 1-decimal reconciliation
    for (let i = 0; i < res.sequential_steps!.length; i++) {
      const e = res.modeled_risk_ledger[i];
      const s = res.sequential_steps![i];
      assert.strictEqual(e.step_index, s.step_index);
      assert.strictEqual(e.mutation_id, s.mutation_id);
      assert.strictEqual(e.previous_risk_score, s.previous_risk_score);
      assert.strictEqual(e.current_risk_score, s.current_risk_score);
      assert.strictEqual(e.points, s.risk_delta);
      assert.deepStrictEqual(e.dimension_changes, s.dimension_changes);
    }
    const ledgerSum = Number(res.modeled_risk_ledger.reduce((a, b) => a + b.points, 0).toFixed(1));
    assert.strictEqual(ledgerSum, res.risk_delta);
    assert.strictEqual(res.risk_delta, Number((res.hypothetical_risk_score - res.current_risk_score).toFixed(1)));
    passed++;
    console.log('[PASS] 8. Canonical risk vs caller-breakage exposure separation & trajectory match verified');
  }

  // 9. Multi-mutation dimension interactions & order dependence
  {
    const arch = mkSampleArch();
    const orderA: ProposedChange[] = [
      { action: 'add_component', component: { id: 'ext-1', name: 'Ext Auth', type: 'External System', technology: 'OAuth2' } },
      { action: 'add_dependency', relationship: { id: 'r-ext', source: 'order-svc', target: 'ext-1', type: 'CONNECTS_TO' } },
      { action: 'add_dependency', relationship: { id: 'r-cyc', source: 'payment-svc', target: 'api-gw', type: 'CALLS' } },
    ];
    const orderB: ProposedChange[] = [orderA[2], orderA[0], orderA[1]];
    const resA = ChangeSimulatorEngine.simulateChange(arch, orderA, 'order-a');
    const resB = ChangeSimulatorEngine.simulateChange(arch, orderB, 'order-b');

    assert.strictEqual(resA.hypothetical_risk_score, resB.hypothetical_risk_score);
    assert.strictEqual(resA.risk_delta, resB.risk_delta);
    assert.notDeepStrictEqual(
      resA.sequential_steps!.map((s) => s.risk_delta),
      resB.sequential_steps!.map((s) => s.risk_delta)
    );
    passed++;
    console.log('[PASS] 9. Dimension interactions & order-dependent intermediate trajectories verified');
  }

  console.log(`\nALL ${passed}/9 PHASE 5 TYPESCRIPT SIMULATION SUITES PASSED!`);
}

run();
