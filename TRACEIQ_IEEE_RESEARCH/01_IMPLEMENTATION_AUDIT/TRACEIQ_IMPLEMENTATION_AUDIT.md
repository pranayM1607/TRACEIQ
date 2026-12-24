# TRACEIQ Implementation Audit (Stage 1)

**Repository:** `https://github.com/pranayM1607/trace-iq.git` (local workspace: `C:\Users\<username>\TRACEIQ`)  
**Branch / Commit Audited:** `main` @ `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3` (working tree includes 208 modified/untracked files prior to research documentation output)  
**Audit Mode:** Strictly read-only inspection of source files (prior to any experiment execution in Stage 4)

---

## 1. Repository Map and Component Responsibilities

| Directory / File | Role & Architectural Responsibility | Active Runtime Status |
| :--- | :--- | :--- |
| `src/` | Primary unified React 19 + TypeScript client workspace (`App.tsx`, persistent `Sidebar.tsx`, 4-pillar `decision/` views, ReactFlow graph, Copilot drawer) | **Active** (`:5173`) |
| `src/engine/` | Deterministic client-side reconstruction, 5 language analyzers, semantic graph projection, NetworkX-mirrored metrics/SPOFs, `UnifiedRiskEngine`, `ChangeSimulatorEngine`, `executionFlowEngine.ts`, Dagre layout | **Active** |
| `src/reporting/` | Single-source 13-section `TraceIQReportDocument` (`reportTypes.ts`, `reportBuilder.ts`), HTML5 Canvas PNG renderer (`diagramRenderer.ts`), PDF/DOCX/JSON exporters | **Active** |
| `src/services/` | Backend REST client (`api.ts`), SSE Copilot client with `AbortSignal` & EOF guard (`assistantApiClient.ts`), local fast-path filter (`quickResponseService.ts`) | **Active** |
| `src/utils/` | Split-pane resize clamping (`inspectorResize.ts`) and deterministic credential redactor (`secretRedactor.ts`) | **Active** |
| `objective2/backend/app/` | FastAPI server (`main.py`), REST/upload/simulate endpoints (`api/endpoints.py`), NetworkX metrics/complexity/SPOF/criticality/risk/unified risk/simulation services, SQLAlchemy SQLite persistence (`models/database.py`, `database/session.py`), AI Copilot (`assistant/`) | **Active** (`:8001`) |
| `objective2/backend/tests/` | 17 `pytest` test modules verifying backend graph projections, metrics, SPOFs, simulation, SSE streaming, SHA-256 cache, failover, and ZIP extraction | **Active Test Suite** |
| `scripts/` | Unified PowerShell launcher (`start-traceiq.ps1` syncing to `%TEMP%\traceiq-live-runtime`), TypeScript unit/E2E/parity verification scripts, accuracy evaluation runner (`evaluate_accuracy.ts`, `evaluate_all_repos.ts`) | **Active Tooling & Tests** |
| `tests/fixtures/` | Synthetic C# (`csharp/`) and Go (`go/`) repository fixtures for static analyzer tests | **Test Fixtures** |
| `evaluation/ground_truth/` | 3 JSON ground-truth architecture specifications (`CurdJavaDemo.json`, `AI-Customer-Feedback-Analyzer.json`, `nodejs_microservice.json`) | **Internal Benchmark Data** |
| `backend/` | Legacy Objective 1 FastAPI service prototype (`/api/health`, `/api/reels`, `/api/recommend`, legacy extraction tests) | **Legacy / Not Started by Unified Launcher** |
| `objective2/frontend/` & `frontend/` | Standalone UI prototypes superseded by unified root `src/` | **Legacy / Archival** |
| `reports/` | Phase completion audit reports, saved benchmark JSON results, screenshots, presentation artifacts | **Documentation & Artifacts** |
| `content.md` & `README.md` | 24-chapter technical specification (`content.md`) and concise project guide (`README.md`) | **Documentation** |

---

