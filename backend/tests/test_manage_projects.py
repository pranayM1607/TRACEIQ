def test_delete_demo_project(client):
    response = client.delete("/api/v1/projects/1")
    assert response.status_code == 403
    assert "strictly prohibited" in response.json()["detail"]

def test_delete_imported_project(client):
    # 0. Create dummy project to consume ID 1 (so we don't trigger the ID=1 protection)
    client.post("/api/v1/architecture/import", json={
        "project": {"name": "Dummy Demo"},
        "services": [{"id": "d1", "name": "D", "type": "s"}],
        "dependencies": []
    })

    # 1. Create a project
    payload = {
        "project": {"name": "Project To Delete"},
        "services": [
            {"id": "s1", "name": "Service 1", "type": "service"},
            {"id": "s2", "name": "Service 2", "type": "service"}
        ],
        "dependencies": [
            {"source": "s1", "target": "s2"}
        ]
    }
    create_response = client.post("/api/v1/architecture/import", json=payload)
    assert create_response.status_code == 200
    project_id = create_response.json()["id"]

    # 2. Get project analysis (this generates analysis results)
    analysis_response = client.post(f"/api/v1/projects/{project_id}/analysis")
    assert analysis_response.status_code == 200

    # 3. Delete the project
    delete_response = client.delete(f"/api/v1/projects/{project_id}")
    assert delete_response.status_code == 200
    assert delete_response.json()["message"] == "Project deleted successfully"

    # 4. Try to get the project again
    get_response = client.get(f"/api/v1/projects/{project_id}")
    assert get_response.status_code == 404

def test_delete_nonexistent_project(client):
    response = client.delete("/api/v1/projects/999999")
    assert response.status_code == 404
