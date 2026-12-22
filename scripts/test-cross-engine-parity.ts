import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { GraphProjectionService } from '../src/engine/graphProjectionService';
import { Objective2AnalysisEngine } from '../src/engine/objective2AnalysisEngine';
import { ChangeSimulatorEngine, SimulationValidationError } from '../src/engine/changeSimulatorEngine';
import { roundHalfUp } from '../src/engine/unifiedRiskEngine';
import type { ArchitectureEntity, ArchitectureModel, ArchitectureRelationship, ProposedChange } from '../src/types/architecture';

const PYTHON_BIN = path.join(process.cwd(), 'objective2', 'backend', '.venv', 'Scripts', 'python.exe');
const PYTHON_BACKEND_DIR = path.join(process.cwd(), 'objective2', 'backend');

const PYTHON_RUNNER = `
import json, sys
from app.models.schemas import ArchitectureModel
from app.services.pipeline_service import AnalysisPipeline
from app.services.simulation_service import SimulationService

with open(sys.argv[1], "r", encoding="utf-8") as f:
    payload = json.load(f)

model = ArchitectureModel(**payload)
res = AnalysisPipeline.execute_analysis(model, project_id=model.systemName)
risk_score = SimulationService.calculate_deterministic_risk_score(res)

# Also verify P0-1 / P1-5 confidence, type & provenance preservation on relationships
rel_contracts = [
    {
        "id": r.id,
        "type": r.type,
        "confidence": r.confidence,
        "confidence_label": r.confidence_label,
        "confidence_score": r.confidence_score,
        "extractionMethod": r.extractionMethod,
        "ev_file": r.sourceEvidence.file if r.sourceEvidence else None,
        "ev_lineRange": r.sourceEvidence.lineRange if r.sourceEvidence else None,
        "ev_confidence": r.sourceEvidence.confidence if r.sourceEvidence else None,
        "ev_label": r.sourceEvidence.confidence_label if r.sourceEvidence else None,
        "ev_score": r.sourceEvidence.confidence_score if r.sourceEvidence else None,
    }
    for r in model.relationships
]

out = res.model_dump()
out["structural_risk_score"] = risk_score
out["rel_contracts"] = rel_contracts
print(json.dumps(out))
`;

function runPythonAnalysis(model: ArchitectureModel): any {
  const tmpFile = path.join(os.tmpdir(), `traceiq_parity_${Date.now()}_${Math.random().toString(36).slice(2)}.json`);
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(model), 'utf-8');
    const stdout = execFileSync(PYTHON_BIN, ['-c', PYTHON_RUNNER, tmpFile], {
      env: { ...process.env, PYTHONPATH: PYTHON_BACKEND_DIR },
      maxBuffer: 50 * 1024 * 1024,
    });
    return JSON.parse(stdout.toString('utf-8'));
  } finally {
    if (fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  }
}

function approxEq(a: number, b: number, tol: number): boolean {
  return Math.abs(a - b) <= tol;
}

function makeEntity(id: string, type: ArchitectureEntity['type'] = 'Service', name?: string): ArchitectureEntity {
  return {
    id,
    name: name || id,
    type,
    technology: type === 'Database' ? 'MySQL' : 'Java',
    source: 'Detected',
  };
}

function makeRel(
  id: string,
  source: string,
  target: string,
  type: ArchitectureRelationship['type'] = 'CALLS',
  confidence: ArchitectureRelationship['confidence'] = 'HIGH',
): ArchitectureRelationship {
  return {
    id,
    source,
    target,
    type,
    confidence,
    extractionMethod: 'parity_test',
    sourceEvidence: {
      file: 'Test.java',
      line: 10,
      lineRange: '10-12',
      confidence,
      extractionMethod: 'parity_test',
    },
  };
}

