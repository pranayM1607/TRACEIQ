import type {
  ArchitectureEntity,
  ArchitectureModel,
  ArchitectureRelationship,
  ChangeSimulationResult,
  EntityType,
  Objective2AnalysisResult,
  RelationshipType,
} from '../types/architecture';
import {
  computeArchitectureDiff,
  createArchitectureSnapshot,
} from '../engine/architectureDiffEngine';
import { Objective2AnalysisEngine } from '../engine/objective2AnalysisEngine';
import {
  TRACEIQ_REPORT_SCHEMA_VERSION,
  type ReportComparisonSummary,
  type StoredAnalysisRecord,
  type TraceIQReportDocument,
} from './reportTypes';

export interface BaselineParseResult {
  valid: boolean;
  reason?: string;
  label?: string;
  analyzedAt?: string;
  schemaVersion?: string;
  model?: ArchitectureModel;
  simulationResult?: ChangeSimulationResult | null;
}

function isEntityType(val: string): val is EntityType {
  return ['Service', 'API', 'Database', 'Module', 'Library', 'External System', 'Application'].includes(val);
}

export function reconstructModelFromReportDocument(doc: TraceIQReportDocument): ArchitectureModel {
  const entities: ArchitectureEntity[] = (doc.components || []).map((c) => ({
    id: c.id,
    name: c.name,
    type: isEntityType(c.type) ? c.type : 'Service',
    technology: c.technology || 'Unknown',
    source: 'Detected',
    metadata: {
      filePath: c.sourceLocation && c.sourceLocation !== 'Not recorded' ? c.sourceLocation : undefined,
      lineRange: c.lineRange,
    },
  }));

  const relationships: ArchitectureRelationship[] = (doc.relationships?.rows || []).map((r) => ({
    id: r.id,
    source: r.sourceId,
    target: r.targetId,
    type: (r.type || 'DEPENDS_ON') as RelationshipType,
    protocol: r.protocol || undefined,
    relationshipState: r.classification,
    extractionMethod: r.extractionMethod,
    confidence_label: r.confidenceLabel,
    sourceEvidence: {
      file: r.file,
      lineRange: r.lineRange,
      relationshipState: r.classification,
      extractionMethod: r.extractionMethod,
      confidence_label: r.confidenceLabel,
      unresolvedReason: r.unresolvedReason,
    },
  }));

  return {
    systemName: doc.metadata.systemName,
    version: doc.metadata.architectureVersion || '1.0.0',
    extractedAt: doc.metadata.analyzedAt || doc.metadata.generatedAt,
    inputType: doc.metadata.inputType || 'codebase',
    entities,
    relationships,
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
    scope: doc.metadata.analysisScope || 'complete',
  };
}

/**
 * Validates raw JSON or structured object imported as a historical baseline.
 */
