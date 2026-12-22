from sqlalchemy.orm import Session
from app.models import models
from app.schemas import schemas

# Projects
def get_project(db: Session, project_id: int):
    return db.query(models.Project).filter(models.Project.id == project_id).first()

def get_project_by_name(db: Session, name: str):
    return db.query(models.Project).filter(models.Project.name == name).first()

def get_projects(db: Session, skip: int = 0, limit: int = 100):
    return db.query(models.Project).offset(skip).limit(limit).all()

def create_project(db: Session, project: schemas.ProjectCreate):
    db_project = models.Project(name=project.name, description=project.description)
    db.add(db_project)
    db.commit()
    db.refresh(db_project)
    return db_project

def delete_project(db: Session, project_id: int):
    # Retrieve project services to find dependencies to delete
    services = db.query(models.Service).filter(models.Service.project_id == project_id).all()
    service_ids = [s.id for s in services]

    # Delete dependencies connected to these services
    if service_ids:
        db.query(models.Dependency).filter(
            (models.Dependency.source_service_id.in_(service_ids)) |
            (models.Dependency.target_service_id.in_(service_ids))
        ).delete(synchronize_session=False)

    # Delete related analysis results and schema versions
    db.query(models.AnalysisResult).filter(models.AnalysisResult.project_id == project_id).delete(synchronize_session=False)
    db.query(models.SchemaVersion).filter(models.SchemaVersion.project_id == project_id).delete(synchronize_session=False)

    # Delete services
    db.query(models.Service).filter(models.Service.project_id == project_id).delete(synchronize_session=False)

    # Delete project
    db.query(models.Project).filter(models.Project.id == project_id).delete(synchronize_session=False)
    
    db.commit()

# Services
def get_service(db: Session, service_id: int):
    return db.query(models.Service).filter(models.Service.id == service_id).first()

def get_services(db: Session, skip: int = 0, limit: int = 100):
    return db.query(models.Service).offset(skip).limit(limit).all()

def create_service(db: Session, service: schemas.ServiceCreate):
    db_service = models.Service(name=service.name, project_id=service.project_id, metadata_json=service.metadata_json)
    db.add(db_service)
    db.commit()
    db.refresh(db_service)
    return db_service

# Dependencies
def get_dependencies(db: Session, skip: int = 0, limit: int = 100):
    return db.query(models.Dependency).offset(skip).limit(limit).all()

def create_dependency(db: Session, dependency: schemas.DependencyCreate):
    db_dependency = models.Dependency(
        source_service_id=dependency.source_service_id,
        target_service_id=dependency.target_service_id,
        dependency_type=dependency.dependency_type,
        metadata_json=dependency.metadata_json
    )
    db.add(db_dependency)
    db.commit()
    db.refresh(db_dependency)
    return db_dependency

# SchemaVersions
def get_schema_versions(db: Session, skip: int = 0, limit: int = 100):
    return db.query(models.SchemaVersion).offset(skip).limit(limit).all()

def create_schema_version(db: Session, schema_version: schemas.SchemaVersionCreate):
    db_schema_version = models.SchemaVersion(
        project_id=schema_version.project_id,
        version=schema_version.version,
        schema_definition=schema_version.schema_definition
    )
    db.add(db_schema_version)
    db.commit()
    db.refresh(db_schema_version)
    return db_schema_version

# AnalysisResults
def create_analysis_result(db: Session, result: schemas.AnalysisResultCreate):
    db_result = models.AnalysisResult(
        project_id=result.project_id,
        status=result.status,
        risk_score=result.risk_score,
        blast_radius=result.blast_radius,
        ai_recommendation=result.ai_recommendation
    )
    db.add(db_result)
    db.commit()
    db.refresh(db_result)
    return db_result

def get_latest_analysis_result(db: Session, project_id: int):
    return db.query(models.AnalysisResult)\
        .filter(models.AnalysisResult.project_id == project_id)\
        .order_by(models.AnalysisResult.created_at.desc())\
        .first()

def get_project_services(db: Session, project_id: int):
    return db.query(models.Service).filter(models.Service.project_id == project_id).all()

def get_project_dependencies(db: Session, project_id: int):
    services = get_project_services(db, project_id)
    service_ids = [s.id for s in services]
    return db.query(models.Dependency)\
        .filter(models.Dependency.source_service_id.in_(service_ids))\
        .all()
