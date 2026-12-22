# TRACEIQ — Complete Technical Documentation & Architecture Knowledge Base

> **Platform:** TRACEIQ — Architecture Intelligence Platform  
> **Canonical Structural Risk Engine:** `phase2-unified-7dim-v1` (`0.0–100.0`, `ROUND_HALF_UP`)  
> **Canonical Report Schema:** `traceiq-report-v1.0` (13 sections across Preview, PDF, DOCX, and JSON)  
> **Supported Languages:** Java (Spring Boot / Maven), Python (FastAPI, Flask, SQLAlchemy, Celery), TypeScript / JavaScript (Express, NestJS, React), C# (.NET / ASP.NET Core / EF Core), and Go (`net/http`, Gin, Echo, GORM, `database/sql`)  
> **Document Scope:** Complete implementation-verified engineering specification covering architecture, algorithms, formulas, graph theory, execution flow, blast radius, simulation, evidence provenance, AI Copilot, reporting, persistence, testing, and operations.

---

## Table of Contents

- [Chapter 1 — Project Introduction](#chapter-1--project-introduction)
- [Chapter 2 — Problem Statement and Research Gap](#chapter-2--problem-statement-and-research-gap)
- [Chapter 3 — Objectives and Scope](#chapter-3--objectives-and-scope)
- [Chapter 4 — Technology Stack](#chapter-4--technology-stack)
- [Chapter 5 — Complete System Architecture](#chapter-5--complete-system-architecture)
- [Chapter 6 — End-to-End Processing Pipeline](#chapter-6--end-to-end-processing-pipeline)
- [Chapter 7 — Repository Ingestion and File Processing](#chapter-7--repository-ingestion-and-file-processing)
- [Chapter 8 — Multi-Language Architecture Reconstruction](#chapter-8--multi-language-architecture-reconstruction)
- [Chapter 9 — Component Classification](#chapter-9--component-classification)
- [Chapter 10 — Dependency Graph Construction](#chapter-10--dependency-graph-construction)
- [Chapter 11 — Structural Metrics and Mathematical Formulas](#chapter-11--structural-metrics-and-mathematical-formulas)
- [Chapter 12 — Structural Risk Analysis](#chapter-12--structural-risk-analysis)
- [Chapter 13 — Single Points of Failure](#chapter-13--single-points-of-failure)
- [Chapter 14 — Blast Radius and Impact Analysis](#chapter-14--blast-radius-and-impact-analysis)
- [Chapter 15 — Change Simulation and Remediation](#chapter-15--change-simulation-and-remediation)
- [Chapter 16 — Evidence and Confidence Classification](#chapter-16--evidence-and-confidence-classification)
- [Chapter 17 — AI Copilot and Context Retrieval](#chapter-17--ai-copilot-and-context-retrieval)
- [Chapter 18 — Decision Center and User Interface](#chapter-18--decision-center-and-user-interface)
- [Chapter 19 — Comprehensive Reporting System](#chapter-19--comprehensive-reporting-system)
- [Chapter 20 — Data Management](#chapter-20--data-management)
- [Chapter 21 — Backend and Frontend Implementation](#chapter-21--backend-and-frontend-implementation)
- [Chapter 22 — Testing and Evaluation](#chapter-22--testing-and-evaluation)
- [Chapter 23 — Installation and Execution](#chapter-23--installation-and-execution)
- [Chapter 24 — Limitations, Future Scope and Conclusion](#chapter-24--limitations-future-scope-and-conclusion)
- [Master Formula and Heuristic Inventory](#master-formula-and-heuristic-inventory)

---

## Chapter 1 — Project Introduction

### 1.1 What TRACEIQ Is

**TRACEIQ** is a deterministic software architecture reconstruction, graph-theoretic structural risk analysis, hypothetical change simulation, and decision-support platform. Given a multi-language source-code archive (`.zip`) or a structured architecture blueprint (`.json`), TRACEIQ reconstructs the implemented software topology, isolates dependency interactions from structural containment and route exposure, evaluates topological bottlenecks and structural fragility, traces static request-to-datastore execution paths, simulates hypothetical refactoring steps without mutating code on disk, exports unified audit reports, and answers architecture questions through an analysis-grounded AI Copilot.

### 1.2 What Architecture Intelligence Means

In software engineering, **Architecture Intelligence** means turning raw source files, build manifests, infrastructure definitions, and dependency declarations into **verifiable, mathematically computable structural knowledge** tied back to physical file paths and source lines. Rather than treating software systems as static diagrams drawn once and left to drift, architecture intelligence continuously answers four engineering questions from code evidence:

1. **What exists and how is it wired?** (Components, APIs, datastores, external services, queues, and typed dependency edges.)
2. **Where are the structural weak spots?** (Hubs, articulation points, Single Points of Failure, dependency cycles, deep propagation chains, and unresolved/fragile links.)
3. **What breaks if something changes or fails?** (Transitive upstream blast radius, execution flows touching a component, and sequential mutation risk deltas.)
4. **Where is the proof?** (1-indexed file paths, line ranges, snippets, extraction methods, and explicit distinction between confirmed, inferred, and unresolved links.)

### 1.3 Why Large Repositories and Traditional Code Browsing Fail

Understanding a large codebase by reading files sequentially in an IDE breaks down rapidly:
- A human developer sees one file or symbol reference at a time, not the global directed dependency graph.
- Dependency injection (`@Autowired`, NestJS constructors, ASP.NET Core `IServiceCollection`, Go constructor wiring), interface indirection, barrel re-exports (`index.ts`), and asynchronous brokers (Celery, Kafka, MassTransit) obscure end-to-end call chains.
- Text search (`grep`) matches comments, string literals, log messages, and tests indiscriminately alongside executable imports and calls.

### 1.4 Why TRACEIQ Differs from Industry Formats

| Format / Tool | Primary Use | Limitation Solved by TRACEIQ |
| :--- | :--- | :--- |
| **OpenAPI / AsyncAPI** | Public HTTP/event endpoint contracts | Blind to internal service wiring, ORM/DB links, DI, and graph risk |
| **C4 DSL / Structurizr** | Hand-authored system/container diagrams | Manual authoring drifts from source code; lacks source-line provenance |
| **Mermaid / PlantUML / DOT** | Static diagram rendering syntax | Non-computational text; cannot compute centrality, SPOFs, or blast radius |
| **SBOM (CycloneDX / SPDX)** | Third-party package/CVE lists | Blind to internal custom services, call graphs, and datastore coupling |
| **APM / OpenTelemetry** | Runtime request traces on live hosts | Requires running infra; misses cold/error paths and cannot pre-simulate unbuilt edits |
| **Static Linters (ESLint / Sonar)** | Function/file-level style and bug rules | Micro-scope; ignores multi-component topological risk and failure cascades |
| **Un-grounded LLM Chatbots** | Free-form text over code prompts | Hallucinates dependencies, invents line numbers, and produces unstable scores |

### 1.5 Intended Users, Applications, and Capabilities

- **Intended Users:** Software architects, backend/full-stack engineers, release reviewers, technical auditors, and capstone/academic teams onboarding onto unfamiliar repositories.
- **Practical Applications:** Pre-refactoring impact assessment, technical debt auditing, architecture onboarding, SPOF triage, compliance/audit evidence generation, and dual-version architecture evolution reviews.
- **Core Implemented Capabilities:**
  1. **100% Level-1 Repository Inventory** (`CodebaseInventory`) paired with **Level-2 Canonical Architecture Reconstruction** (`ArchitectureModel`).
  2. **Multi-Language Static Analyzers** for Java/Spring Boot, Python, TypeScript/JS, C#/ASP.NET Core, and Go.
  3. **Three Semantic Graph Projections** isolating `G_dep` dependencies from `CONTAINS` and `EXPOSES`.
  4. **Exact Cross-Engine Mathematical Parity** (`objective2AnalysisEngine.ts` + `unifiedRiskEngine.ts` <-> Python `objective2/backend`) verified on `phase2-unified-7dim-v1`.
  5. **Static Execution Flow Reconstruction** (`Trace Execution Path`) including sync chains, conditionals, error handlers, external calls, and async queues/goroutines.
  6. **Isolated Sequential Change Simulator** (`M_0 -> M_1 -> ... -> M_n`) with `modeled_risk_ledger` and separate `CallerBreakageExposure`.
  7. **4-Pillar Decision Center** (`Overview`, `Architecture`, `Risk & Decisions`, `Evidence`) with resizable split inspector.
  8. **Single-Source 13-Section Reporting** exporting consistent HTML preview, PDF (`jspdf`), DOCX (`docx`), and JSON (`traceiq-report-v1.0`).
  9. **Grounded AI Copilot** using Groq primary (`openai/gpt-oss-120b`) + Gemini backup (`gemini-2.5-flash`) with SSE heartbeats, client abort handling, SHA-256 context caching, and prompt-injection defense.

### 1.6 Glossary

| Term | Definition in TRACEIQ |
| :--- | :--- |
| **`ArchitectureModel`** | Canonical JSON IR containing `entities`, `relationships`, `inventory`, `stats`, `executionHints`, and provenance. |
| **`G_dep` (`(V, E_dir)`)** | Simple directed dependency projection formed from dependency-bearing edges (`CALLS`, `USES`, `DEPENDS_ON`, `CONNECTS_TO`, `QUERIES`, `LOADS`, `IMPORTS`, `PUBLISHES`, `SUBSCRIBES`). |
| **`G_undir`** | Undirected projection of `G_dep` where parallel and reciprocal (`A->B`, `B->A`) pairs collapse into one unordered edge `{u, v}`. |
| **`cycle_rank`** | First Betti number / undirected circuit rank `max(0, E_undir - V + P)`. |
| **Operational SPOF Candidate** | Runtime-eligible component (`RUNTIME_SERVICE`, `DATASTORE`, `EXTERNAL_SYSTEM`) whose counterfactual removal severs directed paths or which is a shared terminal sink with `>= 2` distinct callers. |
| **`BlastRadius(c)`** | Transitive upstream callers reachable from target `c` along the transposed dependency graph `G_dep^T`. |
| **`CONFIRMED / INFERRED / UNRESOLVED`** | Three-state static verification classification indicating line-cited proof, heuristic/framework inference, or unresolved dynamic/ambiguous targets. |

---

## Chapter 2 — Problem Statement and Research Gap

### 2.1 Structural Visibility Problems in Software Engineering

Modern repositories suffer from five compounding architectural failure modes:
1. **Manual Dependency Identification Does Not Scale:** Tracking service-to-service calls, injected repositories, message topics, and database connections across hundreds of files manually is error-prone and quickly outdated.
2. **Hidden Coupling & Cycles:** Indirect dependency chains (`A -> B -> C -> A`) and shared libraries create release lockstep and startup deadlocks invisible in folder trees.
3. **Unrecognized Single Points of Failure:** Without counterfactual path analysis, teams rarely recognize which intermediary services or shared datastores eliminate all alternate paths when unavailable.
4. **Change-Impact Blindness:** Removing or breaking an internal service cascades upstream along reverse dependency paths (`G_dep^T`), yet typical diff tools only show line-level text edits.
5. **Absence of Verifiable Source Evidence:** Traditional architecture tools present boxes and arrows without line-numbered citations, forcing engineers to guess whether a diagram reflects real code or stale assumptions.

### 2.2 The Research Gap Addressed by TRACEIQ

Existing tooling divides into disconnected silos: AST/static code tools operate per file without macro-graph risk modeling; graph dashboards lack language-aware static extractors or source provenance; and AI assistants operate stochastically over raw snippets without deterministic graph invariants.

**What TRACEIQ Implements Today:**
- Unified static extraction -> canonical IR -> semantic graph projection -> identical TypeScript/Python graph & 7-dimension risk evaluation -> counterfactual SPOF & sequential simulation -> line-level evidence & secret-redacted reporting -> NetworkX-grounded AI explanation.

**What Remains a Research Opportunity (Not Implemented):**
- Dynamic runtime telemetry fusion (live APM traces, request QPS weighting, actual deployment replica counts).
- Compiler/language-server full semantic type-checking across external binary dependencies (e.g., full JVM bytecode/javac or Roslyn/.NET compiler hosting inside the browser).
- Large-scale independently curated external ground-truth benchmarks beyond TRACEIQ's three internal evaluation benchmarks (`evaluation/ground_truth/`).

---

## Chapter 3 — Objectives and Scope

### 3.1 Objectives

- **Primary Objective:** Build an automated, evidence-backed software architecture intelligence platform that reconstructs system topology from codebases or blueprints, evaluates structural risk deterministically, forecasts change impact safely in memory, and communicates findings clearly to technical and non-technical stakeholders.
- **Technical Objectives:**
  1. Guarantee 100% file inventory accounting alongside noise-free Level-2 architectural extraction.
  2. Enforce strict semantic separation between dependency edges, containment hierarchy, and route exposures.
  3. Maintain exact numerical parity (`0` tolerance mismatches) between TypeScript client engines and Python NetworkX/Decimal backend engines.
  4. Bind every entity, edge, risk finding, execution step, and report claim to explicit provenance states (`CONFIRMED`, `INFERRED`, `UNRESOLVED`) while redacting sensitive credentials.
  5. Deliver interactive visualization, Decision Center workflows, unified PDF/DOCX/JSON reporting, and resilient AI Copilot streaming.

### 3.2 Functional & Non-Functional Requirements

| Category | Implemented Scope |
| :--- | :--- |
| **Inputs** | Codebase `.zip` archives (`analyzeCodebaseZip`, backend `/api/v1/codebase/upload`), structured Blueprint `.json`, built-in sample blueprints & evolutions |
| **Languages** | Java (Spring Boot/Maven), Python (FastAPI/Flask/SQLAlchemy/Celery), TypeScript/JS (Express/NestJS/React), C# (.NET/ASP.NET Core/EF Core), Go (`net/http`/Gin/Echo/GORM/`database/sql`) |
| **Outputs** | Interactive semantic-lane ReactFlow graph, Execution Path Inspector, Risk & SPOF ledgers, Sequential Simulation ledger, 13-section Report Preview/PDF/DOCX/JSON |
| **Determinism** | `ROUND_HALF_UP` decimal contract, deterministic ID sorting, SHA-256 fallback IDs, SHA-256 assistant analysis cache |
| **Isolation & Privacy** | Non-mutating simulations (`deepClone`), local static parsing (no source-code cloud upload for analysis), automatic secret/credential redaction (`[REDACTED]`) |
| **Scale Targets** | Browser ZIP ingestion tested up to 1,234-file stress archives (<2s), 30-level deep nesting, 65-component stress PDF/DOCX exports (`0` table-width warnings) |

### 3.3 Explicit System Boundaries

- All analysis is **static**, derived strictly from source files, manifests, and configuration files inside the uploaded archive or blueprint.
- TRACEIQ does **not** execute uploaded user code, query live databases, capture production traffic, or run `javac`, `dotnet build`, or `go build` on user uploads.
- Runtime availability properties (active replicas, Kubernetes HPA autoscaling, circuit-breaker runtime thresholds) cannot be verified from static source alone and are explicitly disclosed in SPOF and report limitations.

---

## Chapter 4 — Technology Stack

Every dependency below was verified directly in [package.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/package.json), [objective2/backend/requirements.txt](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/requirements.txt), and backend/runtime files.

| Layer | Technology / Package | Version / Spec | Purpose & Where Used in TRACEIQ |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | `react`, `react-dom` | `^19.2.8` | Component UI across Landing Page, Workspace pages, Modals, Decision Center, and Copilot ([src/](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/App.tsx)) |
| **Language (Client)** | `typescript` | `~6.0.2` | Strict static typing for IR schemas, analyzers, risk/simulation engines, and UI |
| **Build & Styling** | `vite`, `tailwindcss`, `@tailwindcss/vite` | `^8.2.2` / `^4.3.3` | Dev server (`:5173`), `/api` proxy to `:8001`, production bundling, utility CSS (`clsx`, `tailwind-merge`) |
| **Icons** | `lucide-react` | `^1.33.0` | Consistent vector iconography across Sidebar, Decision Center, Graph, and Reports |
| **Graph Rendering & Layout** | `@xyflow/react`, `@dagrejs/dagre` | `^12.11.3` / `^3.1.1` | Interactive ReactFlow canvas ([ArchitectureGraph.tsx](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/components/graph/ArchitectureGraph.tsx)) and layout base ([graphLayout.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/engine/graphLayout.ts)) |
| **Archive Handling** | `jszip` | `^3.10.1` | In-browser ZIP decompression ([codebaseAnalyzer.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/engine/codebaseAnalyzer.ts)) and OOXML validation |
| **Report Export** | `jspdf`, `jspdf-autotable`, `docx` | `^4.2.1` / `^5.0.9` / `^9.19.0` | PDF generation ([pdfExporter.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/reporting/pdfExporter.ts)), Word OOXML export ([docxExporter.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/reporting/docxExporter.ts)), HTML5 Canvas PNG renderer ([diagramRenderer.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/reporting/diagramRenderer.ts)) |
| **Backend API** | `fastapi`, `uvicorn`, `pydantic` | `>=0.110.0` / `>=0.28.0` / `>=2.6.0` | Async REST/SSE API server on `127.0.0.1:8001` ([objective2/backend/app/main.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/main.py)) |
| **Backend Graph Engine** | `networkx` | `>=3.2.1` | Authoritative graph projections, Brandes centrality, PageRank, Johnson cycles, SCCs, counterfactual SPOFs |
| **Database** | `sqlalchemy`, SQLite | `>=2.0.28` (`sqlite:///./objective2.db`) | Persisting `ProjectRecord` (`projects`) and `AnalysisRecord` (`analysis_runs`) ([models/database.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/models/database.py)) |
| **AI / LLM Providers** | `groq` SDK (`openai/gpt-oss-120b`), `google-genai` (`gemini-2.5-flash`) | Env-configured | Active primary -> backup AI failover ([failover_manager.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/assistant/failover_manager.py)); `grok_provider.py` & `openai_provider.py` preserved modularly outside active sequence |
| **Testing & Linting** | `pytest`, `httpx`, `tsx`, `puppeteer-core`, `oxlint` | `pytest>=8.1.0`, `^25.11.0`, `^1.79.0` | Backend unit/ASGI tests, TypeScript unit & cross-engine parity runners, headless Chromium E2E checks, static lint |
| **Runtime Launcher** | PowerShell + `%TEMP%\traceiq-live-runtime` | Python 3.13 + Node | Syncs source into isolated `%TEMP%` runtime keeping Desktop repo ~29 MiB ([scripts/start-traceiq.ps1](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/start-traceiq.ps1)) |

---

## Chapter 5 — Complete System Architecture

TRACEIQ follows a **dual-runtime local architecture**: a zero-auth React + TypeScript workspace running in the browser (capable of complete standalone client-side reconstruction, graph analysis, simulation, and reporting) paired with a Python FastAPI + NetworkX backend (`127.0.0.1:8001`) that provides SQLite persistence, authoritative graph verification, server-side simulation endpoints, and SSE-streamed AI Copilot responses.

```mermaid
flowchart LR
    User["Developer / Reviewer (Browser :5173)"] --> Sidebar["Sidebar Navigation and App Shell (App.tsx)"]
    Sidebar --> UIPages["Workspace Pages & 4-Pillar Decision Center"]
    Sidebar --> CopilotUI["Floating AI Copilot Drawer (SSE + AbortSignal)"]

    UIPages -->|"ZIP / Blueprint / Presets"| Ingestion["codebaseAnalyzer.ts & Language Analyzers"]
    Ingestion --> Recon["architectureReconstructor.ts + componentClassifier.ts"]
    Recon --> IR["Canonical ArchitectureModel IR"]

    IR --> Proj["graphProjectionService.ts (G_dep vs CONTAINS vs EXPOSES)"]
    Proj --> ClientGraph["objective2AnalysisEngine.ts & unifiedRiskEngine.ts"]
    IR --> ExecFlow["executionFlowEngine.ts"]
    IR --> SimClient["changeSimulatorEngine.ts"]
    ClientGraph --> Report["reportBuilder.ts -> Preview / PDF / DOCX / JSON"]

    Sidebar -->|"/api Proxy"| Backend["FastAPI Server (127.0.0.1:8001)"]
    CopilotUI -->|"/api/v1/assistant/stream"| AssistantSvc["AssistantService & FailoverManager"]
    AssistantSvc --> CtxCache["ContextRetrievalService (SHA-256 Cache)"]
    CtxCache --> PyPipe["AnalysisPipeline (NetworkX + Decimal Risk)"]
    Backend --> SQLite[("objective2.db SQLite")]
    AssistantSvc --> Providers["Groq Primary -> Gemini Backup"]
```

### Subsystem Responsibilities

1. **Frontend Shell (`src/App.tsx`, `src/components/layout/Sidebar.tsx`):** Persistent left sidebar (`256px` / `w-64`), hash routing (`#/...`), `Ctrl+K` Global Search modal, ZIP/Blueprint/Scenario modals, and full-height `<main>` container (zero horizontal header bar).
2. **Client Reconstruction & Analysis Engines (`src/engine/`):** Five language analyzers, entity identity normalization, role classification, semantic graph projections, semantic-lane Dagre/collision layout, 7-dimension risk scoring, counterfactual SPOF detection, execution-flow tracer, and sequential change simulator.
3. **Reporting Subsystem (`src/reporting/`):** Builds one immutable `TraceIQReportDocument` (`traceiq-report-v1.0`) consumed identically by the React preview, HTML5 Canvas PNG renderer, `pdfExporter.ts`, `docxExporter.ts`, and `jsonExporter.ts`.
4. **Backend FastAPI + NetworkX Engine (`objective2/backend/app/`):** Implements exact mirror services (`graph_projection_service.py`, `graph_service.py`, `classifier_service.py`, `metrics_service.py`, `complexity_service.py`, `spof_service.py`, `criticality_service.py`, `risk_service.py`, `unified_risk_engine.py`, `simulation_service.py`) orchestrated by `AnalysisPipeline`, persisted via SQLAlchemy into `objective2.db`.
5. **AI Copilot Subsystem (`objective2/backend/app/assistant/` + `src/components/assistant/`):** Combines zero-token fast-path filtering (`quick_response.py`, `quickResponseService.ts`), SHA-256 content-addressed NetworkX grounding (`ContextRetrievalService`), prompt-injection isolation tags, multi-key pool failover (`Groq -> Gemini`), and `DisconnectAwareStreamingResponse` SSE heartbeats.

*(Note: A legacy Objective 1 prototype remains under `backend/` on disk for historical test reference, but only `objective2/backend` on port `8001` and the unified frontend on port `5173` are part of the active application.)*

---

## Chapter 6 — End-to-End Processing Pipeline

Verified against `analyzeCodebaseZip()` (`src/engine/codebaseAnalyzer.ts`), `reconstructArchitecture()` (`src/engine/architectureReconstructor.ts`), `Objective2AnalysisEngine.analyzeArchitecture()`, `ChangeSimulatorEngine.simulateChange()`, `traceExecutionPath()`, and `buildComprehensiveReport()`.

```mermaid
flowchart TD
    S1["1. Input Validation (.zip / .json)"] --> S2["2. Archive Extraction & 100% Level-1 Inventory"]
    S2 --> S3["3. Root Prefix Strip & File Taxonomy + Language Detection"]
    S3 --> S4["4. Manifests, Config & Secret Redaction"]
    S4 --> S5["5. Language-Specific Static Analyzers (Java, Py, TS, C#, Go)"]
    S5 --> S6["6. Entity Identity Merging & Component Role Classification"]
    S6 --> S7["7. Canonical ArchitectureModel Reconstruction"]
    S7 --> S8["8. Semantic Projections (G_dep, CONTAINS, EXPOSES)"]
    S8 --> S9["9. Metrics, Cycle Rank, Brandes Centrality, PageRank & Counterfactual SPOFs"]
    S9 --> S10["10. Canonical 7-Dim Structural Risk (phase2-unified-7dim-v1)"]
    S10 --> S11["11. Transposed Blast Radius (G_dep^T) & Execution Flows"]
    S11 --> S12["12. Sequential Sandbox Simulation (M_0..M_n)"]
    S12 --> S13["13. Canonical 13-Section Reporting (Preview / PDF / DOCX / JSON)"]
```

| Stage | Inputs | Core Processing & Key Module | Output | Error Handling / Limitations |
| :--- | :--- | :--- | :--- | :--- |
| **1–3. Ingestion & Inventory** | `.zip` binary or `.json` | `JSZip` read, root prefix normalization, Djb2 hashes, extension & category taxonomy (`codebaseAnalyzer.ts`) | `FileRecord[]`, `CodebaseInventory` (100% files retained) | Corrupted ZIP returns clean `issues` entry without crash; `>=5MB` text files hashed without string load; Python backend caps at `200MB` / `5000` files |
| **4. Manifests & Configs** | `pom.xml`, `package.json`, `requirements.txt`, `*.csproj`/`*.sln`, `go.mod`/`go.work`, `application.*` | Dependency catalog extraction; `parseSpringProperties` + `redactSensitiveText` (`secretRedactor.ts`) | `manifestsFound`, external packages, DB entities with `[REDACTED]` creds | Skips compiled `target/classes` / `build/` configs via `isCompiledOrBuildPath` |
| **5. Multi-Language Parsing** | Source files by extension | Dispatches to `javaMavenAnalyzer`, `pythonAnalyzer`, `typescriptAnalyzer`, `csharpAnalyzer`, `goAnalyzer` + file-dep edges | Raw entities, relationships, `ExecutionFlowMethodHint[]`, `unresolvedSymbols` | Static regex/balanced-brace parsers with comment/string masking; no full compiler typechecker |
| **6–7. Reconstruction & Classification** | Raw entities + rels | `reconstructArchitecture()` merges duplicate IDs (`entityIdentity.ts`), binds `SourceEvidence`, runs `ensureEntityClassification()` (`componentClassifier.ts`) | Immutable `ArchitectureModel` (`stats`, `scope`) | Drops dangling rels missing valid endpoints in reconstruction; preserves `UNRESOLVED` tags |
| **8–10. Graph & Risk Analysis** | `ArchitectureModel` | `GraphProjectionService` isolates `G_dep`; Tarjan/Johnson cycles, Brandes, PageRank, counterfactual SPOFs; `UnifiedRiskEngine` scores 7 dims (`ROUND_HALF_UP`) | `Objective2AnalysisResult` | Missing telemetry triggers `0.75` prior on `broken_fragile` (`UNAVAILABLE`) rather than `0` risk |
| **11. Flows & Blast Radius** | `ArchitectureModel` + `executionHints` | `traceExecutionPath()` follows entry points, calls, DB/ext ops, async queues/goroutines; BFS on `G_dep^T` computes blast radius | `ExecutionPath`, upstream callers list | Loops halt cleanly with `CYCLE_GUARD`; dynamic dispatch logs `UNRESOLVED_STEP` |
| **12. Sequential Simulation** | `M_0` + ordered changes | `simulateChange()` atomically validates batch, clones `M_0..M_n`, scores each `M_i` via pure Objective 2 | `ChangeSimulationResult` (`modeled_risk_ledger`, `caller_breakage_exposure`) | Invalid step rejects entire batch (`SimulationValidationError` / HTTP `400`) leaving `M_0` untouched |
| **13. Unified Reporting** | Model + analysis + optional sim | `buildComprehensiveReport()` creates 13 sections; Canvas renders PNG; exporters serialize PDF/DOCX/JSON | `TraceIQReportDocument`, `.pdf`, `.docx`, `.json` | Canvas PNG gracefully skipped in headless Node (`null`); secrets masked in all outputs |

---

## Chapter 7 — Repository Ingestion and File Processing

### 7.1 Dual Input Paths (`ZIP` and `Blueprint JSON`)

- **Codebase ZIP (`analyzeCodebaseZip` in `src/engine/codebaseAnalyzer.ts`):** Ingested client-side using `JSZip` (or uploaded to `POST /api/v1/codebase/upload` using Python `zipfile` via `CodebaseService.extract_from_zip`). Browser analysis emits **10 numbered progress stages** (`input_validation` through `final_validation`) supporting `AbortSignal` cancellation.
- **Architecture Blueprint JSON (`src/engine/blueprintParser.ts`):** Parses user-declared components and edges cleanly, preserving `rawJsonString` byte-for-byte for inspection.

### 7.2 Enumeration, Root Prefix Normalization, and Categorization

1. **Common Root Wrapper Stripping:** GitHub/GitLab ZIP archives wrap files inside `<repo>-main/`. If all files share a single top folder (excluding standard source folders `src`, `app`, `lib`, `pkg`, `helpers`, `utils`, `components`, `pages`, `test`, `tests`), TRACEIQ strips that wrapper so paths become repository-relative.
2. **Complete Physical Retention (Level 1):** Every non-directory ZIP entry is cataloged in `CodebaseInventory.files` with `path`, `name`, `category` (`source`, `config`, `manifest`, `dataset`, `model_artifact`, `documentation`, `asset`, `unanalyzed`, `unsupported`, `unknown`, `other`), `extension`, `size_bytes`, `lines_count`, `language`, and deterministic checksum (`computeContentHash` / `computeBinaryHash`).
3. **Supported Language Extensions (`detectLanguage` in `codebaseAnalyzer.ts`):**
   - Deep Architecture Analyzers: `.java`, `.py`, `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.cs`, `.go`
   - Inventory-Recognized Only: `.dart`, `.rs`, `.c`, `.h`, `.cpp`, `.hpp`, `.rb`, `.php`, `.ipynb`, `.html`, `.css`, `.scss`, `.json`, `.yaml`, `.yml`, `.xml`, `.toml`, `.md`, `.sql`, `.sh`, `.bash`, `.csv`, `.tsv`
   - Binary Extensions (`isBinaryExtension`): `.png`, `.jpg`, `.jpeg`, `.gif`, `.svg`, `.ico`, `.webp`, `.mp4`, `.pdf`, `.zip`, `.tar`, `.gz`, `.7z`, `.exe`, `.dll`, `.so`, `.pyc`, `.class`, `.pkl`, `.pickle`, `.dat`, `.h5`, `.onnx`, `.bin`.

### 7.3 Build-Output, Test Filtering, and Large-Repo Safeguards

- **Test/Fixture Isolation (`isTestOrFixturePath`):** Paths matching `evals/`, `fixtures/`, `__tests__/`, `tests/`, `test/`, `mock/`, `mocks/`, `testing/`, `samples/`, `examples/`, `test_*`, `*.test.*`, `*.spec.*`, `*_pb2.py`, `*_pb2_grpc.py` are skipped during production service/endpoint extraction while remaining in `CodebaseInventory`.
- **Compiled Output Guard (`isCompiledOrBuildPath`):** Excludes `target/classes/`, `target/test-classes/`, `build/classes/`, and `build/resources/` from duplicating `.properties`/YAML config parsing (Python backend `IGNORED_DIRS` additionally filters `node_modules`, `.git`, `venv`, `.venv`, `dist`, `build`, `__pycache__`, `.idea`, `.vscode`, `.next`, `target`, `bin`, `obj`, plus `MAX_UNCOMPRESSED_BYTES = 200 MB` and `MAX_FILE_COUNT = 5000`).
- **Large Text Guard:** Browser reader skips loading raw string bodies for files `>= 5 MB` (`large-${sizeBytes}` hash placeholder) to prevent main-thread OOM crashes.

### 7.4 Security & Plaintext Credential Redaction (`src/utils/secretRedactor.ts`)

Static config blocks (such as Spring `application.properties`, YAML, `.env`, or JDBC/DB URLs) frequently contain hardcoded credentials. TRACEIQ runs `redactSensitiveText()` / `redactString()` across:
1. `extractConfigBlock()` and `parseSpringProperties()` inside `src/engine/codebaseAnalyzer.ts`
2. Final entity/relationship/issue sanitation inside `analyzeCodebaseZip()`
3. Risk source-location extraction (`unifiedRiskEngine.ts`)
4. Report generation (`reportBuilder.ts`), emitting an automatic `"Externalize Configuration Credentials"` recommendation whenever masked secrets are detected
5. Defense-in-depth UI rendering (`ArchitectureDetailsPanel.tsx`, `EvidencePage.tsx`, `SourceEvidencePage.tsx`, `EvidenceClassificationViews.tsx`).

Redaction masks password/secret/token/key/datasource-username values with `[REDACTED]` and masks `scheme://user:pass@` URIs while keeping non-secret database engine/schema URLs (`jdbc:mysql://localhost:3306/student`) and safe env-var placeholders (`${DB_PASSWORD}`, `process.env...`) intact.

---

## Chapter 8 — Multi-Language Architecture Reconstruction

All five language analyzers perform **deterministic static source analysis** (never executing uploaded code) and emit `ArchitectureEntity[]`, `ArchitectureRelationship[]`, `ExternalDependencyItem[]`, `unresolvedSymbols[]`, and `ExecutionFlowMethodHint[]`.

### 8.1 Java and Spring Boot (`src/engine/javaMavenAnalyzer.ts`)

- **Parsing Strategy:** Pre-strips block comments (`/* ... */`), line comments (`// ...`), and masks string/char literal contents with offset-preserving `maskJavaCommentsAndLiterals()` so comment mentions (`NEG-03`) and string mentions (`NEG-04`) never generate edges while exact `rawArgs` survive for call resolution. Balanced-brace body extraction tracks nested generics (`<...>`) safely.
- **Maven & Package Resolution:** Parses `pom.xml` multi-module parent/child projects (`CONTAINS`, `DEPENDS_ON_MODULE`) vs external dependencies (`ExternalDependencyItem`). Enforces strict package visibility (`same package`, explicit `import`, wildcard `import pkg.*`, FQCN) with subpackage isolation (`NEG-06`/`NEG-07`) and automatic simple-name disambiguation (`auth-userservice` vs `billing-userservice`).
- **Overload, Constructor & Varargs Resolution (Phase 8 Workstream A):**
  - `splitJavaArguments` + `inferArgumentType` (literals, `new Type(...)`, multi-dimensional array literals, local variables, fields, params).
  - Applies ordered JLS invocation applicability phases without arity fast-path bypasses: **Phase 1** (strict subtyping, covariant reference arrays `String[] <: Object[]`, invariant primitive arrays, array supertypes `Object`/`Cloneable`/`Serializable`) -> **Phase 2** (boxing/unboxing) -> **Phase 3** (variable-arity varargs, including 0-arg `process()` specificity comparison).
  - Resolves `<init>` constructors, Project Lombok (`@Data`, `@Getter`, `@Setter`, `@Builder`, `@Value`), superclass/interface method inheritance, and Spring Data repository superinterfaces (`JpaRepository`, `CrudRepository`, etc., via both `interfaces` and `superClass` checks so `StudentService -[USES]-> StudentRepo` resolves `CONFIRMED`).
- **Spring Boot & Messaging Support (Phase 2 Spring Enhancement):**
  - Controllers & routes: `@RestController`, `@Controller`, class+method `@RequestMapping`, `@GetMapping`/`@PostMapping`/`@PutMapping`/`@DeleteMapping`/`@PatchMapping` -> canonical `API` nodes + `EXPOSES` edges.
  - Stereotypes & DI: `@Service`, `@Component`, `@Repository`, `@Configuration`, `@Bean` factory resolution, `@ConfigurationProperties`, constructor / Lombok `@RequiredArgsConstructor` / field (`@Autowired`, `@Qualifier`, `@Resource`, `@Inject`) / setter DI.
  - JPA & HTTP/Messaging: `@Entity` (`@OneToMany`, `@ManyToOne`, `@ManyToMany`), `@FeignClient` (internal vs external vs unresolved), `RestTemplate` / `WebClient` (literal URL, `${property}`-inferred, or dynamic `UNRESOLVED`), `KafkaTemplate.send` (`PUBLISHES`) and `@KafkaListener` (`SUBSCRIBES`).
- **Limitations:** No JVM reflection/proxy bytecode evaluation, dynamic SpEL routing evaluation, or full external JAR classpath introspection.

### 8.2 Python (`src/engine/pythonAnalyzer.ts`)

- **Parsing Strategy:** Line normalization (`normalizePythonLines`) merges multi-line parenthesized imports and `\` continuations while retaining exact line spans; indentation tracking scopes classes and functions; `PYTHON_STDLIB` (50+ built-ins) and `requirements.txt`/`pyproject.toml` prevent external packages from becoming internal services.
- **Imports & Re-Exports:** Tracks `import x as y`, `from a.b import c`, single/multi-level relative imports (`.`, `..`), and `__init__.py` re-exports (`resolveInitReExport`).
- **Frameworks & Celery Queue-to-Worker Tracing (Phase 8 Workstream B):**
  - **FastAPI / Flask:** `@app.get/post/...`, `@router.*`, `@app.route(..., methods=[...])` -> `API` + `EXPOSES`.
  - **SQLAlchemy:** `__tablename__` models -> `Database` + `QUERIES`.
  - **Celery:** Distinguishes task definitions (`@app.task`, `@shared_task`) from worker startup evidence (`celery worker`, `worker_main`), keeping task modules separate from workers (`PUBLISHES` producer -> logical `Queue`, `SUBSCRIBES` logical `Queue` -> explicit worker). Suppresses false synchronous `CALLS` when an imported task/app is only invoked asynchronously (`.delay()`, `.apply_async()`, `send_task()`), including multiple dispatches on the same source line and local registry route precedence (`queue=`, `task_routes`, task options).
- **Limitations:** Dynamic `importlib.import_module(var)` and `getattr()` are logged cleanly in `unresolvedSymbols` rather than guessed.

### 8.3 TypeScript & JavaScript (`src/engine/typescriptAnalyzer.ts`)

- **Parsing Strategy:** Parses ES `import` (named, default, namespace `* as`, aliased) and CommonJS `require`, directory barrel files (`index.ts`/`index.js` re-exports), monorepo workspace package aliases (`package.json`), and filters `NODE_BUILTINS` + third-party npm packages.
- **Frameworks:** Express (`app.get`, `router.post`), NestJS (`@Controller`, `@Injectable`, constructor parameter DI), Next.js/Fastify route signatures, and React JSX component composition (`USES` with `'React Component Rendering'`).
- **Dynamic Imports:** String-literal `import('./mod')` creates a dependency; variable `import(expr)` logs cleanly to `unresolvedSymbols`.

### 8.4 C# and ASP.NET Core (`src/engine/csharpAnalyzer.ts`)

- **Parsing Strategy (Phase 7):** Discovers `.sln`, `.slnx`, `.csproj` (`TargetFramework`, `PackageReference`, `ProjectReference`), `Directory.Build.props`, and `.cs` files with lexical comment/string masking (`CSharpTypeDecl`: classes, interfaces, structs, records, enums, partial types, nested types, generics).
- **Frameworks & Dependency Patterns:**
  - **DI Container:** `Program.cs` / `Startup.cs` `AddScoped`/`AddTransient`/`AddSingleton`, `AddDbContext<T>`, `AddHttpClient<T>`, `AddControllers`; resolves constructor DI, `[FromServices]`, keyed services.
  - **ASP.NET Core Web API & Minimal APIs:** `[ApiController]`, `[Route]`, `[HttpGet/Post/Put/Patch/Delete]`, plus `app.MapGet/Post/...` route groups -> canonical `API` nodes + `EXPOSES`.
  - **Middleware:** `app.UseMiddleware<T>()`, ordered pipeline `UseAuthentication`/`UseAuthorization`/custom middleware (`USES`).
  - **EF Core:** `DbContext`, `DbSet<Entity>`, `OnModelCreating` Fluent API (`HasMany`/`WithOne`/`HasForeignKey`), LINQ/SaveChanges (`QUERIES`); database engine (`PostgreSQL`, `SQL Server`, `MySQL`, `SQLite`) emitted only from explicit provider signals, falling back conservatively to `"Relational Database (EF Core)"`.
  - **HTTP & Messaging:** `HttpClient` / `IHttpClientFactory` (static external URLs `External System` vs dynamic `UNRESOLVED`); MassTransit (`IPublishEndpoint.Publish`, `ISendEndpointProvider.Send`, `IConsumer<T>`) & MediatR handlers.
- **Limitations:** No Roslyn MSBuild compilation on this host (verified statically via TypeScript test suite; `.NET SDK` absent on build machine).

### 8.5 Go (`src/engine/goAnalyzer.ts`)

- **Parsing Strategy (Phase 8 Go):** Single-pass lexical masker `maskGoCommentsAndStrings` handles `//`, `/* ... */`, raw backticks `` `...` ``, double quotes, and runes while keeping line offsets exact. Parses `go.mod`, `go.sum`, `go.work`, packages, import aliases/dot/blank, structs, interfaces, embedded types, generics (`[T any]`), `gorm:` struct tags, and multiple return values.
- **Frameworks & Concurrency:**
  - **Constructors & Implicit Interfaces:** `New*` factories, struct wiring in `main.go`, `wire.Build`/`fx.Provide`/`dig.New`, and full method-set interface satisfaction (`CONFIRMED` with wiring corroboration, `INFERRED` structural-only, `UNRESOLVED` if unsatisfied).
  - **HTTP:** `net/http` (`Handle`/`HandleFunc`, `ServeMux`, Go 1.22 `"GET /ping"` prefixes, middleware wrappers), **Gin** (`gin.Default/New`, nested `.Group`, `.Use`, `.GET/.POST/...`), **Echo** (`echo.New`, groups, `.Use`, HTTP verbs).
  - **Persistence:** **GORM** (`gorm.Open`, `*gorm.DB`, `AutoMigrate`, CRUD, model associations) and **`database/sql`** (`sql.Open`, `Query`/`Exec`/`BeginTx`), with conservative fallback `"Relational Database (GORM)"` / `"Relational Database (database/sql)"` unless explicit driver imports exist.
  - **Concurrency & Messaging:** Tracks `http.Get`/`Client.Do`, Kafka/RabbitMQ/NATS/PubSub/SQS literal topics (`Topic` logical channel `role: 'queue'`) vs dynamic `UNRESOLVED`, `make(chan T, N)` (`channelBuffered`), `ch <- val` (`PUBLISHES`), `<-ch` / `for range ch` (`SUBSCRIBES`), `go fn(...)` / `go func()` (`ASYNC_DISPATCH` with `isAsync: true`), `select`, `sync.WaitGroup`, `sync.Mutex`, and `context`.
- **Limitations:** `go` toolchain is not installed on the build host; reflection (`reflect`), cgo, and dynamic dispatch closures cannot be statically resolved.

---

## Chapter 9 — Component Classification

Implemented deterministically in `classifyComponent()` (`src/engine/componentClassifier.ts`) and `classify_component()` (`objective2/backend/app/services/classifier_service.py`) to separate deployable runtime infrastructure from compile-time/in-process artifacts **without deleting entities from the graph**.

| `ComponentRoleCategory` | `is_runtime_component` | `operational_spof_eligible` | Deterministic Classification Criteria | Examples |
| :--- | :---: | :---: | :--- | :--- |
| **`DATASTORE`** | `true` | `true` | `entity.type === 'Database'` | `MySQL Database (student)`, `OrderDbContext` (when DB), Redis |
| **`EXTERNAL_SYSTEM`** | `true` | `true` | `entity.type === 'External System'` | Stripe API, Google Gemini API, external REST host |
| **`RUNTIME_SERVICE`** | `true` | `true` | Default for `Service`/`Application`, or explicit runtime roles (`controller`, `service`, `repository`, `dbcontext`, `middleware`, `consumer`, Spring/ASP.NET/Gin/FastAPI/Express/NestJS entrypoints, Celery worker, Docker/K8s/gRPC) | `StudentController`, `StudentService`, `StudentRepo`, `OrderHandler`, `OrderNotificationWorker` |
| **`API_ENDPOINT`** | `false` | `false` | `entity.type === 'API'` | `POST /api/student/create`, `GET /api/v1/orders` |
| **`CONFIG_ARTIFACT`** | `false` | `false` | `role === 'config'`, `.properties`/`.yml`/`.env`/`.toml`/`.ini` (when not `Service`/`Application` or explicit runtime) | `application.properties`, `appsettings.json` |
| **`DATA_MODEL_DTO`** | `false` | `false` | `!hasExplicitRuntimeRole` + (`role` in `{entity, dto, model, pojo, domain, schema}`, JPA `@Entity`/`@Table`/`@Data`, `kind === 'record'`, `/entities/`/`/models/`/`/dtos/` in Java/C#/Go) | `Student` (`@Entity`), `Order`, `OrderItem` |
| **`LIBRARY_GENERATED`** | `false` | `false` | `type === 'Library'`, `role` in `{library, generated, utility, helper}`, `*_pb2*.py`, `.pb.go`, stem matching `logger`/`utils`/`helpers`/`constants` without runtime role | `logger-service`, protobuf stubs |
| **`UI_COMPONENT`** | `false` | `false` | `role === 'ui_component'`, React/Vue/Angular component technology tags | Frontend React TSX component |
| **`SOURCE_MODULE`** | `false` | `false` | Non-runtime `Module`, `types`/`interfaces`/`.d.ts`, or non-runtime Java `interface` | Interface declarations, helper modules |

> **Why this matters:** In `CurdJavaDemo`, `Student` (`@Entity`) and the 7 REST endpoints (`API_ENDPOINT`) remain visible in the architecture graph and evidence tables, while SPOF candidacy (`operational_spof_eligible`) evaluates only runtime infrastructure (`StudentController`, `StudentService`, `StudentRepo`, `MySQL Database (student)`).

---

## Chapter 10 — Dependency Graph Construction

### 10.1 Graph Theory Foundations Used by TRACEIQ

- **Directed Graph ($G = (V, E)$):** Nodes $v \in V$ represent components; ordered pairs $(u, v) \in E$ denote directed dependencies where source $u$ depends on, calls, imports, queries, or publishes to target $v$ (`u -> v` means $u$ depends on $v$).
- **Simple Directed Dependency Projection ($G_{\text{dep}} = (V, E_{\text{dir}})$):** `GraphProjectionService` (`graphProjectionService.ts` / `graph_projection_service.py`) partitions raw relationships into four disjoint categories:
  1. **Dependency (`G_dep`):** `CALLS`, `USES`, `DEPENDS_ON`, `CONNECTS_TO`, `QUERIES`, `LOADS`, `IMPORTS`, `PUBLISHES`, `SUBSCRIBES`.
  2. **Containment (`G_cont`):** `CONTAINS` (module/package hierarchy).
  3. **API Exposure (`G_api`):** `EXPOSES`, `EXPOSES_ROUTE` (controller -> endpoint).
  4. **Other:** Type-only/metadata edges (`REFERENCES_TYPE`, `EXTENDS`, `IMPLEMENTS`, `CONSTRUCTS`, etc.).
- **Parallel-Edge Aggregation (`REL_TYPE_PRIORITY`):** If `A` has both `CALLS` (priority `9`) and `USES` (priority `3`) to `B`, $G_{\text{dep}}$ collapses them into a single simple directed edge `(A, B)` in $E_{\text{dir}}$ while preserving every raw relationship record inside `supporting_evidence` / `incoming_relationship_count`. Thus $E_{\text{dir}}$ measures unique ordered pairs, never inflated by duplicate static extractions.
- **Undirected Projection ($G_{\text{undir}} = (V, E_{\text{undir}})$):** Formed via `nx.Graph(G_dep)` (or unordered `{min(u,v), max(u,v)}` key in TS). Both `(u, v)` and `(v, u)` collapse into one undirected edge `{u, v}`.

### 10.2 Real Worked Graph Example (`CurdJavaDemo.zip`)

`CurdJavaDemo.zip` contains 29 physical files (6 Java files, `application.properties`, `pom.xml`, `mvnw*`, `.idea/*`, and 6 compiled `target/classes/*` files ignored by `isCompiledOrBuildPath`). TRACEIQ reconstructs **13 entities** and **18 relationships** (`0` entities from `target/classes`), projected as **4 unique directed dependency pairs** (`E_dir = 4`, `6` raw dependency records), **7 `EXPOSES`**, and `OTHER` edges:

```mermaid
graph LR
    App["CurdJavaDemoApplication (Application)"]
    Ctrl["StudentController (Runtime Service)"]
    Svc["StudentService (Runtime Service)"]
    Repo["StudentRepo (Runtime Service)"]
    Model["Student (DATA_MODEL_DTO)"]
    DB[("MySQL Database - student (DATASTORE)")]
    API1(["POST /api/student/create"])
    API2(["GET /api/student/getAll"])

    Ctrl -->|"CALLS (HIGH)"| Svc
    Svc -->|"USES (JpaRepository CONFIRMED HIGH)"| Repo
    Svc -->|"USES (Dto)"| Model
    Repo -->|"QUERIES (SQL)"| DB
    Ctrl -.->|"EXPOSES"| API1
    Ctrl -.->|"EXPOSES"| API2
```

*(Note: 5 additional REST endpoints `GET /get`, `PUT /update/{id}`, `DELETE /delete/{id}`, `DELETE /deleteall`, `PATCH /soft-delete/{id}` are similarly exposed by `StudentController`. In $G_{\text{dep}}$, all 7 `EXPOSES` edges and `CurdJavaDemoApplication` are excluded from dependency edges, yielding $V = 13$, $E_{\text{dir}} = 4$, $E_{\text{undir}} = 4$, and weakly connected components $P = 9$.)*

### 10.3 Visual Graph Layout, Filtering, Search & Inspector Behavior

- **Scale-Aware Semantic-Lane Layout (`src/engine/graphLayout.ts`):** Nodes are grouped by semantic lane (`Applications`, `Services`, `APIs`, `Databases`, `Externals`, `Libraries`), assigned horizontal columns via topological longest-path depth + barycentric vertical ordering, packed into multi-column grids when disconnected (`0` satellite exiling), spaced adaptively across 4 size tiers ($N < 30$, $30\le N\le 60$, $60 < N\le 100$, $N > 100$), and resolved through 5 bounding-box overlap sweeps (`0` overlaps guaranteed).
- **Persistent Graph Wrapper & Resizable Inspector (`App.tsx`, `ArchitecturePage.tsx`, `inspectorResize.ts`):** Once mounted, the graph canvas keeps selection, zoom/pan, active execution step, and custom inspector width (`minInspector >= 280px`, `minGraph >= 360px`, divider `8px`, narrow breakpoint `< 768px`) across Decision Center navigation.

---

## Chapter 11 — Structural Metrics and Mathematical Formulas

All metrics below are verified in `objective2/backend/app/services/complexity_service.py`, `metrics_service.py`, `criticality_service.py`, `unified_risk_engine.py`, `src/engine/objective2AnalysisEngine.ts`, and `src/engine/unifiedRiskEngine.ts`.

### 11.1 Deterministic Rounding Policy (`ROUND_HALF_UP`)

Because Python's built-in `round()` uses ties-to-even (banker's rounding, e.g., `round(0.125, 2) == 0.12`) whereas JavaScript `Math.round` uses half-toward-$+\infty$, Phase 5 and Phase 6 established one strict decimal contract:
- **Python (`round_half_up`):** `Decimal(str(val)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)`.
- **TypeScript (`roundHalfUp`):** Exact string-digit / `BigInt` decimal implementation matching `ROUND_HALF_UP` cleanly without IEEE-754 floating-point drift (e.g., `roundHalfUp(0.125, 2) === 0.13`, `roundHalfUp(1.225, 2) === 1.23`).

### 11.2 Verified Topology & Degree Metrics

1. **In-Degree, Out-Degree, and Total Degree (`MetricsService` / `Objective2AnalysisEngine`):**
   On simple directed graph $G_{\text{dep}} = (V, E_{\text{dir}})$ with binary adjacency matrix $A_{uv} \in \{0, 1\}$:
   $$d_{\text{in}}(v) = \sum_{u \in V} A_{uv}, \qquad d_{\text{out}}(v) = \sum_{w \in V} A_{vw}, \qquad d_{\text{total}}(v) = d_{\text{in}}(v) + d_{\text{out}}(v)$$
   *(Raw parallel relationship counts remain preserved separately in `incoming_relationship_count` and `outgoing_relationship_count`.)*

2. **Average Total Degree (`average_total_degree`, alias `average_degree`) & Average Out-Degree (`average_out_degree`):**
   Because $\sum_{v \in V} (d_{\text{in}}(v) + d_{\text{out}}(v)) = 2 E_{\text{dir}}$, the mean total incident directed degree per vertex and mean outgoing degree per vertex are:
   $$\overline{d}_{\text{total}} = \text{round\_half\_up}\!\left(\frac{2 \cdot E_{\text{dir}}}{V},\; 2\right), \qquad \overline{d}_{\text{out}} = \text{round\_half\_up}\!\left(\frac{E_{\text{dir}}}{V},\; 2\right)$$
   *(Both equal `0.0` when $V = 0$; `average_degree` is retained as an exact numeric alias equal to `average_total_degree`.)*

3. **Directed Coupling Density ($D$):**
   $$D = \begin{cases} \frac{E_{\text{dir}}}{V(V - 1)} & \text{if } V > 1 \text{ (rounded to 4 decimals)} \\ 0.0 & \text{otherwise} \end{cases}$$
   *(TRACEIQ implements directed density on $G_{\text{dep}}$; undirected density is not computed.)*

4. **Topological Cycle Rank (`cycle_rank`, deprecated alias `cyclomatic_complexity`):**
   Computed on the **undirected dependency projection** $G_{\text{undir}} = (V, E_{\text{undir}})$ where $P$ is the number of weakly connected components of $G_{\text{dep}}$:
   $$\text{cycle\_rank} = \max\big(0,\; E_{\text{undir}} - V + P\big)$$
   **Directed vs. Undirected Distinction:** A reciprocal dependency (`A -> B` and `B -> A`) has $V = 2, E_{\text{dir}} = 2, P = 1$, giving $E_{\text{undir}} = 1$ and $\text{cycle\_rank} = 1 - 2 + 1 = 0$ (whereas naive directed substitution would yield $1$). Note: `cyclomatic_complexity` is kept purely as a schema compatibility alias, not McCabe control-flow complexity.

5. **Brandes Normalized Betweenness Centrality ($C_B^{\text{norm}}$):**
   $$C_B(v) = \sum_{s \neq v \neq t \in V} \frac{\sigma_{st}(v)}{\sigma_{st}}, \qquad C_B^{\text{norm}}(v) = \begin{cases} \frac{C_B(v)}{(V - 1)(V - 2)} & \text{if } V > 2 \\ 0.0 & \text{otherwise} \end{cases}$$

6. **PageRank with Damping & Dangling Redistribution ($PR$):**
   Initialized at $PR_0(u) = 1/V$, iterated up to 200 steps with damping $d = 0.85$ and L1 convergence tolerance $\epsilon = 10^{-6}$ (or exact pure-Python fallback if `scipy`/`numpy` absent):
   $$PR_{k+1}(u) = \frac{1 - d}{V} + d \left(\sum_{v \in \text{In}(u)} \frac{PR_k(v)}{d_{\text{out}}(v)} + \frac{1}{V}\sum_{w:\, d_{\text{out}}(w)=0} PR_k(w)\right)$$

7. **Longest Dependency Depth (`max_dependency_depth`):**
   Longest path length in the SCC condensation DAG of $G_{\text{dep}}$ (`complexity_service.py`), plus per-node bounded simple-path BFS (`max_limit = 15`, `MetricsService.calculate_longest_path`).

8. **Composite Structural Complexity Points (Heuristic in `ComplexityService`):**
   Heuristic additive score (`0–11` points) classifying `complexity_rating`: `HIGH` ($\ge 7.0$), `MEDIUM` ($\ge 3.5$), `LOW` ($< 3.5$) from tiered thresholds on density (`+1/2/3`), `cycle_rank` (`+1/2/3`), `cycles_count > 0` (`+3`), and `max_dependency_depth` (`+1/2`).

9. **Multi-Signal Component Criticality Score (`CriticalityService`):**
   Min-max normalized linear combination over all vertices (`0.5` neutral normalization if `max - min < 1e-9` and `max >= 1e-9`):
   $$\text{Crit}(v) = 0.30\,\hat{C}_B(v) + 0.25\,\widehat{PR}(v) + 0.20\,\hat{d}_{\text{in}}(v) + 0.15\,\widehat{\text{Blast}}(v) + 0.10\,\mathbb{I}[\text{SPOF}(v)]$$
   Tiers: `CRITICAL` ($\ge 0.70$), `HIGH` ($\ge 0.45$), `MEDIUM` ($\ge 0.25$), `LOW` ($< 0.25$).

### 11.3 Numerical Worked Example (`CurdJavaDemo.zip`)

Using measured values ($V = 13$, $E_{\text{dir}} = 4$, $E_{\text{undir}} = 4$, $P = 9$):
- $\overline{d}_{\text{total}} = \text{round\_half\_up}((2 \times 4) / 13, 2) = \text{round\_half\_up}(0.61538, 2) = \mathbf{0.62}$
- $\overline{d}_{\text{out}} = \text{round\_half\_up}(4 / 13, 2) = \text{round\_half\_up}(0.30769, 2) = \mathbf{0.31}$
- $D = \text{round}(4 / (13 \times 12), 4) = \mathbf{0.0256}$ ($2.56\%$)
- $\text{cycle\_rank} = \max(0, 4 - 13 + 9) = \mathbf{0}$
- `StudentService`: $d_{\text{in}} = 1$, $d_{\text{out}} = 2$, $d_{\text{total}} = 3$, $C_B^{\text{norm}} = 0.0227$, $PR = 0.1092$, upstream callers $= 1$, downstream reach $= 3$.

---

## Chapter 12 — Structural Risk Analysis

TRACEIQ uses the canonical seven-dimensional model **`phase2-unified-7dim-v1`** identically in `src/engine/unifiedRiskEngine.ts` and `objective2/backend/app/services/unified_risk_engine.py`.

### 12.1 Overall Score Formula and Risk Tiers

Let $w_k$ be the integer weights summing to $100$ and $d_k(G) \in [0, 1]$ be the normalized dimension score:

$$R(G) = \text{round\_half\_up}\!\left(\sum_{k=1}^{7} \text{round\_half\_up}\big(d_k(G) \cdot w_k,\; 2\big),\; 1\right)$$

**Canonical Thresholds (`UNIFIED_RISK_THRESHOLDS`):**
- `CRITICAL`: $R(G) \ge 70.0$
- `HIGH`: $50.0 \le R(G) < 70.0$
- `MEDIUM`: $25.0 \le R(G) < 50.0$
- `LOW`: $R(G) < 25.0$

**Missing / Unavailable Telemetry Guard:** When entities or topology metrics are unavailable (`assessment_status = "UNAVAILABLE"`), dimensions `1–6` are `0.0` and `broken_fragile` applies a deterministic conservative uncertainty prior $d_7 = 0.75$ ($\text{score} = \text{round\_half\_up}(0.75 \times 14, 1) = 10.5$), ensuring unverified architectures never certify `0.0` risk.

### 12.2 The Seven Dimensions, Weights, and Exact Formulas

| # | Dimension Key | Weight ($w_k$) | Exact Normalized Formula $d_k(G) \in [0, 1]$ (`clamp01`) |
| :---: | :--- | :---: | :--- |
| 1 | `coupling` | **16** | If $E_{\text{dir}} > 0$ and $V > 1$: $0.45\,\min\!\big(1, \frac{\overline{d}_{\text{total}}}{5.0}\big) + 0.30\,\min\!\big(1, \frac{\max(0, E_{\text{dir}} - (V - P))}{\max(2, V)}\big) + 0.25\,\min\!\big(1, \frac{D \cdot \min(1, V/6.0)}{0.25}\big)$ |
| 2 | `criticality` | **16** | If $E_{\text{dir}} > 0$: $0.60 \cdot \text{peak}(\text{hub}(v)) + 0.40 \cdot \text{mean\_top3}(\text{hub}(v))$ over runtime/eval nodes, where $\text{hub}(v) = 0.35\,\min\!\big(1, \frac{d_{\text{in}}(v)}{\text{inCap}}\big) + 0.35\,C_B^{\text{norm}}(v) + 0.30\,\min\!\big(1, \frac{\text{upstream}(v)}{\text{blastCap}}\big)$, $\text{inCap}=\max(3,\min(8,0.35\max(1,V-1)))$, $\text{blastCap}=\max(3,\min(10,0.5\max(1,V-1)))$ |
| 3 | `spof` | **20** | Over `OPERATIONAL_SPOF_CANDIDATE` nodes: $0.60\,\min\!\big(1, \frac{\sum \text{sevWeight}(s)}{\max(3,\min(8,0.4\max(1, N_{\text{elig}})))}\big) + 0.40\,\max_s\!\big(\min(1, \frac{\text{affected}(s)}{\max(2,\min(12,V-1))})\big)$ (`CRITICAL=1.0, HIGH=0.75, MEDIUM=0.45, LOW=0.25`) |
| 4 | `cycles` | **16** | If `cycles_count > 0` or `|cyclic_nodes| > 0` (Tarjan SCCs + simple cycles): $0.55\,\min\!\big(1, \frac{|\text{cyclic\_nodes}| / V}{0.50}\big) + 0.45\,\min\!\big(1, \frac{\max(\text{cycles\_count}, \mathbb{I}[|\text{cyclic}|>0])}{4.0}\big)$ |
| 5 | `external_exposure` | **8** | If $|\text{external}| > 0$: $0.55\,\min\!\big(1, \frac{|\text{external}|}{\max(3, 0.35\max(1, N_{\text{eval}}))}\big) + 0.45\,\min\!\big(1, \frac{|\text{internalCallerToExt}|}{\max(1, N_{\text{eval}} - |\text{evalExt}|)}\big)$ |
| 6 | `depth_propagation` | **10** | If $E_{\text{dir}} > 0$: $0.60\,\min\!\big(1, \frac{\max(0, \text{max\_depth}-1)}{5.0}\big) + 0.40\,\min\!\big(1, \frac{\text{mean\_blast\_ratio}}{0.50}\big)$, where $\text{blastRatio}(v) = \frac{\text{upstream}(v)}{\max(3, V-1)}$ |
| 7 | `broken_fragile` | **14** | $\min\!\big(1, \text{brokenSev} + \min(1 - \text{brokenSev}, \text{fragileWt} + \text{limitedPen} + \text{signalPen})\big)$, where $\text{brokenSev} = 0.45 + 0.55\min(1, \frac{\text{brokenCount}}{\max(2, 0.30\max(1,|R_{\text{valid}}|))})$ (if `brokenCount>0`), $\text{fragileWt} = \frac{0.75\,U + 0.50\,L + 0.35\,M_{\text{prov}}}{\max(2, |R_{\text{valid}}| + \text{brokenCount})}$, $\text{limitedPen} = 0.30$, $\text{signalPen} = 0.25$ |

- **Evidence Completeness (`evidence_completeness` $\in [0, 1]$):** Starts at `1.0`; degraded proportionally by unresolved/dangling/missing-provenance fraction (or `0.5` if `isLimitedArchitecture`, `-0.25` per missing signal), setting `assessment_status` (`COMPLETE`, `PARTIAL_EVIDENCE`, `INCOMPLETE_EVIDENCE`, or `UNAVAILABLE`).
- **Per-Component Local Risk Attribution (`local_7dim_exposure_v1`):** Evaluates each entity locally across the same 7 dimension weights so `RiskPrioritiesPage` and `DecisionCenter` rank components traceably. (System score is nonlinear and does not equal the sum of component scores.)
- **Heuristic Pair Edge Risk (`RiskService`):** Computes individual relationship risk in $[0, 1]$ (`0.15 + 0.35*[target SPOF] + 0.25/0.15*[target CRIT/HIGH] + 0.30*[in cycle] + 0.15*[in_deg >= 4]`) on unique ordered `(source, target)` pairs.

### 12.3 Worked Numerical Calculation (`CurdJavaDemo.zip`)

| Dimension | Weight ($w_k$) | Normalized $d_k$ | Weighted $\text{round\_half\_up}(d_k \cdot w_k, 2)$ | Observed Reason |
| :--- | :---: | :---: | :---: | :--- |
| `coupling` | 16 | `0.0814` | **1.30** | `V=13, E_dir=4, avgDeg=0.62, D=0.0256` |
| `criticality` | 16 | `0.2151` | **3.44** | Peak & top-3 runtime hubs (`StudentService`, `StudentRepo`) |
| `spof` | 20 | `0.4333` | **8.67** | 2 HIGH operational SPOFs (`StudentService`, `StudentRepo`) |
| `cycles` | 16 | `0.0000` | **0.00** | Acyclic (`0` cycles) |
| `external_exposure` | 8 | `0.0000` | **0.00** | `0` external systems |
| `depth_propagation` | 10 | `0.3200` | **3.20** | Max chain depth `3` tiers |
| `broken_fragile` | 14 | `0.0000` | **0.00** | `0` broken/unresolved/low-conf (`completeness=1.0`) |
| **Total System Risk** | **100** | — | **16.6 (LOW)** | `1.30+3.44+8.67+3.20 = 16.61` $\to$ `16.6` |

---

## Chapter 13 — Single Points of Failure

Implemented in `SpofService.detect_spofs()` (`objective2/backend/app/services/spof_service.py`) and mirrored in `Objective2AnalysisEngine.analyzeArchitecture()` (`src/engine/objective2AnalysisEngine.ts`).

### 13.1 Directed Counterfactual Articulation + Shared-Sink Algorithm

1. **Counterfactual Transit Articulation ($G_{\text{dep}} \setminus \{v\}$):**
   For each node $v \in V$:
   - Collect candidate upstream callers $S = \text{Ancestors}_{G_{\text{dep}}}(v)$ and candidate downstream targets $T = \text{Descendants}_{G_{\text{dep}}}(v)$.
   - For each $s \in S$, run BFS on $G_{\text{dep}} \setminus \{v\}$ to find `visitedWithoutV`.
   - Every pair $(s, t)$ where $t \in \text{Desc}(s) \cap T$ and $t \notin \text{visitedWithoutV}$ is a **transitively severed path** (`is_transit_spof = True`), recorded with baseline shortest paths traversing $v$.
2. **Shared Terminal Sink Detection (`is_shared_sink_spof`):**
   True when `(v.type in {"Database", "External System"} or out_degree(v) == 0)` **AND** `distinct_direct_callers(v) >= 2`. Parallel edges from the same caller count as `1` distinct caller so multi-edge extractions never invent false fan-in SPOFs.
3. **Three-Way Eligibility Classification (`componentClassifier`):**
   - `OPERATIONAL_SPOF_CANDIDATE` (`is_spof = True`): Dependency-critical **AND** `operational_spof_eligible == True` (`RUNTIME_SERVICE`, `DATASTORE`, `EXTERNAL_SYSTEM`).
   - `STRUCTURAL_ARTICULATION_ONLY` (`is_spof = False`): Transit bridge that is a non-runtime artifact (e.g., DTO/interface).
   - `DEPENDENCY_CRITICAL_ARTIFACT` (`is_spof = False`): Shared non-runtime utility/module (`logger-service`, types).
   - `NON_SPOF` (`is_spof = False`): Peripheral leaf or redundant path component.
4. **Severity Classification:**
   - `CRITICAL`: `disconnected_paths_count >= 5` or (`is_shared_sink_spof` and `distinct_direct_callers >= 4`)
   - `HIGH`: `disconnected_paths_count >= 2` or `distinct_direct_callers >= 2`
   - `MEDIUM`: other `is_spof = True` (`NONE` when `is_spof = False`).

### 13.2 False-Positive Limitations

TRACEIQ explicitly discloses that SPOF flags represent **static topological single-point dependencies**, not measured runtime availability (`SLA`). Active-active Kubernetes replicas, multi-AZ database clustering, and fallback caches are outside static code visibility unless declared as separate architectural nodes.

---

## Chapter 14 — Blast Radius and Impact Analysis

### 14.1 Transposed Dependency Graph Traversal ($G_{\text{dep}}^T$)

If edge `(u, v)` exists in $G_{\text{dep}}$ ($u$ calls/depends on $v$), then failure or breaking interface changes on $v$ propagate **upstream** to $u$. TRACEIQ constructs the reverse adjacency map:

$$G_{\text{dep}}^T = (V, E_{\text{dir}}^T), \qquad E_{\text{dir}}^T = \{(v, u) \mid (u, v) \in E_{\text{dir}}\}$$

### 14.2 Exact Traversal Implementation

- **Node-level Upstream Callers (`MetricsService` / `Objective2AnalysisEngine`):** Sorted `nx.ancestors(G_dep, c)` in Python and breadth-first queue traversal over `inAdj` (`getReachableSorted`) in TypeScript. `direct_callers` represent Hop-1 dependents; `upstream_callers` equal total transitive blast radius (`BlastRadius(c)`).
- **Multi-Target Diff Impact (`computeImpactAnalysis` in `src/engine/structuralRiskEngine.ts`):** Builds `upstreamMap` on `G_dep`, collects directly added/removed/modified nodes and edge endpoints, and executes **Breadth-First Search (BFS)** with a `visited` set per directly changed node to collect `potentiallyImpactedNodes` and human-readable `propagationPaths`.
- **Worked Example (`CurdJavaDemo`):** Selecting `MySQL Database (student)` shows direct caller `StudentRepo` (Hop 1) and transitive upstream blast radius `["studentcontroller", "studentrepo", "studentservice"]` (`3` upstream components).

---

## Chapter 15 — Change Simulation and Remediation

Implemented identically in `src/engine/changeSimulatorEngine.ts` and `objective2/backend/app/services/simulation_service.py` (`POST /api/v1/simulate`).

### 15.1 Isolated Sequential Pipeline ($M_0 \to M_1 \to \dots \to M_n$)

1. **Deep-Clone Guarantee:** `deepClone(model)` (`JSON.parse(JSON.stringify(...))` in TS; `copy.deepcopy` in Python) guarantees zero mutation to the active workspace or files.
2. **Atomic Pre-Flight Validation:** Supports `add_component`, `remove_component`, `add_dependency`, `remove_dependency`. Any invalid action (duplicate ID, missing endpoint, missing relationship ID) throws `SimulationValidationError` (HTTP `400`) before scoring, leaving `M_0` unchanged. Deterministic fallback IDs use FIPS 180-4 SHA-256 (`sim-comp-*`, `sim-rel-*`).
3. **Sequential Pure Scoring:** Each mutation produces intermediate snapshot $M_i$, evaluated by pure Objective 2 (`phase2-unified-7dim-v1`):
   $$\Delta R_i = \text{round\_half\_up}\big(R(M_i) - R(M_{i-1}),\; 1\big), \qquad \sum_{i=1}^{n} \Delta R_i = \text{round\_half\_up}\big(R(M_n) - R(M_0),\; 1\big)$$
   Because interaction effects depend on mutation order (`is_order_dependent = true`), results are recorded in **`modeled_risk_ledger`** accompanied by `SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE` explicitly disclosing non-causal modeled order dependence (`causal_risk_ledger` is retained solely as a deprecated backward-compatible schema alias containing identical entries).

### 15.2 Separate `CallerBreakageExposure`

When `remove_component` deletes a dependency target while baseline upstream callers remain active (without removing their dependency), those severed baseline contracts are recorded in `broken_dependencies` and quantified **separately** from canonical Objective 2 risk (`computeCallerBreakageExposure` / `compute_caller_breakage_exposure`):

$$\text{penalty} = \min\big(25.0,\; 8.0 \cdot |\text{broken\_dependencies}|\big)$$
$$\text{floor\_score} = \min\big(100.0,\; \text{round\_half\_up}(R(M_0) + \text{penalty},\; 1)\big)$$
$$\text{exposure\_adjusted\_score} = \max\big(R(M_n),\; \text{floor\_score}\big)$$

### 15.3 Remediation Projection (`Objective4DecisionEngine`)

`src/engine/objective4DecisionEngine.ts` synthesizes concrete structural remediation presets (`Decouple Hub`, `Eliminate SPOF`, `Prune Coupling`) and runs them through `ChangeSimulatorEngine.simulateChange()` to compare Current vs. Proposed Mutation vs. Projected Outcome without modifying disk files.

---

## Chapter 16 — Evidence and Confidence Classification

Every reconstructed relationship carries a `RelationshipState` derived in `reconstructArchitecture()` (`architectureReconstructor.ts`) and `EvidenceClassificationViews.tsx`:

| State | Derivation Rule | Examples |
| :--- | :--- | :--- |
| **`CONFIRMED`** | Resolved internal/external (`RESOLVED_INTERNAL` / `RESOLVED_EXTERNAL` or unspecified non-unresolved) with `HIGH` confidence and source-file/line citation | Exact import/call/annotation (`StudentController -> StudentService`, `StudentService -> StudentRepo`) |
| **`INFERRED`** | `MEDIUM` confidence framework/config inference or Spring Data external superinterface CRUD call | Property-placeholder HTTP client target, blueprint inference |
| **`UNRESOLVED`** | `resolutionStatus` is `UNRESOLVED` or `AMBIGUOUS` (dynamic URL, `importlib`/`import(var)`, ambiguous overload) | `restTemplate.getForObject(dynamicUrl, ...)`, `client.Do(req)` on runtime string |

Each `SourceEvidence` object stores `file`, 1-indexed `line` / `lineEnd` / `lineRange`, redacted `snippet`, `method`, `confidence` / `confidence_label` / `confidence_score`, `resolutionStatus`, and `unresolvedReason`. Users can click any node or edge in the Architecture Graph, Evidence Catalog, or Decision Center -> Evidence to inspect exact line-numbered code blocks, with secrets masked as `[REDACTED]`.

---

## Chapter 17 — AI Copilot and Context Retrieval

Implemented across `objective2/backend/app/assistant/` and `src/components/assistant/TraceIQAssistant.tsx` / `src/services/assistantApiClient.ts`.

1. **Zero-Latency Fast-Path Interception:** `quickResponseService.ts` (client) and `quick_response.py` (backend) immediately answer greetings (`Hi`, `Hello`) and reject accidental keyboard-walk gibberish (`asdfghjkl`, `aaaaa11111`) with 0 LLM tokens, while explicitly whitelisting short technical terms (`API?`, `SPOF?`, `sql?`, `auth?`).
2. **Authoritative Grounding & Content-Addressed SHA-256 Cache (`ContextRetrievalService`):**
   - Incoming workspace payloads are re-analyzed server-side via NetworkX `AnalysisPipeline` (never trusting client metric numbers blindly).
   - Cached in `_analysis_cache` (`MAX_CACHE_ENTRIES = 50`) using deterministic insertion-order-independent key:
     $$\text{CacheKey} = \text{project\_id} : \text{SHA256}\big(\text{JSON}_{\text{canonical}}(M)\big)$$
     over sorted entities, sorted relationships, canonicalized evidence, unresolved/external lists, and schema/formula versions (`phase2-unified-7dim-v1`, `phase2.1-explainable-v1`).
3. **Prompt Construction & Injection Defense (`PromptBuilder`):**
   - Wraps facts inside `<untrusted_architecture_context integrity="data-only">` instructing the model to treat repo strings/paths as passive data only.
   - Enforces natural **~20–60 word** default replies without rigid boilerplate headings, switching to structured deep-dive mode only on explicit triggers (`explain in detail`, `technical analysis`, `dependency chain`, `step by step`, etc.).
4. **Dual-Provider Multi-Key Failover (`FailoverManager` + `MultiKeyManager`):**
   - Active sequence: **Groq Cloud Primary (`openai/gpt-oss-120b`)** -> **Google Gemini Backup (`gemini-2.5-flash`)** (xAI Grok & OpenAI providers remain modularly preserved outside the active sequence).
   - `429` rate limits trigger bounded backoff cooldowns (`5s–300s`); `401/403` disqualifies invalid keys; runtime registration (`POST /api/v1/assistant/register-key`) enforces `TRACEIQ_ADMIN_TOKEN` constant-time HMAC check, `10/min` IP rate limiting, key-prefix format validation, and last-4-character masking (`...xxxx`).
5. **Hardened SSE Streaming (`DisconnectAwareStreamingResponse`, Workstream C):**
   - `iter_sse_events_with_heartbeat` uses `asyncio.wait` (`12.0s` default `SSE_HEARTBEAT_INTERVAL_SECONDS`) to yield `: heartbeat\n\n` comments without cancelling slow upstream reads.
   - Shielded `anyio.CancelScope(shield=True)` guarantees `body_iterator.aclose()` cleanup on ASGI `< 2.4` and `>= 2.4` client disconnects.
   - Frontend `streamAssistantQuery` forwards `AbortSignal` (`TraceIQAssistant.tsx` aborts on drawer close, clear chat, and unmount) and validates terminal `'done'` / `'end'` frames (rejecting unexpected EOF cleanly).

---

## Chapter 18 — Decision Center and User Interface

The workspace UI consists of a **persistent left Sidebar** (`w-64`), zero horizontal top header bar (`TopHeader` removed), a floating **TraceIQ AI Copilot** launcher, and responsive pages:

- **Sidebar Navigation (`Sidebar.tsx`):**
  - Top Brand / Home button (`sidebar-home-btn` -> Landing Page), `Current System` badge showing active repository + source type/file count, compact `Search...` (`Ctrl+K`) trigger, main analysis views (`Analyze`, `Compare`, `Architecture Graph`, `Dependencies`, `Repository Inventory`, `Risk Analysis`, `Impact Analysis`, `Evidence`, `Change Simulator`), **4 consolidated Decision Center links**, `Reports`, and bottom `TraceIQ • Workspace Ready` bar with System Activity notifications popover.
- **Four Decision Center Pillars (`decisionSections.ts`, `DecisionCenterShell.tsx`):**
  1. **1. Overview (`decision-overview`):** `ExecutiveOverviewPage` — system status, component/edge telemetry, structural risk gauge, top bottlenecks, and pending decisions.
  2. **2. Architecture (`decision-architecture`):** Graph & Execution Path (`ArchitecturePage` + `ExecutionPathInspector` + resizable `ArchitectureDetailsPanel` divider), plus sub-tabs `Architecture Topology` (`ArchitectureTopologyPage`) and `Dependencies` (`DependenciesPage`).
  3. **3. Risk & Decisions (`decision-priorities`):** Ranked `Risk Priorities`, `Risk Findings` (`RiskAnalysisPage`), `Change Propagation` (3-step blast radius ribbon), `Change Simulator` (`ChangeSimulatorPage`), `Remediation Projection` (3-box before/after outcome), and `Service Insights` (component dossiers + checklists).
  4. **4. Evidence (`decision-evidence`):** `Source Evidence` (`SourceEvidencePage` with line-numbered code viewer), `Relationship Classifications` (`CONFIRMED`/`INFERRED`/`UNRESOLVED` filter matrix), and `Execution & Risk Traceability` (`EvidenceClassificationViews.tsx`).

---

## Chapter 19 — Comprehensive Reporting System

Implemented in `src/reporting/` powered by one canonical immutable document (`TraceIQReportDocument`, schema **`traceiq-report-v1.0`**) constructed by `buildComprehensiveReport()` (`src/reporting/reportBuilder.ts`).

### 19.1 Canonical 13 Sections

| # | Section ID | Report Section Title | Data Content |
| :---: | :--- | :--- | :--- |
| 1 | `executive-summary` | Executive Summary | Plain-language summary, top findings, major risks, key recommendations |
| 2 | `project-profile` | Project Profile and Analysis Scope | Languages detected, file/folder counts, scope/limitations notes |
| 3 | `analysis-methodology` | Analysis Methodology | Static boundary disclosure, classification & simulation methodology |
| 4 | `architecture-overview` | Architecture Overview | Category counts, key dependency chains, embedded PNG diagram (`renderArchitectureDiagramPng`) |
| 5 | `component-inventory` | Component and Service Inventory | Roles, technologies, source origin, degree, local risk score, SPOF status |
| 6 | `dependency-analysis` | Dependency Relationship Analysis | Protocols, classifications, source file + line ranges, extraction methods |
| 7 | `execution-flow-analysis` | Execution Flow Analysis | Static execution entry points, step sequences, branches, unresolved gaps |
| 8 | `structural-metrics` | Structural Metrics and Complexity | $V, E_{\text{dir}}, P, D, \overline{d}_{\text{total}}, \overline{d}_{\text{out}}$, cycles, `cycle_rank` + plain explanations |
| 9 | `risk-assessment` | Risk Assessment | `phase2-unified-7dim-v1` score, completeness, 7 dimension breakdown, findings |
| 10 | `critical-components-spofs` | Critical Components and Single Points of Failure | SPOF count, distinct callers, blast radius, betweenness, PageRank, consequences |
| 11 | `blast-radius-impact` | Blast Radius and Impact Analysis | Direct/transitive dependents, downstream targets, affected execution paths |
| 12 | `change-simulation-recommendations` | Change Simulation and Recommendations | User simulation or remediation preview, modeled ledger, security env-var & operational recs |
| 13 | `evidence-limitations-conclusion` | Evidence, Limitations, and Conclusion | Redacted source citations, unresolved links, blind spots, next steps |

### 19.2 Multi-Format Exporters & Preview Cleanup

- **In-App Preview (`ReportsPage.tsx`):** Clean full-width (`max-w-6xl`) 13-section layout with compact top section-jump `<select>` and `Export JSON` / `Export DOCX` / `Export PDF` / `Print` buttons (historical baseline comparison controls and cluttered left TOC sidebar removed).
- **PDF (`pdfExporter.ts`):** Uses `jspdf` + `jspdf-autotable` (`tableWidth: usableW`, `showHead: 'everyPage'`, `0` width warnings). Generates Cover Page 1 -> dynamic Page 2 Table of Contents -> embedded topology diagram + Sections `1–13` -> post-pass exact `Page X of N` & TOC page number stamping.
- **DOCX (`docxExporter.ts`):** Uses `docx` with `HeadingLevel.HEADING_1/2`, Word `TableOfContents` + Section Summary table, `updateFields: true`, embedded Canvas PNG media, and running headers/footers (validated with JSZip OOXML checks + Microsoft Word COM rendering).
- **JSON (`jsonExporter.ts`):** Exports formatted canonical JSON verified by `validateExportedReportJson()`.

---

## Chapter 20 — Data Management

### 20.1 Backend SQLite Persistence (`objective2/backend/app/models/database.py`)

Connected via SQLAlchemy (`OBJECTIVE2_DB_URL`, default `sqlite:///./objective2.db`).

```mermaid
erDiagram
    PROJECTS ||--o{ ANALYSIS_RUNS : "project_id"
    PROJECTS {
        string id PK
        string name
        string version
        datetime created_at
        datetime updated_at
        text architecture_json
    }
    ANALYSIS_RUNS {
        string id PK
        string project_id FK
        datetime analyzed_at
        int critical_count
        int high_risk_count
        int spof_count
        string complexity_rating
        text result_json
    }
```

### 20.2 Schema Versioning, Legacy Safety & Client Storage

- **Legacy Record Detection (`_normalize_loaded_analysis_record` in `api/endpoints.py`):** Historical SQLite rows lacking `system_risk` are tagged `legacy-pre-phase2` (`is_legacy_record=True`), and Phase 2.0 rows lacking `component_attributions` are tagged `phase2.0-unified-v1` — preserving DB history unmodified unless `?reanalyze=true` recomputes in memory.
- **In-Memory Caches:** `_LATEST_ANALYSIS_CACHE` (`api/endpoints.py`) and SHA-256 keyed `_analysis_cache` (`MAX_CACHE_ENTRIES=50` in `ContextRetrievalService`). Conversation history in `conversation_service.py` is session-scoped in memory.
- **Client `localStorage` (`reportHistoryStore.ts`):** Stores up to `15` compact report snapshots (`traceiq.report.history.v1`, truncating oversized `rawJsonString > 50 KB` or `inventory.files > 250` with an FNV-1a model fingerprint) used programmatically by comparison/history helpers (`ComparePage` / `reportComparison.ts`).

---

## Chapter 21 — Backend and Frontend Implementation

### 21.1 Key Backend API Endpoints (`objective2/backend/app/`)

| Endpoint | Module | Purpose |
| :--- | :--- | :--- |
| `GET /` / `GET /api/v1/health` | `main.py` / `api/endpoints.py` | Service status & health check |
| `GET /api/v1/demo` | `api/endpoints.py` | Returns built-in 13-node, 20-edge `DEMO_ARCHITECTURE` |
| `POST /api/v1/architecture/import` | `api/endpoints.py` | Validates & persists blueprint `ArchitectureModel` to `projects` |
| `POST /api/v1/codebase/upload` | `api/endpoints.py` | Extracts `.zip` via `CodebaseService` + runs `AnalysisPipeline` + saves SQLite |
| `POST /api/v1/analyze` | `api/endpoints.py` | Runs `AnalysisPipeline` on JSON `ArchitectureModel` + saves `analysis_runs` |
| `GET /api/v1/projects/{id}/analysis` *(+ `/metrics`, `/critical-components`, `/spofs`, `/complexity`, `/risk-analysis`)* | `api/endpoints.py` | Fetches latest cached/SQLite analysis with optional `?reanalyze=true` |
| `POST /api/v1/simulate` | `api/endpoints.py` | Runs isolated sequential `SimulationService.simulate_change()` (`400` on invalid mutations) |
| `GET /api/v1/assistant/status` | `assistant/endpoints.py` | Sanitized provider/key-pool readiness (last-4 masked) |
| `POST /api/v1/assistant/chat` & `/stream` | `assistant/endpoints.py` | Non-streaming JSON or SSE heartbeat-guarded streaming responses |
| `POST /api/v1/assistant/reset` & `/register-key` | `assistant/endpoints.py` | Clears session history / registers runtime key under `X-Admin-Token` + rate limit |

### 21.2 Frontend Entry Points, Proxying & Startup Isolation

- `src/main.tsx` -> `src/App.tsx`: Hash-based SPA routes (`#landing`, `#/analyze`, `#/compare`, `#/architecture`, `#/dependencies`, `#/inventory`, `#/risk`, `#/impact`, `#/evidence`, `#/simulator`, `#/decision*`, `#/reports`) with `popstate` browser back/forward support.
- `vite.config.ts`: Proxies `/api` to `http://127.0.0.1:8001` during local development on port `5173`.
- **Desktop Size Isolation (`scripts/start-traceiq.ps1`):** Copies source into `%TEMP%\traceiq-live-runtime` (verifying `node_modules` dependency stamps & Python 3.13 `.venv` health) so the authoritative Desktop repository stays clean (~`29.08 MiB`, `0` `node_modules`/`.venv`/`dist` directories).

---

## Chapter 22 — Testing and Evaluation

### 22.1 Verification Suites Executed and Verified

All verification runs below executed against the final codebase (`%TEMP%\traceiq-live-runtime` synced from Desktop, `HEAD=17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`):

| Suite | Scope Verified | Latest Observed Result |
| :--- | :--- | :--- |
| `tsc -b && vite build` | Root TypeScript type-check & production Vite bundle | **PASSED** (`2256` modules, `704ms`) |
| `pytest tests -q` (`objective2/backend`) | Backend Graph, Risk, SPOF, Simulation, SSE, Failover, SHA-256 cache, Upload | **129 passed, 2 skipped** |
| [scripts/test-final-refinement.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test-final-refinement.ts) | `CurdJavaDemo` accuracy (`13` ents, `18` `CONFIRMED` rels, `7/7` paths), secret redaction across model/JSON/PDF/DOCX/UI, headerless 9-route UI, `Ctrl+K`, live PDF/DOCX/JSON downloads | **5 passed, 0 failed** |
| [scripts/test-phase6-reporting.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test-phase6-reporting.ts) | 13 report sections, empty guards, PDF/DOCX/JSON parity, Word 16 COM render (`17` pages, `17` tables, PNG diagram), 65-node stress test (`0` width warnings) | **13 passed, 0 failed** |
| [scripts/test-phase5-decision-center.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test-phase5-decision-center.ts) | 4-pillar Decision Center tabs, deep links, graph/inspector state retention, `CurdJavaDemo` upload (`18 CONFIRMED, 0 INFERRED, 0 UNRESOLVED`), 4-link sidebar | **8 passed, 0 failed** |
| [scripts/test-phase4-resizable-inspector.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test-phase4-resizable-inspector.ts) | Pointer & keyboard resizing, clamp constraints (`>=280px` / `>=360px`), reset, narrow responsive layout | **11 passed, 0 failed** |
| [scripts/run_phase5_regression_tests.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/run_phase5_regression_tests.ts) | Built-in ZIP, `CurdJavaDemo`, Python app, multi-module Maven, `1,234`-file stress (`<2s`), 30-level nesting, cycles, corrupt ZIP, A->B->A upload isolation, downstream parity, determinism | **12 passed, 0 failed** |
| [scripts/verify_browser_graph.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/verify_browser_graph.ts) | Headless Chrome mount & zero console/page errors | **PASSED** (`0` errors) |
| [scripts/test-phase2-springboot.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test-phase2-springboot.ts) | Spring Boot `@RestController`, `@Component`/`@Bean`, DI, JPA, Feign, RestTemplate/WebClient, Kafka, `CurdJavaDemo` | **9 passed, 0 failed** |
| [scripts/test-phase3-execution-flow.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test-phase3-execution-flow.ts) | Static execution flow reconstruction across Java/Python/TS/async/cycle guards/`CurdJavaDemo` | **13 passed, 0 failed** |
| [scripts/test_phase2_java.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test_phase2_java.ts), [test_phase3_python.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test_phase3_python.ts), [test_phase4_ts.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test_phase4_ts.ts) | Java (`23/23`), Python (`12/12`), TypeScript (`12/12`) symbol resolution & `NEG-01..08` | **47 passed, 0 failed** |
| [scripts/test-phase7-csharp.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test-phase7-csharp.ts) & [scripts/test-phase8-go.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test-phase8-go.ts) | C# / ASP.NET Core / EF Core (`10/10`) and Go / Gin / Echo / GORM / goroutines (`10/10`) *(static-only; no local `.NET`/`Go` compilers)* | **20 passed, 0 failed** |
| [scripts/test-cross-engine-parity.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test-cross-engine-parity.ts) | TypeScript vs. Python parity across `16` synthetic & real repos (`CurdJavaDemo=16.6`, `microservices-demo=33.6`, `startupsense=25.0`), `14` `ROUND_HALF_UP` boundaries, `11` simulation scenarios | **PASSED** (`0` mismatches) |

### 22.2 Reconstruction Accuracy Benchmark (`scripts/evaluate_accuracy.ts`)

TRACEIQ evaluates precision, recall, and $F_1$ **exclusively in its offline evaluation benchmark runner** (`scripts/evaluate_accuracy.ts` and `src/engine/qualityMetrics.ts`) against `evaluation/ground_truth/*.json` — not during live runtime repository uploads where no external ground truth exists.

$$\text{Precision} = \frac{TP}{TP + FP}, \qquad \text{Recall} = \frac{TP}{TP + FN}, \qquad F_1 = \frac{2 \cdot \text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}}$$

*(Zero denominators yield `1.0` only when `TP=FP=FN=0`, else `0.0`. Ground truth status is explicitly marked `NOT_INDEPENDENT`, and confidence calibration is marked `NOT_MEASURABLE_INSUFFICIENT_LABELED_OUTCOMES`.)*

Measured Phase 7 benchmark (`phase7-set-based-ir-v1`, alias/route-aware):
- **`CurdJavaDemo` (`CLASS_AND_ROUTE`):** Entities `13/13` (`P=100.0%, R=100.0%, F1=100.0%`); Relationship Pairs `11/2/0` (`P=84.6%, R=100.0%`); Exact Typed `11/7/0` (`P=61.1%, R=100.0%`); Direction `100.0%` (`11/11`); Type `100.0%` (`11/11`).
- **`AI-Customer-Feedback-Analyzer` (`MODULE_AND_BOUNDARY`):** Entities `3/1/0` (`P=75.0%, R=100.0%`); Rel Pairs `2/0/0` (`P=100.0%, R=100.0%`); Exact Typed `1/1/1` (`P=50.0%, R=50.0%`); Direction `100.0%`; Type `50.0%`.
- **`nodejs_microservice` (`MACRO_SERVICE_AND_INFRA`):** Alias Entities `7/50/0` (`P=12.3%, R=100.0%`, `50` omitted fine-grained APIs/DTOs/handlers vs 7-node coarse GT); Rel Pairs `11/87/0` (`P=11.2%, R=100.0%`; coarse-core pair `P=91.7%`); Direction `100.0%` (`11/11`); Type `100.0%` (`11/11`).

---

## Chapter 23 — Installation and Execution

### 23.1 Prerequisites & Environment Variables

- **Supported Runtimes:** Node.js (`npm`), Python `3.13` (recommended to match pinned `objective2-backend-pip-freeze.txt` / `.cp313` wheels), Windows PowerShell 5.1+, and Google Chrome (only for running Puppeteer UI test scripts).
- **Environment Configuration (`objective2/backend/.env`, excluded from Git):**
  ```env
  PRIMARY_AI_PROVIDER=groq
  GROQ_API_KEY=your-groq-api-key
  GROQ_MODEL=openai/gpt-oss-120b
  GEMINI_API_KEY=your-gemini-api-key
  GEMINI_MODEL=gemini-2.5-flash
  TRACEIQ_ADMIN_TOKEN=your-secure-admin-token
  # Optional overrides:
  # OBJECTIVE2_DB_URL=sqlite:///./objective2.db
  # SSE_HEARTBEAT_INTERVAL_SECONDS=12.0
  # MAX_REGISTRATIONS_PER_MINUTE=10
  ```

### 23.2 Unified Startup & Shutdown Commands

- **Unified Recommended Startup (`npm start`):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/start-traceiq.ps1
  ```
  1. Stops existing listeners on ports `5173` and `8001`.
  2. Mirrors source into `%TEMP%\traceiq-live-runtime` (never polluting the Desktop repo with `node_modules`/`.venv`).
  3. Checks `.traceiq-node-deps.stamp` & required packages (`jspdf`, `jspdf-autotable`, `docx`, `jszip`, `@xyflow\react`), running `npm ci` automatically if missing/stale.
  4. Checks Python `3.13` `.venv` health (`fastapi, pydantic_core, pytest`) & `.traceiq-py-deps.stamp`, creating/installing packages cleanly if missing/stale.
  5. Starts FastAPI backend at `http://127.0.0.1:8001` (OpenAPI docs at `/docs`) and Vite frontend at `http://127.0.0.1:5173/`.
- **Optional Flags:**
  - `scripts/start-traceiq.ps1 -PrepareOnly` (syncs runtime and verifies dependencies without launching background server processes).
  - `scripts/start-traceiq.ps1 -RefreshDependencies` (forces fresh `npm ci` and `.venv` rebuild).
  - `npm stop` (`scripts/start-traceiq.ps1 -Stop`) terminates active listeners on ports `5173` and `8001`.

### 23.3 Troubleshooting

- **Missing PDF Export Package (`Failed to resolve import "jspdf-autotable"`):** Run `scripts/start-traceiq.ps1` (or pass `-RefreshDependencies`) so `%TEMP%\traceiq-live-runtime\node_modules` re-syncs with `package-lock.json`.
- **`pydantic_core._pydantic_core` ImportError:** Occurs if Python `3.14` overwrites a `.cp313` `.venv`. `start-traceiq.ps1` automatically selects Python `3.13` and rebuilds `.venv` cleanly when probed unhealthy.

---

## Chapter 24 — Limitations, Future Scope and Conclusion

### 24.1 Current Limitations

1. **Static-Only Analysis Boundary:** Reflection, runtime dependency registries, dynamic proxy generation, encrypted/obfuscated configs, and external runtime traffic patterns cannot be observed statically.
2. **Framework & Language Coverage Boundaries:** Deep AST-like analyzers cover Java/Spring Boot, Python, TypeScript/JS, C#/ASP.NET Core, and Go; other languages detected in inventory (`.rb`, `.php`, `.rs`, `.dart`, `.cpp`) receive file inventory cataloging only.
3. **Host Compiler Constraints:** Neither `.NET SDK` (`dotnet`) nor `Go SDK` (`go`) was installed on the test host, so C# and Go verification relies on static fixture suites and full pipeline E2E tests rather than compiler execution.
4. **Diagram Rendering Limits:** `diagramRenderer.ts` caps exported Canvas diagrams at `45` nodes to preserve legibility and returns `null` when executed in headless Node environments lacking HTML5 Canvas.
5. **Evaluation Corpus Independence:** Ground-truth specifications in `evaluation/ground_truth/` are internal regression corpora (`NOT_INDEPENDENT`) without labeled outcomes for confidence calibration.
6. **AI Copilot Constraints:** Requires valid Groq or Gemini API credentials for non-greeting architectural Q&A; output explanations depend on external LLM availability when both providers hit quota exhaustion.

### 24.2 Future Scope *(Not Currently Implemented)*

- **Runtime Telemetry Fusion:** Ingesting OpenTelemetry / Prometheus / Istio service meshes to weight `G_dep` edges by actual QPS, error rates, and latency budgets.
- **Compiler / LSP Integration:** Optional Tree-sitter WASM or Language Server Protocol bridges for full cross-module generic type inference.
- **CI/CD Gatekeeping:** GitHub Actions / CLI PR diff mode blocking merges when structural risk delta exceeds team thresholds or introduces new operational SPOFs.
- **Expanded Ecosystem Analyzers:** Deep extraction for Rust (Actix/Axum), Ruby on Rails, Kotlin/Ktor, and Kubernetes Helm/Terraform IaC graphs.
- **External Independent Benchmark Suite:** Curating double-blind multi-organization open-source architecture ground truths with line-level evidence references.

### 24.3 Conclusion

TRACEIQ demonstrates how deterministic static extraction, semantic graph projection, exact cross-language mathematical parity (`phase2-unified-7dim-v1`), counterfactual SPOF reachability, non-destructive sequential change simulation, redacted 13-section reporting, and grounded LLM reasoning can work together in a unified engineering platform. Every score, path, risk delta, and diagram in TRACEIQ remains auditable directly back to repository source files and explicit mathematical definitions.

---

## Master Formula and Heuristic Inventory

All mathematical expressions, constants, weights, and heuristics verified directly from repository source files.

| Formula ID | Name | Mathematical Representation / Exact Expression | Key Variables | Implementation | Inputs -> Outputs | Worked Example (`CurdJavaDemo` or Unit) | Validation | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`F-01`** | **Decimal Half-Up Rounding** | `round_half_up(x, k)` using exact decimal digits with ties $\ge 5$ rounded away from `0` | $x \in \mathbb{R}$, $k \in \mathbb{Z}_{\ge 0}$ decimals | `roundHalfUp` (`unifiedRiskEngine.ts`), `round_half_up` (`unified_risk_engine.py`) | `(float, decimals)` $\to$ `float` | `round_half_up(0.125, 2) = 0.13`, `round_half_up(1.225, 2) = 1.23` | `test-cross-engine-parity.ts` (`14/14`), `test_metric_explanations.py` | **Implemented** |
| **`F-02`** | **In/Out/Total Degree** | $d_{\text{in}}(v)=\sum_u A_{uv}$, $d_{\text{out}}(v)=\sum_w A_{vw}$, $d_{\text{total}}(v)=d_{\text{in}}(v)+d_{\text{out}}(v)$ | $A_{uv} \in \{0,1\}$ on $G_{\text{dep}}=(V, E_{\text{dir}})$ | `MetricsService.calculate_all_metrics`, `Objective2AnalysisEngine.analyzeArchitecture` | `G_dep` $\to$ per-node degrees | `StudentService`: $d_{\text{in}}=1, d_{\text{out}}=2, d_{\text{total}}=3$ | `test-phase6-metrics.ts`, `test_graph_analysis.py` | **Implemented** |
| **`F-03`** | **Average Total Degree** *(alias `average_degree`)* | $\overline{d}_{\text{total}} = \text{round\_half\_up}(\frac{2 E_{\text{dir}}}{V}, 2)$ (`0` if $V=0$) | $V = |V|$, $E_{\text{dir}} = |E_{\text{dir}}|$ unique pairs | `ComplexityService.analyze_complexity`, `Objective2AnalysisEngine` | `(V, E_dir)` $\to$ scalar (`2` dec) | `CurdJavaDemo` ($V=13, E_{\text{dir}}=4$): `0.62` | `test-phase6-metrics.ts` (`Boundary A/B`) | **Implemented** |
| **`F-04`** | **Average Out-Degree** | $\overline{d}_{\text{out}} = \text{round\_half\_up}(\frac{E_{\text{dir}}}{V}, 2)$ (`0` if $V=0$) | $V = |V|$, $E_{\text{dir}} = |E_{\text{dir}}|$ | `ComplexityService.analyze_complexity`, `Objective2AnalysisEngine` | `(V, E_dir)` $\to$ scalar (`2` dec) | `CurdJavaDemo` ($4 / 13$): `0.31` | `test-phase6-metrics.ts` | **Implemented** |
| **`F-05`** | **Directed Graph Density** | $D = \text{round}(\frac{E_{\text{dir}}}{V(V-1)}, 4)$ (`0` if $V \le 1$) | $V, E_{\text{dir}}$ on $G_{\text{dep}}$ | `ComplexityService.analyze_complexity`, `Objective2AnalysisEngine` | `(V, E_dir)` $\to D \in [0,1]$ | `CurdJavaDemo`: $4/(13\cdot 12) = 0.0256$ | `test-phase6-metrics.ts`, `test_metric_explanations.py` | **Implemented** |
| **`F-06`** | **Topological Cycle Rank** *(alias `cyclomatic_complexity`)* | $\text{cycle\_rank} = \max(0,\; E_{\text{undir}} - V + P)$ | $E_{\text{undir}} = |E(G_{\text{undir}})|$, $V$, $P=$ WCCs | `ComplexityService.analyze_complexity`, `Objective2AnalysisEngine` | `G_dep, G_undir` $\to \mathbb{Z}_{\ge 0}$ | `CurdJavaDemo`: $4 - 13 + 9 = 0$; Reciprocal pair: $1 - 2 + 1 = 0$ | `test-phase6-metrics.ts` (`7/7` topologies + reciprocal) | **Implemented** |
| **`F-07`** | **Normalized Brandes Betweenness** | $C_B(v)=\sum_{s\neq v\neq t}\frac{\sigma_{st}(v)}{\sigma_{st}}$, $C_B^{\text{norm}}(v)=\frac{C_B(v)}{(V-1)(V-2)}$ ($V>2$) | $\sigma_{st}$ shortest paths count in $G_{\text{dep}}$ | `MetricsService` (`nx.betweenness_centrality`), `Objective2AnalysisEngine` | `G_dep` $\to$ $[0,1]$ (`4` dec) | `StudentService`: `0.0227` | `test-cross-engine-parity.ts` | **Implemented** |
| **`F-08`** | **PageRank (Power Iteration)** | $PR_{k+1}(u)=\frac{1-d}{V} + d\big(\sum_{v\in \text{In}(u)}\frac{PR_k(v)}{d_{\text{out}}(v)} + \frac{1}{V}\sum_{d_{\text{out}}(w)=0} PR_k(w)\big)$ | $d=0.85, \epsilon=10^{-6}, \text{max\_iter}=200$ | `MetricsService`, `Objective2AnalysisEngine` | `G_dep` $\to \sum PR = 1.0$ | `StudentService`: `0.1092` | `test-cross-engine-parity.ts` | **Implemented** |
| **`F-09`** | **Component Criticality Score** *(Backend Linear Blend)* | $\text{Crit}(v)=0.30\hat{C}_B+0.25\widehat{PR}+0.20\hat{d}_{\text{in}}+0.15\widehat{\text{Blast}}+0.10\mathbb{I}[\text{SPOF}]$ | Min-max normalized signals (`0.5` if uniform non-zero) | `CriticalityService.calculate_criticality` (`criticality_service.py`) | Metrics + SPOFs $\to [0,1]$ (`CRITICAL>=0.70, HIGH>=0.45, MED>=0.25`) | Used for backend critical component ranking | `test_phase1_1_contracts_and_spofs.py` | **Implemented** |
| **`F-10`** | **Pair Edge Risk Score** *(Heuristic)* | $\min(1.0,\; 0.15 + 0.35\mathbb{I}[\text{tgt SPOF}] + \{0.25\text{ CRIT}, 0.15\text{ HIGH}\} + 0.30\mathbb{I}[\text{cycle}] + 0.15\mathbb{I}[d_{\text{in}}\ge 4])$ | Unique `(source, target)` edge & target state | `RiskService.analyze_dependency_risks` (`risk_service.py`) | Edges + SPOFs + cycles $\to [0,1]$ (`3` dec) | Standard edge without cycle/SPOF: `0.15` (`LOW`) | `test_phase1_1_contracts_and_spofs.py` | **Implemented (Heuristic)** |
| **`F-11`** | **Complexity Point Heuristic** | $\text{pts} = \text{density}(0..3) + \text{cycle\_rank}(0..3) + 3\mathbb{I}[\text{cycles}>0] + \text{depth}(0..2)$ | Thresholds: `HIGH>=7.0`, `MEDIUM>=3.5`, `LOW<3.5` | `ComplexityService.analyze_complexity` | Complexity metrics $\to$ `LOW/MEDIUM/HIGH` | `CurdJavaDemo`: `0+0+0+1 = 1.0` (`LOW`) | `test_metric_explanations.py` | **Implemented (Heuristic)** |
| **`F-12`** | **Counterfactual SPOF & Severity** | $R_{G\setminus\{v\}}(s,t)=\text{False}$ for $s\in\text{Anc}(v), t\in\text{Desc}(v)$ with $R_G(s,t)=\text{True}$; OR sink $d_{\text{in}}\ge 2$; gated by `op_eligible` | Eligible: `RUNTIME_SERVICE`, `DATASTORE`, `EXTERNAL_SYSTEM` | `SpofService.detect_spofs`, `Objective2AnalysisEngine` | `G_dep` + `classifyComponent` $\to$ `SpofAnalysis[]` | `CurdJavaDemo`: `studentservice` (`disc=3, HIGH`), `studentrepo` (`disc=2, HIGH`) | `test_phase1_2_semantics.py`, `test-spof-performance.ts` | **Implemented** |
| **`F-13`** | **Unified 7-Dim Risk Score** (`phase2-unified-7dim-v1`) | $R(G)=\text{round\_half\_up}(\sum_{k=1}^7 \text{round\_half\_up}(d_k(G)w_k, 2), 1)$ | $w=[16,16,20,16,8,10,14]$, $d_k\in[0,1]$; Unavailable prior $d_7=0.75$ | `UnifiedRiskEngine.computeUnifiedRisk` (`unifiedRiskEngine.ts` / `unified_risk_engine.py`) | Model + `Objective2AnalysisResult` $\to [0.0, 100.0]$ (`70/50/25` tiers) | `CurdJavaDemo`: `1.30+3.44+8.67+0+0+3.20+0 = 16.6` (`LOW`) | `test-phase2-unified-risk.ts`, `test-cross-engine-parity.ts` | **Implemented** |
| **`F-14`** | **Upstream Blast Radius Traversal** | $\text{BlastRadius}(c) = \text{BFS}_{\text{reachability}}(G_{\text{dep}}^T, c)$ | $G_{\text{dep}}^T = \{(v,u)\mid (u,v)\in E_{\text{dir}}\}$ | `computeImpactAnalysis` (`structuralRiskEngine.ts`), `MetricsService` (`nx.ancestors`) | Target $c$ + $G_{\text{dep}}$ $\to$ upstream callers | `MySQL Database (student)` $\to$ `3` upstream callers | `test-phase5-simulation.ts` | **Implemented** |
| **`F-15`** | **Sequential Simulation Risk Delta** | $\Delta R_i = \text{round\_half\_up}(R(M_i) - R(M_{i-1}), 1)$, $\sum \Delta R_i = \text{round\_half\_up}(R(M_n)-R(M_0), 1)$ | Cloned states $M_0 \to M_1 \dots \to M_n$, pure Objective 2 | `ChangeSimulatorEngine.simulateChange`, `SimulationService.simulate_change` | $M_0$ + changes $\to$ `modeled_risk_ledger`, delta | `CurdJavaDemo` empty no-op: `delta = 0.0` | `test-phase5-simulation.ts`, `test_change_simulation.py` | **Implemented** |
| **`F-16`** | **Caller-Breakage Exposure** | $\text{pen}=\min(25, 8\cdot c_b)$; $\text{adj}=\max(R(M_n), \min(100, R(M_0)+\text{pen}))$ | $c_b = |\text{broken\_dependencies}|$ | `UnifiedRiskEngine.computeCallerBreakageExposure` (`unifiedRiskEngine.ts` / `.py`) | `(R0, Rn, broken)` $\to$ separate exposure signal | $R_0=20, R_n=10, c_b=2 \implies \text{pen}=16, \text{adj}=36.0$ | `test-cross-engine-parity.ts`, `test_change_simulation.py` | **Implemented** |
| **`F-17`** | **Assistant SHA-256 Cache Key** | $\text{Key} = \text{project\_id} : \text{SHA256}(\text{JSON}_{\text{canon}}(M))$ | Sorted entities, rels, evidence, versions (`MAX=50`) | `ContextRetrievalService.compute_architecture_cache_key` | `(archDict, projectId)` $\to$ deterministic key | Reordered lists produce identical SHA-256 digest | `test_assistant_failover.py` | **Implemented** |
| **`F-18`** | **Inspector Clamp Bounds** | $\text{minGraph}=\min(360, \lfloor 0.42 W\rfloor)$; $\text{maxInsp}=\max(\text{minInsp}, W-8-\text{minGraph})$ | $W$ container px; narrow $<768\text{px}$, $\text{minInsp}\le 280\text{px}$ | `computeInspectorBounds`, `clampInspectorWidth` (`inspectorResize.ts`) | `(desiredW, containerW)` $\to$ clamped px | $W=1184 \implies \text{min}=280, \text{max}=816, \text{default}=384$ | `test-phase4-resizable-inspector.ts` | **Implemented** |
| **`F-19`** | **Offline Benchmark IR Metrics** | $P=\frac{TP}{TP+FP}$, $R=\frac{TP}{TP+FN}$, $F_1=\frac{2PR}{P+R}$ (`0/0 -> 1.0` only if `TP=FP=FN=0`) | Deduplicated sets (`evaluate_accuracy.ts` / `qualityMetrics.ts`) | `computeIrMetrics`, `calculateMetricScore` | `(TP, FP, FN)` $\to P, R, F_1 \in [0,1]$ | `CurdJavaDemo` Entities (`13/0/0`): `P=100%, R=100%, F1=100%` | `EVAL-01..08` in `evaluate_accuracy.ts` | **Implemented (Offline Eval Only)** |
| **`F-20`** | **Theoretical Undirected Density / Live SLA** | $D_{\text{undir}} = \frac{2 E_{\text{undir}}}{V(V-1)}$; Empirical Availability SLA | Runtime QPS / replica failover telemetry | *Not implemented* | — | — | — | **Not Implemented (Future Scope)** |
