import networkx as nx
from typing import List
from app.models import models
from app.schemas import schemas


def build_graph(
    services: List[models.Service],
    dependencies: List[models.Dependency]
) -> nx.DiGraph:

    G = nx.DiGraph()

    # Add services as graph nodes
    for service in services:
        G.add_node(
            service.id,
            name=service.name
        )

    # Add dependencies as directed edges
    for dep in dependencies:
        G.add_edge(
            dep.source_service_id,
            dep.target_service_id,
            dependency_type=dep.dependency_type
        )

    return G


def get_highly_connected(
    G: nx.DiGraph,
    limit: int = 5
) -> List[schemas.ServiceDegree]:

    degrees = []

    for node in G.nodes():

        in_degree = G.in_degree(node)
        out_degree = G.out_degree(node)
        total_degree = in_degree + out_degree

        degrees.append(
            schemas.ServiceDegree(
                service_id=node,
                service_name=G.nodes[node]["name"],
                in_degree=in_degree,
                out_degree=out_degree,
                total_degree=total_degree
            )
        )

    # Highest total degree first
    degrees.sort(
        key=lambda x: x.total_degree,
        reverse=True
    )

    return degrees[:limit]


def analyze_graph(
    G: nx.DiGraph
) -> schemas.ProjectAnalysisSummary:

    node_count = G.number_of_nodes()
    edge_count = G.number_of_edges()

    # --------------------------------
    # Relationships
    # --------------------------------

    relationships = []

    for u, v in G.edges():

        relationships.append(
            schemas.DependencyRelationship(
                source=G.nodes[u]["name"],
                target=G.nodes[v]["name"]
            )
        )

    # --------------------------------
    # Cycles
    # --------------------------------

    cycles = []

    for cycle in nx.simple_cycles(G):

        cycles.append(
            [
                G.nodes[n]["name"]
                for n in cycle
            ]
        )

    # --------------------------------
    # Isolated services
    # --------------------------------

    isolated = [
        G.nodes[n]["name"]
        for n in G.nodes()
        if G.degree(n) == 0
    ]

    # --------------------------------
    # Highly connected services
    # --------------------------------

    highly_connected = get_highly_connected(G)

    # --------------------------------
    # Dependency chains
    # --------------------------------

    chains = []

    roots = [
        n
        for n in G.nodes()
        if G.in_degree(n) == 0
        and G.out_degree(n) > 0
    ]

    leaves = [
        n
        for n in G.nodes()
        if G.out_degree(n) == 0
        and G.in_degree(n) > 0
    ]

    count = 0

    for root in roots:

        for leaf in leaves:

            if count >= 20:
                break

            try:

                paths = list(
                    nx.all_simple_paths(
                        G,
                        root,
                        leaf
                    )
                )

                for path in paths:

                    chains.append(
                        [
                            G.nodes[n]["name"]
                            for n in path
                        ]
                    )

                    count += 1

                    if count >= 20:
                        break

            except nx.NetworkXNoPath:
                continue

    # --------------------------------
    # Return graph summary
    # --------------------------------

    return schemas.ProjectAnalysisSummary(
        graph_summary=schemas.GraphSummary(
            node_count=node_count,
            edge_count=edge_count
        ),

        relationships=schemas.DependencyRelationships(
            dependencies=relationships
        ),

        highly_connected_services=highly_connected,

        cycles=schemas.Cycles(
            cycles=cycles
        ),

        isolated_services=isolated,

        dependency_chains=chains
    )


# ============================================================
# RISK SCORE
# ============================================================

