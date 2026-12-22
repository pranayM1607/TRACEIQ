import type {
  ArchitectureEntity,
  ArchitectureModel,
  ArchitectureRelationship,
  CallerBreakageExposure,
  ModeledRiskFactor,
  ComponentRiskAttribution,
  Objective2AnalysisResult,
  RiskAssessmentStatus,
  RiskDimensionKey,
  RiskDimensionScore,
  RiskLevel,
  RiskSourceLocation,
  UnifiedRiskAssessment,
  UnifiedRiskFinding,
} from '../types/architecture';
import { classifyComponent } from './componentClassifier';
import { GraphProjectionService } from './graphProjectionService';
import { redactString } from '../utils/secretRedactor';

export const UNIFIED_RISK_FORMULA_VERSION = 'phase2-unified-7dim-v1';

export const UNIFIED_RISK_WEIGHTS: Record<RiskDimensionKey, number> = {
  coupling: 16,
  criticality: 16,
  spof: 20,
  cycles: 16,
  external_exposure: 8,
  depth_propagation: 10,
  broken_fragile: 14,
};

export const UNIFIED_RISK_THRESHOLDS = {
  CRITICAL: 70.0,
  HIGH: 50.0,
  MEDIUM: 25.0,
} as const;

export interface UnifiedRiskOptions {
  brokenDependenciesCount?: number;
  brokenDependencies?: Array<{ callerName: string; missingTargetName: string }>;
  missingMetricsSignals?: string[];
  weightsOverride?: Partial<Record<RiskDimensionKey, number>>;
}

export interface UnifiedRiskDeltaOutput {
  currentAssessment: UnifiedRiskAssessment;
  hypotheticalAssessment: UnifiedRiskAssessment;
  currentRiskScore: number;
  hypotheticalRiskScore: number;
  riskDelta: number;
  currentRiskLevel: RiskLevel;
  hypotheticalRiskLevel: RiskLevel;
  brokenDependencies: Array<{ callerName: string; missingTargetName: string }>;
  callerBreakageExposure: CallerBreakageExposure;
  ledger: ModeledRiskFactor[];
}

export function roundHalfUp(val: number, decimals: number = 2): number {
  if (!Number.isFinite(val)) return 0;
  if (val === 0) return 0;
  const neg = val < 0;
  const absStr = Math.abs(val).toString();
  const [mantissa, expStr] = absStr.split(/[eE]/);
  const exp = expStr ? parseInt(expStr, 10) : 0;
  const [intPart, fracPart = ''] = mantissa.split('.');

  let digits = intPart + fracPart;
  let dotPos = intPart.length + exp;

  if (dotPos < 0) {
    digits = '0'.repeat(-dotPos) + digits;
    dotPos = 0;
  }

  const dec = Math.max(0, Math.floor(decimals));
  const cutPos = dotPos + dec;
  while (digits.length <= cutPos) {
    digits += '0';
  }

  const keptDigits = digits.slice(0, cutPos) || '0';
  const nextDigit = digits.charCodeAt(cutPos) - 48;
  let roundedInt = BigInt(keptDigits);
  if (nextDigit >= 5) {
    roundedInt += 1n;
  }

  if (roundedInt === 0n) return 0;

  let roundedStr = roundedInt.toString();
  let formatted: string;
  if (dec === 0) {
    formatted = roundedStr;
  } else {
    if (roundedStr.length <= dec) {
      roundedStr = '0'.repeat(dec + 1 - roundedStr.length) + roundedStr;
    }
    const splitAt = roundedStr.length - dec;
    formatted = `${roundedStr.slice(0, splitAt)}.${roundedStr.slice(splitAt)}`;
  }

  const result = Number((neg ? '-' : '') + formatted);
  return result === 0 ? 0 : result;
}

export function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0.0, Math.min(1.0, val));
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function classifyRiskLevel(score0To100: number): RiskLevel {
  const s = Number.isFinite(score0To100) ? score0To100 : 0;
  if (s >= UNIFIED_RISK_THRESHOLDS.CRITICAL) return 'CRITICAL';
  if (s >= UNIFIED_RISK_THRESHOLDS.HIGH) return 'HIGH';
  if (s >= UNIFIED_RISK_THRESHOLDS.MEDIUM) return 'MEDIUM';
  return 'LOW';
}

export function classifyNormalizedRiskLevel(norm0To1: number): RiskLevel {
  return classifyRiskLevel(roundHalfUp(clamp01(norm0To1) * 100.0, 2));
}

function getEffectiveWeights(
  override?: Partial<Record<RiskDimensionKey, number>>
): Record<RiskDimensionKey, number> {
  if (!override) return { ...UNIFIED_RISK_WEIGHTS };
  const merged: Record<RiskDimensionKey, number> = {
    coupling: override.coupling ?? UNIFIED_RISK_WEIGHTS.coupling,
    criticality: override.criticality ?? UNIFIED_RISK_WEIGHTS.criticality,
    spof: override.spof ?? UNIFIED_RISK_WEIGHTS.spof,
    cycles: override.cycles ?? UNIFIED_RISK_WEIGHTS.cycles,
    external_exposure: override.external_exposure ?? UNIFIED_RISK_WEIGHTS.external_exposure,
    depth_propagation: override.depth_propagation ?? UNIFIED_RISK_WEIGHTS.depth_propagation,
    broken_fragile: override.broken_fragile ?? UNIFIED_RISK_WEIGHTS.broken_fragile,
  };
  const total = Object.values(merged).reduce((acc, w) => acc + Math.max(0, w), 0);
  if (total <= 0) return { ...UNIFIED_RISK_WEIGHTS };
  if (Math.abs(total - 100) <= 1e-9) return merged;
  const scale = 100.0 / total;
  return {
    coupling: roundHalfUp(Math.max(0, merged.coupling) * scale, 4),
    criticality: roundHalfUp(Math.max(0, merged.criticality) * scale, 4),
    spof: roundHalfUp(Math.max(0, merged.spof) * scale, 4),
    cycles: roundHalfUp(Math.max(0, merged.cycles) * scale, 4),
    external_exposure: roundHalfUp(Math.max(0, merged.external_exposure) * scale, 4),
    depth_propagation: roundHalfUp(Math.max(0, merged.depth_propagation) * scale, 4),
    broken_fragile: roundHalfUp(Math.max(0, merged.broken_fragile) * scale, 4),
  };
}

function extractConfidenceInfo(rel: ArchitectureRelationship): {
  label: string | null;
  score: number | null;
} {
  let label: string | null = null;
  let score: number | null = null;

  if (typeof rel.confidence === 'number') {
    score = rel.confidence;
  } else if (typeof rel.confidence === 'string' && rel.confidence.trim()) {
    label = rel.confidence.trim().toUpperCase();
  }

  if (typeof rel.confidence_score === 'number') {
    score = rel.confidence_score;
  } else if (typeof rel.sourceEvidence?.confidence_score === 'number') {
    score = rel.sourceEvidence.confidence_score;
  } else if (typeof rel.sourceEvidence?.confidence === 'number' && score === null) {
    score = rel.sourceEvidence.confidence;
  }

  if (typeof rel.confidence_label === 'string' && rel.confidence_label.trim()) {
    label = rel.confidence_label.trim().toUpperCase();
  } else if (!label && typeof rel.sourceEvidence?.confidence_label === 'string' && rel.sourceEvidence.confidence_label.trim()) {
    label = rel.sourceEvidence.confidence_label.trim().toUpperCase();
  } else if (!label && typeof rel.sourceEvidence?.confidence === 'string' && rel.sourceEvidence.confidence.trim()) {
    label = rel.sourceEvidence.confidence.trim().toUpperCase();
  }

  return { label, score };
}

function buildRelSourceLocation(rel: ArchitectureRelationship): RiskSourceLocation | null {
  const ev = rel.sourceEvidence;
  const { label, score } = extractConfidenceInfo(rel);
  const confVal = label ?? (score !== null ? score : undefined);
  const resStatus = rel.resolutionStatus || ev?.resolutionStatus || undefined;
  const file = ev?.file || undefined;
  const lineStart = typeof ev?.line === 'number' ? ev.line : undefined;
  const lineEnd = typeof ev?.lineEnd === 'number' ? ev.lineEnd : lineStart;
  const lineRange =
    ev?.lineRange ||
    (lineStart !== undefined
      ? lineEnd !== undefined && lineEnd !== lineStart
        ? `${lineStart}-${lineEnd}`
        : `${lineStart}`
      : undefined);
  const method = ev?.method || ev?.extractionMethod || rel.extractionMethod || undefined;
  const rawSnippet = redactString(ev?.snippet) || undefined;
  const snippet = rawSnippet
    ? rawSnippet.length > 280
      ? `${rawSnippet.slice(0, 277)}...`
      : rawSnippet
    : undefined;
  if (!file && !method && confVal === undefined && !resStatus && !snippet) {
    return null;
  }
  return {
    relationship_id: rel.id,
    ...(file ? { file } : {}),
    ...(lineStart !== undefined ? { line_start: lineStart } : {}),
    ...(lineEnd !== undefined ? { line_end: lineEnd } : {}),
    ...(lineRange ? { line_range: lineRange } : {}),
    ...(snippet ? { snippet } : {}),
    ...(method ? { extraction_method: method } : {}),
    ...(confVal !== undefined ? { confidence: confVal } : {}),
    ...(resStatus ? { resolution_status: resStatus } : {}),
  };
}

function buildEntitySourceLocation(entity: ArchitectureEntity): RiskSourceLocation | null {
  const ev = entity.sourceEvidence;
  const file = ev?.file || entity.metadata?.filePath || undefined;
  if (!file) return null;
  const lineStart =
    typeof ev?.line === 'number'
      ? ev.line
      : typeof entity.metadata?.line === 'number'
      ? entity.metadata.line
      : undefined;
  const lineEnd =
    typeof ev?.lineEnd === 'number'
      ? ev.lineEnd
      : typeof entity.metadata?.endLine === 'number'
      ? entity.metadata.endLine
      : lineStart;
  const lineRange =
    ev?.lineRange ||
    entity.metadata?.lineRange ||
    (lineStart !== undefined
      ? lineEnd !== undefined && lineEnd !== lineStart
        ? `${lineStart}-${lineEnd}`
        : `${lineStart}`
      : undefined);
  const method = ev?.method || ev?.extractionMethod || undefined;
  const rawSnippet = redactString(ev?.snippet || entity.metadata?.snippet) || undefined;
  const snippet = rawSnippet
    ? rawSnippet.length > 280
      ? `${rawSnippet.slice(0, 277)}...`
      : rawSnippet
    : undefined;
  return {
    component_id: entity.id,
    file,
    ...(lineStart !== undefined ? { line_start: lineStart } : {}),
    ...(lineEnd !== undefined ? { line_end: lineEnd } : {}),
    ...(lineRange ? { line_range: lineRange } : {}),
    ...(snippet ? { snippet } : {}),
    ...(method ? { extraction_method: method } : {}),
  };
}

