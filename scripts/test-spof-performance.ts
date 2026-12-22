import * as assert from 'assert';
import { performance } from 'perf_hooks';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import type { ArchitectureEntity, ArchitectureModel, ArchitectureRelationship } from '../src/types/architecture';

function makeEntity(id: string, name: string, type: ArchitectureEntity['type'] = 'Service'): ArchitectureEntity {
  return {
    id,
    name,
    type,
    technology: type === 'Database' ? 'MySQL' : 'Java / Spring Boot',
    source: 'Detected',
  };
}

function makeRel(
  id: string,
  source: string,
  target: string,
  type: ArchitectureRelationship['type'] = 'CALLS'
): ArchitectureRelationship {
  return {
    id,
    source,
    target,
    type,
    confidence: 'HIGH',
    resolutionStatus: 'RESOLVED_INTERNAL',
    extractionMethod: 'AST Call Analyzer',
  };
}

function makeModel(systemName: string, entities: ArchitectureEntity[], relationships: ArchitectureRelationship[]): ArchitectureModel {
  return {
    systemName,
    version: '1.0.0',
    inputType: 'codebase',
    entities,
    relationships,
    stats: {
      services: entities.filter((e) => e.type === 'Service').length,
      apis: 0,
      databases: entities.filter((e) => e.type === 'Database').length,
      modules: 0,
      libraries: 0,
      externalSystems: 0,
      totalFiles: entities.length,
    },
  };
}

function buildSkipDag(n: number): ArchitectureModel {
  const entities: ArchitectureEntity[] = [];
  for (let i = 0; i < n; i++) {
    entities.push(makeEntity(`n-${String(i).padStart(3, '0')}`, `Svc${i}`));
  }
  const relationships: ArchitectureRelationship[] = [];
  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    relationships.push(makeRel(`r-${idx++}`, entities[i].id, entities[i + 1].id));
    if (i + 3 < n) {
      relationships.push(makeRel(`r-${idx++}`, entities[i].id, entities[i + 3].id));
    }
  }
  return makeModel(`SkipDAG-${n}`, entities, relationships);
}

/**
 * Independent naive counterfactual SPOF reference matching the pre-Phase-2.2 semantics:
 * builds all reachable pairs (s, t) and tests directed path existence under G \ {v}.
 */
function naiveSeveredPairs(
  nodeIds: string[],
  outAdj: Map<string, string[]>,
  candidateV: string
): { pairs: Array<[string, string]>; samplePaths: string[][] } {
  const hasPath = (start: string, target: string, excluded?: string): boolean => {
    if (start === excluded || target === excluded) return false;
    if (start === target) return true;
    const seen = new Set<string>([start]);
    const q = [start];
    while (q.length > 0) {
      const curr = q.shift()!;
      for (const nxt of outAdj.get(curr) || []) {
        if (nxt === excluded || seen.has(nxt)) continue;
        if (nxt === target) return true;
        seen.add(nxt);
        q.push(nxt);
      }
    }
    return false;
  };

  const shortestPath = (start: string, target: string): string[] | null => {
    const seen = new Set<string>([start]);
    const q: string[][] = [[start]];
    while (q.length > 0) {
      const p = q.shift()!;
      const curr = p[p.length - 1];
      for (const nxt of outAdj.get(curr) || []) {
        if (seen.has(nxt)) continue;
        const np = [...p, nxt];
        if (nxt === target) return np;
        seen.add(nxt);
        q.push(np);
      }
    }
    return null;
  };

  const sorted = [...nodeIds].sort();
  const pairs: Array<[string, string]> = [];
  const samplePaths: string[][] = [];
  for (const s of sorted) {
    for (const t of sorted) {
      if (s === t || s === candidateV || t === candidateV) continue;
      if (hasPath(s, t) && !hasPath(s, t, candidateV)) {
        pairs.push([s, t]);
        if (samplePaths.length < 6) {
          const sp = shortestPath(s, t);
          if (sp && sp.includes(candidateV)) {
            samplePaths.push(sp);
          }
        }
      }
    }
  }
  return { pairs, samplePaths };
}