def calculate_risk_score(G: nx.DiGraph) -> int:
    """
    Calculate a canonical topological structural risk score from 0 to 100
    aligned with TraceIQ's Phase 2 unified risk dimensions (coupling, centrality hub,
    directed SPOF articulation, directed cycles, and depth propagation) on G_dep.

    Legacy max_degree*15 + cycles*20 + isolated*5 heuristic has been replaced because
    it penalized isolated components (+5 each) and omitted SPOF/propagation depth.
    """

    # Empty project
    n = G.number_of_nodes()
    if n == 0:
        return 0

    e_unique = G.number_of_edges()
    if e_unique == 0:
        return 0

    wcc = nx.number_weakly_connected_components(G)
    avg_degree = (2.0 * e_unique) / n
    density = e_unique / (n * (n - 1)) if n > 1 else 0.0
    excess_edges = max(0, e_unique - max(0, n - wcc))

    dim_coupling = min(
        1.0,
        0.45 * min(1.0, avg_degree / 5.0)
        + 0.30 * min(1.0, excess_edges / max(2.0, float(n)))
        + 0.25 * min(1.0, (density * min(1.0, n / 6.0)) / 0.25),
    ) * 16.0

    # Centrality hub leverage
    betw = nx.betweenness_centrality(G, normalized=True) if n > 2 else {u: 0.0 for u in G.nodes()}
    in_deg_cap = max(3.0, min(8.0, 0.35 * max(1, n - 1)))
    blast_cap = max(3.0, min(10.0, 0.5 * max(1, n - 1)))
    hub_scores = []
    upstream_counts = []
    for node in G.nodes():
        in_deg = G.in_degree(node)
        anc = len(nx.ancestors(G, node))
        upstream_counts.append(anc)
        hub = min(
            1.0,
            0.35 * min(1.0, in_deg / in_deg_cap)
            + 0.35 * betw.get(node, 0.0)
            + 0.30 * min(1.0, anc / blast_cap),
        )
        hub_scores.append(hub)
    hub_scores.sort(reverse=True)
    peak_hub = hub_scores[0] if hub_scores else 0.0
    mean_top3 = sum(hub_scores[: min(3, len(hub_scores))]) / min(3, len(hub_scores))
    dim_criticality = min(1.0, 0.60 * peak_hub + 0.40 * mean_top3) * 16.0

    # Directed counterfactual SPOFs
    spof_count = 0
    peak_spof_reach = 0.0
    baseline_pairs = [(s, t) for s in G.nodes() for t in nx.descendants(G, s)]
    for v in G.nodes():
        G_sub = G.copy()
        G_sub.remove_node(v)
        affected = set()
        for s, t in baseline_pairs:
            if s != v and t != v and not nx.has_path(G_sub, s, t):
                affected.add(s)
                affected.add(t)
        if affected or (G.out_degree(v) == 0 and G.in_degree(v) >= 2):
            spof_count += 1
            anc_count = len(nx.ancestors(G, v))
            total_aff = len(affected | set(nx.ancestors(G, v))) if G.out_degree(v) == 0 and G.in_degree(v) >= 2 else len(affected)
            peak_spof_reach = max(peak_spof_reach, min(1.0, max(total_aff, anc_count) / max(2.0, min(12.0, float(n - 1)))))
    dim_spof = (
        min(1.0, 0.60 * min(1.0, spof_count / max(3.0, min(8.0, 0.4 * n))) + 0.40 * peak_spof_reach) * 20.0
        if spof_count > 0
        else 0.0
    )

    # Directed cycles & SCCs
    sccs = list(nx.strongly_connected_components(G))
    cyclic_nodes = {u for scc in sccs if len(scc) >= 2 for u in scc}
    for u in G.nodes():
        if G.has_edge(u, u):
            cyclic_nodes.add(u)
    cycle_count = len(list(nx.simple_cycles(G)))
    dim_cycles = (
        min(
            1.0,
            0.55 * min(1.0, (len(cyclic_nodes) / n) / 0.50)
            + 0.45 * min(1.0, max(cycle_count, 1 if cyclic_nodes else 0) / 4.0),
        )
        * 16.0
        if (cycle_count > 0 or cyclic_nodes)
        else 0.0
    )

    # Depth & propagation (DAG / condensation DAG longest path)
    cond = nx.condensation(G)
    max_depth = nx.dag_longest_path_length(cond) if cond.number_of_edges() > 0 else 0
    mean_blast = sum(u / max(3.0, n - 1) for u in upstream_counts) / n
    dim_depth = min(
        1.0,
        0.60 * min(1.0, max(0, max_depth - 1) / 5.0)
        + 0.40 * min(1.0, mean_blast / 0.50),
    ) * 10.0

    score = round(dim_coupling + dim_criticality + dim_spof + dim_cycles + dim_depth)
    return int(max(0, min(100, score)))


# ============================================================
# BLAST RADIUS
# ============================================================

def calculate_blast_radius(
    G: nx.DiGraph
) -> str:
    """
    Calculate blast radius based on the maximum
    number of downstream services affected by
    failure of one service.
    """

    if G.number_of_nodes() == 0:
        return "LOW"

    max_affected = 0

    for node in G.nodes():

        affected_services = nx.descendants(
            G,
            node
        )

        affected_count = len(
            affected_services
        )

        max_affected = max(
            max_affected,
            affected_count
        )

    if max_affected >= 5:
        return "CRITICAL"

    elif max_affected >= 3:
        return "HIGH"

    elif max_affected >= 1:
        return "MEDIUM"

    else:
        return "LOW"


