# TraceIQ — Unified Development Server Startup Guide

## 1. Unified Architecture & Active Services

TraceIQ runs cleanly with **two required unified services** (`5173` + `8001`) using an isolated `%TEMP%\traceiq-live-runtime` workspace so the Desktop repository remains free of `node_modules` and `.venv` (~28–30 MiB):

| Service | Port | Working Directory / Entrypoint | Connects To | Required? | Role |
| :--- | :---: | :--- | :--- | :---: | :--- |
| **1. Unified TraceIQ Frontend** | `5173` | Repo root via [vite.config.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20project/TRACEIQ/vite.config.ts): proxies `/api/*` -> `http://127.0.0.1:8001` | Calls `8001` via `/api/v1/*` ([src/services/api.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20project/TRACEIQ/src/services/api.ts), [src/services/assistantApiClient.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20project/TRACEIQ/src/services/assistantApiClient.ts)) | **YES** | Unified application UI with in-browser analyzers + live Objective 2/3 & AI Copilot integration. |
| **2. Objective 2 FastAPI Backend** | `8001` | `--app-dir objective2/backend`: [objective2/backend/app/main.py](file:///C:/Users/prana/OneDrive/Desktop/final%20project/TRACEIQ/objective2/backend/app/main.py) | Independent (uses local SQLite `objective2.db`) | **YES** | Powers `/api/v1/health`, `/analyze`, `/simulate`, `/codebase/upload`, and `/api/v1/assistant/*` (`Groq` + `Gemini`). |

*(Standalone Objective 1 `:8000` / `:5175` and standalone Objective 2 `:5174` profiles are removed from normal startup configuration; their source code and tests remain preserved on disk without being launched during standard startup.)*

### Key Runtime Facts

1. **Unified TraceIQ (`5173`) requires only `8001` + `5173`**:
   - Root [vite.config.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20project/TRACEIQ/vite.config.ts#L15-L20) proxies every `/api/*` request strictly to `http://127.0.0.1:8001`.
   - Zero source files under `src/` or `objective2/backend/` import, proxy to, or call `http://127.0.0.1:8000`.
2. **Isolated `%TEMP%` Runtime Preserves Desktop Size**:
   - Launching via [scripts/start-traceiq.ps1](file:///C:/Users/prana/OneDrive/Desktop/final%20project/TRACEIQ/scripts/start-traceiq.ps1) syncs source into `%TEMP%\traceiq-live-runtime` and restores Node/Python dependencies there, keeping `C:\Users\prana\OneDrive\Desktop\final year project\TRACEIQ` compact (~28–30 MiB).

---

## 2. Unified Startup Procedure (Windows PowerShell)

Run from the Desktop repository root `C:\Users\prana\OneDrive\Desktop\final year project\TRACEIQ`:

### 2.1 Default Single-Command Launch (Only Standard Option)

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-traceiq.ps1
```

*(Equivalently: `npm start`. To stop both unified listeners cleanly: `powershell -ExecutionPolicy Bypass -File scripts/start-traceiq.ps1 -Stop` or `npm run stop`.)*

### 2.2 Manual Two-Terminal Launch (Inside `%TEMP%\traceiq-live-runtime`)

Start **Backend (`8001`) first**, then **Unified Frontend (`5173`)**:

1. **Terminal 1 — Objective 2 FastAPI Backend (`8001`)**:
   ```powershell
   objective2\backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir objective2/backend --host 127.0.0.1 --port 8001 --reload
   ```

2. **Terminal 2 — Unified TraceIQ Vite Frontend (`5173`)**:
   ```powershell
   npm run dev -- --host 127.0.0.1 --port 5173
   ```

Open **http://127.0.0.1:5173** (or **http://127.0.0.1:5173/#/analyze**).

---

## 3. Shutdown & Port-Conflict Troubleshooting

### 3.1 Clean Shutdown

- **Scripted stop (`5173` and `8001`):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/start-traceiq.ps1 -Stop
  ```
- **Manual port cleanup (`5173`, `8001`):**
  ```powershell
  foreach ($port in 5173, 8001) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
      ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  }
  ```

### 3.2 Common Port-Conflict & Connectivity Troubleshooting

1. **Port already in use (`[Errno 10048]` / `EADDRINUSE`)**:
   Inspect owning PID and command line before stopping:
   ```powershell
   netstat -ano | Select-String -Pattern ':5173\s|:8001\s'
   Get-CimInstance Win32_Process -Filter "ProcessId = <PID>" | Select-Object ProcessId,Name,CommandLine
   Stop-Process -Id <PID> -Force
   ```
2. **Unified UI (`5173`) returns Vite proxy errors (`ECONNREFUSED 127.0.0.1:8001`)**:
   Objective 2 backend (`8001`) is down or bound on a different interface. Start `8001` on `--host 127.0.0.1 --port 8001`. Note that client-side extraction/graph/risk pages continue functioning locally even if `8001` is stopped, whereas `/api/v1/assistant/*` and backend `/api/v1/simulate` require `8001`.
3. **CORS failures on `5173`**:
   [objective2/backend/app/main.py](file:///C:/Users/prana/OneDrive/Desktop/final%20project/TRACEIQ/objective2/backend/app/main.py#L26-L36) explicitly allowlists `127.0.0.1:5173` and `localhost:5173`. Access the UI via those exact host/port URLs.
4. **Stale backend behavior despite HTTP 200 `/health`**:
   If Python code changed while Uvicorn ran without `--reload`, kill and restart the Uvicorn process on `8001` and verify the expected response schema fields.

---

## 4. Health & Functional Integration Verification Results

All checks below were executed against the live running services (`127.0.0.1:8000`, `8001`, `5173`, `5174`, `5175`) using existing repository fixtures (`CurdJavaDemo.zip` and `microservices-demo-main.zip`), with all temporary smoke project rows deleted immediately after verification.

### 4.1 Service Health & Proxy Connectivity

| Check | Endpoint | Observed Result |
| :--- | :--- | :--- |
| Objective 1 Backend Health | `GET http://127.0.0.1:8000/health` | **HTTP 200** `{"status": "ok"}` |
| Objective 2 Backend Health | `GET http://127.0.0.1:8001/api/v1/health` | **HTTP 200** `{"status": "healthy", "service": "TraceIQ Objective 2 Analysis Engine"}` |
| Unified Vite Proxy -> Objective 2 | `GET http://127.0.0.1:5173/api/v1/health` | **HTTP 200** `{"status": "healthy", "service": "TraceIQ Objective 2 Analysis Engine"}` |
| AI Assistant Key Pool via Proxy | `GET http://127.0.0.1:5173/api/v1/assistant/status` | **HTTP 200** `status: "ready"`, `primary_provider: "groq"`, `total_keys_configured: 2`, `active_keys_count: 2` |
| Frontend HTML Availability | `GET 5173/`, `5174/`, `5175/` | **HTTP 200** Vite HTML served on all three ports |

### 4.2 Live Functional HTTP Smoke Tests

| Area Tested | Action & Endpoint | Observed Result | Notes |
| :--- | :--- | :--- | :--- |
| **Obj 1 Zip Extract (Python/Docker fixture)** | `POST 8000/api/v1/architecture/extract` (`microservices-demo-main.zip`) | **HTTP 200** (`services=3`, `deps=0`) | Extracted cleanly without modifying DB. |
| **Obj 1 Zip Extract (Java/Maven fixture)** | `POST 8000/api/v1/architecture/extract` (`CurdJavaDemo.zip`) | **HTTP 200** (`services=0`, `deps=0`) | Objective 1's legacy `extractor.py` does not parse Maven Spring Java projects (supported in Unified UI & Objective 2 `CodebaseService`). |
| **Obj 1 Project CRUD + Graph Analysis** | `POST /projects/`, `POST /services/`, `POST /dependencies/`, `POST+GET /projects/{id}/analysis`, `DELETE /projects/{id}` | **HTTP 200 / 200** (`nodes=2`, `edges=1`, `status="COMPLETED"`, `risk_score=8.0`, `blast_radius="MEDIUM"`) | Temporary project cleaned up (`pid=1` deletion protection verified HTTP `403` when empty DB assigns ID `1`). |
| **Obj 2 Demo Graph & Unified Risk (via `5173` proxy)** | `GET http://127.0.0.1:5173/api/v1/projects/demo/analysis` | **HTTP 200** (`entities=13`, `system_risk.score=51.2/100 [HIGH]`, `7` dimensions) | Initially failed pre-restart (`system_risk=None`) because `8001` was running stale pre-Phase-2 memory; passed after backend restart. |
| **Obj 2 Multipart Upload + Persist + Retrieve** | `POST 8001/api/v1/codebase/upload` (`CurdJavaDemo.zip`) -> `GET 5173/api/v1/projects/{id}/analysis` & `/risk-analysis` | **HTTP 200 / 200** (`entities=4`, `relationships=3`, `system_risk=20.7/100 [LOW]`, `high_risk_deps=3`) | Temporary smoke records deleted from `analysis_runs` and `projects` after test. |
| **Obj 3 Change Simulation (via `5173` proxy)** | `POST http://127.0.0.1:5173/api/v1/simulate` (remove `postgres-primary` on Demo) | **HTTP 200** (`51.2 -> 76.2`, `risk_delta=+25.0`, `ledger_sum=+25.0`) | Exact ledger conservation verified live over Vite proxy. |

### 4.3 Live Headless Browser Integration Checks (Chrome via Puppeteer)

| Frontend | Verified Flow | Observed Output |
| :--- | :--- | :--- |
| **Unified TraceIQ (`5173/#/analyze`)** | Uploaded `testing files/CurdJavaDemo.zip` -> Reconstruct Architecture -> navigated Architecture Graph, Dependencies, Risk Analysis, Change Simulator, and Compare | **PASS**: `.react-flow__node` count = `13`; Risk Analysis rendered `"Canonical 7-Dimension Risk Breakdown"` with `16.6` (`LOW`); zero `pageerror` exceptions and zero HTTP `>= 500` responses. *(Note: automated button matcher in Change Simulator script did not trigger a browser `POST /api/v1/simulate`, which was verified separately at HTTP level in §4.2.)* |
| **Objective 2 Standalone (`5174`)** | Loaded `http://127.0.0.1:5174`, waited for graph nodes & backend demo load from `8001` | **PASS**: `p2Connected=true`, zero page errors, React Flow graph rendered. |
| **Objective 1 Legacy (`5175`)** | Loaded `http://127.0.0.1:5175`, verified connection to `8000` | **PASS**: `p1Healthy=true` (no connection error banner), zero page errors. |