## 2. Architecture Reconstruction Audit (Client & Backend Paths)

### 2.1 Ingestion, Inventory, and Language Detection
- **Client Path (`src/engine/codebaseAnalyzer.ts`):** `analyzeCodebaseZip()` loads ZIP archives via `JSZip` (`^3.10.1`), emits 10 progress stages (`input_validation` -> `final_validation`) with `AbortSignal` support, normalizes root wrapper directories, assigns 11 `FileCategory` classes (`categorizeFile()`), detects 24+ extensions (`detectLanguage()`), hashes binary/text files, skips string bodies `>= 5 MB`, filters test/fixture paths (`isTestOrFixturePath()`) and compiled `target/classes`/`build/classes` outputs (`isCompiledOrBuildPath()`), and produces 100% physical retention in `CodebaseInventory`.
- **Client Blueprint Path (`src/engine/blueprintParser.ts`):** `parseAndValidateBlueprint()` parses user JSON blueprints into `ArchitectureEntity[]` and `ArchitectureRelationship[]`, preserving `rawJsonString` verbatim.
- **Backend Path (`objective2/backend/app/services/codebase_service.py`):** `CodebaseService.extract_from_zip()` inspects archives via Python `zipfile`, enforces `MAX_UNCOMPRESSED_BYTES = 200 MB`, `MAX_FILE_COUNT = 5000`, and path-traversal safety checks, filters `IGNORED_DIRS`, delegates import/HTTP dependency extraction to `DependencyExtractor.extract_dependencies()` (`dependency_extractor.py`), and synthesizes coarse file/folder services plus route/HTTP/library/Gemini regex scans. **Important finding:** The backend ZIP uploader does **not** run the deep client language analyzers (`javaMavenAnalyzer.ts`, `pythonAnalyzer.ts`, `typescriptAnalyzer.ts`, `csharpAnalyzer.ts`, `goAnalyzer.ts`).

### 2.2 Actual Parsing Techniques Used per Language (Verified — Not Compiler ASTs)

None of the root TypeScript analyzers execute `javac`, `python ast`, TypeScript Compiler API (`tsc` AST), Roslyn, or `go/parser`. All five root analyzers rely on deterministic lexical masking, delimiter/indentation tracking, and structural regex scanning:

| Language | Source File | Verified Parsing Techniques Implemented | Explicit Non-Claims (Not Implemented) |
| :--- | :--- | :--- | :--- |
| **Java / Spring Boot** | `src/engine/javaMavenAnalyzer.ts` (client) + `codebaseAnalyzer.ts` | Regex `pom.xml` coordinate/module/dependency extraction; comment/string literal offset-preserving masking (`maskJavaCommentsAndLiterals`); balanced-brace class & method body extraction; regex signature & field parsing; Spring `@RestController`/`@Service`/`@Repository`/`@Configuration`/`@Bean`/DI/JPA/Feign/`RestTemplate`/`WebClient`/Kafka pattern matching; JLS 3-phase overload & varargs type-inference resolver | No `javac` / Eclipse JDT AST, no external JAR bytecode reflection, no dynamic SpEL runtime resolution |
| **Python** | `src/engine/pythonAnalyzer.ts` (client); `dependency_extractor.py` (backend) | **Client:** multi-line import/continuation normalization (`normalizePythonLines`), indentation-based class/function block scoping, regex + balanced-call extraction, `__init__.py` re-export resolution (`resolveInitReExport`), FastAPI/Flask/SQLAlchemy/Celery queue-worker pattern matching. **Backend (`dependency_extractor.py`):** native `ast.parse()` restricted strictly to `ast.Import` / `ast.ImportFrom` extraction with regex fallback + regex ML/dataset/HTTP scans | Client does not invoke CPython `ast` module; neither path resolves runtime `importlib`/`getattr` metaprogramming |
| **TypeScript / JS** | `src/engine/typescriptAnalyzer.ts` (client); `dependency_extractor.py` (backend) | Line-oriented comment skipping + regex ES `import`/`export`/CommonJS `require` extraction, relative/monorepo/@ alias path & `index.*` barrel lookup, regex Express/NestJS route & decorator DI detection, React JSX `<Component>` regex matching, literal vs dynamic `import(...)` tagging | Does **not** invoke the TypeScript Compiler API (`ts.createSourceFile` / `ts.createProgram`) or full type-checker |
| **C# / ASP.NET Core** | `src/engine/csharpAnalyzer.ts` (client) | Lexical comment/string masking; balanced-brace class/interface/record/struct/enum extraction (`CSharpTypeDecl`); XML regex `.csproj` / `.sln` / `Directory.Build.props` parsing; constructor/field DI, Minimal API / controller routes, middleware, EF Core `DbContext`/`DbSet`/Fluent API, `HttpClient`, MassTransit/MediatR patterns | No Roslyn / MSBuild compiler API; `.NET SDK` not installed on audited host |
| **Go** | `src/engine/goAnalyzer.ts` (client) | Single-pass lexical masker (`maskGoCommentsAndStrings`) preserving line offsets across `//`, `/* */`, raw backticks, quotes, runes; balanced-brace `struct`/`interface`/`func` extraction; `go.mod`/`go.work` parsing; `New*` / `wire.Build` / `fx.Provide` / `dig.New` wiring & structural method-set interface matching; `net/http`/Gin/Echo/GORM/`database/sql`, messaging topics, channels (`make`/`<-`) and `go` spawns | No `go/ast` or `go/types` compiler toolchain; `Go SDK` not installed on audited host |

