# TRACEIQ — Experimental Execution Log

**Document Role:** Chronological, verifiable log of live experiments `E1`–`E4` executed on the frozen baseline repository (`HEAD` commit `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`).  
**Execution Environment:** Isolated temporary verification mirror (`%TEMP%\traceiq-live-runtime`) preserving `C:\Users\<username>\TRACEIQ` in a strict read-only state with zero source modifications.  
**Hardware / OS Baseline:** Windows 11 Home Single Language (Build `26300`, 64-bit), 13th Gen Intel Core i5-1335U (`10` physical cores / `12` logical processors), `15.69 GB` RAM, Node.js `v26.7.0`, Python `3.13.15`.

---

## 1. Execution Summary Ledger

| Experiment ID | Scope | Working Directory | Command / Runner | Exit Code | Key Observed Outcome | Raw Artifact |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **E1-PY** | Objective 2 backend regression & parity tests | `%TEMP%\traceiq-live-runtime\objective2\backend` | `.venv\Scripts\python.exe -m pytest tests -v --tb=short` | `0` | `131 passed, 13 warnings` in `5.52s` across 17 test modules | Console log (`steps/29691`) |
| **E1-BUILD** | TypeScript project check, Vite bundle, Oxlint | `%TEMP%\traceiq-live-runtime` | `npx tsc -b`, `npm run build`, `npx oxlint src/engine/unifiedRiskEngine.ts src/engine/objective2AnalysisEngine.ts scripts/evaluate_accuracy.ts` | `0` | `tsc`: 0 errors; `vite v8.2.2`: `2256 modules transformed` in `1.52s`; `oxlint`: `0 warnings, 0 errors` (`14ms`) | Console log (`steps/29692`) |
| **E1-TSX** | Eleven TypeScript / TSX verification & live E2E Chromium suites | `%TEMP%\traceiq-live-runtime` | Sequential `npx tsx` execution across 11 scripts | `0` | All 11 scripts exited `0` (total summed runtime `78.32s`) | [E1_tsx_suites_log.txt](TRACEIQ_RAW_RESULTS/E1_tsx_suites_log.txt), [E1_evaluate_accuracy_results.json](TRACEIQ_RAW_RESULTS/E1_evaluate_accuracy_results.json) |
| **E2** | Unseen source-first benchmark evaluation (`Test2-main.zip`) | `%TEMP%\traceiq-live-runtime` | Research harness evaluating `Test2_source_first_gt.json` (`25` components, `24` rels) | `0` | Entity F1 `0.5753` (`P=0.4375`, `R=0.84`), Pair F1 `0.2203`, Typed F1 `0.2034`, DirAcc `1.0`, TypeAcc `0.9231`, `179.44ms` | [E2_Test2_source_first_eval.json](TRACEIQ_RAW_RESULTS/E2_Test2_source_first_eval.json) |
| **E3** | Multi-scale 5-trial runtime & heap scaling (`7` OSS repos) | `%TEMP%\traceiq-live-runtime` | 5 repeated cold-cache `analyzeCodebaseZip()` + `runObjective2Analysis()` runs per ZIP (`29`–`2,461` files) | `0` | Sub-2s TS parsing (`1,992.02ms` mean for `204,838` LOC); deep Java cross-file AST/POM took `7,846.31ms` mean for `72,829` LOC; peak heap `126.05 MB` | [E3_scaling_benchmark.json](TRACEIQ_RAW_RESULTS/E3_scaling_benchmark.json) |
| **E4** | Baselines (`B1`, `B2`), Ablation (`A1`), and Sequential Simulation | `%TEMP%\traceiq-live-runtime` | Controlled evaluation on `BridgeAndArtifactTrap`, `CurdJavaDemo`, `microservices-demo`, `startupsense` + 3-step `CurdJavaDemo` sim | `0` | TRACEIQ suppresses DTO/artifact SPOFs (`BridgeAndArtifactTrap` risk `24.3` vs `A1=33.0`; `startupsense` `3` vs `A1=16` SPOFs); simulation conserves `netDelta = sumStepDeltas = -5.4` | [E4_baselines_ablation_sim.json](TRACEIQ_RAW_RESULTS/E4_baselines_ablation_sim.json) |

