# TraceIQ — Complete Project Size Audit and GitHub Optimization

> **Audit Scope & Safety Notice:** This report documents an **audit-only** investigation of the `TRACEIQ` workspace (`C:\Users\<username>\TRACEIQ`). No files were deleted or moved, no dependencies were uninstalled, no `.gitignore` files were altered, and no Git history was rewritten.

---

## Executive Summary & GitHub Readiness Verdict

- **Measured Workspace Footprint:** **`1,769.73 MB` (`1.728 GB` / `1,855,701,031` bytes)** across **`43,688` files** and **`3,230` folders**.
- **Measured Application + Test Source Code:** Only **`3.44 MB` (`275` files)** — **`0.19%`** of total disk usage.
- **Why the Project is 1.728 GB:**
  1. **`.git` pack history:** **`525.89 MB`** (`525.77 MiB` packed across 3 packfiles) containing committed large binary ZIPs, screen recordings (`.mp4`), and historical SQLite `.db` snapshots.
  2. **Test Dataset Archives (`testing files 2/`, `testing files/`, `archive/`):** **`516.85 MB`** (`30` `.zip` files, `472.17 MB` in `testing files/` + `testing files 2/` currently tracked in Git).
  3. **Three Separate `node_modules` Trees:** **`467.57 MB`** (`32,023` files — **`73.3%`** of all files in the workspace), with duplicated native binaries across root UI, `objective2/frontend`, and legacy `frontend`.
  4. **Two Python Virtual Environments (`objective2/backend/.venv`, `backend/venv`):** **`189.13 MB`** (`10,869` files, including cached `.pyc` bytecode and unused presentation packages in `.venv`).
  5. **Caches, DBs, Scratch, Reports, Docs, & Dist Builds:** **`~70.3 MB`** (`scratch/` `27.18 MB`, `.vite` caches `26.01 MB`, SQLite DBs `17.52 MB`, `reports/` `9.76 MB`, `docs/` `6.49 MB`, `dist/` builds `3.16 MB`).

### GitHub Readiness Verdict: **NOT READY FOR DIRECT `git push`**

Attempting to push the current repository as-is to GitHub **will fail or bloat the remote**:
1. **Two tracked blobs exceed GitHub's `100 MB` hard file size limit** (push rejection):
   - `testing files 2/backstage-master.zip` — **`201.28 MB`** (`211,056,520` bytes)
   - `testing files 2/ezyZip.zip` — **`119.48 MB`** (`125,279,561` bytes)
2. **Tracked bloat & runtime state already in Git index:** `34` `.pyc` bytecode files inside `__pycache__/`, `4` SQLite databases (`objective2.db` `15.52 MB`, `objective2/backend/objective2.db` `1.77 MB`, `backend/test.db` `0.05 MB`, `backend/traceiq.db` `0.07 MB`), **`frontend/.env`** (tracked despite `.env` in root `.gitignore`), `21` benchmark ZIPs (`472.17 MB`), plus historical `.mp4` videos (`30.48 MB` + `26.40 MB`) and `TraceIQ zip folder.zip` (`44.62 MB`) retained inside `.git` history.
3. **Manifest reproducibility gap:** [objective2/backend/requirements.txt](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/requirements.txt) omits `python-multipart` (required by FastAPI `UploadFile` on `/api/v1/codebase/upload`), and [backend/requirements.txt](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/backend/requirements.txt) omits `requests` (imported by `backend/tests/test_extractor.py`).

---

## 1. Phase 1 — Disk Usage Breakdown

### 1.1 Top-Level Items (Sorted by Measured Size)

