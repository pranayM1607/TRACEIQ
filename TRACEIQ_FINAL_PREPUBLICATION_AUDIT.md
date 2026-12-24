# TRACEIQ — Final Pre-Publication Staging Audit

**Audited Staging Directory:** `C:\Users\<username>\TRACEIQ-github-staging` (`main` @ `e83b27bcd7034fc190b62a99e67d505e7b0461c5` uncommitted release candidate)  
**Original Workspace (Verified Untouched):** `C:\Users\<username>\TRACEIQ` (`main` @ `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`)  
**Audit Method:** Direct file-level inspection of actual staging source, Docker, configuration, and asset files on disk (`602` worktree files including this report; `24.29 MiB` ex-`.git`, `37.31 MiB` total including `.git`), going beyond release summary reports.

---

## 1. File-by-File Direct Inspection Summary

| Category | Files Inspected Directly | Verified Findings |
| :--- | :--- | :--- |
| **Container & Web Config** | `Dockerfile.frontend`, `Dockerfile.backend`, `docker/nginx.conf`, `docker-compose.yml`, `.dockerignore`, `.env.example`, `.gitignore` | **PASS (with 1 fix applied during audit):** Initial audit caught that `Dockerfile.frontend` omitted `COPY public ./public` (`public/favicon.svg`, `public/icons.svg`, `0.01 MiB`); added `COPY public ./public` cleanly into `Dockerfile.frontend`. Verified all `11` Docker `COPY` targets exist on disk (`MISSING_DOCKER_SOURCES = []`) and are unblocked by `.dockerignore`. |
| **Frontend Source & Diff** | `src/App.tsx`, `src/components/graph/ArchitectureGraph.tsx`, `src/components/graph/edges/TypedEdge.tsx`, `src/engine/graphLayout.ts`, `index.html`, `public/*` | **PASS:** Direct diff against `e83b27b` confirms `src/App.tsx` keeps the persistent ReactFlow wrapper offscreen cleanly without `display: none` collapse, `ArchitectureGraph.tsx` guards `Background`/`MiniMap` behind `{isVisible && (...)}`, and `src/services/` uses relative `/api/v1/*` URLs exclusively (`0` hardcoded localhost API URLs). |
| **Backend Config & Diff** | `objective2/backend/requirements.txt`, `objective2/backend/app/main.py`, `objective2/backend/app/database/session.py`, `objective2/backend/app/api/endpoints.py`, `objective2/backend/app/assistant/config.py` | **PASS:** `requirements.txt` includes `python-multipart>=0.0.9` & `PyYAML>=6.0.1`; `main.py` merges `CORS_ALLOW_ORIGINS` cleanly with `5173` defaults; `session.py` honors `OBJECTIVE2_DB_URL` (`sqlite:////data/objective2.db` in Compose); `docker/nginx.conf` preserves `/api/` URI prefix, unbuffered SSE streaming, and `250M` max upload body size. |
| **Developer Setup Docs** | `README.md`, `DOCKER_SETUP.md` | **PASS:** Covers prerequisites, `docker compose up --build`, ports `5173`/`8001`, SQLite volume persistence, troubleshooting, manual dev setup, and preserved research limitations without claiming unverified Docker builds or IEEE readiness. |

---

## 2. Automated Byte-Level Hygiene, Secret & Binary Asset Audit (`601` Files)

