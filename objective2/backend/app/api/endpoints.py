import json
import logging
import uuid
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, HTTPException, Depends, Query, UploadFile, File
from sqlalchemy.orm import Session

from ..models.schemas import (
    ArchitectureModel,
    Objective2AnalysisResult,
    ComponentMetrics,
    CriticalComponent,
    SpofAnalysis,
    ComplexityAnalysis,
    HighRiskDependency,
    ChangeSimulationRequest,
    ChangeSimulationResult,
)
from ..models.database import ProjectRecord, AnalysisRecord
from ..database.session import get_db
from ..data.demo_architecture import DEMO_ARCHITECTURE
from ..services.pipeline_service import AnalysisPipeline
from ..services.codebase_service import CodebaseService
from ..services.simulation_service import SimulationService, SimulationValidationError

router = APIRouter(prefix="/api/v1", tags=["Objective 2 Architecture Analysis"])
logger = logging.getLogger(__name__)

# In-memory fast cache for quick lookup
_LATEST_ANALYSIS_CACHE: Dict[str, Objective2AnalysisResult] = {}


def _normalize_loaded_analysis_record(data: Dict[str, Any]) -> Objective2AnalysisResult:
    """
    Preserves historical SQLite AnalysisRecord payloads unmodified while
    explicitly detecting legacy schemas (pre-Phase 2 or Phase 2.0) rather than
    fabricating default system_risk or component_attributions values.
    """
    result = Objective2AnalysisResult(**data)
    sys_risk = data.get("system_risk")
    if sys_risk is None:
        result.analysis_schema_version = "legacy-pre-phase2"
        result.is_legacy_record = True
        result.legacy_notice = (
            "Legacy pre-Phase-2 SQLite analysis record: canonical system_risk, "
            "seven-dimensional breakdown, and Phase 2.1 source provenance are absent. "
            "Historical record preserved unmodified; pass ?reanalyze=true to recompute "
            "in memory without altering database history."
        )
        return result

    has_attributions_field = (
        isinstance(sys_risk, dict)
        and "component_attributions" in sys_risk
        and sys_risk.get("component_attributions") is not None
    )
    if not has_attributions_field:
        result.analysis_schema_version = "phase2.0-unified-v1"
        result.is_legacy_record = True
        result.legacy_notice = (
            "Legacy Phase 2.0 SQLite analysis record: system_risk is present, but "
            "Phase 2.1 component_attributions and extended finding provenance fields are absent. "
            "Historical record preserved unmodified; pass ?reanalyze=true to recompute "
            "in memory without altering database history."
        )
        return result

    if not result.analysis_schema_version:
        result.analysis_schema_version = "phase2.1-explainable-v1"
    result.is_legacy_record = bool(data.get("is_legacy_record", False))
    result.legacy_notice = data.get("legacy_notice")
    return result

@router.get("/health")
def health_check():
    return {"status": "healthy", "service": "TraceIQ Objective 2 Analysis Engine"}

@router.get("/demo", response_model=ArchitectureModel)
def get_demo_architecture():
    """
    Returns the realistic 13-node, 20-edge demo architecture crafted for Objective 2.
    """
    return DEMO_ARCHITECTURE

@router.post("/architecture/import", response_model=Dict[str, Any])
def import_architecture(
    model: ArchitectureModel, db: Session = Depends(get_db)
):
    """
    Imports and stores an Objective-1-compatible architecture blueprint JSON.
    """
    project_id = f"proj-{uuid.uuid4().hex[:8]}"
    project_record = ProjectRecord(
        id=project_id,
        name=model.systemName,
        version=model.version or "1.0.0",
        architecture_json=model.model_dump_json(),
    )
    db.add(project_record)
    db.commit()

    return {
        "success": True,
        "project_id": project_id,
        "system_name": model.systemName,
        "entities_count": len(model.entities),
        "relationships_count": len(model.relationships),
    }