| Top-Level Item | Kind | Size (MB) | Exact Bytes | Files | Folders | Category |
| :--- | :---: | ---: | ---: | ---: | ---: | :--- |
| `.git` | DIR | 525.89 | 551,438,760 | 43 | 244 | G (Git metadata) |
| `testing files 2` | DIR | 399.41 | 418,814,699 | 10 | 0 | E (Benchmark datasets) |
| `objective2` | DIR | 265.12 | 277,994,837 | 14,605 | 1,107 | Mixed (src + `.venv` + `node_modules` + DB + `dist`) |
| `node_modules` | DIR | 168.02 | 176,186,397 | 8,823 | 532 | B (npm deps + `.vite` cache) |
| `frontend` | DIR | 150.30 | 157,598,442 | 14,557 | 715 | Mixed (legacy src + `node_modules` + `dist`) |
| `backend` | DIR | 80.73 | 84,654,617 | 5,171 | 565 | Mixed (legacy src + `venv` + DBs) |
| `testing files` | DIR | 72.76 | 76,290,196 | 11 | 0 | E (Benchmark & test datasets) |
| `archive` | DIR | 44.68 | 46,848,632 | 5 | 2 | D / E (Backup ZIP + old diagnostic txt) |
| `scratch` | DIR | 27.18 | 28,497,320 | 171 | 7 | D (PPTX backups & ad-hoc scripts) |
| `objective2.db` | FILE | 15.52 | 16,277,504 | 1 | 0 | F (Runtime SQLite DB) |
| `reports` | DIR | 9.76 | 10,231,838 | 107 | 7 | C / D (Audit markdown, JSON runs, screenshots) |
| `docs` | DIR | 6.49 | 6,807,729 | 9 | 1 | A / C (Review PPTX, PDFs, `1.46 MB` `.mp4`) |
| `src` | DIR | 1.50 | 1,572,424 | 89 | 24 | **A (Essential unified UI & TS engine)** |
| `dist` | DIR | 1.34 | 1,406,565 | 5 | 1 | C (Root Vite build bundle) |
| `scripts` | DIR | 0.71 | 744,580 | 50 | 0 | **A (Verification & test scripts)** |
| `content.md` | FILE | 0.09 | 98,365 | 1 | 0 | A (Specification document) |
| `package-lock.json` | FILE | 0.09 | 91,910 | 1 | 0 | **A (npm lockfile)** |
| `test.db` | FILE | 0.05 | 53,248 | 1 | 0 | F (Pytest SQLite DB) |
| `traceiq.db` | FILE | 0.05 | 53,248 | 1 | 0 | F (Obj 1 runtime SQLite DB) |
| `public`, `.pytest_cache`, `evaluation`, `traceiq_test_project`, root configs (`README.md`, `.env.example`, `package.json`, `tsconfig*.json`, `vite.config.ts`, `.gitignore`, `.oxlintrc.json`, `.vscode`) | MIXED | 0.03 | 31,615 | 22 | 6 | A / C / D |
| **Total Workspace** | — | **1,769.73** | **1,855,701,031** | **43,688** | **3,230** | **1.728 GB** |

### 1.2 Category & Cache Breakdown

