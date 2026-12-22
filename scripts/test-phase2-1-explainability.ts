import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { performance } from 'perf_hooks';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import { UnifiedRiskEngine, UNIFIED_RISK_FORMULA_VERSION } from '../src/engine/unifiedRiskEngine';
import { Objective4DecisionEngine } from '../src/engine/objective4DecisionEngine';
import type { ArchitectureEntity, ArchitectureModel, ArchitectureRelationship } from '../src/types/architecture';

function makeEntity(
  id: string,
  name: string,
  type: ArchitectureEntity['type'] = 'Service',
  opts: Partial<ArchitectureEntity> = {}
): ArchitectureEntity {
  return {
    id,
    name,
    type,
    technology:
      opts.technology ||
      (type === 'Database'
        ? 'MySQL'
        : type === 'External System'
        ? 'REST API'
        : type === 'Module'
        ? 'TypeScript Module'
        : 'Java / Spring Boot'),
    source: 'Detected',
    metadata: {
      filePath: `src/${id}.java`,
      line: 10,
      endLine: 45,
      lineRange: '10-45',
      ...(opts.metadata || {}),
    },
    sourceEvidence: opts.sourceEvidence ?? {
      file: `src/${id}.java`,
      line: 10,
      lineEnd: 45,
      lineRange: '10-45',
      snippet: `public class ${name} {}`,
      method: 'AST Parser',
      confidence: 'HIGH',
      resolutionStatus: 'RESOLVED_INTERNAL',
    },
    ...opts,
  };
}

function makeRel(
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
    resolutionStatus: opts.resolutionStatus ?? 'RESOLVED_INTERNAL',
    extractionMethod: opts.extractionMethod ?? 'AST Call Analyzer',
    sourceEvidence:
      opts.sourceEvidence === undefined
        ? {
            file: `src/${source}.java`,
            line: 24,
            lineEnd: 26,
            lineRange: '24-26',
            snippet: `${target}.execute();`,
            method: 'AST Call Analyzer',
            confidence: (opts.confidence as any) ?? 'HIGH',
            resolutionStatus: opts.resolutionStatus ?? 'RESOLVED_INTERNAL',
          }
        : opts.sourceEvidence,
    ...opts,
  };
}

function buildModel(
  systemName: string,
  entities: ArchitectureEntity[],
  relationships: ArchitectureRelationship[],
  extra: Partial<ArchitectureModel> = {}
): ArchitectureModel {
  return {
    systemName,
    version: '1.0.0',
    inputType: 'codebase',
    entities,
    relationships,
    stats: {
      services: entities.filter((e) => e.type === 'Service').length,
      apis: entities.filter((e) => e.type === 'API').length,
      databases: entities.filter((e) => e.type === 'Database').length,
      modules: entities.filter((e) => e.type === 'Module').length,
      libraries: 0,
      externalSystems: entities.filter((e) => e.type === 'External System').length,
      totalFiles: entities.length,
    },
    ...extra,
  };
}

function assertValidFindingLineage(model: ArchitectureModel, label: string): void {
  const res = Objective2AnalysisEngine.analyzeArchitecture(model, label);
  const sysRisk = res.system_risk!;
  assert.ok(sysRisk, `${label}: missing system_risk`);
  assert.strictEqual(sysRisk.formula_version, UNIFIED_RISK_FORMULA_VERSION);
  assert.strictEqual(sysRisk.dimensions.length, 7);

  // Sum of weighted dimensions reproduces score
  const sumDims = Math.round(sysRisk.dimensions.reduce((s, d) => s + d.weighted_score, 0) * 10) / 10;
  assert.ok(Math.abs(sumDims - sysRisk.score) <= 0.1, `${label}: dimension sum ${sumDims} vs score ${sysRisk.score}`);

  const relIds = new Set((model.relationships || []).map((r) => r.id));
  const entIds = new Set((model.entities || []).map((e) => e.id));

  for (const f of sysRisk.findings) {
    assert.strictEqual(f.calculation_version, UNIFIED_RISK_FORMULA_VERSION, `${label}: finding missing version`);
    for (const rid of f.supporting_relationship_ids || []) {
      assert.ok(relIds.has(rid), `${label}: fabricated relationship ID ${rid}`);
    }
    for (const cid of f.related_component_ids || []) {
      assert.ok(entIds.has(cid), `${label}: invalid component ID ${cid}`);
    }
    for (const loc of f.source_locations || []) {
      if (loc.relationship_id) {
        assert.ok(relIds.has(loc.relationship_id), `${label}: fabricated loc rel ID ${loc.relationship_id}`);
      }
      if (loc.component_id) {
        assert.ok(entIds.has(loc.component_id), `${label}: fabricated loc comp ID ${loc.component_id}`);
      }
      if (loc.line_start !== undefined) {
        assert.ok(loc.line_start >= 1, `${label}: invalid line_start ${loc.line_start}`);
      }
    }
  }
}

