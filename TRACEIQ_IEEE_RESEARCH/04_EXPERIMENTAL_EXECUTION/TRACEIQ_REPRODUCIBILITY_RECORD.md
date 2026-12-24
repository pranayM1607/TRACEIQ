# TRACEIQ — Reproducibility Record

**Purpose:** Pin exact hardware, operating system, software runtimes, package dependencies, Git revision state, external archive byte sizes, and non-destructive execution steps required to reproduce `E1`–`E4` deterministically.

---

## 1. Repository & Git Baseline

| Attribute | Exact Verified Value |
| :--- | :--- |
| **Canonical Source Workspace** | `C:\Users\<username>\TRACEIQ` |
| **Branch / HEAD Commit** | `main` @ `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3` |
| **Remote** | `origin` (`https://github.com/pranayM1607/trace-iq.git`) |
| **Isolated Runtime Workspace** | `%TEMP%\traceiq-live-runtime` (mirrors live workspace + external `node_modules` & `.venv` without bloating Desktop repo) |
| **Live Daemon Ports** | FastAPI Objective 2 backend on `127.0.0.1:8001`; Vite frontend on `127.0.0.1:5173` |
| **Authoring Constraint** | All IEEE research artifacts reside exclusively under `TRACEIQ_IEEE_RESEARCH\`; zero source, config, or existing documentation files modified during research preparation. |

---

## 2. Host Hardware & Runtime Toolchain

| Component | Verified Value |
| :--- | :--- |
| **Operating System** | Microsoft Windows 11 Home Single Language (Build `26300`, 64-bit) |
| **Processor** | 13th Gen Intel(R) Core(TM) i5-1335U (`10` physical cores, `12` logical processors) |
| **System Memory** | `15.69 GB` RAM |
| **Node.js Runtime** | `v26.7.0` |
| **Python Runtime** | `Python 3.13.15` (`%TEMP%\traceiq-live-runtime\objective2\backend\.venv\Scripts\python.exe`) |
| **Native Language Compilers** | `javac` / JDK present on Windows host; `.NET SDK` and `Go SDK` **absent** on host (explicitly recorded as external validation limitation) |

---

## 3. Exact Package & Dependency Manifests

### 3.1 Node.js (`package.json`)

- **Application Dependencies:** `@dagrejs/dagre ^3.1.1`, `@xyflow/react ^12.11.3`, `clsx ^2.1.1`, `docx ^9.19.0`, `jspdf ^4.2.1`, `jspdf-autotable ^5.0.9`, `jszip ^3.10.1`, `lucide-react ^1.33.0`, `react ^19.2.8`, `react-dom ^19.2.8`, `tailwind-merge ^3.6.0`.
- **Dev / Test Dependencies:** `@tailwindcss/vite ^4.3.3`, `@types/dagre ^0.7.54`, `@types/jszip ^3.4.0`, `@types/node ^24.13.3`, `@types/react ^19.2.18`, `@types/react-dom ^19.2.4`, `@vitejs/plugin-react ^6.1.0`, `oxlint ^1.79.0`, `puppeteer-core ^25.11.0`, `tailwindcss ^4.3.3`, `typescript ~6.0.2`, `vite ^8.2.2`.

### 3.2 Python Objective 2 Backend (`pip list`)

`fastapi 0.141.1`, `uvicorn 0.52.4`, `pydantic 2.13.5`, `pydantic_core 2.46.5`, `networkx 3.6.1`, `SQLAlchemy 2.0.52`, `pytest 9.1.1`, `httpx 0.28.1`, `anyio 4.15.1`, `starlette 1.6.0`, `PyYAML 6.0.3`, `requests 2.34.2`, `python-multipart 0.0.32`, `annotated-doc 0.0.5`, `annotated-types 0.8.0`, `certifi 2026.7.22`, `charset-normalizer 3.5.1`, `click 8.5.0`, `colorama 0.4.6`, `greenlet 3.5.5`, `h11 0.16.0`, `httpcore 1.0.9`, `idna 3.19`, `iniconfig 2.3.0`, `lxml 6.1.3`, `packaging 26.3`, `pillow 12.3.0`, `pip 26.2.1`, `pluggy 1.6.0`, `Pygments 2.21.0`, `pypdf 6.19.0`, `python-pptx 1.0.2`, `typing_extensions 4.16.0`, `typing-inspection 0.4.4`, `urllib3 2.7.0`, `xlsxwriter 3.2.9`.

---

## 4. Benchmark ZIP Archive Byte Counts

Stored outside the Git repository under `C:\TRACEIQ-External-Testing-Resources\`:

| Archive File | Folder | Size (Bytes) | Experiment Role |
| :--- | :--- | ---: | :--- |
| `CurdJavaDemo.zip` | `testing files` | 29,345 | E1, E3, E4 (Java / Spring Boot) |
| `startupsense-main.zip` | `testing files` | 137,889 | E1 Parity / Risk, E4 (`startupsense`) |
| `AI-Customer-Feedback-Analyzer-main.zip` | `testing files` | 1,201,688 | E1 Accuracy (`AI-Feedback`) |
| `nodejs_microservice-master.zip` | `testing files` | 1,331,052 | E1 Accuracy, E3 (`nodejs_microservice`) |
| `Test2-main.zip` | `testing files` | 3,544,721 | E2 Source-First Unseen Accuracy |
| `microservices-demo-main.zip` | `testing files` | 11,153,620 | E1 Parity / Risk, E3, E4 |
| `claude-code-main.zip` | `testing files` | 12,387,418 | E3 Scaling (`1,234` files) |
| `kit-master.zip` | `testing files 2` | 338,470 | E3 Scaling (`go-kit`, Go `288` files) |
| `spring-cloud-alibaba-2025.1.x.zip` | `testing files 2` | 1,991,657 | E3 Scaling (Java `841` files) |
| `nest-master.zip` | `testing files 2` | 2,537,748 | E3 Scaling (TypeScript `2,461` files) |

---

## 5. Exact Replay Commands

```powershell
# 1. Start isolated live runtime & daemons (from Desktop TRACEIQ root)
powershell -ExecutionPolicy Bypass -File scripts/start-traceiq.ps1