# ============================================================
# AI RECOMMENDATION
# ============================================================

def generate_recommendation(
    G: nx.DiGraph,
    risk_score: int,
    blast_radius: str
) -> str:
    """
    Generate an architecture recommendation based
    on the calculated risk and blast radius.

    Note:
    This is currently rule-based.
    It can later be replaced with an actual LLM.
    """

    # Critical risk (>= 70)
    if risk_score >= 70:

        return (
            "Critical architectural risk detected. "
            "Prioritize highly connected services, "
            "introduce redundancy, and strengthen "
            "monitoring and failure recovery mechanisms."
        )

    # High risk (>= 50) or high blast radius
    if risk_score >= 50 or blast_radius in ["HIGH", "CRITICAL"]:

        return (
            "High architectural risk or large dependency blast radius detected. "
            "Reduce tightly coupled dependencies and introduce "
            "fault isolation for critical services."
        )

    # Medium risk (>= 25)
    if risk_score >= 25:

        return (
            "Moderate architectural risk detected. "
            "Monitor highly connected services and review "
            "their dependencies to prevent cascading failures."
        )

    # Low risk
    return (
        "Low architectural risk detected. "
        "Continue monitoring service dependencies and "
        "review the architecture as the project grows."
    )


# ============================================================
# SERVICE IMPACT
# ============================================================

def get_service_impact(
    G: nx.DiGraph,
    service_id: int
) -> schemas.ImpactAnalysis:

    if service_id not in G:
        raise ValueError(
            "Service not found in graph"
        )

    ancestors = nx.ancestors(
        G,
        service_id
    )

    affected = [
        G.nodes[n]["name"]
        for n in ancestors
    ]

    return schemas.ImpactAnalysis(
        service_id=service_id,
        service_name=G.nodes[service_id]["name"],
        affected_services=affected
    )


# ============================================================
# SERVICE DEPENDENCIES
# ============================================================

def get_service_dependencies(
    G: nx.DiGraph,
    service_id: int
) -> schemas.ServiceDependencyDetails:

    if service_id not in G:
        raise ValueError(
            "Service not found in graph"
        )

    # Incoming dependencies
    in_deps = [
        G.nodes[n]["name"]
        for n in G.predecessors(service_id)
    ]

    # Outgoing dependencies
    out_deps = [
        G.nodes[n]["name"]
        for n in G.successors(service_id)
    ]

    # Degree
    in_degree = G.in_degree(service_id)
    out_degree = G.out_degree(service_id)
    total_degree = in_degree + out_degree

    degree = schemas.ServiceDegree(
        service_id=service_id,
        service_name=G.nodes[service_id]["name"],
        in_degree=in_degree,
        out_degree=out_degree,
        total_degree=total_degree
    )

    return schemas.ServiceDependencyDetails(
        service_id=service_id,
        service_name=G.nodes[service_id]["name"],
        incoming_dependencies=in_deps,
        outgoing_dependencies=out_deps,
        degree=degree
    )


# ============================================================
# CHANGE IMPACT ANALYSIS
# ============================================================

def analyze_change_impact(
    G: nx.DiGraph,
    service_id: int,
    project_id: int
) -> schemas.ChangeImpactResponse:

    if service_id not in G:
        raise ValueError("Service not found in graph")

    service_name = G.nodes[service_id]["name"]
    
    directly_affected = []
    indirectly_affected = []
    
    # Predecessors (Incoming) -> Directly Affected
    predecessors = list(G.predecessors(service_id))
    for pred in predecessors:
        directly_affected.append(
            schemas.AffectedService(
                service_id=pred,
                service_name=G.nodes[pred]["name"],
                relationship="incoming_dependency"
            )
        )
        
    # Successors (Outgoing) -> Directly Affected
    successors = list(G.successors(service_id))
    for succ in successors:
        directly_affected.append(
            schemas.AffectedService(
                service_id=succ,
                service_name=G.nodes[succ]["name"],
                relationship="outgoing_dependency"
            )
        )
        
    direct_ids = set(predecessors + successors)
    
    # Ancestors -> Indirectly Affected (if not direct)
    ancestors = nx.ancestors(G, service_id)
    for anc in ancestors:
        if anc not in direct_ids and anc != service_id:
            indirectly_affected.append(
                schemas.AffectedService(
                    service_id=anc,
                    service_name=G.nodes[anc]["name"],
                    relationship="indirect_incoming_dependency"
                )
            )
            
    # Descendants -> Indirectly Affected (if not direct)
    descendants = nx.descendants(G, service_id)
    for desc in descendants:
        if desc not in direct_ids and desc != service_id:
            # Check to avoid duplicates (could happen if cycle)
            if not any(a.service_id == desc for a in indirectly_affected):
                indirectly_affected.append(
                    schemas.AffectedService(
                        service_id=desc,
                        service_name=G.nodes[desc]["name"],
                        relationship="indirect_outgoing_dependency"
                    )
                )

    risk_score = calculate_risk_score(G)
    blast_radius = calculate_blast_radius(G)
    
    total_affected = len(directly_affected) + len(indirectly_affected)
    
    return schemas.ChangeImpactResponse(
        project_id=project_id,
        changed_service=schemas.ChangedService(
            service_id=service_id,
            service_name=service_name
        ),
        directly_affected_services=directly_affected,
        indirectly_affected_services=indirectly_affected,
        total_affected_services=total_affected,
        blast_radius=blast_radius,
        risk_score=risk_score
    )