async function runSyntheticSuite(): Promise<void> {
  console.log('\n=== WORKSTREAM G: 14-CASE SYNTHETIC VALIDATION SUITE ===');

  // 1. Component with no dependencies
  const m1 = buildModel('1_NoDependencies', [makeEntity('svc-a', 'AuthService')], []);
  assertValidFindingLineage(m1, '1_NoDependencies');
  const r1 = Objective2AnalysisEngine.analyzeArchitecture(m1, '1').system_risk!;
  assert.strictEqual(r1.score, 0);
  assert.strictEqual(r1.findings.length, 0);
  assert.strictEqual(r1.component_attributions?.['svc-a'].local_score_0_to_100, 0);
  console.log('[PASS] Case 1: Component with no dependencies -> score=0, 0 findings');

  // 2. Highly coupled component
  const c2Ents = ['hub', 's1', 's2', 's3', 's4', 's5'].map((id) => makeEntity(id, id.toUpperCase()));
  const c2Rels = ['s1', 's2', 's3', 's4', 's5'].map((s, i) => makeRel(`r-${i}`, s, 'hub', 'CALLS'));
  // Add mesh links among callers to increase coupling dimension
  c2Rels.push(
    makeRel('r-m1', 's1', 's2', 'CALLS'),
    makeRel('r-m2', 's2', 's3', 'CALLS'),
    makeRel('r-m3', 's3', 's4', 'CALLS'),
    makeRel('r-m4', 's4', 's5', 'CALLS'),
    makeRel('r-m5', 's1', 's5', 'CALLS')
  );
  const m2 = buildModel('2_HighlyCoupled', c2Ents, c2Rels);
  assertValidFindingLineage(m2, '2_HighlyCoupled');
  const r2 = Objective2AnalysisEngine.analyzeArchitecture(m2, '2').system_risk!;
  assert.ok(r2.findings.some((f) => f.dimension === 'coupling' && (f.supporting_relationship_ids?.length || 0) > 0));
  assert.ok(r2.findings.some((f) => f.dimension === 'criticality' && f.component_id === 'hub'));
  console.log('[PASS] Case 2: Highly coupled component -> coupling + criticality findings with edge lineage');

  // 3. Component in dependency cycle
  const m3 = buildModel(
    '3_Cycle',
    [makeEntity('a', 'ServiceA'), makeEntity('b', 'ServiceB'), makeEntity('c', 'ServiceC')],
    [
      makeRel('r-ab', 'a', 'b', 'CALLS'),
      makeRel('r-bc', 'b', 'c', 'CALLS'),
      makeRel('r-ca', 'c', 'a', 'CALLS'),
    ]
  );
  assertValidFindingLineage(m3, '3_Cycle');
  const r3 = Objective2AnalysisEngine.analyzeArchitecture(m3, '3').system_risk!;
  const cycFinding = r3.findings.find((f) => f.dimension === 'cycles')!;
  assert.ok(cycFinding);
  assert.strictEqual(cycFinding.supporting_relationship_ids?.length, 3);
  assert.strictEqual(cycFinding.source_locations?.length, 3);
  console.log('[PASS] Case 3: Cycle finding carries exact 3 feedback relationship IDs and source locations');

  // 4. Structural articulation candidate (Module artifact)
  const m4 = buildModel(
    '4_StructuralArticulation',
    [
      makeEntity('s1', 'ControllerService', 'Service'),
      makeEntity('mod-util', 'ValidationUtils', 'Module'),
      makeEntity('s2', 'OrderService', 'Service'),
    ],
    [makeRel('r1', 's1', 'mod-util', 'USES'), makeRel('r2', 'mod-util', 's2', 'USES')]
  );
  assertValidFindingLineage(m4, '4_StructuralArticulation');
  const r4 = Objective2AnalysisEngine.analyzeArchitecture(m4, '4').system_risk!;
  const artF = r4.findings.find((f) => f.id === 'spof-artifact-mod-util');
  assert.ok(artF, 'Expected non-runtime articulation finding');
  assert.strictEqual(artF!.risk_contribution, 0.0);
  console.log('[PASS] Case 4: Structural articulation non-runtime artifact flagged with 0.0 operational SPOF weight');

  // 5. Operational SPOF-eligible runtime component
  const m5 = buildModel(
    '5_OpSPOF',
    [
      makeEntity('api', 'GatewayService', 'Service'),
      makeEntity('core', 'AuthService', 'Service'),
      makeEntity('db', 'UsersDB', 'Database'),
    ],
    [makeRel('r1', 'api', 'core', 'CALLS'), makeRel('r2', 'core', 'db', 'QUERIES')]
  );
  assertValidFindingLineage(m5, '5_OpSPOF');
  const r5 = Objective2AnalysisEngine.analyzeArchitecture(m5, '5').system_risk!;
  const spofF = r5.findings.find((f) => f.id === 'spof-core')!;
  assert.ok(spofF);
  assert.ok((spofF.risk_contribution || 0) > 0);
  assert.ok(spofF.supporting_relationship_ids?.includes('r1'));
  console.log('[PASS] Case 5: Operational SPOF runtime component traced with severed components and incoming edge');

  // 6. DTO must not be classified as runtime SPOF
  const m6 = buildModel(
    '6_DTONonSpof',
    [
      makeEntity('c1', 'OrderController', 'Service'),
      makeEntity('s1', 'OrderService', 'Service'),
      makeEntity('dto', 'OrderDTO', 'Module', { metadata: { stereotype: 'DTO', filePath: 'src/dto/OrderDTO.java' } }),
    ],
    [makeRel('r1', 'c1', 'dto', 'USES'), makeRel('r2', 's1', 'dto', 'USES')]
  );
  assertValidFindingLineage(m6, '6_DTONonSpof');
  const r6 = Objective2AnalysisEngine.analyzeArchitecture(m6, '6').system_risk!;
  assert.ok(!r6.findings.some((f) => f.id === 'spof-dto'));
  assert.strictEqual(r6.dimensions.find((d) => d.key === 'spof')?.weighted_score, 0);
  assert.strictEqual(r6.component_attributions?.['dto'].operational_spof_eligible, false);
  console.log('[PASS] Case 6: DTO excluded from operational SPOF score');

  // 7. External dependency
  const m7 = buildModel(
    '7_ExternalDep',
    [
      makeEntity('pay', 'PaymentService', 'Service'),
      makeEntity('stripe', 'StripeGateway', 'External System'),
    ],
    [makeRel('r-ext', 'pay', 'stripe', 'CONNECTS_TO')]
  );
  assertValidFindingLineage(m7, '7_ExternalDep');
  const r7 = Objective2AnalysisEngine.analyzeArchitecture(m7, '7').system_risk!;
  const extF = r7.findings.find((f) => f.dimension === 'external_exposure')!;
  assert.ok(extF);
  assert.ok(extF.supporting_relationship_ids?.includes('r-ext'));
  assert.ok(extF.related_component_ids?.includes('pay'));
  console.log('[PASS] Case 7: External dependency exposure finding links internal caller and edge');

  // 8. Broken or dangling relationship
  const m8 = buildModel(
    '8_Dangling',
    [makeEntity('s1', 'BillingService', 'Service')],
    [makeRel('r-dang', 's1', 'missing-db', 'QUERIES')]
  );
  assertValidFindingLineage(m8, '8_Dangling');
  const r8 = Objective2AnalysisEngine.analyzeArchitecture(m8, '8').system_risk!;
  const f8 = r8.findings.find((f) => f.id === 'broken-fragile-dangling')!;
  assert.ok(f8);
  assert.strictEqual(f8.evidence_completeness, 0);
  console.log('[PASS] Case 8: Dangling relationship isolated into broken-fragile-dangling finding');

  // 9. Unresolved symbol
  const m9 = buildModel(
    '9_Unresolved',
    [makeEntity('s1', 'Service1'), makeEntity('s2', 'Service2')],
    [makeRel('r-unres', 's1', 's2', 'CALLS', { resolutionStatus: 'UNRESOLVED', confidence: 'MEDIUM' })]
  );
  assertValidFindingLineage(m9, '9_Unresolved');
  const r9 = Objective2AnalysisEngine.analyzeArchitecture(m9, '9').system_risk!;
  const f9 = r9.findings.find((f) => f.id === 'broken-fragile-unresolved')!;
  assert.ok(f9);
  assert.ok(f9.limitations?.includes('static symbol resolution'));
  console.log('[PASS] Case 9: Unresolved static reference distinguished from runtime failure');

  // 10. Ambiguous relationship
  const m10 = buildModel(
    '10_Ambiguous',
    [makeEntity('s1', 'Service1'), makeEntity('s2', 'Service2')],
    [
      makeRel('r-amb', 's1', 's2', 'CALLS', {
        resolutionStatus: 'AMBIGUOUS',
        confidence: 'LOW',
        sourceEvidence: {
          file: 'src/Service1.java',
          line: 40,
          lineRange: '40-42',
          snippet: 'helper.process(x);',
          method: 'Java Overload Fallback',
          confidence: 'LOW',
          resolutionStatus: 'AMBIGUOUS',
        },
      }),
    ]
  );
  assertValidFindingLineage(m10, '10_Ambiguous');
  const r10 = Objective2AnalysisEngine.analyzeArchitecture(m10, '10').system_risk!;
  assert.ok(r10.findings.some((f) => f.id === 'broken-fragile-unresolved'));
  assert.ok(r10.findings.some((f) => f.id === 'broken-fragile-low-confidence'));
  console.log('[PASS] Case 10: Ambiguous + low-confidence edge triggers dedicated sub-findings');

  // 11. Incomplete evidence (limited architecture + missing provenance edge)
  const m11 = buildModel(
    '11_Incomplete',
    [makeEntity('s1', 'Service1'), makeEntity('s2', 'Service2')],
    [makeRel('r-noev', 's1', 's2', 'CALLS', { confidence: undefined, sourceEvidence: undefined, extractionMethod: undefined, resolutionStatus: undefined })],
    { isLimitedArchitecture: true, limitedArchitectureReason: 'Partial archive uploaded' }
  );
  assertValidFindingLineage(m11, '11_Incomplete');
  const r11 = Objective2AnalysisEngine.analyzeArchitecture(m11, '11').system_risk!;
  assert.strictEqual(r11.assessment_status, 'INCOMPLETE_EVIDENCE');
  assert.ok(r11.findings.some((f) => f.id === 'broken-fragile-missing-evidence'));
  assert.ok(r11.findings.some((f) => f.id === 'broken-fragile-limited-arch'));
  console.log('[PASS] Case 11: Incomplete evidence splits missing-evidence & limited-arch findings');

  // 12. Unavailable telemetry
  const r12 = UnifiedRiskEngine.computeUnifiedRisk(null, m1);
  assert.strictEqual(r12.assessment_status, 'UNAVAILABLE');
  assert.strictEqual(r12.evidence_completeness, 0);
  assert.strictEqual(r12.score, 10.5);
  assert.ok(r12.findings.some((f) => f.id === 'finding-unavailable-telemetry'));
  console.log('[PASS] Case 12: Unavailable telemetry produces conservative 10.5 score & 0% completeness');

  // 13. Multiple findings for one component (Hub + SPOF + Cycle + External + Depth)
  const m13 = buildModel(
    '13_MultiFinding',
    [
      makeEntity('edge', 'EdgeGateway'),
      makeEntity('hub', 'CoreOrchestrator'),
      makeEntity('peer', 'WorkflowWorker'),
      makeEntity('ext', 'StripeAPI', 'External System'),
    ],
    [
      makeRel('r1', 'edge', 'hub', 'CALLS'),
      makeRel('r2', 'hub', 'peer', 'CALLS'),
      makeRel('r3', 'peer', 'hub', 'CALLS'),
      makeRel('r4', 'hub', 'ext', 'CONNECTS_TO'),
    ]
  );
  assertValidFindingLineage(m13, '13_MultiFinding');
  const r13 = Objective2AnalysisEngine.analyzeArchitecture(m13, '13').system_risk!;
  const hubFindingIds = r13.component_attributions?.['hub'].finding_ids || [];
  assert.ok(hubFindingIds.length >= 3, `Expected >=3 findings linked to CoreOrchestrator, got ${hubFindingIds.length}`);
  const summary13 = Objective4DecisionEngine.getComponentDecisionSummary(m13, 'hub')!;
  assert.ok((summary13.systemFindings?.length || 0) >= 3);
  console.log(`[PASS] Case 13: Multi-finding component links ${hubFindingIds.length} distinct findings cleanly`);

  // 14. Clean architecture with zero risk findings
  const m14 = buildModel('14_ZeroFindings', [makeEntity('s1', 'IsolatedA'), makeEntity('s2', 'IsolatedB')], []);
  assertValidFindingLineage(m14, '14_ZeroFindings');
  const r14 = Objective2AnalysisEngine.analyzeArchitecture(m14, '14').system_risk!;
  assert.strictEqual(r14.score, 0);
  assert.strictEqual(r14.findings.length, 0);
  assert.strictEqual(r14.assessment_status, 'COMPLETE');
  console.log('[PASS] Case 14: Clean zero-risk architecture returns 0 findings');
}