export function parseBaselineInput(raw: unknown): BaselineParseResult {
  if (raw === null || raw === undefined) {
    return { valid: false, reason: 'No historical analysis provided.' };
  }

  let obj: any = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch (err: any) {
      return {
        valid: false,
        reason: `Baseline JSON could not be parsed (${err?.message || 'invalid JSON'}).`,
      };
    }
  }

  if (!obj || typeof obj !== 'object') {
    return { valid: false, reason: 'Baseline payload is not a JSON object.' };
  }

  // Case 1: StoredAnalysisRecord
  if (
    typeof obj.recordId === 'string' &&
    obj.model &&
    Array.isArray(obj.model.entities) &&
    Array.isArray(obj.model.relationships)
  ) {
    const rec = obj as StoredAnalysisRecord;
    if (rec.schemaVersion && rec.schemaVersion !== TRACEIQ_REPORT_SCHEMA_VERSION) {
      return {
        valid: false,
        schemaVersion: String(rec.schemaVersion),
        reason: `Incompatible stored history schema "${rec.schemaVersion}". Expected "${TRACEIQ_REPORT_SCHEMA_VERSION}".`,
      };
    }
    return {
      valid: true,
      label: rec.label,
      analyzedAt: rec.model.extractedAt || rec.savedAt,
      schemaVersion: rec.schemaVersion || TRACEIQ_REPORT_SCHEMA_VERSION,
      model: rec.model,
      simulationResult: rec.simulationResult || null,
    };
  }

  // Case 2: Exported TraceIQReportDocument
  if ('reportSchemaVersion' in obj) {
    if (obj.reportSchemaVersion !== TRACEIQ_REPORT_SCHEMA_VERSION) {
      return {
        valid: false,
        schemaVersion: String(obj.reportSchemaVersion),
        reason: `Incompatible report schema version "${String(obj.reportSchemaVersion)}". Only "${TRACEIQ_REPORT_SCHEMA_VERSION}" is supported.`,
      };
    }
    if (!obj.metadata?.systemName || !Array.isArray(obj.components) || !Array.isArray(obj.relationships?.rows)) {
      return {
        valid: false,
        schemaVersion: obj.reportSchemaVersion,
        reason: 'Imported TraceIQ report JSON is missing required metadata, components, or relationships.',
      };
    }
    const doc = obj as TraceIQReportDocument;
    return {
      valid: true,
      label: `${doc.metadata.systemName} (Report ${doc.metadata.architectureVersion})`,
      analyzedAt: doc.metadata.analyzedAt || doc.metadata.generatedAt,
      schemaVersion: doc.reportSchemaVersion,
      model: reconstructModelFromReportDocument(doc),
      simulationResult: null,
    };
  }

  // Case 3: Raw ArchitectureModel JSON
  if (
    typeof obj.systemName === 'string' &&
    Array.isArray(obj.entities) &&
    Array.isArray(obj.relationships)
  ) {
    const model = obj as ArchitectureModel;
    return {
      valid: true,
      label: `${model.systemName} (v${model.version || '1.0.0'})`,
      analyzedAt: model.extractedAt || 'Unknown date',
      schemaVersion: 'architecture-model-v1',
      model,
      simulationResult: null,
    };
  }

  return {
    valid: false,
    reason: 'Unrecognized historical baseline schema. Upload a TraceIQ report JSON or ArchitectureModel snapshot.',
  };
}

/**
 * Compares the current ArchitectureModel & Objective 2 analysis with a historical baseline.
 */
