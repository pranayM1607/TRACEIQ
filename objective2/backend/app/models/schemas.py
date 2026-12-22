import uuid
from typing import List, Dict, Optional, Any, Literal, Union
from pydantic import BaseModel, Field, model_validator

def uuid_gen() -> str:
    return uuid.uuid4().hex[:8]

EntityType = str
RelationshipType = str
RiskLevel = Literal['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
SpofSeverity = Literal['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'NONE']
ComplexityRating = Literal['LOW', 'MEDIUM', 'HIGH']
ConfidenceLabel = Literal['HIGH', 'MEDIUM', 'LOW']


def _split_confidence_fields(
    confidence: Optional[Union[float, int, str]],
    confidence_label: Optional[str],
    confidence_score: Optional[float],
):
    """
    Normalizes confidence representation without silently converting categorical labels
    ('HIGH'/'MEDIUM'/'LOW') into arbitrary numeric floats or vice-versa.
    """
    label = confidence_label
    score = confidence_score

    if isinstance(confidence, bool):
        confidence = None
    elif isinstance(confidence, (int, float)):
        if score is None:
            score = float(confidence)
    elif isinstance(confidence, str) and confidence.strip():
        normalized = confidence.strip().upper()
        confidence = normalized
        if label is None:
            label = normalized

    if label is not None and isinstance(label, str):
        label = label.strip().upper()

    if confidence is None:
        if score is not None:
            confidence = score
        elif label is not None:
            confidence = label

    return confidence, label, score


class SourceEvidence(BaseModel):
    file: Optional[str] = None
    line: Optional[int] = None
    lineEnd: Optional[int] = None
    lineRange: Optional[str] = None
    snippet: Optional[str] = None
    evidenceSnippet: Optional[str] = None
    statement: Optional[str] = None
    description: Optional[str] = None
    detectionMethod: Optional[str] = None
    method: Optional[str] = None
    extractionMethod: Optional[str] = None
    folderModule: Optional[str] = None
    confidence: Optional[Union[float, str]] = None
    confidence_label: Optional[str] = None
    confidence_score: Optional[float] = None
    resolutionStatus: Optional[str] = None
    unresolvedReason: Optional[str] = None

    @model_validator(mode="after")
    def _sync_confidence_metadata(self):
        self.confidence, self.confidence_label, self.confidence_score = _split_confidence_fields(
            self.confidence, self.confidence_label, self.confidence_score
        )
        return self

class ArchitectureEntity(BaseModel):
    id: str
    name: str
    type: EntityType
    technology: str = "Generic"
    source: str = "Detected"
    description: Optional[str] = None
    sourceEvidence: Optional[SourceEvidence] = None
    evidenceList: List[SourceEvidence] = Field(default_factory=list)
    component_category: Optional[str] = None
    is_runtime_component: Optional[bool] = None
    operational_spof_eligible: Optional[bool] = None
    classification_reason: Optional[str] = None
    associatedFiles: List[str] = Field(default_factory=list)
    metadata: Dict[str, Any] = Field(default_factory=dict)

class ArchitectureRelationship(BaseModel):
    id: str
    source: str
    target: str
    type: RelationshipType
    protocol: Optional[str] = None
    confidence: Optional[Union[float, str]] = None
    confidence_label: Optional[str] = None
    confidence_score: Optional[float] = None
    extractionMethod: Optional[str] = None
    resolutionStatus: Optional[str] = None
    sourceEvidence: Optional[SourceEvidence] = None
    description: Optional[str] = None

    @model_validator(mode="after")
    def _sync_confidence_contract(self):
        ev_conf = self.sourceEvidence.confidence if self.sourceEvidence else None
        ev_label = self.sourceEvidence.confidence_label if self.sourceEvidence else None
        ev_score = self.sourceEvidence.confidence_score if self.sourceEvidence else None

        eff_conf = self.confidence if self.confidence is not None else ev_conf
        if self.confidence_label is not None:
            eff_label = self.confidence_label
        elif isinstance(self.confidence, str) and self.confidence.strip():
            eff_label = self.confidence.strip().upper()
        else:
            eff_label = ev_label
        eff_score = self.confidence_score if self.confidence_score is not None else ev_score

        self.confidence, self.confidence_label, self.confidence_score = _split_confidence_fields(
            eff_conf, eff_label, eff_score
        )
        if not self.extractionMethod and self.sourceEvidence:
            self.extractionMethod = (
                self.sourceEvidence.extractionMethod
                or self.sourceEvidence.method
                or self.sourceEvidence.detectionMethod
            )
        return self

class ArchitectureStats(BaseModel):
    services: int = 0
    apis: int = 0
    databases: int = 0
    modules: int = 0
    libraries: int = 0
    externalSystems: int = 0
    totalEntities: int = 0
    totalRelationships: int = 0
    detectedCount: int = 0
    userProvidedCount: int = 0

class InventoryFile(BaseModel):
    path: str
    category: str  # 'source', 'config', 'manifest', 'test', 'script', 'documentation', 'other'
    extension: str
    size_bytes: int
    lines_count: Optional[int] = None
    language: Optional[str] = None
    associated_entity_id: Optional[str] = None

class DetectedModule(BaseModel):
    id: str
    name: str
    path: str
    files_count: int
    languages: List[str] = Field(default_factory=list)
    description: Optional[str] = None

class CodebaseFileDependency(BaseModel):
    id: str
    source_file: str
    target_file: str
    type: RelationshipType = 'IMPORTS'
    line: Optional[int] = None
    snippet: Optional[str] = None
    statement: Optional[str] = None
    detectionMethod: str = "Language Import Extractor"

class CodebaseModuleDependency(BaseModel):
    id: str
    source_module: str
    target_module: str
    type: RelationshipType = 'USES'
    count: int = 1
    sample_evidence: Optional[SourceEvidence] = None

class CodebaseNode(BaseModel):
    id: str
    name: str
    type: Literal['folder', 'module', 'file']
    path: str
    extension: Optional[str] = None
    language: Optional[str] = None
    category: Optional[str] = None
    size_bytes: int = 0
    lines_count: int = 0
    parent_id: Optional[str] = None
    module_id: Optional[str] = None
    service_id: Optional[str] = None
    imports: List[str] = Field(default_factory=list)
    imported_by: List[str] = Field(default_factory=list)

class CodebaseGraph(BaseModel):
    nodes: List[CodebaseNode] = Field(default_factory=list)
    edges: List[CodebaseFileDependency] = Field(default_factory=list)
    module_dependencies: List[CodebaseModuleDependency] = Field(default_factory=list)
    total_nodes: int = 0
    total_edges: int = 0
    total_imports: int = 0

class CodebaseInventory(BaseModel):
    total_files: int = 0
    total_folders: int = 0
    total_lines: int = 0
    languages: Dict[str, int] = Field(default_factory=dict)
    frameworks: List[str] = Field(default_factory=list)
    categories_breakdown: Dict[str, int] = Field(default_factory=dict)
    manifests: List[str] = Field(default_factory=list)
    config_files: List[str] = Field(default_factory=list)
    modules: List[DetectedModule] = Field(default_factory=list)
    packages: List[str] = Field(default_factory=list)
    libraries: List[str] = Field(default_factory=list)
    endpoints_count: int = 0
    datastores_count: int = 0
    external_integrations_count: int = 0
    files: List[InventoryFile] = Field(default_factory=list)
    folders: List[str] = Field(default_factory=list)
    file_dependencies: List[CodebaseFileDependency] = Field(default_factory=list)
    external_dependencies: List[Dict[str, Any]] = Field(default_factory=list)
    codebase_graph: Optional[CodebaseGraph] = None
    detection_summary: str = ""
    is_limited_architecture: bool = False
    limited_architecture_reason: Optional[str] = None

class ArchitectureModel(BaseModel):
    systemName: str
    version: Optional[str] = "1.0.0"
    extractedAt: Optional[str] = None
    inputType: Optional[str] = "blueprint"
    sourceArtifacts: List[str] = Field(default_factory=list)
    entities: List[ArchitectureEntity] = Field(default_factory=list)
    relationships: List[ArchitectureRelationship] = Field(default_factory=list)
    stats: Optional[ArchitectureStats] = None
    inventory: Optional[CodebaseInventory] = None
    codebaseGraph: Optional[CodebaseGraph] = None
    isLimitedArchitecture: bool = False
    limitedArchitectureReason: Optional[str] = None

class ComponentMetrics(BaseModel):
    component_id: str
    name: str
    type: EntityType
    in_degree: int
    out_degree: int
    total_degree: int
    betweenness_centrality: float
    pagerank: float
    direct_callers_count: int = 0  # Distinct direct dependents: components that directly call this component
    direct_callers: List[str] = Field(default_factory=list)
    direct_dependencies_count: int = 0  # Distinct direct dependencies: components this component directly relies upon
    direct_dependencies: List[str] = Field(default_factory=list)
    incoming_relationship_count: int = 0  # Total incoming dependency relationship records (may exceed direct_callers_count when parallel edges exist)
    outgoing_relationship_count: int = 0  # Total outgoing dependency relationship records
    upstream_callers_count: int = 0  # Total blast radius: all components that break if this component fails
    upstream_callers: List[str] = Field(default_factory=list)
    downstream_dependents_count: int = 0  # Total dependency footprint: all components transitively relied upon
    downstream_dependents: List[str] = Field(default_factory=list)
    max_dependency_depth: int = 0  # Longest outgoing dependency chain depth (callees)
    max_propagation_depth: int = 0  # Longest incoming failure propagation depth (callers)
    longest_downstream_path: List[str] = Field(default_factory=list)  # Sequence: [this, child1, child2...]
    longest_upstream_path: List[str] = Field(default_factory=list)  # Sequence: [root_caller, ..., this]
    transitive_paths_through: List[List[str]] = Field(default_factory=list)  # Shortest paths passing through this component

class CriticalComponent(BaseModel):
    component_id: str
    name: str
    type: EntityType
    technology: str
    criticality_score: float
    criticality_tier: RiskLevel
    rank: int
    score_breakdown: Dict[str, float]
    evidence: List[str]

class SpofAnalysis(BaseModel):
    component_id: str
    name: str
    type: EntityType
    technology: str
    component_category: str = "RUNTIME_SERVICE"
    operational_spof_eligible: bool = True
    spof_classification: str = "NON_SPOF"
    is_structural_articulation_point: bool = False
    is_dependency_critical: bool = False
    is_operational_spof_candidate: bool = False
    is_spof: bool
    spof_type: str = "TRANSIT"  # "TRANSIT" or "SHARED_DATASTORE"
    disconnected_paths_count: int = 0
    affected_components_count: int = 0
    distinct_direct_callers_count: int = 0
    incoming_relationship_count: int = 0
    severed_components: List[str] = Field(default_factory=list)
    severed_component_names: List[str] = Field(default_factory=list)
    severed_paths: List[List[str]] = Field(default_factory=list)  # Concrete path sequences severed
    has_alternate_path: bool = False
    severity: SpofSeverity = "NONE"
    explanation: str

class SupportingEvidenceObservation(BaseModel):
    relationship_id: str
    type: RelationshipType
    protocol: Optional[str] = None
    file: Optional[str] = None
    line: Optional[int] = None
    lineRange: Optional[str] = None
    method: Optional[str] = None
    confidence: Optional[Union[float, str]] = None
    snippet: Optional[str] = None

class HighRiskDependency(BaseModel):
    relationship_id: str
    source_id: str
    source_name: str
    target_id: str
    target_name: str
    type: RelationshipType
    protocol: Optional[str] = None
    supporting_relationship_ids: List[str] = Field(default_factory=list)
    supporting_relationship_types: List[RelationshipType] = Field(default_factory=list)
    supporting_protocols: List[str] = Field(default_factory=list)
    supporting_relationship_count: int = 1
    supporting_evidence: List[SupportingEvidenceObservation] = Field(default_factory=list)
    risk_level: RiskLevel
    risk_score: float
    risk_factors: List[str]
    is_part_of_cycle: bool
    is_target_spof: bool
    target_criticality: float
    propagation_path: List[str] = Field(default_factory=list)

class ComplexityAnalysis(BaseModel):
    node_count: int
    edge_count: int  # Unique directed pairs E_dir in G_dep
    undirected_edge_count: int = 0  # Unique unordered pairs E_undir in G_undir
    cycle_rank: int = 0  # Topological undirected cycle rank: max(0, E_undir - V + P)
    unique_dependency_pairs_count: int = 0
    dependency_relationships_count: int = 0
    total_relationships_count: int = 0
    average_degree: float  # Compatibility alias numerically identical to average_total_degree (2 * E_dir / V)
    average_total_degree: float = 0.0  # Explicit average total incident degree (2 * E_dir / V)
    average_out_degree: float = 0.0  # Explicit average outgoing dependency pairs (E_dir / V)
    density: float
    cyclomatic_complexity: int  # Backward-compatible alias for cycle_rank
    max_dependency_depth: int
    cycles_count: int
    simple_cycles: List[List[str]]
    scc_count: int
    weakly_connected_components: int = 1
    formula_explanation: str = "Dependency Graph Cycle Rank (Undirected Projection): cycle_rank = E_undir - V + P"
    complexity_rating: ComplexityRating
    summary: str
    factors: Dict[str, Any]

class ComponentRiskSummary(BaseModel):
    component_id: str
    name: str
    type: EntityType
    risk_level: RiskLevel
    risk_score: float
    is_spof: bool
    is_critical: bool
    is_in_cycle: bool
    evidence: List[str]
    dimension_scores: Dict[str, float] = Field(default_factory=dict)
    evidence_completeness: Optional[float] = None
    attribution_basis: Optional[str] = None

RiskAssessmentStatus = Literal['COMPLETE', 'PARTIAL_EVIDENCE', 'INCOMPLETE_EVIDENCE', 'UNAVAILABLE']
RiskDimensionKey = Literal[
    'coupling',
    'criticality',
    'spof',
    'cycles',
    'external_exposure',
    'depth_propagation',
    'broken_fragile',
]


class RiskSourceLocation(BaseModel):
    relationship_id: Optional[str] = None
    component_id: Optional[str] = None
    file: Optional[str] = None
    line_start: Optional[int] = None
    line_end: Optional[int] = None
    line_range: Optional[str] = None
    snippet: Optional[str] = None
    extraction_method: Optional[str] = None
    confidence: Optional[Union[str, float]] = None
    resolution_status: Optional[str] = None


class ComponentRiskAttribution(BaseModel):
    component_id: str
    component_name: str
    component_type: str
    component_category: Optional[str] = None
    is_runtime_component: bool = True
    operational_spof_eligible: bool = True
    local_score_0_to_100: float
    risk_level: RiskLevel
    dimension_scores: Dict[str, float] = Field(default_factory=dict)
    evidence_completeness: float = 1.0
    finding_ids: List[str] = Field(default_factory=list)
    source_locations: List[RiskSourceLocation] = Field(default_factory=list)
    attribution_basis: str = "local_7dim_exposure_v1"
    limitations: str = ""


class RiskDimensionScore(BaseModel):
    key: RiskDimensionKey
    label: str
    weight: int
    normalized_score: float
    weighted_score: float
    severity: RiskLevel
    formula: str
    inputs: Dict[str, Any] = Field(default_factory=dict)
    evidence: List[str] = Field(default_factory=list)
    limitations: str = ""


class UnifiedRiskFinding(BaseModel):
    id: str
    dimension: RiskDimensionKey
    title: str
    severity: RiskLevel
    component_id: Optional[str] = None
    component_name: Optional[str] = None
    related_component_ids: List[str] = Field(default_factory=list)
    risk_contribution: Optional[float] = None
    dimension_weighted_score: Optional[float] = None
    dimension_weight: Optional[int] = None
    triggering_condition: Optional[str] = None
    description: str
    explanation: Optional[str] = None
    evidence_refs: List[str] = Field(default_factory=list)
    supporting_relationship_ids: List[str] = Field(default_factory=list)
    source_locations: List[RiskSourceLocation] = Field(default_factory=list)
    confidence: Optional[str] = None
    evidence_completeness: Optional[float] = None
    limitations: Optional[str] = None
    calculation_version: Optional[str] = None


class UnifiedRiskAssessment(BaseModel):
    score: float
    risk_level: RiskLevel
    assessment_status: RiskAssessmentStatus
    evidence_completeness: float
    missing_signals: List[str] = Field(default_factory=list)
    formula_version: str
    weights: Dict[str, int] = Field(default_factory=dict)
    dimensions: List[RiskDimensionScore] = Field(default_factory=list)
    findings: List[UnifiedRiskFinding] = Field(default_factory=list)
    component_attributions: Dict[str, ComponentRiskAttribution] = Field(default_factory=dict)
    summary: str = ""


class Objective2AnalysisResult(BaseModel):
    project_id: str
    system_name: str
    version: str
    analyzed_at: str
    architecture: ArchitectureModel
    component_metrics: Dict[str, ComponentMetrics]
    critical_components: List[CriticalComponent]
    spofs: List[SpofAnalysis]
    high_risk_dependencies: List[HighRiskDependency]
    complexity: ComplexityAnalysis
    component_risks: Dict[str, ComponentRiskSummary]
    top_insights: List[str]
    system_risk: Optional[UnifiedRiskAssessment] = None
    analysis_schema_version: Optional[str] = "phase2.1-explainable-v1"
    is_legacy_record: bool = False
    legacy_notice: Optional[str] = None

# Objective 3: Hypothetical Change Simulator & Modeled Structural Risk Attribution Ledger Schemas
ProposedChangeAction = Literal['add_component', 'remove_component', 'add_dependency', 'remove_dependency']
ALLOWED_CHANGE_ACTIONS = ('add_component', 'remove_component', 'add_dependency', 'remove_dependency')

SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE = (
    "These values represent sequential modeled changes in structural risk under the selected mutation order. "
    "They do not establish independent or real-world causal effects. "
    "Interactions between mutations may affect subsequent deltas."
)


class ProposedChange(BaseModel):
    id: Optional[str] = None
    action: str
    component: Optional[Any] = None
    component_id: Optional[str] = None
    relationship: Optional[Any] = None
    relationship_id: Optional[str] = None
    description: Optional[str] = None


class DimensionDeltaItem(BaseModel):
    key: str
    name: str
    previous_score: float
    current_score: float
    delta: float


class ModeledRiskFactorItem(BaseModel):
    factor: str
    points: float
    description: str
    evidenceCount: int = 0
    step_index: Optional[int] = None
    mutation_id: Optional[str] = None
    mutation_type: Optional[str] = None
    affected_target: Optional[str] = None
    previous_risk_score: Optional[float] = None
    current_risk_score: Optional[float] = None
    risk_delta: Optional[float] = None
    previous_severity: Optional[RiskLevel] = None
    current_severity: Optional[RiskLevel] = None
    severity_change: Optional[str] = None
    dimension_changes: List[DimensionDeltaItem] = Field(default_factory=list)
    explanation: Optional[str] = None


# Deprecated backward-compatible alias (use ModeledRiskFactorItem)
CausalRiskFactorItem = ModeledRiskFactorItem


class CallerBreakageExposure(BaseModel):
    broken_dependency_count: int = 0
    broken_dependencies: List[Dict[str, str]] = Field(default_factory=list)
    affected_callers: List[str] = Field(default_factory=list)
    removed_targets: List[str] = Field(default_factory=list)
    contract_breakage_penalty: float = 0.0
    exposure_adjusted_score: float = 0.0
    exposure_delta_from_baseline: float = 0.0
    exposure_severity: Literal['CRITICAL', 'HIGH', 'NONE'] = 'NONE'
    has_unresolved_callers: bool = False
    summary: str = ""


class SequentialSimulationStep(BaseModel):
    step_index: int
    mutation_id: str
    mutation_type: str
    description: str
    affected_target: str
    affected_entity_ids: List[str] = Field(default_factory=list)
    previous_risk_score: float
    current_risk_score: float
    risk_delta: float
    previous_severity: RiskLevel
    current_severity: RiskLevel
    severity_change: str
    dimension_changes: List[DimensionDeltaItem] = Field(default_factory=list)
    explanation: str
    broken_dependencies: List[Dict[str, str]] = Field(default_factory=list)
    caller_breakage_exposure: CallerBreakageExposure = Field(default_factory=CallerBreakageExposure)
    snapshot_stats: ArchitectureStats
    snapshot: ArchitectureModel
    analysis: Objective2AnalysisResult


class ChangeStoryStep(BaseModel):
    step: int
    title: str
    description: str
    category: str = "Structural Evolution"


class ChangeSimulationRequest(BaseModel):
    current_architecture: ArchitectureModel
    changes: List[Any] = Field(default_factory=list)


class ChangeSimulationResult(BaseModel):
    current_architecture: ArchitectureModel
    hypothetical_architecture: ArchitectureModel
    current_analysis: Objective2AnalysisResult
    hypothetical_analysis: Objective2AnalysisResult
    directly_affected_nodes: List[ArchitectureEntity]
    indirectly_affected_nodes: List[ArchitectureEntity]
    propagation_paths: List[Dict[str, Any]]
    current_risk_score: float
    hypothetical_risk_score: float
    risk_delta: float
    current_severity: RiskLevel = "LOW"
    hypothetical_severity: RiskLevel = "LOW"
    modeled_risk_ledger: List[ModeledRiskFactorItem] = Field(default_factory=list)
    # Deprecated backward-compatible alias synchronized with modeled_risk_ledger
    causal_risk_ledger: List[ModeledRiskFactorItem] = Field(default_factory=list)
    sequential_steps: List[SequentialSimulationStep] = Field(default_factory=list)
    aggregate_dimension_deltas: List[ModeledRiskFactorItem] = Field(default_factory=list)
    attribution_methodology_note: str = SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE
    is_order_dependent: bool = True
    change_story: List[ChangeStoryStep]
    broken_dependencies: List[Dict[str, str]] = Field(default_factory=list)
    caller_breakage_exposure: CallerBreakageExposure = Field(default_factory=CallerBreakageExposure)
    recommended_checks: List[str] = Field(default_factory=list)
    why_risk_changed: str = ""
    validation_status: str = "VALID"

