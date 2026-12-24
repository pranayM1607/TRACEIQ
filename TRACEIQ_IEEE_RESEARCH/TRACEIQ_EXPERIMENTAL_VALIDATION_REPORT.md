# TRACEIQ — Experimental Validation Report

**Document Version:** 1.0  
**Repository Baseline:** `C:\Users\<username>\TRACEIQ` (`main` @ `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`)  
**Execution Harness:** Isolated `%TEMP%\traceiq-live-runtime` (Node.js `v26.7.0`, Python `3.13.15`, TypeScript `6.0.3`)  
**Raw Evidence Artifacts:** [V1_multilang_and_rag_eval.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V1_multilang_and_rag_eval.json), [V3_spof_simulation_validation.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V3_spof_simulation_validation.json), [V3_py_spof_sim_check.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V3_py_spof_sim_check.json), [V4_ts_compiler_ast_check.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V4_ts_compiler_ast_check.json), [V4_py_compiler_ast_check.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V4_py_compiler_ast_check.json), [E1_evaluate_accuracy_results.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/E1_evaluate_accuracy_results.json), [E3_scaling_benchmark.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/E3_scaling_benchmark.json), [E4_baselines_ablation_sim.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/E4_baselines_ablation_sim.json).

---

## 1. Independent & Multi-Language Accuracy Evaluation (`Part 1`)

All reconstruction evaluations strictly separate benchmark provenance into:
1. **`SOURCE_FIRST_SINGLE_REVIEWER`:** Reference components and relationships locked from raw archive source files **before** running `analyzeCodebaseZip()`. Inter-annotator Cohen's $\kappa$ across two independent human reviewers remains **`PENDING_EXTERNAL_HUMAN_ANNOTATION`**.
2. **`NOT_INDEPENDENT`:** Existing repository benchmarks (`evaluation/ground_truth/*.json`).
3. **`SYNTHETIC_INTERNAL_FIXTURE` / `REAL_OSS_NO_GROUND_TRUTH_YET`:** Internal multi-feature C# and Go test fixtures plus unannotated open-source Go repository (`go-kit`).

### 1.1 Held-Out Source-First Evaluation (`SOURCE_FIRST_SINGLE_REVIEWER`)

| Repository | Language / Framework | Provenance Status | Entity (P / R / F1) | Unique Pair (P / R / F1) | Exact Typed (P / R / F1) | Dir Acc | Type Acc | Component Class Acc | Evidence Valid File Rate |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`Test2-main`** | Python / FastAPI + LangGraph + React | `SOURCE_FIRST_SINGLE_REVIEWER` | `0.4375 / 0.8400 / 0.5753` (`21/27/4`) | `0.1383 / 0.5417 / 0.2203` (`13/81/11`) | `0.1277 / 0.5000 / 0.2034` (`12/82/12`) | `1.0000` | `0.9231` | `0.9524` (`20/21`) | `1.0000` (`94/94`, `94` lines) |
| **`RAG-Research-Assistant-main`** | Python / Streamlit + FAISS + Gemini | `SOURCE_FIRST_SINGLE_REVIEWER` | `0.7500 / 1.0000 / 0.8571` (`3/1/0`) | `1.0000 / 1.0000 / 1.0000` (`2/0/0`) | `0.5000 / 0.5000 / 0.5000` (`1/1/1`) | `1.0000` | `0.5000` | `1.0000` (`3/3`) | `1.0000` (`2/2`, `2` lines) |
| **`startupsense-main`** | TypeScript / Express + React + Gemini | `SOURCE_FIRST_SINGLE_REVIEWER` | `0.7222 / 0.9630 / 0.8254` (`26/10/1`) | `0.4255 / 0.6667 / 0.5195` (`20/27/10`) | `0.1875 / 0.3000 / 0.2308` (`9/39/21`) | `1.0000` | `0.4500` | `0.8846` (`23/26`) | `1.0000` (`48/48`, `47` lines) |
| **Macro Average (`N = 3`)** | Python & TypeScript | `SOURCE_FIRST_SINGLE_REVIEWER` | **`0.6366 / 0.9343 / 0.7526`** | **`0.5213 / 0.7361 / 0.5799`** | **`0.2717 / 0.4333 / 0.3114`** | **`1.0000`** | **`0.6244`** | **`0.9457`** | **`1.0000`** |
| **Micro Average (Pooled)** | Pooled (`55` GT ents, `56` GT rels) | `SOURCE_FIRST_SINGLE_REVIEWER` | **`0.5682 / 0.9091 / 0.6993`** (`50/38/5`) | **`0.2448 / 0.6250 / 0.3518`** (`35/108/21`) | **`0.1528 / 0.3929 / 0.2200`** (`22/122/34`) | **`1.0000`** | **`0.6286`** (`22/35`) | **`0.9200`** (`46/50`) | **`1.0000`** (`144/144`) |

