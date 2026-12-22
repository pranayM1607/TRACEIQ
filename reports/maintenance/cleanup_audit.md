# TraceIQ — Repository Audit, Categorization, and Cleanup Plan

**Document Path:** `reports/maintenance/cleanup_audit.md`  
**Date:** October 12, 2026  
**Auditor:** AntiGravity Pair Programmer  
**Repository Path:** `C:\Users\prana\Desktop\final year project\TRACEIQ`  
**Git Branch:** `main` (ahead of `origin/main` by 3 commits)  

---

## 1. Initial Repository Baseline Metrics

An exhaustive recursive scan of the entire project repository (including hidden files, Git objects, virtual environments, and package manager directories) was conducted prior to any deletion or file movement:

- **Total Files:** 44,067 files
- **Total Directories:** 3,214 directories
- **Total Storage Size:** 2,451,129,393 bytes (**2.28 GB** / 2,337.58 MiB)
- **Git Metadata Overhead (`.git`):** 1,108,826,515 bytes (**1.03 GB** | **45.2%** of total repository size)
- **Tracked Archives & Media in Git:** 581.73 MB (**23.7%** of repository size)
- **Node Modules & Virtual Envs:** 656.65 MB (**26.8%** of repository size)
- **Active TraceIQ Application Source & Config:** 12.8 MB (**0.5%** of repository size)

---

## 2. Directory-by-Directory Inventory

The table below details all top-level directories and standalone root assets, ordered alphabetically:

| Path / Directory | Size (Formatted) | Exact Bytes | File Count | Primary Classification | Purpose & Activity Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `.git/` | 1.03 GB | 1,108,826,515 | 636 | Git Metadata | Internal repository history & packfiles (CRITICAL: Immutable) |
| `.pytest_cache/` | 3.27 KB | 3,347 | 5 | Test Cache | Python pytest temporary execution cache (Regenerable) |
| `__pycache__/` | 9.67 KB | 9,901 | 1 | Python Cache | Python bytecode compilation cache (Regenerable) |
| `backend/` | 80.73 MB | 84,646,874 | 5,175 | Backend (Obj 1) | FastAPI backend service, tests, and isolated `venv/` |
| `dist/` | 1.25 MB | 1,311,505 | 5 | Build Output | Root frontend Vite build output (Regenerable) |
| `evaluation/` | 4.43 KB | 4,537 | 3 | Test Ground Truth | Ground truth JSON fixtures for accuracy evaluation |
| `frontend/` | 150.24 MB | 157,539,812 | 14,557 | Frontend (Obj 1) | Objective 1 standalone frontend codebase & `node_modules/` |
| `node_modules/` | 168.02 MB | 176,186,041 | 8,823 | Dependencies | Root integrated frontend NPM dependencies |
| `objective2/` | 264.40 MB | 277,238,556 | 14,558 | Full App (Obj 2) | Change simulator backend (`.venv`) & frontend (`node_modules`) |
| `public/` | 14.21 KB | 14,553 | 2 | Static Assets | Favicon and public assets for root frontend |
| `reference_frames_crdownload/` | 4.34 MB | 4,547,670 | 15 | Temporary Frames | Extracted video frames from `ppt visual.crdownload` |
| `reference_frames_mp4/` | 6.73 MB | 7,051,881 | 21 | Temporary Frames | Extracted video frames from `ppt visual.mp4` |
| `reports/` | 5.86 MB | 6,148,439 | 64 | Academic Reports | Final year review reports, screenshots, and presentation slides |
| `scratch/` | 192.01 KB | 196,617 | 15 | Scratch Scripts | Transient debugging and measurement scripts |
| `scripts/` | 631.20 KB | 646,350 | 43 | Utility Scripts | Test runners, evaluation harnesses, and PPT generators |
| `src/` | 1.33 MB | 1,391,058 | 81 | Source Code | Active root TraceIQ frontend application components & pages |
| `test_frame/` | 658.07 KB | 673,868 | 1 | Temporary Frame | Single test frame extraction bitmap |
| `testing files/` | 72.76 MB | 76,290,196 | 11 | Benchmark Archives | Active evaluation test fixtures (`CurdJavaDemo`, etc.) |
| `testing files 2/` | 399.41 MB | 418,814,699 | 10 | Benchmark Archives | Large open-source repository archives (Tracked in Git) |
| `traceiq_test_project/` | 1.63 KB | 1,671 | 6 | Mock Codebase | Minimal mock project for unit testing parsers |
| Root Loose Files (37 files) | 120.35 MB | 126,193,428 | 37 | Mixed | PPTs, databases, documentation, and video recordings |

