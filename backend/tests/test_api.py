def test_read_main(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "Welcome to TraceIQ API"}

def test_create_project(client):
    response = client.post(
        "/api/v1/projects/",
        json={"name": "Test Project", "description": "A test project"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Test Project"
    assert "id" in data

def test_read_projects(client):
    response = client.get("/api/v1/projects/")
    assert response.status_code == 200
    data = response.json()
    assert len(data) > 0
    assert data[0]["name"] == "Test Project"

def test_create_service(client):
    response = client.post(
        "/api/v1/services/",
        json={"name": "Auth Service", "project_id": 1}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Auth Service"
    assert data["project_id"] == 1
