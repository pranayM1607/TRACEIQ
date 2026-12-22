import * as assert from 'assert';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import { execFileSync } from 'child_process';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import { Objective4DecisionEngine } from '../src/engine/objective4DecisionEngine';
import type { ArchitectureEntity, ArchitectureModel, ArchitectureRelationship } from '../src/types/architecture';

const PYTHON_BIN = path.join(process.cwd(), 'objective2', 'backend', '.venv', 'Scripts', 'python.exe');
const PYTHON_BACKEND_DIR = path.join(process.cwd(), 'objective2', 'backend');

function makeModel(
  name: string,
  nodeSpecs: Array<{ id: string; type?: ArchitectureEntity['type'] }>,
  edgeSpecs: Array<{ id: string; source: string; target: string; type?: ArchitectureRelationship['type'] }>
): ArchitectureModel {
  const entities: ArchitectureEntity[] = nodeSpecs.map((n) => ({
    id: n.id,
    name: n.id,
    type: n.type || 'Service',
    technology: n.type === 'Database' ? 'MySQL' : 'Java',
    source: 'Detected',
  }));
  const relationships: ArchitectureRelationship[] = edgeSpecs.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    type: e.type || 'CALLS',
    confidence: 'HIGH',
    extractionMethod: 'phase6_test',
    sourceEvidence: { file: 'App.java', line: 10, lineRange: '10-12', confidence: 'HIGH', extractionMethod: 'phase6_test' },
  }));
  return {
    systemName: name,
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
      externalSystems: 0,
      totalEntities: entities.length,
      totalRelationships: relationships.length,
      detectedCount: entities.length,
      userProvidedCount: 0,
    },
  };
}

