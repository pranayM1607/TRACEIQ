def test_import_valid_architecture(client):
    payload = {
        "project": {"name": "Test Architecture"},
        "services": [
            {"id": "frontend", "name": "Frontend", "type": "service"},
            {"id": "api", "name": "API", "type": "service"}
        ],
        "dependencies": [
            {"source": "frontend", "target": "api"}
        ]
    }
    response = client.post("/api/v1/architecture/import", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert "Test Architecture" in data["name"]
    assert data["id"] is not None

def test_import_missing_required_fields(client):
    payload = {
        "project": {"name": "Invalid Arch"},
        "services": [{"id": "s1"}],  # Missing name, type
        "dependencies": []
    }
    response = client.post("/api/v1/architecture/import", json=payload)
    assert response.status_code == 422 # Pydantic validation error

def test_import_duplicate_service_ids(client):
    payload = {
        "project": {"name": "Dupe Arch"},
        "services": [
            {"id": "api", "name": "API 1", "type": "service"},
            {"id": "api", "name": "API 2", "type": "service"}
        ],
        "dependencies": []
    }
    response = client.post("/api/v1/architecture/import", json=payload)
    assert response.status_code == 400
    assert "Duplicate service IDs" in response.json()["detail"]

def test_import_invalid_dependency_source(client):
    payload = {
        "project": {"name": "Invalid Dep Source"},
        "services": [
            {"id": "api", "name": "API", "type": "service"}
        ],
        "dependencies": [
            {"source": "frontend", "target": "api"}
        ]
    }
    response = client.post("/api/v1/architecture/import", json=payload)
    assert response.status_code == 400
    assert "references a source service that does not exist" in response.json()["detail"]

def test_import_invalid_dependency_target(client):
    payload = {
        "project": {"name": "Invalid Dep Target"},
        "services": [
            {"id": "frontend", "name": "Frontend", "type": "service"}
        ],
        "dependencies": [
            {"source": "frontend", "target": "api"}
        ]
    }
    response = client.post("/api/v1/architecture/import", json=payload)
    assert response.status_code == 400
    assert "references a target service that does not exist" in response.json()["detail"]

def test_import_empty_services(client):
    payload = {
        "project": {"name": "Empty Arch"},
        "services": [],
        "dependencies": []
    }
    response = client.post("/api/v1/architecture/import", json=payload)
    assert response.status_code == 400
    assert "must contain at least one service" in response.json()["detail"]

def test_import_large_architecture(client):
    services = [{"id": f"s{i}", "name": f"Service {i}", "type": "service"} for i in range(100)]
    dependencies = [{"source": f"s{i}", "target": f"s{i+1}"} for i in range(99)]
    payload = {
        "project": {"name": "Large Arch"},
        "services": services,
        "dependencies": dependencies
    }
    response = client.post("/api/v1/architecture/import", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert "Large Arch" in data["name"]

