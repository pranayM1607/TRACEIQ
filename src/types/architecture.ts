export type EntityType =
  | 'Service'
  | 'API'
  | 'Database'
  | 'Module'
  | 'Library'
  | 'External System'
  | 'Application';

export type RelationshipType =
  | 'CALLS'
  | 'DEPENDS_ON'
  | 'USES'
  | 'CONNECTS_TO'
  | 'IMPORTS'
  | 'QUERIES'
  | 'LOADS'
  | 'EXPOSES'
  | 'CONTAINS'
  | 'PUBLISHES'
  | 'SUBSCRIBES'
  // Fine-grained static analysis relationship types
  | 'REFERENCES_TYPE'
  | 'CONSTRUCTS'
  | 'EXTENDS'
  | 'IMPLEMENTS'
  | 'DECLARES_METHOD'
  | 'DECLARES_FIELD'
  | 'DEPENDS_ON_MODULE'
  | 'DECLARES_DEPENDENCY'
  | 'EXPOSES_ROUTE'
  | 'QUERIES_DATABASE'
  | 'CONNECTS_TO_EXTERNAL_SYSTEM'
  // Lowercase aliases for interoperability
  | 'imports'
  | 'references_type'
  | 'calls'
  | 'constructs'
  | 'extends'
  | 'implements'
  | 'declares_method'
  | 'declares_field'
  | 'depends_on_module'
  | 'declares_dependency'
  | 'exposes_route'
  | 'queries_database'
  | 'connects_to_external_system'
  | 'depends_on'
  | 'uses'
  | 'connects_to'
  | 'queries'
  | 'loads'
  | 'exposes'
  | 'contains'
  | 'publishes'
  | 'subscribes';

export type SourceType = 'Detected' | 'User-provided';

export type EvidenceConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export type SymbolResolutionStatus = 'RESOLVED_INTERNAL' | 'RESOLVED_EXTERNAL' | 'AMBIGUOUS' | 'UNRESOLVED';

export type RelationshipState = 'CONFIRMED' | 'INFERRED' | 'UNRESOLVED';

export interface SourceEvidence {
  file?: string;
  line?: number;
  lineEnd?: number;
  lineRange?: string;
  symbol?: string;
  snippet?: string;
  description?: string;
  method?: string;
  confidence?: EvidenceConfidence | number;
  confidence_label?: EvidenceConfidence | string;
  confidence_score?: number;
  statement?: string;
  resolutionStatus?: SymbolResolutionStatus;
  relationshipState?: RelationshipState;
  unresolvedReason?: string;
  extractionMethod?: string;
}

export type ComponentRoleCategory =
  | 'RUNTIME_SERVICE'
  | 'DATASTORE'
  | 'EXTERNAL_SYSTEM'
  | 'API_ENDPOINT'
  | 'SOURCE_MODULE'
  | 'DATA_MODEL_DTO'
  | 'LIBRARY_GENERATED'
  | 'UI_COMPONENT'
  | 'CONFIG_ARTIFACT';

export interface ArchitectureEntity {
  id: string;
  name: string;
  type: EntityType;
  technology: string;
  source: SourceType;
  description?: string;
  sourceEvidence?: SourceEvidence;
  evidenceList?: SourceEvidence[];
  component_category?: ComponentRoleCategory;
  is_runtime_component?: boolean;
  operational_spof_eligible?: boolean;
  classification_reason?: string;
  metadata?: {
    runtime?: string;
    framework?: string;
    port?: number | string;
    endpoints?: string[];
    version?: string;
    filePath?: string;
    language?: string;
    packageManager?: string;
    dbType?: string;
    tags?: string[];
    [key: string]: any;
  };
}