#### Error Taxonomy Observed on Source-First Benchmarks
1. **High Recall (`0.9091` micro), Moderate Precision (`0.5682` micro) on Entities:** TRACEIQ discovers `90.9%` of source-verified components (`50/55`), zero-missing FAISS vector store (`RAG-Research-Assistant`) and zero fake SQL/Redis DB entities from LLM prompt strings in `startupsense-main`. Precision drops on `Test2-main` (`0.4375`) and `startupsense-main` (`0.7222`) because utility/package files (`__init__.py`, schema modules, `vite.config.ts`) and duplicate wrappers (`server` + `server-service`, `exportutils-service` + `mod-exportutils`, `app.get('*')` -> `api-get-seg`, plus duplicate verb-less UI fetch targets like `api-api-reports`) are emitted alongside primary services.
2. **External Endpoint Discovery Gaps (`5` FN Entities):** `Test2-main` missed `openweather-ext`, `tavily-ext`, `gemini-ext`, and `groq-ext` under strict alias-aware ID alignment (`unmatchedExtractedEntities` still captured several slug variants, whereas `startupsense-main` missed `google-suggest-api` calling non-HTTPS `http://suggestqueries.google.com`).
3. **Relationship Precision (`0.2448` micro pair) and Type Divergence (`0.1528` micro typed):** Python and TypeScript analyzers fold imports/module references into `CALLS` or emit fine-grained intra-file edges, lowering pair precision (`0.1383` on `Test2-main`, `0.4255` on `startupsense`) and typed precision (`CONNECTS_TO` classified as `CALLS` for `@google/genai` and `GoogleGenerativeAI`, and ES `IMPORTS` emitted as `CALLS`).
4. **Direction Accuracy (`1.0000`) & Evidence Validity (`144/144 = 1.0000`):** Across all `35` matched source-first pairs and all `144` extracted source-first edges, direction was `100%` accurate and `100%` of cited files exist in the archive (`143/144` carrying positive source lines).

### 1.2 Legacy Internal Benchmarks (`NOT_INDEPENDENT`, `E1_evaluate_accuracy_results.json`)

| Repository | Language | Granularity Tier | Alias Entity (P / R / F1) | Alias Pair (P / R / F1) | Alias Typed (P / R / F1) | Dir Acc | Type Acc |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **`CurdJavaDemo`** | Java / Spring Boot | `CLASS_AND_ROUTE` | `1.0000 / 1.0000 / 1.0000` | `0.8462 / 1.0000 / 0.9167` | `0.6111 / 1.0000 / 0.7586` | `1.0000` | `1.0000` |
| **`AI-Customer-Feedback-Analyzer`** | Python / Streamlit | `MODULE_AND_BOUNDARY` | `0.7500 / 1.0000 / 0.8571` | `1.0000 / 1.0000 / 1.0000` | `0.5000 / 0.5000 / 0.5000` | `1.0000` | `0.5000` |
| **`nodejs_microservice`** | JS / Express | `MACRO_SERVICE_AND_INFRA` | `0.1228 / 1.0000 / 0.2188` | `0.1122 / 1.0000 / 0.2018` | `0.1058 / 1.0000 / 0.1913` | `1.0000` | `1.0000` |

*Root Cause on `nodejs_microservice` (`F1 = 0.2188`):* Strict `evaluate_accuracy.ts` counts `50` unannotated extracted entities (`25` REST `API_ENDPOINT`s, `15` `DATA_MODEL_DTO` Mongoose models/controllers, `10` internal modules) against a sparse `7`-node macro container ground truth; within the macro service/DB tier only, recall is `7/7 = 1.0000`.

### 1.3 C# and Go Language Coverage (`SYNTHETIC_INTERNAL_FIXTURE` & Unannotated OSS)

| Target | Language | Validation Status | Scope & Observed Counts |
| :--- | :--- | :--- | :--- |
| **`TraceIQCSharpDemo`** | C# / ASP.NET Core | `SYNTHETIC_INTERNAL_FIXTURE` | `15` files, `46` entities, `45` rels (`USES: 14, REFERENCES_TYPE: 8, CALLS: 6, IMPLEMENTS: 6, EXPOSES: 4, CONNECTS_TO: 3, EXTENDS: 1, QUERIES: 1, SUBSCRIBES: 1, PUBLISHES: 1`); `scripts/test-phase7-csharp.ts`: `10 passed, 0 failed` |
| **`TraceIQGoDemo`** | Go (`net/http`, Gin, GORM) | `SYNTHETIC_INTERNAL_FIXTURE` | `9` files, `28` entities, `27` rels (`USES: 5, IMPLEMENTS: 4, CALLS: 4, QUERIES: 3, PUBLISHES: 3, EXTENDS: 2, EXPOSES: 2, CONNECTS_TO: 2, REFERENCES_TYPE: 1, SUBSCRIBES: 1`); `scripts/test-phase8-go.ts`: `10 passed, 0 failed` |
| **`kit-master.zip` (`go-kit`)** | Go (Open Source) | `REAL_OSS_NO_GROUND_TRUTH_YET` | `288` files, `30,252` LOC -> `257` entities, `336` rels (`233` unique dep edges), `0` unresolved symbols, `12` SPOFs, `52.3` (`HIGH`) |