---

## 3. Top Largest Directories and Files

### Top 10 Directories Ranked by Storage Footprint
1. **`.git/`**: 1.03 GB (1,108,826,515 bytes) — 45.2% of total size. (Git packfile `pack-dd74...pack` is 523 MB alone).
2. **`testing files 2/`**: 399.41 MB (418,814,699 bytes) — 17.1% of total size.
3. **`objective2/`**: 264.40 MB (277,238,556 bytes) — 11.3% of total size (contains `.venv/` 111.34 MB and `node_modules/` 151.91 MB).
4. **`node_modules/` (Root)**: 168.02 MB (176,186,041 bytes) — 7.2% of total size.
5. **`frontend/`**: 150.24 MB (157,539,812 bytes) — 6.4% of total size (contains `node_modules/` 148.58 MB).
6. **`backend/`**: 80.73 MB (84,646,874 bytes) — 3.5% of total size (contains `venv/` 80.32 MB).
7. **`testing files/`**: 72.76 MB (76,290,196 bytes) — 3.1% of total size.
8. **`reference_frames_mp4/`**: 6.73 MB (7,051,881 bytes) — 0.3% of total size.
9. **`reports/`**: 5.86 MB (6,148,439 bytes) — 0.3% of total size.
10. **`reference_frames_crdownload/`**: 4.34 MB (4,547,670 bytes) — 0.2% of total size.

### Top 20 Largest Individual Files
| File Relative Path | Size (Formatted) | Exact Bytes | Tracked in Git? | Status & Disposition |
| :--- | :--- | :--- | :--- | :--- |
| `.git\objects\pack\pack-dd74d1f2...pack` | 523.04 MB | 548,442,923 | Internal Git | Git packfile (MUST PRESERVE) |
| `testing files 2\backstage-master.zip` | 201.28 MB | 211,056,520 | Yes | Open-source benchmark zip (Manual Review) |
| `.git\objects\ba\f1346e69...` | 198.70 MB | 208,356,184 | Internal Git | Git object (MUST PRESERVE) |
| `testing files 2\ezyZip.zip` | 119.48 MB | 125,279,561 | Yes | Open-source benchmark zip (Manual Review) |
| `.git\objects\4c\7185b6ea...` | 113.92 MB | 119,455,039 | Internal Git | Git object (MUST PRESERVE) |
| `TraceIQ zip folder.zip` | 44.62 MB | 46,787,232 | Yes | Historical Zeroth Review archive (Preserve) |
| `.git\objects\dc\6f3e9798...` | 44.44 MB | 46,603,634 | Internal Git | Git object (MUST PRESERVE) |
| `testing files\phishing-ai-extention-main (1).zip` | 37.45 MB | 39,266,810 | Yes | Active ground-truth benchmark (PRESERVE) |
| `.git\objects\5e\ec10ff73...` | 37.39 MB | 39,206,250 | Internal Git | Git object (MUST PRESERVE) |
| `Screen Recording 2026-10-07 005345.mp4` | 30.48 MB | 31,961,404 | Yes | Demo screen recording (Tracked, Preserve) |
| `testing files 2\nacos-develop.zip` | 28.15 MB | 29,514,498 | Yes | Open-source benchmark zip (Manual Review) |
| `Screen Recording 2026-10-07 005456.mp4` | 26.40 MB | 27,683,675 | Yes | Demo screen recording (Tracked, Preserve) |
| `.git\objects\1d\1f047dcc...` | 26.08 MB | 27,342,150 | Internal Git | Git object (MUST PRESERVE) |
| `node_modules\@rolldown\binding-win32-x64-msvc\...` | 20.41 MB | 21,401,600 | Ignored | Vite/Rolldown binary (Active dependency) |
| `frontend\node_modules\@rolldown\...` | 19.98 MB | 20,955,136 | Ignored | Frontend dependency binary |
| `objective2\frontend\node_modules\@rolldown\...` | 19.91 MB | 20,875,776 | Ignored | Objective 2 dependency binary |
| `testing files 2\apollo-master.zip` | 15.80 MB | 16,569,614 | Yes | Open-source benchmark zip (Manual Review) |
| `.git\objects\bc\caaa7df1...` | 15.37 MB | 16,118,994 | Internal Git | Git object (MUST PRESERVE) |
| `objective2.db` | 13.23 MB | 13,873,152 | Yes | SQLite application database (PRESERVE) |
| `testing files\claude-code-main.zip` | 11.81 MB | 12,387,418 | Yes | Active ground-truth benchmark (PRESERVE) |