| Component / Category | Measured Size (MB) | Exact Bytes | Files | Folders | Notes |
| :--- | ---: | ---: | ---: | ---: | :--- |
| **Root `node_modules`** | 168.02 | 176,186,397 | 8,823 | 532 | Includes `7.15 MB` `.vite` cache |
| **`objective2/frontend/node_modules`** | 150.91 | 158,245,713 | 8,707 | 489 | Includes `7.07 MB` `.vite` cache |
| **`frontend/node_modules`** | 148.64 | 155,857,450 | 14,493 | 706 | Includes `11.79 MB` `.vite` cache |
| **`objective2/backend/.venv`** | 108.81 | 114,092,217 | 5,740 | 576 | Includes unused `python-pptx`, `pillow` (`_avif` `7.53 MB`), `pypdf`, `xlsxwriter` |
| **`backend/venv`** | 80.32 | 84,224,426 | 5,129 | 545 | Objective 1 Python environment |
| **All `.zip` Archives (excl. venv/node_modules)** | 516.85 | 541,953,792 | 30 | — | `testing files 2` (`399.41 MB`), `testing files` (`72.76 MB`), `archive` (`44.62 MB`), small fixtures (`0.06 MB`) |
| **All `__pycache__` / `.pyc` (entire tree)** | 77.61 | 81,378,967 | 4,988 | — | Inside venvs (`76.51 MB`, `4,920` files) + project dirs (`1.10 MB`, `68` files) |
| **All `.vite` Caches (inside `node_modules`)** | 26.01 | 27,270,858 | 63 | — | `frontend` `11.79 MB`, root `7.15 MB`, `objective2/frontend` `7.07 MB` |
| **SQLite Databases (`*.db`)** | 17.52 | 18,374,656 | 6 | — | `objective2.db` (`15.52 MB`), `objective2/backend/objective2.db` (`1.77 MB`), `backend/traceiq.db` (`0.07 MB`), `backend/test.db` (`0.05 MB`), `test.db` (`0.05 MB`), `traceiq.db` (`0.05 MB`) |
| **Frontend `dist/` Bundles (all 3)** | 3.16 | 3,312,103 | 13 | 3 | Root `dist` (`1.34 MB`), `frontend/dist` (`1.17 MB`), `objective2/frontend/dist` (`0.65 MB`) |
| **`.tsbuildinfo` Files** | 0.07 | 77,951 | 6 | — | TypeScript incremental build caches |
| **`.pytest_cache` Files** | 0.02 | 15,947 | 8 | — | Pytest runner caches |
| **`*.log` Files (excl. venv/node_modules)** | 0.00 | 0 | 0 | — | Logs currently reside outside workspace in Brain task artifacts |
| **True Source Code (excl. caches/deps/dist)** | **3.44** | **3,604,024** | **275** | — | `src` (`1.50 MB`), `scripts` (`0.71 MB`), `objective2/backend/app` (`0.40 MB`), `frontend/src` (`0.37 MB`), `objective2/frontend/src` (`0.27 MB`), `objective2/backend/tests` (`0.11 MB`), `backend/app` (`0.07 MB`), `backend/tests` (`0.02 MB`) |

### 1.3 Largest 30 Files (Workspace-Wide)