function runPyComplexity(model: ArchitectureModel): any {
  const tmpFile = path.join(os.tmpdir(), `traceiq_p6_${process.pid}_${Date.now()}.json`);
  const script = `
import json, sys
from app.models.schemas import ArchitectureModel
from app.services.pipeline_service import AnalysisPipeline
with open(sys.argv[1], "r", encoding="utf-8") as f:
    model = ArchitectureModel(**json.load(f))
res = AnalysisPipeline.execute_analysis(model, project_id=model.systemName)
print(json.dumps({"complexity": res.complexity.model_dump(), "risk": res.system_risk.score}))
`;
  fs.writeFileSync(tmpFile, JSON.stringify(model), 'utf-8');
  try {
    const out = execFileSync(PYTHON_BIN, ['-c', script, tmpFile], {
      cwd: PYTHON_BACKEND_DIR,
      encoding: 'utf-8',
    });
    return JSON.parse(out);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

function main() {
  console.log('=== PHASE 6 COMPLEXITY & DEGREE TERMINOLOGY TEST SUITE ===');

  const topologies = [
    {
      name: '1_LinearChain',
      nodes: ['A', 'B', 'C', 'D'].map((id) => ({ id })),
      edges: [
        { id: 'r1', source: 'A', target: 'B' },
        { id: 'r2', source: 'B', target: 'C' },
        { id: 'r3', source: 'C', target: 'D' },
      ],
      V: 4, E_dir: 3, E_undir: 3, P: 1, rank: 0, totDeg: 1.5, outDeg: 0.75,
    },
    {
      name: '2_InboundStar',
      nodes: ['A', 'B', 'C', 'D'].map((id) => ({ id })),
      edges: [
        { id: 'r1', source: 'A', target: 'B' },
        { id: 'r2', source: 'C', target: 'B' },
        { id: 'r3', source: 'D', target: 'B' },
      ],
      V: 4, E_dir: 3, E_undir: 3, P: 1, rank: 0, totDeg: 1.5, outDeg: 0.75,
    },
    {
      name: '3_DirectedCycle',
      nodes: ['A', 'B', 'C'].map((id) => ({ id })),
      edges: [
        { id: 'r1', source: 'A', target: 'B' },
        { id: 'r2', source: 'B', target: 'C' },
        { id: 'r3', source: 'C', target: 'A' },
      ],
      V: 3, E_dir: 3, E_undir: 3, P: 1, rank: 1, totDeg: 2.0, outDeg: 1.0,
    },
    {
      name: '4_IndependentPairs',
      nodes: ['A', 'B', 'C', 'D'].map((id) => ({ id })),
      edges: [
        { id: 'r1', source: 'A', target: 'B' },
        { id: 'r2', source: 'C', target: 'D' },
      ],
      V: 4, E_dir: 2, E_undir: 2, P: 2, rank: 0, totDeg: 1.0, outDeg: 0.5,
    },
    {
      name: '5_SingleIsolatedNode',
      nodes: [{ id: 'A' }],
      edges: [],
      V: 1, E_dir: 0, E_undir: 0, P: 1, rank: 0, totDeg: 0.0, outDeg: 0.0,
    },
    {
      name: '6_EmptyGraph',
      nodes: [],
      edges: [],
      V: 0, E_dir: 0, E_undir: 0, P: 0, rank: 0, totDeg: 0.0, outDeg: 0.0,
    },
    {
      name: '7_ReciprocalDependency',
      nodes: ['A', 'B'].map((id) => ({ id })),
      edges: [
        { id: 'r1', source: 'A', target: 'B' },
        { id: 'r2', source: 'B', target: 'A' },
      ],
      V: 2, E_dir: 2, E_undir: 1, P: 1, rank: 0, totDeg: 2.0, outDeg: 1.0,
    },
  ];

  for (const t of topologies) {
    const model = makeModel(t.name, t.nodes, t.edges);
    const tsAnalysis = Objective2AnalysisEngine.analyzeArchitecture(model, t.name);
    const tsC = tsAnalysis.complexity;
    const py = runPyComplexity(model);
    const pyC = py.complexity;

    assert.strictEqual(tsC.node_count, t.V, `${t.name}: V`);
    assert.strictEqual(tsC.edge_count, t.E_dir, `${t.name}: E_dir`);
    assert.strictEqual(tsC.undirected_edge_count, t.E_undir, `${t.name}: E_undir`);
    assert.strictEqual(tsC.weakly_connected_components, t.P, `${t.name}: P`);
    assert.strictEqual(tsC.cycle_rank, t.rank, `${t.name}: cycle_rank`);
    assert.strictEqual(tsC.cyclomatic_complexity, t.rank, `${t.name}: cyclomatic_complexity alias`);
    assert.strictEqual(tsC.average_total_degree, t.totDeg, `${t.name}: average_total_degree`);
    assert.strictEqual(tsC.average_degree, t.totDeg, `${t.name}: average_degree alias`);
    assert.strictEqual(tsC.average_out_degree, t.outDeg, `${t.name}: average_out_degree`);

    // Exact TS vs Python parity
    assert.strictEqual(tsC.node_count, pyC.node_count);
    assert.strictEqual(tsC.edge_count, pyC.edge_count);
    assert.strictEqual(tsC.undirected_edge_count, pyC.undirected_edge_count);
    assert.strictEqual(tsC.weakly_connected_components, pyC.weakly_connected_components);
    assert.strictEqual(tsC.cycle_rank, pyC.cycle_rank);
    assert.strictEqual(tsC.cyclomatic_complexity, pyC.cyclomatic_complexity);
    assert.strictEqual(tsC.average_degree, pyC.average_degree);
    assert.strictEqual(tsC.average_total_degree, pyC.average_total_degree);
    assert.strictEqual(tsC.average_out_degree, pyC.average_out_degree);
    assert.strictEqual(tsAnalysis.system_risk!.score, py.risk);

    assert.ok(!String(tsC.formula_explanation || '').includes('McCabe'), `${t.name}: no McCabe in formula`);
    assert.ok(!String(tsC.summary || '').includes('McCabe'), `${t.name}: no McCabe in summary`);
    console.log(
      `[PASS] ${t.name}: V=${tsC.node_count}, E_dir=${tsC.edge_count}, E_undir=${tsC.undirected_edge_count}, P=${tsC.weakly_connected_components}, rank=${tsC.cycle_rank}, totalDeg=${tsC.average_total_degree}, outDeg=${tsC.average_out_degree}`
    );
  }

  // Parallel edges Case A: different relationship types on same ordered (A, B) + EXPOSES/CONTAINS excluded
  const parallelDiffTypes = makeModel(
    'ParallelDiffTypes',
    [
      { id: 'A', type: 'Service' },
      { id: 'B', type: 'Database' },
      { id: 'C', type: 'Module' },
      { id: 'EP', type: 'API' },
    ],
    [
      { id: 'r1', source: 'A', target: 'B', type: 'USES' },
      { id: 'r2', source: 'A', target: 'B', type: 'QUERIES' },
      { id: 'r3', source: 'A', target: 'C', type: 'CONTAINS' },
      { id: 'r4', source: 'A', target: 'EP', type: 'EXPOSES' },
    ]
  );
  const tsDiff = Objective2AnalysisEngine.analyzeArchitecture(parallelDiffTypes, 'p6-diff');
  const pyDiff = runPyComplexity(parallelDiffTypes);
  assert.strictEqual(tsDiff.complexity.dependency_relationships_count, 2);
  assert.strictEqual(tsDiff.complexity.edge_count, 1);
  assert.strictEqual(tsDiff.complexity.undirected_edge_count, 1);
  assert.strictEqual(tsDiff.complexity.cycle_rank, 0);
  assert.strictEqual(tsDiff.complexity.average_total_degree, 0.5);
  assert.strictEqual(tsDiff.complexity.average_out_degree, 0.25);
  assert.strictEqual(tsDiff.complexity.edge_count, pyDiff.complexity.edge_count);
  assert.strictEqual(tsDiff.complexity.undirected_edge_count, pyDiff.complexity.undirected_edge_count);
  assert.strictEqual(tsDiff.complexity.average_out_degree, pyDiff.complexity.average_out_degree);
  console.log('[PASS] Parallel Case A (different relationship types on same pair): E_dir=1, E_undir=1 (depRels=2)');

  // Parallel edges Case B: duplicate records of the same relationship type on same ordered (A, B)
  const parallelDupSameType = makeModel(
    'ParallelDupSameType',
    [{ id: 'A' }, { id: 'B' }],
    [
      { id: 'r1', source: 'A', target: 'B', type: 'CALLS' },
      { id: 'r2', source: 'A', target: 'B', type: 'CALLS' },
    ]
  );
  const tsDup = Objective2AnalysisEngine.analyzeArchitecture(parallelDupSameType, 'p6-dup');
  const pyDup = runPyComplexity(parallelDupSameType);
  assert.strictEqual(tsDup.complexity.dependency_relationships_count, 2);
  assert.strictEqual(tsDup.complexity.edge_count, 1);
  assert.strictEqual(tsDup.complexity.undirected_edge_count, 1);
  assert.strictEqual(tsDup.complexity.cycle_rank, 0);
  assert.strictEqual(tsDup.complexity.average_total_degree, 1.0);
  assert.strictEqual(tsDup.complexity.average_out_degree, 0.5);
  assert.strictEqual(tsDup.complexity.edge_count, pyDup.complexity.edge_count);
  assert.strictEqual(tsDup.complexity.undirected_edge_count, pyDup.complexity.undirected_edge_count);
  assert.strictEqual(tsDup.complexity.average_out_degree, pyDup.complexity.average_out_degree);
  console.log('[PASS] Parallel Case B (duplicate same-type records on same pair): E_dir=1, E_undir=1 (depRels=2)');

  // Rounding Boundary A: Average Total Degree = 2/16 = 0.125 -> 0.13 (ROUND_HALF_UP, exact TS vs PY ComplexityAnalysis parity)
  const nodes16 = Array.from({ length: 16 }, (_, i) => ({ id: `n${i}` }));
  const bound16 = makeModel('Boundary16_TotalDeg', nodes16, [{ id: 'r1', source: 'n0', target: 'n1', type: 'CALLS' }]);
  const ts16 = Objective2AnalysisEngine.analyzeArchitecture(bound16, 'p6-b16').complexity;
  const py16 = runPyComplexity(bound16).complexity;
  assert.strictEqual(ts16.node_count, 16);
  assert.strictEqual(ts16.edge_count, 1);
  assert.strictEqual(ts16.average_total_degree, 0.13);
  assert.strictEqual(ts16.average_degree, 0.13);
  assert.strictEqual(ts16.average_out_degree, 0.06);
  assert.strictEqual(ts16.average_total_degree, py16.average_total_degree);
  assert.strictEqual(ts16.average_degree, py16.average_degree);
  assert.strictEqual(ts16.average_out_degree, py16.average_out_degree);
  console.log(
    `[PASS] Boundary A (V=16, E_dir=1 -> 2/16=0.125): TS/PY avgTotal=${ts16.average_total_degree}/${py16.average_total_degree}, avgDeg=${ts16.average_degree}/${py16.average_degree}, avgOut=${ts16.average_out_degree}/${py16.average_out_degree}`
  );

  // Rounding Boundary B: Average Out-Degree = 1/8 = 0.125 -> 0.13 (ROUND_HALF_UP, exact TS vs PY ComplexityAnalysis parity)
  const nodes8 = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}` }));
  const bound8 = makeModel('Boundary8_OutDeg', nodes8, [{ id: 'r1', source: 'n0', target: 'n1', type: 'CALLS' }]);
  const ts8 = Objective2AnalysisEngine.analyzeArchitecture(bound8, 'p6-b8').complexity;
  const py8 = runPyComplexity(bound8).complexity;
  assert.strictEqual(ts8.node_count, 8);
  assert.strictEqual(ts8.edge_count, 1);
  assert.strictEqual(ts8.average_out_degree, 0.13);
  assert.strictEqual(ts8.average_total_degree, 0.25);
  assert.strictEqual(ts8.average_degree, 0.25);
  assert.strictEqual(ts8.average_out_degree, py8.average_out_degree);
  assert.strictEqual(ts8.average_total_degree, py8.average_total_degree);
  assert.strictEqual(ts8.average_degree, py8.average_degree);
  console.log(
    `[PASS] Boundary B (V=8, E_dir=1 -> 1/8=0.125): TS/PY avgOut=${ts8.average_out_degree}/${py8.average_out_degree}, avgTotal=${ts8.average_total_degree}/${py8.average_total_degree}`
  );

  // Decision Engine explanations check
  const explanations = Objective4DecisionEngine.getMetricExplanations();
  assert.ok(explanations.average_degree.includes('2 * E_dir / V'));
  assert.ok(explanations.average_out_degree.includes('E_dir / V'));
  assert.ok(explanations.cycle_rank.includes('E_undir - V + P') && explanations.cycle_rank.includes('Topological Cycle Rank'));
  console.log('[PASS] Objective4DecisionEngine metric explanations verified.');
  console.log('\nALL PHASE 6 COMPLEXITY & DEGREE TERMINOLOGY TESTS PASSED!');
}

main();