export interface ArchitectureRelationship {
  id: string;
  source: string; // source entity id
  target: string; // target entity id
  type: RelationshipType;
  protocol?: string; // HTTP/REST, gRPC, TCP, AMQP, Import, etc.
  sourceEvidence?: SourceEvidence;
  description?: string;
  extractionMethod?: string;
  confidence?: EvidenceConfidence | number;
  confidence_label?: EvidenceConfidence | string;
  confidence_score?: number;
  resolutionStatus?: SymbolResolutionStatus;
  relationshipState?: RelationshipState;
  aggregatedCount?: number;
  contributingReferences?: Array<{
    sourceFile: string;
    line?: number;
    lineEnd?: number;
    lineRange?: string;
    snippet?: string;
    statement?: string;
    type?: RelationshipType;
  }>;
}

export interface ArchitectureStats {
  services: number;
  apis: number;
  databases: number;
  modules: number;
  libraries: number;
  externalSystems: number;
  totalEntities: number;
  totalRelationships: number;
  detectedCount: number;
  userProvidedCount: number;
}

export type FileCategory =
  | 'source'
  | 'config'
  | 'manifest'
  | 'dataset'
  | 'model_artifact'
  | 'documentation'
  | 'asset'
  | 'unanalyzed'
  | 'unsupported'
  | 'unknown'
  | 'other';

export interface InventoryFile {
  path: string;
  name: string;
  category: FileCategory;
  extension: string;
  size_bytes: number;
  lines_count?: number;
  language?: string;
  associated_entity_id?: string;
  analysis_status?: string;
  content_hash?: string;
}

export interface DetectedModule {
  id: string;
  name: string;
  path: string;
  files_count: number;
  languages: string[];
  description?: string;
}

export interface CodebaseFileDependency {
  id: string;
  source_file: string;
  target_file: string;
  type: RelationshipType;
  line?: number;
  snippet?: string;
  statement?: string;
  detectionMethod: string;
  confidence?: EvidenceConfidence;
}

export interface CodebaseModuleDependency {
  id: string;
  source_module: string;
  target_module: string;
  type: RelationshipType;
  count: number;
  sample_evidence?: SourceEvidence;
}

export interface CodebaseNode {
  id: string;
  name: string;
  type: 'folder' | 'module' | 'file';
  path: string;
  extension?: string;
  language?: string;
  category?: string;
  size_bytes: number;
  lines_count?: number;
  parent_id?: string;
}

export interface CodebaseGraph {
  nodes: CodebaseNode[];
  edges: CodebaseFileDependency[];
  module_dependencies: CodebaseModuleDependency[];
  total_nodes: number;
  total_edges: number;
  total_imports: number;
}

export interface ExternalDependencyItem {
  name: string;
  version?: string;
  manifest: string;
  type: string;
}

export interface CodebaseInventory {
  total_files: number;
  total_folders: number;
  total_lines: number;
  languages: Record<string, number>;
  frameworks: string[];
  categories_breakdown: Record<string, number>;
  manifests: string[];
  config_files: string[];
  modules: DetectedModule[];
  packages: string[];
  libraries: string[];
  endpoints_count: number;
  datastores_count: number;
  external_integrations_count: number;
  files: InventoryFile[];
  folders: string[];
  file_dependencies: CodebaseFileDependency[];
  external_dependencies: ExternalDependencyItem[];
  codebase_graph?: CodebaseGraph;
  detection_summary: string;
  is_limited_architecture: boolean;
  limited_architecture_reason?: string;
}

export interface InputIdentity {
  id: string;
  originalFilename?: string;
  filename: string;
  inputType: 'ZIP' | 'JSON' | 'blueprint' | 'codebase' | 'demo';
  uploadedAt: string;
  fileCount?: number;
  filesCount?: number;
  folderCount?: number;
  foldersCount?: number;
  scope: 'complete' | 'partial';
  contentHash?: string;
  sourceMetadata?: Record<string, any>;
}