---

## 4. Repository Composition by Category

| Category | Storage Footprint | % of Total Size | File Count | Category Description |
| :--- | :--- | :--- | :--- | :--- |
| **Git Metadata (`.git`)** | 1.03 GB | 45.2% | 636 | Git internal database, commit objects, trees, and packfiles |
| **Compressed Archives (`*.zip`)** | 516.85 MB | 22.1% | 30 | Benchmark repos, test archives, and backup zip files |
| **Node.js Modules (`node_modules`)** | 467.52 MB | 20.0% | 32,023 | NPM packages in root, frontend/, and objective2/frontend/ |
| **Python Virtual Envs (`.venv`, `venv`)** | 189.13 MB | 8.1% | 10,869 | Python virtual environments for FastAPI backend & Obj 2 |
| **Video & Media Files (`*.mp4`, etc.)** | 64.88 MB | 2.8% | 5 | Screen recordings (56.88 MB) + Reference videos (8.00 MB) |
| **Images & Screenshots (`*.png`, `*.jpg`)** | 17.46 MB | 0.7% | 74 | Review evidence, screenshots, and visual reference frames |
| **Databases (`*.db`)** | 15.25 MB | 0.6% | 3 | `objective2.db` (13.2 MB), `traceiq.db`, `test.db` |
| **Frontend Build Outputs (`dist/`)** | 3.07 MB | 0.1% | 13 | Bundled Vite outputs in root, frontend/, and objective2/ |
| **Source Code (`*.ts`, `*.tsx`, `*.js`, `*.py`)** | 2.94 MB | 0.1% | 243 | Real handwritten application source code & scripts |
| **Academic Presentations & PDFs** | 1.34 MB | 0.1% | 3 | Zeroth review PPT, First review PPT, Objective PDF |
| **Bytecode & Pytest Caches** | 695.41 KB | 0.0% | 61 | `__pycache__`, `.pytest_cache`, and compiled `.pyc` files |
| **Documentation & Reports (`*.md`, `*.txt`)** | 624.71 KB | 0.0% | 37 | Project notes, technical audits, test results |

---

## 5. Detailed Breakdown of Removals and Actions

### Table of Proposed Removals and Relocations