| Rank | Size (MB) | Relative Path | Category |
| :---: | ---: | :--- | :--- |
| 1 | 523.04 | `.git\objects\pack\pack-dd74d1f2ed3b77e362dbd1a624e720359628de7f.pack` | G (Git pack history) |
| 2 | 201.28 | `testing files 2\backstage-master.zip` | E (Benchmark dataset, **>100 MB GitHub limit**) |
| 3 | 119.48 | `testing files 2\ezyZip.zip` | E (Benchmark dataset, **>100 MB GitHub limit**) |
| 4 | 44.62 | `archive\legacy_backups\TraceIQ zip folder.zip` | D/E (Legacy zip backup; also in `.git` pack) |
| 5 | 37.45 | `testing files\phishing-ai-extention-main (1).zip` | E (Test dataset) |
| 6 | 28.15 | `testing files 2\nacos-develop.zip` | E (Benchmark dataset) |
| 7 | 20.41 | `node_modules\@rolldown\binding-win32-x64-msvc\rolldown-binding.win32-x64-msvc.node` | B (Native npm binary, 1 of 3 copies) |
| 8 | 19.98 | `frontend\node_modules\@rolldown\binding-win32-x64-msvc\rolldown-binding.win32-x64-msvc.node` | B (Native npm binary, 2 of 3 copies) |
| 9 | 19.91 | `objective2\frontend\node_modules\@rolldown\binding-win32-x64-msvc\rolldown-binding.win32-x64-msvc.node` | B (Native npm binary, 3 of 3 copies) |
| 10 | 15.80 | `testing files 2\apollo-master.zip` | E (Benchmark dataset) |
| 11 | 15.52 | `objective2.db` | F (Runtime SQLite DB) |
| 12 | 13.56 | `frontend\node_modules\@oxlint\binding-win32-x64-msvc\oxlint.win32-x64-msvc.node` | B (Native npm binary, 1 of 2 copies) |
| 13 | 13.20 | `node_modules\@oxlint\binding-win32-x64-msvc\oxlint.win32-x64-msvc.node` | B (Native npm binary, 2 of 2 copies) |
| 14 | 11.81 | `testing files\claude-code-main.zip` | E (Test dataset) |
| 15 | 11.27 | `testing files 2\go-zero-master.zip` | E (Benchmark dataset) |
| 16 | 11.10 | `testing files 2\istio-master.zip` | E (Benchmark dataset) |
| 17 | 10.64 | `testing files\microservices-demo-main.zip` | E (Test dataset, used by CI/regression scripts) |
| 18 | 9.06 | `frontend\node_modules\@tailwindcss\node\node_modules\lightningcss-win32-x64-msvc\lightningcss.win32-x64-msvc.node` | B (Duplicate native binary 1 of 6) |
| 19 | 9.06 | `objective2\frontend\node_modules\lightningcss-win32-x64-msvc\lightningcss.win32-x64-msvc.node` | B (Duplicate native binary 2 of 6) |
| 20 | 9.06 | `node_modules\@tailwindcss\node\node_modules\lightningcss-win32-x64-msvc\lightningcss.win32-x64-msvc.node` | B (Duplicate native binary 3 of 6) |
| 21 | 9.05 | `objective2\frontend\node_modules\vite\node_modules\lightningcss-win32-x64-msvc\lightningcss.win32-x64-msvc.node` | B (Duplicate native binary 4 of 6) |
| 22 | 9.05 | `node_modules\lightningcss-win32-x64-msvc\lightningcss.win32-x64-msvc.node` | B (Duplicate native binary 5 of 6) |
| 23 | 9.05 | `frontend\node_modules\lightningcss-win32-x64-msvc\lightningcss.win32-x64-msvc.node` | B (Duplicate native binary 6 of 6) |
| 24 | 8.72 | `node_modules\typescript\lib\typescript.js` | B (Duplicate dependency 1 of 2) |
| 25 | 8.72 | `objective2\frontend\node_modules\typescript\lib\typescript.js` | B (Duplicate dependency 2 of 2) |
| 26 | 7.69 | `testing files 2\dubbo-3.3.zip` | E (Benchmark dataset) |
| 27 | 7.53 | `objective2\backend\.venv\Lib\site-packages\PIL\_avif.cp313-win_amd64.pyd` | B (Unused Pillow binary inside `.venv`) |
| 28 | 6.38 | `testing files\microservices-demo-main - changes.zip` | E (Test dataset) |
| 29 | 5.95 | `node_modules\typescript\lib\_tsc.js` | B (TypeScript compiler bundle 1 of 2) |
| 30 | 5.95 | `objective2\frontend\node_modules\typescript\lib\_tsc.js` | B (TypeScript compiler bundle 2 of 2) |

### 1.4 Largest 30 Directories (Direct + Recursive)

Observed via PowerShell directory walk (excluding sub-trees inside `.git`, `node_modules`, and `venv`/`.venv` except immediate top package offenders):
1. `.git` (`525.89 MB`), `.git\objects` (`525.80 MB`)
2. `testing files 2` (`399.41 MB`), `testing files` (`72.76 MB`), `archive` (`44.68 MB`), `archive\legacy_backups` (`44.62 MB`)
3. `objective2` (`265.12 MB`), `objective2\frontend` (`151.91 MB`), `objective2\frontend\node_modules` (`150.91 MB`), `objective2\backend` (`112.06 MB`), `objective2\backend\.venv` (`108.81 MB`)
4. `node_modules` (`168.02 MB`), `frontend` (`150.30 MB`), `frontend\node_modules` (`148.64 MB`), `backend` (`80.73 MB`), `backend\venv` (`80.32 MB`)
5. `scratch` (`27.18 MB`), `reports` (`9.76 MB`), `docs` (`6.49 MB`), `src` (`1.50 MB`), `dist` (`1.34 MB`), `scripts` (`0.71 MB`)
6. Top duplicated dependency folders inside the three `node_modules`: `lucide-react` x3 (`~90.25 MB` combined across `30.54 + 29.93 + 29.78`), `typescript` x2 (`~46.44 MB`), `@rolldown` x3 (`~60.38 MB`), `@oxlint` x2 (`~26.77 MB`), `lightningcss` / `@tailwindcss` (`~54.3 MB` across 6 copies of `lightningcss.win32-x64-msvc.node`).

---

## 2. Phase 2 — Git Audit Findings

