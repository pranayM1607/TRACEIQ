import pytest
import zipfile
import io
import json
from app.services.extractor import extract_from_zip, ExtractorException

def create_zip(files):
    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "a", zipfile.ZIP_DEFLATED, False) as zip_file:
        for file_name, data in files.items():
            zip_file.writestr(file_name, data)
    zip_buffer.seek(0)
    return zip_buffer

def test_extract_empty_zip():
    zip_file = create_zip({})
    result = extract_from_zip(zip_file, "empty_project")
    assert result.project.name == "empty_project"
    assert len(result.services) == 0
    assert len(result.dependencies) == 0

def test_extract_path_traversal():
    zip_file = create_zip({"../etc/passwd": "root:x:0:0"})
    with pytest.raises(ExtractorException, match="Path traversal detected"):
        extract_from_zip(zip_file, "hack")

def test_extract_too_many_files():
    # Only test that the exception is raised if limit is exceeded.
    # In extractor.py MAX_FILES is 10000. It's slow to create 10001 files in memory.
    # We can mock MAX_FILES.
    import app.services.extractor as ext
    original_max = ext.MAX_FILES
    ext.MAX_FILES = 2
    try:
        zip_file = create_zip({"file1.txt": "a", "file2.txt": "b", "file3.txt": "c"})
        with pytest.raises(ExtractorException, match="Too many files"):
            extract_from_zip(zip_file, "test")
    finally:
        ext.MAX_FILES = original_max

def test_extract_too_large():
    import app.services.extractor as ext
    original_max = ext.MAX_UNCOMPRESSED_SIZE
    ext.MAX_UNCOMPRESSED_SIZE = 10
    try:
        zip_file = create_zip({"file1.txt": "a" * 15})
        with pytest.raises(ExtractorException, match="Total uncompressed size exceeds limit"):
            extract_from_zip(zip_file, "test")
    finally:
        ext.MAX_UNCOMPRESSED_SIZE = original_max

def test_extract_docker_compose():
    compose = """
services:
  api:
    image: node:18
    depends_on:
      - db
      - cache
  db:
    image: postgres:15
  cache:
    image: redis:alpine
"""
    zip_file = create_zip({"docker-compose.yml": compose})
    result = extract_from_zip(zip_file, "demo")
    
    services = {s.id: s for s in result.services}
    assert "api" in services
    assert "db" in services
    assert "cache" in services
    
    assert services["db"].type == "Database"
    assert services["api"].type == "Web Service"
    
    assert len(result.dependencies) == 2
    deps = [(d.source, d.target) for d in result.dependencies]
    assert ("api", "db") in deps
    assert ("api", "cache") in deps

def test_extract_package_json():
    pkg = json.dumps({"name": "frontend-app"})
    zip_file = create_zip({"frontend/package.json": pkg})
    result = extract_from_zip(zip_file, "demo")
    
    assert len(result.services) == 1
    assert result.services[0].id == "frontend-app"
    assert result.services[0].technology == "Node.js"
    assert result.services[0].metadata.confidence == "MEDIUM"

def test_extract_regex_heuristics():
    code = """
import requests
requests.get("http://api-service/users")
DB_URL = "postgres://user:pass@db-service:5432/db"
    """
    
    # We need an existing service to map HTTP calls to, or at least source service inference
    zip_file = create_zip({
        "backend/requirements.txt": "requests",
        "backend/main.py": code,
        "api-service/package.json": '{"name": "api-service"}'
    })
    
    result = extract_from_zip(zip_file, "demo")
    
    services = {s.id: s for s in result.services}
    assert "backend" in services
    assert "api-service" in services
    assert "postgres-db" in services
    
    deps = [(d.source, d.target) for d in result.dependencies]
    assert ("backend", "api-service") in deps
    assert ("backend", "postgres-db") in deps
