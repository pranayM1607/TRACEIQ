# TRACEIQ — Docker Compose Deployment Guide

TRACEIQ uses a minimal two-container architecture matching its actual runtime stack:
- **`backend`** (`Dockerfile.backend`): Python `3.13-slim`, FastAPI + Uvicorn serving `/api/v1` on internal port `8001`, persisting SQLite to named volume `traceiq_sqlite_data:/data/objective2.db`.
- **`frontend`** (`Dockerfile.frontend`): Multi-stage `node:22-alpine` Vite production build served by `nginx:1.27-alpine` on port `80` (mapped to host `5173`), proxying `/api/*` directly to `http://backend:8001` with SSE buffering disabled and `client_max_body_size 250M`.

*(No unused external infrastructure such as PostgreSQL, Neo4j, Ollama, or Redis is introduced.)*

---

## 1. Quick Start

```bash
git clone https://github.com/pranayM1607/TRACEIQ.git
cd TRACEIQ
cp .env.example .env   # Optional: add GROQ_API_KEY / GEMINI_API_KEY for AI Copilot
docker compose up --build
```

Access:
- **TRACEIQ UI:** `http://localhost:5173`
- **Backend Health:** `http://localhost:8001/api/v1/health`
- **Backend OpenAPI Docs:** `http://localhost:8001/docs`

---

## 2. Persistence & Useful Commands

| Action | Command |
| :--- | :--- |
| Build and start in background | `docker compose up -d --build` |
| View live logs | `docker compose logs -f` |
| Stop containers (keep SQLite volume) | `docker compose down` |
| Stop containers and wipe SQLite volume | `docker compose down -v` |
| Rebuild after code changes | `docker compose build --no-cache && docker compose up -d` |
| Check container health | `docker compose ps` |

---

## 3. Environment Variables (`.env`)

- `FRONTEND_PORT` (default `5173`), `BACKEND_PORT` (default `8001`)
- `OBJECTIVE2_DB_URL` (default `sqlite:////data/objective2.db` inside `traceiq_sqlite_data` volume)
- `CORS_ALLOW_ORIGINS` (default `http://localhost:5173,http://127.0.0.1:5173`)
- `GROQ_API_KEY`, `GEMINI_API_KEY`, `TRACEIQ_ADMIN_TOKEN` (optional; core architecture reconstruction, graph, SPOF, risk, simulation, and PDF/DOCX/JSON exports work completely offline without LLM keys).

---

## 4. Verification Checklist on a Docker-Enabled Host

```bash
docker compose up -d --build
docker compose ps
curl -fsS http://localhost:8001/api/v1/health
curl -fsS http://localhost:5173/api/v1/health
curl -fsS http://localhost:5173/api/v1/demo -o /tmp/demo_arch.json
curl -fsS -X POST "http://localhost:5173/api/v1/analyze?project_id=docker-persist-test" \
  -H "Content-Type: application/json" \
  -d @/tmp/demo_arch.json >/dev/null
docker compose restart backend
curl -fsS http://localhost:5173/api/v1/projects/docker-persist-test/analysis
```