export interface ArchitectureModel {
  systemName: string;
  version?: string;
  extractedAt: string;
  inputType: 'blueprint' | 'codebase' | 'demo';
  sourceArtifacts?: string[];
  entities: ArchitectureEntity[];
  relationships: ArchitectureRelationship[];
  stats: ArchitectureStats;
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

export type ProcessingStageId =
  | 'reading'
  | 'extraction'
  | 'dependencies'
  | 'reconstruction'
  | 'graph_generation'
  | 'ready';

export type ProcessingStepStatus = 'pending' | 'active' | 'completed' | 'error';

export interface ProcessingStep {
  id: ProcessingStageId;
  stepNumber: string;
  title: string;
  description: string;
  status: ProcessingStepStatus;
  detail?: string;
}

export interface ValidationIssue {
  type: 'error' | 'warning';
  message: string;
  field?: string;
  entityId?: string;
  relationshipId?: string;
}

export interface BlueprintJSON {
  systemName?: string;
  version?: string;
  services?: Array<{
    id: string;
    name: string;
    type?: EntityType;
    technology?: string;
    description?: string;
    metadata?: Record<string, any>;
    [key: string]: any;
  }>;
  entities?: Array<{
    id: string;
    name: string;
    type: EntityType;
    technology?: string;
    description?: string;
    metadata?: Record<string, any>;
    [key: string]: any;
  }>;
  relationships?: Array<{
    id?: string;
    source: string;
    target: string;
    type?: RelationshipType;
    protocol?: string;
    sourceEvidence?: SourceEvidence;
    description?: string;
    [key: string]: any;
  }>;
  [key: string]: any;
}

// ==========================================
// ARCHITECTURE VERSIONING & SNAPSHOT MODELS
// ==========================================

export interface ArchitectureSnapshot {
  id: string;
  version: string;
  label: string;
  createdAt: string;
  sourceIdentifier?: string;
  repositoryInventory?: CodebaseInventory;
  architecture: ArchitectureModel;
  nodeCount: number;
  relationshipCount: number;
  fileCount: number;
  folderCount: number;
  inputIdentity?: InputIdentity;
  originalJsonPayload?: any;
  rawJsonString?: string;
  isFrozen: boolean;
  scope?: 'complete' | 'partial';
}

// ==========================================
// REPOSITORY INVENTORY DIFF MODELS (LEVEL 1)
// ==========================================

export type DiffChangeType = 'added' | 'removed' | 'modified' | 'unchanged';

export interface DiffFileItem {
  changeType: DiffChangeType;
  file: InventoryFile;
  previousFile?: InventoryFile;
  versionOrigin: 'V1' | 'V2' | 'BOTH';
  diffReason?: string;
}

export interface DiffFolderItem {
  changeType: DiffChangeType;
  folder: string;
  versionOrigin: 'V1' | 'V2' | 'BOTH';
}

export interface RepositoryInventoryDiffSummary {
  addedFilesCount: number;
  removedFilesCount: number;
  modifiedFilesCount: number;
  unchangedFilesCount: number;
  addedFoldersCount: number;
  removedFoldersCount: number;
  unchangedFoldersCount: number;
}

export interface RepositoryInventoryDiff {
  summary: RepositoryInventoryDiffSummary;
  addedFiles: InventoryFile[];
  removedFiles: InventoryFile[];
  modifiedFiles: InventoryFile[];
  unchangedFiles: InventoryFile[];
  addedFolders: string[];
  removedFolders: string[];
  unchangedFolders: string[];
  diffFiles: DiffFileItem[];
  diffFolders: DiffFolderItem[];
}

// ==========================================
// ARCHITECTURE DIFF DATA MODELS (LEVEL 2)
// ==========================================

export interface DiffNodeItem {
  changeType: DiffChangeType;
  entity: ArchitectureEntity;
  previousEntity?: ArchitectureEntity;
  versionOrigin: 'V1' | 'V2' | 'BOTH';
}

export interface DiffRelationshipItem {
  id: string;
  changeType: DiffChangeType;
  relationship: ArchitectureRelationship;
  versionOrigin: 'V1' | 'V2' | 'BOTH';
  sourceEntity?: ArchitectureEntity;
  targetEntity?: ArchitectureEntity;
  sourceEvidence?: SourceEvidence;
}

export interface ArchitectureDiffSummary {
  addedNodesCount: number;
  removedNodesCount: number;
  modifiedNodesCount: number;
  unchangedNodesCount: number;
  addedRelationshipsCount: number;
  removedRelationshipsCount: number;
  modifiedRelationshipsCount: number;
  unchangedRelationshipsCount: number;
}

export interface ArchitectureDiff {
  fromSnapshotId: string;
  toSnapshotId: string;
  fromVersion: string;
  toVersion: string;
  fromLabel: string;
  toLabel: string;
  summary: ArchitectureDiffSummary;
  addedNodes: ArchitectureEntity[];
  removedNodes: ArchitectureEntity[];
  modifiedNodes: ArchitectureEntity[];
  unchangedNodes: ArchitectureEntity[];
  addedRelationships: DiffRelationshipItem[];
  removedRelationships: DiffRelationshipItem[];
  modifiedRelationships: DiffRelationshipItem[];
  unchangedRelationships: DiffRelationshipItem[];
  // Complete union graph for visual diff rendering
  diffNodes: DiffNodeItem[];
  diffRelationships: DiffRelationshipItem[];
  // Level 1 Repository Inventory Diff
  repositoryDiff?: RepositoryInventoryDiff;
}

// ==========================================
// IMPACT ANALYSIS & MODELED STRUCTURAL RISK MODELS
// ==========================================

export interface ImpactAnalysisResult {
  directlyChangedNodes: ArchitectureEntity[];
  newDependencies: ArchitectureRelationship[];
  removedDependencies: ArchitectureRelationship[];
  potentiallyImpactedNodes: ArchitectureEntity[];
  propagationPaths: Array<{
    source: string;
    impacted: string;
    path: string[];
    description: string;
  }>;
}

export interface DimensionDeltaItem {
  key: string;
  name: string;
  previous_score: number;
  current_score: number;
  delta: number;
}

export interface ModeledRiskFactor {
  factor: string;
  points: number;
  description: string;
  evidenceCount?: number;
  step_index?: number;
  mutation_id?: string;
  mutation_type?: string;
  affected_target?: string;
  previous_risk_score?: number;
  current_risk_score?: number;
  risk_delta?: number;
  previous_severity?: RiskLevel;
  current_severity?: RiskLevel;
  severity_change?: string;
  dimension_changes?: DimensionDeltaItem[];
  explanation?: string;
}

/** @deprecated Use ModeledRiskFactor instead. Retained for backward compatibility. */
export type CausalRiskFactor = ModeledRiskFactor;

export interface CallerBreakageExposure {
  broken_dependency_count: number;
  broken_dependencies: Array<{ callerName: string; missingTargetName: string }>;
  affected_callers: string[];
  removed_targets: string[];
  contract_breakage_penalty: number;
  exposure_adjusted_score: number;
  exposure_delta_from_baseline: number;
  exposure_severity: 'CRITICAL' | 'HIGH' | 'NONE';
  has_unresolved_callers: boolean;
  summary: string;
}

export interface StructuralRiskDelta {
  originalScore: number;
  changedScore: number;
  delta: number;
  originalRiskLevel?: RiskLevel;
  changedRiskLevel?: RiskLevel;
  shiftDirection?: 'Higher structural risk' | 'Lower structural risk' | 'No structural risk change';
  ledger: ModeledRiskFactor[];
  modeled_risk_ledger?: ModeledRiskFactor[];
  attributionStatement: string;
  brokenDependencies?: Array<{ callerName: string; removedTargetName: string }>;
  callerBreakageExposure?: CallerBreakageExposure;
}

export interface ArchitectureComparisonResult {
  originalIdentity: InputIdentity;
  changedIdentity: InputIdentity;
  originalModel: ArchitectureModel;
  changedModel: ArchitectureModel;
  repositoryDiff?: RepositoryInventoryDiff;
  architectureDiff: ArchitectureDiff;
  impactAnalysis: ImpactAnalysisResult;
  structuralRisk: StructuralRiskDelta;
  changeStory: string[];
}

export interface CurrentWorkspaceInfo {
  sourceName: string;
  sourceType: 'ZIP' | 'JSON' | 'DEMO';
  scope: 'complete' | 'partial';
  fileCount: number;
  folderCount: number;
  componentCount: number;
  relationshipCount: number;
  status: 'UNSAVED' | 'SAVED';
  savedSnapshotId?: string;
  savedSnapshotLabel?: string;
  inputIdentity?: InputIdentity;
}

// ==========================================
// OBJECTIVE 2: GRAPH RISK & QUALITY METRICS
// ==========================================

export type RiskLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type SpofSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';
export type ComplexityRating = 'LOW' | 'MEDIUM' | 'HIGH';

export interface ComponentMetrics {
  component_id: string;
  name: string;
  type: string;
  in_degree: number;
  out_degree: number;
  total_degree: number;
  betweenness_centrality: number;
  pagerank: number;
  direct_callers_count: number;
  direct_callers: string[];
  direct_dependencies_count: number;
  direct_dependencies: string[];
  incoming_relationship_count?: number;
  outgoing_relationship_count?: number;
  upstream_callers_count: number;
  upstream_callers: string[];
  downstream_dependents_count: number;
  downstream_dependents: string[];
  max_dependency_depth: number;
  max_propagation_depth: number;
  longest_downstream_path: string[];
  longest_upstream_path: string[];
  transitive_paths_through: string[][];
}

export interface CriticalComponent {
  component_id: string;
  name: string;
  type: string;
  technology: string;
  criticality_score: number;
  criticality_tier: RiskLevel;
  rank: number;
  score_breakdown: Record<string, number>;
  evidence: string[];
}

export type SpofClassification =
  | 'OPERATIONAL_SPOF_CANDIDATE'
  | 'STRUCTURAL_ARTICULATION_ONLY'
  | 'DEPENDENCY_CRITICAL_ARTIFACT'
  | 'NON_SPOF';

export interface SpofAnalysis {
  component_id: string;
  name: string;
  type: string;
  technology: string;
  component_category?: ComponentRoleCategory;
  operational_spof_eligible?: boolean;
  spof_classification?: SpofClassification;
  is_structural_articulation_point?: boolean;
  is_dependency_critical?: boolean;
  is_operational_spof_candidate?: boolean;
  is_spof: boolean;
  spof_type: string;
  disconnected_paths_count: number;
  affected_components_count: number;
  distinct_direct_callers_count?: number;
  incoming_relationship_count?: number;
  severed_components: string[];
  severed_component_names: string[];
  severed_paths: string[][];
  has_alternate_path: boolean;
  severity: SpofSeverity;
  explanation: string;
}

export interface SupportingEvidenceObservation {
  relationship_id: string;
  type: RelationshipType;
  protocol?: string;
  file?: string;
  line?: number;
  lineRange?: string;
  method?: string;
  confidence?: EvidenceConfidence | number;
  snippet?: string;
}

export interface HighRiskDependency {
  relationship_id: string;
  source_id: string;
  source_name: string;
  target_id: string;
  target_name: string;
  type: RelationshipType;
  protocol?: string;
  supporting_relationship_ids?: string[];
  supporting_relationship_types?: RelationshipType[];
  supporting_protocols?: string[];
  supporting_relationship_count?: number;
  supporting_evidence?: SupportingEvidenceObservation[];
  risk_level: RiskLevel;
  risk_score: number;
  risk_factors: string[];
  is_part_of_cycle: boolean;
  is_target_spof: boolean;
  target_criticality: number;
  propagation_path: string[];
}

export interface ComplexityAnalysis {
  node_count: number;
  edge_count: number; // Unique directed pairs E_dir in G_dep
  undirected_edge_count?: number; // Unique unordered pairs E_undir in G_undir
  cycle_rank?: number; // Topological undirected cycle rank: max(0, E_undir - V + P)
  unique_dependency_pairs_count?: number;
  dependency_relationships_count?: number;
  total_relationships_count?: number;
  average_degree: number; // Numerically identical to average_total_degree (2 * E_dir / V)
  average_total_degree?: number; // Explicit average total incident degree (2 * E_dir / V)
  average_out_degree?: number; // Explicit average outgoing dependency pairs (E_dir / V)
  density: number;
  cyclomatic_complexity: number; // Backward-compatible alias for cycle_rank
  max_dependency_depth: number;
  cycles_count: number;
  simple_cycles: string[][];
  scc_count: number;
  weakly_connected_components: number;
  formula_explanation?: string;
  complexity_rating: ComplexityRating;
  summary: string;
  factors?: Record<string, any>;
}

export interface ComponentRiskSummary {
  component_id: string;
  name: string;
  type: string;
  risk_level: RiskLevel;
  risk_score: number;
  is_spof: boolean;
  is_critical: boolean;
  is_in_cycle: boolean;
  evidence: string[];
  dimension_scores?: Record<RiskDimensionKey, number>;
  evidence_completeness?: number;
  attribution_basis?: string;
}

export type RiskAssessmentStatus =
  | 'COMPLETE'
  | 'PARTIAL_EVIDENCE'
  | 'INCOMPLETE_EVIDENCE'
  | 'UNAVAILABLE';

export type RiskDimensionKey =
  | 'coupling'
  | 'criticality'
  | 'spof'
  | 'cycles'
  | 'external_exposure'
  | 'depth_propagation'
  | 'broken_fragile';

export interface RiskSourceLocation {
  relationship_id?: string;
  component_id?: string;
  file?: string;
  line_start?: number;
  line_end?: number;
  line_range?: string;
  snippet?: string;
  extraction_method?: string;
  confidence?: string | number;
  resolution_status?: string;
}

export interface ComponentRiskAttribution {
  component_id: string;
  component_name: string;
  component_type: string;
  component_category?: ComponentRoleCategory | string;
  is_runtime_component: boolean;
  operational_spof_eligible: boolean;
  local_score_0_to_100: number;
  risk_level: RiskLevel;
  dimension_scores: Record<RiskDimensionKey, number>;
  evidence_completeness: number;
  finding_ids: string[];
  source_locations: RiskSourceLocation[];
  attribution_basis: string;
  limitations: string;
}

export interface RiskDimensionScore {
  key: RiskDimensionKey;
  label: string;
  weight: number;
  normalized_score: number;
  weighted_score: number;
  severity: RiskLevel;
  formula: string;
  inputs: Record<string, number | string | boolean>;
  evidence: string[];
  limitations: string;
}

export interface UnifiedRiskFinding {
  id: string;
  dimension: RiskDimensionKey;
  title: string;
  severity: RiskLevel;
  component_id?: string;
  component_name?: string;
  related_component_ids?: string[];
  risk_contribution?: number | null;
  dimension_weighted_score?: number;
  dimension_weight?: number;
  triggering_condition?: string;
  description: string;
  explanation?: string;
  evidence_refs: string[];
  supporting_relationship_ids?: string[];
  source_locations?: RiskSourceLocation[];
  confidence?: string;
  evidence_completeness?: number;
  limitations?: string;
  calculation_version?: string;
}

export interface UnifiedRiskAssessment {
  score: number;
  risk_level: RiskLevel;
  assessment_status: RiskAssessmentStatus;
  evidence_completeness: number;
  missing_signals: string[];
  formula_version: string;
  weights: Record<RiskDimensionKey, number>;
  dimensions: RiskDimensionScore[];
  findings: UnifiedRiskFinding[];
  component_attributions?: Record<string, ComponentRiskAttribution>;
  summary: string;
}

export interface Objective2AnalysisResult {
  project_id: string;
  system_name: string;
  version: string;
  analyzed_at: string;
  architecture: ArchitectureModel;
  component_metrics: Record<string, ComponentMetrics>;
  critical_components: CriticalComponent[];
  spofs: SpofAnalysis[];
  high_risk_dependencies: HighRiskDependency[];
  complexity: ComplexityAnalysis;
  component_risks: Record<string, ComponentRiskSummary>;
  top_insights: string[];
  system_risk?: UnifiedRiskAssessment;
  analysis_schema_version?: string;
  is_legacy_record?: boolean;
  legacy_notice?: string;
}

// ==========================================
// OBJECTIVE 3: CHANGE SIMULATOR & MODELED RISK LEDGER
// ==========================================

export type ProposedChangeAction =
  | 'add_component'
  | 'remove_component'
  | 'add_dependency'
  | 'remove_dependency';

export interface ProposedChange {
  id?: string;
  action: ProposedChangeAction | string;
  component?: Partial<ArchitectureEntity> & { name: string; type: EntityType };
  component_id?: string;
  relationship?: Partial<ArchitectureRelationship> & { source: string; target: string; type: RelationshipType };
  relationship_id?: string;
  description?: string;
}

/** @deprecated Use ModeledRiskFactor instead. */
export type CausalRiskFactorItem = ModeledRiskFactor;

export interface SequentialSimulationStep {
  step_index: number;
  mutation_id: string;
  mutation_type: string;
  description: string;
  affected_target: string;
  affected_entity_ids: string[];
  previous_risk_score: number;
  current_risk_score: number;
  risk_delta: number;
  previous_severity: RiskLevel;
  current_severity: RiskLevel;
  severity_change: string;
  dimension_changes: DimensionDeltaItem[];
  explanation: string;
  broken_dependencies: Array<{ callerName: string; missingTargetName: string }>;
  caller_breakage_exposure: CallerBreakageExposure;
  snapshot_stats: ArchitectureStats;
  snapshot: ArchitectureModel;
  analysis: Objective2AnalysisResult;
}

export interface ChangeStoryStep {
  step: number;
  title: string;
  description: string;
  category: string;
}

export interface ChangeSimulationResult {
  current_architecture: ArchitectureModel;
  hypothetical_architecture: ArchitectureModel;
  current_analysis: Objective2AnalysisResult;
  hypothetical_analysis: Objective2AnalysisResult;
  directly_affected_nodes: ArchitectureEntity[];
  indirectly_affected_nodes: ArchitectureEntity[];
  propagation_paths: Array<{
    source: string;
    target: string;
    path_ids: string[];
    path_names: string[];
    propagation_type: string;
    description: string;
  }>;
  current_risk_score: number;
  hypothetical_risk_score: number;
  risk_delta: number;
  current_severity?: RiskLevel;
  hypothetical_severity?: RiskLevel;
  modeled_risk_ledger: ModeledRiskFactor[];
  /** @deprecated Use modeled_risk_ledger instead. Retained with identical data for backward compatibility. */
  causal_risk_ledger: ModeledRiskFactor[];
  sequential_steps?: SequentialSimulationStep[];
  aggregate_dimension_deltas?: ModeledRiskFactor[];
  attribution_methodology_note?: string;
  is_order_dependent?: boolean;
  change_story: ChangeStoryStep[];
  broken_dependencies?: Array<{ callerName: string; missingTargetName: string }>;
  caller_breakage_exposure?: CallerBreakageExposure;
  recommended_checks?: string[];
  why_risk_changed?: string;
  validation_status?: string;
}

// ============================================================================
// END-TO-END STATIC EXECUTION FLOW INTERMEDIATE REPRESENTATION (PHASE 3)
// ============================================================================

export type ExecutionStepOperationType =
  | 'HTTP_ENTRY'
  | 'CONTROLLER_HANDLER'
  | 'SERVICE_LOGIC'
  | 'INTERNAL_METHOD'
  | 'REPOSITORY_CALL'
  | 'DATABASE_QUERY'
  | 'EXTERNAL_API_CALL'
  | 'EVENT_PUBLISH'
  | 'EVENT_CONSUME'
  | 'ASYNC_OPERATION'
  | 'RESPONSE_MAPPING'
  | 'FINAL_RESPONSE'
  | 'MODULE_CALL'
  | 'UNRESOLVED_STEP';

export type ExecutionBranchKind =
  | 'CONDITIONAL'
  | 'ERROR_HANDLING'
  | 'DATABASE_OP'
  | 'EXTERNAL_CALL'
  | 'EVENT_PUBLISH'
  | 'EVENT_CONSUME'
  | 'ASYNC_OP'
  | 'CYCLE_GUARD';

export interface ExecutionMethodCallHint {
  line: number;
  snippet: string;
  kind:
    | 'INTERNAL_METHOD'
    | 'COMPONENT_CALL'
    | 'CONSTRUCTS'
    | 'DATABASE_QUERY'
    | 'EXTERNAL_API'
    | 'EVENT_PUBLISH'
    | 'ASYNC_DISPATCH'
    | 'UNRESOLVED';
  sourceSymbol: string;
  targetEntityId?: string;
  targetSymbol?: string;
  relationshipType?: RelationshipType;
  conditionLabel?: string;
  branchKind?: ExecutionBranchKind;
  isAsync?: boolean;
  resolutionStatus: SymbolResolutionStatus;
  relationshipState: RelationshipState;
  confidence: EvidenceConfidence;
  unresolvedReason?: string;
}

export interface ExecutionBranchHint {
  kind: 'CONDITIONAL' | 'ERROR_HANDLING';
  label: string;
  line: number;
  endLine?: number;
  snippet: string;
}

export interface ExecutionReturnHint {
  line: number;
  snippet: string;
  expression: string;
  returnType?: string;
  isErrorReturn?: boolean;
}

export interface ExecutionFlowMethodHint {
  entityId: string;
  symbol: string;
  language: 'Java' | 'Python' | 'TypeScript' | 'C#' | 'Go';
  filePath: string;
  startLine: number;
  endLine: number;
  lineRange: string;
  returnType?: string;
  httpMethod?: string;
  route?: string;
  exposedApiId?: string;
  isAsyncMethod?: boolean;
  listenerTopics?: string[];
  calls: ExecutionMethodCallHint[];
  branches: ExecutionBranchHint[];
  returns: ExecutionReturnHint[];
}

export interface ExecutionStep {
  stepId: string;
  order: number;
  componentId: string;
  componentName: string;
  componentType?: EntityType;
  symbol?: string;
  operationType: ExecutionStepOperationType;
  title: string;
  explanation: string;
  sourceFile?: string;
  startLine?: number;
  endLine?: number;
  lineRange?: string;
  incomingRelationships: string[];
  outgoingRelationships: string[];
  evidenceReferences: SourceEvidence[];
  confidence: EvidenceConfidence;
  resolutionStatus: SymbolResolutionStatus;
  relationshipState: RelationshipState;
  isAsync?: boolean;
  branchId?: string;
  unresolvedReason?: string;
}

export interface ExecutionBranch {
  branchId: string;
  kind: ExecutionBranchKind;
  label: string;
  conditionOrTrigger?: string;
  sourceStepId: string;
  sourceFile?: string;
  startLine?: number;
  endLine?: number;
  steps: ExecutionStep[];
  isAsync: boolean;
  relationshipState: RelationshipState;
}

export interface ExecutionUnresolvedStep {
  stepId: string;
  afterStepId?: string;
  componentId: string;
  symbol: string;
  reason: string;
  sourceFile?: string;
  line?: number;
}

export interface ExecutionPath {
  pathId: string;
  entryPointId: string;
  entryPointName: string;
  entryPointType: EntityType;
  httpMethod?: string;
  route?: string;
  handlerSymbol?: string;
  analysisType: 'STATIC_CALL_FLOW';
  analysisDisclaimer: 'Static Call-Flow Reconstruction — Not Runtime Telemetry';
  completionStatus: 'COMPLETE' | 'PARTIAL' | 'UNRESOLVED_BOUNDARIES' | 'CYCLE_BOUNDED';
  steps: ExecutionStep[];
  branches: ExecutionBranch[];
  unresolvedSteps: ExecutionUnresolvedStep[];
  evidenceCoverage: number;
  confirmedCount: number;
  inferredCount: number;
  unresolvedCount: number;
  highlightedNodeIds: string[];
  highlightedEdgeIds: string[];
  asyncEdgeIds: string[];
  finalResponseSummary?: string;
}
