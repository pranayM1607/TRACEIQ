from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session
from typing import List

from app.crud import crud
from app.schemas import schemas
from app.core.database import get_db
from app.services import graph_analysis, extractor


router = APIRouter()


# ============================================================
# PROJECTS
# ============================================================

@router.post(
    "/projects/",
    response_model=schemas.Project
)
def create_project(
    project: schemas.ProjectCreate,
    db: Session = Depends(get_db)
):

    db_project = crud.get_project_by_name(
        db,
        name=project.name
    )

    if db_project:
        raise HTTPException(
            status_code=400,
            detail="Project with this name already exists"
        )

    return crud.create_project(
        db=db,
        project=project
    )


@router.get(
    "/projects/",
    response_model=List[schemas.Project]
)
def read_projects(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db)
):

    projects = crud.get_projects(
        db,
        skip=skip,
        limit=limit
    )

    return projects

@router.delete(
    "/projects/{project_id}"
)
def delete_project(
    project_id: int,
    db: Session = Depends(get_db)
):
    if project_id == 1:
        raise HTTPException(
            status_code=403,
            detail="Deletion of the built-in TraceIQ Demo project (ID 1) is strictly prohibited."
        )

    db_project = crud.get_project(db, project_id=project_id)
    if not db_project:
        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )

    crud.delete_project(db, project_id=project_id)
    return {"message": "Project deleted successfully"}


@router.get(
    "/projects/{project_id}",
    response_model=schemas.Project
)
def read_project(
    project_id: int,
    db: Session = Depends(get_db)
):

    db_project = crud.get_project(
        db,
        project_id=project_id
    )

    if db_project is None:
        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )

    return db_project


# ============================================================
# SERVICES
# ============================================================

@router.post(
    "/services/",
    response_model=schemas.Service
)
def create_service(
    service: schemas.ServiceCreate,
    db: Session = Depends(get_db)
):

    return crud.create_service(
        db=db,
        service=service
    )


@router.get(
    "/services/",
    response_model=List[schemas.Service]
)
def read_services(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db)
):

    return crud.get_services(
        db,
        skip=skip,
        limit=limit
    )


# ============================================================
# DEPENDENCIES
# ============================================================

@router.post(
    "/dependencies/",
    response_model=schemas.Dependency
)
def create_dependency(
    dependency: schemas.DependencyCreate,
    db: Session = Depends(get_db)
):

    return crud.create_dependency(
        db=db,
        dependency=dependency
    )


@router.get(
    "/dependencies/",
    response_model=List[schemas.Dependency]
)
def read_dependencies(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db)
):

    return crud.get_dependencies(
        db,
        skip=skip,
        limit=limit
    )


# ============================================================
# SCHEMA VERSIONS
# ============================================================

@router.post(
    "/schema_versions/",
    response_model=schemas.SchemaVersion
)
def create_schema_version(
    schema_version: schemas.SchemaVersionCreate,
    db: Session = Depends(get_db)
):

    return crud.create_schema_version(
        db=db,
        schema_version=schema_version
    )


@router.get(
    "/schema_versions/",
    response_model=List[schemas.SchemaVersion]
)
def read_schema_versions(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db)
):

    return crud.get_schema_versions(
        db,
        skip=skip,
        limit=limit
    )


# ============================================================
# PROJECT ANALYSIS
# ============================================================

@router.post(
    "/projects/{project_id}/analysis",
    response_model=schemas.ProjectAnalysisSummary
)
def run_project_analysis(
    project_id: int,
    db: Session = Depends(get_db)
):

    # --------------------------------
    # 1. Check project
    # --------------------------------

    db_project = crud.get_project(
        db,
        project_id=project_id
    )

    if not db_project:

        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )

    # --------------------------------
    # 2. Get services
    # --------------------------------

    services = crud.get_project_services(
        db,
        project_id
    )

    # --------------------------------
    # 3. Get dependencies
    # --------------------------------

    dependencies = crud.get_project_dependencies(
        db,
        project_id
    )

    # --------------------------------
    # 4. Build graph
    # --------------------------------

    G = graph_analysis.build_graph(
        services,
        dependencies
    )

    # --------------------------------
    # 5. Analyze graph
    # --------------------------------

    summary = graph_analysis.analyze_graph(
        G
    )

    # --------------------------------
    # 6. Calculate risk score
    # --------------------------------

    risk_score = graph_analysis.calculate_risk_score(
        G
    )

    # --------------------------------
    # 7. Calculate blast radius
    # --------------------------------

    blast_radius = graph_analysis.calculate_blast_radius(
        G
    )

    # --------------------------------
    # 8. Generate recommendation
    # --------------------------------

    ai_recommendation = graph_analysis.generate_recommendation(
        G,
        risk_score,
        blast_radius
    )

    # --------------------------------
    # 9. Store analysis result
    # --------------------------------

    analysis_create = schemas.AnalysisResultCreate(
        project_id=project_id,
        status="COMPLETED",
        risk_score=risk_score,
        blast_radius=blast_radius,
        ai_recommendation=ai_recommendation
    )

    crud.create_analysis_result(
        db,
        analysis_create
    )

    # --------------------------------
    # 10. Return graph summary
    # --------------------------------

    return summary