### 2.3 Identity Resolution, Component Classification & Reconstruction
- **Entity Identity & Deduplication (`src/engine/entityIdentity.ts`, `architectureReconstructor.ts`):** `reconstructArchitecture()` merges entities sharing canonical IDs via `appendEntityEvidence()`, drops dangling relationships whose endpoints are absent during reconstruction, deduplicates `(source, target, type)` keys, and derives `RelationshipState` (`CONFIRMED`, `INFERRED`, `UNRESOLVED`).
- **Component Role Classification (`src/engine/componentClassifier.ts`, `objective2/backend/app/services/classifier_service.py`):** Assigns every entity to 1 of 9 `ComponentRoleCategory` labels and sets boolean flags `is_runtime_component` and `operational_spof_eligible` (`RUNTIME_SERVICE`, `DATASTORE`, `EXTERNAL_SYSTEM` = `True`; `API_ENDPOINT`, `CONFIG_ARTIFACT`, `DATA_MODEL_DTO`, `LIBRARY_GENERATED`, `UI_COMPONENT`, `SOURCE_MODULE` = `False`) without hiding non-runtime entities from visual or evidence views.

---

## 3. Graph Analysis & Metric Extraction Audit

- **Semantic Projections (`GraphProjectionService` in `src/engine/graphProjectionService.ts` and `objective2/backend/app/services/graph_projection_service.py`):** Partitions raw `ArchitectureRelationship[]` into four disjoint sets:
  - `dependency` (`G_dep`): `{CALLS, USES, DEPENDS_ON, CONNECTS_TO, QUERIES, LOADS, IMPORTS, PUBLISHES, SUBSCRIBES}`
  - `containment` (`G_cont`): `{CONTAINS}`
  - `apiExposure` (`G_api`): `{EXPOSES, EXPOSES_ROUTE}`
  - `other`: type/hierarchy metadata (`REFERENCES_TYPE`, `EXTENDS`, `IMPLEMENTS`, etc.)