# 2. Backend Pytest Suite (E1-PY)
$rt = Join-Path $env:TEMP 'traceiq-live-runtime'
& "$rt\objective2\backend\.venv\Scripts\python.exe" -m pytest "$rt\objective2\backend\tests" -v --tb=short

# 3. TypeScript Build, Bundle & Lint (E1-BUILD)
Push-Location $rt
npx tsc -b
npm run build
npx oxlint src/engine/unifiedRiskEngine.ts src/engine/objective2AnalysisEngine.ts scripts/evaluate_accuracy.ts

# 4. E1 Verification & Accuracy Suites
npx tsx scripts/test-cross-engine-parity.ts
npx tsx scripts/test-phase6-metrics.ts
npx tsx scripts/test-phase5-simulation.ts
npx tsx scripts/test-phase2-unified-risk.ts
npx tsx scripts/test-phase2-springboot.ts
npx tsx scripts/test-phase3-execution-flow.ts
npx tsx scripts/test-phase7-csharp.ts
npx tsx scripts/test-phase8-go.ts
npx tsx scripts/test-phase8-celery.ts
npx tsx scripts/test-phase8-java-overloads.ts
npx tsx scripts/evaluate_accuracy.ts
Pop-Location
```

Raw JSON outputs from `E1`–`E4` are preserved verbatim under [TRACEIQ_RAW_RESULTS](TRACEIQ_RAW_RESULTS) and architectural output snapshots under [TRACEIQ_EXPERIMENTAL_OUTPUTS](TRACEIQ_EXPERIMENTAL_OUTPUTS).
