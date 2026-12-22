import re
from typing import Any, Dict, List
from ..models.schemas import ArchitectureEntity

DATA_MODEL_ROLES = {"entity", "dto", "model", "pojo", "domain", "schema"}
LIBRARY_ROLES = {"library", "generated", "utility", "helper"}

RUNTIME_ANNOTATIONS = {
    "restcontroller",
    "controller",
    "service",
    "repository",
    "dubboservice",
    "springbootapplication",
}

ENTITY_ANNOTATIONS = {
    "entity",
    "table",
    "embeddable",
    "mappedsuperclass",
    "document",
    "data",
    "value",
}


def classify_component(entity: ArchitectureEntity) -> Dict[str, Any]:
    """
    Deterministic evidence-based classifier mirroring src/engine/componentClassifier.ts.
    Separates runtime deployable services/datastores/external systems from code-level artifacts
    (API contracts, DTOs/entities, libraries/generated stubs, UI components, source modules).
    """
    # Respect explicit classification if already populated consistently on the entity
    if (
        entity.component_category
        and entity.is_runtime_component is not None
        and entity.operational_spof_eligible is not None
    ):
        return {
            "component_category": entity.component_category,
            "is_runtime_component": entity.is_runtime_component,
            "operational_spof_eligible": entity.operational_spof_eligible,
            "classification_reason": entity.classification_reason
            or f"Classified as {entity.component_category}.",
        }

    meta: Dict[str, Any] = entity.metadata or {}
    role = str(meta.get("role") or "").strip().lower()
    kind = str(meta.get("kind") or "").strip().lower()
    ev_file = entity.sourceEvidence.file if entity.sourceEvidence else ""
    file_path = str(meta.get("filePath") or ev_file or "").replace("\\", "/").lower()
    filename = file_path.split("/")[-1] if file_path else ""
    stem = re.sub(r"\.[^.]+$", "", filename)
    tech = str(entity.technology or "").lower()
    raw_annos = meta.get("annotations") or []
    annotations: List[str] = (
        [str(a).lower() for a in raw_annos] if isinstance(raw_annos, list) else []
    )
    lower_id = (entity.id or "").lower()

    if entity.type == "Database":
        return {
            "component_category": "DATASTORE",
            "is_runtime_component": True,
            "operational_spof_eligible": True,
            "classification_reason": f"Database resource ({entity.technology or 'Datastore'}).",
        }
    if entity.type == "External System":
        return {
            "component_category": "EXTERNAL_SYSTEM",
            "is_runtime_component": True,
            "operational_spof_eligible": True,
            "classification_reason": f"External runtime dependency ({entity.technology or 'External API'}).",
        }
    if entity.type == "API":
        return {
            "component_category": "API_ENDPOINT",
            "is_runtime_component": False,
            "operational_spof_eligible": False,
            "classification_reason": "Declared HTTP/API endpoint contract exposed by a controller or router.",
        }

    has_explicit_runtime_role = (
        bool(meta.get("runtime"))
        or role in {"controller", "service", "repository"}
        or any(a in RUNTIME_ANNOTATIONS for a in annotations)
        or any(
            kw in tech
            for kw in (
                "fastapi",
                "flask",
                "express",
                "nestjs",
                "spring boot",
                "spring data jpa",
                "dubbo",
                "celery",
                "docker",
                "kubernetes",
                "envoy",
                "kong",
                "proxy",
                "grpc",
            )
        )
    )

    if (
        role == "config"
        or "configuration" in tech
        or (
            bool(re.search(r"\.(properties|ya?ml|toml|ini|env)$", file_path))
            and entity.type not in {"Service", "Application"}
            and not has_explicit_runtime_role
        )
    ):
        return {
            "component_category": "CONFIG_ARTIFACT",
            "is_runtime_component": False,
            "operational_spof_eligible": False,
            "classification_reason": f"Configuration artifact ({file_path or entity.technology}).",
        }

    has_entity_anno = any(a in ENTITY_ANNOTATIONS for a in annotations)
    in_data_model_path = bool(
        re.search(r"(?:^|/)(?:entity|entities|dto|dtos|model|models|pojo|domain|schemas?)(?:/|$)", file_path)
    )
    if not has_explicit_runtime_role and (
        role in DATA_MODEL_ROLES
        or has_entity_anno
        or kind == "record"
        or "domain entity" in tech
        or "dto" in tech
        or (in_data_model_path and "java" in tech)
    ):
        return {
            "component_category": "DATA_MODEL_DTO",
            "is_runtime_component": False,
            "operational_spof_eligible": False,
            "classification_reason": f"In-process data model / DTO / @Entity artifact ({file_path or entity.name}).",
        }

    is_generated_proto = (
        bool(re.search(r"(?:_pb2(?:_grpc)?|\.pb)$", stem))
        or "_pb2" in lower_id
        or "protobuf" in tech
    )
    is_logger_or_util_stem = (
        bool(re.search(r"^(?:logger|logging|utils?|helpers?|constants?)$", stem))
        or lower_id == "logger-service"
        or stem.startswith("exportutils")
    )
    if (
        entity.type == "Library"
        or role in LIBRARY_ROLES
        or is_generated_proto
        or (is_logger_or_util_stem and not has_explicit_runtime_role)
    ):
        return {
            "component_category": "LIBRARY_GENERATED",
            "is_runtime_component": False,
            "operational_spof_eligible": False,
            "classification_reason": (
                f"Generated gRPC/Protobuf stub module ({file_path or entity.name})."
                if is_generated_proto
                else f"Library or shared utility helper ({file_path or entity.name})."
            ),
        }

    if (
        role == "ui_component"
        or "react component" in tech
        or "vue component" in tech
        or "angular component" in tech
    ):
        return {
            "component_category": "UI_COMPONENT",
            "is_runtime_component": False,
            "operational_spof_eligible": False,
            "classification_reason": f"Client UI component module ({file_path or entity.name}) bundled into frontend asset.",
        }

    is_type_module = (
        stem in {"types", "interfaces"}
        or file_path.endswith(".d.ts")
        or "type definitions" in tech
    )
    is_java_interface = kind == "interface" and not has_explicit_runtime_role
    if (entity.type == "Module" and not has_explicit_runtime_role) or is_type_module or is_java_interface:
        return {
            "component_category": "SOURCE_MODULE",
            "is_runtime_component": False,
            "operational_spof_eligible": False,
            "classification_reason": (
                f"Compile-time type/interface module ({file_path or entity.name})."
                if is_type_module
                else f"Source module / interface declaration ({file_path or entity.name})."
            ),
        }

    return {
        "component_category": "RUNTIME_SERVICE",
        "is_runtime_component": True,
        "operational_spof_eligible": True,
        "classification_reason": f"Runtime service/process component ({entity.technology or entity.type}).",
    }