function dedupeSourceLocations(locs: Array<RiskSourceLocation | null>, maxItems: number = 12): RiskSourceLocation[] {
  const seen = new Set<string>();
  const out: RiskSourceLocation[] = [];
  for (const loc of locs) {
    if (!loc) continue;
    const key = `${loc.relationship_id || ''}\0${loc.component_id || ''}\0${loc.file || ''}\0${loc.line_range || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(loc);
    if (out.length >= maxItems) break;
  }
  return out;
}

function summarizeProvenance(
  rels: ArchitectureRelationship[],
  entityIdSet: Set<string>,
  checkMissingProv: boolean,
  fallbackEntities: ArchitectureEntity[] = [],
  isCodebaseInput: boolean = false
): { confidence: string; completeness: number } {
  if (rels.length === 0) {
    if (fallbackEntities.length === 0) {
      return { confidence: 'UNAVAILABLE', completeness: 0.0 };
    }
    if (!isCodebaseInput) {
      return { confidence: 'MEDIUM', completeness: 1.0 };
    }
    const withLoc = fallbackEntities.filter((e) => Boolean(e.sourceEvidence?.file || e.metadata?.filePath)).length;
    return {
      confidence: withLoc > 0 ? 'HIGH' : 'UNAVAILABLE',
      completeness: roundHalfUp(withLoc / fallbackEntities.length, 2),
    };
  }
  const buckets = new Set<string>();
  let completeCount = 0;
  for (const r of rels) {
    const { label, score } = extractConfidenceInfo(r);
    if (label === 'HIGH' || label === 'MEDIUM' || label === 'LOW') {
      buckets.add(label);
    } else if (score !== null) {
      buckets.add(score >= 0.8 ? 'HIGH' : score >= 0.5 ? 'MEDIUM' : 'LOW');
    }
    const resStatus = (r.resolutionStatus || r.sourceEvidence?.resolutionStatus || '').toUpperCase();
    const isDangling = !entityIdSet.has(r.source) || !entityIdSet.has(r.target);
    const isUnresolved = resStatus === 'UNRESOLVED' || resStatus === 'AMBIGUOUS';
    const hasFile = Boolean(r.sourceEvidence?.file);
    const hasConf = label !== null || score !== null;
    if (!isDangling && !isUnresolved && (!checkMissingProv || hasFile || hasConf)) {
      completeCount += 1;
    }
  }
  const confidence =
    buckets.size === 1
      ? Array.from(buckets)[0]
      : buckets.size > 1
      ? 'MIXED'
      : 'UNAVAILABLE';
  return {
    confidence,
    completeness: roundHalfUp(completeCount / rels.length, 2),
  };
}

function computeCyclicNodesFromMetrics(
  analysis: Objective2AnalysisResult
): Set<string> {
  const cyclicNodes = new Set<string>();
  const metrics = analysis.component_metrics || {};
  const nodeIds = Object.keys(metrics).sort();
  if (nodeIds.length === 0) {
    for (const c of analysis.complexity?.simple_cycles || []) {
      c.forEach((id) => cyclicNodes.add(id));
    }
    return cyclicNodes;
  }

  const outAdj = new Map<string, string[]>();
  for (const id of nodeIds) {
    const deps = metrics[id]?.direct_dependencies || [];
    outAdj.set(id, deps);
    if (deps.includes(id)) {
      cyclicNodes.add(id);
    }
  }

  // Tarjan's SCC for exact O(V+E) cyclic membership even beyond enumerated simple_cycles cap
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();

  const strongConnect = (v: string) => {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of outAdj.get(v) || []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const scc: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        scc.push(w);
      } while (w !== v);
      if (scc.length >= 2) {
        scc.forEach((id) => cyclicNodes.add(id));
      }
    }
  };

  for (const v of nodeIds) {
    if (!indices.has(v)) strongConnect(v);
  }

  for (const c of analysis.complexity?.simple_cycles || []) {
    c.forEach((id) => cyclicNodes.add(id));
  }

  return cyclicNodes;
}

const SPOF_SEVERITY_WEIGHT: Record<string, number> = {
  CRITICAL: 1.0,
  HIGH: 0.75,
  MEDIUM: 0.45,
  LOW: 0.25,
  NONE: 0.0,
};

export class UnifiedRiskEngine {
  /**
   * Canonical 7-dimension structural risk assessment (0-100) with explicit evidence completeness,
   * entity/relationship eligibility filtering, zero double-counting of correlated signals,
   * and conservative handling of missing/unavailable telemetry.
   */
  static computeUnifiedRisk(
    analysis: Objective2AnalysisResult | null | undefined,
    model?: ArchitectureModel | null,
    options?: UnifiedRiskOptions
  ): UnifiedRiskAssessment {
    const weights = getEffectiveWeights(options?.weightsOverride);
    const activeModel = model || analysis?.architecture;
    const entities: ArchitectureEntity[] = activeModel?.entities || [];
    const allRelationships: ArchitectureRelationship[] = activeModel?.relationships || [];
    const missingSignals: string[] = [...(options?.missingMetricsSignals || [])];

    // Guard: Completely missing/unavailable architecture or metrics
    if (!activeModel || entities.length === 0 || !analysis || !analysis.complexity || !analysis.component_metrics) {
      if (!activeModel || entities.length === 0) {
        missingSignals.push('Architecture model contains no entities to evaluate.');
      }
      if (!analysis || !analysis.complexity || !analysis.component_metrics) {
        missingSignals.push('Graph topology/complexity telemetry is unavailable.');
      }

      const fallbackDims: RiskDimensionScore[] = [
        {
          key: 'coupling',
          label: 'Dependency Coupling',
          weight: weights.coupling,
          normalized_score: 0.0,
          weighted_score: 0.0,
          severity: 'LOW',
          formula: 'Unavailable (insufficient topology telemetry)',
          inputs: { node_count: entities.length, edge_count: 0 },
          evidence: [],
          limitations: 'Coupling cannot be measured without graph nodes and edges.',
        },
        {
          key: 'criticality',
          label: 'Dependency Criticality',
          weight: weights.criticality,
          normalized_score: 0.0,
          weighted_score: 0.0,
          severity: 'LOW',
          formula: 'Unavailable (insufficient centrality telemetry)',
          inputs: { evaluated_components: 0 },
          evidence: [],
          limitations: 'Centrality hubs cannot be computed without graph metrics.',
        },
        {
          key: 'spof',
          label: 'Structural Articulation & SPOF Candidates',
          weight: weights.spof,
          normalized_score: 0.0,
          weighted_score: 0.0,
          severity: 'LOW',
          formula: 'Unavailable (insufficient SPOF telemetry)',
          inputs: { operational_spof_candidates: 0 },
          evidence: [],
          limitations: 'Articulation analysis requires populated entities and topology.',
        },
        {
          key: 'cycles',
          label: 'Cyclic Dependencies',
          weight: weights.cycles,
          normalized_score: 0.0,
          weighted_score: 0.0,
          severity: 'LOW',
          formula: 'Unavailable (insufficient SCC telemetry)',
          inputs: { cycles_count: 0 },
          evidence: [],
          limitations: 'Cycle enumeration requires dependency projection edges.',
        },
        {
          key: 'external_exposure',
          label: 'External Dependency Exposure',
          weight: weights.external_exposure,
          normalized_score: 0.0,
          weighted_score: 0.0,
          severity: 'LOW',
          formula: 'Unavailable (insufficient boundary telemetry)',
          inputs: { external_systems: 0 },
          evidence: [],
          limitations: 'External SLA exposure requires boundary entities.',
        },
        {
          key: 'depth_propagation',
          label: 'Dependency Depth & Propagation',
          weight: weights.depth_propagation,
          normalized_score: 0.0,
          weighted_score: 0.0,
          severity: 'LOW',
          formula: 'Unavailable (insufficient propagation telemetry)',
          inputs: { max_dependency_depth: 0 },
          evidence: [],
          limitations: 'Chain depth requires acyclic condensation traversal.',
        },
        {
          key: 'broken_fragile',
          label: 'Broken or Fragile Dependencies',
          weight: weights.broken_fragile,
          normalized_score: 0.75,
          weighted_score: roundHalfUp(0.75 * weights.broken_fragile, 2),
          severity: classifyNormalizedRiskLevel(0.75),
          formula: 'Unavailable telemetry conservative uncertainty prior = 0.75',
          inputs: { available: false, missing_signal_count: missingSignals.length },
          evidence: missingSignals,
          limitations: 'Missing metrics/entities cannot be certified as zero risk.',
        },
      ];

      const score = roundHalfUp(fallbackDims.reduce((acc, d) => acc + d.weighted_score, 0), 1);
      const unavailableWeight = roundHalfUp(0.75 * weights.broken_fragile, 2);
      const unavailableAttributions: Record<string, ComponentRiskAttribution> = {};
      for (const ent of entities) {
        const cls = classifyComponent(ent);
        const entLoc = buildEntitySourceLocation(ent);
        unavailableAttributions[ent.id] = {
          component_id: ent.id,
          component_name: ent.name,
          component_type: ent.type,
          component_category: cls.component_category,
          is_runtime_component: cls.is_runtime_component,
          operational_spof_eligible: cls.operational_spof_eligible,
          local_score_0_to_100: roundHalfUp(unavailableWeight, 1),
          risk_level: classifyRiskLevel(unavailableWeight),
          dimension_scores: {
            coupling: 0,
            criticality: 0,
            spof: 0,
            cycles: 0,
            external_exposure: 0,
            depth_propagation: 0,
            broken_fragile: unavailableWeight,
          },
          evidence_completeness: 0.0,
          finding_ids: ['finding-unavailable-telemetry'],
          source_locations: entLoc ? [entLoc] : [],
          attribution_basis: 'unavailable_telemetry_prior',
          limitations: 'Topology metrics are unavailable; broken_fragile retains 0.75 conservative prior.',
        };
      }
      return {
        score,
        risk_level: classifyRiskLevel(score),
        assessment_status: 'UNAVAILABLE',
        evidence_completeness: 0.0,
        missing_signals: Array.from(new Set(missingSignals)),
        formula_version: UNIFIED_RISK_FORMULA_VERSION,
        weights,
        dimensions: fallbackDims,
        findings: [
          {
            id: 'finding-unavailable-telemetry',
            dimension: 'broken_fragile',
            title: 'Incomplete or Unavailable Architecture Telemetry',
            severity: classifyNormalizedRiskLevel(0.75),
            related_component_ids: entities.map((e) => e.id).sort(),
            risk_contribution: unavailableWeight,
            dimension_weighted_score: unavailableWeight,
            dimension_weight: weights.broken_fragile,
            triggering_condition: 'Missing architecture entities or topology/complexity telemetry',
            description: `Cannot verify architectural safety: ${missingSignals.join(' ')}`,
            explanation: 'Missing entities or graph metrics apply a conservative 0.75 prior on broken_fragile so unverified architectures never report zero risk.',
            evidence_refs: ['telemetry-unavailable'],
            supporting_relationship_ids: [],
            source_locations: [],
            confidence: 'UNAVAILABLE',
            evidence_completeness: 0.0,
            limitations: 'Missing inputs do not imply low operational risk.',
            calculation_version: UNIFIED_RISK_FORMULA_VERSION,
          },
        ],
        component_attributions: unavailableAttributions,
        summary: `Assessment UNAVAILABLE (${score}/100): missing architecture/topology telemetry prevents zero-risk certification.`,
      };
    }

    const entityMap = new Map<string, ArchitectureEntity>();
    entities.forEach((e) => entityMap.set(e.id, e));
    const entityIdSet = new Set(entities.map((e) => e.id));

    // Entity eligibility classifications (Phase 1.2)
    const runtimeEntities = entities.filter((e) => classifyComponent(e).is_runtime_component);
    const spofEligibleEntities = entities.filter((e) => classifyComponent(e).operational_spof_eligible);
    const evalEntities = runtimeEntities.length > 0 ? runtimeEntities : entities;
    const evalIdSet = new Set(evalEntities.map((e) => e.id));

    // Dependency projection edges (excluding CONTAINS, EXPOSES, type references)
    const depRels = GraphProjectionService.getDependencyRelationships(activeModel);
    const complexity = analysis.complexity;
    const metricsMap = analysis.component_metrics;

    const N = Math.max(1, complexity.node_count || entities.length);
    const E_unique = Math.max(0, complexity.edge_count || 0);
    const wcc = Math.max(1, complexity.weakly_connected_components || 1);
    const avgDegree = Math.max(0, complexity.average_degree || 0);
    const density = Math.max(0, complexity.density || 0);

    // ------------------------------------------------------------
    // DIMENSION 1: Dependency Coupling (Weight = 16)
    // Scale-aware deduplicated graph coupling: avg degree, excess mesh edges beyond forest, and damped density.
    // ------------------------------------------------------------
    let dim1Norm = 0.0;
    const forestEdges = Math.max(0, N - wcc);
    const excessEdges = Math.max(0, E_unique - forestEdges);
    const avgDegNorm = clamp01(avgDegree / 5.0);
    const densityDamped = clamp01((density * Math.min(1.0, N / 6.0)) / 0.25);
    const excessEdgeNorm = clamp01(excessEdges / Math.max(2.0, N));

    if (E_unique > 0 && N > 1) {
      dim1Norm = clamp01(0.45 * avgDegNorm + 0.30 * excessEdgeNorm + 0.25 * densityDamped);
    }
    const dim1Weighted = roundHalfUp(dim1Norm * weights.coupling, 2);

    // ------------------------------------------------------------
    // DIMENSION 2: Dependency Criticality (Weight = 16)
    // Structural hub dominance WITHOUT duplicating SPOF binary flag.
    // Bounded denominators prevent artificial dilution in sparse 20+ node graphs.
    // ------------------------------------------------------------
    const hubScores: Array<{ id: string; name: string; score: number; inDeg: number; betweenness: number; upstream: number }> = [];
    const inDegCap = Math.max(3.0, Math.min(8.0, 0.35 * Math.max(1, N - 1)));
    const blastCap = Math.max(3.0, Math.min(10.0, 0.5 * Math.max(1, N - 1)));
    for (const ent of evalEntities) {
      const m = metricsMap[ent.id];
      const inDeg = m?.in_degree || 0;
      const betweenness = m?.betweenness_centrality || 0;
      const upstream = m?.upstream_callers_count || 0;
      const inDegNorm = Math.min(1.0, inDeg / inDegCap);
      const blastNorm = Math.min(1.0, upstream / blastCap);
      const hubScore = clamp01(0.35 * inDegNorm + 0.35 * betweenness + 0.30 * blastNorm);
      hubScores.push({ id: ent.id, name: ent.name, score: hubScore, inDeg, betweenness, upstream });
    }
    hubScores.sort((a, b) => b.score - a.score || cmpStr(a.id, b.id));

    let dim2Norm = 0.0;
    let peakHubScore = 0.0;
    let meanTop3HubScore = 0.0;
    if (E_unique > 0 && hubScores.length > 0) {
      peakHubScore = hubScores[0].score;
      const topK = hubScores.slice(0, Math.min(3, hubScores.length));
      meanTop3HubScore = topK.reduce((acc, h) => acc + h.score, 0) / topK.length;
      dim2Norm = clamp01(0.60 * peakHubScore + 0.40 * meanTop3HubScore);
    }
    const dim2Weighted = roundHalfUp(dim2Norm * weights.criticality, 2);

    // ------------------------------------------------------------
    // DIMENSION 3: Structural Articulation & SPOF Candidates (Weight = 20)
    // Strictly operational_spof_eligible components (excludes DTOs, APIs, UI, Libraries & 1-caller parallel edges).
    // ------------------------------------------------------------
    const opSpofs = (analysis.spofs || []).filter(
      (s) => s.is_operational_spof_candidate ?? s.is_spof
    );
    const nonOpArticulationCount = (analysis.spofs || []).filter(
      (s) => (s.is_structural_articulation_point || s.is_dependency_critical) && !(s.is_operational_spof_candidate ?? s.is_spof)
    ).length;

    const spofPrevalenceCap = Math.max(3.0, Math.min(8.0, 0.4 * Math.max(1, spofEligibleEntities.length)));
    const spofReachCap = Math.max(2.0, Math.min(12.0, N - 1));
    let dim3Norm = 0.0;
    let spofPrevalence = 0.0;
    let peakSpofReach = 0.0;
    if (opSpofs.length > 0) {
      const sevSum = opSpofs.reduce((acc, s) => acc + (SPOF_SEVERITY_WEIGHT[s.severity] ?? 0.5), 0);
      spofPrevalence = clamp01(sevSum / spofPrevalenceCap);
      peakSpofReach = clamp01(
        Math.max(...opSpofs.map((s) => (s.affected_components_count || 0) / spofReachCap))
      );
      dim3Norm = clamp01(0.60 * spofPrevalence + 0.40 * peakSpofReach);
    }
    const dim3Weighted = roundHalfUp(dim3Norm * weights.spof, 2);

    // ------------------------------------------------------------
    // DIMENSION 4: Cyclic Dependencies (Weight = 16)
    // Directed cycles & non-trivial SCCs in dependency projection.
    // ------------------------------------------------------------
    const cyclicNodes = computeCyclicNodesFromMetrics(analysis);
    const cyclesCount = Math.max(0, complexity.cycles_count || 0);
    const cycleParticipationRatio = clamp01(cyclicNodes.size / N);
    let dim4Norm = 0.0;
    if (cyclesCount > 0 || cyclicNodes.size > 0) {
      dim4Norm = clamp01(
        0.55 * clamp01(cycleParticipationRatio / 0.50) +
        0.45 * clamp01(Math.max(cyclesCount, cyclicNodes.size > 0 ? 1 : 0) / 4.0)
      );
    }
    const dim4Weighted = roundHalfUp(dim4Norm * weights.cycles, 2);

    // ------------------------------------------------------------
    // DIMENSION 5: External Dependency Exposure (Weight = 8)
    // External system boundary surface & distinct internal caller exposure.
    // ------------------------------------------------------------
    const externalEntities = entities.filter(
      (e) => e.type === 'External System' || classifyComponent(e).component_category === 'EXTERNAL_SYSTEM'
    );
    const extIdSet = new Set(externalEntities.map((e) => e.id));
    const internalCallerToExt = new Set<string>();
    for (const rel of depRels) {
      if (entityIdSet.has(rel.source) && entityIdSet.has(rel.target)) {
        if (extIdSet.has(rel.target) && !extIdSet.has(rel.source)) {
          internalCallerToExt.add(rel.source);
        }
      }
    }

    let dim5Norm = 0.0;
    const evalExtCount = evalEntities.filter((e) => extIdSet.has(e.id)).length;
    const internalPoolCount = Math.max(1, evalEntities.length - evalExtCount);
    if (externalEntities.length > 0) {
      const extRatioNorm = clamp01(
        externalEntities.length / Math.max(3.0, 0.35 * Math.max(1, evalEntities.length))
      );
      const callerExposureNorm = clamp01(internalCallerToExt.size / internalPoolCount);
      dim5Norm = clamp01(0.55 * extRatioNorm + 0.45 * callerExposureNorm);
    }
    const dim5Weighted = roundHalfUp(dim5Norm * weights.external_exposure, 2);

    // ------------------------------------------------------------
    // DIMENSION 6: Dependency Depth & Propagation (Weight = 10)
    // SCC condensation DAG longest path depth & mean transitive blast fraction.
    // ------------------------------------------------------------
    const maxDepth = Math.max(0, complexity.max_dependency_depth || 0);
    const evalMetricList = Object.values(metricsMap).filter(
      (m) => evalIdSet.size === 0 || evalIdSet.has(m.component_id)
    );
    const meanBlastRatio =
      evalMetricList.length > 0 && N > 1
        ? evalMetricList.reduce(
            (acc, m) => acc + (m.upstream_callers_count || 0) / Math.max(3.0, N - 1),
            0
          ) / evalMetricList.length
        : 0.0;

    let dim6Norm = 0.0;
    if (E_unique > 0) {
      const depthNorm = clamp01(Math.max(0, maxDepth - 1) / 5.0);
      const propNorm = clamp01(meanBlastRatio / 0.50);
      dim6Norm = clamp01(0.60 * depthNorm + 0.40 * propNorm);
    }
    const dim6Weighted = roundHalfUp(dim6Norm * weights.depth_propagation, 2);

    // ------------------------------------------------------------
    // DIMENSION 7: Broken or Fragile Dependencies & Incomplete Evidence (Weight = 14)
    // Detects dangling targets, simulation broken contracts, UNRESOLVED/AMBIGUOUS resolution,
    // LOW confidence, missing evidence in codebase scans, limited architecture flags, or missing metrics.
    // ------------------------------------------------------------
    const danglingRels: ArchitectureRelationship[] = [];
    const validDepRels: ArchitectureRelationship[] = [];
    for (const rel of allRelationships) {
      if (!entityIdSet.has(rel.source) || !entityIdSet.has(rel.target)) {
        danglingRels.push(rel);
      }
    }
    for (const rel of depRels) {
      if (entityIdSet.has(rel.source) && entityIdSet.has(rel.target)) {
        validDepRels.push(rel);
      }
    }

    const extraBrokenCount = Math.max(0, options?.brokenDependenciesCount || 0);
    const brokenCount = danglingRels.length + extraBrokenCount;

    let unresolvedCount = 0;
    let lowConfCount = 0;
    let missingEvCount = 0;

    const checkMissingProvenance =
      activeModel.inputType === 'codebase' ||
      validDepRels.some(
        (r) =>
          Boolean(r.sourceEvidence?.file) ||
          r.confidence !== undefined ||
          r.confidence_label !== undefined ||
          r.confidence_score !== undefined ||
          r.resolutionStatus !== undefined
      );

    for (const rel of validDepRels) {
      const resStatus = (rel.resolutionStatus || rel.sourceEvidence?.resolutionStatus || '').toUpperCase();
      if (resStatus === 'UNRESOLVED' || resStatus === 'AMBIGUOUS') {
        unresolvedCount += 1;
      }
      const { label, score } = extractConfidenceInfo(rel);
      if (label === 'LOW' || (score !== null && score < 0.5)) {
        lowConfCount += 1;
      }
      const hasFile = Boolean(rel.sourceEvidence?.file);
      const hasConf = label !== null || score !== null;
      if (checkMissingProvenance && !hasFile && !hasConf) {
        missingEvCount += 1;
      }
    }

    const isLimitedArch = Boolean(activeModel.isLimitedArchitecture);
    if (isLimitedArch) {
      missingSignals.push(
        activeModel.limitedArchitectureReason || 'Limited architecture extraction coverage reported.'
      );
    }
    if (danglingRels.length > 0) {
      missingSignals.push(`${danglingRels.length} relationship(s) reference missing source or target entities.`);
    }
    if (extraBrokenCount > 0) {
      missingSignals.push(`${extraBrokenCount} required dependency target(s) removed while callers remain active.`);
    }
    if (unresolvedCount > 0) {
      missingSignals.push(`${unresolvedCount} dependency relationship(s) marked UNRESOLVED or AMBIGUOUS.`);
    }
    if (missingEvCount > 0) {
      missingSignals.push(`${missingEvCount} dependency relationship(s) lack both file evidence and confidence score.`);
    }

    const denom = Math.max(1, validDepRels.length + brokenCount);
    const brokenSeverity =
      brokenCount > 0
        ? clamp01(0.45 + 0.55 * clamp01(brokenCount / Math.max(2.0, 0.30 * Math.max(1, validDepRels.length))))
        : 0.0;
    const fragileWeight =
      (0.75 * unresolvedCount + 0.50 * lowConfCount + 0.35 * missingEvCount) / Math.max(2.0, denom);
    const limitedPenalty = isLimitedArch ? 0.30 : 0.0;
    const signalPenalty = (options?.missingMetricsSignals?.length || 0) > 0 ? 0.25 : 0.0;

    const dim7Norm = clamp01(
      brokenSeverity + Math.min(1.0 - brokenSeverity, fragileWeight + limitedPenalty + signalPenalty)
    );
    const dim7Weighted = roundHalfUp(dim7Norm * weights.broken_fragile, 2);

    // Evidence completeness calculation [0.0, 1.0]
    let evidenceCompleteness = 1.0;
    if ((options?.missingMetricsSignals?.length || 0) > 0) {
      evidenceCompleteness = Math.max(0.0, 1.0 - 0.25 * (options?.missingMetricsSignals?.length || 0));
    } else if (isLimitedArch) {
      evidenceCompleteness = 0.5;
    } else if (checkMissingProvenance && (validDepRels.length + brokenCount) > 0) {
      const degraded = brokenCount + unresolvedCount + missingEvCount;
      evidenceCompleteness = clamp01(1.0 - degraded / Math.max(1, validDepRels.length + brokenCount));
    } else if (brokenCount > 0) {
      evidenceCompleteness = clamp01(1.0 - brokenCount / denom);
    }
    evidenceCompleteness = roundHalfUp(evidenceCompleteness, 2);

    let assessmentStatus: RiskAssessmentStatus = 'COMPLETE';
    if ((options?.missingMetricsSignals?.length || 0) > 0 || isLimitedArch || brokenCount > 0) {
      assessmentStatus = 'INCOMPLETE_EVIDENCE';
    } else if (unresolvedCount > 0 || missingEvCount > 0) {
      assessmentStatus = 'PARTIAL_EVIDENCE';
    }

    // Build structured 7 dimensions
    const dimensions: RiskDimensionScore[] = [
      {
        key: 'coupling',
        label: 'Dependency Coupling',
        weight: weights.coupling,
        normalized_score: roundHalfUp(dim1Norm, 4),
        weighted_score: dim1Weighted,
        severity: classifyNormalizedRiskLevel(dim1Norm),
        formula:
          '0.45*min(1, avg_deg/5) + 0.30*min(1, excess_edges/max(2, N)) + 0.25*min(1, (density*min(1, N/6))/0.25) [0 if E_unique=0 or N<=1]',
        inputs: {
          node_count: N,
          unique_dependency_edges: E_unique,
          weakly_connected_components: wcc,
          forest_edges: forestEdges,
          excess_edges: excessEdges,
          average_degree: roundHalfUp(avgDegree, 2),
          density: roundHalfUp(density, 4),
        },
        evidence: [
          `${E_unique} unique directed dependency pair(s) across ${N} node(s) (density ${(density * 100).toFixed(1)}%, avg degree ${avgDegree.toFixed(2)}).`,
        ],
        limitations: 'Static dependency edge counts reflect unique declared pairs, not runtime request volume.',
      },
      {
        key: 'criticality',
        label: 'Dependency Criticality',
        weight: weights.criticality,
        normalized_score: roundHalfUp(dim2Norm, 4),
        weighted_score: dim2Weighted,
        severity: classifyNormalizedRiskLevel(dim2Norm),
        formula:
          '0.60*peak_hub(v) + 0.40*mean_top3_hub(v); hub(v)=0.35*min(1, in_deg/in_deg_cap) + 0.35*betweenness + 0.30*min(1, upstream/blast_cap)',
        inputs: {
          evaluated_components: evalEntities.length,
          in_deg_cap: roundHalfUp(inDegCap, 2),
          blast_cap: roundHalfUp(blastCap, 2),
          peak_hub_score: roundHalfUp(peakHubScore, 4),
          mean_top3_hub_score: roundHalfUp(meanTop3HubScore, 4),
        },
        evidence:
          hubScores.length > 0 && E_unique > 0
            ? hubScores.slice(0, 3).map(
                (h) => `${h.name}: hub=${h.score.toFixed(2)} (in=${h.inDeg}, betw=${h.betweenness.toFixed(2)}, blast=${h.upstream})`
              )
            : ['No structural dependency hubs identified.'],
        limitations: 'Excludes binary SPOF flags to prevent double-counting; evaluates topological leverage only.',
      },
      {
        key: 'spof',
        label: 'Structural Articulation & SPOF Candidates',
        weight: weights.spof,
        normalized_score: roundHalfUp(dim3Norm, 4),
        weighted_score: dim3Weighted,
        severity: classifyNormalizedRiskLevel(dim3Norm),
        formula:
          '0.60*min(1, sum(sev_weight)/max(3, min(8, 0.4*N_eligible))) + 0.40*max(min(1, affected_components/max(2, min(12, N-1))))',
        inputs: {
          operational_spof_count: opSpofs.length,
          spof_eligible_components: spofEligibleEntities.length,
          spof_prevalence_cap: roundHalfUp(spofPrevalenceCap, 2),
          reach_cap: roundHalfUp(spofReachCap, 2),
          excluded_artifact_articulations: nonOpArticulationCount,
          peak_severed_reach: roundHalfUp(peakSpofReach, 4),
        },
        evidence:
          opSpofs.length > 0
            ? opSpofs.slice(0, 5).map(
                (s) => `${s.name} [${s.severity}]: affects ${s.affected_components_count} component(s), ${s.disconnected_paths_count} severed path(s)`
              )
            : ['No operational runtime Single Points of Failure detected.'],
        limitations:
          'Static analysis identifies structural single points without replica/failover cluster telemetry.',
      },
      {
        key: 'cycles',
        label: 'Cyclic Dependencies',
        weight: weights.cycles,
        normalized_score: roundHalfUp(dim4Norm, 4),
        weighted_score: dim4Weighted,
        severity: classifyNormalizedRiskLevel(dim4Norm),
        formula: '0.55*min(1, (cyclic_nodes/N)/0.50) + 0.45*min(1, max(cycles_count, cyclic_nodes>0?1:0)/4)',
        inputs: {
          cycles_count: cyclesCount,
          cyclic_nodes_count: cyclicNodes.size,
          cycle_participation_ratio: roundHalfUp(cycleParticipationRatio, 4),
        },
        evidence:
          cyclesCount > 0
            ? (complexity.simple_cycles || []).slice(0, 4).map(
                (c) => `Cycle: ${[...c, c[0]].map((id) => entityMap.get(id)?.name || id).join(' -> ')}`
              )
            : ['No directed circular dependency loops detected (acyclic topology).'],
        limitations: 'Reflects static directed dependency loops; runtime call conditions may skip feedback edges.',
      },
      {
        key: 'external_exposure',
        label: 'External Dependency Exposure',
        weight: weights.external_exposure,
        normalized_score: roundHalfUp(dim5Norm, 4),
        weighted_score: dim5Weighted,
        severity: classifyNormalizedRiskLevel(dim5Norm),
        formula: '0.55*min(1, ext_count/max(3, 0.35*N_eval)) + 0.45*min(1, internal_callers_to_ext/max(1, N_eval-ext_in_eval))',
        inputs: {
          external_systems_count: externalEntities.length,
          internal_callers_exposed: internalCallerToExt.size,
        },
        evidence:
          externalEntities.length > 0
            ? externalEntities.slice(0, 5).map((e) => `External boundary: ${e.name} (${e.technology})`)
            : ['No external third-party system boundaries detected.'],
        limitations: 'Measures boundary exposure without SLA uptime, circuit-breaker, or timeout verification.',
      },
      {
        key: 'depth_propagation',
        label: 'Dependency Depth & Propagation',
        weight: weights.depth_propagation,
        normalized_score: roundHalfUp(dim6Norm, 4),
        weighted_score: dim6Weighted,
        severity: classifyNormalizedRiskLevel(dim6Norm),
        formula: '0.60*min(1, max(0, max_depth-1)/5) + 0.40*min(1, mean_blast_ratio/0.50)',
        inputs: {
          max_dependency_depth: maxDepth,
          mean_blast_ratio: roundHalfUp(meanBlastRatio, 4),
        },
        evidence:
          E_unique > 0
            ? [`Longest DAG chain depth: ${maxDepth} hop(s); mean transitive caller ratio: ${(meanBlastRatio * 100).toFixed(1)}%.`]
            : ['Zero propagation chains (isolated components).'],
        limitations: 'Assumes synchronous failure propagation unless asynchronous decoupling is explicitly modeled.',
      },
      {
        key: 'broken_fragile',
        label: 'Broken or Fragile Dependencies',
        weight: weights.broken_fragile,
        normalized_score: roundHalfUp(dim7Norm, 4),
        weighted_score: dim7Weighted,
        severity: classifyNormalizedRiskLevel(dim7Norm),
        formula:
          'broken_sev + min(1 - broken_sev, (0.75*unresolved + 0.50*low_conf + 0.35*missing_ev)/max(2, denom) + 0.30*is_limited + 0.25*has_missing_metrics)',
        inputs: {
          broken_count: brokenCount,
          dangling_relationships: danglingRels.length,
          unresolved_or_ambiguous: unresolvedCount,
          low_confidence_edges: lowConfCount,
          missing_evidence_edges: missingEvCount,
          limited_architecture: isLimitedArch,
        },
        evidence:
          missingSignals.length > 0 || lowConfCount > 0
            ? [
                ...missingSignals,
                ...(lowConfCount > 0 ? [`${lowConfCount} low-confidence dependency edge(s) detected.`] : []),
              ]
            : ['All modeled dependencies resolve to known components with complete evidence.'],
        limitations: 'Static resolution gaps reflect unverified code paths or removed dependency targets.',
      },
    ];

    const totalWeightedHundredths = dimensions.reduce(
      (acc, d) => acc + Math.round(d.weighted_score * 100),
      0
    );
    const totalScore = Math.max(
      0.0,
      Math.min(100.0, roundHalfUp(totalWeightedHundredths / 100, 1))
    );
    const overallLevel = classifyRiskLevel(totalScore);

    // Index relationships once in O(V+E) for dimension-specific evidence traceability
    const incomingByTarget = new Map<string, ArchitectureRelationship[]>();
    const pairRelsMap = new Map<string, ArchitectureRelationship[]>();
    for (const rel of validDepRels) {
      if (!incomingByTarget.has(rel.target)) incomingByTarget.set(rel.target, []);
      incomingByTarget.get(rel.target)!.push(rel);
      const pk = `${rel.source}\0${rel.target}`;
      if (!pairRelsMap.has(pk)) pairRelsMap.set(pk, []);
      pairRelsMap.get(pk)!.push(rel);
    }
    const isCodebaseInput = activeModel.inputType === 'codebase';

    // Synthesize deduplicated structured findings grounded across all 7 dimensions
    const findings: UnifiedRiskFinding[] = [];

    // 1. Dependency Coupling
    if (dim1Weighted > 0) {
      const topCoupledRels = [...validDepRels]
        .sort((a, b) => {
          const degA = (metricsMap[a.source]?.total_degree || 0) + (metricsMap[a.target]?.total_degree || 0);
          const degB = (metricsMap[b.source]?.total_degree || 0) + (metricsMap[b.target]?.total_degree || 0);
          if (degB !== degA) return degB - degA;
          if (a.source !== b.source) return cmpStr(a.source, b.source);
          if (a.target !== b.target) return cmpStr(a.target, b.target);
          return cmpStr(a.id, b.id);
        })
        .slice(0, 12);
      const relIds = Array.from(new Set(topCoupledRels.map((r) => r.id))).sort(cmpStr);
      const relatedCompIds = Array.from(
        new Set(topCoupledRels.flatMap((r) => [r.source, r.target]))
      ).sort(cmpStr);
      const topNode = [...entities].sort((a, b) => {
        const da = metricsMap[a.id]?.total_degree || 0;
        const db = metricsMap[b.id]?.total_degree || 0;
        if (db !== da) return db - da;
        return cmpStr(a.id, b.id);
      })[0];
      const prov = summarizeProvenance(
        topCoupledRels,
        entityIdSet,
        checkMissingProvenance,
        relatedCompIds.map((id) => entityMap.get(id)!).filter(Boolean),
        isCodebaseInput
      );
      findings.push({
        id: 'finding-coupling-topology',
        dimension: 'coupling',
        title: `Structural Coupling Profile (${E_unique} unique pairs, avg degree ${avgDegree.toFixed(2)})`,
        severity: classifyNormalizedRiskLevel(dim1Norm),
        component_id: topNode?.id,
        component_name: topNode?.name,
        related_component_ids: relatedCompIds,
        risk_contribution: dim1Weighted,
        dimension_weighted_score: dim1Weighted,
        dimension_weight: weights.coupling,
        triggering_condition: `E_unique=${E_unique} > 0 and N=${N} > 1 (avg_degree=${avgDegree.toFixed(2)}, excess_edges=${excessEdges}, density=${(density * 100).toFixed(1)}%)`,
        description: `${E_unique} unique directed dependency pair(s) connect ${N} components with ${excessEdges} edge(s) beyond an acyclic forest (density ${(density * 100).toFixed(1)}%).`,
        explanation: `Normalized coupling score ${(dim1Norm * 100).toFixed(1)}/100 combines average degree (${avgDegree.toFixed(2)}/5), excess edges (${excessEdges}/${Math.max(2, N)}), and size-damped density.`,
        evidence_refs: relIds.slice(0, 6),
        supporting_relationship_ids: relIds,
        source_locations: dedupeSourceLocations(topCoupledRels.map(buildRelSourceLocation), 12),
        confidence: prov.confidence,
        evidence_completeness: prov.completeness,
        limitations: 'Static dependency edge counts reflect unique declared pairs, not runtime request volume.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    // 2. Dependency Criticality (top structural hubs)
    if (dim2Weighted > 0 && E_unique > 0) {
      const topHubs = hubScores.slice(0, Math.min(3, hubScores.length)).filter((h) => h.score > 0);
      for (const hub of topHubs) {
        const incRels = (incomingByTarget.get(hub.id) || []).slice().sort((a, b) => cmpStr(a.id, b.id));
        const hubEnt = entityMap.get(hub.id);
        const relatedIds = Array.from(new Set(metricsMap[hub.id]?.direct_callers || [])).sort(cmpStr);
        const relIds = Array.from(new Set(incRels.map((r) => r.id))).sort(cmpStr);
        const prov = summarizeProvenance(
          incRels,
          entityIdSet,
          checkMissingProvenance,
          hubEnt ? [hubEnt] : [],
          isCodebaseInput
        );
        const locs = dedupeSourceLocations([
          ...incRels.map(buildRelSourceLocation),
          hubEnt ? buildEntitySourceLocation(hubEnt) : null,
        ], 12);
        findings.push({
          id: `crit-${hub.id}`,
          dimension: 'criticality',
          title: `Structural Criticality Hub: ${hub.name}`,
          severity: classifyNormalizedRiskLevel(hub.score),
          component_id: hub.id,
          component_name: hub.name,
          related_component_ids: relatedIds,
          risk_contribution: topHubs.length === 1 ? dim2Weighted : null,
          dimension_weighted_score: dim2Weighted,
          dimension_weight: weights.criticality,
          triggering_condition: `hub(v)=0.35*min(1,${hub.inDeg}/${roundHalfUp(inDegCap, 2)}) + 0.35*${hub.betweenness.toFixed(2)} + 0.30*min(1,${hub.upstream}/${roundHalfUp(blastCap, 2)}) = ${hub.score.toFixed(4)}`,
          description: `${hub.name} has structural hub leverage ${hub.score.toFixed(2)} (${hub.inDeg} direct callers, betweenness ${hub.betweenness.toFixed(2)}, ${hub.upstream} upstream callers).`,
          explanation: topHubs.length === 1
            ? `Sole critical hub contributes ${dim2Weighted.toFixed(2)}/${weights.criticality} weighted points.`
            : `Top-${topHubs.length} hub participating in 0.60*peak + 0.40*mean_top3 aggregation (${dim2Weighted.toFixed(2)}/${weights.criticality} dimension pts; non-additive across hubs).`,
          evidence_refs: relatedIds.slice(0, 6),
          supporting_relationship_ids: relIds,
          source_locations: locs,
          confidence: prov.confidence,
          evidence_completeness: prov.completeness,
          limitations: 'Excludes binary SPOF flags to prevent double-counting; evaluates topological leverage only.',
          calculation_version: UNIFIED_RISK_FORMULA_VERSION,
        });
      }
    }

    // 3. Structural Articulation & SPOF Candidates
    for (const spof of opSpofs) {
      const incRels = (incomingByTarget.get(spof.component_id) || []).slice().sort((a, b) => cmpStr(a.id, b.id));
      const spofEnt = entityMap.get(spof.component_id);
      const relatedIds = Array.from(new Set(spof.severed_components || [])).sort(cmpStr);
      const relIds = Array.from(new Set(incRels.map((r) => r.id))).sort(cmpStr);
      const prov = summarizeProvenance(
        incRels,
        entityIdSet,
        checkMissingProvenance,
        spofEnt ? [spofEnt] : [],
        isCodebaseInput
      );
      const locs = dedupeSourceLocations([
        ...incRels.map(buildRelSourceLocation),
        spofEnt ? buildEntitySourceLocation(spofEnt) : null,
      ], 12);
      findings.push({
        id: `spof-${spof.component_id}`,
        dimension: 'spof',
        title: `Operational SPOF Candidate: ${spof.name}`,
        severity: spof.severity === 'NONE' ? 'LOW' : (spof.severity as RiskLevel),
        component_id: spof.component_id,
        component_name: spof.name,
        related_component_ids: relatedIds,
        risk_contribution: opSpofs.length === 1 ? dim3Weighted : null,
        dimension_weighted_score: dim3Weighted,
        dimension_weight: weights.spof,
        triggering_condition:
          spof.spof_type === 'SHARED_DATASTORE'
            ? `Shared terminal sink with ${spof.distinct_direct_callers_count ?? 0} distinct callers (out_deg=0)`
            : `Counterfactual removal severs ${spof.disconnected_paths_count} directed path(s) affecting ${spof.affected_components_count} component(s)`,
        description: spof.explanation,
        explanation: opSpofs.length === 1
          ? `Sole operational SPOF contributes ${dim3Weighted.toFixed(2)}/${weights.spof} weighted points.`
          : `One of ${opSpofs.length} operational SPOFs sharing ${dim3Weighted.toFixed(2)}/${weights.spof} dimension pts via capped severity prevalence and max severed reach.`,
        evidence_refs: spof.severed_component_names.slice(0, 4),
        supporting_relationship_ids: relIds,
        source_locations: locs,
        confidence: prov.confidence,
        evidence_completeness: prov.completeness,
        limitations: 'Static structural articulation does not verify active-active failover replicas.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }
    const excludedArticulations = (analysis.spofs || []).filter(
      (s) => (s.is_structural_articulation_point || s.is_dependency_critical) && !(s.is_operational_spof_candidate ?? s.is_spof)
    );
    for (const art of excludedArticulations) {
      const incRels = (incomingByTarget.get(art.component_id) || []).slice().sort((a, b) => cmpStr(a.id, b.id));
      const artEnt = entityMap.get(art.component_id);
      const relatedIds = Array.from(new Set(art.severed_components || [])).sort(cmpStr);
      const relIds = Array.from(new Set(incRels.map((r) => r.id))).sort(cmpStr);
      const prov = summarizeProvenance(
        incRels,
        entityIdSet,
        checkMissingProvenance,
        artEnt ? [artEnt] : [],
        isCodebaseInput
      );
      const locs = dedupeSourceLocations([
        ...incRels.map(buildRelSourceLocation),
        artEnt ? buildEntitySourceLocation(artEnt) : null,
      ], 12);
      findings.push({
        id: `spof-artifact-${art.component_id}`,
        dimension: 'spof',
        title: `Structural Articulation Artifact (Non-Runtime): ${art.name}`,
        severity: 'LOW',
        component_id: art.component_id,
        component_name: art.name,
        related_component_ids: relatedIds,
        risk_contribution: 0.0,
        dimension_weighted_score: dim3Weighted,
        dimension_weight: weights.spof,
        triggering_condition: `Excluded from operational SPOF score (${art.component_category || 'artifact'}): bridges ${art.disconnected_paths_count} static path(s)`,
        description: art.explanation,
        explanation: 'Classified as non-runtime code/type/route artifact; contributes 0.0 operational SPOF points.',
        evidence_refs: art.severed_component_names.slice(0, 4),
        supporting_relationship_ids: relIds,
        source_locations: locs,
        confidence: prov.confidence,
        evidence_completeness: prov.completeness,
        limitations: 'Excluded from operational SPOF scoring because artifact is not an independently deployable runtime process.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    // 4. Cyclic Dependencies
    const simpleCycles = complexity.simple_cycles || [];
    const singleUniqueCycle = simpleCycles.length === 1 && cyclicNodes.size <= simpleCycles[0].length;
    for (let i = 0; i < simpleCycles.length; i++) {
      const cycle = simpleCycles[i];
      const names = cycle.map((id) => entityMap.get(id)?.name || id);
      const cycleRels: ArchitectureRelationship[] = [];
      for (let k = 0; k < cycle.length; k++) {
        const u = cycle[k];
        const v = cycle[(k + 1) % cycle.length];
        for (const r of pairRelsMap.get(`${u}\0${v}`) || []) {
          cycleRels.push(r);
        }
      }
      cycleRels.sort((a, b) => cmpStr(a.id, b.id));
      const relIds = Array.from(new Set(cycleRels.map((r) => r.id))).sort(cmpStr);
      const relatedIds = Array.from(new Set(cycle)).sort(cmpStr);
      const prov = summarizeProvenance(
        cycleRels,
        entityIdSet,
        checkMissingProvenance,
        relatedIds.map((id) => entityMap.get(id)!).filter(Boolean),
        isCodebaseInput
      );
      findings.push({
        id: `cycle-${i}`,
        dimension: 'cycles',
        title: `Circular Dependency Loop (${cycle.length} components)`,
        severity: dim4Norm >= 0.7 ? 'CRITICAL' : dim4Norm >= 0.5 ? 'HIGH' : 'MEDIUM',
        component_id: cycle[0],
        component_name: names[0],
        related_component_ids: relatedIds,
        risk_contribution: singleUniqueCycle ? dim4Weighted : null,
        dimension_weighted_score: dim4Weighted,
        dimension_weight: weights.cycles,
        triggering_condition: `Directed feedback cycle of ${cycle.length} component(s); cyclic_nodes=${cyclicNodes.size}/${N}`,
        description: `Directed feedback cycle: ${[...names, names[0]].join(' -> ')}.`,
        explanation: singleUniqueCycle
          ? `Sole cycle contributes ${dim4Weighted.toFixed(2)}/${weights.cycles} weighted points.`
          : `Part of ${simpleCycles.length} cycle(s) sharing ${dim4Weighted.toFixed(2)}/${weights.cycles} dimension pts.`,
        evidence_refs: cycle,
        supporting_relationship_ids: relIds,
        source_locations: dedupeSourceLocations(cycleRels.map(buildRelSourceLocation), 12),
        confidence: prov.confidence,
        evidence_completeness: prov.completeness,
        limitations: 'Reflects static directed dependency loops; runtime call conditions may skip feedback edges.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }
    if (cyclicNodes.size > 0 && simpleCycles.length === 0) {
      const sortedCyclic = Array.from(cyclicNodes).sort(cmpStr);
      const sccRels = validDepRels
        .filter((r) => cyclicNodes.has(r.source) && cyclicNodes.has(r.target))
        .sort((a, b) => cmpStr(a.id, b.id));
      const relIds = Array.from(new Set(sccRels.map((r) => r.id))).sort(cmpStr);
      const prov = summarizeProvenance(
        sccRels,
        entityIdSet,
        checkMissingProvenance,
        sortedCyclic.map((id) => entityMap.get(id)!).filter(Boolean),
        isCodebaseInput
      );
      findings.push({
        id: 'cycle-scc-0',
        dimension: 'cycles',
        title: `Strongly Connected Cycle Component (${sortedCyclic.length} components)`,
        severity: classifyNormalizedRiskLevel(dim4Norm),
        component_id: sortedCyclic[0],
        component_name: entityMap.get(sortedCyclic[0])?.name || sortedCyclic[0],
        related_component_ids: sortedCyclic,
        risk_contribution: dim4Weighted,
        dimension_weighted_score: dim4Weighted,
        dimension_weight: weights.cycles,
        triggering_condition: `Tarjan SCC identified ${sortedCyclic.length} cyclic node(s)`,
        description: `Circular dependency subgraph involving: ${sortedCyclic.map((id) => entityMap.get(id)?.name || id).join(', ')}.`,
        evidence_refs: sortedCyclic,
        supporting_relationship_ids: relIds,
        source_locations: dedupeSourceLocations(sccRels.map(buildRelSourceLocation), 12),
        confidence: prov.confidence,
        evidence_completeness: prov.completeness,
        limitations: 'Reflects static directed dependency loops; runtime call conditions may skip feedback edges.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    // 5. External Dependency Exposure
    if (externalEntities.length > 0) {
      const extWithCallers = externalEntities
        .map((ext) => {
          const extRels = validDepRels
            .filter((r) => r.target === ext.id && !extIdSet.has(r.source))
            .sort((a, b) => cmpStr(a.id, b.id));
          const callers = Array.from(new Set(extRels.map((r) => r.source))).sort(cmpStr);
          return { ext, extRels, callers };
        })
        .sort((a, b) => b.callers.length - a.callers.length || cmpStr(a.ext.id, b.ext.id));

      for (const item of extWithCallers) {
        const relIds = Array.from(new Set(item.extRels.map((r) => r.id))).sort(cmpStr);
        const prov = summarizeProvenance(
          item.extRels,
          entityIdSet,
          checkMissingProvenance,
          [item.ext],
          isCodebaseInput
        );
        const locs = dedupeSourceLocations([
          ...item.extRels.map(buildRelSourceLocation),
          buildEntitySourceLocation(item.ext),
        ], 12);
        findings.push({
          id: `ext-${item.ext.id}`,
          dimension: 'external_exposure',
          title: `External Boundary Exposure: ${item.ext.name}`,
          severity: classifyNormalizedRiskLevel(dim5Norm),
          component_id: item.ext.id,
          component_name: item.ext.name,
          related_component_ids: item.callers,
          risk_contribution: externalEntities.length === 1 ? dim5Weighted : null,
          dimension_weighted_score: dim5Weighted,
          dimension_weight: weights.external_exposure,
          triggering_condition: `External boundary entity targeted by ${item.callers.length} internal caller(s)`,
          description:
            item.callers.length > 0
              ? `External system ${item.ext.name} (${item.ext.technology}) is called by ${item.callers.length} internal component(s): ${item.callers.map((id) => entityMap.get(id)?.name || id).join(', ')}.`
              : `External boundary ${item.ext.name} (${item.ext.technology}) declared with 0 mapped internal callers.`,
          explanation: externalEntities.length === 1
            ? `Sole external boundary contributes ${dim5Weighted.toFixed(2)}/${weights.external_exposure} weighted points.`
            : `One of ${externalEntities.length} external boundaries contributing ${dim5Weighted.toFixed(2)}/${weights.external_exposure} dimension pts.`,
          evidence_refs: relIds.length > 0 ? relIds.slice(0, 6) : [item.ext.name],
          supporting_relationship_ids: relIds,
          source_locations: locs,
          confidence: prov.confidence,
          evidence_completeness: prov.completeness,
          limitations: 'Measures boundary exposure without SLA uptime, circuit-breaker, or timeout verification.',
          calculation_version: UNIFIED_RISK_FORMULA_VERSION,
        });
      }
    }

    // 6. Dependency Depth & Propagation
    if (dim6Weighted > 0 && E_unique > 0) {
      const candidatePool = evalEntities.length > 0 ? evalEntities : entities;
      let peakEnt = candidatePool[0];
      let peakDepthVal = -1;
      let peakUpVal = -1;
      for (const ent of candidatePool) {
        const m = metricsMap[ent.id];
        const dVal = Math.max(m?.max_dependency_depth || 0, m?.max_propagation_depth || 0);
        const uVal = m?.upstream_callers_count || 0;
        if (
          dVal > peakDepthVal ||
          (dVal === peakDepthVal && uVal > peakUpVal) ||
          (dVal === peakDepthVal && uVal === peakUpVal && ent.id < (peakEnt?.id || ''))
        ) {
          peakDepthVal = dVal;
          peakUpVal = uVal;
          peakEnt = ent;
        }
      }
      const peakMetrics = peakEnt ? metricsMap[peakEnt.id] : undefined;
      const chain =
        peakMetrics && (peakMetrics.max_propagation_depth || 0) > (peakMetrics.max_dependency_depth || 0)
          ? peakMetrics.longest_upstream_path || []
          : peakMetrics?.longest_downstream_path || [];
      const chainRels: ArchitectureRelationship[] = [];
      for (let k = 0; k < chain.length - 1; k++) {
        for (const r of pairRelsMap.get(`${chain[k]}\0${chain[k + 1]}`) || []) {
          chainRels.push(r);
        }
      }
      chainRels.sort((a, b) => cmpStr(a.id, b.id));
      const relIds = Array.from(new Set(chainRels.map((r) => r.id))).sort(cmpStr);
      const relatedIds = Array.from(new Set(chain)).sort(cmpStr);
      const prov = summarizeProvenance(
        chainRels,
        entityIdSet,
        checkMissingProvenance,
        relatedIds.map((id) => entityMap.get(id)!).filter(Boolean),
        isCodebaseInput
      );
      findings.push({
        id: 'finding-depth-propagation',
        dimension: 'depth_propagation',
        title: `Deep Dependency Propagation Chain (Max Depth ${maxDepth} hops)`,
        severity: classifyNormalizedRiskLevel(dim6Norm),
        component_id: peakEnt?.id,
        component_name: peakEnt?.name,
        related_component_ids: relatedIds,
        risk_contribution: dim6Weighted,
        dimension_weighted_score: dim6Weighted,
        dimension_weight: weights.depth_propagation,
        triggering_condition: `max_dependency_depth=${maxDepth}, mean_blast_ratio=${(meanBlastRatio * 100).toFixed(1)}%`,
        description:
          chain.length > 1
            ? `Longest DAG chain spans ${maxDepth} hop(s) along ${chain.map((id) => entityMap.get(id)?.name || id).join(' -> ')} (mean transitive caller ratio ${(meanBlastRatio * 100).toFixed(1)}%).`
            : `Longest DAG chain spans ${maxDepth} hop(s) with mean transitive caller ratio ${(meanBlastRatio * 100).toFixed(1)}%.`,
        explanation: `Full propagation dimension contributes ${dim6Weighted.toFixed(2)}/${weights.depth_propagation} weighted points.`,
        evidence_refs: relIds.length > 0 ? relIds.slice(0, 6) : chain,
        supporting_relationship_ids: relIds,
        source_locations: dedupeSourceLocations(chainRels.map(buildRelSourceLocation), 12),
        confidence: prov.confidence,
        evidence_completeness: prov.completeness,
        limitations: 'Assumes synchronous failure propagation unless asynchronous decoupling is explicitly modeled.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    // 7. Broken or Fragile Dependencies & Evidence Gaps (granular sub-findings)
    const unresolvedRels: ArchitectureRelationship[] = [];
    const lowConfRels: ArchitectureRelationship[] = [];
    const missingEvRels: ArchitectureRelationship[] = [];
    for (const rel of validDepRels) {
      const resStatus = (rel.resolutionStatus || rel.sourceEvidence?.resolutionStatus || '').toUpperCase();
      if (resStatus === 'UNRESOLVED' || resStatus === 'AMBIGUOUS') {
        unresolvedRels.push(rel);
      }
      const { label, score } = extractConfidenceInfo(rel);
      if (label === 'LOW' || (score !== null && score < 0.5)) {
        lowConfRels.push(rel);
      }
      const hasFile = Boolean(rel.sourceEvidence?.file);
      const hasConf = label !== null || score !== null;
      if (checkMissingProvenance && !hasFile && !hasConf) {
        missingEvRels.push(rel);
      }
    }

    const brokenDeps = options?.brokenDependencies || [];
    const brokenSubCount = [
      extraBrokenCount > 0,
      danglingRels.length > 0,
      unresolvedRels.length > 0,
      lowConfRels.length > 0,
      missingEvRels.length > 0,
      isLimitedArch,
    ].filter(Boolean).length;
    const brokenRiskContrib = brokenSubCount === 1 ? dim7Weighted : null;

    if (extraBrokenCount > 0) {
      const callerEntities = entities.filter((e) => brokenDeps.some((b) => b.callerName === e.name));
      findings.push({
        id: 'broken-fragile-removed',
        dimension: 'broken_fragile',
        title: `Broken Required Dependency Targets (${extraBrokenCount})`,
        severity: classifyNormalizedRiskLevel(Math.max(dim7Norm, 0.5)),
        component_id: callerEntities[0]?.id,
        component_name: callerEntities[0]?.name,
        related_component_ids: callerEntities.map((e) => e.id).sort(),
        risk_contribution: brokenRiskContrib,
        dimension_weighted_score: dim7Weighted,
        dimension_weight: weights.broken_fragile,
        triggering_condition: `${extraBrokenCount} required dependency target(s) removed while caller(s) remain active`,
        description: `Active callers still depend on removed targets: ${brokenDeps.map((b) => `${b.callerName} -> ${b.missingTargetName}`).join(', ')}.`,
        evidence_refs: brokenDeps.map((b) => `${b.callerName}->${b.missingTargetName}`),
        supporting_relationship_ids: [],
        source_locations: dedupeSourceLocations(callerEntities.map(buildEntitySourceLocation), 12),
        confidence: 'HIGH',
        evidence_completeness: callerEntities.some((e) => Boolean(e.sourceEvidence?.file || e.metadata?.filePath)) || !isCodebaseInput ? 1.0 : 0.0,
        limitations: 'Simulated/diff structural breakage identified from remaining dependency declarations.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    if (danglingRels.length > 0) {
      const sortedDangling = [...danglingRels].sort((a, b) => cmpStr(a.id, b.id));
      const relIds = sortedDangling.map((r) => r.id);
      const relatedIds = Array.from(
        new Set(sortedDangling.flatMap((r) => [r.source, r.target]).filter((id) => entityIdSet.has(id)))
      ).sort(cmpStr);
      findings.push({
        id: 'broken-fragile-dangling',
        dimension: 'broken_fragile',
        title: `Dangling Relationship Endpoints (${danglingRels.length})`,
        severity: classifyNormalizedRiskLevel(dim7Norm),
        component_id: relatedIds[0],
        component_name: relatedIds[0] ? entityMap.get(relatedIds[0])?.name : undefined,
        related_component_ids: relatedIds,
        risk_contribution: brokenRiskContrib,
        dimension_weighted_score: dim7Weighted,
        dimension_weight: weights.broken_fragile,
        triggering_condition: `${danglingRels.length} relationship(s) reference missing source or target entities`,
        description: `${danglingRels.length} relationship(s) reference endpoints absent from entities: ${relIds.slice(0, 5).join(', ')}.`,
        evidence_refs: relIds.slice(0, 6),
        supporting_relationship_ids: relIds,
        source_locations: dedupeSourceLocations(sortedDangling.map(buildRelSourceLocation), 12),
        confidence: 'HIGH',
        evidence_completeness: 0.0,
        limitations: 'Missing target entities prevent end-to-end topology resolution.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    if (unresolvedRels.length > 0) {
      const sortedUnres = [...unresolvedRels].sort((a, b) => cmpStr(a.id, b.id));
      const relIds = sortedUnres.map((r) => r.id);
      const relatedIds = Array.from(new Set(sortedUnres.flatMap((r) => [r.source, r.target]))).sort(cmpStr);
      const prov = summarizeProvenance(sortedUnres, entityIdSet, checkMissingProvenance, [], isCodebaseInput);
      findings.push({
        id: 'broken-fragile-unresolved',
        dimension: 'broken_fragile',
        title: `Unresolved or Ambiguous Static References (${unresolvedRels.length})`,
        severity: classifyNormalizedRiskLevel(dim7Norm),
        component_id: relatedIds[0],
        component_name: relatedIds[0] ? entityMap.get(relatedIds[0])?.name : undefined,
        related_component_ids: relatedIds,
        risk_contribution: brokenRiskContrib,
        dimension_weighted_score: dim7Weighted,
        dimension_weight: weights.broken_fragile,
        triggering_condition: `${unresolvedRels.length} dependency edge(s) marked UNRESOLVED or AMBIGUOUS`,
        description: `${unresolvedRels.length} dependency edge(s) could not be uniquely resolved statically (UNRESOLVED/AMBIGUOUS).`,
        evidence_refs: relIds.slice(0, 6),
        supporting_relationship_ids: relIds,
        source_locations: dedupeSourceLocations(sortedUnres.map(buildRelSourceLocation), 12),
        confidence: prov.confidence,
        evidence_completeness: 0.0,
        limitations: 'Indicates static symbol resolution ambiguity rather than confirmed runtime invocation failure.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    if (lowConfRels.length > 0) {
      const sortedLow = [...lowConfRels].sort((a, b) => cmpStr(a.id, b.id));
      const relIds = sortedLow.map((r) => r.id);
      const relatedIds = Array.from(new Set(sortedLow.flatMap((r) => [r.source, r.target]))).sort(cmpStr);
      const prov = summarizeProvenance(sortedLow, entityIdSet, checkMissingProvenance, [], isCodebaseInput);
      findings.push({
        id: 'broken-fragile-low-confidence',
        dimension: 'broken_fragile',
        title: `Low-Confidence Dependency Edges (${lowConfRels.length})`,
        severity: classifyNormalizedRiskLevel(dim7Norm),
        component_id: relatedIds[0],
        component_name: relatedIds[0] ? entityMap.get(relatedIds[0])?.name : undefined,
        related_component_ids: relatedIds,
        risk_contribution: brokenRiskContrib,
        dimension_weighted_score: dim7Weighted,
        dimension_weight: weights.broken_fragile,
        triggering_condition: `${lowConfRels.length} dependency edge(s) carry LOW confidence or score < 0.5`,
        description: `${lowConfRels.length} dependency edge(s) rely on low-confidence static inference.`,
        evidence_refs: relIds.slice(0, 6),
        supporting_relationship_ids: relIds,
        source_locations: dedupeSourceLocations(sortedLow.map(buildRelSourceLocation), 12),
        confidence: 'LOW',
        evidence_completeness: prov.completeness,
        limitations: 'Low-confidence static heuristic links require manual code verification.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    if (missingEvRels.length > 0) {
      const sortedMiss = [...missingEvRels].sort((a, b) => cmpStr(a.id, b.id));
      const relIds = sortedMiss.map((r) => r.id);
      const relatedIds = Array.from(new Set(sortedMiss.flatMap((r) => [r.source, r.target]))).sort(cmpStr);
      findings.push({
        id: 'broken-fragile-missing-evidence',
        dimension: 'broken_fragile',
        title: `Dependencies Lacking File & Confidence Evidence (${missingEvRels.length})`,
        severity: classifyNormalizedRiskLevel(dim7Norm),
        component_id: relatedIds[0],
        component_name: relatedIds[0] ? entityMap.get(relatedIds[0])?.name : undefined,
        related_component_ids: relatedIds,
        risk_contribution: brokenRiskContrib,
        dimension_weighted_score: dim7Weighted,
        dimension_weight: weights.broken_fragile,
        triggering_condition: `${missingEvRels.length} dependency edge(s) lack both file evidence and confidence metadata`,
        description: `${missingEvRels.length} dependency edge(s) in provenance-checked model lack source file and confidence attribution.`,
        evidence_refs: relIds.slice(0, 6),
        supporting_relationship_ids: relIds,
        source_locations: [],
        confidence: 'UNAVAILABLE',
        evidence_completeness: 0.0,
        limitations: 'Absence of extracted source file and confidence prevents line-level traceability.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    if (isLimitedArch) {
      findings.push({
        id: 'broken-fragile-limited-arch',
        dimension: 'broken_fragile',
        title: 'Limited Architecture Coverage Reported',
        severity: classifyNormalizedRiskLevel(dim7Norm),
        related_component_ids: [],
        risk_contribution: brokenRiskContrib,
        dimension_weighted_score: dim7Weighted,
        dimension_weight: weights.broken_fragile,
        triggering_condition: 'architecture.isLimitedArchitecture == true (+0.30 Dim 7 penalty)',
        description: activeModel.limitedArchitectureReason || 'Limited architecture extraction coverage reported.',
        evidence_refs: ['limited-architecture'],
        supporting_relationship_ids: [],
        source_locations: [],
        confidence: 'LOW',
        evidence_completeness: evidenceCompleteness,
        limitations: 'Partial repository coverage means unparsed dependencies may exist outside analyzed files.',
        calculation_version: UNIFIED_RISK_FORMULA_VERSION,
      });
    }

    // Compute deterministic Component-Level Local 7-Dimension Exposure Attributions
    const componentAttributions: Record<string, ComponentRiskAttribution> = {};
    const validRelByNode = new Map<string, ArchitectureRelationship[]>();
    const danglingByNode = new Map<string, ArchitectureRelationship[]>();
    for (const rel of validDepRels) {
      if (!validRelByNode.has(rel.source)) validRelByNode.set(rel.source, []);
      validRelByNode.get(rel.source)!.push(rel);
      if (rel.target !== rel.source) {
        if (!validRelByNode.has(rel.target)) validRelByNode.set(rel.target, []);
        validRelByNode.get(rel.target)!.push(rel);
      }
    }
    for (const rel of danglingRels) {
      if (entityIdSet.has(rel.source)) {
        if (!danglingByNode.has(rel.source)) danglingByNode.set(rel.source, []);
        danglingByNode.get(rel.source)!.push(rel);
      }
      if (rel.target !== rel.source && entityIdSet.has(rel.target)) {
        if (!danglingByNode.has(rel.target)) danglingByNode.set(rel.target, []);
        danglingByNode.get(rel.target)!.push(rel);
      }
    }

    const opSpofMap = new Map(opSpofs.map((s) => [s.component_id, s]));
    const hubMap = new Map(hubScores.map((h) => [h.id, h.score]));

    for (const ent of entities) {
      const cls = classifyComponent(ent);
      const m = metricsMap[ent.id];
      const incValidRels = (validRelByNode.get(ent.id) || []).slice().sort((a, b) => cmpStr(a.id, b.id));
      const nodeDangling = danglingByNode.get(ent.id) || [];
      const nodeBrokenCount =
        nodeDangling.length + brokenDeps.filter((b) => b.callerName === ent.name).length;

      const cDim1 =
        E_unique > 0 && N > 1
          ? roundHalfUp(clamp01((m?.total_degree || 0) / 5.0) * weights.coupling, 2)
          : 0.0;
      const cDim2 =
        E_unique > 0 && evalIdSet.has(ent.id)
          ? roundHalfUp(clamp01(hubMap.get(ent.id) || 0.0) * weights.criticality, 2)
          : 0.0;
      const spofItem = opSpofMap.get(ent.id);
      const cDim3 = spofItem
        ? roundHalfUp(
            clamp01(
              0.60 * (SPOF_SEVERITY_WEIGHT[spofItem.severity] ?? 0.5) +
                0.40 * clamp01((spofItem.affected_components_count || 0) / spofReachCap)
            ) * weights.spof,
            2
          )
        : 0.0;
      const cDim4 = cyclicNodes.has(ent.id) ? roundHalfUp(1.0 * weights.cycles, 2) : 0.0;

      let cDim5Norm = 0.0;
      if (extIdSet.has(ent.id)) {
        const callersToThisExt = new Set(
          incValidRels
            .filter((r) => r.target === ent.id && !extIdSet.has(r.source))
            .map((r) => r.source)
        );
        if (callersToThisExt.size > 0) {
          cDim5Norm = clamp01(0.55 + 0.45 * clamp01(callersToThisExt.size / internalPoolCount));
        }
      } else {
        const extTargets = new Set(
          incValidRels
            .filter((r) => r.source === ent.id && extIdSet.has(r.target))
            .map((r) => r.target)
        );
        if (extTargets.size > 0) {
          cDim5Norm = clamp01(extTargets.size / Math.max(2.0, externalEntities.length));
        }
      }
      const cDim5 = roundHalfUp(cDim5Norm * weights.external_exposure, 2);

      let cDim6Norm = 0.0;
      if (E_unique > 0 && N > 1 && incValidRels.length > 0) {
        const nodeMaxChain = Math.max(m?.max_dependency_depth || 0, m?.max_propagation_depth || 0);
        const nodeBlastRatio = (m?.upstream_callers_count || 0) / Math.max(3.0, N - 1);
        cDim6Norm = clamp01(
          0.60 * clamp01(Math.max(0, nodeMaxChain - 1) / 5.0) +
            0.40 * clamp01(nodeBlastRatio / 0.50)
        );
      }
      const cDim6 = roundHalfUp(cDim6Norm * weights.depth_propagation, 2);

      let nodeUnres = 0;
      let nodeLowConf = 0;
      let nodeMissEv = 0;
      for (const r of incValidRels) {
        const rs = (r.resolutionStatus || r.sourceEvidence?.resolutionStatus || '').toUpperCase();
        if (rs === 'UNRESOLVED' || rs === 'AMBIGUOUS') nodeUnres += 1;
        const { label, score } = extractConfidenceInfo(r);
        if (label === 'LOW' || (score !== null && score < 0.5)) nodeLowConf += 1;
        const hasF = Boolean(r.sourceEvidence?.file);
        const hasC = label !== null || score !== null;
        if (checkMissingProvenance && !hasF && !hasC) nodeMissEv += 1;
      }
      const nodeDenom = Math.max(1, incValidRels.length + nodeBrokenCount);
      const nodeBrokenSev =
        nodeBrokenCount > 0
          ? clamp01(0.45 + 0.55 * clamp01(nodeBrokenCount / Math.max(2.0, 0.30 * Math.max(1, incValidRels.length))))
          : 0.0;
      const nodeFragileW = (0.75 * nodeUnres + 0.50 * nodeLowConf + 0.35 * nodeMissEv) / Math.max(2.0, nodeDenom);
      const cDim7Norm = clamp01(
        nodeBrokenSev + Math.min(1.0 - nodeBrokenSev, nodeFragileW + limitedPenalty + signalPenalty)
      );
      const cDim7 = roundHalfUp(cDim7Norm * weights.broken_fragile, 2);

      const dimScoresMap: Record<RiskDimensionKey, number> = {
        coupling: cDim1,
        criticality: cDim2,
        spof: cDim3,
        cycles: cDim4,
        external_exposure: cDim5,
        depth_propagation: cDim6,
        broken_fragile: cDim7,
      };
      const localTotal = Math.max(
        0.0,
        Math.min(
          100.0,
          roundHalfUp(
            cDim1 + cDim2 + cDim3 + cDim4 + cDim5 + cDim6 + cDim7,
            1
          )
        )
      );
      let compEvCompleteness = 1.0;
      if (isLimitedArch) {
        compEvCompleteness = 0.5;
      } else if (checkMissingProvenance && incValidRels.length + nodeBrokenCount > 0) {
        compEvCompleteness = clamp01(
          1.0 - (nodeBrokenCount + nodeUnres + nodeMissEv) / Math.max(1, incValidRels.length + nodeBrokenCount)
        );
      } else if (nodeBrokenCount > 0) {
        compEvCompleteness = clamp01(1.0 - nodeBrokenCount / nodeDenom);
      } else if (incValidRels.length === 0 && isCodebaseInput && !ent.sourceEvidence?.file && !ent.metadata?.filePath) {
        compEvCompleteness = 0.5;
      }
      compEvCompleteness = roundHalfUp(compEvCompleteness, 2);

      const relatedFindingIds = findings
        .filter((f) => f.component_id === ent.id || f.related_component_ids?.includes(ent.id))
        .map((f) => f.id);
      const compLocs = dedupeSourceLocations(
        [
          buildEntitySourceLocation(ent),
          ...incValidRels.map(buildRelSourceLocation),
          ...nodeDangling.map(buildRelSourceLocation),
        ],
        8
      );

      componentAttributions[ent.id] = {
        component_id: ent.id,
        component_name: ent.name,
        component_type: ent.type,
        component_category: cls.component_category,
        is_runtime_component: cls.is_runtime_component,
        operational_spof_eligible: cls.operational_spof_eligible,
        local_score_0_to_100: localTotal,
        risk_level: classifyRiskLevel(localTotal),
        dimension_scores: dimScoresMap,
        evidence_completeness: compEvCompleteness,
        finding_ids: relatedFindingIds,
        source_locations: compLocs,
        attribution_basis: 'local_7dim_exposure_v1',
        limitations:
          'Evaluates the 7 Phase 2 dimensions on component-scoped topology and incident edges; global metrics are nonlinear so component scores do not sum to system_risk.score.',
      };
    }

    const summary =
      `Composite Structural Risk Score: ${totalScore}/100 [${overallLevel}] ` +
      `(Status: ${assessmentStatus}, Evidence Completeness: ${Math.round(evidenceCompleteness * 100)}%).`;

    return {
      score: totalScore,
      risk_level: overallLevel,
      assessment_status: assessmentStatus,
      evidence_completeness: evidenceCompleteness,
      missing_signals: Array.from(new Set(missingSignals)),
      formula_version: UNIFIED_RISK_FORMULA_VERSION,
      weights,
      dimensions,
      findings,
      component_attributions: componentAttributions,
      summary,
    };
  }

  /**
   * Projects canonical component_attributions into ComponentRiskSummary records,
   * replacing the legacy 3-factor heuristic while preserving backward-compatible fields.
   */
  static buildComponentRiskSummaries(
    analysis: Objective2AnalysisResult,
    assessment: UnifiedRiskAssessment
  ): Record<string, Objective2AnalysisResult['component_risks'][string]> {
    const out: Record<string, Objective2AnalysisResult['component_risks'][string]> = {};
    const critMap = new Map((analysis.critical_components || []).map((c) => [c.component_id, c]));
    const spofMap = new Map((analysis.spofs || []).map((s) => [s.component_id, s]));
    const cyclicNodes = computeCyclicNodesFromMetrics(analysis);
    const attrs = assessment.component_attributions || {};

    for (const ent of analysis.architecture?.entities || []) {
      const cid = ent.id;
      const attr = attrs[cid];
      const crit = critMap.get(cid);
      const isSpof = spofMap.get(cid)?.is_spof || false;
      const isCritical = crit ? crit.criticality_tier === 'CRITICAL' || crit.criticality_tier === 'HIGH' : false;
      const isInCycle = cyclicNodes.has(cid);
      const localScore = attr ? attr.local_score_0_to_100 : 0.0;
      const riskScoreNorm = roundHalfUp(Math.min(1.0, localScore / 100.0), 3);
      const riskLevel = attr ? attr.risk_level : classifyRiskLevel(localScore);

      const ev: string[] = [];
      if (attr) {
        const ds = attr.dimension_scores;
        if (ds.spof > 0) ev.push(`Operational SPOF candidate exposure (${ds.spof.toFixed(1)}/20 pts).`);
        if (ds.cycles > 0) ev.push(`Participates in a circular dependency cycle (${ds.cycles.toFixed(1)}/16 pts).`);
        if (ds.criticality > 0) ev.push(`Structural hub criticality leverage (${ds.criticality.toFixed(1)}/16 pts).`);
        if (ds.broken_fragile > 0) ev.push(`Broken, dangling, or incomplete dependency evidence (${ds.broken_fragile.toFixed(1)}/14 pts).`);
        if (ds.depth_propagation > 0) ev.push(`Propagation chain & upstream blast exposure (${ds.depth_propagation.toFixed(1)}/10 pts).`);
        if (ds.external_exposure > 0) ev.push(`External third-party boundary exposure (${ds.external_exposure.toFixed(1)}/8 pts).`);
        if (ds.coupling > 0) ev.push(`Component dependency coupling (${ds.coupling.toFixed(1)}/16 pts).`);
      }
      if (ev.length === 0) {
        ev.push('No structural risk dimensions triggered (isolated or zero incident risk).');
      }

      out[cid] = {
        component_id: cid,
        name: ent.name,
        type: ent.type,
        risk_level: riskLevel,
        risk_score: riskScoreNorm,
        is_spof: isSpof,
        is_critical: isCritical,
        is_in_cycle: isInCycle,
        evidence: ev,
        dimension_scores: attr?.dimension_scores,
        evidence_completeness: attr?.evidence_completeness,
        attribution_basis: attr?.attribution_basis || 'local_7dim_exposure_v1',
      };
    }
    return out;
  }

  /**
   * Computes canonical delta & itemized Modeled Structural Risk Attribution Ledger between baseline and modified models.
   * Ledger item points decompose exact dimension shifts and sum cleanly to `riskDelta`.
   */
  static computeDeltaAndLedger(
    currentModel: ArchitectureModel,
    currentAnalysis: Objective2AnalysisResult,
    hypotheticalModel: ArchitectureModel,
    hypotheticalAnalysis: Objective2AnalysisResult,
    removedEntities: ArchitectureEntity[] = []
  ): UnifiedRiskDeltaOutput {
    const currAssessment =
      currentAnalysis.system_risk ||
      this.computeUnifiedRisk(currentAnalysis, currentModel);

    // Detect broken required dependencies caused by removing targets while surviving callers remain
    const hypoEntityIds = new Set((hypotheticalModel.entities || []).map((e) => e.id));
    const currentEntityMap = new Map<string, ArchitectureEntity>();
    (currentModel.entities || []).forEach((e) => currentEntityMap.set(e.id, e));

    const brokenDependencies: Array<{ callerName: string; missingTargetName: string }> = [];
    const seenBroken = new Set<string>();
    const currentDepRels = GraphProjectionService.getDependencyRelationships(currentModel);

    for (const rem of removedEntities) {
      for (const rel of currentDepRels) {
        if (rel.target === rem.id && hypoEntityIds.has(rel.source)) {
          const callerName = currentEntityMap.get(rel.source)?.name || rel.source;
          const key = `${callerName}->${rem.name}`;
          if (!seenBroken.has(key)) {
            seenBroken.add(key);
            brokenDependencies.push({ callerName, missingTargetName: rem.name });
          }
        }
      }
    }
    brokenDependencies.sort((a, b) =>
      a.callerName !== b.callerName
        ? cmpStr(a.callerName, b.callerName)
        : cmpStr(a.missingTargetName, b.missingTargetName)
    );

    // Canonical Objective 2 risk evaluates strictly the target/hypothetical model.
    // Unresolved baseline caller contracts are surfaced via brokenDependencies and callerBreakageExposure separately.
    const hypoAssessment =
      hypotheticalAnalysis.system_risk ||
      this.computeUnifiedRisk(hypotheticalAnalysis, hypotheticalModel);

    const currScore = currAssessment.score;
    const hypoScore = hypoAssessment.score;
    const riskDelta = roundHalfUp(hypoScore - currScore, 1);
    const ledger: ModeledRiskFactor[] = [];

    const currDimMap = new Map<RiskDimensionKey, RiskDimensionScore>();
    currAssessment.dimensions.forEach((d) => currDimMap.set(d.key, d));

    for (const hDim of hypoAssessment.dimensions) {
      const cDim = currDimMap.get(hDim.key);
      const pts = roundHalfUp(hDim.weighted_score - (cDim?.weighted_score || 0), 1);

      if (Math.abs(pts) < 0.05) {
        continue;
      }

      if (hDim.key === 'coupling') {
        ledger.push({
          factor: pts > 0 ? 'Increased Dependency Coupling' : 'Reduced Dependency Coupling',
          points: pts,
          description:
            pts > 0
              ? `Dependency coupling contribution shifted from ${cDim?.weighted_score.toFixed(1)} to ${hDim.weighted_score.toFixed(1)} pts.`
              : `Decoupled dependency graph wiring (${cDim?.weighted_score.toFixed(1)} -> ${hDim.weighted_score.toFixed(1)} pts).`,
          evidenceCount: Math.abs(
            Number(hDim.inputs.unique_dependency_edges || 0) - Number(cDim?.inputs.unique_dependency_edges || 0)
          ),
        });
      } else if (hDim.key === 'criticality') {
        ledger.push({
          factor: pts > 0 ? 'Increased Centrality Concentration' : 'Reduced Centrality Concentration',
          points: pts,
          description: `Structural hub criticality shifted from ${cDim?.weighted_score.toFixed(1)} to ${hDim.weighted_score.toFixed(1)} pts.`,
          evidenceCount: 1,
        });
      } else if (hDim.key === 'spof') {
        const diffCount =
          Number(hDim.inputs.operational_spof_count || 0) - Number(cDim?.inputs.operational_spof_count || 0);
        ledger.push({
          factor:
            pts > 0 ? 'Single Point of Failure Exposure Increased' : 'Single Point of Failure Exposure Reduced',
          points: pts,
          description: `Operational SPOF exposure shifted from ${cDim?.weighted_score.toFixed(1)} to ${hDim.weighted_score.toFixed(1)} pts (SPOF count: ${cDim?.inputs.operational_spof_count ?? 0} -> ${hDim.inputs.operational_spof_count ?? 0}).`,
          evidenceCount: Math.abs(diffCount) || 1,
        });
      } else if (hDim.key === 'cycles') {
        const diffCycles =
          Number(hDim.inputs.cycles_count || 0) - Number(cDim?.inputs.cycles_count || 0);
        ledger.push({
          factor: pts > 0 ? 'Circular Dependency Loop Created' : 'Circular Dependency Resolved',
          points: pts,
          description: `Directed cycle risk shifted from ${cDim?.weighted_score.toFixed(1)} to ${hDim.weighted_score.toFixed(1)} pts (cycles: ${cDim?.inputs.cycles_count ?? 0} -> ${hDim.inputs.cycles_count ?? 0}).`,
          evidenceCount: Math.abs(diffCycles) || 1,
        });
      } else if (hDim.key === 'external_exposure') {
        const diffExt =
          Number(hDim.inputs.external_systems_count || 0) - Number(cDim?.inputs.external_systems_count || 0);
        ledger.push({
          factor: pts > 0 ? 'Third-Party External Exposure Added' : 'External Dependency Exposure Decommissioned',
          points: pts,
          description: `External boundary risk shifted from ${cDim?.weighted_score.toFixed(1)} to ${hDim.weighted_score.toFixed(1)} pts.`,
          evidenceCount: Math.abs(diffExt) || 1,
        });
      } else if (hDim.key === 'depth_propagation') {
        ledger.push({
          factor: pts > 0 ? 'Dependency Chain Depth Increased' : 'Dependency Propagation Depth Reduced',
          points: pts,
          description: `Transitive depth & blast propagation shifted from ${cDim?.weighted_score.toFixed(1)} to ${hDim.weighted_score.toFixed(1)} pts.`,
          evidenceCount: 1,
        });
      } else if (hDim.key === 'broken_fragile') {
        ledger.push({
          factor: 'Dependency Evidence Stability Shift',
          points: pts,
          description: `Broken/fragile dependency contribution shifted from ${cDim?.weighted_score.toFixed(1)} to ${hDim.weighted_score.toFixed(1)} pts.`,
          evidenceCount: 1,
        });
      }
    }

    // Reconcile rounding residual so sum(ledger.points) === riskDelta to 1 decimal place
    if (ledger.length > 0) {
      const ledgerSum = roundHalfUp(ledger.reduce((acc, item) => acc + item.points, 0), 1);
      const residual = roundHalfUp(riskDelta - ledgerSum, 1);
      if (Math.abs(residual) >= 0.05) {
        ledger[0].points = roundHalfUp(ledger[0].points + residual, 1);
      }
    } else {
      ledger.push({
        factor: 'Neutral Architecture Adjustment',
        points: riskDelta,
        description: 'Proposed changes produced negligible shift across the 7 canonical structural risk dimensions.',
        evidenceCount: 0,
      });
    }

    const callerBreakageExposure = this.computeCallerBreakageExposure(
      currScore,
      hypoScore,
      brokenDependencies
    );

    return {
      currentAssessment: currAssessment,
      hypotheticalAssessment: hypoAssessment,
      currentRiskScore: currScore,
      hypotheticalRiskScore: hypoScore,
      riskDelta,
      currentRiskLevel: currAssessment.risk_level,
      hypotheticalRiskLevel: classifyRiskLevel(hypoScore),
      brokenDependencies,
      callerBreakageExposure,
      ledger,
    };
  }

  static computeCallerBreakageExposure(
    baselineScore: number,
    canonicalScore: number,
    brokenDependencies: Array<{ callerName: string; missingTargetName: string }>
  ): CallerBreakageExposure {
    const count = brokenDependencies.length;
    const callers = Array.from(
      new Set(brokenDependencies.map((b) => b.callerName).filter(Boolean))
    ).sort();
    const targets = Array.from(
      new Set(brokenDependencies.map((b) => b.missingTargetName).filter(Boolean))
    ).sort();

    if (count === 0) {
      const adj = roundHalfUp(canonicalScore, 1);
      return {
        broken_dependency_count: 0,
        broken_dependencies: [],
        affected_callers: [],
        removed_targets: [],
        contract_breakage_penalty: 0.0,
        exposure_adjusted_score: adj,
        exposure_delta_from_baseline: roundHalfUp(adj - baselineScore, 1),
        exposure_severity: 'NONE',
        has_unresolved_callers: false,
        summary: 'All baseline caller contracts remain resolved.',
      };
    }

    const penalty = roundHalfUp(Math.min(25.0, count * 8.0), 1);
    const floorScore = Math.min(100.0, roundHalfUp(baselineScore + penalty, 1));
    const adjScore = roundHalfUp(Math.max(canonicalScore, floorScore), 1);
    const expDelta = roundHalfUp(adjScore - baselineScore, 1);
    const sev: 'CRITICAL' | 'HIGH' = count >= 2 ? 'CRITICAL' : 'HIGH';
    const pairs = brokenDependencies
      .map((b) => `${b.callerName} -> ${b.missingTargetName}`)
      .join(', ');

    return {
      broken_dependency_count: count,
      broken_dependencies: brokenDependencies.map((b) => ({ ...b })),
      affected_callers: callers,
      removed_targets: targets,
      contract_breakage_penalty: penalty,
      exposure_adjusted_score: adjScore,
      exposure_delta_from_baseline: expDelta,
      exposure_severity: sev,
      has_unresolved_callers: true,
      summary: `${count} unresolved baseline caller contract(s) severed (${pairs}). Canonical structural risk of remaining topology is ${canonicalScore.toFixed(1)}; separate caller-breakage exposure-adjusted reference is ${adjScore.toFixed(1)} (+${expDelta.toFixed(1)} vs baseline).`,
    };
  }
}