### 2.1 File Classification Counts (`git ls-files`, `git status`)

| Metric | Observed Count | Notes |
| :--- | :---: | :--- |
| **Tracked files (`git ls-files`)** | **458** | Includes source files, 21 large `.zip` test datasets, 34 `.pyc` files, 4 `.db` files, `frontend/.env`, and deleted-on-disk `.mp4`/`.zip` records |
| **Untracked files (`git ls-files --others --exclude-standard`)** | **262** | Includes new Phase 1.1/1.2/2 engines/tests, `scratch/`, `docs/`, `archive/`, new screenshots & reports, `test.db`, `traceiq.db` |
| **Ignored files (`git ls-files --others --ignored --exclude-standard`)** | **42,938** | `node_modules/`, `backend/venv/`, `objective2/backend/.venv/`, `dist/`, `.vite/`, `objective2/backend/.env` |
| **`.git` metadata files (not counted in working tree `ls-files`)** | **43** | Packed objects + Git refs/index |
| **`git count-objects -vH` summary** | `826` in-pack objects across `3` packs | **`525.77 MiB`** (`551.4 MB` total `.git`), `0` loose objects, `0` prune-packable garbage |

### 2.2 Large Blobs in Git History (All Blobs >= 1 MB Inspected via `git rev-list --objects --all`)

- **Files `> 100 MB` (GitHub hard push block):** **2 blobs**
  - `201.28 MB` (`211,056,520` B) — `testing files 2/backstage-master.zip` (still tracked in HEAD)
  - `119.48 MB` (`125,279,561` B) — `testing files 2/ezyZip.zip` (still tracked in HEAD)
- **Files `50 MB – 100 MB`:** **0 blobs** (`TraceIQ zip folder.zip` is `44.62 MB`, just below `50 MB`).
- **Notable `10 MB – 50 MB` blobs in Git history (`27` blobs total `>= 1 MB`):**
  - `44.62 MB` — `TraceIQ zip folder.zip` (deleted in working tree, still inside pack `dc6f3e9798`)
  - `37.45 MB` — `testing files/phishing-ai-extention-main (1).zip` (tracked)
  - `30.48 MB` & `26.40 MB` — `Screen Recording 2026-10-07 005345.mp4` & `005456.mp4` (deleted in working tree, still inside commit `009f5f0`)
  - `28.15 MB` — `testing files 2/nacos-develop.zip` (tracked)
  - `15.80 MB` — `testing files 2/apollo-master.zip` (tracked)
  - `53.14 MB` combined across **4 historical revisions of `objective2.db`** (`13.23`, `13.17`, `13.01`, `11.73` MB)
  - Remaining tracked ZIPs in `testing files/` & `testing files 2/`: `claude-code-main.zip` (`11.81 MB`), `go-zero-master.zip` (`11.27 MB`), `istio-master.zip` (`11.10 MB`), `microservices-demo-main.zip` (`10.64 MB`), `dubbo-3.3.zip` (`7.69 MB`), `microservices-demo-main - changes.zip` (`6.38 MB`), `Test2-main.zip` (`3.38 MB`), `nest-master.zip` (`2.42 MB`), `spring-cloud-alibaba-2025.1.x.zip` (`1.90 MB`), `nodejs_microservice-master.zip` (`1.27 MB`), `AI-Customer-Feedback-Analyzer-main.zip` (`1.15 MB`), plus `4` revisions of `objective2/backend/objective2.db` (`5.45 MB` total).

### 2.3 Tracked Files That Violate Best Practices

- **Environment secret/config file tracked:** `frontend/.env` (`VITE_API_BASE_URL=http://127.0.0.1:8000`) is committed in the Git index. (`objective2/backend/.env` is safely ignored.)
- **34 Python bytecode `.pyc` files tracked** inside `backend/**/__pycache__/` and `objective2/backend/**/__pycache__/`.
- **4 SQLite databases tracked:** `objective2.db`, `objective2/backend/objective2.db`, `backend/test.db`, `backend/traceiq.db`.

---

## 3. Phase 3 — Complete Asset Classification (Categories A–G)