# ============================================================
# GET LATEST ANALYSIS
# ============================================================

@router.get(
    "/projects/{project_id}/analysis",
    response_model=schemas.AnalysisResult
)
def get_latest_analysis(
    project_id: int,
    db: Session = Depends(get_db)
):

    # Check project
    db_project = crud.get_project(
        db,
        project_id=project_id
    )

    if not db_project:

        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )

    # Get latest analysis
    result = crud.get_latest_analysis_result(
        db,
        project_id
    )

    if not result:

        raise HTTPException(
            status_code=404,
            detail="No analysis found for this project"
        )

    return result


# ============================================================
# SERVICE IMPACT
# ============================================================

@router.get(
    "/projects/{project_id}/services/{service_id}/impact",
    response_model=schemas.ImpactAnalysis
)
def get_service_impact(
    project_id: int,
    service_id: int,
    db: Session = Depends(get_db)
):

    # Check project
    db_project = crud.get_project(
        db,
        project_id=project_id
    )

    if not db_project:

        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )

    # Check service
    db_service = crud.get_service(
        db,
        service_id=service_id
    )

    if (
        not db_service
        or db_service.project_id != project_id
    ):

        raise HTTPException(
            status_code=404,
            detail="Service not found in this project"
        )

    # Get project data
    services = crud.get_project_services(
        db,
        project_id
    )

    dependencies = crud.get_project_dependencies(
        db,
        project_id
    )

    # Build graph
    G = graph_analysis.build_graph(
        services,
        dependencies
    )

    try:

        impact = graph_analysis.get_service_impact(
            G,
            service_id
        )

        return impact

    except ValueError as e:

        raise HTTPException(
            status_code=400,
            detail=str(e)
        )


# ============================================================
# CHANGE IMPACT ANALYSIS (POST)
# ============================================================

@router.post(
    "/projects/{project_id}/impact-analysis",
    response_model=schemas.ChangeImpactResponse
)
def run_change_impact_analysis(
    project_id: int,
    request: schemas.ChangeImpactRequest,
    db: Session = Depends(get_db)
):

    # Check project
    db_project = crud.get_project(
        db,
        project_id=project_id
    )

    if not db_project:
        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )

    # Check service
    db_service = crud.get_service(
        db,
        service_id=request.service_id
    )

    if (
        not db_service
        or db_service.project_id != project_id
    ):
        raise HTTPException(
            status_code=404,
            detail="Service not found in this project"
        )

    # Get project data
    services = crud.get_project_services(
        db,
        project_id
    )

    dependencies = crud.get_project_dependencies(
        db,
        project_id
    )

    # Build graph
    G = graph_analysis.build_graph(
        services,
        dependencies
    )

    try:
        impact_response = graph_analysis.analyze_change_impact(
            G,
            request.service_id,
            project_id
        )

        return impact_response

    except ValueError as e:
        raise HTTPException(
            status_code=400,
            detail=str(e)
        )


# ============================================================
# SERVICE DEPENDENCIES
# ============================================================

@router.get(
    "/projects/{project_id}/services/{service_id}/dependencies",
    response_model=schemas.ServiceDependencyDetails
)
def get_service_dependencies(
    project_id: int,
    service_id: int,
    db: Session = Depends(get_db)
):

    # Check project
    db_project = crud.get_project(
        db,
        project_id=project_id
    )

    if not db_project:

        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )

    # Check service
    db_service = crud.get_service(
        db,
        service_id=service_id
    )

    if (
        not db_service
        or db_service.project_id != project_id
    ):

        raise HTTPException(
            status_code=404,
            detail="Service not found in this project"
        )

    # Get project data
    services = crud.get_project_services(
        db,
        project_id
    )

    dependencies = crud.get_project_dependencies(
        db,
        project_id
    )

    # Build graph
    G = graph_analysis.build_graph(
        services,
        dependencies
    )

    try:

        details = graph_analysis.get_service_dependencies(
            G,
            service_id
        )

        return details

    except ValueError as e:

        raise HTTPException(
            status_code=400,
            detail=str(e)
        )


# ============================================================
# PROJECT RISK & CRITICALITY ANALYSIS
# ============================================================