function compareEngines(label: string, model: ArchitectureModel) {
  const tsRes = Objective2AnalysisEngine.analyzeArchitecture(model, model.systemName);
  const tsRiskScore = Objective2AnalysisEngine.calculateDeterministicRiskScore(tsRes);
  const pyOut = runPythonAnalysis(model);

  const mismatches: string[] = [];

  const checkEq = (field: string, tsVal: any, pyVal: any) => {
    if (tsVal !== pyVal) {
      mismatches.push(`${field}: TS=${JSON.stringify(tsVal)} vs PY=${JSON.stringify(pyVal)}`);
    }
  };
  const checkApprox = (field: string, tsVal: number, pyVal: number, tol: number) => {
    if (!approxEq(tsVal, pyVal, tol)) {
      mismatches.push(`${field}: TS=${tsVal} vs PY=${pyVal} (tol=${tol})`);
    }
  };

  // 1. P0-1 / P1-5 Relationship type, confidence, & provenance contract check on round-tripped relationships
  const pyRelMap = new Map<string, any>(pyOut.rel_contracts.map((r: any) => [r.id, r]));
  for (const r of model.relationships) {
    const pyR = pyRelMap.get(r.id);
    if (!pyR) {
      mismatches.push(`Missing relationship in Python schema parse: ${r.id}`);
      continue;
    }
    checkEq(`rel[${r.id}].type`, r.type, pyR.type);
    if (r.extractionMethod) {
      checkEq(`rel[${r.id}].extractionMethod`, r.extractionMethod, pyR.extractionMethod);
    }
    if (r.sourceEvidence?.lineRange) {
      checkEq(`rel[${r.id}].ev_lineRange`, r.sourceEvidence.lineRange, pyR.ev_lineRange);
    }
    if (typeof r.confidence === 'string') {
      if (pyR.confidence_label !== r.confidence || pyR.confidence_score !== null) {
        mismatches.push(`Confidence label mismatch on ${r.id}: TS=${r.confidence}, PY=${JSON.stringify(pyR)}`);
      }
    } else if (typeof r.confidence === 'number') {
      if (!approxEq(pyR.confidence_score, r.confidence, 1e-6) || pyR.confidence_label !== null) {
        mismatches.push(`Confidence score mismatch on ${r.id}: TS=${r.confidence}, PY=${JSON.stringify(pyR)}`);
      }
    }
  }

  // 2. Complexity, Cycle Rank & Projection counts parity
  const tsC = tsRes.complexity;
  const pyC = pyOut.complexity;
  checkEq('complexity.node_count', tsC.node_count, pyC.node_count);
  checkEq('complexity.edge_count', tsC.edge_count, pyC.edge_count);
  checkEq('complexity.undirected_edge_count', tsC.undirected_edge_count, pyC.undirected_edge_count);
  checkEq('complexity.cycle_rank', tsC.cycle_rank, pyC.cycle_rank);
  checkEq('complexity.formula_explanation', tsC.formula_explanation, pyC.formula_explanation);
  checkEq('complexity.unique_dependency_pairs_count', tsC.unique_dependency_pairs_count, pyC.unique_dependency_pairs_count);
  checkEq('complexity.dependency_relationships_count', tsC.dependency_relationships_count, pyC.dependency_relationships_count);
  checkEq('complexity.total_relationships_count', tsC.total_relationships_count, pyC.total_relationships_count);
  checkEq('complexity.cyclomatic_complexity', tsC.cyclomatic_complexity, pyC.cyclomatic_complexity);
  checkEq('complexity.scc_count', tsC.scc_count, pyC.scc_count);
  checkEq('complexity.weakly_connected_components', tsC.weakly_connected_components, pyC.weakly_connected_components);
  checkEq('complexity.max_dependency_depth', tsC.max_dependency_depth, pyC.max_dependency_depth);
  checkEq('complexity.cycles_count', tsC.cycles_count, pyC.cycles_count);
  checkEq('complexity.complexity_rating', tsC.complexity_rating, pyC.complexity_rating);
  checkApprox('complexity.density', tsC.density, pyC.density, 1e-4);
  checkEq('complexity.average_degree', tsC.average_degree, pyC.average_degree);
  checkEq('complexity.average_total_degree', tsC.average_total_degree, pyC.average_total_degree);
  checkEq('complexity.average_out_degree', tsC.average_out_degree, pyC.average_out_degree);
  checkEq('complexity.average_degree_matches_total', tsC.average_degree, tsC.average_total_degree);
  checkEq('complexity.simple_cycles', JSON.stringify(tsC.simple_cycles), JSON.stringify(pyC.simple_cycles));

  // Verify Cycle Rank identity E_undir - V + P on undirected projection
  const expectedCycleRank = tsC.node_count > 0 ? Math.max(0, (tsC.undirected_edge_count || 0) - tsC.node_count + tsC.weakly_connected_components) : 0;
  checkEq('complexity.cycle_rank_identity', tsC.cycle_rank, expectedCycleRank);

  // 3. Per-component metrics parity (including direct_callers set & max_dependency_depth)
  for (const [cid, tsM] of Object.entries(tsRes.component_metrics)) {
    const pyM = pyOut.component_metrics[cid];
    if (!pyM) {
      mismatches.push(`Missing component_metrics for ${cid} in Python`);
      continue;
    }
    checkEq(`metrics[${cid}].in_degree`, tsM.in_degree, pyM.in_degree);
    checkEq(`metrics[${cid}].out_degree`, tsM.out_degree, pyM.out_degree);
    checkEq(`metrics[${cid}].direct_callers_count`, tsM.direct_callers_count, pyM.direct_callers_count);
    checkEq(
      `metrics[${cid}].direct_callers`,
      JSON.stringify([...tsM.direct_callers].sort()),
      JSON.stringify([...pyM.direct_callers].sort()),
    );
    checkEq(`metrics[${cid}].incoming_relationship_count`, tsM.incoming_relationship_count, pyM.incoming_relationship_count);
    checkEq(`metrics[${cid}].outgoing_relationship_count`, tsM.outgoing_relationship_count, pyM.outgoing_relationship_count);
    checkEq(`metrics[${cid}].upstream_callers_count`, tsM.upstream_callers_count, pyM.upstream_callers_count);
    checkEq(`metrics[${cid}].downstream_dependents_count`, tsM.downstream_dependents_count, pyM.downstream_dependents_count);
    checkEq(`metrics[${cid}].max_dependency_depth`, tsM.max_dependency_depth, pyM.max_dependency_depth);
    checkEq(`metrics[${cid}].max_propagation_depth`, tsM.max_propagation_depth, pyM.max_propagation_depth);
    checkApprox(`metrics[${cid}].betweenness_centrality`, tsM.betweenness_centrality, pyM.betweenness_centrality, 1e-3);
    checkApprox(`metrics[${cid}].pagerank`, tsM.pagerank, pyM.pagerank, 1e-3);
  }

  // 3b. Critical components parity
  const pyCritMap = new Map<string, any>(pyOut.critical_components.map((c: any) => [c.component_id, c]));
  checkEq('critical_components.length', tsRes.critical_components.length, pyOut.critical_components.length);
  for (const tsCrit of tsRes.critical_components) {
    const pyCrit = pyCritMap.get(tsCrit.component_id);
    if (!pyCrit) {
      mismatches.push(`Missing critical_component ${tsCrit.component_id} in Python`);
      continue;
    }
    checkApprox(`critical[${tsCrit.component_id}].criticality_score`, tsCrit.criticality_score, pyCrit.criticality_score, 1e-2);
    checkEq(`critical[${tsCrit.component_id}].criticality_level`, tsCrit.criticality_level, pyCrit.criticality_level);
  }

  // 4. SPOF parity (including 3-way classification, eligibility, & severed_paths)
  const pySpofMap = new Map<string, any>(pyOut.spofs.map((s: any) => [s.component_id, s]));
  for (const tsS of tsRes.spofs) {
    const pyS = pySpofMap.get(tsS.component_id);
    if (!pyS) {
      mismatches.push(`Missing SPOF entry for ${tsS.component_id} in Python`);
      continue;
    }
    checkEq(`spof[${tsS.component_id}].component_category`, tsS.component_category, pyS.component_category);
    checkEq(`spof[${tsS.component_id}].operational_spof_eligible`, tsS.operational_spof_eligible, pyS.operational_spof_eligible);
    checkEq(`spof[${tsS.component_id}].spof_classification`, tsS.spof_classification, pyS.spof_classification);
    checkEq(`spof[${tsS.component_id}].is_structural_articulation_point`, tsS.is_structural_articulation_point, pyS.is_structural_articulation_point);
    checkEq(`spof[${tsS.component_id}].is_dependency_critical`, tsS.is_dependency_critical, pyS.is_dependency_critical);
    checkEq(`spof[${tsS.component_id}].is_operational_spof_candidate`, tsS.is_operational_spof_candidate, pyS.is_operational_spof_candidate);
    checkEq(`spof[${tsS.component_id}].is_spof`, tsS.is_spof, pyS.is_spof);
    checkEq(`spof[${tsS.component_id}].spof_type`, tsS.spof_type, pyS.spof_type);
    checkEq(`spof[${tsS.component_id}].affected_components_count`, tsS.affected_components_count, pyS.affected_components_count);
    checkEq(`spof[${tsS.component_id}].disconnected_paths_count`, tsS.disconnected_paths_count, pyS.disconnected_paths_count);
    checkEq(`spof[${tsS.component_id}].distinct_direct_callers_count`, tsS.distinct_direct_callers_count, pyS.distinct_direct_callers_count);
    checkEq(`spof[${tsS.component_id}].incoming_relationship_count`, tsS.incoming_relationship_count, pyS.incoming_relationship_count);
    checkEq(`spof[${tsS.component_id}].severity`, tsS.severity, pyS.severity);
    checkEq(
      `spof[${tsS.component_id}].severed_components`,
      JSON.stringify([...tsS.severed_components].sort()),
      JSON.stringify([...pyS.severed_components].sort()),
    );
    checkEq(
      `spof[${tsS.component_id}].severed_paths_count`,
      tsS.severed_paths.length,
      (pyS.severed_paths || []).length,
    );
  }

  // 5. High-risk dependencies pair-level parity (including supporting_evidence)
  const pyDepMap = new Map<string, any>(
    pyOut.high_risk_dependencies.map((d: any) => [`${d.source_id}->${d.target_id}`, d]),
  );
  checkEq('high_risk_dependencies.length', tsRes.high_risk_dependencies.length, pyOut.high_risk_dependencies.length);
  for (const tsD of tsRes.high_risk_dependencies) {
    const key = `${tsD.source_id}->${tsD.target_id}`;
    const pyD = pyDepMap.get(key);
    if (!pyD) {
      mismatches.push(`Missing high_risk_dependency ${key} in Python`);
      continue;
    }
    checkEq(`dep[${key}].risk_level`, tsD.risk_level, pyD.risk_level);
    checkApprox(`dep[${key}].risk_score`, tsD.risk_score, pyD.risk_score, 1e-2);
    checkEq(`dep[${key}].supporting_relationship_count`, tsD.supporting_relationship_count, pyD.supporting_relationship_count);
    checkEq(
      `dep[${key}].supporting_relationship_types`,
      JSON.stringify([...(tsD.supporting_relationship_types || [])].sort()),
      JSON.stringify([...(pyD.supporting_relationship_types || [])].sort()),
    );
    const tsEv = [...(tsD.supporting_evidence || [])]
      .map((e) => `${e.relationship_id}:${e.type}:${e.file || ''}:${e.line || ''}:${e.confidence ?? ''}`)
      .sort();
    const pyEv = [...(pyD.supporting_evidence || [])]
      .map((e: any) => `${e.relationship_id}:${e.type}:${e.file || ''}:${e.line || ''}:${e.confidence ?? ''}`)
      .sort();
    checkEq(`dep[${key}].supporting_evidence`, JSON.stringify(tsEv), JSON.stringify(pyEv));
  }

  // 6. Canonical 7-dimension unified structural risk & component risk parity
  // Canonical composite scores and normalized 2-decimal dimension weighted scores must match identically.
  checkEq('structural_risk_score', tsRiskScore, pyOut.structural_risk_score);

  if (tsRes.system_risk && pyOut.system_risk) {
    const tsR = tsRes.system_risk;
    const pyR = pyOut.system_risk;
    checkEq('system_risk.score', tsR.score, pyR.score);
    checkEq('system_risk.risk_level', tsR.risk_level, pyR.risk_level);
    checkEq('system_risk.assessment_status', tsR.assessment_status, pyR.assessment_status);
    checkApprox('system_risk.evidence_completeness', tsR.evidence_completeness, pyR.evidence_completeness, 0.01);
    checkEq(
      'system_risk.missing_signals',
      JSON.stringify([...(tsR.missing_signals || [])].sort()),
      JSON.stringify([...(pyR.missing_signals || [])].sort()),
    );
    checkEq('system_risk.dimensions.length', tsR.dimensions.length, pyR.dimensions.length);

    const pyDimMap = new Map<string, any>(pyR.dimensions.map((d: any) => [d.key, d]));
    for (const tsD of tsR.dimensions) {
      const pyD = pyDimMap.get(tsD.key);
      if (!pyD) {
        mismatches.push(`Missing system_risk dimension ${tsD.key} in Python`);
        continue;
      }
      checkEq(`dim[${tsD.key}].weight`, tsD.weight, pyD.weight);
      checkEq(`dim[${tsD.key}].formula`, tsD.formula, pyD.formula);
      checkApprox(`dim[${tsD.key}].normalized_score`, tsD.normalized_score, pyD.normalized_score, 0.005);
      checkEq(`dim[${tsD.key}].weighted_score`, tsD.weighted_score, pyD.weighted_score);
      checkEq(`dim[${tsD.key}].severity`, tsD.severity, pyD.severity);
    }

    const tsFindingMap = new Map<string, any>((tsR.findings || []).map((f) => [f.id, f]));
    const pyFindingMap = new Map<string, any>((pyR.findings || []).map((f: any) => [f.id, f]));
    checkEq('system_risk.findings.length', tsFindingMap.size, pyFindingMap.size);
    for (const [fid, tsF] of tsFindingMap.entries()) {
      const pyF = pyFindingMap.get(fid);
      if (!pyF) {
        mismatches.push(`Missing system_risk finding ${fid} in Python`);
        continue;
      }
      checkEq(`finding[${fid}].dimension`, tsF.dimension, pyF.dimension);
      checkEq(`finding[${fid}].severity`, tsF.severity, pyF.severity);
      checkEq(`finding[${fid}].component_id`, tsF.component_id ?? null, pyF.component_id ?? null);
      checkEq(`finding[${fid}].risk_contribution`, tsF.risk_contribution ?? null, pyF.risk_contribution ?? null);
      checkEq(`finding[${fid}].confidence`, tsF.confidence ?? null, pyF.confidence ?? null);
      checkApprox(
        `finding[${fid}].evidence_completeness`,
        tsF.evidence_completeness ?? 0,
        pyF.evidence_completeness ?? 0,
        0.01
      );
      checkEq(
        `finding[${fid}].supporting_relationship_ids`,
        JSON.stringify([...(tsF.supporting_relationship_ids || [])].sort()),
        JSON.stringify([...(pyF.supporting_relationship_ids || [])].sort())
      );
      const normLocs = (locs: any[]) =>
        (locs || [])
          .map((l) => `${l.relationship_id || ''}|${l.component_id || ''}|${l.file || ''}|${l.line_range || ''}|${l.extraction_method || ''}`)
          .sort();
      checkEq(
        `finding[${fid}].source_locations`,
        JSON.stringify(normLocs(tsF.source_locations)),
        JSON.stringify(normLocs(pyF.source_locations))
      );
    }

    const tsAttrs = tsR.component_attributions || {};
    const pyAttrs = pyR.component_attributions || {};
    checkEq('component_attributions.size', Object.keys(tsAttrs).length, Object.keys(pyAttrs).length);
    for (const [cid, tsA] of Object.entries(tsAttrs)) {
      const pyA = pyAttrs[cid];
      if (!pyA) {
        mismatches.push(`Missing component_attributions[${cid}] in Python`);
        continue;
      }
      checkApprox(`attr[${cid}].local_score_0_to_100`, tsA.local_score_0_to_100, pyA.local_score_0_to_100, 0.15);
      checkEq(`attr[${cid}].risk_level`, tsA.risk_level, pyA.risk_level);
      checkApprox(`attr[${cid}].evidence_completeness`, tsA.evidence_completeness, pyA.evidence_completeness, 0.01);
      checkEq(
        `attr[${cid}].finding_ids`,
        JSON.stringify([...(tsA.finding_ids || [])].sort()),
        JSON.stringify([...(pyA.finding_ids || [])].sort())
      );
    }
  } else {
    mismatches.push(`Missing system_risk object: TS=${Boolean(tsRes.system_risk)}, PY=${Boolean(pyOut.system_risk)}`);
  }

  for (const [cid, tsCR] of Object.entries(tsRes.component_risks || {})) {
    const pyCR = pyOut.component_risks?.[cid];
    if (!pyCR) {
      mismatches.push(`Missing component_risks[${cid}] in Python`);
      continue;
    }
    checkEq(`component_risks[${cid}].risk_level`, tsCR.risk_level, pyCR.risk_level);
    checkApprox(`component_risks[${cid}].risk_score`, tsCR.risk_score, pyCR.risk_score, 0.005);
  }

  return {
    label,
    passed: mismatches.length === 0,
    mismatches,
    tsC,
    pyC,
    tsRiskScore,
    pyRiskScore: pyOut.structural_risk_score,
    tsSpofCount: tsRes.spofs.filter((s) => s.is_spof).length,
    pySpofCount: pyOut.spofs.filter((s: any) => s.is_spof).length,
    tsHighRiskCount: tsRes.high_risk_dependencies.length,
    pyHighRiskCount: pyOut.high_risk_dependencies.length,
    tsRes,
    pyOut,
  };
}