- **Parallel Edge Aggregation (`GraphService.build_networkx_graph` / `Objective2AnalysisEngine.analyzeArchitecture`):** Multiple raw dependency relationships between the same ordered pair `(u, v)` collapse into one directed edge `(u, v)` in `E_dir` (`select_primary_relationship` / `selectPrimaryRelationship` via `_REL_TYPE_PRIORITY` priority table), preserving all supporting relationship IDs, types, and protocols. Directed edge `u -> v` strictly means **`u` depends on / calls `v`**.
- **Undirected Projection (`G_undir`):** `nx.Graph(G_dep)` in Python and unordered pair keys `{min(u,v), max(u,v)}` in TypeScript collapse parallel and reciprocal (`A->B`, `B->A`) edges into one unordered edge `{u, v}` for `cycle_rank`.
- **Topological Metrics & Centrality:** `MetricsService.calculate_all_metrics` (Python) and `Objective2AnalysisEngine.analyzeArchitecture` (TS) compute `in_degree`, `out_degree`, `total_degree`, exact Brandes normalized betweenness centrality, damped power-iteration PageRank (`alpha=0.85, max_iter=200`), Tarjan SCCs, Johnson's simple cycles (`<= 10` sorted canonical cycles returned for display; full SCC set used for `cyclic_nodes`), longest condensation DAG depth (`ComplexityService.analyze_complexity`), `average_total_degree`, `average_out_degree`, and `density`.

---

## 4. Seven-Dimensional Risk Engine, SPOF, and Blast Radius Audit

- **Canonical Formula (`phase2-unified-7dim-v1`):** Implemented across `src/engine/unifiedRiskEngine.ts` (`UnifiedRiskEngine.computeUnifiedRisk`) and `objective2/backend/app/services/unified_risk_engine.py` (`UnifiedRiskEngine.compute_unified_risk`). Integer weights sum to `100` (`coupling=16`, `criticality=16`, `spof=20`, `cycles=16`, `external_exposure=8`, `depth_propagation=10`, `broken_fragile=14`), quantized with `ROUND_HALF_UP` (`roundHalfUp` / `round_half_up`), with canonical thresholds `CRITICAL >= 70.0`, `HIGH >= 50.0`, `MEDIUM >= 25.0`, `LOW < 25.0`. Missing topology triggers `assessment_status = "UNAVAILABLE"` with a deterministic `0.75` prior on `broken_fragile` (`10.5`).
- **Counterfactual SPOF Detection (`SpofService.detect_spofs` / `Objective2AnalysisEngine.analyzeArchitecture`):**
  - *Transit SPOF:* For each node `v`, iterates `s in Ancestors(v)` and runs BFS on `G_dep \ {v}`; any descendant `t in Descendants(v)` reachable from `s` in `G_dep` but unreachable in `G_dep \ {v}` counts as a transitively severed pair.
  - *Shared Terminal Sink SPOF:* `v` has `type in {'Database', 'External System'}` or `out_degree(v) == 0` **AND** `distinct_direct_callers(v) >= 2`.
  - *Operational Eligibility Gate:* `is_spof = (is_transit_spof or is_shared_sink_spof) and operational_spof_eligible`. Non-runtime bottlenecks are labeled `STRUCTURAL_ARTICULATION_ONLY` or `DEPENDENCY_CRITICAL_ARTIFACT` instead of operational SPOFs.
- **Blast Radius (`MetricsService`, `structuralRiskEngine.ts`):** Uses transposed graph `G_dep^T` (`nx.ancestors` in Python; BFS over `inAdj` in TS) so breaking a target `v` identifies every direct and transitive upstream caller reachable in `G_dep^T`.

---

## 5. Sequential Change Simulation Audit