@router.get(
    "/projects/{project_id}/risk-analysis",
    response_model=schemas.ProjectRiskAnalysisResponse
)
def get_project_risk_analysis(
    project_id: int,
    db: Session = Depends(get_db)
):

    # Check project
    db_project = crud.get_project(
        db,
        project_id=project_id
    )

    if not db_project:
        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )

    # Get project data
    services = crud.get_project_services(
        db,
        project_id
    )

    dependencies = crud.get_project_dependencies(
        db,
        project_id
    )

    # Build graph
    G = graph_analysis.build_graph(
        services,
        dependencies
    )

    try:
        risk_response = graph_analysis.analyze_project_risk(
            G,
            project_id
        )

        return risk_response

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to analyze project risk: {str(e)}"
        )


# ============================================================
# RISK SIMULATION
# ============================================================

@router.post(
    "/projects/{project_id}/risk-simulation",
    response_model=schemas.RiskSimulationResponse
)
def simulate_project_risk(
    project_id: int,
    request: schemas.RiskSimulationRequest,
    db: Session = Depends(get_db)
):
    # Check project
    db_project = crud.get_project(
        db,
        project_id=project_id
    )

    if not db_project:
        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )
        
    # Verify service belongs to project
    db_service = crud.get_service(
        db,
        service_id=request.service_id
    )

    if not db_service or db_service.project_id != project_id:
        raise HTTPException(
            status_code=404,
            detail="Service not found in this project"
        )
        
    # Get current risk analysis
    services = crud.get_project_services(
        db,
        project_id
    )

    dependencies = crud.get_project_dependencies(
        db,
        project_id
    )

    G = graph_analysis.build_graph(
        services,
        dependencies
    )
    
    try:
        project_analysis = graph_analysis.analyze_project_risk(
            G,
            project_id
        )
        
        # Find the targeted service
        target_service = None
        for s in project_analysis.services:
            if s.service_id == request.service_id:
                target_service = s
                break
                
        if not target_service:
            raise HTTPException(
                status_code=404,
                detail="Service not found in risk analysis"
            )
            
        # Run simulation
        simulation_result = graph_analysis.simulate_risk_remediation(
            target_service,
            request.actions
        )
        
        simulation_result.project_id = project_id
        
        return simulation_result

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to run risk simulation: {str(e)}"
        )

# ============================================================
# ARCHITECTURE IMPORT & EXTRACT
# ============================================================

@router.post(
    "/architecture/extract",
    response_model=schemas.ArchitectureImport
)
def extract_architecture(
    file: UploadFile = File(...),
):
    if not file.filename.endswith('.zip'):
        raise HTTPException(status_code=400, detail="Only ZIP files are supported")
        
    try:
        project_name = file.filename.rsplit('.', 1)[0]
        preview = extractor.extract_from_zip(file.file, project_name)
        return preview
    except extractor.ExtractorException as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to extract architecture: {str(e)}")

@router.post(
    "/architecture/import",
    response_model=schemas.Project
)
def import_architecture(
    data: schemas.ArchitectureImport,
    db: Session = Depends(get_db)
):
    # 1. Validate service uniqueness
    service_ids = [s.id for s in data.services]
    if len(service_ids) != len(set(service_ids)):
        raise HTTPException(
            status_code=400,
            detail="Duplicate service IDs found in import."
        )

    if not service_ids:
        raise HTTPException(
            status_code=400,
            detail="Architecture must contain at least one service."
        )

    # 2. Validate dependencies reference valid services
    service_set = set(service_ids)
    for dep in data.dependencies:
        if dep.source not in service_set:
            raise HTTPException(
                status_code=400,
                detail=f"Import failed: dependency '{dep.source} -> {dep.target}' references a source service that does not exist."
            )
        if dep.target not in service_set:
            raise HTTPException(
                status_code=400,
                detail=f"Import failed: dependency '{dep.source} -> {dep.target}' references a target service that does not exist."
            )

    # 3. Create Project
    # Ensure unique name or append timestamp
    db_project = crud.get_project_by_name(db, name=data.project.name)
    if db_project:
        import time
        new_name = f"{data.project.name} (Imported {int(time.time())})"
    else:
        new_name = data.project.name

    project_create = schemas.ProjectCreate(name=new_name, description="Imported Architecture")
    created_project = crud.create_project(db=db, project=project_create)

    # 4. Create Services and build ID mapping
    id_map = {}
    for svc in data.services:
        metadata_json = svc.metadata.model_dump_json() if svc.metadata else None
        service_create = schemas.ServiceCreate(
            name=svc.name,
            project_id=created_project.id,
            metadata_json=metadata_json
        )
        created_svc = crud.create_service(db=db, service=service_create)
        id_map[svc.id] = created_svc.id

    # 5. Create Dependencies
    for dep in data.dependencies:
        metadata_json = dep.metadata.model_dump_json() if dep.metadata else None
        dep_create = schemas.DependencyCreate(
            source_service_id=id_map[dep.source],
            target_service_id=id_map[dep.target],
            dependency_type="REST", # default
            metadata_json=metadata_json
        )
        crud.create_dependency(db=db, dependency=dep_create)

    return created_project