function buildSpofFixtures(): Array<{ label: string; model: ArchitectureModel; assertFn: (r: any) => void }> {
  const mkModel = (name: string, entities: ArchitectureEntity[], relationships: ArchitectureRelationship[]): ArchitectureModel => ({
    systemName: name,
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
      totalEntities: entities.length,
      totalRelationships: relationships.length,
      detectedCount: entities.length,
      userProvidedCount: 0,
    },
  });

  return [
    {
      label: 'SPOF-1 Linear Chain (A -> B -> C)',
      model: mkModel('spof-1', [makeEntity('A'), makeEntity('B'), makeEntity('C')], [makeRel('r1', 'A', 'B'), makeRel('r2', 'B', 'C')]),
      assertFn: (r) => {
        const spofIds = r.tsRes.spofs.filter((s: any) => s.is_spof).map((s: any) => s.component_id);
        if (JSON.stringify(spofIds) !== JSON.stringify(['B'])) throw new Error(`Expected ['B'], got ${JSON.stringify(spofIds)}`);
      },
    },
    {
      label: 'SPOF-2a Directed Cycle (A -> B -> C -> A)',
      model: mkModel(
        'spof-2a',
        [makeEntity('A'), makeEntity('B'), makeEntity('C')],
        [makeRel('r1', 'A', 'B'), makeRel('r2', 'B', 'C'), makeRel('r3', 'C', 'A')],
      ),
      assertFn: (r) => {
        if (r.tsSpofCount !== 3 || r.tsC.cycles_count !== 1) {
          throw new Error(`Expected 3 ring SPOFs & 1 cycle, got spofs=${r.tsSpofCount}, cycles=${r.tsC.cycles_count}`);
        }
      },
    },
    {
      label: 'SPOF-2b Alternate Path Diamond (A->B->D, A->C->D)',
      model: mkModel(
        'spof-2b',
        [makeEntity('A'), makeEntity('B'), makeEntity('C'), makeEntity('D')],
        [makeRel('r1', 'A', 'B'), makeRel('r2', 'B', 'D'), makeRel('r3', 'A', 'C'), makeRel('r4', 'C', 'D')],
      ),
      assertFn: (r) => {
        const b = r.tsRes.spofs.find((s: any) => s.component_id === 'B');
        const c = r.tsRes.spofs.find((s: any) => s.component_id === 'C');
        if (b.is_spof || c.is_spof) throw new Error('Expected B and C not to be SPOFs when alternate path exists');
      },
    },
    {
      label: 'SPOF-3 Shared DB (Svc1,Svc2,Svc3 -> DB)',
      model: mkModel(
        'spof-3',
        [makeEntity('Svc1'), makeEntity('Svc2'), makeEntity('Svc3'), makeEntity('DB', 'Database')],
        [makeRel('r1', 'Svc1', 'DB', 'QUERIES'), makeRel('r2', 'Svc2', 'DB', 'QUERIES'), makeRel('r3', 'Svc3', 'DB', 'QUERIES')],
      ),
      assertFn: (r) => {
        const db = r.tsRes.spofs.find((s: any) => s.component_id === 'DB');
        if (!db.is_spof || db.spof_type !== 'SHARED_DATASTORE' || db.distinct_direct_callers_count !== 3) {
          throw new Error(`Unexpected DB SPOF result: ${JSON.stringify(db)}`);
        }
      },
    },
    {
      label: 'SPOF-4 Parallel Edges Single Caller (Svc1 --USES+CALLS--> Repo)',
      model: mkModel(
        'spof-4',
        [makeEntity('Svc1'), makeEntity('Repo', 'Database')],
        [makeRel('r1', 'Svc1', 'Repo', 'USES', 'HIGH'), makeRel('r2', 'Svc1', 'Repo', 'CALLS', 0.85)],
      ),
      assertFn: (r) => {
        const repoSpof = r.tsRes.spofs.find((s: any) => s.component_id === 'Repo');
        const repoM = r.tsRes.component_metrics['Repo'];
        if (
          repoSpof.is_spof ||
          repoM.direct_callers_count !== 1 ||
          repoM.incoming_relationship_count !== 2 ||
          r.tsC.edge_count !== 1 ||
          r.tsC.undirected_edge_count !== 1 ||
          r.tsC.average_total_degree !== 1.0 ||
          r.tsC.average_out_degree !== 0.5
        ) {
          throw new Error(`Parallel single caller falsely flagged or miscounted: spof=${repoSpof.is_spof}, metrics=${JSON.stringify(repoM)}, comp=${JSON.stringify(r.tsC)}`);
        }
      },
    },
    {
      label: 'SPOF-5 Two Distinct Callers One Target (Svc1,Svc2 -> Target)',
      model: mkModel(
        'spof-5',
        [makeEntity('Svc1'), makeEntity('Svc2'), makeEntity('Target')],
        [makeRel('r1', 'Svc1', 'Target', 'CALLS'), makeRel('r2', 'Svc2', 'Target', 'CALLS')],
      ),
      assertFn: (r) => {
        const t = r.tsRes.spofs.find((s: any) => s.component_id === 'Target');
        if (!t.is_spof || t.distinct_direct_callers_count !== 2) {
          throw new Error(`Expected Target SPOF with 2 distinct callers: ${JSON.stringify(t)}`);
        }
      },
    },
    {
      label: 'SPOF-6 Disconnected Components (A->B->C and D->E)',
      model: mkModel(
        'spof-6',
        [makeEntity('A'), makeEntity('B'), makeEntity('C'), makeEntity('D'), makeEntity('E')],
        [makeRel('r1', 'A', 'B'), makeRel('r2', 'B', 'C'), makeRel('r3', 'D', 'E')],
      ),
      assertFn: (r) => {
        if (r.tsC.weakly_connected_components !== 2) throw new Error(`Expected WCC=2, got ${r.tsC.weakly_connected_components}`);
      },
    },
    {
      label: 'SPOF-7 API Exposure Edges Excluded (Ctrl --EXPOSES--> EP1,EP2)',
      model: mkModel(
        'spof-7',
        [makeEntity('Ctrl'), makeEntity('Svc'), makeEntity('EP1', 'API'), makeEntity('EP2', 'API')],
        [makeRel('r1', 'Ctrl', 'EP1', 'EXPOSES'), makeRel('r2', 'Ctrl', 'EP2', 'EXPOSES'), makeRel('r3', 'Ctrl', 'Svc', 'CALLS')],
      ),
      assertFn: (r) => {
        if (r.tsC.edge_count !== 1 || r.tsSpofCount !== 0 || r.tsC.cycle_rank !== 0) {
          throw new Error(`Expected 1 dep edge, 0 SPOFs & cycle_rank=0, got edges=${r.tsC.edge_count}, spofs=${r.tsSpofCount}, rank=${r.tsC.cycle_rank}`);
        }
      },
    },
    {
      label: 'SPOF-8 Isolated Vertices Cycle Rank = 0 (E=0, V=4, P=4)',
      model: mkModel(
        'spof-8',
        [makeEntity('N1'), makeEntity('N2'), makeEntity('N3'), makeEntity('N4')],
        [],
      ),
      assertFn: (r) => {
        if (r.tsC.cycle_rank !== 0 || r.tsC.undirected_edge_count !== 0 || r.tsC.weakly_connected_components !== 4) {
          throw new Error(`Expected isolated graph cycle_rank=0, got rank=${r.tsC.cycle_rank}, wcc=${r.tsC.weakly_connected_components}`);
        }
      },
    },
    {
      label: 'SPOF-9 Reciprocal Dependency / Bidirectional 2-Cycle (A <-> B -> E_dir=2, E_undir=1, CycleRank=0)',
      model: mkModel(
        'spof-9',
        [makeEntity('A'), makeEntity('B')],
        [makeRel('r1', 'A', 'B'), makeRel('r2', 'B', 'A')],
      ),
      assertFn: (r) => {
        if (
          r.tsC.edge_count !== 2 ||
          r.tsC.undirected_edge_count !== 1 ||
          r.tsC.cycle_rank !== 0 ||
          r.tsC.cycles_count !== 1 ||
          r.tsC.average_total_degree !== 2.0 ||
          r.tsC.average_out_degree !== 1.0
        ) {
          throw new Error(`Expected E_dir=2, E_undir=1, rank=0, cycles=1, totDeg=2, outDeg=1; got comp=${JSON.stringify(r.tsC)}`);
        }
      },
    },
    {
      label: 'DEG-A Boundary Total Degree 0.125->0.13 (V=16, E_dir=1)',
      model: mkModel(
        'deg-a-16',
        Array.from({ length: 16 }, (_, i) => makeEntity(`N${i}`)),
        [makeRel('r1', 'N0', 'N1', 'CALLS')],
      ),
      assertFn: (r) => {
        if (r.tsC.average_total_degree !== 0.13 || r.tsC.average_degree !== 0.13 || r.tsC.average_out_degree !== 0.06) {
          throw new Error(`DEG-A expected 0.13/0.13/0.06, got ${JSON.stringify(r.tsC)}`);
        }
      },
    },
    {
      label: 'DEG-B Boundary Out-Degree 0.125->0.13 (V=8, E_dir=1)',
      model: mkModel(
        'deg-b-8',
        Array.from({ length: 8 }, (_, i) => makeEntity(`N${i}`)),
        [makeRel('r1', 'N0', 'N1', 'CALLS')],
      ),
      assertFn: (r) => {
        if (r.tsC.average_out_degree !== 0.13 || r.tsC.average_total_degree !== 0.25 || r.tsC.average_degree !== 0.25) {
          throw new Error(`DEG-B expected 0.13/0.25/0.25, got ${JSON.stringify(r.tsC)}`);
        }
      },
    },
    {
      label: 'SPOF-10 Runtime Services vs Code Artifact Eligibility (DTO/Types)',
      model: mkModel(
        'spof-10',
        [
          makeEntity('Svc1', 'Service'),
          makeEntity('Svc2', 'Service'),
          { id: 'TypesMod', name: 'Types', type: 'Module', technology: 'TypeScript Type Definitions', source: 'Detected', metadata: { filePath: 'src/types.ts', role: 'source_module' } },
          { id: 'AppDB', name: 'AppDB', type: 'Database', technology: 'PostgreSQL', source: 'Detected' },
        ],
        [
          makeRel('r1', 'Svc1', 'TypesMod', 'USES'),
          makeRel('r2', 'Svc2', 'TypesMod', 'USES'),
          makeRel('r3', 'Svc1', 'AppDB', 'QUERIES'),
          makeRel('r4', 'Svc2', 'AppDB', 'QUERIES'),
        ],
      ),
      assertFn: (r) => {
        const typesSpof = r.tsRes.spofs.find((s: any) => s.component_id === 'TypesMod');
        const dbSpof = r.tsRes.spofs.find((s: any) => s.component_id === 'AppDB');
        if (
          typesSpof.is_spof !== false ||
          typesSpof.spof_classification !== 'DEPENDENCY_CRITICAL_ARTIFACT' ||
          dbSpof.is_spof !== true ||
          dbSpof.spof_classification !== 'OPERATIONAL_SPOF_CANDIDATE'
        ) {
          throw new Error(`Artifact vs runtime SPOF classification failed: types=${JSON.stringify(typesSpof)}, db=${JSON.stringify(dbSpof)}`);
        }
      },
    },
  ];
}