| Category | Assets | Measured Size | Reasoning |
| :--- | :--- | ---: | :--- |
| **A. Essential Source Code & Manifests** *(Retain in Git)* | `src/` (`1.50 MB`), `scripts/` (`0.71 MB`), `objective2/backend/app/` (`0.40 MB`), `objective2/backend/tests/` (`0.11 MB`), `frontend/src/` (`0.37 MB`), `objective2/frontend/src/` (`0.27 MB`), `backend/app/` (`0.07 MB`), `backend/tests/` (`0.02 MB`), `public/`, `evaluation/`, `traceiq_test_project/`, `index.html`, `package.json`, `package-lock.json`, `requirements.txt`, `tsconfig*.json`, `vite.config.ts`, `.env.example`, `README.md`, `content.md` | **~3.7 MB** | Core application source, engines, tests, dependency manifests, and environment templates required to run and verify TraceIQ. |
| **B. Runtime Dependencies** *(Exclude from Git; reinstall via `npm` / `pip`)* | `node_modules/` (`168.02 MB`), `objective2/frontend/node_modules/` (`150.91 MB`), `frontend/node_modules/` (`148.64 MB`), `objective2/backend/.venv/` (`108.81 MB`), `backend/venv/` (`80.32 MB`) | **656.70 MB** | Platform-specific native binaries and third-party libraries fully reconstructible from `package-lock.json` and `requirements.txt`. Currently already ignored locally. |
| **C. Generated Files** *(Exclude from Git; regenerable)* | `dist/` (`1.34 MB`), `frontend/dist/` (`1.17 MB`), `objective2/frontend/dist/` (`0.65 MB`), `reports/*.json`, `reports/*.png`, `reports/TRACEIQ_*.md`, `docs/presentations/` (`6.49 MB`) | **~19.4 MB** | Vite production bundles regenerate via `npm run build`; report JSONs/screenshots regenerate via test suites. *(Note: Final audit Markdown reports in `reports/` may optionally stay tracked in Git while excluding heavy PNGs/JSONs/PPTXs/MP4s.)* |
| **D. Temporary Files & Caches** *(Removable / Exclude from Git)* | `.vite` caches (`26.01 MB`), project-local `__pycache__/` (`1.10 MB`), `.pytest_cache/` (`0.02 MB`), `*.tsbuildinfo` (`0.07 MB`), `scratch/` (`27.18 MB`), `archive/` (`44.68 MB`) | **99.06 MB** | Build/runtime bytecode caches and one-off PPTX experiments (`scratch/TraceIQ_*_backup*.pptx`, `archive/legacy_backups/TraceIQ zip folder.zip`) not used at runtime. |
| **E. Test Datasets** *(Preserve locally / external storage; Exclude from normal Git)* | `testing files 2/` (`399.41 MB`, 10 benchmark ZIPs), `testing files/` (`72.76 MB`, 11 test ZIPs), tiny synthetic test ZIPs inside `backend/` (`53 KB`) & `objective2/` (`8.3 KB`) | **472.23 MB** | `testing files/` is used by real-repo regression tests (`CurdJavaDemo.zip`, `microservices-demo-main.zip`, `startupsense-main.zip`, etc.), so **preserve on disk** or host as external release/LFS fixtures — remove from standard Git tree so pushes succeed. Tiny `<3 KB` unit fixtures (`backend/*.zip`, `objective2/*.zip`) may stay or be generated dynamically in tests. |
| **F. Runtime Databases** *(Preserve user data locally; Exclude from Git)* | `objective2.db` (`15.52 MB`), `objective2/backend/objective2.db` (`1.77 MB`), `backend/traceiq.db` (`0.07 MB`), `traceiq.db` (`0.05 MB`), `backend/test.db` (`0.05 MB`), `test.db` (`0.05 MB`) | **17.52 MB** | Mutable local SQLite stores auto-created at startup/pytest via SQLAlchemy `Base.metadata.create_all(bind=engine)`. Committing them bloats Git pack history on every run. |
| **G. Git Metadata** *(Preserve; clean unreachable bloat only with explicit approval)* | `.git/` (`525.89 MB`) | **525.89 MB** | Repository commit history. Even after `git rm --cached` on tracked ZIPs/DBs, existing historical blobs stay in `.git/objects/pack` until a user-approved history rewrite (`git filter-repo`). |

