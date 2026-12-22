import type {
  ArchitectureModel,
  ChangeSimulationResult,
  RelationshipState,
  RiskDimensionScore,
  RiskLevel,
  RiskSourceLocation,
} from '../types/architecture';

export const TRACEIQ_REPORT_SCHEMA_VERSION = 'traceiq-report-v1.0' as const;

export interface ReportSectionBlock {
  number: number;
  id: string;
  title: string;
  status: 'available' | 'partial' | 'unavailable';
  summary: string;
  keyPoints: string[];
  limitations?: string[];
}

export interface ReportMetadata {
  reportId: string;
  reportSchemaVersion: typeof TRACEIQ_REPORT_SCHEMA_VERSION;
  reportTitle: string;
  generatedAt: string;
  analyzedAt: string;
  systemName: string;
  architectureVersion: string;
  engineVersion: string;
  inputType: 'codebase' | 'blueprint' | 'demo';
  analysisScope: 'complete' | 'partial';
  completionStatus: string;
  sourceFilename?: string;
}

export interface ProjectProfileData {
  detectedLanguages: string[];
  filesCount: number | null;
  foldersCount: number | null;
  analyzedFilesSample: string[];
  componentCount: number;
  relationshipCount: number;
  dependencyPairsCount: number;
  userProvidedMetadata: string[];
  detectedMetadata: string[];
  exclusionsAndScopeNotes: string[];
  isLimitedArchitecture: boolean;
  limitedArchitectureReason?: string;
}

export interface ReportComponentRow {
  id: string;
  name: string;
  type: string;
  roleCategory: string;
  technology: string;
  sourceOrigin: string;
  sourceLocation: string;
  lineRange?: string;
  evidenceBackedResponsibilities: string[];
  connectedComponents: string[];
  inDegree: number;
  outDegree: number;
  riskScore: number | null;
  riskLevel: RiskLevel | 'UNRATED';
  isSpof: boolean;
}

export interface ReportRelationshipRow {
  id: string;
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  type: string;
  protocol: string;
  classification: RelationshipState;
  confidenceLabel: string;
  file?: string;
  lineRange?: string;
  extractionMethod: string;
  unresolvedReason?: string;
}

export interface ReportExecutionPathSummary {
  pathId: string;
  entryPointId: string;
  entryPointName: string;
  entryPointType: string;
  httpMethod?: string;
  route?: string;
  handlerSymbol?: string;
  disclaimer: string;
  completionStatus: string;
  evidenceCoverage: number;
  confirmedCount: number;
  inferredCount: number;
  unresolvedCount: number;
  steps: Array<{
    order: number;
    componentName: string;
    operationType: string;
    title: string;
    explanation: string;
    sourceFile?: string;
    lineRange?: string;
    relationshipState: RelationshipState;
    confidence: string;
    isAsync?: boolean;
  }>;
  branches: Array<{
    label: string;
    kind: string;
    isAsync: boolean;
    relationshipState: RelationshipState;
  }>;
  unresolvedSteps: Array<{
    symbol: string;
    reason: string;
    sourceFile?: string;
    line?: number;
  }>;
  finalResponseSummary?: string;
}

export interface ReportMetricItem {
  key: string;
  label: string;
  value: number | string;
  unit?: string;
  measures: string;
  whyItMatters: string;
}

export interface ReportRiskFindingRow {
  id: string;
  title: string;
  dimension: string;
  severity: RiskLevel;
  componentName: string;
  scoreContribution: number | null;
  explanation: string;
  consequence: string;
  evidenceRefs: string[];
  sourceLocations: RiskSourceLocation[];
}

export interface ReportCriticalComponentRow {
  rank: number;
  componentId: string;
  componentName: string;
  type: string;
  isSpof: boolean;
  riskScore: number;
  riskLevel: RiskLevel;
  distinctCallers: number;
  blastRadiusCount: number;
  betweenness: number;
  pagerank: number;
  failureConsequence: string;
  reason: string;
}

export interface ReportBlastRadiusSummary {
  available: boolean;
  selectedComponentId?: string;
  selectedComponentName?: string;
  selectedComponentType?: string;
  riskScore?: number;
  riskLevel?: RiskLevel;
  directDependents: Array<{ id: string; name: string; type: string }>;
  transitiveDependents: Array<{ id: string; name: string; type: string }>;
  downstreamDependencies: Array<{ id: string; name: string; type: string }>;
  affectedExecutionPaths: Array<{
    entryPointName: string;
    completionStatus: string;
    stepOrder: number;
  }>;
  scopeAndLimitations: string[];
}