# ============================================================
# PROJECT RISK & CRITICALITY ANALYSIS
# ============================================================

def analyze_project_risk(
    G: nx.DiGraph,
    project_id: int
) -> schemas.ProjectRiskAnalysisResponse:
    
    if G.number_of_nodes() == 0:
        return schemas.ProjectRiskAnalysisResponse(
            project_id=project_id,
            overall_risk_score=0,
            overall_risk_level="LOW",
            critical_services=[],
            single_points_of_failure=[],
            services=[]
        )

    # Calculate betweenness centrality (normalized by default)
    # This identifies nodes that act as bridges between other nodes
    centrality_map = nx.betweenness_centrality(G)
    
    # Identify cycles to flag members
    cycle_nodes = set()
    for cycle in nx.simple_cycles(G):
        for node in cycle:
            cycle_nodes.add(node)
            
    services_analysis = []
    
    for node in G.nodes():
        service_name = G.nodes[node]["name"]
        in_degree = G.in_degree(node)
        out_degree = G.out_degree(node)
        total_degree = in_degree + out_degree
        descendants = nx.descendants(G, node)
        affected_count = len(descendants)
        centrality = centrality_map.get(node, 0.0)
        
        # SPOF Detection
        # A service is a SPOF if it sits between components (in_degree > 0, out_degree > 0)
        # and has a non-zero betweenness centrality.
        is_spof = False
        if in_degree > 0 and out_degree > 0 and centrality > 0.0:
            is_spof = True
            
        # Risk Factors & Risk Score
        score = 0
        factors = []
        
        if in_degree >= 1:
            points = min(in_degree * 5, 20)
            score += points
            if in_degree >= 3:
                factors.append(f"High number of incoming dependencies ({in_degree})")
                
        if out_degree >= 1:
            points = min(out_degree * 5, 20)
            score += points
            if out_degree >= 3:
                factors.append(f"High number of outgoing dependencies ({out_degree})")
                
        if affected_count >= 1:
            points = min(affected_count * 10, 30)
            score += points
            factors.append(f"Affects {affected_count} downstream components")
            
        if node in cycle_nodes:
            score += 30
            factors.append("Involved in a cyclic dependency")
            
        if is_spof or centrality > 0.1:
            points = min(int(centrality * 100), 30)
            score += points
            factors.append("Central dependency path (bottleneck/SPOF)")
            
        # Cap at 100
        score = min(score, 100)
        
        # Risk Level
        if score >= 80:
            risk_level = "CRITICAL"
        elif score >= 60:
            risk_level = "HIGH"
        elif score >= 30:
            risk_level = "MEDIUM"
        else:
            risk_level = "LOW"
            
        # Criticality Level
        if affected_count >= 5 or centrality > 0.5:
            criticality = "CRITICAL"
        elif affected_count >= 3 or centrality > 0.2 or is_spof:
            criticality = "HIGH"
        elif affected_count >= 1:
            criticality = "MEDIUM"
        else:
            criticality = "LOW"
            
        # Recommendation
        if risk_level == "CRITICAL" or is_spof:
            rec = f"Consider redundancy and fault isolation for {service_name}. It represents a critical bottleneck where failures may propagate widely."
        elif risk_level == "HIGH" or criticality == "HIGH":
            rec = f"Monitor {service_name} closely. Changes here will affect multiple downstream components."
        elif risk_level == "MEDIUM":
            rec = f"Standard monitoring recommended. {service_name} has moderate structural impact."
        else:
            rec = f"Low structural risk. No immediate architectural changes needed for {service_name}."
            
        services_analysis.append(
            schemas.ServiceRiskAnalysis(
                service_id=node,
                service_name=service_name,
                risk_score=score,
                risk_level=risk_level,
                criticality=criticality,
                incoming_dependencies=in_degree,
                outgoing_dependencies=out_degree,
                total_degree=total_degree,
                affected_services=affected_count,
                is_single_point_of_failure=is_spof,
                risk_factors=factors,
                recommendation=rec
            )
        )
        
    # Project-level aggregates
    overall_score = calculate_risk_score(G)  # Use existing project risk score logic
    if overall_score >= 80:
        overall_level = "CRITICAL"
    elif overall_score >= 60:
        overall_level = "HIGH"
    elif overall_score >= 30:
        overall_level = "MEDIUM"
    else:
        overall_level = "LOW"
        
    critical_services = [s.service_name for s in services_analysis if s.criticality in ["HIGH", "CRITICAL"]]
    spofs = [s.service_name for s in services_analysis if s.is_single_point_of_failure]
    
    # Sort services by risk score descending
    services_analysis.sort(key=lambda x: x.risk_score, reverse=True)
    
    return schemas.ProjectRiskAnalysisResponse(
        project_id=project_id,
        overall_risk_score=overall_score,
        overall_risk_level=overall_level,
        critical_services=critical_services,
        single_points_of_failure=spofs,
        services=services_analysis
    )


