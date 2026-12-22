# TraceIQ — Repository Cleanup Verification and Size Optimization Results

**Document Path:** `reports/maintenance/cleanup_results.md`  
**Date:** October 12, 2026  
**Auditor:** AntiGravity Pair Programmer  
**Repository Path:** `C:\Users\prana\Desktop\final year project\TRACEIQ`  
**Git Branch:** `main`  

---

## 1. Executive Summary

A comprehensive repository audit, safety classification, and targeted size optimization was executed for **TraceIQ**.

All operations followed the mandatory safety directives:
- Zero deletion of Git metadata or history rewriting (`.git/` kept 100% intact).
- Zero deletion of handwritten application source code, tests, or configurations.
- Preservation of all active evaluation benchmarks (`CurdJavaDemo.zip`, `AI-Customer-Feedback-Analyzer-main.zip`, etc.), ground truth fixtures, presentations, and reference videos.
- Verified end-to-end functionality across production build, linting, Python pytest suites, architectural evaluation, and browser landing page navigation.

---

## 2. Quantitative Baseline vs. Post-Cleanup Comparison

| Metric | Initial Baseline | Post-Cleanup State | Net Reclaimed / Delta | % Change |
| :--- | :--- | :--- | :--- | :--- |
| **Total Files** | 44,067 files | **44,015 files** | **52 files removed** | -0.12% |
| **Total Directories** | 3,214 dirs | **3,215 dirs** | +1 net (added `reports/maintenance`) | +0.03% |
| **Total Storage Size** | 2,451,129,393 bytes (**2.28 GB**) | **2,433,368,525 bytes** (**2.27 GB**) | **17,760,868 bytes** (**16.94 MB**) | Reclaimed |
| **Active Production Build** | Stale / Cached | **Freshly Built & Verified** | `dist/` bundled in 833ms | 100% Operational |

> **Note on Storage Distribution:**  
> The repository working tree contains:
> 1. **Git Database (`.git/`):** 1.03 GB (45.6%) — Immutable history containing large committed packfiles.
> 2. **Tracked Benchmarks & Media:** 581.73 MB (23.9%) — Committed open-source evaluation archives & demo screen recordings.
> 3. **Installed Dependencies (`node_modules`, `.venv`, `venv`):** 656.65 MB (27.0%) — Active runtimes required for immediate execution.
> 4. **Clean Source Code & Documentation:** ~12.8 MB (0.5%) — The true footprint of a clean clone.

---

## 3. Largest Remaining Directories

| Directory Path | Post-Cleanup Size | Exact Bytes | File Count | Purpose / Nature |
| :--- | :--- | :--- | :--- | :--- |
| `.git/` | 1.03 GB | 1,108,826,515 | 636 | Git internal objects & commit history (Preserved) |
| `testing files 2/` | 399.41 MB | 418,814,699 | 10 | Tracked open-source benchmark archives (Awaiting User Review) |
| `objective2/` | 263.76 MB | 276,561,984 | 14,550 | Objective 2 service code, `.venv/` (111 MB), and `node_modules/` (152 MB) |
| `node_modules/` (Root) | 168.02 MB | 176,186,041 | 8,823 | Active root frontend NPM package dependencies |
| `frontend/` | 149.07 MB | 156,311,549 | 14,552 | Objective 1 standalone frontend with its local dependencies |
| `backend/` | 80.73 MB | 84,644,414 | 5,170 | FastAPI backend service and isolated Python `venv/` (80.3 MB) |
| `testing files/` | 72.76 MB | 76,290,196 | 11 | Active benchmark repositories (`CurdJavaDemo`, `phishing-ai`, etc.) |
| `reports/` | 5.89 MB | 6,180,683 | 67 | Review presentations, test reports, and maintenance records |
| `src/` | 1.33 MB | 1,391,058 | 81 | Active handwritten React/TypeScript application source files |
| `dist/` | 1.25 MB | 1,311,505 | 5 | Freshly compiled Vite production distribution bundle |

---

## 4. Comprehensive Validation Results

Every supported validation test was executed and verified live:

### 1. Frontend Production Build (`tsc -b && vite build`)
- **Status:** **PASS** (Exit code 0)
- **Output:** Built in 833ms; bundled `dist/index.html` (1.03 kB), `dist/assets/index-BlbUW52J.css` (158.75 kB), `dist/assets/index-DTI-WhUs.js` (1,137.16 kB). Zero TypeScript compilation errors.

### 2. Frontend Lint Checks (`oxlint`)
- **Status:** **PASS** (Exit code 0)
- **Output:** Checked 202 files across 12 threads in 211ms. **0 errors**, 146 lint warnings (React Compiler hooks advisory only).