export interface ReportSimulationSummary {
  available: boolean;
  sourceMode: 'user_simulation' | 'remediation_projection' | 'none';
  disclaimer: string;
  scenarioTitle: string;
  baselineRiskScore: number;
  projectedRiskScore: number;
  riskDelta: number;
  baselineSeverity?: RiskLevel;
  projectedSeverity?: RiskLevel;
  affectedComponents: string[];
  changeSteps: Array<{
    step: number;
    title: string;
    description: string;
  }>;
  ledgerEntries: Array<{
    factor: string;
    points: number;
    evidenceCount: number;
  }>;
  recommendations: Array<{
    title: string;
    rationale: string;
    traceableFinding?: string;
  }>;
}

export interface ReportComparisonSummary {
  status: 'comparable' | 'incompatible_schema' | 'unrelated_repository' | 'no_baseline';
  baselineLabel?: string;
  baselineAnalyzedAt?: string;
  baselineSchemaVersion?: string;
  reason: string;
  addedComponents: Array<{ id: string; name: string; type: string }>;
  removedComponents: Array<{ id: string; name: string; type: string }>;
  changedComponents: Array<{ id: string; name: string; type: string }>;
  relationshipChanges: {
    addedCount: number;
    removedCount: number;
    modifiedCount: number;
    unchangedCount: number;
    highlights: Array<{
      changeType: 'ADDED' | 'REMOVED' | 'MODIFIED';
      sourceName: string;
      targetName: string;
      type: string;
      file?: string;
      lineRange?: string;
    }>;
  };
  metricDeltas: Array<{
    metric: string;
    baselineValue: number | string;
    currentValue: number | string;
    delta: string;
  }>;
  riskComparison?: {
    baselineScore: number;
    currentScore: number;
    delta: number;
    baselineLevel: RiskLevel;
    currentLevel: RiskLevel;
    spofDelta: number;
    cycleDelta: number;
  };
  blastRadiusChanges: Array<{
    componentName: string;
    baselineBlastRadius: number;
    currentBlastRadius: number;
    delta: number;
  }>;
  simulationComparisonNote?: string;
}

export interface TraceIQReportDocument {
  reportSchemaVersion: typeof TRACEIQ_REPORT_SCHEMA_VERSION;
  metadata: ReportMetadata;
  sections: ReportSectionBlock[];
  executiveSummary: {
    plainLanguageSummary: string;
    topFindings: string[];
    majorRisks: string[];
    keyRecommendations: string[];
    limitations: string[];
    overallRiskScore: number;
    overallRiskLevel: RiskLevel;
    evidenceCompleteness: number;
  };
  projectProfile: ProjectProfileData;
  methodology: {
    pipelineStages: Array<{ stage: string; description: string }>;
    evidenceClassificationModel: Array<{ state: RelationshipState; definition: string }>;
    staticAnalysisBoundary: string;
  };
  architectureOverview: {
    narrative: string;
    componentTypeCounts: Record<string, number>;
    protocolCounts: Record<string, number>;
    architecturalBoundaries: string[];
    keyObservations: string[];
  };
  components: ReportComponentRow[];
  relationships: {
    totalEdges: number;
    dependencyEdgesCount: number;
    uniqueDependencyPairsCount: number;
    apiExposureEdgesCount: number;
    containmentEdgesCount: number;
    confirmedCount: number;
    inferredCount: number;
    unresolvedCount: number;
    importantChains: string[][];
    rows: ReportRelationshipRow[];
  };
  executionFlows: {
    disclaimer: string;
    entryPointsCount: number;
    paths: ReportExecutionPathSummary[];
  };
  metrics: {
    formulaVersion: string;
    items: ReportMetricItem[];
    simpleCycles: string[][];
  };
  riskAssessment: {
    overallScore: number;
    riskLevel: RiskLevel;
    assessmentStatus: string;
    evidenceCompleteness: number;
    dimensions: RiskDimensionScore[];
    findings: ReportRiskFindingRow[];
  };
  criticalComponents: {
    spofCount: number;
    rankedRows: ReportCriticalComponentRow[];
  };
  blastRadius: ReportBlastRadiusSummary;
  simulationAndRecommendations: ReportSimulationSummary;
  evidenceAndLimitations: {
    totalCitedRelationships: number;
    confirmedCount: number;
    inferredCount: number;
    unresolvedCount: number;
    sourceCitations: Array<{
      subject: string;
      classification: RelationshipState | 'ENTITY';
      file: string;
      lineRange?: string;
      method: string;
      confidence: string;
      snippet?: string;
    }>;
    unresolvedRelationships: Array<{
      sourceName: string;
      targetName: string;
      type: string;
      reason: string;
      file?: string;
      lineRange?: string;
    }>;
    limitations: string[];
    knownBlindSpots: string[];
    conclusion: string;
    nextSteps: string[];
  };
  comparison: ReportComparisonSummary;
}

export interface StoredAnalysisRecord {
  recordId: string;
  schemaVersion: typeof TRACEIQ_REPORT_SCHEMA_VERSION;
  label: string;
  savedAt: string;
  fingerprint: string;
  model: ArchitectureModel;
  simulationResult?: ChangeSimulationResult | null;
  overallRiskScore?: number;
  riskLevel?: RiskLevel;
}
