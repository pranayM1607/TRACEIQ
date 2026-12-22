import pytest
from app.services import graph_analysis
from app.models import models
import networkx as nx

def test_build_graph_empty():
    G = graph_analysis.build_graph([], [])
    assert len(G.nodes) == 0
    assert len(G.edges) == 0

def test_build_graph_single_service():
    service = models.Service(id=1, name="service-a")
    G = graph_analysis.build_graph([service], [])
    assert len(G.nodes) == 1
    assert 1 in G
    assert len(G.edges) == 0

def test_build_graph_multiple_services_and_dependencies():
    s1 = models.Service(id=1, name="s1")
    s2 = models.Service(id=2, name="s2")
    d1 = models.Dependency(source_service_id=1, target_service_id=2, dependency_type="REST")
    
    G = graph_analysis.build_graph([s1, s2], [d1])
    assert len(G.nodes) == 2
    assert len(G.edges) == 1
    assert G.has_edge(1, 2)

def test_graph_analysis_isolated_services():
    s1 = models.Service(id=1, name="isolated")
    G = graph_analysis.build_graph([s1], [])
    
    analysis = graph_analysis.analyze_graph(G)
    assert analysis.graph_summary.node_count == 1
    assert "isolated" in analysis.isolated_services

def test_graph_analysis_cycles():
    s1 = models.Service(id=1, name="s1")
    s2 = models.Service(id=2, name="s2")
    s3 = models.Service(id=3, name="s3")
    
    d1 = models.Dependency(source_service_id=1, target_service_id=2, dependency_type="REST")
    d2 = models.Dependency(source_service_id=2, target_service_id=3, dependency_type="REST")
    d3 = models.Dependency(source_service_id=3, target_service_id=1, dependency_type="REST")
    
    G = graph_analysis.build_graph([s1, s2, s3], [d1, d2, d3])
    analysis = graph_analysis.analyze_graph(G)
    
    assert len(analysis.cycles.cycles) > 0

def test_graph_analysis_chains_and_degrees():
    s1 = models.Service(id=1, name="s1")
    s2 = models.Service(id=2, name="s2")
    s3 = models.Service(id=3, name="s3")
    
    d1 = models.Dependency(source_service_id=1, target_service_id=2, dependency_type="REST")
    d2 = models.Dependency(source_service_id=2, target_service_id=3, dependency_type="REST")
    
    G = graph_analysis.build_graph([s1, s2, s3], [d1, d2])
    analysis = graph_analysis.analyze_graph(G)
    
    assert ["s1", "s2", "s3"] in analysis.dependency_chains
    assert analysis.highly_connected_services[0].service_name == "s2"
    assert analysis.highly_connected_services[0].total_degree == 2

def test_service_impact():
    s1 = models.Service(id=1, name="s1")
    s2 = models.Service(id=2, name="s2")
    s3 = models.Service(id=3, name="s3")
    
    d1 = models.Dependency(source_service_id=1, target_service_id=2, dependency_type="REST")
    d2 = models.Dependency(source_service_id=2, target_service_id=3, dependency_type="REST")
    
    G = graph_analysis.build_graph([s1, s2, s3], [d1, d2])
    
    impact = graph_analysis.get_service_impact(G, 3)
    assert set(impact.affected_services) == {"s1", "s2"}
    
def test_service_dependencies():
    s1 = models.Service(id=1, name="s1")
    s2 = models.Service(id=2, name="s2")
    s3 = models.Service(id=3, name="s3")
    
    d1 = models.Dependency(source_service_id=1, target_service_id=2, dependency_type="REST")
    d2 = models.Dependency(source_service_id=2, target_service_id=3, dependency_type="REST")
    
    G = graph_analysis.build_graph([s1, s2, s3], [d1, d2])
    
    deps = graph_analysis.get_service_dependencies(G, 2)
    assert set(deps.incoming_dependencies) == {"s1"}
    assert set(deps.outgoing_dependencies) == {"s3"}
    assert deps.degree.in_degree == 1
    assert deps.degree.out_degree == 1
    assert deps.degree.total_degree == 2

def test_api_run_analysis(client):
    proj_res = client.post("/api/v1/projects/", json={"name": "Analysis Project"})
    assert proj_res.status_code == 200
    p_id = proj_res.json()["id"]
    
    res = client.post(f"/api/v1/projects/{p_id}/analysis")
    assert res.status_code == 200
    data = res.json()
    assert "graph_summary" in data

def test_api_get_latest_analysis(client):
    proj_res = client.post("/api/v1/projects/", json={"name": "Fetch Project"})
    p_id = proj_res.json()["id"]
    
    res404 = client.get(f"/api/v1/projects/{p_id}/analysis")
    assert res404.status_code == 404
    
    client.post(f"/api/v1/projects/{p_id}/analysis")
    
    res = client.get(f"/api/v1/projects/{p_id}/analysis")
    assert res.status_code == 200
    assert res.json()["status"] == "COMPLETED"

def test_api_service_endpoints(client):
    proj_res = client.post("/api/v1/projects/", json={"name": "Service Endpoints Proj"})
    p_id = proj_res.json()["id"]
    
    s1_res = client.post("/api/v1/services/", json={"name": "s1", "project_id": p_id})
    s1_id = s1_res.json()["id"]
    
    s2_res = client.post("/api/v1/services/", json={"name": "s2", "project_id": p_id})
    s2_id = s2_res.json()["id"]
    
    client.post("/api/v1/dependencies/", json={
        "source_service_id": s1_id,
        "target_service_id": s2_id,
        "dependency_type": "REST"
    })
    
    impact_res = client.get(f"/api/v1/projects/{p_id}/services/{s2_id}/impact")
    assert impact_res.status_code == 200
    assert "s1" in impact_res.json()["affected_services"]
    
    deps_res = client.get(f"/api/v1/projects/{p_id}/services/{s2_id}/dependencies")
    assert deps_res.status_code == 200
    assert "s1" in deps_res.json()["incoming_dependencies"]

def test_api_invalid_project(client):
    res = client.post("/api/v1/projects/999/analysis")
    assert res.status_code == 404