---

## 2. E1 Detailed Execution Records

### 2.1 Backend `pytest` Suite Breakdown (`131 passed, 0 failed`)

All 17 pytest files under `objective2/backend/tests` passed cleanly in `5.52s` with `13` third-party library deprecation warnings (`starlette.testclient` `httpx2` warning, `anyio.abc.BlockingPortal`, and `SQLAlchemy` `datetime.datetime.utcnow()`):

| Test File | Passed Count | Primary Verification Scope |
| :--- | :---: | :--- |
| `tests/test_assistant_failover.py` | 33 | Provider failover, timeout backoff, quota/429 handling |
| `tests/test_change_simulation.py` | 14 | Sequential counterfactual simulation, ledger conservation, caller breakage |
| `tests/test_metric_explanations.py` | 14 | `ROUND_HALF_UP` degree explanations, `cycle_rank`, density explanations |
| `tests/test_phase2_unified_risk.py` | 13 | 7-dimension weights (`phase2-unified-7dim-v1`), zero-risk bounds, weight validation |
| `tests/test_phase1_1_contracts_and_spofs.py` | 10 | Schema contracts, non-operational DTO/endpoint SPOF exclusion |
| `tests/test_assistant_sse.py` | 9 | SSE heartbeats, terminal `done` frames, cancellation, unexpected EOF handling |
| `tests/test_graph_projections.py` | 6 | `G_dep` projection, `E_dir` vs `E_undir`, isolated-component connectivity |
| `tests/test_phase1_2_semantics.py` | 5 | Architecture edge-type semantics (`USES`, `REFERENCES_TYPE`, `CALLS`, `CONNECTS_TO`) |
| `tests/test_graph_analysis.py` | 5 | Core graph analysis metrics and topological invariants |
| `tests/test_file_dependency_graph.py` | 5 | File-level dependency graph construction and cycle handling |
| `tests/test_codebase_generalization.py` | 4 | Generalization across uploaded archive directory structures |
| `tests/test_codebase_upload.py` | 4 | FastAPI `/api/v1/codebase/upload` multipart archive ingestion |
| `tests/test_phase2_1_explainability.py` | 4 | Risk driver attribution and formula explainability fields |
| `tests/test_phase2_2_hardening.py` | 2 | Optimized SPOF parity vs brute-force reference; legacy SQLite compatibility |
| `tests/test_consistency.py` | 1 | End-to-end backend response field consistency |
| `tests/test_feedback_analyzer_extraction.py` | 1 | Python/Streamlit extraction (`AI-Customer-Feedback-Analyzer-main.zip`) |
| `tests/test_phishing_zip_extraction.py` | 1 | Large/complex ZIP ingestion (`phishing-ai-extention-main (1).zip`) |
| **Total** | **131** | **`131 passed, 0 failed, 13 warnings`** |

### 2.2 TypeScript / TSX Regression & Parity Suites (`11/11 Exit = 0`)