---

## 4. Phase 4 & 5 — Proposed Consolidated Root `.gitignore` & Reproducibility Check

### 4.1 `.gitignore` Gaps Found
- Existing root [.gitignore](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/.gitignore) lacks ignore rules for: SQLite `*.db` / `*.sqlite*`, `.vite/`, `*.tsbuildinfo`, `testing files/`, `testing files 2/`, `scratch/`, `archive/`, large binary archives/media (`*.zip` except needed tiny fixtures, `*.mp4`, `*.pptx`, `*.pdf`), and `reports/` generated PNGs/JSONs.
- Because `*.pyc`, `objective2.db`, `frontend/.env`, and all `21` ZIPs in `testing files/` & `testing files 2/` are **already tracked**, updating `.gitignore` alone will not untrack them until explicitly staged out of the Git index (`git rm --cached`).

### 4.2 Proposed Consolidated Root `.gitignore` (Recommended — Not Yet Applied)

```gitignore
# Dependencies
node_modules/
.venv/
venv/
ENV/
env/

# Build outputs & bundler caches
dist/
dist-ssr/
build/
.vite/
*.tsbuildinfo
*.local

# Python caches & test artifacts
__pycache__/
*.py[cod]
*$py.class
.pytest_cache/
.coverage
htmlcov/

# Logs & temporary scratch / archives
logs/
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
*.crdownload
quarantine/
scratch/
archive/

# Runtime & test SQLite databases
*.db
*.sqlite
*.sqlite3

# Environment secrets (preserve templates)
.env
.env.*
!.env.example
!objective2/backend/.env.example

# Benchmark ZIP datasets & large media binaries
testing files/
testing files 2/
docs/presentations/*.mp4
docs/presentations/*.pptx
*.mp4
*.mkv

# Generated test screenshots & raw report captures (keep markdown reports)
reports/*.png
reports/**/*.png
reports/*-tests.json
reports/*_results.json

# IDE / OS metadata
.vscode/*
!.vscode/extensions.json
!.vscode/settings.json
.idea/
.DS_Store
```

### 4.3 Reproducibility Audit (Fresh Developer Clone)

Checked all package manifests and documentation against actual source imports and installed `.venv` libraries:

| Stack | Manifest Status | Verified Gaps to Fix Before Fresh-Clone Release |
| :--- | :--- | :--- |
| **Root UI (`5173`)** | [package.json](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/package.json) + [package-lock.json](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/package-lock.json) | Complete & deterministic (`npm ci` installs cleanly). |
| **Obj 2 UI (`5174`)** | [objective2/frontend/package.json](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/frontend/package.json) + `package-lock.json` | Complete & deterministic (`npm --prefix objective2/frontend ci`). |
| **Legacy UI (`5175`)** | [frontend/package.json](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/frontend/package.json) + `package-lock.json` | Complete (`npm --prefix frontend ci`); also provide `frontend/.env.example` (`VITE_API_BASE_URL=http://127.0.0.1:8000`) when untracking `frontend/.env`. |
| **Obj 2 Backend (`8001`)** | [objective2/backend/requirements.txt](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/requirements.txt) | **Incomplete:** Missing `python-multipart>=0.0.9` (required by FastAPI `UploadFile` on `/api/v1/codebase/upload`). Also note `.venv` currently holds unused `python-pptx`, `pillow`, `pypdf`, `xlsxwriter`, `lxml` (`~20+ MB`) from presentation scripts. |
| **Obj 1 Backend (`8000`)** | [backend/requirements.txt](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/backend/requirements.txt) | **Minor test gap:** Missing `requests` (imported by [backend/tests/test_extractor.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/backend/tests/test_extractor.py#L93)). |
| **Environment Templates** | [.env.example](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/.env.example), [objective2/backend/.env.example](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/.env.example) | Both templates present; add startup instructions referencing [TRACEIQ_DEVELOPMENT_STARTUP_GUIDE.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/reports/TRACEIQ_DEVELOPMENT_STARTUP_GUIDE.md) to root `README.md` (root `README.md` currently contains the default Vite template text). |

---

## 5. Safe Exclusion Candidates & Estimated Reducible Space (Measured)

| Scope | Items Included | Measured Reduction | Tradeoff / Prerequisite |
| :--- | :--- | ---: | :--- |
| **1. GitHub Remote Push Size** *(Unindex bloat via `git rm --cached`)* | Untrack `testing files 2/`, `testing files/`, `objective2.db`, `objective2/backend/objective2.db`, `backend/test.db`, `backend/traceiq.db`, `34` `.pyc` files, `frontend/.env` | **~489.6 MB** out of HEAD tree *(future commits)* | **Critical caveat:** Historical blobs (`201.28 MB` `backstage-master.zip`, `119.48 MB` `ezyZip.zip`, `44.62 MB` zip, `56.88 MB` MP4s) remain in `.git/objects/pack` (`525.89 MB`) unless Git history is explicitly rewritten with `git filter-repo` (requires user approval). |
| **2. History Rewrite (`git filter-repo`, Optional)** | Strip `testing files 2/`, `testing files/`, `*.mp4`, `TraceIQ zip folder.zip`, `*.db`, `__pycache__/` from all commits | **~510–520 MB** off `.git/` (from `525.89 MB` -> **~5–15 MB**) | Makes the entire Git repository pushable to GitHub cleanly (`< 100 MB` limit satisfied, fast clone). |
| **3. Safe Local Disk Cache & Scratch Cleanup** *(Zero functional loss)* | `scratch/` (`27.18 MB`), `archive/` (`44.68 MB` — already in Git history), `.vite/` caches (`26.01 MB`), project `__pycache__/` (`1.10 MB`), `.pytest_cache/` (`0.02 MB`), `*.tsbuildinfo` (`0.07 MB`), `dist/` (`3.16 MB`) | **~102.2 MB** locally (or `57.5 MB` keeping `archive/`) | Fully regenerable caches (`dist`, `.vite`, `__pycache__`) and obsolete scratch/backup files. |
| **4. Redundant Legacy Environments** *(Only if not running Objective 1 `5175`/`8000` or standalone `5174`)* | `frontend/node_modules` (`148.64 MB`), `objective2/frontend/node_modules` (`150.91 MB`), `backend/venv` (`80.32 MB`), plus trimming unused presentation libs from `objective2/backend/.venv` | Up to **~379.9 MB** locally *(reinstallable via `npm ci` / `pip install`)* | Disables local serving of `5174`, `5175`, `8000` until reinstalled. Do **not** remove while those standalone servers are in use. |
| **5. Combined Target After History Cleanup + Git Exclusion (Clean Clone Footprint)** | Essential source (`3.44 MB`) + manifests + markdown docs + required `8001` `.venv` (`~85 MB`) + `5173` `node_modules` (`168 MB`) + `.git` (`~10 MB`) | **From `1,769.73 MB` (`1.728 GB`) down to `~270 MB`** (clean clone w/ unified deps) — **~1.50 GB (`84.7%`) reduction**, and Git repo upload **`< 15 MB`**! | Preserves 100% of Unified TraceIQ functionality while making GitHub push & fresh clone fast. |

---

## 6. Recommended Next Action Plan (Awaiting User Approval)

1. Update root `.gitignore` with the consolidated rules in §4.2.
2. Fix [objective2/backend/requirements.txt](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/requirements.txt) (add `python-multipart`) and [backend/requirements.txt](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/backend/requirements.txt) (add `requests`), and add `frontend/.env.example`.
3. Remove tracked caches/databases/ZIPs/secrets from the Git index (`git rm --cached`) without deleting needed local test datasets (`testing files/`).
4. With explicit user confirmation on destructive history rewrite, run `git filter-repo` (or BFG) in a separate approved step to purge the `201.28 MB` and `119.48 MB` blobs from `.git` history so GitHub accepts pushes.
