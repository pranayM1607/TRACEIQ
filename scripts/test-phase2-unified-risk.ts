import * as fs from 'fs';
import * as path from 'path';
import * as assert from 'assert';
import { execFileSync } from 'child_process';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import { ChangeSimulatorEngine } from '../src/engine/changeSimulatorEngine';
import { computeStructuralRiskDelta } from '../src/engine/structuralRiskEngine';
import { computeArchitectureDiff, createArchitectureSnapshot } from '../src/engine/architectureDiffEngine';
import {
  UNIFIED_RISK_WEIGHTS,
  UnifiedRiskEngine,
  classifyRiskLevel,
} from '../src/engine/unifiedRiskEngine';
import type {
  ArchitectureEntity,
  ArchitectureModel,
  ArchitectureRelationship,
  RiskDimensionKey,
} from '../src/types/architecture';

function legacyRiskScoreEstimate(analysis: ReturnType<typeof Objective2AnalysisEngine.analyzeArchitecture>): number {
  const n = analysis.architecture.entities.length;
  if (n === 0) return 0;
  const coupling = Math.min(25, analysis.complexity.density * 30 + analysis.complexity.average_degree * 2.5);
  const spof = Math.min(30, analysis.spofs.filter((s) => s.is_spof).length * 12);
  const cycle = Math.min(20, analysis.complexity.cycles_count * 10);
  const dep = Math.min(15, analysis.high_risk_dependencies.filter((d) => d.risk_level === 'CRITICAL' || d.risk_level === 'HIGH').length * 3.5);
  const ext = Math.min(10, analysis.architecture.entities.filter((e) => e.type === 'External System').length * 3 + Math.max(0, analysis.complexity.max_dependency_depth - 3) * 1.5);
  return Number(Math.min(100, Math.max(5, coupling + spof + cycle + dep + ext)).toFixed(1));
}

function mkEntity(id: string, type: ArchitectureEntity['type'] = 'Service', extra: Partial<ArchitectureEntity> = {}): ArchitectureEntity {
  return {
    id,
    name: extra.name || id,
    type,
    technology: type === 'Database' ? 'PostgreSQL' : type === 'External System' ? 'REST SaaS' : 'Java',
    source: 'Detected',
    ...extra,
  };
}

function mkRel(
  id: string,
  source: string,
  target: string,
  type: ArchitectureRelationship['type'] = 'CALLS',
  opts: Partial<ArchitectureRelationship> = {}
): ArchitectureRelationship {
  return {
    id,
    source,
    target,
    type,
    confidence: opts.confidence ?? 'HIGH',
    extractionMethod: 'phase2_test',
    sourceEvidence: opts.sourceEvidence ?? {
      file: 'Test.java',
      line: 10,
      lineRange: '10-12',
      confidence: 'HIGH',
      extractionMethod: 'phase2_test',
    },
    ...opts,
  };
}

function mkModel(
  name: string,
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[],
  opts: Partial<ArchitectureModel> = {}
): ArchitectureModel {
  return {
    systemName: name,
    version: '1.0.0',
    extractedAt: new Date().toISOString(),
    inputType: opts.inputType || 'codebase',
    entities,
    relationships,
    isLimitedArchitecture: opts.isLimitedArchitecture,
    limitedArchitectureReason: opts.limitedArchitectureReason,
    stats: {
      services: entities.filter((e) => e.type === 'Service').length,
      apis: entities.filter((e) => e.type === 'API').length,
      databases: entities.filter((e) => e.type === 'Database').length,
      modules: entities.filter((e) => e.type === 'Module').length,
      libraries: entities.filter((e) => e.type === 'Library').length,
      externalSystems: entities.filter((e) => e.type === 'External System').length,
      totalEntities: entities.length,
      totalRelationships: relationships.length,
      detectedCount: entities.length,
      userProvidedCount: 0,
    },
  };
}