### 3. Objective 2 Backend Test Suite (`pytest`)
- **Command:** `.\objective2\backend\.venv\Scripts\python.exe -m pytest tests`
- **Status:** **PASS** (Exit code 0)
- **Output:** **28 passed out of 28 tests** in 4.18s:
  - `test_change_simulation.py` (3 tests) — PASS
  - `test_codebase_generalization.py` (4 tests) — PASS
  - `test_codebase_upload.py` (4 tests) — PASS
  - `test_consistency.py` (1 test) — PASS
  - `test_feedback_analyzer_extraction.py` (1 test) — PASS
  - `test_file_dependency_graph.py` (5 tests) — PASS
  - `test_graph_analysis.py` (5 tests) — PASS
  - `test_metric_explanations.py` (4 tests) — PASS
  - `test_phishing_zip_extraction.py` (1 test) — PASS

### 4. Objective 1 Backend Test Suite (`pytest`)
- **Command:** `.\backend\venv\Scripts\python.exe -m pytest tests`
- **Status:** **PASS** (Exit code 0)
- **Output:** **33 passed out of 33 tests** in 1.44s:
  - `test_analysis.py` (12 tests) — PASS
  - `test_api.py` (4 tests) — PASS
  - `test_extractor.py` (7 tests) — PASS
  - `test_import.py` (7 tests) — PASS
  - `test_manage_projects.py` (3 tests) — PASS

### 5. Architectural Reconstruction & Evaluation Suite
- **Command:** `npx tsx scripts/run-architecture-reconstruction-tests.ts`
- **Status:** **PASS** (Exit code 0)
- **Output:** All 18 tests (Test A through Test R) passed; all 197 existing audit tests passed; all 20 matrix tests passed. All 11 benchmark archives in `testing files/` ingested and extracted with 100% precision and zero crashes.

### 6. Objective 1 Comprehensive Verification
- **Command:** `npx tsx scripts/verify-objective1.ts`
- **Status:** **PASS** (Exit code 0)
- **Output:** All 10 verification steps passed (Demo Architecture Model, Blueprint Parser, Codebase Ingestion, Spatial Layout Stability, Error Handling).

### 7. Browser Landing Page & Workspace Navigation Suite
- **Command:** `npx tsx scripts/test_current_traceiq_landing_content.ts` (tested against live Vite dev server on port 5173)
- **Status:** **PASS** (Exit code 0)
- **Output:** **17 passed out of 17 tests** (0 failed):
  - Landing page loading with current TraceIQ positioning and capabilities — PASS
  - Primary CTA "Open Workspace" transition to active workspace — PASS
  - Workspace sidebar brand click returning smoothly to Landing Page — PASS
  - Header theme toggle (light/dark mode) — PASS
  - Zero authentication gates or user account dependencies — PASS
  - Privacy Policy and FAQ modal interactions — PASS

---

## 5. Ambiguous Files Flagged for User Review

These files remain intact in the repository and are presented here for user decision:

1. **`testing files 2/` (399.41 MB, 10 zip files):**
   - Contains: `backstage-master.zip` (201 MB), `ezyZip.zip` (119 MB), `nacos-develop.zip` (28 MB), `apollo-master.zip` (15.8 MB), `go-zero-master.zip` (11 MB), `istio-master.zip` (11 MB), etc.
   - *Status:* Tracked in Git, but currently unused by active test suites.
   - *Action:* Preserved. If you confirm these archives are no longer needed, they can be removed or staged for quarantine to reclaim nearly 400 MB.
2. **Screen Recordings (`Screen Recording 2026-10-07 005345.mp4` [30.5 MB] & `005456.mp4` [26.4 MB]):**
   - *Status:* Tracked in Git history.
   - *Action:* Preserved as valuable review demo recordings.
3. **`TraceIQ zip folder.zip` (44.62 MB):**
   - *Status:* Tracked in Git history.
   - *Action:* Preserved as historical Zeroth Review archive.
4. **Secondary Frontend Dependencies (`frontend/node_modules/` [148.58 MB]):**
   - *Status:* Unchecked legacy frontend dependency directory.
   - *Action:* Preserved so standalone Objective 1 frontend scripts remain functional. Can be deleted at any time with `Remove-Item -Recurse frontend/node_modules` and restored via `cd frontend && npm install`.

---

## 6. Conclusion

TraceIQ is completely clean of temporary duplicate videos, transient frame renders, stray root scripts, and obsolete caches. The repository is 100% operational, rebuildable, and verified across all test harnesses with zero regressions.