> **Gap Disclosure:** Neither external dual-annotator real-world benchmarks (`κ >= 0.80`) nor independent real C#/Go ground-truth datasets exist yet (`NONE_AVAILABLE_FOR_REAL_CSHARP_OR_GO_REPOS`).

---

## 2. Counterfactual SPOF & Sequential Change-Simulation Validation (`Part 3`)

### 2.1 Controlled Dual-Path Redundancy & Shared-Sink Verification (`V3`)

We evaluated a manually solvable `7`-node, `9`-edge directed graph (`RedundantDualPathAndSharedSink`: `gw -> choke -> {svcA, svcB} -> core -> cache`; `svcA -> cache`; `svcA -> dto`, `svcB -> dto`):

| Verification Check | Manual Graph-Theoretic Expectation | TypeScript Engine (`Objective2AnalysisEngine`) | Python Backend (`AnalysisPipeline`, Python `3.13.15`) |
| :--- | :--- | :--- | :--- |
| **Operational SPOFs Identified** | `{"choke", "core", "cache"}` (`choke` severs `gw`; `core` severs `svcB -> cache`; `cache` has `2` direct callers `{svcA, svcB, core}` subset) | `["cache", "choke", "core"]` (`choke`: `CRITICAL`, `6` severed; `core`: `HIGH`, `2` severed; `cache`: `CRITICAL`, `SHARED_DATASTORE`, `2` direct callers, `5` severed) | `["cache", "choke", "core"]` (`matchesTsControlledExpectation = true`) |
| **Redundant Bypass Nodes (`svcA`, `svcB`)** | Neither is a SPOF (`svcA` & `svcB` form alternate dual paths `choke -> {svcA,svcB} -> core`) | `svcA.is_spof = false`, `svcB.is_spof = false` | `svcA.is_spof = false`, `svcB.is_spof = false` |
| **DTO Non-Operational Filtering** | `dto` (`OrderDTO`) has `in_degree = 2` on `USES`, excluded from operational SPOFs | `dtoExcluded = true` | Excluded (`dto` absent from `opSpofs`) |
| **Reverse-BFS Upstream Blast Radius** | `core`: `{choke, gw, svcA, svcB}`; `cache`: `{choke, core, gw, svcA, svcB}` | Exact match (`core`: 4, `cache`: 5) | Exact match (`core`: 4, `cache`: 5) |
| **Longest Downstream Path Depth** | `gw -> choke -> svcA -> core -> cache` (`depth = 4`) | `gw.max_dependency_depth = 4` | Exact graph metrics (`nodeCount=7, edgeCount=9, density=0.2143, avgTotalDegree=2.57, risk=48.1 MEDIUM`) |

### 2.2 Baseline Comparison & Ablation Summary (`E4`)

- **Transition Bottlenecks vs Naive In-Degree (`B1`):** On `CurdJavaDemo`, `TRACEIQ` detects `studentrepo` and `studentservice`, while `B1` (`in_degree >= 2`) misses both (`0` flagged). On `microservices-demo`, `B1` misses `4` low-in-degree transit SPOFs (`checkoutservice`, `emailservice`, `frontend`, `paymentservice-server-service`) and misflags generated protobufs (`demo_pb2-service`, `demo_pb2_grpc-service`) and `logger-service`.
- **Ablation (`A1` Raw Graph without Projection Separation or Classifier Gating):** Inflates SPOF counts across every tested system: `BridgeAndArtifactTrap` (`2 -> 4`), `CurdJavaDemo` (`2 -> 3`), `microservices-demo` (`8 -> 11`, risk `33.6 -> 46.7`), `startupsense` (`3 -> 16`, risk `25.0 -> 37.7`, flagging `9` APIs and `4` UI/type files).

### 2.3 Sequential Change-Simulation Conservation & Immutability (`V3` + `V3-PY`)

1. **4-Step CurdJavaDemo Sequence (TypeScript):** (`add_component redis-cache`, `add_dependency studentservice -> redis-cache`, `remove_component studentrepo`, `remove_dependency studentservice -> redis-cache`):
   - `inputImmutable = true` (`JSON.stringify` before === after).
   - Step deltas: `[-0.6, +2.0, -6.8, -4.5]` summing strictly to **`-9.9`** (`r0 = 16.6 -> rn = 6.7`, `netDelta = -9.9`, `deltaConserved = true`).
   - Caller breakage isolated from canonical score: `finalBrokenDepsCount = 1` (`StudentService -> StudentRepo`), `finalExposureAdjusted = 24.6`.