| Check | Result | Direct Inspection Details |
| :--- | :---: | :--- |
| **Zero-Byte Files** | **`0` found (`[]`)** | Every file in staging is non-empty. |
| **Forbidden Runtime / VCS Artifacts** | **`0` found (`[]`)** | Zero `.env` / `.env.*` secret files (only `.env.example`), zero `.pyc`/`.pyo`, zero `__pycache__/`, `.pytest_cache/`, `node_modules/`, `.venv/`, `dist/`, `*.db`, `*.sqlite*`, or `*.log`. |
| **Git Merge Conflict Markers** | **`0` found (`[]`)** | Clean working tree with zero unresolved conflict markers. |
| **API Keys / Credentials Scan** | **`0` real secrets (`5` benign test/regex hits)** | Regex matches were strictly synthetic mock test tokens (`gsk_*` and `AIza*` mock strings in `tests/test_assistant_failover.py`, `test_assistant_sse.py`, and `scripts/test_traceiq_ai_assistant.cjs`) plus the PEM private-key detection regex in `src/utils/secretRedactor.ts`. |
| **Large Binary & Archive Footprint** | **`24.29 MiB` total ex-`.git`** | Top directories: `reports/` (`121` files, `10.15 MiB` incl. review PPTX & verification PNGs), `docs/` (`8` files, `5.76 MiB` incl. `ppt visual.mp4` `1.50 MB` and review PDFs/PPTX already in `e83b27b`), `src/` (`104` files, `2.28 MiB`), `objective2/` (`103` files, `2.23 MiB`), `TRACEIQ_IEEE_RESEARCH/` (`57` files, `1.76 MiB`), `scripts/` (`66` files, `1.12 MiB`). Remaining `.zip` files are tiny pre-existing test fixtures (`<= 52 KB`, `backend/large.zip` & `objective2/backend/test_*.zip`). |

---

## 3. Hardcoded Local / Personal Path Classification (`71` Files Scanned)

Regex scan for developer home paths (`C:\Users\<username>`, staging paths, or `%TEMP%` runtime names) across all `601` files identified `71` files falling cleanly into three non-secret categories:

1. **Test Suites with Safe Repo-Relative Fallbacks (`5` files):** `objective2/backend/tests/test_feedback_analyzer_extraction.py` and `test_phishing_zip_extraction.py` check repo-relative paths first, fall back to a local download path, and cleanly apply `@pytest.mark.skipif(not os.path.exists(...))` when external ZIPs are absent (verified passing/skipping cleanly in fresh isolated runs). Three legacy helper scripts (`objective2/test_*.cjs`, `scripts/test-*.ts`) retain similar fallback paths.
2. **Local Windows Convenience Helpers (`2` files):** `scripts/start-traceiq.ps1` prefers Python `3.13` with clean `py -3.13` / `PATH` fallback and stages deps in `%TEMP%\traceiq-live-runtime`; `scripts/export_presentation_slides.ps1` is an offline PowerPoint slide-export helper pointing to `reports/first-review/`.
3. **Documentation & Provenance Audit Records (`64` files):** `content.md`, `TRACEIQ_PHASE4..8_*.md`, `reports/`, `TRACEIQ_IEEE_RESEARCH/`, and the 4 release reports record exact machine paths observed during audits and verification (`README.md` itself contains zero personal username paths, referencing only `%TEMP%\traceiq-live-runtime`).

---

## 4. Known Remaining Pre-Publication Constraints

1. **Live Container Daemon Execution Deferred:** Because `docker`, `docker compose`, and `wsl` are absent on this Windows host, `Dockerfile.frontend` (including the newly added `COPY public ./public` line) and `Dockerfile.backend` require a single `docker compose up --build` smoke test on a Docker-enabled host before tagging a final external release.
2. **Git History Divergence Note:** Staging builds cleanly on `https://github.com/pranayM1607/TRACEIQ.git` `main` (`e83b27b`) rather than Desktop's rewritten local `.git` history (`17f5e64` on `trace-iq.git`), enabling a clean fast-forward commit + push once explicitly approved.
3. **Research Validation Bounds Intact:** Independent dual-annotator evaluation ($\kappa$) across all 5 languages remains pending, the 7-dimension risk score remains a structural heuristic, and native `javac`/`.NET`/`go` compiler cross-checks remain incomplete.

---

## 5. Pre-Publication Verdict

**STAGING FILES VERIFIED READY FOR USER COMMIT & PUSH APPROVAL (`C:\Users\<username>\TRACEIQ-github-staging`)**, subject to running `docker compose up --build` on a Docker-enabled host to complete live container verification.
