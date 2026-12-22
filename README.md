# TRACEIQ

### Architecture Intelligence Platform

*Understand your software architecture. Discover hidden dependencies. Analyze structural risks. Predict the impact of change.*

[![Languages](https://img.shields.io/badge/Languages-Java%20%7C%20Python%20%7C%20TS%20%7C%20C%23%20%7C%20Go-2563EB)](#supported-programming-languages)
[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%7C%20TypeScript%20%7C%20Vite-0EA5E9)](#technology-stack)
[![Backend](https://img.shields.io/badge/Backend-FastAPI%20%7C%20NetworkX%20%7C%20SQLite-059669)](#technology-stack)
[![Reporting](https://img.shields.io/badge/Reports-PDF%20%7C%20DOCX%20%7C%20JSON-7C3AED)](#key-features)

TRACEIQ is a local-first static software architecture intelligence platform that reconstructs system topology directly from source archives (`.zip`) or architecture blueprints (`.json`), separates real dependencies from structural containment and route exposure, evaluates topological risk and Single Points of Failure (SPOFs), simulates hypothetical architecture edits in isolation, and generates evidence-backed engineering reports.

For complete mathematical derivations, algorithms, invariants, worked numerical walkthroughs, and internal module specifications, see the 24-chapter technical manual in **[`content.md`](content.md)**.

---

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [How TRACEIQ Works](#how-traceiq-works)
- [Supported Programming Languages](#supported-programming-languages)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Decision Center](#decision-center)
- [Installation and Setup](#installation-and-setup)
- [Accessing TRACEIQ](#accessing-traceiq)
- [Example Workflow](#example-workflow)
- [Project Structure](#project-structure)
- [Testing and Validation](#testing-and-validation)
- [Limitations](#limitations)
- [Documentation](#documentation)
- [Future Scope](#future-scope)
- [License and Contributions](#license-and-contributions)

---

## Overview

Modern multi-service repositories obscure how modules, controllers, injected services, datastores, message queues, and external APIs actually wire together. Hand-authored architecture diagrams drift out of date, while text search treats comments and executable calls identically.

TRACEIQ solves this by running **deterministic static source analysis** across uploaded codebases, building a canonical intermediate representation (`ArchitectureModel`), and evaluating the resulting directed dependency graph with identical mathematical rules in both the TypeScript client and Python NetworkX backend.

- **Deterministic Reconstruction & Scoring:** All entity discovery, relationship extraction, graph projections, centrality calculations, SPOF detection, 7-dimension structural risk scoring (`phase2-unified-7dim-v1`), blast-radius traversal, and sequential change simulation are deterministic and code-driven.
- **Grounded AI Explanations:** An optional AI Copilot summarizes and explains the backend's NetworkX-verified metrics without performing architecture reconstruction itself.
- **Static Analysis vs. Runtime Monitoring:** TRACEIQ performs **static** inspection of source files, build manifests, and configuration files without executing uploaded code, attaching to live APM agents, or observing production traffic.

---

## Key Features

| Capability | Summary |
| :--- | :--- |
| **Multi-Language Architecture Reconstruction** | Extracts services, controllers, repositories, entities, databases, queues, APIs, and typed edges across Java/Spring Boot, Python, TypeScript/JS, C#/ASP.NET Core, and Go. |
| **Interactive Dependency Graph** | Scale-aware semantic-lane layout (`@xyflow/react` + `@dagrejs/dagre`) with node/edge filtering, search, execution overlays, and a resizable right-side details inspector. |
| **Component & Relationship Classification** | Separates operational runtime infrastructure (`RUNTIME_SERVICE`, `DATASTORE`, `EXTERNAL_SYSTEM`) from non-runtime artifacts (`API_ENDPOINT`, `DATA_MODEL_DTO`, configs) and tags links `CONFIRMED`, `INFERRED`, or `UNRESOLVED`. |
| **Execution Flow Reconstruction** | Traces static end-to-end paths (`Trace Execution Path`) from entry endpoints through services, conditionals, datastores, external HTTP calls, and async queues/goroutines with cycle guards. |
| **Structural Metrics & Complexity** | Computes simple directed density, `cycle_rank` (`E_undir - V + P`), `average_total_degree`, `average_out_degree`, Brandes betweenness centrality, PageRank, and dependency depth using a unified `ROUND_HALF_UP` contract. |
| **7-Dimension Risk Assessment** | Evaluates `coupling`, `criticality`, `spof`, `cycles`, `external_exposure`, `depth_propagation`, and `broken_fragile` into a `0.0–100.0` system score plus per-component local risk attribution. |
| **Single Point of Failure Detection** | Runs counterfactual graph removal (`G_dep \ {v}`) and shared-sink analysis on operational candidates to isolate bottlenecks whose loss severs upstream-to-downstream paths. |
| **Blast Radius Analysis** | Traverses the transposed dependency graph (`G_dep^T`) to identify every direct and transitive upstream caller impacted by component changes or failures. |
| **Sequential Change Simulation** | Applies ordered hypothetical mutations (`M_0 -> M_1 -> ... -> M_n`) on deep-cloned models in memory, outputting a `modeled_risk_ledger` and separate `CallerBreakageExposure` without altering source files. |
| **Source-Level Evidence & Redaction** | Links every node, edge, risk finding, and execution step to 1-indexed file paths, line ranges, and redacted snippets (`[REDACTED]` masking for configuration credentials). |
| **AI Copilot** | Streams architecture Q&A over SSE with client abort cancellation, heartbeats, SHA-256 cached NetworkX grounding, prompt-injection fencing, and Groq -> Gemini provider failover. |
| **Four-Section Decision Center** | Streamlined persistent-sidebar workspace organizing engineering workflows into **Overview**, **Architecture**, **Risk & Decisions**, and **Evidence**. |
| **PDF, DOCX & JSON Report Exports** | Produces a unified 13-section audit report (`traceiq-report-v1.0`) with embedded topology diagrams across interactive preview, PDF, Word DOCX, and JSON. |

---

## How TRACEIQ Works

```mermaid
flowchart TD
    A["1. Repository Upload (.zip / Blueprint .json)"] --> B["2. File Discovery & 100% Inventory"]
    B --> C["3. Language Detection & Secret Redaction"]
    C --> D["4. Multi-Language Static Source Analysis"]
    D --> E["5. Component Extraction & Role Classification"]
    E --> F["6. Dependency Reconstruction & Identity Merging"]
    F --> G["7. Semantic Graph Construction (G_dep vs CONTAINS / EXPOSES)"]
    G --> H["8. Structural Metrics, Centrality & Execution Flows"]
    H --> I["9. 7-Dim Structural Risk & Counterfactual SPOF Analysis"]
    I --> J["10. Transposed Blast Radius (G_dep^T)"]
    J --> K["11. Isolated Sequential Change Simulation"]
    K --> L["12. Source-Line Evidence & Confidence Tagging"]
    L --> M["13. Report Generation (Preview / PDF / DOCX / JSON)"]
```

All physical files in a `.zip` upload remain accounted for in the Level-1 `CodebaseInventory`, while Level-2 reconstruction isolates meaningful architectural components and projects dependency interactions (`G_dep`) separately from structural containment (`CONTAINS`) and route exposure (`EXPOSES`). See [Chapter 6 of `content.md`](content.md#chapter-6--end-to-end-processing-pipeline) for stage-by-stage details.

---

## Supported Programming Languages

| Language | Supported Static Analysis |
| :--- | :--- |
| **Java / Spring Boot** | Maven multi-module `pom.xml`, `@RestController` / `@Controller` endpoints, `@Service` / `@Component` / `@Repository` / `@Configuration` / `@Bean`, constructor/field/setter/Lombok DI, JPA `@Entity`, `@FeignClient`, `RestTemplate` / `WebClient`, Kafka producers/listeners, JLS overload/varargs resolution, and execution flows |
| **Python** | Modules, classes, absolute/relative imports, `__init__.py` re-exports, FastAPI/Flask route handlers, SQLAlchemy models, and Celery producer-to-queue (`PUBLISHES`) / queue-to-worker (`SUBSCRIBES`) dependency tracing |
| **TypeScript / JavaScript** | ES/CommonJS imports, directory barrel re-exports (`index.ts`), Express/NestJS routes and constructor DI, React JSX component usage, and static execution flows |
| **C# / .NET / ASP.NET Core** | `.sln`/`.csproj` references, DI service registrations (`AddScoped`/`AddTransient`/`AddSingleton`), `[ApiController]` & Minimal API routes, middleware pipeline, Entity Framework Core `DbContext`/`DbSet`, `HttpClient`, and MassTransit/MediatR patterns |
| **Go** | `go.mod`/`go.work`, structs, implicit interface satisfaction, `net/http` / Gin / Echo handlers and middleware, GORM and `database/sql` persistence, literal messaging topics, channels, and goroutines (`go` dispatch) |

> **Note:** Language and framework recognition is implemented via deterministic static source parsers (`src/engine/`), without executing uploaded code or invoking external compilers. Reflection, runtime proxies, dynamic imports, and unsupported frameworks may leave edges marked `INFERRED` or `UNRESOLVED`.

---

## Technology Stack

| Layer | Technologies Used in Repository |
| :--- | :--- |
| **Frontend** | React (`^19.2.8`), TypeScript (`~6.0.2`), Vite (`^8.2.2`), Tailwind CSS (`^4.3.3`), Lucide React (`^1.33.0`) |
| **Backend** | FastAPI (`>=0.110.0`), Uvicorn (`>=0.28.0`), Pydantic (`>=2.6.0`) |
| **Architecture Analysis** | Custom TypeScript static analyzers (`src/engine/`), `JSZip` (`^3.10.1`), Python `zipfile` |
| **Graph Processing** | `@xyflow/react` (`^12.11.3`), `@dagrejs/dagre` (`^3.1.1`), Python `NetworkX` (`>=3.2.1`) |
| **Database** | SQLite (`objective2.db`) via SQLAlchemy (`>=2.0.28`), plus browser `localStorage` report history snapshots |
| **AI Integration** | Groq Cloud primary (`openai/gpt-oss-120b` default; overridable in `.env`) + Google Gemini backup (`gemini-2.5-flash`) with SSE heartbeats, multi-key cooldown failover, and SHA-256 context caching |
| **Reporting** | `jsPDF` (`^4.2.1`), `jspdf-autotable` (`^5.0.9`), `docx` (`^9.19.0`), HTML5 Canvas PNG renderer |
| **Testing & Quality** | `pytest` (`>=8.1.0`), `httpx` (`>=0.27.0`), `tsx` verification scripts, `puppeteer-core` (`^25.11.0`), `oxlint` (`^1.79.0`) |

---

## System Architecture

```mermaid
flowchart LR
    UI["User Interface (Sidebar, Pages, 4-Pillar Decision Center, Copilot Drawer)"] --> Client["Frontend Application (React + TypeScript on :5173)"]
    Client --> Recon["Architecture Analysis Engine (Codebase / Blueprint / 5 Language Parsers)"]
    Recon --> Graph["Dependency & Graph Analysis (G_dep Projection, Centrality, SPOF, Flows)"]
    Graph --> RiskSim["Risk & Simulation Engines (7-Dim Risk, Blast Radius, M_0..M_n Sandbox)"]
    RiskSim --> Evidence["Evidence & Reporting (Line Citations, Redaction, PDF / DOCX / JSON)"]

    Client -->|"/api Proxy"| API["FastAPI Backend (:8001)"]
    API --> PyEngine["Python AnalysisPipeline & SimulationService (NetworkX + Decimal)"]
    PyEngine --> DB[("SQLite (objective2.db)")]
    API --> Copilot["AI Assistant Service (SHA-256 Cache + SSE Failover: Groq -> Gemini)"]
    Copilot --> PyEngine
```

- **Browser Workspace (`src/`):** Uses a streamlined left-sidebar navigation layout (without a horizontal top header bar) and runs full static reconstruction, graph rendering, execution path tracing, simulation, and report export directly in the browser.
- **FastAPI Backend (`objective2/backend/`):** Mirrors the client graph, SPOF, risk, and simulation formulas in Python using `NetworkX` and `Decimal` (`ROUND_HALF_UP`), persists projects and runs to SQLite, and powers the SSE-streamed AI Copilot.

---

## Decision Center

The workspace sidebar organizes engineering review into four consolidated Decision Center sections:

| Section | Purpose & Available Actions |
| :--- | :--- |
| **1. Overview** | Inspect high-level system status, component/relationship counts, overall 7-dimension structural risk score, top topological bottlenecks, and summary findings. |
| **2. Architecture** | Explore the interactive semantic-lane dependency graph, resize the right-side details inspector, trace static execution paths (`Trace Execution Path`), inspect topology layers, and browse filtered dependencies. |
| **3. Risk & Decisions** | Review ranked risk priorities, inspect detailed 7-dimension findings, trace 3-step upstream change propagation, run non-destructive sequential simulations in the Change Simulator, compare remediation projections, and inspect per-service dossiers. |
| **4. Evidence** | Verify line-numbered source citations with credential redaction, filter relationships by classification (`CONFIRMED`, `INFERRED`, `UNRESOLVED`), and audit execution and risk traceability. |

---

## Installation and Setup

### Prerequisites

- **OS / Shell:** Windows PowerShell 5.1+ (unified launcher is a `.ps1` script)
- **Node.js & `npm`:** Installed on `PATH` (verified with Node `v26.7.0` on the documented host)
- **Python:** Python `3.13` recommended (matched by [`scripts/start-traceiq.ps1`](scripts/start-traceiq.ps1); falls back to `python` on `PATH` if `3.13` is absent)
- **Database:** No manual database setup required; SQLite (`objective2.db`) is created automatically via SQLAlchemy inside `objective2/backend/`.

### Environment Configuration (Optional — For AI Copilot)

Core static architecture reconstruction, graph analysis, risk scoring, blast radius, change simulation, and report exports run **without** external LLM keys. To enable live AI Copilot responses:

1. Copy [`objective2/backend/.env.example`](objective2/backend/.env.example) (or root [`.env.example`](.env.example)) to `objective2/backend/.env`.
2. Provide your credentials and an admin token:
   ```env
   PRIMARY_AI_PROVIDER=groq
   GROQ_API_KEY=
   GEMINI_API_KEY=
   TRACEIQ_ADMIN_TOKEN=your-strong-admin-token-here
   ```

### Startup Command

Run the unified launcher from the repository root:

```powershell
.\scripts\start-traceiq.ps1
```

Or via npm:

```powershell
npm start
```

**What the launcher does automatically:**
1. Stops any existing listeners on ports `5173` and `8001`.
2. Syncs repository source files into an isolated `%TEMP%\traceiq-live-runtime` directory so `node_modules` and Python `.venv` dependencies do not bloat the main project folder.
3. Restores/verifies Node dependencies (`npm ci`) and Python dependencies (`objective2/backend/requirements.txt` inside `.venv`) if missing or lockfile-stale.
4. Launches the FastAPI backend (`127.0.0.1:8001`) and Vite frontend (`127.0.0.1:5173`), polling `/api/v1/health` and the frontend until ready.

**Verified optional launcher flags (`scripts/start-traceiq.ps1`):**
- `.\scripts\start-traceiq.ps1 -PrepareOnly` — syncs files and validates/installs dependencies in `%TEMP%\traceiq-live-runtime` without starting servers.
- `.\scripts\start-traceiq.ps1 -RefreshDependencies` — forces a fresh `npm ci` and Python `.venv` rebuild.
- `.\scripts\start-traceiq.ps1 -Stop` (or `npm stop`) — stops active listeners on ports `5173` and `8001`.

---

## Accessing TRACEIQ

| Service | Local URL |
| :--- | :--- |
| **Unified Frontend UI** | `http://127.0.0.1:5173` |
| **Objective 2 Backend API** | `http://127.0.0.1:8001` |
| **Backend Health Endpoint** | `http://127.0.0.1:8001/api/v1/health` |
| **FastAPI Interactive API Docs** | `http://127.0.0.1:8001/docs` |

Vite automatically proxies `/api` requests from port `5173` to `http://127.0.0.1:8001` (configured in [`vite.config.ts`](vite.config.ts)).

---

## Example Workflow

1. **Start TRACEIQ** using `.\scripts\start-traceiq.ps1` and open `http://127.0.0.1:5173`.
2. **Upload a Repository ZIP** (or a Blueprint JSON / built-in sample) in **Analyze**.
3. **Run Analysis** to generate the Level-1 file inventory and Level-2 reconstructed `ArchitectureModel`.
4. **Explore the Architecture Graph** organized by semantic lanes and inspect node/edge details in the resizable inspector.
5. **Inspect Dependencies & Execution Paths** using **Trace Execution Path** on entry endpoints or controllers.
6. **Review Structural Risks & SPOFs** across the 7-dimension risk breakdown and counterfactual SPOF list.
7. **Analyze Blast Radius** in **Impact Analysis** or **Change Propagation** to see upstream callers along `G_dep^T`.
8. **Run a Change Simulation** in **Change Simulator** to test adding/removing components or edges safely on cloned models (`modeled_risk_ledger`).
9. **Examine Source Evidence** in **Evidence** to verify file paths, 1-indexed line ranges, and classification confidence.
10. **Export a Report** from **Reports** in **PDF**, **DOCX**, or **JSON** format.

---

## Project Structure

```text
TRACEIQ/
├── src/                        # Unified React + TypeScript application
│   ├── components/             # Layout (Sidebar), Graph, Decision Center, Copilot, Pages, Modals
│   ├── engine/                 # Static analyzers (Java, Python, TS, C#, Go), Graph, Risk, Flow, Simulator
│   ├── reporting/              # Unified 13-section builder + Canvas PNG, PDF, DOCX & JSON exporters
│   ├── services/               # Backend API client, SSE assistant stream client, fast-path filters
│   ├── types/                  # Canonical ArchitectureModel & IR TypeScript types
│   └── utils/                  # Resizable inspector math and credential/secret redactor
├── objective2/
│   ├── backend/                # FastAPI (:8001), NetworkX graph/SPOF/risk/sim services, SQLite DB & tests
│   └── frontend/               # Standalone Objective 2 UI kept for archival/test reference
├── backend/                    # Legacy Objective 1 FastAPI prototype and tests
├── scripts/                    # Unified launcher (start-traceiq.ps1), parity, regression & E2E suites
├── tests/fixtures/             # Synthetic C# and Go static test fixtures
├── evaluation/ground_truth/    # Internal accuracy evaluation ground-truth JSON specifications
├── reports/                    # Completion audit reports, benchmark JSONs & captured verification PNGs
├── content.md                  # Complete 24-chapter technical reference & F-01..F-20 formula manual
├── package.json                # Frontend dependencies, Vite/TypeScript scripts, launcher shortcuts
├── package-lock.json           # Locked Node dependency manifest
├── vite.config.ts              # Vite configuration and /api -> :8001 proxy
├── tsconfig.json               # Root TypeScript project references
└── .env.example                # Environment variable template for AI Copilot providers
```

---

## Testing and Validation

The repository includes verification suites across `scripts/` (executed via `npx tsx`) and `objective2/backend/tests/` (executed via `pytest`):

- **Build & Static Lint:** `tsc -b && vite build` and `oxlint`.
- **Backend API, Graph, Risk & Assistant Suites (`objective2/backend/tests/`):** `pytest` coverage for graph projections, complexity metrics, `ROUND_HALF_UP` boundaries, counterfactual SPOFs, simulation endpoints, ZIP upload hardening, SHA-256 assistant context caching, multi-key failover, and SSE disconnect handling.
- **Language Analyzer & Execution Flow Suites (`scripts/`):** Focused tests for Java/Spring Boot (`test_phase2_java.ts`, `test-phase2-springboot.ts`, `test-phase8-java-overloads.ts`), Python & Celery (`test_phase3_python.ts`, `test-phase8-celery.ts`), TypeScript (`test_phase4_ts.ts`), C# (`test-phase7-csharp.ts`), Go (`test-phase8-go.ts`), and static execution flow tracing (`test-phase3-execution-flow.ts`).
- **Cross-Engine Parity & Simulation (`scripts/`):** `test-cross-engine-parity.ts` and `test-phase5-simulation.ts` comparing TypeScript and Python engines across shared test cases and rounding boundaries.
- **UI, Regression & Reporting E2E (`scripts/`):** Browser and exporter validation across `run_phase5_regression_tests.ts`, `test-phase4-resizable-inspector.ts`, `test-phase5-decision-center.ts`, `test-phase6-reporting.ts`, and `test-final-refinement.ts`.
- **Offline Evaluation Runner (`scripts/evaluate_accuracy.ts`):** Evaluates internal ground-truth specifications in `evaluation/ground_truth/` (explicitly flagged as internal, not independent benchmarks).

> **Compiler Validation Disclosure:** Native `.NET SDK` compilation/testing for C# and native `Go SDK` compilation/testing for Go were **not** completed on the documented host because those SDKs were unavailable; verification for C# and Go relies on static analyzer fixture suites and pipeline tests rather than native compiler execution.

---

## Limitations

- **Static-Only Visibility:** Runtime reflection, dynamic dependency injection containers, dynamic URL strings, encrypted configurations, and runtime traffic intensity cannot be resolved statically.
- **Framework Variation:** Custom annotations, non-standard wrappers, or unsupported language ecosystems (files outside Java, Python, TS/JS, C#, Go receive Level-1 inventory cataloging only) may result in partial extraction.
- **No Runtime Telemetry Fusion:** SPOF flags and risk scores reflect topological structure, not live replica counts, autoscaling policies, or production QPS.
- **Native Compiler Absence:** C# and Go analyzers were validated statically against fixtures rather than cross-checked against `dotnet` or `go` builds on the documented host.
- **Diagram Export Cap:** Exported Canvas topology diagrams in reports cap visual rendering at `45` nodes for readability and omit Canvas rendering in headless Node environments without DOM Canvas support.

---

## Documentation

- **[`content.md`](content.md)** — Complete 24-chapter technical manual covering system architecture, multi-language AST-like extraction, component classification, directed/undirected graph projections, Brandes centrality, PageRank, `cycle_rank`, all 7 Unified Risk Engine formulas (`phase2-unified-7dim-v1`), counterfactual SPOFs, `G_dep^T` blast radius, sequential simulation (`modeled_risk_ledger`), `ROUND_HALF_UP` parity, AI Copilot internals, 13-section reporting, SQLite schema, and a `F-01`–`F-20` formula inventory.
- **Implementation & Verification Reports:**
  - [`TRACEIQ_PHASE4_RESIZABLE_INSPECTOR_COMPLETION_REPORT.md`](TRACEIQ_PHASE4_RESIZABLE_INSPECTOR_COMPLETION_REPORT.md)
  - [`TRACEIQ_PHASE5_DECISION_CENTER_COMPLETION_REPORT.md`](TRACEIQ_PHASE5_DECISION_CENTER_COMPLETION_REPORT.md)
  - [`TRACEIQ_PHASE6_REPORTING_COMPLETION_REPORT.md`](TRACEIQ_PHASE6_REPORTING_COMPLETION_REPORT.md)
  - [`TRACEIQ_PHASE7_CSHARP_COMPLETION_REPORT.md`](TRACEIQ_PHASE7_CSHARP_COMPLETION_REPORT.md)
  - [`TRACEIQ_PHASE8_GO_COMPLETION_REPORT.md`](TRACEIQ_PHASE8_GO_COMPLETION_REPORT.md)
  - Additional phase audits and test reports are archived under `reports/`.

---

## Future Scope

*(Not currently implemented — planned directions documented for future extensions)*

- **Runtime Telemetry Fusion:** Weighting dependency edges with OpenTelemetry, Prometheus, or service-mesh QPS, error budgets, and active replica telemetry.
- **Additional Language & IaC Analyzers:** Deeper extraction for Rust, Kotlin, Ruby, plus Kubernetes/Helm and Terraform infrastructure manifests.
- **CI/CD & Continuous Architecture Monitoring:** Headless PR merge-gate checks blocking changes that exceed risk-delta thresholds or introduce new operational SPOFs.
- **Compiler / LSP Integration:** Optional Tree-sitter WASM or Language Server Protocol bridges for deeper cross-package generic resolution.
- **Independent Multi-Organization Benchmark Corpus:** Curating double-blind ground-truth datasets for empirical extractor calibration.

---

## License and Contributions

- **License:** No `LICENSE` file is currently present in the repository root. Licensing terms have not yet been specified by the repository owner.
- **Contributions:** Contributions, bug reports, and analyzer extensions are welcome. Please review [`content.md`](content.md) for architectural conventions and run the relevant `scripts/` and `pytest` verification suites before submitting changes.