# ============================================================
# RESILIENCE SIMULATION
# ============================================================

def simulate_risk_remediation(
    current_analysis: schemas.ServiceRiskAnalysis,
    actions: List[str]
) -> schemas.RiskSimulationResponse:
    
    # 1. Base current state
    score = current_analysis.risk_score
    affected = current_analysis.affected_services
    spof = current_analysis.is_single_point_of_failure
    
    improvements = []
    
    # 2. Apply deterministic reductions based on actions
    if "ADD_REDUNDANCY" in actions:
        if spof:
            spof = False
            score -= 30  # Remove the SPOF penalty explicitly
        else:
            score -= 10
        improvements.append("Adding redundancy removes the selected service's single-point-of-failure condition.")
        
    if "FAULT_ISOLATION" in actions:
        affected = max(0, int(affected * 0.5))
        score -= min(affected * 10, 30) # Reduce score proportionally
        improvements.append("Fault isolation reduces the potential propagation of failures to dependent services.")
        
    if "LOAD_BALANCING" in actions:
        score -= 10
        improvements.append("Load balancing distributes traffic across redundant service instances.")
        
    if "REDUCE_DEPENDENCY" in actions:
        score -= 15
        improvements.append("Reducing architectural coupling decreases the likelihood of synchronized failures.")
        
    # Floor the score at 0
    score = max(0, score)
    
    # 3. Recalculate levels for projected state
    if score >= 80:
        risk_level = "CRITICAL"
    elif score >= 60:
        risk_level = "HIGH"
    elif score >= 30:
        risk_level = "MEDIUM"
    else:
        risk_level = "LOW"
        
    # Recalculate Criticality (using same simplified rules)
    if affected >= 5:
        criticality = "CRITICAL"
    elif affected >= 3 or spof:
        criticality = "HIGH"
    elif affected >= 1:
        criticality = "MEDIUM"
    else:
        criticality = "LOW"
        
    # 4. Formulate the response
    current_state = schemas.ProjectedState(
        risk_score=current_analysis.risk_score,
        risk_level=current_analysis.risk_level,
        criticality=current_analysis.criticality,
        affected_services=current_analysis.affected_services,
        is_single_point_of_failure=current_analysis.is_single_point_of_failure
    )
    
    projected_state = schemas.ProjectedState(
        risk_score=score,
        risk_level=risk_level,
        criticality=criticality,
        affected_services=affected,
        is_single_point_of_failure=spof
    )
    
    # Calculate percentage reduction
    original_score = current_analysis.risk_score
    reduction_pct = 0
    if original_score > 0:
        reduction_pct = int(((original_score - score) / original_score) * 100)
    
    return schemas.RiskSimulationResponse(
        project_id=-1, # To be filled by the caller
        service_id=current_analysis.service_id,
        service_name=current_analysis.service_name,
        selected_actions=actions,
        current=current_state,
        projected=projected_state,
        risk_reduction=reduction_pct,
        improvements=improvements
    )