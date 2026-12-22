from typing import List, Dict, Set, Any, Optional
from ..models.schemas import ArchitectureModel, ArchitectureRelationship

DEPENDENCY_RELATIONSHIP_TYPES: Set[str] = {
    'CALLS',
    'USES',
    'DEPENDS_ON',
    'CONNECTS_TO',
    'QUERIES',
    'LOADS',
    'IMPORTS',
    'PUBLISHES',
    'SUBSCRIBES',
}

CONTAINMENT_RELATIONSHIP_TYPES: Set[str] = {
    'CONTAINS',
}

API_EXPOSURE_RELATIONSHIP_TYPES: Set[str] = {
    'EXPOSES',
    'EXPOSES_ROUTE',
}

def normalize_rel_type(type_str: Optional[str]) -> str:
    if not type_str:
        return ''
    return type_str.strip().upper()

class ProjectionSummary:
    def __init__(
        self,
        total_count: int,
        dependency_count: int,
        containment_count: int,
        api_exposure_count: int,
        other_count: int,
        breakdown: Dict[str, int],
    ):
        self.total_count = total_count
        self.dependency_count = dependency_count
        self.containment_count = containment_count
        self.api_exposure_count = api_exposure_count
        self.other_count = other_count
        self.breakdown = breakdown

    def __getitem__(self, item: str) -> Any:
        return getattr(self, item)

    def get(self, item: str, default: Any = None) -> Any:
        return getattr(self, item, default)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "total_count": self.total_count,
            "dependency_count": self.dependency_count,
            "containment_count": self.containment_count,
            "api_exposure_count": self.api_exposure_count,
            "other_count": self.other_count,
            "breakdown": self.breakdown,
        }

class GraphProjections:
    def __init__(
        self,
        dependency: List[ArchitectureRelationship],
        containment: List[ArchitectureRelationship],
        api_exposure: List[ArchitectureRelationship],
        other: List[ArchitectureRelationship],
        breakdown: Dict[str, int],
    ):
        self.dependency = dependency
        self.containment = containment
        self.api_exposure = api_exposure
        self.other = other
        self.summary = ProjectionSummary(
            total_count=len(dependency) + len(containment) + len(api_exposure) + len(other),
            dependency_count=len(dependency),
            containment_count=len(containment),
            api_exposure_count=len(api_exposure),
            other_count=len(other),
            breakdown=breakdown,
        )

    @property
    def apiExposure(self) -> List[ArchitectureRelationship]:
        return self.api_exposure

    def to_dict(self) -> Dict[str, Any]:
        return {
            "dependency": [r.model_dump() for r in self.dependency],
            "containment": [r.model_dump() for r in self.containment],
            "api_exposure": [r.model_dump() for r in self.api_exposure],
            "other": [r.model_dump() for r in self.other],
            "summary": self.summary.to_dict(),
        }

class GraphProjectionService:
    """
    Service for projecting architectural relationships into semantically distinct graph views
    without modifying or mutating the original architecture model.
    """

    @classmethod
    def classify_relationship(cls, rel: Any) -> str:
        """
        Classifies a single relationship into 'dependency', 'containment', 'api_exposure', or 'other'.
        """
        raw_type = rel if isinstance(rel, str) else getattr(rel, 'type', '')
        norm = normalize_rel_type(raw_type)

        if norm in DEPENDENCY_RELATIONSHIP_TYPES:
            return 'dependency'
        if norm in CONTAINMENT_RELATIONSHIP_TYPES:
            return 'containment'
        if norm in API_EXPOSURE_RELATIONSHIP_TYPES:
            return 'api_exposure'
        return 'other'

    @classmethod
    def project_relationships(
        cls, relationships: List[ArchitectureRelationship]
    ) -> GraphProjections:
        """
        Evaluates all relationships and categorizes them into derived projection views.
        GUARANTEE: Does not mutate the input array or relationships.
        """
        dependency: List[ArchitectureRelationship] = []
        containment: List[ArchitectureRelationship] = []
        api_exposure: List[ArchitectureRelationship] = []
        other: List[ArchitectureRelationship] = []
        breakdown: Dict[str, int] = {}

        for rel in relationships:
            raw_type = getattr(rel, 'type', 'UNKNOWN')
            breakdown[raw_type] = breakdown.get(raw_type, 0) + 1

            cat = cls.classify_relationship(rel)
            if cat == 'dependency':
                dependency.append(rel)
            elif cat == 'containment':
                containment.append(rel)
            elif cat == 'api_exposure':
                api_exposure.append(rel)
            else:
                other.append(rel)

        return GraphProjections(
            dependency=dependency,
            containment=containment,
            api_exposure=api_exposure,
            other=other,
            breakdown=breakdown,
        )

    @classmethod
    def get_dependency_relationships(
        cls, architecture: ArchitectureModel
    ) -> List[ArchitectureRelationship]:
        return cls.project_relationships(architecture.relationships).dependency

    @classmethod
    def get_containment_relationships(
        cls, architecture: ArchitectureModel
    ) -> List[ArchitectureRelationship]:
        return cls.project_relationships(architecture.relationships).containment

    @classmethod
    def get_api_exposure_relationships(
        cls, architecture: ArchitectureModel
    ) -> List[ArchitectureRelationship]:
        return cls.project_relationships(architecture.relationships).api_exposure

    @classmethod
    def get_other_relationships(
        cls, architecture: ArchitectureModel
    ) -> List[ArchitectureRelationship]:
        return cls.project_relationships(architecture.relationships).other

    @classmethod
    def is_dependency_relationship(cls, rel: Any) -> bool:
        return cls.classify_relationship(rel) == 'dependency'

    @classmethod
    def is_containment_relationship(cls, rel: Any) -> bool:
        return cls.classify_relationship(rel) == 'containment'

    @classmethod
    def is_api_exposure_relationship(cls, rel: Any) -> bool:
        return cls.classify_relationship(rel) == 'api_exposure'