@router.post("/codebase/upload")
async def upload_codebase(
    file: UploadFile = File(...),
    project_id: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Accepts a codebase ZIP archive, extracts architecture components and dependencies,
    and runs the Objective 2 graph analysis pipeline on the extracted system.
    """
    if not file.filename.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Invalid file type. Please upload a .zip archive.")

    try:
        content = await file.read()
        architecture = CodebaseService.extract_from_zip(content, filename=file.filename)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to extract codebase: {str(e)}")

    if not architecture.entities:
        raise HTTPException(status_code=400, detail="No architectural components could be extracted from this codebase.")

    proj_id = project_id or f"proj-{uuid.uuid4().hex[:8]}"

    # Run complete analysis
    analysis = AnalysisPipeline.execute_analysis(architecture, project_id=proj_id)
    _LATEST_ANALYSIS_CACHE[proj_id] = analysis
    _LATEST_ANALYSIS_CACHE["current-project"] = analysis

    # Persist in SQLite
    try:
        project_record = ProjectRecord(
            id=proj_id,
            name=architecture.systemName,
            version=architecture.version or "1.0.0",
            architecture_json=architecture.model_dump_json(),
        )
        db.add(project_record)

        run_record = AnalysisRecord(
            id=f"run-{uuid.uuid4().hex[:8]}",
            project_id=proj_id,
            critical_count=len([c for c in analysis.critical_components if c.criticality_tier == "CRITICAL"]),
            high_risk_count=len([d for d in analysis.high_risk_dependencies if d.risk_level in ("CRITICAL", "HIGH")]),
            spof_count=len([s for s in analysis.spofs if s.is_spof]),
            complexity_rating=analysis.complexity.complexity_rating,
            result_json=analysis.model_dump_json(),
        )
        db.add(run_record)
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.warning(f"Failed to persist uploaded codebase analysis for project {proj_id}: {exc}")

    return {
        "architecture": architecture,
        "analysis": analysis
    }

@router.post("/analyze", response_model=Objective2AnalysisResult)
def analyze_architecture(
    model: ArchitectureModel, project_id: str = "current-project", db: Session = Depends(get_db)
):
    """
    Runs the complete Objective 2 dependency analysis on the provided architecture model.
    """
    if not model.entities:
        raise HTTPException(status_code=400, detail="Architecture must contain at least 1 entity.")

    result = AnalysisPipeline.execute_analysis(model, project_id=project_id)
    _LATEST_ANALYSIS_CACHE[project_id] = result

    # Persist in SQLite
    try:
        run_record = AnalysisRecord(
            id=f"run-{uuid.uuid4().hex[:8]}",
            project_id=project_id,
            critical_count=len([c for c in result.critical_components if c.criticality_tier == "CRITICAL"]),
            high_risk_count=len([d for d in result.high_risk_dependencies if d.risk_level in ("CRITICAL", "HIGH")]),
            spof_count=len([s for s in result.spofs if s.is_spof]),
            complexity_rating=result.complexity.complexity_rating,
            result_json=result.model_dump_json(),
        )
        db.add(run_record)
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.warning(f"Failed to persist analysis record for project {project_id}: {exc}")

    return result

@router.get("/projects/{project_id}/analysis", response_model=Objective2AnalysisResult)
def get_project_analysis(
    project_id: str,
    reanalyze: bool = Query(default=False, description="Recompute latest stored architecture in memory using current engine without mutating historical DB rows."),
    db: Session = Depends(get_db),
):
    """
    Retrieves the latest analysis result for a project.
    Detects legacy SQLite records without modifying historical rows; pass ?reanalyze=true
    to recompute with the current Phase 2.1 engine in memory.
    """
    if not reanalyze and project_id in _LATEST_ANALYSIS_CACHE:
        return _LATEST_ANALYSIS_CACHE[project_id]

    if project_id in ("demo", "demo-project"):
        result = AnalysisPipeline.execute_analysis(DEMO_ARCHITECTURE, project_id="demo-project")
        _LATEST_ANALYSIS_CACHE[project_id] = result
        return result

    # Check database
    run_record = (
        db.query(AnalysisRecord)
        .filter(AnalysisRecord.project_id == project_id)
        .order_by(AnalysisRecord.analyzed_at.desc())
        .first()
    )
    if run_record:
        data = json.loads(run_record.result_json)
        if reanalyze:
            arch_payload = data.get("architecture")
            if not arch_payload:
                proj_record = (
                    db.query(ProjectRecord)
                    .filter(ProjectRecord.id == project_id)
                    .first()
                )
                if proj_record and proj_record.architecture_json:
                    arch_payload = json.loads(proj_record.architecture_json)
            if not arch_payload:
                raise HTTPException(
                    status_code=422,
                    detail=f"Cannot reanalyze project '{project_id}': stored record lacks architecture payload.",
                )
            arch_model = ArchitectureModel(**arch_payload)
            recomputed = AnalysisPipeline.execute_analysis(arch_model, project_id=project_id)
            return recomputed
        return _normalize_loaded_analysis_record(data)

    raise HTTPException(status_code=404, detail=f"No analysis found for project '{project_id}'.")

@router.get("/projects/{project_id}/metrics", response_model=Dict[str, ComponentMetrics])
def get_component_metrics(
    project_id: str,
    reanalyze: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    analysis = get_project_analysis(project_id, reanalyze=reanalyze, db=db)
    return analysis.component_metrics

@router.get("/projects/{project_id}/critical-components", response_model=List[CriticalComponent])
def get_critical_components(
    project_id: str,
    reanalyze: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    analysis = get_project_analysis(project_id, reanalyze=reanalyze, db=db)
    return analysis.critical_components

@router.get("/projects/{project_id}/spofs", response_model=List[SpofAnalysis])
def get_spofs(
    project_id: str,
    reanalyze: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    analysis = get_project_analysis(project_id, reanalyze=reanalyze, db=db)
    return analysis.spofs

@router.get("/projects/{project_id}/complexity", response_model=ComplexityAnalysis)
def get_complexity(
    project_id: str,
    reanalyze: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    analysis = get_project_analysis(project_id, reanalyze=reanalyze, db=db)
    return analysis.complexity

@router.get("/projects/{project_id}/risk-analysis", response_model=Dict[str, Any])
def get_risk_analysis(
    project_id: str,
    reanalyze: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    analysis = get_project_analysis(project_id, reanalyze=reanalyze, db=db)
    return {
        "system_risk": analysis.system_risk,
        "high_risk_dependencies": analysis.high_risk_dependencies,
        "component_risks": analysis.component_risks,
        "analysis_schema_version": analysis.analysis_schema_version,
        "is_legacy_record": analysis.is_legacy_record,
        "legacy_notice": analysis.legacy_notice,
    }

@router.post("/simulate", response_model=ChangeSimulationResult)
def simulate_architecture_change(
    request: ChangeSimulationRequest,
    project_id: str = "sim-run",
):
    """
    Executes an Objective 3 sequential hypothetical change simulation on an architecture model.
    Guarantees isolation: input architecture is never mutated.
    Returns before/after analyses, sequential steps, affected nodes, propagation paths,
    risk delta, and Modeled Structural Risk Attribution Ledger (with deprecated causal_risk_ledger alias).
    """
    if not request.current_architecture.entities:
        raise HTTPException(status_code=400, detail="Current architecture must contain at least 1 entity.")

    try:
        return SimulationService.simulate_change(
            request.current_architecture,
            request.changes,
            project_id=project_id,
        )
    except SimulationValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