| Relative Path | Size | Tracked in Git? | Reason for Action | Regenerable? | Tests/Workflows Affected | Action Category |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ppt_visual_2.mp4` | 3.27 MB | No (Untracked) | Exact byte-for-byte SHA256 duplicate of `ppt visual.crdownload` | Yes | None | **Safe Deletion** |
| `reference_frames_mp4/` | 6.73 MB (21 files) | No (Untracked) | Transient video frames extracted for PPT visual style inspection | Yes (via script) | None | **Safe Deletion** |
| `reference_frames_crdownload/` | 4.34 MB (15 files) | No (Untracked) | Transient video frames extracted for PPT visual style inspection | Yes (via script) | None | **Safe Deletion** |
| `test_frame/` | 658 KB (1 file) | No (Untracked) | Single test frame extraction bitmap | Yes | None | **Safe Deletion** |
| `dist/` | 1.25 MB (5 files) | No (Ignored) | Build output from previous root `npm run build` | Yes (`npm run build`) | None (Vite dev server runs from source) | **Safe Deletion** |
| `frontend/dist/` | 1.17 MB (5 files) | No (Ignored) | Build output from previous frontend build | Yes (`npm run build`) | None | **Safe Deletion** |
| `objective2/frontend/dist/` | 593 KB (3 files) | No (Ignored) | Build output from previous objective 2 build | Yes (`npm run build`) | None | **Safe Deletion** |
| `__pycache__/` (Root) | 9.67 KB (1 file) | No (Untracked) | Root Python bytecode cache | Yes (automatic) | None | **Safe Deletion** |
| `scratch/__pycache__/` | 4.69 KB (1 file) | No (Untracked) | Scratch directory Python bytecode cache | Yes (automatic) | None | **Safe Deletion** |
| `.pytest_cache/` (Root) | 3.27 KB (5 files) | No (Ignored) | Root pytest cache directory | Yes (automatic) | None | **Safe Deletion** |
| `backend/.pytest_cache/` | 2.40 KB (5 files) | No (Ignored) | Backend pytest cache directory | Yes (automatic) | None | **Safe Deletion** |
| `objective2/backend/.pytest_cache/` | 3.68 KB (5 files) | No (Ignored) | Objective 2 backend pytest cache directory | Yes (automatic) | None | **Safe Deletion** |
| `extract_frames.ps1` | 2.60 KB | No (Untracked) | Transient PowerShell frame extraction script | N/A | None | **Move to `scratch/`** |
| `extract_reference_frames.ps1` | 2.44 KB | No (Untracked) | Transient PowerShell frame extraction script | N/A | None | **Move to `scratch/`** |
| `extract_video_frames.py` | 6.77 KB | No (Untracked) | Transient Python frame extraction script | N/A | None | **Move to `scratch/`** |

---

## 6. Estimated Recoverable Storage

- **Direct Safe Reclaimed Space:** **18.01 MB** (18,890,320 bytes) across **64 files**.
- **Consolidation / Organization:** Root scripts relocated into `scratch/`, decluttering the project root.
- **Git Hygiene Improvement:** Adding Python cache (`__pycache__`, `*.pyc`), pytest caches (`.pytest_cache`), and media artifacts to `.gitignore` to permanently prevent recurring repository bloat.

---

## 7. Files that MUST be Preserved (Non-Negotiable)

1. **Active Core Source Code:**
   - Root Frontend: `src/` (81 files, components, graph renderers, simulators, state management), `index.html`, `vite.config.ts`, `tsconfig.json`.
   - Objective 2 Service: `objective2/backend/app/`, `objective2/backend/run_backend.py`, `objective2/frontend/src/`.
   - Objective 1 Service: `backend/app/`, `frontend/src/`.
2. **Active Evaluation Benchmarks (`testing files/`):**
   - `CurdJavaDemo.zip` (Java Maven benchmark, 50+ citations in accuracy reports).
   - `AI-Customer-Feedback-Analyzer-main.zip` (Python FastAPI benchmark, referenced in Objective 2 regression tests).
   - `nodejs_microservice-master.zip` (Node.js microservice benchmark).
   - `microservices-demo-main.zip` (Polyglot microservices benchmark).
   - `phishing-ai-extention-main (1).zip` (Chrome extension benchmark).
   - `claude-code-main.zip` (TypeScript CLI benchmark).
3. **Evaluation Ground Truth Data:**
   - `evaluation/ground_truth/CurdJavaDemo.json`
   - `evaluation/ground_truth/AI-Customer-Feedback-Analyzer.json`
   - `evaluation/ground_truth/nodejs_microservice.json`
4. **Project Reviews & Presentations:**
   - `TraceIQ---ppt zero review.pptx` (Zeroth Review presentation).
   - `reports/first-review/TraceIQ_First_Review_Presentation.pptx` (First Review presentation).
   - `reports/first-review/` (all exported high-resolution slide renders).
   - `Problem statement & Objective---TraceIQ.pdf`.
5. **Presentation Design References:**
   - `ppt visual.mp4` (1.46 MB reference video).
   - `ppt visual.crdownload` (3.27 MB reference video).
6. **Application Databases:**
   - `objective2.db` (13.23 MB SQLite database with simulated projects).
   - `backend/traceiq.db`, `backend/test.db`.
7. **Git Repository Data (`.git/`):**
   - Retained entirely intact per Safety Rule 9 (no history rewriting).

---

## 8. Ambiguous Files Requiring Manual Review

The following files represent significant storage but are currently **tracked in Git** or may be intended for upcoming project objectives. In strict compliance with Safety Rules 5, 6, 8, 9, and 10, **these files are preserved and flagged here for user review**:

1. **`testing files 2/` (399.41 MB, 10 archives):**
   - Files: `backstage-master.zip` (201.28 MB), `ezyZip.zip` (119.48 MB), `nacos-develop.zip` (28.15 MB), `apollo-master.zip` (15.80 MB), `go-zero-master.zip` (11.27 MB), `istio-master.zip` (11.10 MB), `dubbo-3.3.zip` (7.69 MB), `nest-master.zip` (2.42 MB), `spring-cloud-alibaba-2025.1.x.zip` (1.90 MB), `kit-master.zip` (0.32 MB).
   - *Status:* Tracked in Git history. Zero active references in current test suite.
   - *Recommendation:* Keep intact in working tree during this automated pass. If user confirms they are no longer needed for evaluation, they can be removed or archived separately.
2. **Screen Recordings (`Screen Recording 2026-10-07 005345.mp4` [30.48 MB], `Screen Recording 2026-10-07 005456.mp4` [26.40 MB]):**
   - *Status:* Tracked in Git history. These are screen recordings of live application demos.
   - *Recommendation:* Keep intact in working tree.
3. **`TraceIQ zip folder.zip` (44.62 MB):**
   - *Status:* Tracked in Git history. Contains early backup copies of Zeroth Review assets.
   - *Recommendation:* Keep intact in working tree.
4. **Diagnosis Text Dumps (`repo_diagnosis.txt`, `repo_diagnosis_utf8.txt`, `scratch_req10.txt`, `Test.txt`):**
   - *Status:* Tracked in Git history.
   - *Recommendation:* Keep intact in working tree to prevent uncommitted working-tree deletions.
5. **Secondary Dependencies (`frontend/node_modules/` [148.58 MB], `objective2/frontend/node_modules/` [151.91 MB]):**
   - *Status:* Ignored in Git.
   - *Recommendation:* Retained so that secondary objective services remain immediately functional without requiring separate `npm install` runs.

---

## 9. Risks and Recovery Procedures

- **Risk:** Deleting transient video frames (`reference_frames_*`) removes visual inspection data.  
  *Recovery Procedure:* These frames were extracted purely for prompt visual style analysis. The original video files `ppt visual.mp4` and `ppt visual.crdownload` remain completely intact in the repository root. If frames ever need to be re-extracted, `scratch/extract_video_frames.py` can regenerate them in seconds.
- **Risk:** Deleting `dist/` breaks deployment or preview.  
  *Recovery Procedure:* `npm run build` rebuilds the production `dist/` bundle immediately (verified in Phase 6).
- **Risk:** Deleting Python caches (`__pycache__`, `.pytest_cache`) breaks test execution.  
  *Recovery Procedure:* Python automatically regenerates `.pyc` and pytest caches on the next run.
- **Risk:** Deletion of `ppt_visual_2.mp4` loses media.  
  *Recovery Procedure:* `ppt_visual_2.mp4` was a duplicate of `ppt visual.crdownload`. A copy command `Copy-Item 'ppt visual.crdownload' 'ppt_visual_2.mp4'` instantly recreates it.

---

## 10. Commands Required to Rebuild Generated Artifacts

If generated outputs or dependency folders are ever cleared in the future, the following standard commands reconstruct them from source manifests:

1. **Rebuild Root Frontend Production Assets:**
   ```bash
   npm run build
   ```
2. **Reinstall Root Frontend Dependencies:**
   ```bash
   npm install
   ```
3. **Rebuild Objective 2 Frontend Assets:**
   ```bash
   cd objective2/frontend
   npm run build
   ```
4. **Recreate Objective 2 Backend Virtual Environment:**
   ```bash
   cd objective2/backend
   python -m venv .venv
   .\.venv\Scripts\pip install -r requirements.txt
   ```
5. **Recreate Objective 1 Backend Virtual Environment:**
   ```bash
   cd backend
   python -m venv venv
   .\venv\Scripts\pip install -r requirements.txt
   ```