- **Modules:** `ChangeSimulatorEngine.simulateChange()` (`src/engine/changeSimulatorEngine.ts`) and `SimulationService.simulate_change()` (`objective2/backend/app/services/simulation_service.py`), exposed via `POST /api/v1/simulate`.
- **Execution Guarantees Verified:**
  1. **Zero Input Mutation:** `deepClone` (`JSON.parse(JSON.stringify(...))`) in TS and `model_copy(deep=True)` in Pydantic ensure baseline `M_0` and intermediate snapshots `M_1..M_n` are strictly isolated.
  2. **Atomic Validation:** Invalid actions (`add_component`, `remove_component`, `add_dependency`, `remove_dependency`), duplicate IDs, missing endpoints, or already-removed items raise `SimulationValidationError` (HTTP `400` in FastAPI) before simulation scoring executes.
  3. **Deterministic Fallback IDs:** Unsupplied IDs derive from SHA-256 (`sha256Hex` in TS, `hashlib.sha256` in Python) prefixed `sim-comp-*`, `sim-rel-*`, `sim-chg-*`.
  4. **Pure Objective 2 Scoring & Order-Dependent Attribution:** Each `M_i` is scored purely by Objective 2 (`phase2-unified-7dim-v1`). Step deltas sum to net delta (`round_half_up`). Canonical schema outputs **`modeled_risk_ledger`** with `is_order_dependent = true` and `SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE`, retaining `causal_risk_ledger` solely as a synchronized deprecated alias.
  5. **Separated Caller-Breakage Exposure:** Severed baseline contracts caused by `remove_component` without removing callers populate `broken_dependencies` and `CallerBreakageExposure` (`computeCallerBreakageExposure` / `compute_caller_breakage_exposure`) without corrupting canonical Objective 2 scores.

---

## 6. Evidence, Security Redaction, Execution Flow, UI & AI Audit

- **Secret Redaction (`src/utils/secretRedactor.ts`):** `redactSensitiveText()` masks private keys, `scheme://user:pass@` URIs, secret query params, property/YAML password/secret/token/API-key/username assignments, Bearer tokens, and known token prefixes (`ghp_`, `github_pat_`, `sk-`, `AIza`, `AKIA`, `xox*`) with `[REDACTED]`, preserving `${ENV_VAR}` placeholders and code assignments (`looksLikeCodeExpression`).
- **AI Copilot (`objective2/backend/app/assistant/` & `src/services/assistantApiClient.ts`):**
  - *SHA-256 Cache (`ContextRetrievalService.compute_architecture_cache_key`):* Insertion-order-independent SHA-256 over canonicalized entities, relationships, evidence, unresolved symbols, external deps, and schema/formula versions (`MAX_CACHE_ENTRIES = 50`).
  - *Prompt Injection Guard (`PromptBuilder`):* Wraps architectural facts in `<untrusted_architecture_context integrity="data-only">`, defaults to ~20–60 word prose unless deep-analysis triggers match, and forbids fabricating metrics or line numbers.
  - *Failover (`FailoverManager` + `MultiKeyManager`):* Configured active order `groq` -> `gemini` (`openai` and `grok` classes remain modularly defined in `providers/` but excluded in `_get_provider_order()`). `429` cools down keys (`5s–300s`), `401/403` disqualifies keys; runtime `/register-key` requires constant-time `hmac.compare_digest` on `TRACEIQ_ADMIN_TOKEN` and `10/min` IP rate limiting.
  - *SSE Reliability (`DisconnectAwareStreamingResponse`, `iter_sse_events_with_heartbeat`, `streamAssistantQuery`):* Emits `: heartbeat\n\n` every `12.0s` without aborting active upstream provider tasks, closes generators inside `anyio.CancelScope(shield=True)` on disconnect, forwards client `AbortSignal`, and fails on unexpected EOF lacking `'done'` / `'end'`.
- **Execution Flow & Reporting (`executionFlowEngine.ts`, `src/reporting/`, `Sidebar.tsx`):** Static `traceExecutionPath()` reconstructs entry-to-datastore/async paths from `ExecutionFlowMethodHint[]` with `STATIC_FLOW_DISCLAIMER`; `buildComprehensiveReport()` creates unified 13-section `traceiq-report-v1.0` documents exported across HTML preview, Canvas PNG, PDF (`jspdf`), DOCX (`docx`), and JSON; workspace UI uses persistent left `Sidebar` with `Overview`, `Architecture`, `Risk & Decisions`, and `Evidence` Decision Center views (and no horizontal top header bar).
