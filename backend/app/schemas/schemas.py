from pydantic import BaseModel, ConfigDict
from typing import List, Optional
from datetime import datetime

# Project
class ProjectBase(BaseModel):
    name: str
    description: Optional[str] = None

class ProjectCreate(ProjectBase):
    pass

class Project(ProjectBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

# Service
class ServiceBase(BaseModel):
    name: str
    project_id: int
    metadata_json: Optional[str] = None

class ServiceCreate(ServiceBase):
    pass

class Service(ServiceBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

# Dependency
class DependencyBase(BaseModel):
    source_service_id: int
    target_service_id: int
    dependency_type: str
    metadata_json: Optional[str] = None

class DependencyCreate(DependencyBase):
    pass

class Dependency(DependencyBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

# SchemaVersion
class SchemaVersionBase(BaseModel):
    project_id: int
    version: str
    schema_definition: str

class SchemaVersionCreate(SchemaVersionBase):
    pass

class SchemaVersion(SchemaVersionBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

# AnalysisResult
class AnalysisResultBase(BaseModel):
    project_id: int
    status: str
    risk_score: Optional[float] = None
    blast_radius: Optional[str] = None
    ai_recommendation: Optional[str] = None

class AnalysisResultCreate(AnalysisResultBase):
    pass

class AnalysisResult(AnalysisResultBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

# Graph and Analysis Schemas
class GraphSummary(BaseModel):
    node_count: int
    edge_count: int

class DependencyRelationship(BaseModel):
    source: str
    target: str

class DependencyRelationships(BaseModel):
    dependencies: List[DependencyRelationship]

class Cycles(BaseModel):
    cycles: List[List[str]]

class ServiceDegree(BaseModel):
    service_id: int
    service_name: str
    in_degree: int
    out_degree: int
    total_degree: int

class ServiceDependencyDetails(BaseModel):
    service_id: int
    service_name: str
    incoming_dependencies: List[str]
    outgoing_dependencies: List[str]
    degree: ServiceDegree

class ImpactAnalysis(BaseModel):
    service_id: int
    service_name: str
    affected_services: List[str]

class ProjectAnalysisSummary(BaseModel):
    graph_summary: GraphSummary
    relationships: DependencyRelationships
    highly_connected_services: List[ServiceDegree]
    cycles: Cycles
    isolated_services: List[str]
    dependency_chains: List[List[str]]

class ChangeImpactRequest(BaseModel):
    service_id: int

class AffectedService(BaseModel):
    service_id: int
    service_name: str
    relationship: str

class ChangedService(BaseModel):
    service_id: int
    service_name: str

class ChangeImpactResponse(BaseModel):
    project_id: int
    changed_service: ChangedService
    directly_affected_services: List[AffectedService]
    indirectly_affected_services: List[AffectedService]
    total_affected_services: int
    blast_radius: str
    risk_score: int

# Risk & Criticality Analysis Schemas
class ServiceRiskAnalysis(BaseModel):
    service_id: int
    service_name: str
    risk_score: int
    risk_level: str
    criticality: str
    incoming_dependencies: int
    outgoing_dependencies: int
    total_degree: int
    affected_services: int
    is_single_point_of_failure: bool
    risk_factors: List[str]
    recommendation: str

class ProjectRiskAnalysisResponse(BaseModel):
    project_id: int
    overall_risk_score: int
    overall_risk_level: str
    critical_services: List[str]
    single_points_of_failure: List[str]
    services: List[ServiceRiskAnalysis]

# Risk Simulation Schemas
class RiskSimulationRequest(BaseModel):
    service_id: int
    actions: List[str]

class ProjectedState(BaseModel):
    risk_score: int
    risk_level: str
    criticality: str
    affected_services: int
    is_single_point_of_failure: bool

class RiskSimulationResponse(BaseModel):
    project_id: int
    service_id: int
    service_name: str
    selected_actions: List[str]
    current: ProjectedState
    projected: ProjectedState
    risk_reduction: int
    improvements: List[str]


# Architecture Import Schemas
class ExtractionEvidence(BaseModel):
    confidence: str
    sources: List[str]
    pattern: str
    method: str

class ImportService(BaseModel):
    id: str
    name: str
    type: str
    criticality: Optional[str] = None
    technology: Optional[str] = None
    environment: Optional[str] = None
    owner: Optional[str] = None
    metadata: Optional[ExtractionEvidence] = None

class ImportDependency(BaseModel):
    source: str
    target: str
    metadata: Optional[ExtractionEvidence] = None

class ImportProject(BaseModel):
    name: str

class ArchitectureImport(BaseModel):
    project: ImportProject
    services: List[ImportService]
    dependencies: List[ImportDependency]