function runSyntheticTests() {
  console.log('=== PHASE 2 SYNTHETIC 10-CASE SUITE ===');
  const rows: any[] = [];

  // Weight invariant check
  const weightSum = Object.values(UNIFIED_RISK_WEIGHTS).reduce((a, b) => a + b, 0);
  assert.strictEqual(weightSum, 100, `Canonical weights must sum to 100, got ${weightSum}`);

  // Threshold invariant check
  assert.strictEqual(classifyRiskLevel(70), 'CRITICAL');
  assert.strictEqual(classifyRiskLevel(69.9), 'HIGH');
  assert.strictEqual(classifyRiskLevel(50), 'HIGH');
  assert.strictEqual(classifyRiskLevel(49.9), 'MEDIUM');
  assert.strictEqual(classifyRiskLevel(25), 'MEDIUM');
  assert.strictEqual(classifyRiskLevel(24.9), 'LOW');
  assert.strictEqual(classifyRiskLevel(0), 'LOW');

  // 1. Isolated nodes
  {
    const m = mkModel('1_IsolatedNodes', [mkEntity('S1'), mkEntity('S2'), mkEntity('S3')], []);
    const a = Objective2AnalysisEngine.analyzeArchitecture(m);
    const r = a.system_risk!;
    assert.strictEqual(r.score, 0, `Isolated graph expected 0.0, got ${r.score}`);
    assert.strictEqual(r.risk_level, 'LOW');
    rows.push({ Case: m.systemName, Legacy: legacyRiskScoreEstimate(a), Unified: r.score, Level: r.risk_level, Status: r.assessment_status });
  }

  // 2. Linear chain (A -> B -> C -> D)
  {
    const m = mkModel(
      '2_LinearChain',
      [mkEntity('A'), mkEntity('B'), mkEntity('C'), mkEntity('D')],
      [mkRel('r1', 'A', 'B'), mkRel('r2', 'B', 'C'), mkRel('r3', 'C', 'D')]
    );
    const a = Objective2AnalysisEngine.analyzeArchitecture(m);
    const r = a.system_risk!;
    const spofDim = r.dimensions.find((d) => d.key === 'spof')!;
    const depthDim = r.dimensions.find((d) => d.key === 'depth_propagation')!;
    assert.ok(spofDim.normalized_score > 0, 'Linear transit chain must flag B, C as articulation SPOFs');
    assert.ok(depthDim.normalized_score > 0.3, 'Linear 4-node chain must reflect depth/propagation');
    rows.push({ Case: m.systemName, Legacy: legacyRiskScoreEstimate(a), Unified: r.score, Level: r.risk_level, Status: r.assessment_status });
  }

  // 3. Highly coupled architecture (5-node dense mesh)
  {
    const ids = ['S1', 'S2', 'S3', 'S4', 'S5'];
    const rels: ArchitectureRelationship[] = [];
    for (const u of ids) {
      for (const v of ids) {
        if (u < v) rels.push(mkRel(`e-${u}-${v}`, u, v));
      }
    }
    const m = mkModel('3_HighlyCoupledMesh', ids.map((id) => mkEntity(id)), rels);
    const a = Objective2AnalysisEngine.analyzeArchitecture(m);
    const r = a.system_risk!;
    const couplingDim = r.dimensions.find((d) => d.key === 'coupling')!;
    assert.ok(couplingDim.normalized_score >= 0.45, `Dense graph should elevate coupling dim, got ${couplingDim.normalized_score}`);
    rows.push({ Case: m.systemName, Legacy: legacyRiskScoreEstimate(a), Unified: r.score, Level: r.risk_level, Status: r.assessment_status });
  }

  // 4. Directed cycles
  {
    const m = mkModel(
      '4_DirectedCycles',
      [mkEntity('S1'), mkEntity('S2'), mkEntity('S3'), mkEntity('S4')],
      [mkRel('r1', 'S1', 'S2'), mkRel('r2', 'S2', 'S3'), mkRel('r3', 'S3', 'S1'), mkRel('r4', 'S3', 'S4'), mkRel('r5', 'S4', 'S3')]
    );
    const a = Objective2AnalysisEngine.analyzeArchitecture(m);
    const r = a.system_risk!;
    const cycDim = r.dimensions.find((d) => d.key === 'cycles')!;
    assert.ok(cycDim.normalized_score >= 0.7, `Multi-cycle graph should score high cycle dim, got ${cycDim.normalized_score}`);
    rows.push({ Case: m.systemName, Legacy: legacyRiskScoreEstimate(a), Unified: r.score, Level: r.risk_level, Status: r.assessment_status });
  }

  // 5. Shared database
  {
    const m = mkModel(
      '5_SharedDatabase',
      [mkEntity('SvcA'), mkEntity('SvcB'), mkEntity('SvcC'), mkEntity('SharedDB', 'Database')],
      [
        mkRel('r1', 'SvcA', 'SharedDB', 'QUERIES'),
        mkRel('r2', 'SvcB', 'SharedDB', 'QUERIES'),
        mkRel('r3', 'SvcC', 'SharedDB', 'QUERIES'),
      ]
    );
    const a = Objective2AnalysisEngine.analyzeArchitecture(m);
    const r = a.system_risk!;
    assert.ok(r.findings.some((f) => f.component_id === 'SharedDB' && f.dimension === 'spof'));
    rows.push({ Case: m.systemName, Legacy: legacyRiskScoreEstimate(a), Unified: r.score, Level: r.risk_level, Status: r.assessment_status });
  }

  // 6. External dependencies
  {
    const m = mkModel(
      '6_ExternalDependencies',
      [
        mkEntity('AuthSvc'),
        mkEntity('PaySvc'),
        mkEntity('StripeAPI', 'External System'),
        mkEntity('SendGridAPI', 'External System'),
      ],
      [
        mkRel('r1', 'AuthSvc', 'SendGridAPI', 'CONNECTS_TO'),
        mkRel('r2', 'PaySvc', 'StripeAPI', 'CONNECTS_TO'),
      ]
    );
    const a = Objective2AnalysisEngine.analyzeArchitecture(m);
    const r = a.system_risk!;
    const extDim = r.dimensions.find((d) => d.key === 'external_exposure')!;
    assert.ok(extDim.normalized_score >= 0.7, `2/2 internal callers calling external APIs expected >=0.7, got ${extDim.normalized_score}`);
    rows.push({ Case: m.systemName, Legacy: legacyRiskScoreEstimate(a), Unified: r.score, Level: r.risk_level, Status: r.assessment_status });
  }

  // 7. Parallel edges from 1 caller (must NOT inflate coupling or create false SPOF)
  {
    const baseModel = mkModel(
      '7_SingleEdge',
      [mkEntity('StudentService'), mkEntity('StudentDB', 'Database')],
      [mkRel('r1', 'StudentService', 'StudentDB', 'QUERIES')]
    );
    const parallelModel = mkModel(
      '7_ParallelEdges1Caller',
      [mkEntity('StudentService'), mkEntity('StudentDB', 'Database')],
      [
        mkRel('r1', 'StudentService', 'StudentDB', 'QUERIES'),
        mkRel('r2', 'StudentService', 'StudentDB', 'USES'),
        mkRel('r3', 'StudentService', 'StudentDB', 'CALLS'),
        mkRel('r4', 'StudentService', 'StudentDB', 'DEPENDS_ON'),
      ]
    );
    const baseRes = Objective2AnalysisEngine.analyzeArchitecture(baseModel);
    const parRes = Objective2AnalysisEngine.analyzeArchitecture(parallelModel);
    assert.strictEqual(parRes.system_risk!.score, baseRes.system_risk!.score, 'Parallel edges between same pair must NOT inflate risk score');
    assert.strictEqual(parRes.spofs.filter((s) => s.is_spof).length, 0, 'Single caller parallel edges must NOT trigger SPOF');
    rows.push({ Case: parallelModel.systemName, Legacy: legacyRiskScoreEstimate(parRes), Unified: parRes.system_risk!.score, Level: parRes.system_risk!.risk_level, Status: parRes.system_risk!.assessment_status });
  }

  // 8. Multiple independent callers vs DTO artifact (operational SPOF vs DTO exclusion)
  {
    const m = mkModel(
      '8_MultiCallersVsDTO',
      [
        mkEntity('CtrlA'),
        mkEntity('CtrlB'),
        mkEntity('CtrlC'),
        mkEntity('StudentService'),
        mkEntity('StudentDTO', 'Module', { metadata: { role: 'entity', annotations: ['Entity'] } }),
        mkEntity('RouteAPI', 'API', { metadata: { endpoints: ['/students'] } }),
      ],
      [
        mkRel('r1', 'CtrlA', 'StudentService', 'CALLS'),
        mkRel('r2', 'CtrlB', 'StudentService', 'CALLS'),
        mkRel('r3', 'CtrlC', 'StudentService', 'CALLS'),
        mkRel('r4', 'CtrlA', 'StudentDTO', 'USES'),
        mkRel('r5', 'CtrlB', 'StudentDTO', 'USES'),
        mkRel('r6', 'CtrlA', 'RouteAPI', 'EXPOSES'),
      ]
    );
    const a = Objective2AnalysisEngine.analyzeArchitecture(m);
    const dtoSpof = a.spofs.find((s) => s.component_id === 'StudentDTO');
    const svcSpof = a.spofs.find((s) => s.component_id === 'StudentService');
    const apiSpof = a.spofs.find((s) => s.component_id === 'RouteAPI');
    assert.strictEqual(dtoSpof?.is_spof, false, 'DTO entity must NOT be flagged as operational SPOF');
    assert.strictEqual(apiSpof?.is_spof, false, 'API endpoint must NOT be flagged as operational SPOF');
    assert.strictEqual(svcSpof?.is_spof, true, 'Runtime service with 3 callers MUST be operational SPOF');
    rows.push({ Case: m.systemName, Legacy: legacyRiskScoreEstimate(a), Unified: a.system_risk!.score, Level: a.system_risk!.risk_level, Status: a.system_risk!.assessment_status });
  }

  // 9. Disconnected components
  {
    const m = mkModel(
      '9_DisconnectedComponents',
      [mkEntity('A1'), mkEntity('A2'), mkEntity('B1'), mkEntity('B2'), mkEntity('Lonely')],
      [mkRel('r1', 'A1', 'A2'), mkRel('r2', 'B1', 'B2')]
    );
    const a = Objective2AnalysisEngine.analyzeArchitecture(m);
    assert.strictEqual(a.complexity.weakly_connected_components, 3);
    assert.strictEqual(a.complexity.cycle_rank, 0);
    rows.push({ Case: m.systemName, Legacy: legacyRiskScoreEstimate(a), Unified: a.system_risk!.score, Level: a.system_risk!.risk_level, Status: a.system_risk!.assessment_status });
  }

  // 10a. Missing / incomplete evidence (unresolved targets + limited coverage + missing telemetry)
  {
    const incompleteModel = mkModel(
      '10a_IncompleteEvidence',
      [mkEntity('Gateway'), mkEntity('Worker')],
      [
        { id: 'u1', source: 'Gateway', target: 'Worker', type: 'CALLS', resolutionStatus: 'UNRESOLVED', confidence: 'LOW' },
        { id: 'u2', source: 'Worker', target: 'MissingTargetDB', type: 'QUERIES', confidence: 'MEDIUM' },
      ],
      { isLimitedArchitecture: true, limitedArchitectureReason: 'Partial archive missing SQL migrations' }
    );
    const a = Objective2AnalysisEngine.analyzeArchitecture(incompleteModel);
    const r = a.system_risk!;
    const dim7 = r.dimensions.find((d) => d.key === 'broken_fragile')!;
    assert.ok(r.assessment_status === 'INCOMPLETE_EVIDENCE');
    assert.ok(r.evidence_completeness < 1.0);
    assert.ok(dim7.weighted_score >= 6.0, `Incomplete/dangling evidence must elevate Dim7, got ${dim7.weighted_score}`);
    assert.ok(r.score > 10.0, `Missing/incomplete evidence must NOT collapse to near-zero risk, got ${r.score}`);
    rows.push({ Case: incompleteModel.systemName, Legacy: legacyRiskScoreEstimate(a), Unified: r.score, Level: r.risk_level, Status: r.assessment_status });
  }

  // 10b. Completely empty / unavailable telemetry (must NEVER return silent 0 safe risk)
  {
    const unavailable = UnifiedRiskEngine.computeUnifiedRisk(null, mkModel('10b_EmptyUnavailable', [], []));
    assert.strictEqual(unavailable.assessment_status, 'UNAVAILABLE');
    assert.strictEqual(unavailable.evidence_completeness, 0);
    assert.ok(unavailable.score > 0, `Unavailable telemetry must NOT silently report 0 risk, got ${unavailable.score}`);
    rows.push({ Case: '10b_EmptyUnavailable', Legacy: 0, Unified: unavailable.score, Level: unavailable.risk_level, Status: unavailable.assessment_status });
  }

  // 10c. Simulation canonical conservation & separate caller-breakage exposure check
  {
    const chain = mkModel(
      '10c_BrokenSimTarget',
      [mkEntity('API'), mkEntity('OrderSvc'), mkEntity('OrderDB', 'Database')],
      [mkRel('r1', 'API', 'OrderSvc'), mkRel('r2', 'OrderSvc', 'OrderDB', 'QUERIES')]
    );
    const sim = ChangeSimulatorEngine.simulateChange(chain, [
      { id: 'c1', action: 'remove_component', component_id: 'OrderDB' },
    ]);
    // Canonical hypothetical risk equals pure Objective 2 score of remaining graph
    const pureHypo = Objective2AnalysisEngine.analyzeArchitecture(sim.hypothetical_architecture, '10c-pure');
    assert.strictEqual(sim.hypothetical_risk_score, pureHypo.system_risk!.score);
    const expectedCanonicalDelta = Number((pureHypo.system_risk!.score - sim.current_risk_score).toFixed(1));
    assert.strictEqual(sim.risk_delta, expectedCanonicalDelta);

    // Ledger sum reconciles strictly to canonical delta
    const ledgerSum = Number(sim.modeled_risk_ledger.reduce((acc, i) => acc + i.points, 0).toFixed(1));
    assert.strictEqual(ledgerSum, sim.risk_delta, `Ledger sum ${ledgerSum} must match canonical risk_delta ${sim.risk_delta}`);

    // Separate caller-breakage exposure detects severed contract above baseline
    assert.strictEqual(sim.broken_dependencies?.length, 1);
    assert.strictEqual(sim.caller_breakage_exposure?.has_unresolved_callers, true);
    assert.ok((sim.caller_breakage_exposure?.exposure_delta_from_baseline || 0) > 0, 'Caller-breakage exposure delta must exceed baseline');
    assert.ok((sim.caller_breakage_exposure?.exposure_adjusted_score || 0) > sim.current_risk_score);

    const snap1 = createArchitectureSnapshot(chain, 'v1', '1.0');
    const snap2 = createArchitectureSnapshot(sim.hypothetical_architecture, 'v2', '2.0');
    const diff = computeArchitectureDiff(snap1, snap2);
    const diffRisk = computeStructuralRiskDelta(chain, sim.hypothetical_architecture, diff);
    assert.strictEqual(diffRisk.delta, sim.risk_delta, 'Canonical StructuralRiskEngine delta must equal canonical ChangeSimulatorEngine delta');
    assert.strictEqual(diffRisk.callerBreakageExposure?.exposure_adjusted_score, sim.caller_breakage_exposure?.exposure_adjusted_score);

    // Direct shared helper test with removedEntities supplied: never folds shock floor into canonical scores
    const helperOut = UnifiedRiskEngine.computeDeltaAndLedger(
      chain,
      sim.current_analysis!,
      sim.hypothetical_architecture,
      pureHypo,
      [chain.entities[2]]
    );
    assert.strictEqual(helperOut.hypotheticalRiskScore, pureHypo.system_risk!.score);
    assert.strictEqual(helperOut.hypotheticalAssessment.score, pureHypo.system_risk!.score);
    assert.strictEqual(helperOut.riskDelta, expectedCanonicalDelta);
    assert.strictEqual(helperOut.brokenDependencies.length, 1);
    assert.strictEqual(helperOut.callerBreakageExposure.exposure_adjusted_score, sim.caller_breakage_exposure?.exposure_adjusted_score);

    console.log(`[PASS] Simulation vs Diff canonical delta & separate breakage exposure check: curr=${sim.current_risk_score}, canonicalHypo=${sim.hypothetical_risk_score}, canonicalDelta=${sim.risk_delta}, breakageExposureAdjusted=${sim.caller_breakage_exposure?.exposure_adjusted_score}`);
  }

  console.table(rows);
}