async function main() {
  const results: any[] = [];

  // 1. Run synthetic SPOF & Confidence contract parity fixtures
  for (const fx of buildSpofFixtures()) {
    const res = compareEngines(fx.label, fx.model);
    fx.assertFn(res);
    results.push(res);
    if (!res.passed) {
      console.error(`\n[FAIL] ${fx.label}:\n  ` + res.mismatches.join('\n  '));
    } else {
      console.log(`[PASS] ${fx.label} (TS Risk=${res.tsRiskScore}, PY Risk=${res.pyRiskScore})`);
    }
  }

  // 2. Run real repository parity checks
  const realRepos = [
    { name: 'CurdJavaDemo', zip: path.join(process.cwd(), 'testing files', 'CurdJavaDemo.zip') },
    { name: 'microservices-demo', zip: path.join(process.cwd(), 'testing files', 'microservices-demo-main.zip') },
    { name: 'startupsense', zip: path.join(process.cwd(), 'testing files', 'startupsense-main.zip') },
  ];

  for (const repo of realRepos) {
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
    const proj = GraphProjectionService.projectRelationships(model.relationships);
    const res = compareEngines(`RealRepo: ${repo.name}`, model);
    results.push(res);

    console.log(
      `\n[REPO] ${repo.name}: entities=${model.entities.length}, totalRels=${model.relationships.length}, depRels=${proj.summary.dependencyCount}, uniqueDirPairs=${res.tsC.edge_count}, undirEdges=${res.tsC.undirected_edge_count}, cycleRank=${res.tsC.cycle_rank}, SPOFs(Op/TS/PY)=${res.tsSpofCount}/${res.pySpofCount}, HighRiskDeps(TS/PY)=${res.tsHighRiskCount}/${res.pyHighRiskCount}, RiskScore(TS/PY)=${res.tsRiskScore}/${res.pyRiskScore}`,
    );

    if (repo.name === 'CurdJavaDemo') {
      const apis = model.entities.filter((e) => e.type === 'API');
      const relSummary = model.relationships.map((r) => `${r.source}-[${r.type}]->${r.target}`);
      const spofSummary = res.tsRes.spofs
        .filter((s: any) => s.is_dependency_critical || s.is_structural_articulation_point || s.is_spof)
        .map((s: any) => ({
          id: s.component_id,
          cat: s.component_category,
          cls: s.spof_classification,
          opSpof: s.is_spof,
          distinctCallers: s.distinct_direct_callers_count,
        }));
      console.log(`  CurdJavaDemo Canonical API Count: ${apis.length}`, apis.map((a) => a.id));
      console.log('  CurdJavaDemo Relationships:', JSON.stringify(relSummary));
      console.log('  CurdJavaDemo SPOF Breakdown:', JSON.stringify(spofSummary));
      if (apis.length !== 7) {
        res.mismatches.push(`Expected 7 canonical API entities in CurdJavaDemo, got ${apis.length}`);
        res.passed = false;
      }
      const hasCtrlUsesSvc = model.relationships.some(
        (r) => r.source === 'studentcontroller' && r.target === 'studentservice' && r.type === 'USES',
      );
      const hasCtrlCallsSvc = model.relationships.some(
        (r) => r.source === 'studentcontroller' && r.target === 'studentservice' && r.type === 'CALLS',
      );
      const hasRepoRefStudent = model.relationships.some(
        (r) => r.source === 'studentrepo' && r.target === 'student' && r.type === 'REFERENCES_TYPE',
      );
      const hasRepoCallsStudent = model.relationships.some(
        (r) => r.source === 'studentrepo' && r.target === 'student' && r.type === 'CALLS',
      );
      if (!hasCtrlUsesSvc || !hasCtrlCallsSvc || !hasRepoRefStudent || hasRepoCallsStudent) {
        res.mismatches.push(
          `CurdJavaDemo Java extraction semantics failure: ctrlUsesSvc=${hasCtrlUsesSvc}, ctrlCallsSvc=${hasCtrlCallsSvc}, repoRefStudent=${hasRepoRefStudent}, repoCallsStudent=${hasRepoCallsStudent}`,
        );
        res.passed = false;
      }
    }

    if (!res.passed) {
      console.error(`[FAIL] ${repo.name} mismatches (${res.mismatches.length}):\n  ` + res.mismatches.slice(0, 20).join('\n  '));
    }
  }

  console.log('\n=== PARITY SUMMARY TABLE ===');
  console.table(
    results.map((r) => ({
      Case: r.label,
      Status: r.passed ? 'PASS' : 'FAIL',
      Nodes: r.tsC.node_count,
      UniqueEdges: `${r.tsC.edge_count}/${r.pyC.edge_count}`,
      DepRels: `${r.tsC.dependency_relationships_count}/${r.pyC.dependency_relationships_count}`,
      CycleRank: `${r.tsC.cyclomatic_complexity}/${r.pyC.cyclomatic_complexity}`,
      Cycles: `${r.tsC.cycles_count}/${r.pyC.cycles_count}`,
      SPOFs: `${r.tsSpofCount}/${r.pySpofCount}`,
      RiskScore: `${r.tsRiskScore}/${r.pyRiskScore}`,
      Mismatches: r.mismatches.length,
    })),
  );

  const anyFailed = results.some((r) => !r.passed);
  if (anyFailed) {
    process.exit(1);
  }

  // 3. Phase 5 (P0-SIM-01) Rounding Boundary & Simulation Cross-Engine Parity Suite
  console.log('\n=== PHASE 5 ROUNDING & SIMULATION CROSS-ENGINE PARITY (TS vs PYTHON) ===');
  const ROUNDING_RUNNER = `
import json
from app.services.unified_risk_engine import round_half_up
cases = [
    (1.225, 2), (1.2249999999999999, 2), (1.2250000000000001, 2), (1.2250000000000003, 2),
    (-1.225, 2), (-1.2249999999999999, 2), (-1.2250000000000003, 2),
    (-45.05, 1), (45.04, 1), (45.05, 1), ((0.35 / 4.0) * 14.0, 2),
    (1.005, 2), (-1.005, 2), (-0.0, 2),
]
print(json.dumps([round_half_up(v, d) for v, d in cases]))
`;
  const pyRoundVals: number[] = JSON.parse(
    execFileSync(PYTHON_BIN, ['-c', ROUNDING_RUNNER], { cwd: PYTHON_BACKEND_DIR, encoding: 'utf-8' })
  );
  const tsRoundInputs: Array<[number, number]> = [
    [1.225, 2], [1.2249999999999999, 2], [1.2250000000000001, 2], [1.2250000000000003, 2],
    [-1.225, 2], [-1.2249999999999999, 2], [-1.2250000000000003, 2],
    [-45.05, 1], [45.04, 1], [45.05, 1], [(0.35 / 4.0) * 14.0, 2],
    [1.005, 2], [-1.005, 2], [-0.0, 2],
  ];
  tsRoundInputs.forEach(([v, d], idx) => {
    const tsRounded = roundHalfUp(v, d);
    if (tsRounded !== pyRoundVals[idx] || Object.is(tsRounded, -0)) {
      console.error(`[ROUND PARITY FAIL] case ${idx} (${v}, dec=${d}): TS=${tsRounded} vs PY=${pyRoundVals[idx]}`);
      process.exit(1);
    }
  });
  console.log(`[PASS] Rounding contract exact parity across all ${tsRoundInputs.length} boundary values.`);

  const PYTHON_SIM_RUNNER = `
import json, sys
from app.models.schemas import ArchitectureModel
from app.services.simulation_service import SimulationService, SimulationValidationError

with open(sys.argv[1], "r", encoding="utf-8") as f:
    payload = json.load(f)

model = ArchitectureModel(**payload["model"])
changes = payload["changes"]
project_id = payload.get("project_id", "sim-parity")
try:
    res = SimulationService.simulate_change(model, changes, project_id=project_id)
    print(json.dumps({"status": "ok", "result": res.model_dump()}, default=str))
except SimulationValidationError as exc:
    print(json.dumps({"status": "validation_error", "error": str(exc)}))
`;

  function runPySimulation(model: ArchitectureModel, changes: any[], projectId: string): any {
    const tmpFile = path.join(os.tmpdir(), `traceiq_sim_parity_${process.pid}_${Date.now()}.json`);
    fs.writeFileSync(tmpFile, JSON.stringify({ model, changes, project_id: projectId }), 'utf-8');
    try {
      const stdout = execFileSync(PYTHON_BIN, ['-c', PYTHON_SIM_RUNNER, tmpFile], {
        cwd: PYTHON_BACKEND_DIR,
        encoding: 'utf-8',
        maxBuffer: 20 * 1024 * 1024,
      });
      return JSON.parse(stdout);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  }

  const simEntities: ArchitectureEntity[] = [
    { id: 'api-gw', name: 'API Gateway', type: 'API', technology: 'Kong', source: 'Detected' },
    { id: 'order-svc', name: 'Order Service', type: 'Service', technology: 'Node.js', source: 'Detected' },
    { id: 'payment-svc', name: 'Payment Service', type: 'Service', technology: 'Python', source: 'Detected' },
    { id: 'payment-db', name: 'Payment DB', type: 'Database', technology: 'PostgreSQL', source: 'Detected' },
  ];
  const simRels: ArchitectureRelationship[] = [
    makeRel('r1', 'api-gw', 'order-svc', 'CALLS'),
    makeRel('r2', 'order-svc', 'payment-svc', 'CALLS'),
    makeRel('r3', 'payment-svc', 'payment-db', 'QUERIES'),
  ];
  const simModel: ArchitectureModel = {
    systemName: 'SimParityCore',
    version: '1.0.0',
    extractedAt: '2026-12-13T00:00:00Z',
    inputType: 'blueprint',
    entities: simEntities,
    relationships: simRels,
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

  const simScenarios: Array<{ name: string; changes: any[]; expectError?: boolean }> = [
    { name: 'Sim_Empty_NoOp', changes: [] },
    {
      name: 'Sim_Single_RemoveDep',
      changes: [{ action: 'remove_dependency', relationship_id: 'r2' }],
    },
    {
      name: 'Sim_MultiStep_DeterministicIDs_Cycle',
      changes: [
        { action: 'add_component', component: { name: 'Audit Service', type: 'Service', technology: 'Go' } },
        { action: 'add_dependency', relationship: { source: 'payment-svc', target: 'order-svc', type: 'CALLS', protocol: 'gRPC' } },
        { action: 'add_dependency', relationship: { source: 'order-svc', target: 'payment-db', type: 'QUERIES', protocol: 'TCP' } },
      ],
    },
    {
      name: 'Sim_Opposing_AddThenRemove',
      changes: [
        { action: 'add_dependency', relationship: { id: 'r-opp', source: 'payment-svc', target: 'api-gw', type: 'CALLS' } },
        { action: 'remove_dependency', relationship_id: 'r-opp' },
      ],
    },
    {
      name: 'Sim_RemoveTarget_BrokenContract',
      changes: [{ action: 'remove_component', component_id: 'payment-db' }],
    },
    {
      name: 'Sim_RemoveTarget_ThenDecoupleAndRemoveCaller',
      changes: [
        { action: 'remove_component', component_id: 'payment-db' },
        { action: 'remove_dependency', relationship_id: 'r2' },
        { action: 'remove_component', component_id: 'payment-svc' },
      ],
    },
    {
      name: 'Sim_OrderA_ExtAndCycle',
      changes: [
        { action: 'add_component', component: { id: 'ext-auth', name: 'Ext Auth', type: 'External System' } },
        { action: 'add_dependency', relationship: { id: 'r-ext', source: 'order-svc', target: 'ext-auth', type: 'CONNECTS_TO' } },
        { action: 'add_dependency', relationship: { id: 'r-cyc', source: 'payment-svc', target: 'api-gw', type: 'CALLS' } },
      ],
    },
    {
      name: 'Sim_OrderB_CycleThenExt',
      changes: [
        { action: 'add_dependency', relationship: { id: 'r-cyc', source: 'payment-svc', target: 'api-gw', type: 'CALLS' } },
        { action: 'add_component', component: { id: 'ext-auth', name: 'Ext Auth', type: 'External System' } },
        { action: 'add_dependency', relationship: { id: 'r-ext', source: 'order-svc', target: 'ext-auth', type: 'CONNECTS_TO' } },
      ],
    },
    {
      name: 'Sim_NonCommutative_ValidOrder',
      changes: [
        { action: 'add_component', component: { id: 'new-svc', name: 'NewSvc', type: 'Service' } },
        { action: 'add_dependency', relationship: { id: 'r-new', source: 'order-svc', target: 'new-svc', type: 'CALLS' } },
      ],
    },
    {
      name: 'Sim_NonCommutative_ReversedInvalid',
      changes: [
        { action: 'add_dependency', relationship: { id: 'r-new', source: 'order-svc', target: 'new-svc', type: 'CALLS' } },
        { action: 'add_component', component: { id: 'new-svc', name: 'NewSvc', type: 'Service' } },
      ],
      expectError: true,
    },
    {
      name: 'Sim_Invalid_RemovedEarlierTarget',
      changes: [
        { action: 'remove_component', component_id: 'payment-db' },
        { action: 'add_dependency', relationship: { id: 'r-bad', source: 'payment-svc', target: 'payment-db', type: 'QUERIES' } },
      ],
      expectError: true,
    },
  ];

  const simRows: any[] = [];
  for (const sc of simScenarios) {
    const pyOut = runPySimulation(simModel, sc.changes, `parity-${sc.name}`);
    let tsStatus: 'ok' | 'validation_error' = 'ok';
    let tsRes: any = null;
    let tsErr = '';
    try {
      tsRes = ChangeSimulatorEngine.simulateChange(simModel, sc.changes as ProposedChange[], `parity-${sc.name}`);
    } catch (e: any) {
      tsStatus = e instanceof SimulationValidationError ? 'validation_error' : 'validation_error';
      tsErr = e.message || String(e);
    }

    const mismatches: string[] = [];
    if (sc.expectError) {
      if (tsStatus !== 'validation_error') mismatches.push(`TS expected validation_error, got ${tsStatus}`);
      if (pyOut.status !== 'validation_error') mismatches.push(`PY expected validation_error, got ${pyOut.status}`);
    } else {
      if (tsStatus !== 'ok' || pyOut.status !== 'ok') {
        mismatches.push(`Status mismatch: ts=${tsStatus}(${tsErr}), py=${pyOut.status}(${pyOut.error || ''})`);
      } else {
        const pyRes = pyOut.result;
        // Exact equality required for all normalized decimal scores and deltas (zero permissive score tolerance)
        if (tsRes.current_risk_score !== pyRes.current_risk_score) {
          mismatches.push(`current_risk_score ts=${tsRes.current_risk_score} py=${pyRes.current_risk_score}`);
        }
        if (tsRes.hypothetical_risk_score !== pyRes.hypothetical_risk_score) {
          mismatches.push(`hypothetical_risk_score ts=${tsRes.hypothetical_risk_score} py=${pyRes.hypothetical_risk_score}`);
        }
        if (tsRes.risk_delta !== pyRes.risk_delta) {
          mismatches.push(`risk_delta ts=${tsRes.risk_delta} py=${pyRes.risk_delta}`);
        }
        if (tsRes.current_severity !== pyRes.current_severity) {
          mismatches.push(`current_severity ts=${tsRes.current_severity} py=${pyRes.current_severity}`);
        }
        if (tsRes.hypothetical_severity !== pyRes.hypothetical_severity) {
          mismatches.push(`hypothetical_severity ts=${tsRes.hypothetical_severity} py=${pyRes.hypothetical_severity}`);
        }
        // Baseline 7-dimension parity
        const tsBaseDims = (tsRes.current_analysis?.system_risk?.dimensions || []).map((d: any) => ({ key: d.key, weighted_score: d.weighted_score, normalized_score: d.normalized_score }));
        const pyBaseDims = (pyRes.current_analysis?.system_risk?.dimensions || []).map((d: any) => ({ key: d.key, weighted_score: d.weighted_score, normalized_score: d.normalized_score }));
        if (JSON.stringify(tsBaseDims) !== JSON.stringify(pyBaseDims)) {
          mismatches.push(`baseline dimensions ts=${JSON.stringify(tsBaseDims)} py=${JSON.stringify(pyBaseDims)}`);
        }

        const tsStepCount = (tsRes.sequential_steps || []).length;
        const pyStepCount = (pyRes.sequential_steps || []).length;
        if (tsStepCount !== pyStepCount) {
          mismatches.push(`sequential_steps.length ts=${tsStepCount} py=${pyStepCount}`);
        } else {
          for (let i = 0; i < tsStepCount; i++) {
            const tsStep = tsRes.sequential_steps[i];
            const pyStep = pyRes.sequential_steps[i];
            if (tsStep.mutation_id !== pyStep.mutation_id) mismatches.push(`step ${i + 1} mutation_id ts=${tsStep.mutation_id} py=${pyStep.mutation_id}`);
            if (tsStep.previous_risk_score !== pyStep.previous_risk_score) {
              mismatches.push(`step ${i + 1} prev ts=${tsStep.previous_risk_score} py=${pyStep.previous_risk_score}`);
            }
            if (tsStep.current_risk_score !== pyStep.current_risk_score) {
              const tsDims = (tsStep.analysis?.system_risk?.dimensions || []).map((d: any) => `${d.key}:${d.weighted_score}`);
              const pyDims = (pyStep.analysis?.system_risk?.dimensions || []).map((d: any) => `${d.key}:${d.weighted_score}`);
              mismatches.push(`step ${i + 1} curr ts=${tsStep.current_risk_score} py=${pyStep.current_risk_score} (tsDims=[${tsDims}], pyDims=[${pyDims}])`);
            }
            if (tsStep.risk_delta !== pyStep.risk_delta) {
              mismatches.push(`step ${i + 1} delta ts=${tsStep.risk_delta} py=${pyStep.risk_delta}`);
            }
            if (tsStep.severity_change !== pyStep.severity_change) {
              mismatches.push(`step ${i + 1} severity_change ts=${tsStep.severity_change} py=${pyStep.severity_change}`);
            }
            const tsStepDims = (tsStep.analysis?.system_risk?.dimensions || []).map((d: any) => ({ key: d.key, weighted_score: d.weighted_score, normalized_score: d.normalized_score }));
            const pyStepDims = (pyStep.analysis?.system_risk?.dimensions || []).map((d: any) => ({ key: d.key, weighted_score: d.weighted_score, normalized_score: d.normalized_score }));
            if (JSON.stringify(tsStepDims) !== JSON.stringify(pyStepDims)) {
              mismatches.push(`step ${i + 1} 7-dim scores ts=${JSON.stringify(tsStepDims)} py=${JSON.stringify(pyStepDims)}`);
            }
            if (JSON.stringify(tsStep.dimension_changes) !== JSON.stringify(pyStep.dimension_changes)) {
              mismatches.push(`step ${i + 1} dimension_changes ts=${JSON.stringify(tsStep.dimension_changes)} py=${JSON.stringify(pyStep.dimension_changes)}`);
            }
            if (JSON.stringify(tsStep.snapshot_stats) !== JSON.stringify(pyStep.snapshot_stats)) {
              mismatches.push(`step ${i + 1} snapshot_stats mismatch`);
            }
            if (JSON.stringify(tsStep.caller_breakage_exposure) !== JSON.stringify(pyStep.caller_breakage_exposure)) {
              mismatches.push(`step ${i + 1} caller_breakage_exposure mismatch`);
            }
            const tsEntIds = tsStep.snapshot.entities.map((e: any) => e.id);
            const pyEntIds = pyStep.snapshot.entities.map((e: any) => e.id);
            if (JSON.stringify(tsEntIds) !== JSON.stringify(pyEntIds)) {
              mismatches.push(`step ${i + 1} snapshot entities ts=${tsEntIds} py=${pyEntIds}`);
            }
            const tsRelIds = tsStep.snapshot.relationships.map((r: any) => r.id);
            const pyRelIds = pyStep.snapshot.relationships.map((r: any) => r.id);
            if (JSON.stringify(tsRelIds) !== JSON.stringify(pyRelIds)) {
              mismatches.push(`step ${i + 1} snapshot rels ts=${tsRelIds} py=${pyRelIds}`);
            }
          }
        }
        if (JSON.stringify(tsRes.modeled_risk_ledger) !== JSON.stringify(pyRes.modeled_risk_ledger)) {
          mismatches.push(`modeled_risk_ledger TS vs PY mismatch:\n  TS=${JSON.stringify(tsRes.modeled_risk_ledger)}\n  PY=${JSON.stringify(pyRes.modeled_risk_ledger)}`);
        }
        if (JSON.stringify(tsRes.modeled_risk_ledger) !== JSON.stringify(tsRes.causal_risk_ledger)) {
          mismatches.push('TS modeled_risk_ledger !== causal_risk_ledger');
        }
        if (JSON.stringify(pyRes.modeled_risk_ledger) !== JSON.stringify(pyRes.causal_risk_ledger)) {
          mismatches.push('PY modeled_risk_ledger !== causal_risk_ledger');
        }
        const normAgg = (arr: any[]) =>
          (arr || []).map((a: any) => ({
            factor: a.factor,
            points: a.points,
            evidenceCount: a.evidenceCount ?? 0,
          }));
        if (JSON.stringify(normAgg(tsRes.aggregate_dimension_deltas)) !== JSON.stringify(normAgg(pyRes.aggregate_dimension_deltas))) {
          mismatches.push(`aggregate_dimension_deltas mismatch:\n  TS=${JSON.stringify(normAgg(tsRes.aggregate_dimension_deltas))}\n  PY=${JSON.stringify(normAgg(pyRes.aggregate_dimension_deltas))}`);
        }
        if (JSON.stringify(tsRes.broken_dependencies) !== JSON.stringify(pyRes.broken_dependencies)) {
          mismatches.push(`broken_dependencies mismatch ts=${JSON.stringify(tsRes.broken_dependencies)} py=${JSON.stringify(pyRes.broken_dependencies)}`);
        }
        if (JSON.stringify(tsRes.caller_breakage_exposure) !== JSON.stringify(pyRes.caller_breakage_exposure)) {
          mismatches.push(`caller_breakage_exposure mismatch:\n  TS=${JSON.stringify(tsRes.caller_breakage_exposure)}\n  PY=${JSON.stringify(pyRes.caller_breakage_exposure)}`);
        }
        if (JSON.stringify(tsRes.recommended_checks) !== JSON.stringify(pyRes.recommended_checks)) {
          mismatches.push(`recommended_checks mismatch ts=${JSON.stringify(tsRes.recommended_checks)} py=${JSON.stringify(pyRes.recommended_checks)}`);
        }
      }
    }

    simRows.push({
      Scenario: sc.name,
      Status: mismatches.length === 0 ? 'PASS' : 'FAIL',
      Validation: sc.expectError ? `${tsStatus}/${pyOut.status}` : 'VALID',
      Delta: sc.expectError ? 'N/A' : `${tsRes.risk_delta}/${pyOut.result.risk_delta}`,
      Steps: sc.expectError ? 0 : `${(tsRes.sequential_steps || []).length}/${(pyOut.result.sequential_steps || []).length}`,
      Mismatches: mismatches.length,
    });
    if (mismatches.length > 0) {
      console.error(`[SIM PARITY FAIL] ${sc.name}:`, mismatches);
      process.exit(1);
    }
  }
  console.table(simRows);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