function buildAdjacency(model: ArchitectureModel): {
  outAdj: Map<string, string[]>;
  inAdj: Map<string, string[]>;
} {
  const outSet = new Map<string, Set<string>>();
  const inSet = new Map<string, Set<string>>();
  for (const e of model.entities) {
    outSet.set(e.id, new Set());
    inSet.set(e.id, new Set());
  }
  for (const r of model.relationships) {
    if (r.source === r.target) continue;
    outSet.get(r.source)?.add(r.target);
    inSet.get(r.target)?.add(r.source);
  }
  const outAdj = new Map<string, string[]>();
  const inAdj = new Map<string, string[]>();
  for (const [k, s] of outSet.entries()) outAdj.set(k, Array.from(s).sort());
  for (const [k, s] of inSet.entries()) inAdj.set(k, Array.from(s).sort());
  return { outAdj, inAdj };
}

console.log('1. Verifying exact SPOF equivalence vs naive counterfactual reference...');
const equivalenceCases: ArchitectureModel[] = [
  makeModel(
    'LinearChain',
    [makeEntity('A', 'A'), makeEntity('B', 'B'), makeEntity('C', 'C'), makeEntity('D', 'D')],
    [makeRel('r1', 'A', 'B'), makeRel('r2', 'B', 'C'), makeRel('r3', 'C', 'D')]
  ),
  makeModel(
    'CyclePlusSink',
    [
      makeEntity('A', 'A'),
      makeEntity('B', 'B'),
      makeEntity('C', 'C'),
      makeEntity('D', 'D'),
      makeEntity('DB', 'DB', 'Database'),
    ],
    [
      makeRel('r1', 'A', 'B'),
      makeRel('r2', 'B', 'C'),
      makeRel('r3', 'C', 'A'),
      makeRel('r4', 'B', 'D'),
      makeRel('r5', 'C', 'DB', 'QUERIES'),
      makeRel('r6', 'D', 'DB', 'QUERIES'),
    ]
  ),
  makeModel(
    'DiamondBypass',
    [
      makeEntity('GW', 'GW'),
      makeEntity('S1', 'S1'),
      makeEntity('S2', 'S2'),
      makeEntity('Core', 'Core'),
      makeEntity('DB', 'DB', 'Database'),
    ],
    [
      makeRel('r1', 'GW', 'S1'),
      makeRel('r2', 'GW', 'S2'),
      makeRel('r3', 'S1', 'Core'),
      makeRel('r4', 'S2', 'Core'),
      makeRel('r5', 'Core', 'DB', 'QUERIES'),
    ]
  ),
  buildSkipDag(15),
  buildSkipDag(30),
];

for (const model of equivalenceCases) {
  const analysis = Objective2AnalysisEngine.analyzeArchitecture(model, model.systemName);
  const { outAdj, inAdj } = buildAdjacency(model);
  const nodeIds = model.entities.map((e) => e.id);

  for (const spof of analysis.spofs) {
    const v = spof.component_id;
    const { pairs, samplePaths } = naiveSeveredPairs(nodeIds, outAdj, v);
    const directCallers = inAdj.get(v) || [];
    const entity = model.entities.find((e) => e.id === v)!;
    const isSharedSink =
      (entity.type === 'Database' || entity.type === 'External System' || (outAdj.get(v) || []).length === 0) &&
      directCallers.length >= 2;
    const ancestors = analysis.component_metrics[v]?.upstream_callers || [];
    const expectedCount = pairs.length + (isSharedSink ? ancestors.length : 0);

    assert.strictEqual(
      spof.disconnected_paths_count,
      expectedCount,
      `${model.systemName}/${v}: disconnected_paths_count ${spof.disconnected_paths_count} != ${expectedCount}`
    );
    if (!isSharedSink) {
      assert.deepStrictEqual(
        spof.severed_paths?.slice(0, 6) || [],
        samplePaths,
        `${model.systemName}/${v}: severed_paths mismatch`
      );
    }
  }
  console.log(`  [PASS] Equivalence verified on ${model.systemName} (N=${model.entities.length}, E=${model.relationships.length})`);
}

console.log('\n2. Running TypeScript SPOF Scalability Benchmark (N=20..120)...');
for (const n of [20, 40, 60, 80, 100, 120]) {
  const m = buildSkipDag(n);
  const e = m.relationships.length;
  const density = e / (n * (n - 1));
  const t0 = performance.now();
  const res = Objective2AnalysisEngine.analyzeArchitecture(m, `bench-${n}`);
  const dt = performance.now() - t0;
  const spofCount = res.spofs.filter((s) => s.is_spof).length;
  console.log(
    `TS_AFTER N=${n} E=${e} density=${density.toFixed(4)} time_ms=${dt.toFixed(2)} spofs=${spofCount}`
  );
}
