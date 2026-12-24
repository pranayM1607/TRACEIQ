# TRACEIQ — GitHub Synchronization Report

**Target Remote:** `https://github.com/pranayM1607/TRACEIQ.git` (`main` @ `e83b27bcd7034fc190b62a99e67d505e7b0461c5`, "Initial release of TRACEIQ")  
**Staging Copy:** `C:\Users\<username>\TRACEIQ-github-staging` (branched cleanly on `e83b27b`, zero direct push performed)  
**Original Project (Preserved Untouched):** `C:\Users\<username>\TRACEIQ` (`main` @ `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`, `origin` -> `https://github.com/pranayM1607/trace-iq.git`)

---

## 1. Repository & Remote Audit Summary

- **GitHub `TRACEIQ.git` Baseline (`e83b27b`):** Contains `533` files (`0` `.pyc` files, `0` secret `.env` files).
- **Local Desktop Workspace (`654` files, `26.05 MiB` ex-`.git`):**
  - `84` files byte-identical to GitHub `e83b27b`.
  - `440` files identical in normalized content (LF locally vs CRLF checkout in Windows `git clone`). Configured `core.autocrlf = input` in staging to suppress false line-ending diffs.
  - `9` files genuinely modified locally prior to Docker release work (`content.md`, `.gitignore`, `reports/independent-ground-truth-validation.md`, `scripts/run_phase5_regression_tests.ts`, `scripts/test-final-refinement.ts`, `scripts/test-test2-real-compare.ts`, `scripts/test_traceiq_ai_assistant.cjs`, `src/App.tsx`, `src/components/graph/ArchitectureGraph.tsx`).
  - `0` files present on GitHub `TRACEIQ.git` missing locally (`GH_ONLY = 0`). Zero overwrite conflicts against `TRACEIQ.git/main`.
- **Potential Conflict Noted:** Desktop `.git` history (`17f5e64`) was rewritten during an earlier compaction and points to `trace-iq.git` (`15d5d3b`), whereas `TRACEIQ.git` sits on `e83b27b`. Building the staging repository directly on top of a fresh clone of `https://github.com/pranayM1607/TRACEIQ.git` (`e83b27b`) avoids history conflicts and requires zero force-push.

---

## 2. Synchronized Change Inventory (Staging vs. GitHub `main` `e83b27b`)

### 2.1 Files Modified (`13`)
| File | Origin of Change |
| :--- | :--- |
| `.env.example` | Phase 3 Docker ports/DB/CORS + AI assistant config template |
| `.gitignore` | Added `scratch/`, `testing files/`, `testing_files_2/`, `src/engine/test_audit_scratch.ts`, and `!tests/fixtures/**/*.sln` |
| `README.md` | Phase 6 developer-first Docker quick-start, URLs, persistence, troubleshooting, and research disclosures |
| `content.md` | Research & gap-closure technical documentation synchronization |
| `objective2/backend/app/main.py` | Phase 3 optional `CORS_ALLOW_ORIGINS` environment support |
| `objective2/backend/requirements.txt` | Phase 3 added missing runtime deps `python-multipart>=0.0.9` and `PyYAML>=6.0.1` |
| `reports/independent-ground-truth-validation.md` | Gap-closure endpoint & filename alignment |
| `scripts/run_phase5_regression_tests.ts` | Gap-closure Test 10 deterministic wait repair |
| `scripts/test-final-refinement.ts` | Gap-closure final refinement verification update |
| `scripts/test-test2-real-compare.ts` | Gap-closure relative import repair |
| `scripts/test_traceiq_ai_assistant.cjs` | Updated assertions for removed horizontal header & relocated Decision Center copilot |
| `src/App.tsx` | Fixed `FR-05` layout & SVG NaN guard |
| `src/components/graph/ArchitectureGraph.tsx` | Fixed ReactFlow SVG position validation guard |

### 2.2 Files Newly Created & Included (`68`)
- **Docker & Release Engineering (`10`):** `Dockerfile.frontend`, `Dockerfile.backend`, `docker-compose.yml`, `docker/nginx.conf`, `.dockerignore`, `DOCKER_SETUP.md`, plus `TRACEIQ_GITHUB_SYNCHRONIZATION_REPORT.md`, `TRACEIQ_DOCKER_IMPLEMENTATION_REPORT.md`, `TRACEIQ_DOCKER_VERIFICATION_REPORT.md`, `TRACEIQ_FINAL_RELEASE_READINESS_REPORT.md`.
- **C# Fixture Solution (`1`):** `tests/fixtures/csharp/TraceIQCSharpDemo/TraceIQCSharpDemo.sln`.
- **Research Audit, Independent Validation & IEEE Package (`57` files under `TRACEIQ_IEEE_RESEARCH/`):**
  - Root deliverables: `TRACEIQ_FINAL_RESEARCH_READINESS_AUDIT.md`, `TRACEIQ_MENTOR_REVIEW_SUMMARY.md`, `TRACEIQ_IEEE_RESEARCH_PROGRESS.md`, `TRACEIQ_INDEPENDENT_VALIDATION_PROTOCOL.md`, `TRACEIQ_GROUND_TRUTH_ANNOTATION_GUIDELINES.md`, `TRACEIQ_EXPERIMENTAL_VALIDATION_REPORT.md`, `TRACEIQ_RISK_MODEL_SENSITIVITY_REPORT.md`, `TRACEIQ_IEEE_SUBMISSION_READINESS_REPORT.md`.
  - Stage folders (`01_IMPLEMENTATION_AUDIT/` through `08_REFERENCES/`), including raw verification JSONs (`E1`–`E4`, `Test2_source_first_gt.json`, `V1`–`V4` JSONs), experimental CSV tables, SVG charts, and BibTeX references.

---

## 3. Files Excluded (`Must Not Upload`)

- **Local Secrets / Environment Files:** `objective2/backend/.env`, `frontend/.env`.
- **Python Bytecode & Caches:** All `46` `__pycache__/*.pyc` files and `.pytest_cache/`.
- **Dependencies, Build Outputs & Databases:** `node_modules/`, `.venv/`, `venv/`, `dist/`, `*.db`.
- **Scratch & Redundant Local Artifacts:** `scratch/*` (`10` files), `src/engine/test_audit_scratch.ts` (contains hardcoded personal desktop paths), `reports/reconstruction-accuracy-results.backup-*`, `.old.json`, `.pre-refresh-*`, `reports/source_audit_raw.txt`, `.vscode/settings.json`, `docs/presentations/WandorAI PPT.pptx`, and large external ZIP archives (`testing files/`, `testing_files_2/`).
*(Note: Small `22 B`–`52 KB` synthetic test fixtures `backend/*.zip` / `objective2/**/*.zip` and `docs/presentations/ppt visual.mp4` already tracked in GitHub `e83b27b` were left intact in the `e83b27b` baseline to avoid unrequested deletions.)*
