from typing import Dict, Any, List, Optional, Tuple
import networkx as nx
from ..models.schemas import ArchitectureModel, ArchitectureEntity, ArchitectureRelationship
from .graph_projection_service import GraphProjectionService

_REL_TYPE_PRIORITY: Dict[str, int] = {
    "CALLS": 9,
    "QUERIES": 8,
    "QUERIES_DATABASE": 8,
    "CONNECTS_TO": 7,
    "CONNECTS_TO_EXTERNAL_SYSTEM": 7,
    "PUBLISHES": 6,
    "SUBSCRIBES": 5,
    "LOADS": 4,
    "USES": 3,
    "DEPENDS_ON": 2,
    "DEPENDS_ON_MODULE": 2,
    "IMPORTS": 1,
}


def select_primary_relationship(rels: List[ArchitectureRelationship]) -> ArchitectureRelationship:
    """Selects a deterministic representative relationship from parallel edges on the same (source, target) pair."""
    return max(
        rels,
        key=lambda r: (_REL_TYPE_PRIORITY.get((r.type or "").strip().upper(), 0), r.id),
    )


class GraphService:
    @staticmethod
    def build_networkx_graph(
        architecture: ArchitectureModel, projection: str = "dependency"
    ) -> nx.DiGraph:
        """
        Constructs a simple NetworkX directed graph G = (V, E_unique) from the architecture model.
        Nodes represent components with full metadata attributes.
        Edges represent unique directed pairs (source, target) aggregated from relationships selected
        by the specified projection:
        - "dependency" (default): CALLS, USES, DEPENDS_ON, CONNECTS_TO, QUERIES, LOADS, IMPORTS, PUBLISHES, SUBSCRIBES.
        - "containment": CONTAINS.
        - "api_exposure": EXPOSES, EXPOSES_ROUTE.
        - "full" or "all": All relationships regardless of semantic category.

        Parallel relationships connecting the same (source, target) pair are aggregated onto the single
        directed edge (`relationship_ids`, `relationship_types`, `protocols`, `relationship_count`)
        while preserving every original relationship record in the architecture model.
        """
        G = nx.DiGraph()

        # Add nodes with all architectural attributes
        for entity in architecture.entities:
            G.add_node(
                entity.id,
                name=entity.name,
                type=entity.type,
                technology=entity.technology,
                source=entity.source,
                description=entity.description or "",
                metadata=entity.metadata or {},
                incoming_relationship_count=0,
                outgoing_relationship_count=0,
            )

        # Select relationships based on projection
        norm_proj = (projection or "dependency").strip().lower()
        if norm_proj == "dependency":
            selected_rels = GraphProjectionService.get_dependency_relationships(architecture)
        elif norm_proj == "containment":
            selected_rels = GraphProjectionService.get_containment_relationships(architecture)
        elif norm_proj in ("api_exposure", "exposure", "api"):
            selected_rels = GraphProjectionService.get_api_exposure_relationships(architecture)
        elif norm_proj in ("full", "all"):
            selected_rels = architecture.relationships
        else:
            selected_rels = GraphProjectionService.get_dependency_relationships(architecture)

        # Group parallel relationships by (source, target)
        grouped_pairs: Dict[Tuple[str, str], List[ArchitectureRelationship]] = {}
        for rel in selected_rels:
            if not G.has_node(rel.source):
                G.add_node(
                    rel.source,
                    name=rel.source,
                    type="Service",
                    technology="Generic",
                    incoming_relationship_count=0,
                    outgoing_relationship_count=0,
                )
            if not G.has_node(rel.target):
                G.add_node(
                    rel.target,
                    name=rel.target,
                    type="Service",
                    technology="Generic",
                    incoming_relationship_count=0,
                    outgoing_relationship_count=0,
                )

            G.nodes[rel.source]["outgoing_relationship_count"] += 1
            G.nodes[rel.target]["incoming_relationship_count"] += 1

            pair_key = (rel.source, rel.target)
            grouped_pairs.setdefault(pair_key, []).append(rel)

        # Add aggregated directed edges deterministically
        for (src, tgt), rels in grouped_pairs.items():
            primary = select_primary_relationship(rels)
            rel_ids = [r.id for r in rels]
            rel_types: List[str] = []
            protocols: List[str] = []
            for r in rels:
                if r.type not in rel_types:
                    rel_types.append(r.type)
                proto = r.protocol or "Default"
                if proto not in protocols:
                    protocols.append(proto)

            G.add_edge(
                src,
                tgt,
                id=primary.id,
                type=primary.type,
                protocol=primary.protocol or "Default",
                relationship_ids=rel_ids,
                relationship_types=rel_types,
                protocols=protocols,
                relationship_count=len(rels),
                description=primary.description or f"{src} {', '.join(rel_types)} {tgt}",
            )

        G.graph["projection"] = norm_proj
        G.graph["relationship_count"] = len(selected_rels)
        G.graph["unique_pair_count"] = G.number_of_edges()
        G.graph["total_architecture_relationships"] = len(architecture.relationships)

        return G

    @classmethod
    def build_dependency_graph(cls, architecture: ArchitectureModel) -> nx.DiGraph:
        return cls.build_networkx_graph(architecture, projection="dependency")

    @classmethod
    def build_containment_graph(cls, architecture: ArchitectureModel) -> nx.DiGraph:
        return cls.build_networkx_graph(architecture, projection="containment")

    @classmethod
    def build_api_exposure_graph(cls, architecture: ArchitectureModel) -> nx.DiGraph:
        return cls.build_networkx_graph(architecture, projection="api_exposure")

    @classmethod
    def build_full_graph(cls, architecture: ArchitectureModel) -> nx.DiGraph:
        return cls.build_networkx_graph(architecture, projection="full")

    @staticmethod
    def validate_graph(G: nx.DiGraph) -> Dict[str, Any]:
        """
        Validates the graph topology and returns basic structural status.
        """
        return {
            "node_count": G.number_of_nodes(),
            "edge_count": G.number_of_edges(),
            "is_directed": G.is_directed(),
            "is_empty": G.number_of_nodes() == 0,
            "connected_components": nx.number_weakly_connected_components(G) if G.number_of_nodes() > 0 else 0
        }