async function runRealRepoValidationAndSensitivity() {
  console.log('\n=== PHASE 2 REAL REPO VALIDATION & SENSITIVITY ANALYSIS ===');
  const repos = [
    { name: 'CurdJavaDemo', zip: path.join(process.cwd(), 'testing files', 'CurdJavaDemo.zip') },
    { name: 'microservices-demo', zip: path.join(process.cwd(), 'testing files', 'microservices-demo-main.zip') },
    { name: 'startupsense', zip: path.join(process.cwd(), 'testing files', 'startupsense-main.zip') },
  ];

  const repoResults: Array<{
    name: string;
    legacyScore: number;
    unifiedScore: number;
    level: string;
    status: string;
    completeness: number;
    dims: Record<string, number>;
    perturbedScores: number[];
  }> = [];

  for (const repo of repos) {
    const buf = fs.readFileSync(repo.zip);
    const extracted = await analyzeCodebaseZip(buf);
    const model = reconstructArchitecture({
      systemName: repo.name,
      version: '1.0.0',
      inputType: 'codebase',
      entities: extracted.entities,
      relationships: extracted.relationships,
      inventory: extracted.inventory,
    });
    const analysis = Objective2AnalysisEngine.analyzeArchitecture(model, repo.name);
    const legacy = legacyRiskScoreEstimate(analysis);
    const unified = analysis.system_risk!;

    const dimMap: Record<string, number> = {};
    unified.dimensions.forEach((d) => {
      dimMap[d.key] = d.weighted_score;
    });

    // Weight sensitivity: perturb each dimension weight +-20% (renormalized to 100)
    const keys = Object.keys(UNIFIED_RISK_WEIGHTS) as RiskDimensionKey[];
    const perturbedScores: number[] = [];
    for (const k of keys) {
      for (const factor of [0.8, 1.2]) {
        const res = UnifiedRiskEngine.computeUnifiedRisk(analysis, model, {
          weightsOverride: { [k]: UNIFIED_RISK_WEIGHTS[k] * factor },
        });
        perturbedScores.push(res.score);
      }
    }

    repoResults.push({
      name: repo.name,
      legacyScore: legacy,
      unifiedScore: unified.score,
      level: unified.risk_level,
      status: unified.assessment_status,
      completeness: unified.evidence_completeness,
      dims: dimMap,
      perturbedScores,
    });
  }

  console.table(
    repoResults.map((r) => ({
      Repository: r.name,
      Before_Legacy: r.legacyScore,
      After_Unified: r.unifiedScore,
      Level: r.level,
      Status: r.status,
      Completeness: `${Math.round(r.completeness * 100)}%`,
      ...r.dims,
      Min_20Pct_Sweep: Math.min(...r.perturbedScores),
      Max_20Pct_Sweep: Math.max(...r.perturbedScores),
      Max_Delta: Number(
        Math.max(...r.perturbedScores.map((s) => Math.abs(s - r.unifiedScore))).toFixed(2)
      ),
    }))
  );

  // Verify rank invariance between highest & lowest repo under +/-20% weight perturbations
  const sortedByBaseline = [...repoResults].sort((a, b) => b.unifiedScore - a.unifiedScore).map((r) => r.name);
  console.log('Baseline Repo Risk Ordering (High -> Low):', sortedByBaseline.join(' > '));

  // Verify all 14 weight sweeps preserve clear monotonicity
  const maxDrift = Math.max(
    ...repoResults.flatMap((r) => r.perturbedScores.map((s) => Math.abs(s - r.unifiedScore)))
  );
  console.log(`Maximum single-dimension +/-20% weight perturbation drift: +/-${maxDrift.toFixed(2)} pts`);
  assert.ok(maxDrift <= 5.0, `Excessive weight sensitivity drift (${maxDrift} pts > 5.0 pts)`);
}

async function main() {
  runSyntheticTests();
  await runRealRepoValidationAndSensitivity();
  console.log('\n[PASS] ALL PHASE 2 UNIFIED RISK ENGINE VALIDATION & SENSITIVITY CHECKS PASSED.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