export function buildReportComparison(options: {
  currentModel: ArchitectureModel;
  currentAnalysis: Objective2AnalysisResult;
  currentSimulation?: ChangeSimulationResult | null;
  baseline?: unknown;
}): ReportComparisonSummary {
  const { currentModel, currentAnalysis, currentSimulation, baseline } = options;

  if (baseline === null || baseline === undefined) {
    return {
      status: 'no_baseline',
      reason: 'No previous analysis snapshot has been selected or persisted for comparison.',
      addedComponents: [],
      removedComponents: [],
      changedComponents: [],
      relationshipChanges: {
        addedCount: 0,
        removedCount: 0,
        modifiedCount: 0,
        unchangedCount: 0,
        highlights: [],
      },
      metricDeltas: [],
      blastRadiusChanges: [],
    };
  }

  const parsed = parseBaselineInput(baseline);
  if (!parsed.valid || !parsed.model) {
    return {
      status: 'incompatible_schema',
      baselineSchemaVersion: parsed.schemaVersion,
      reason: parsed.reason || 'Baseline schema is incompatible with the current reporting engine.',
      addedComponents: [],
      removedComponents: [],
      changedComponents: [],
      relationshipChanges: {
        addedCount: 0,
        removedCount: 0,
        modifiedCount: 0,
        unchangedCount: 0,
        highlights: [],
      },
      metricDeltas: [],
      blastRadiusChanges: [],
    };
  }

  const baseModel = parsed.model;

  // Reject unrelated repository comparisons (different systemName AND zero overlapping entity IDs or names)
  const sameSystem =
    (baseModel.systemName || '').trim().toLowerCase() ===
    (currentModel.systemName || '').trim().toLowerCase();
  const baseIds = new Set((baseModel.entities || []).map((e) => e.id.toLowerCase()));
  const baseNames = new Set((baseModel.entities || []).map((e) => e.name.toLowerCase()));
  const hasOverlap = (currentModel.entities || []).some(
    (e) => baseIds.has(e.id.toLowerCase()) || baseNames.has(e.name.toLowerCase())
  );

  if (!sameSystem && !hasOverlap && (baseModel.entities.length > 0 || currentModel.entities.length > 0)) {
    return {
      status: 'unrelated_repository',
      baselineLabel: parsed.label,
      baselineAnalyzedAt: parsed.analyzedAt,
      baselineSchemaVersion: parsed.schemaVersion,
      reason: `Baseline "${baseModel.systemName}" appears to be an unrelated repository (different system name and zero overlapping components with "${currentModel.systemName}"). Cross-repository delta comparison is blocked to avoid misleading diffs.`,
      addedComponents: [],
      removedComponents: [],
      changedComponents: [],
      relationshipChanges: {
        addedCount: 0,
        removedCount: 0,
        modifiedCount: 0,
        unchangedCount: 0,
        highlights: [],
      },
      metricDeltas: [],
      blastRadiusChanges: [],
    };
  }

  const baseSnap = createArchitectureSnapshot(baseModel, parsed.label || baseModel.systemName);
  const curSnap = createArchitectureSnapshot(currentModel, currentModel.systemName);
  const diff = computeArchitectureDiff(baseSnap, curSnap);

  const baseAnalysis = Objective2AnalysisEngine.analyzeArchitecture(baseModel, 'baseline-compare');

  const baseEntityName = new Map<string, string>();
  baseModel.entities.forEach((e) => baseEntityName.set(e.id, e.name));
  const curEntityName = new Map<string, string>();
  currentModel.entities.forEach((e) => curEntityName.set(e.id, e.name));
  const resolveName = (id: string) => curEntityName.get(id) || baseEntityName.get(id) || id;

  const baseScore = Math.round(baseAnalysis.system_risk?.score ?? 0);
  const curScore = Math.round(currentAnalysis.system_risk?.score ?? 0);
  const baseSpofs = (baseAnalysis.spofs || []).filter((s) => s.is_spof).length;
  const curSpofs = (currentAnalysis.spofs || []).filter((s) => s.is_spof).length;

  const baseDeg = Number((baseAnalysis.complexity.average_total_degree ?? baseAnalysis.complexity.average_degree ?? 0).toFixed(2));
  const curDeg = Number((currentAnalysis.complexity.average_total_degree ?? currentAnalysis.complexity.average_degree ?? 0).toFixed(2));

  const baseDensity = Number((baseAnalysis.complexity.density ?? 0).toFixed(3));
  const curDensity = Number((currentAnalysis.complexity.density ?? 0).toFixed(3));

  const metricDeltas = [
    {
      metric: 'Components (V)',
      baselineValue: baseModel.entities.length,
      currentValue: currentModel.entities.length,
      delta: `${currentModel.entities.length - baseModel.entities.length >= 0 ? '+' : ''}${currentModel.entities.length - baseModel.entities.length}`,
    },
    {
      metric: 'Unique Dependency Pairs (E_dir)',
      baselineValue: baseAnalysis.complexity.edge_count,
      currentValue: currentAnalysis.complexity.edge_count,
      delta: `${currentAnalysis.complexity.edge_count - baseAnalysis.complexity.edge_count >= 0 ? '+' : ''}${currentAnalysis.complexity.edge_count - baseAnalysis.complexity.edge_count}`,
    },
    {
      metric: 'Directed Density',
      baselineValue: baseDensity,
      currentValue: curDensity,
      delta: `${curDensity - baseDensity >= 0 ? '+' : ''}${(curDensity - baseDensity).toFixed(3)}`,
    },
    {
      metric: 'Average Total Degree (2*E_dir/V)',
      baselineValue: baseDeg,
      currentValue: curDeg,
      delta: `${curDeg - baseDeg >= 0 ? '+' : ''}${(curDeg - baseDeg).toFixed(2)}`,
    },
    {
      metric: 'Directed Cycles',
      baselineValue: baseAnalysis.complexity.cycles_count,
      currentValue: currentAnalysis.complexity.cycles_count,
      delta: `${currentAnalysis.complexity.cycles_count - baseAnalysis.complexity.cycles_count >= 0 ? '+' : ''}${currentAnalysis.complexity.cycles_count - baseAnalysis.complexity.cycles_count}`,
    },
    {
      metric: 'Single Points of Failure (SPOFs)',
      baselineValue: baseSpofs,
      currentValue: curSpofs,
      delta: `${curSpofs - baseSpofs >= 0 ? '+' : ''}${curSpofs - baseSpofs}`,
    },
  ];

  // Comparable blast-radius changes on shared component IDs
  const blastRadiusChanges: ReportComparisonSummary['blastRadiusChanges'] = [];
  for (const ent of currentModel.entities) {
    const bMet = baseAnalysis.component_metrics[ent.id];
    const cMet = currentAnalysis.component_metrics[ent.id];
    if (bMet && cMet && bMet.upstream_callers_count !== cMet.upstream_callers_count) {
      blastRadiusChanges.push({
        componentName: ent.name,
        baselineBlastRadius: bMet.upstream_callers_count,
        currentBlastRadius: cMet.upstream_callers_count,
        delta: cMet.upstream_callers_count - bMet.upstream_callers_count,
      });
    }
  }
  blastRadiusChanges.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const highlights: ReportComparisonSummary['relationshipChanges']['highlights'] = [];
  for (const item of diff.addedRelationships.slice(0, 12)) {
    highlights.push({
      changeType: 'ADDED',
      sourceName: resolveName(item.relationship.source),
      targetName: resolveName(item.relationship.target),
      type: item.relationship.type,
      file: item.relationship.sourceEvidence?.file,
      lineRange: item.relationship.sourceEvidence?.lineRange || (item.relationship.sourceEvidence?.line ? String(item.relationship.sourceEvidence.line) : undefined),
    });
  }
  for (const item of diff.removedRelationships.slice(0, 12)) {
    highlights.push({
      changeType: 'REMOVED',
      sourceName: resolveName(item.relationship.source),
      targetName: resolveName(item.relationship.target),
      type: item.relationship.type,
      file: item.relationship.sourceEvidence?.file,
      lineRange: item.relationship.sourceEvidence?.lineRange || (item.relationship.sourceEvidence?.line ? String(item.relationship.sourceEvidence.line) : undefined),
    });
  }

  let simulationComparisonNote: string | undefined;
  if (parsed.simulationResult && currentSimulation) {
    simulationComparisonNote = `Baseline simulated delta: ${parsed.simulationResult.risk_delta > 0 ? '+' : ''}${parsed.simulationResult.risk_delta}; current simulated delta: ${currentSimulation.risk_delta > 0 ? '+' : ''}${currentSimulation.risk_delta}.`;
  } else {
    simulationComparisonNote = 'Simulation comparison unavailable (one or both analyses do not include matching user-executed change simulation state).';
  }

  return {
    status: 'comparable',
    baselineLabel: parsed.label || `${baseModel.systemName} (v${baseModel.version || '1.0.0'})`,
    baselineAnalyzedAt: parsed.analyzedAt,
    baselineSchemaVersion: parsed.schemaVersion,
    reason: `Compared current "${currentModel.systemName}" analysis against baseline "${parsed.label || baseModel.systemName}".`,
    addedComponents: diff.addedNodes.map((n) => ({ id: n.id, name: n.name, type: n.type })),
    removedComponents: diff.removedNodes.map((n) => ({ id: n.id, name: n.name, type: n.type })),
    changedComponents: diff.modifiedNodes.map((n) => ({ id: n.id, name: n.name, type: n.type })),
    relationshipChanges: {
      addedCount: diff.summary.addedRelationshipsCount,
      removedCount: diff.summary.removedRelationshipsCount,
      modifiedCount: diff.summary.modifiedRelationshipsCount,
      unchangedCount: diff.summary.unchangedRelationshipsCount,
      highlights,
    },
    metricDeltas,
    riskComparison: {
      baselineScore: baseScore,
      currentScore: curScore,
      delta: curScore - baseScore,
      baselineLevel: baseAnalysis.system_risk?.risk_level || 'LOW',
      currentLevel: currentAnalysis.system_risk?.risk_level || 'LOW',
      spofDelta: curSpofs - baseSpofs,
      cycleDelta: currentAnalysis.complexity.cycles_count - baseAnalysis.complexity.cycles_count,
    },
    blastRadiusChanges: blastRadiusChanges.slice(0, 15),
    simulationComparisonNote,
  };
}