2. **Controlled Graph 2-Step Sequence (Python `SimulationService`):** (`add_component backup-gw`, `remove_component choke`): `r0 = 48.1 -> rn = 30.5`, `netDelta = ledgerSum = -17.6` (`deltaConserved = true`), `brokenDepsCount = 1`, `exposureAdjusted = 56.1`.

---

## 3. Native Compiler & AST Cross-Validation (`Part 4`)

### 3.1 Host Compiler / SDK Availability Probe

| Toolchain / SDK | Host Probe Outcome | Cross-Validation Executed? |
| :--- | :--- | :--- |
| **Python `ast` (`Python 3.13.15`)** | Installed (`%TEMP%\traceiq-live-runtime\objective2\backend\.venv`) | **Yes (`V4_py_compiler_ast_check.json`)** |
| **TypeScript Compiler API (`typescript@6.0.3`)** | Installed (`%TEMP%\traceiq-live-runtime\node_modules`) | **Yes (`V4_ts_compiler_ast_check.json`)** |
| **Java (`javac` / `java` / `mvn`)** | **`ABSENT` on host** | **No** (verified via regex/state-machine unit suite `test-phase8-java-overloads.ts` `24/24` + `test-phase2-springboot.ts` `9/9`) |
| **C# / .NET SDK (`dotnet`)** | **`No SDKs were found`** (only .NET `8.0.16`/`10.0.10` runtimes present) | **No** (Roslyn compilation unavailable; verified via `test-phase7-csharp.ts` `10/10`) |
| **Go (`go` compiler toolchain)** | **`ABSENT` on host** | **No** (`go/ast` unavailable; verified via `test-phase8-go.ts` `10/10`) |

### 3.2 Native TypeScript AST vs TRACEIQ (`startupsense-main.zip`)

Using `ts.createSourceFile` (`typescript@6.0.3`) across all `14` `.ts`/`.tsx` files (`0` parse errors):
- **Compiler AST Totals:** `49` `ImportDeclaration`s, `562` `CallExpression`s, `10` Express `app.<verb>(...)` routes (`9` `/api/*` + `1` wildcard `app.get('*')`), `9` `fetch(...)` calls, `25` interfaces/type aliases.
- **TRACEIQ `analyzeTypeScriptCodebase` Comparison:** Extracted `10/10` API route entities (`100%` match with native TS AST route registrations), `24` TS-analyzer entities, and `28` relationships (`16` `CALLS`/`CONNECTS_TO`). Crucially, TRACEIQ correctly kept `25` TS interfaces/types out of runtime service entities (emitting `types.ts` cleanly as `SOURCE_MODULE`), though treating `app.get('*')` as `api-get-seg` introduced `1` catch-all static route artifact.

### 3.3 Native Python `ast.parse` vs TRACEIQ (`Test2-main`, `RAG-Research-Assistant`, `AI-Customer-Feedback-Analyzer`)

Across `36` Python files (`0` `SyntaxError`s):
- **`Test2-main.zip` (`34` `.py` files):** `25` `ClassDef`, `71` `FunctionDef`/`AsyncFunctionDef`, `36` `Import` + `92` `ImportFrom`, `553` `Call` nodes (`229` direct `Name` calls and **`18` `self.<attr>.<method>(...)` attribute-chained calls**: `9` in `app/graph.py`, `4` in `app/agents/flight_agent.py`, `1` in `hotel_agent.py`, `1` in `research_agent.py`, `1` in `weather_agent.py`, `2` in remaining `app/` modules).
- **Direct Root-Cause Finding:** Python's native `ast.parse` proves that `TravelPlannerGraph` (`app/graph.py`) performs `9` instance-attribute dispatch calls (`self.<agent>.<method>(...)`), which TRACEIQ's token/regex `pythonAnalyzer` fails to resolve without full instance-type propagation — directly explaining the missing agent `CALLS` edges (`11` FN pairs) in `Test2-main`.

---

## 4. Reproducible Commands (Executed Against Isolated `%TEMP%\traceiq-live-runtime`)

- Backend & Parity: `.venv\Scripts\python.exe -m pytest tests -v --tb=short` -> `131 passed, 0 failed` (`5.52s`)
- Root Build & Lint: `npx tsc -b` (`0`), `npm run build` (`2,256` modules, `0`), `npx oxlint ...` (`0` errors)
- Core Validation Scripts: `npx tsx run_ieee_val_v1_v4.ts` (`TS_VAL_EXIT=0`), `objective2\backend\.venv\Scripts\python.exe run_ieee_py_v3_v4.py` (`PY_VAL_EXIT=0`)