| Suite Script | Runtime (ms) | Exit Code | Verified Assertions / Tail Outcome |
| :--- | :---: | :---: | :--- |
| `scripts/test-cross-engine-parity.ts` | 28,206 | `0` | TS vs Python backend parity across baseline repos and 10 sequential simulation scenarios (`Sim_OrderA_ExtAndCycle=15.4/15.4`, `Sim_OrderB_CycleThenExt=15.4/15.4`, `Sim_NonCommutative_ValidOrder=1.1/1.1`, expected `validation_error` matching) |
| `scripts/test-phase6-metrics.ts` | 10,130 | `0` | Complexities, parallel/duplicate edge deduplication (`E_dir=1, E_undir=1`), exact `ROUND_HALF_UP` boundaries (`0.125 -> 0.13`, `avgTotal=0.13/0.13`, `avgOut=0.06/0.06` & `0.13/0.13`), Decision Engine explanations |
| `scripts/test-phase5-simulation.ts` | 2,226 | `0` | `ALL 9/9` TypeScript sequential simulation suites (snapshot isolation, deterministic IDs, `ROUND_HALF_UP` boundaries, caller-breakage separation, order dependence) |
| `scripts/test-phase2-unified-risk.ts` | 3,256 | `0` | Unified 7-dim risk ordering (`microservices-demo > startupsense > CurdJavaDemo`) and `+/-20%` single-dimension weight perturbation drift (`+/-2.10 pts`) |
| `scripts/test-phase2-springboot.ts` | 4,055 | `0` | `9/9 PASSED, 0 FAILED` (DI, JPA, Feign/RestTemplate/WebClient, Kafka, malformed input resilience, `CurdJavaDemo.zip` 13 entities / 18 rels) |
| `scripts/test-phase3-execution-flow.ts` | 2,815 | `0` | `13/13 PASSED, 0 FAILED` (incl. live `CurdJavaDemo.zip` `POST /api/student/create` flow with 100% evidence) |
| `scripts/test-phase7-csharp.ts` | 9,533 | `0` | `10 passed, 0 failed` incl. live headless Chromium ZIP upload (`46` entities, `45` rels, risk `27.2/100`, Section 2 C# profile) |
| `scripts/test-phase8-go.ts` | 9,310 | `0` | `10 passed, 0 failed` incl. live headless Chromium Go ZIP upload (risk `32.5/100`, polyglot Go+Java `31` entities, Section 2 Go profile) |
| `scripts/test-phase8-celery.ts` | 3,699 | `0` | All Phase 8 Workstream B Celery suites passed (multi-dispatch same line `send_task()` / `.apply_async()` / `.delay()`, comment/string immunity) |
| `scripts/test-phase8-java-overloads.ts` | 3,365 | `0` | `24/24` JLS Phase 1–3 overload, fixed-arity vs varargs, zero-arg varargs ambiguity, and array covariance/invariance checks |
| `scripts/evaluate_accuracy.ts` | 1,726 | `0` | `8/8` negative tests (`NEG-01..NEG-08`), `8/8` evaluator self-tests (`EVAL-01..EVAL-08`), 3-repo benchmark metrics |

### 2.3 Benchmark Output from `E1_evaluate_accuracy_results.json`

Timestamp: `2026-12-23T20:31:22.158Z`, version `phase7-set-based-ir-v1`, explicitly tagged `groundTruthIndependenceStatus: "NOT_INDEPENDENT"`.

| Repository | Tier | Strict Ent (P / R / F1) | Alias Ent (P / R / F1) | Alias Pair (P / R / F1) | Alias Typed (P / R / F1) | Dir Acc | Type Acc | Evidence Archive Rate |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `CurdJavaDemo` | `CLASS_AND_ROUTE` | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | 0.8462 / 1.000 / 0.9167 | 0.6111 / 1.000 / 0.7586 | 1.000 | 1.000 | 1.000 (18/18, all source lines) |
| `AI-Customer-Feedback-Analyzer` | `MODULE_AND_BOUNDARY` | 0.750 / 1.000 / 0.8571 | 0.750 / 1.000 / 0.8571 | 1.000 / 1.000 / 1.000 | 0.500 / 0.500 / 0.500 | 1.000 | 0.500 | 1.000 (2/2; 1 source, 1 manifest) |
| `nodejs_microservice` | `MACRO_SERVICE_AND_INFRA` | 0.1053 / 0.8571 / 0.1875 | 0.1228 / 1.000 / 0.2188 | 0.1122 / 1.000 / 0.2018 | 0.1058 / 1.000 / 0.1913 | 1.000 | 1.000 | 1.000 (104/104; 98 source, 6 manifest) |
| **Macro Mean** | — | **0.6184 / 0.9524 / 0.6815** | **0.6243 / 1.000 / 0.6920** | **0.6528 / 1.000 / —** | **0.4056 / 0.8333 / —** | **1.000** | **0.8333** | **1.000 (124/124)** |

---

## 3. E2 Detailed Execution Record (`Test2-main.zip` Unseen Source-First Benchmark)

- **Target Archive:** `Test2-main.zip` (`3,544,721` bytes; Python/FastAPI/LangGraph multi-agent travel planner, `69` source files, `8,152` lines). Zero prior tuning rules existed in `evaluate_accuracy.ts`.
- **Execution Time:** `179.44ms` (`analyzeCodebaseZip`), followed by `runObjective2Analysis` -> Risk `48.6` (`MEDIUM`, completeness `COMPLETE`).
- **Ground Truth (`Test2_source_first_gt.json`):** `25` source-verified components, `24` directed typed relationships.
- **TRACEIQ Output:** `48` extracted entities (`94` raw / `94` unique pairs), `0` unresolved symbols.
- **Observed Set-Based Scores:**
  - Entities: `TP=21`, `FP=27`, `FN=4`, Precision `0.4375`, Recall `0.8400`, F1 `0.5753`
  - Unique Pairs: `TP=13`, `FP=81`, `FN=11`, Precision `0.1383`, Recall `0.5417`, F1 `0.2203`
  - Exact Typed Triples: `TP=12`, `FP=82`, `FN=12`, Precision `0.1277`, Recall `0.5000`, F1 `0.2034`
  - Direction Accuracy: `1.000` (`13/13`); Type Accuracy on forward matches: `0.9231` (`12/13`, 1 edge `CONNECTS_TO` vs `CALLS` on `tool-service -> openweather-api` when matched or equivalent external call).
- **Verified Root-Cause Error Taxonomy (from `E2_Test2_source_first_eval.json`):**
  1. **External Entity Naming Alignment (`3` of `4` FN entities):** TRACEIQ extracted `flight-api`, `hotel-api`, `google-gemini-api`, `tavily-api`, and `openweather-api` in `unmatchedExtractedEntities`, whereas the source-first GT used suffixed IDs `flight-api-ext`, `hotel-api-ext`, `google-gemini-ext`. Thus, missing entities were largely slug-convention mismatches rather than missed HTTP/SDK detection.
  2. **File-per-Module Over-Segmentation (`27` FP entities):** Python files such as `app/__init__.py`, `app/models/requests.py`, `app/models/responses.py`, React UI helper components, and config modules were emitted as individual `RUNTIME_SERVICE` / component nodes, inflating entity and intra-package `IMPORTS` edge FP counts (`81` FP pairs).
  3. **Self-Attribute Method Dispatch Misses (`11` FN pairs):** In `app/graph.py`, calls via `self.flight_agent.search(...)` (attribute-chained dependency on injected instance attributes) were not linked from `travel-planner-graph` to `flight_agent`/`hotel_agent`/`weather_agent` without explicit direct import invocation on that identifier.

---

## 4. E3 Multi-Scale 5-Trial Benchmark Summary

Five independent cold-cache runs were executed per ZIP without warmup leaks; full per-trial distributions reside in [E3_scaling_benchmark.json](TRACEIQ_RAW_RESULTS/E3_scaling_benchmark.json).

| Repository | Primary Language(s) | Files | Lines | Ents | Raw / Dep Rels | SPOFs | Risk (`Band`) | Parse Mean (ms) | Parse Median (ms) | Parse SD (ms) | Graph Mean (ms) | Peak Heap (MB) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `CurdJavaDemo` | Java / Spring Boot | 29 | 1,178 | 13 | 18 / 4 | 2 | 16.6 (`LOW`) | 23.35 | 20.49 | 10.04 | 1.03 | 27.90 |
| `nodejs_microservice` | JS / Node.js | 84 | 28,826 | 57 | 104 / 52 | 13 | 37.4 (`MEDIUM`) | 81.19 | 78.95 | 11.21 | 4.56 | 43.97 |
| `go-kit` | Go | 288 | 30,252 | 257 | 336 / 233 | 12 | 52.3 (`HIGH`) | 169.98 | 151.01 | 32.79 | 51.01 | 55.95 |
| `microservices-demo` | Polyglot / K8s / Proto | 364 | 52,424 | 29 | 43 / 40 | 8 | 33.6 (`MEDIUM`) | 229.01 | 216.70 | 26.05 | 2.49 | 49.67 |
| `spring-cloud-alibaba` | Java / Spring Cloud | 841 | 72,829 | 564 | 1,957 / 446 | 25 | 42.1 (`MEDIUM`) | 7,846.31 | 8,651.60 | 1,635.59 | 193.92 | 109.50 |
| `claude-code` | TS / Python | 1,234 | 85,704 | 949 | 702 / 702 | 3 | 30.0 (`MEDIUM`) | 2,239.99 | 2,281.19 | 99.60 | 466.53 | 99.47 |
| `nestjs` | TypeScript | 2,461 | 204,838 | 1,315 | 960 / 704 | 13 | 27.9 (`MEDIUM`) | 1,992.02 | 1,973.67 | 143.28 | 779.54 | 126.05 |

---

## 5. E4 Baseline, Ablation & Simulation Records

Full structured payloads reside in [E4_baselines_ablation_sim.json](TRACEIQ_RAW_RESULTS/E4_baselines_ablation_sim.json).

- **SPOF & Risk Baseline Contrast (`TRACEIQ` vs `B1` Static In-Degree >= 2 vs `B2` PageRank High vs `A1` Unfiltered Ablation):**
  - `BridgeAndArtifactTrap`: `TRACEIQ` identifies `2` operational SPOFs (`bridge`, `core`, risk `24.3`), suppressing `dto`; `B1` flags only `dto` and misses `bridge, core`; `B2` flags `db, dto`; `A1` inflates to `4` SPOFs (including `dto, ep1`) and risk `33.0`.
  - `CurdJavaDemo`: `TRACEIQ` identifies `2` SPOFs (`studentrepo`, `studentservice`, risk `16.6`); `B1` flags `0` (misses both); `B2` flags `mysql-database-student`; `A1` inflates to `3` SPOFs (`student` DTO added) and risk `21.0`.
  - `microservices-demo`: `TRACEIQ` identifies `8` operational SPOFs (`cartservice`, `checkoutservice`, `currencyservice`, `emailservice`, `frontend`, `paymentservice-server-service`, `productcatalogservice`, `shippingservice`; risk `33.6`, suppressing `adservice`, `demo_pb2-service`, `logger-service`); `B1` flags `8` nodes including generated/utility artifacts `demo_pb2-service`, `demo_pb2_grpc-service`, `logger-service` while missing `4` low-in-degree transit SPOFs (`checkoutservice`, `emailservice`, `frontend`, `paymentservice-server-service`); `B2` flags `3` artifacts (`demo_pb2-service`, `demo_pb2_grpc-service`, `logger-service`); `A1` inflates to `11` SPOFs and risk `46.7`.
  - `startupsense`: `TRACEIQ` identifies `3` SPOFs (`google-gemini-api`, `reddit-api`, `server`, risk `25.0`, suppressing `4` non-op nodes incl. `types-service`); `B1` flags `types-service` alongside `google-gemini-api, reddit-api` and misses `server`; `B2` flags only `types-service`; `A1` inflates to `16` SPOFs (including `9` API endpoints + `4` UI/type nodes) and risk `37.7`.
- **Sequential Simulation (`CurdJavaDemo`, 3 steps):** `inputImmutable = true`; baseline `R_0 = 16.6` -> final canonical `R_3 = 11.2`; `netDelta = -5.4` === `sumStepDeltas = -5.4` (`deltaConserved = true`); `brokenDepsCount = 1` produces `callerBreakageAdjusted = 24.6` (`max(11.2, min(100, 16.6 + 8)) = 24.6`), verifying ledger additivity and non-inflation separation.
