import type {
  ArchitectureEntity,
  ArchitectureModel,
  ArchitectureRelationship,
  ArchitectureStats,
  CodebaseInventory,
  CodebaseGraph,
  InputIdentity,
  EvidenceConfidence,
  RelationshipState,
  SourceEvidence,
  ExecutionFlowMethodHint,
} from '../types/architecture';
import { appendEntityEvidence } from './entityIdentity';
import { ensureEntityClassification } from './componentClassifier';

export interface ReconstructionInput {
  systemName: string;
  version?: string;
  inputType: 'blueprint' | 'codebase' | 'demo';
  entities: ArchitectureEntity[];
  relationships: ArchitectureRelationship[];
  sourceArtifacts?: string[];
  inventory?: CodebaseInventory;
  codebaseGraph?: CodebaseGraph;
  isLimitedArchitecture?: boolean;
  limitedArchitectureReason?: string;
  inputIdentity?: InputIdentity;
  originalJsonPayload?: any;
  rawJsonString?: string;
  scope?: 'complete' | 'partial';
  executionHints?: ExecutionFlowMethodHint[];
}

export function reconstructArchitecture(input: ReconstructionInput): ArchitectureModel {
  const {
    systemName,
    version = '1.0.0',
    inputType,
    sourceArtifacts = [],
    inventory,
    codebaseGraph,
    isLimitedArchitecture = false,
    limitedArchitectureReason,
    inputIdentity,
    originalJsonPayload,
    rawJsonString,
    scope,
    executionHints,
  } = input;

  // Deduplicate, classify, and normalize entities while preserving provenance
  const entityMap = new Map<string, ArchitectureEntity>();
  input.entities.forEach((entity) => {
    const classified = ensureEntityClassification({
      ...entity,
      metadata: entity.metadata || {},
    });
    if (!entityMap.has(classified.id)) {
      if (classified.sourceEvidence && !classified.evidenceList) {
        classified.evidenceList = [{ ...classified.sourceEvidence }];
      }
      entityMap.set(classified.id, classified);
    } else {
      const existing = entityMap.get(classified.id)!;
      existing.metadata = { ...existing.metadata, ...(classified.metadata || {}) };
      if (!existing.description && classified.description) {
        existing.description = classified.description;
      }
      if (existing.technology === 'Generic' && classified.technology) {
        existing.technology = classified.technology;
      }
      appendEntityEvidence(existing, classified.sourceEvidence);
      if (classified.evidenceList) {
        classified.evidenceList.forEach((ev) => appendEntityEvidence(existing, ev));
      }
      if (classified.component_category) {
        existing.component_category = classified.component_category;
        existing.is_runtime_component = classified.is_runtime_component;
        existing.operational_spof_eligible = classified.operational_spof_eligible;
        existing.classification_reason = classified.classification_reason;
      }
    }
  });

  const normalizedEntities = Array.from(entityMap.values());
  const validEntityIds = new Set(entityMap.keys());

  // Normalize and filter relationships to only valid entities
  const seenRels = new Set<string>();
  const normalizedRelationships: ArchitectureRelationship[] = [];

  input.relationships.forEach((rel, index) => {
    if (validEntityIds.has(rel.source) && validEntityIds.has(rel.target)) {
      const relKey = `${rel.source}->${rel.target}:${rel.type}`;
      if (!seenRels.has(relKey)) {
        seenRels.add(relKey);
        const rawConfidence = rel.confidence ?? rel.sourceEvidence?.confidence;
        const rawLabel: EvidenceConfidence | string | undefined =
          rel.confidence_label ??
          rel.sourceEvidence?.confidence_label ??
          (typeof rawConfidence === 'string' ? rawConfidence : undefined);
        const rawScore: number | undefined =
          rel.confidence_score ??
          rel.sourceEvidence?.confidence_score ??
          (typeof rawConfidence === 'number' ? rawConfidence : undefined);
        const resolvedConfidence: EvidenceConfidence | number =
          rawConfidence ?? (rawScore !== undefined ? rawScore : (rawLabel as EvidenceConfidence | undefined)) ?? 'HIGH';

        const derivedState: RelationshipState | undefined =
          rel.relationshipState ||
          rel.sourceEvidence?.relationshipState ||
          (rel.resolutionStatus === 'UNRESOLVED' || rel.resolutionStatus === 'AMBIGUOUS'
            ? 'UNRESOLVED'
            : rawLabel === 'MEDIUM'
            ? 'INFERRED'
            : rawLabel === 'HIGH' && (rel.resolutionStatus === 'RESOLVED_INTERNAL' || rel.resolutionStatus === 'RESOLVED_EXTERNAL' || !rel.resolutionStatus)
            ? 'CONFIRMED'
            : undefined);

        const baseEvidence: SourceEvidence = rel.sourceEvidence
          ? {
              ...rel.sourceEvidence,
              confidence: (rel.sourceEvidence.confidence ?? resolvedConfidence) as EvidenceConfidence | number,
              ...(rawLabel ? { confidence_label: rawLabel } : {}),
              ...(rawScore !== undefined ? { confidence_score: rawScore } : {}),
              ...(derivedState ? { relationshipState: derivedState } : {}),
            }
          : {
              file: inputType === 'blueprint' ? 'blueprint.json' : 'extracted-manifest',
              description: `${rel.source} ${rel.type} ${rel.target}`,
              method: rel.extractionMethod || 'Architecture Linker',
              confidence: resolvedConfidence as EvidenceConfidence | number,
              ...(rawLabel ? { confidence_label: rawLabel } : {}),
              ...(rawScore !== undefined ? { confidence_score: rawScore } : {}),
              ...(derivedState ? { relationshipState: derivedState } : {}),
            };

        normalizedRelationships.push({
          id: rel.id || `rel-${index}-${rel.source}-${rel.target}`,
          source: rel.source,
          target: rel.target,
          type: rel.type,
          protocol: rel.protocol || 'Default Protocol',
          sourceEvidence: baseEvidence,
          description: rel.description || `${rel.source} ${rel.type} ${rel.target}`,
          extractionMethod: rel.extractionMethod || rel.sourceEvidence?.method || 'Architecture Linker',
          confidence: resolvedConfidence,
          ...(rel.resolutionStatus ? { resolutionStatus: rel.resolutionStatus } : {}),
          ...(derivedState ? { relationshipState: derivedState } : {}),
          ...(rel.contributingReferences ? { contributingReferences: rel.contributingReferences } : {}),
          ...(rawLabel ? { confidence_label: rawLabel } : {}),
          ...(rawScore !== undefined ? { confidence_score: rawScore } : {}),
        });
      }
    }
  });

  // Calculate statistics (strictly Objective 1 reconstruction metrics)
  const stats: ArchitectureStats = {
    services: normalizedEntities.filter((e) => e.type === 'Service' || e.type === 'Application').length,
    apis: normalizedEntities.filter((e) => e.type === 'API').length,
    databases: normalizedEntities.filter((e) => e.type === 'Database').length,
    modules: normalizedEntities.filter((e) => e.type === 'Module').length,
    libraries: normalizedEntities.filter((e) => e.type === 'Library').length,
    externalSystems: normalizedEntities.filter((e) => e.type === 'External System').length,
    totalEntities: normalizedEntities.length,
    totalRelationships: normalizedRelationships.length,
    detectedCount: normalizedEntities.filter((e) => e.source === 'Detected').length,
    userProvidedCount: normalizedEntities.filter((e) => e.source === 'User-provided').length,
  };

  // Synthesize default blueprint inventory if none was provided
  const finalInventory: CodebaseInventory = inventory || {
    total_files: 1,
    total_folders: 1,
    total_lines: 50,
    languages: { JSON: 1 },
    frameworks: [],
    categories_breakdown: { manifest: 1 },
    manifests: ['blueprint.json'],
    config_files: [],
    modules: [],
    packages: [],
    libraries: [],
    endpoints_count: stats.apis,
    datastores_count: stats.databases,
    external_integrations_count: stats.externalSystems,
    files: [
      {
        path: 'blueprint.json',
        name: 'blueprint.json',
        category: 'manifest',
        extension: '.json',
        size_bytes: 2048,
        lines_count: 50,
        language: 'JSON',
        analysis_status: 'Analyzed — architecture blueprint',
      },
    ],
    folders: ['root'],
    file_dependencies: [],
    external_dependencies: [],
    detection_summary: `Reconstructed ${normalizedEntities.length} architecture entities and ${normalizedRelationships.length} relationships from blueprint specification.`,
    is_limited_architecture: isLimitedArchitecture,
    limited_architecture_reason: limitedArchitectureReason,
  };

  const resolvedScope = scope || (isLimitedArchitecture && finalInventory.total_files <= 3 ? 'partial' : 'complete');

  const resolvedIdentity: InputIdentity = inputIdentity || {
    id: `input_${Math.random().toString(36).substring(2, 9)}_${Date.now()}`,
    filename: sourceArtifacts[0] || `${systemName.toLowerCase().replace(/\s+/g, '_')}_spec`,
    inputType,
    uploadedAt: new Date().toISOString(),
    filesCount: finalInventory.total_files,
    foldersCount: finalInventory.total_folders,
    scope: resolvedScope,
  };

  return {
    systemName,
    version,
    extractedAt: new Date().toISOString(),
    inputType,
    sourceArtifacts,
    entities: normalizedEntities,
    relationships: normalizedRelationships,
    stats,
    inventory: finalInventory,
    codebaseGraph,
    isLimitedArchitecture,
    limitedArchitectureReason,
    inputIdentity: resolvedIdentity,
    originalJsonPayload,
    rawJsonString,
    scope: resolvedScope,
    ...(executionHints && executionHints.length > 0 ? { executionHints } : {}),
  };
}