async function runRealRepoValidation(): Promise<void> {
  console.log('\n=== WORKSTREAM H: REAL REPOSITORY EVIDENCE & PERFORMANCE VALIDATION ===');
  const repos = [
    { name: 'CurdJavaDemo', zipPath: path.join(process.cwd(), 'testing files', 'CurdJavaDemo.zip') },
    { name: 'microservices-demo', zipPath: path.join(process.cwd(), 'testing files', 'microservices-demo-main.zip') },
    { name: 'startupsense', zipPath: path.join(process.cwd(), 'testing files', 'startupsense-main.zip') },
  ];

  for (const r of repos) {
    if (!fs.existsSync(r.zipPath)) {
      console.log(`[SKIP] ${r.name}: zip not found at ${r.zipPath}`);
      continue;
    }

    const buf = fs.readFileSync(r.zipPath);
    const extracted = await analyzeCodebaseZip(buf);
    const model = reconstructArchitecture({
      systemName: r.name,
      version: '1.0.0',
      inputType: 'codebase',
      entities: extracted.entities,
      relationships: extracted.relationships,
      inventory: extracted.inventory,
    });

    const t0 = performance.now();
    const analysis = Objective2AnalysisEngine.analyzeArchitecture(model, r.name);
    const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;

    assertValidFindingLineage(model, r.name);
    const sys = analysis.system_risk!;
    const payloadKb = Math.round((Buffer.byteLength(JSON.stringify(sys), 'utf-8') / 1024) * 100) / 100;

    const byDim: Record<string, number> = {};
    let withSrc = 0;
    let incompleteFindings = 0;
    for (const f of sys.findings) {
      byDim[f.dimension] = (byDim[f.dimension] || 0) + 1;
      if ((f.source_locations || []).some((l) => Boolean(l.file))) {
        withSrc += 1;
      }
      if ((f.evidence_completeness ?? 1) < 1) {
        incompleteFindings += 1;
      }
    }

    console.log(
      `[REPO] ${r.name}: entities=${model.entities.length}, totalRels=${model.relationships.length}, depUniqueEdges=${analysis.complexity.edge_count}, score=${sys.score} [${sys.risk_level}], completeness=${Math.round(sys.evidence_completeness * 100)}%, findings=${sys.findings.length}, withSource=${withSrc}, incomplete=${incompleteFindings}, dims=${JSON.stringify(byDim)}, runtimeMs=${elapsedMs}, systemRiskPayloadKB=${payloadKb}`
    );
  }
}

async function main() {
  await runSyntheticSuite();
  await runRealRepoValidation();
  console.log('\nALL PHASE 2.1 EXPLAINABILITY & VALIDATION CHECKS PASSED.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
