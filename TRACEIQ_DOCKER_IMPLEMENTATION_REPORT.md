# TRACEIQ — Docker Implementation Report

**Staging Repository:** `C:\Users\<username>\TRACEIQ-github-staging`  
**Scope:** Production-conscious containerization of TRACEIQ's actual stack (`React 19 + TypeScript + Vite` frontend, `FastAPI + NetworkX` Python `3.13` backend, `SQLite` persistence) without introducing unused infrastructure (PostgreSQL, Neo4j, Ollama, or Redis).

---

## 1. Docker Architecture Overview

```mermaid
flowchart LR
    HostBrowser["Developer Browser (:5173)"] -->|"HTTP / & /api/*"| Nginx["frontend (nginx:1.27-alpine :80)"]
    Nginx -->|"Static React 19 SPA"| Dist["/usr/share/nginx/html"]
    Nginx -->|"proxy_pass http://backend:8001"| Backend["backend (python:3.13-slim + uvicorn :8001)"]
    Backend --> Volume[("traceiq_sqlite_data -> /data/objective2.db")]
```

1. **Zero Hardcoded Localhost Inside Container Network:** Frontend clients (`src/services/api.ts`, `src/services/assistantApiClient.ts`) use relative `/api/v1/*` paths exclusively (`0` hardcoded `localhost:8001` references in `src/` API clients). `docker/nginx.conf` proxies `/api/` to Docker Compose DNS hostname `http://backend:8001`.
2. **SSE & ZIP Upload Hardening (`docker/nginx.conf`):** Disables proxy buffering (`proxy_buffering off; proxy_cache off;`) and sets `proxy_read_timeout 300s;` for AI Copilot Server-Sent Events (`/api/v1/assistant/stream`), alongside `client_max_body_size 250M;` so codebase ZIP uploads up to `200 MB` uncompressed pass without Nginx HTTP `413` errors.
3. **Runtime Dependency Fix (`objective2/backend/requirements.txt`):** Audit of `objective2/backend/app/` uncovered two runtime dependencies missing from `requirements.txt` (`python-multipart>=0.0.9` for FastAPI `UploadFile`, and `PyYAML>=6.0.1` for `codebase_service.py`). Both were added cleanly so container builds succeed without manual `pip install` interventions.
4. **SQLite Volume Persistence (`docker-compose.yml`):** Named volume `traceiq_sqlite_data` mounts to `/data`, wired to `OBJECTIVE2_DB_URL=sqlite:////data/objective2.db`.
5. **Configurable CORS (`objective2/backend/app/main.py`):** Preserves `http://127.0.0.1:5173` and `http://localhost:5173` defaults while appending any comma-separated origins in `CORS_ALLOW_ORIGINS`.

---

## 2. Container Files Implemented

| File | Purpose |
| :--- | :--- |
| [`Dockerfile.frontend`](Dockerfile.frontend) | Multi-stage build: `node:22-alpine` runs `npm ci` + `npm run build`; `nginx:1.27-alpine` serves `/app/dist` with `wget` health check |
| [`Dockerfile.backend`](Dockerfile.backend) | `python:3.13-slim`, installs `objective2/backend/requirements.txt`, creates writable `/data` & `/tmp/traceiq`, runs Uvicorn on `0.0.0.0:8001`, stdlib HTTP `/api/v1/health` health check |
| [`docker/nginx.conf`](docker/nginx.conf) | SPA `try_files` fallback + `/api/` reverse proxy to `http://backend:8001` (`250M` max body, SSE unbuffered) |
| [`docker-compose.yml`](docker-compose.yml) | Orchestrates `backend` (`8001`) + `frontend` (`5173:80`) with `depends_on: backend: condition: service_healthy` and `traceiq_sqlite_data` volume |
| [`.dockerignore`](.dockerignore) | Excludes `.git`, `node_modules`, `.venv`, `__pycache__`, `*.db`, real `.env` secrets, `reports/`, `TRACEIQ_IEEE_RESEARCH/`, media, and external ZIPs |
| [`.env.example`](.env.example) | Unified template with Docker ports, SQLite DB URL, `CORS_ALLOW_ORIGINS`, and optional AI Copilot keys |
| [`DOCKER_SETUP.md`](DOCKER_SETUP.md) | Concise Docker setup, persistence, rebuild, and verification runbook |
