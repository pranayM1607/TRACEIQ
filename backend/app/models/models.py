from sqlalchemy import Column, Integer, String, ForeignKey, Float, DateTime, Enum as SAEnum
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum
from app.core.database import Base

class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True)
    description = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    services = relationship("Service", back_populates="project")
    schema_versions = relationship("SchemaVersion", back_populates="project")

class Service(Base):
    __tablename__ = "services"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    metadata_json = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    
    project = relationship("Project", back_populates="services")
    dependencies_out = relationship("Dependency", foreign_keys='Dependency.source_service_id', back_populates="source_service")
    dependencies_in = relationship("Dependency", foreign_keys='Dependency.target_service_id', back_populates="target_service")

class Dependency(Base):
    __tablename__ = "dependencies"
    id = Column(Integer, primary_key=True, index=True)
    source_service_id = Column(Integer, ForeignKey("services.id"))
    target_service_id = Column(Integer, ForeignKey("services.id"))
    dependency_type = Column(String)
    metadata_json = Column(String, nullable=True)
    
    source_service = relationship("Service", foreign_keys=[source_service_id], back_populates="dependencies_out")
    target_service = relationship("Service", foreign_keys=[target_service_id], back_populates="dependencies_in")

class SchemaVersion(Base):
    __tablename__ = "schema_versions"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    version = Column(String)
    schema_definition = Column(String)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    
    project = relationship("Project", back_populates="schema_versions")

class AnalysisStatus(str, enum.Enum):
    PENDING = "PENDING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"

class AnalysisResult(Base):
    __tablename__ = "analysis_results"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    status = Column(SAEnum(AnalysisStatus), default=AnalysisStatus.PENDING)
    risk_score = Column(Float, nullable=True)
    blast_radius = Column(String, nullable=True)
    ai_recommendation = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
