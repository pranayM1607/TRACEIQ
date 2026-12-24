# TRACEIQ — Final Research-Readiness Audit and Gap Closure Report

**Baseline Commit:** `main` @ `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3` (plus minimal verified working-tree fixes listed below; uncommitted)  
**Verification Runtime:** Isolated `%TEMP%\traceiq-live-runtime` (Unified FastAPI `:8001` & Vite `:5173`)

---

## 1. Test Failure Report

During end-to-end verification across all repository scripts and Python suites, the active codebase exhibited **two genuine live regressions** in the current unified application/test suite, **one broken path reference**, and **stale/legacy failures** outside the unified codebase:

| Suite / File | Observed Failure | Root Cause | Minimal Fix Applied | Post-Fix Fresh Result |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/test-final-refinement.ts` (`FR-05`) | `38` React/SVG console `NaN` errors (`<circle cx="NaN">`, `<pattern patternTransform="translate(-NaN,-NaN)">`, `<svg viewBox="NaN NaN NaN NaN">`) when navigating from `/#/architecture` to `/#/reports` | `src/App.tsx` hid `persistent-architecture-wrapper` via Tailwind `'hidden'` (`display: none`), collapsing `@xyflow/react` `<ReactFlow>` layout dimensions to `0 x 0` while `<Background>` and `<MiniMap>` remained mounted. | Replaced `'hidden'` with `'absolute inset-0 invisible pointer-events-none -z-10 overflow-hidden'` + `aria-hidden` in `src/App.tsx`, and guarded `{isVisible && <Background />}` / `{isVisible && <MiniMap />}` in `src/components/graph/ArchitectureGraph.tsx`. | **PASS (`5/5`, `0` runtime console errors, `EXIT=0`)** |
| `scripts/run_phase5_regression_tests.ts` (`Test 10` & `Test 5`) | `Test 10` reported `A1=12 ("Cloud Retail") != A2=12 ("StudentService")`; `Test 5` spiked to `30,119ms` (`>10,000ms`) during contended multi-browser execution | `Test 10` polled only a blind `1,500ms` timeout after clicking `Reconstruct Architecture`, sampling DOM mid-`executePipelineSequence` (`~1.1–2.0s` animation before `setModel()`). `Test 5` CPU-contended under concurrent Chrome runs. | Updated `Test 10` (`uploadViaBrowser`) to `waitForFunction` until `h2` matches the reconstructed target and `.react-flow__node` count renders cleanly, keeping `runA1.nodes === 13`, `runB.nodes === 4`, `runA2.nodes === 13`, and `A1 == A2` intact. | **PASS (`12/12`, `Test 5 = 5,534ms`, `Test 10 = 13 -> 4 -> 13`, `EXIT=0`)** |
| `scripts/test-test2-real-compare.ts` | `ERR_MODULE_NOT_FOUND` importing `./src/engine/directCompareEngine` | Relative import omitted `../`; script also references user-specific `%USERPROFILE%\Desktop\fixtures\Test2-main - Copy.zip`. | Corrected import to `'../src/engine/directCompareEngine'` (external local fixture path left explicit as ad-hoc helper). | Import path corrected (`TypeScript`-clean) |
| Legacy `backend/tests/` (`33` tests) | Pytest collection failed with `ModuleNotFoundError: No module named 'pydantic_settings'` when run inside `objective2/backend/.venv` | Legacy Objective 1 `backend/app/core/config.py` requires `pydantic-settings` from `backend/requirements.txt`; unified runtime serves `objective2/backend` (`objective2/backend/requirements.txt`). | Left `backend/` and `objective2/backend/requirements.txt` unmodified (legacy app outside unified startup). | Documented cleanly as legacy Objective 1 scope |
| `scripts/test_traceiq_ai_assistant.cjs` | `2` stale UI failures (`Header AI Copilot Button Present` on removed `<header>`, `Consult AI Copilot Button Functional` on `#/decision`) | Intentional `<TopHeader>` removal & Phase 5 Decision Center refactor (not an assistant regression; launcher, key modal, masking, key pool, Analyze Screen, routing & console already passed) | Updated Test 2 to assert `<header>` is removed + floating launcher & Sidebar remain active, and Test 7 to navigate to `/#/decision-overview` and verify launcher accessibility without weakening any security, API, or error check. | **PASS (`11/11`, `0` severe errors, `EXIT=0`)** |
| `scripts/verify_tests_a_through_h.ts` | `4/8` failures (`Test A` pre-LandingPage/7-subitem `[data-testid="collapse-toggle-decision"]` 34.9s timeout; `Test B/C` pre-Phase-2 bbox/AR/count limits `<=1500px`/`<=2000px`/`<=400px` on `4`-node Feedback & `29`-node `microservices-demo`; `Test H` hardcoded `entities.length === 14` vs actual `29`) | Obsolete pre-LandingPage, pre-Phase-5 4-pillar sidebar (`test-phase5-decision-center.ts`), and pre-Phase-2 entity/spacing checks (`Tests D, E, F, G` all passed). | Left thresholds untouched rather than weakening assertions; formally classified as **obsolete / superseded** script. | Documented as obsolete (`4/8`; zero regressions) |

---

## 2. Change-Simulation Technical Report

- **Canonical Modules:** [simulation_service.py](../objective2/backend/app/services/simulation_service.py) (`SimulationService.simulate_change`) and [changeSimulatorEngine.ts](../src/engine/changeSimulatorEngine.ts) (`ChangeSimulatorEngine.simulateChange`).
- **Mutation Vocabulary:** `add_component`, `remove_component`, `add_dependency`, `remove_dependency`.
- **Execution Sequence:**
  1. **Deep-Cloned Baseline (`M_0`):** Evaluates baseline architecture once via `AnalysisPipeline.execute_analysis` / `Objective2AnalysisEngine.analyzeArchitecture` + `phase2-unified-7dim-v1`. `inputImmutable` holds (`M_0` untouched).
  2. **Atomic Batch Validation:** Rejects empty/malformed payloads, duplicate IDs, unknown actions, missing endpoints, or references to components deleted earlier in the batch (`SimulationValidationError` / HTTP `400`). Empty batches execute a 1-evaluation no-op.
  3. **Deterministic Synthetic IDs:** Omitted IDs derive deterministically via SHA-256 (`sim-comp-{step}-{sha[:8]}`, `sim-rel-{step}-{sha[:8]}`, `sim-chg-{step}-{sha[:8]}`).
  4. **Sequential Evaluation (`M_1 ... M_n`):** Each mutation produces a deep-cloned intermediate graph `M_i`, cascades `remove_component` incident edges, recomputes $G_{\text{dep}}$, SPOFs, cycles, depth, and canonical 7-dim risk $R(M_i)$:
     $$\Delta R_i = \text{round\_half\_up}(R(M_i) - R(M_{i-1}),\; 1), \qquad \sum_{i=1}^{n} \Delta R_i = \text{round\_half\_up}(R(M_n) - R(M_0),\; 1)$$
     Recorded in canonical `modeled_risk_ledger` (plus deprecated backward-compatible alias `causal_risk_ledger`) with non-causal disclosure `SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE`.
  5. **Decoupled Caller-Breakage Exposure:** Survivals from `M_0`'s dependency edges targeting deleted components without explicit `remove_dependency` cleanup accumulate `broken_dependencies` ($c_b$):
     $$\text{penalty} = \min(25.0,\; 8.0 \cdot c_b), \quad \text{floor} = \min(100.0,\; \text{round\_half\_up}(R(M_0) + \text{penalty},\; 1))$$
     $$\text{exposure\_adjusted\_score} = \text{round\_half\_up}(\max(R(M_n),\; \text{floor}),\; 1)$$
  6. **Upstream Impact Traversal:** Deterministic BFS over reverse adjacency $G_{\text{dep}}^T$ enumerates `indirectly_affected_nodes` and `propagation_paths`.
- **Assumptions & Limitations:**
  1. *Order Dependence:* Non-commutative sequences or saturating caps alter intermediate $\Delta R_i$ values when mutations are reordered.
  2. *Static Topology Only:* No runtime QPS, SLA/latency weighting, circuit-breaker retries, or horizontal replica counts are modeled.
  3. *Compare-Mode Direct Diff:* `StructuralRiskDelta` compares static V1 vs. V2 snapshots directly rather than replaying a sequence of discrete steps.

---

## 3. Benchmark Assessment (`nodejs_microservice` Entity F1 `~0.19`)

- **Observed Fresh Metrics (`scripts/evaluate_accuracy.ts`):**
  - Strict Entity: `TP = 6, FP = 51, FN = 1, Precision = 0.1053, Recall = 0.8571, F1 = 0.1875`.
  - Alias-Aware Entity (`proxy <-> nginx-proxy` documented alias): `TP = 7, FP = 50, FN = 0, Precision = 0.1228, Recall = 1.0000, F1 = 0.2188`.
  - Pair Metrics (Alias-Aware): `TP = 11, FP = 87, FN = 0, Precision = 0.1122, Recall = 1.0000, F1 = 0.2018`, with `aliasAwareCoarseCorePairPrecision = 0.9167` (`86` extra pairs touching fine-grained entities).
- **Verified Root Cause:** Pure **abstraction/granularity mismatch** combined with `NOT_INDEPENDENT` coarse ground truth:
  - [nodejs_microservice.json](../evaluation/ground_truth/nodejs_microservice.json) lists only **7 coarse containers** (`customer`, `products`, `shopping`, `gateway`, `proxy`, `nosql-db`, `rabbitmq`).
  - `typescriptAnalyzer` / `codebaseAnalyzer` reconstructs **57 entities** from `nodejs_microservice-master.zip`: `31 RUNTIME_SERVICE` (controllers, services, repositories, auth middleware, utils), `19 API_ENDPOINT` (Express routes), `6 DATA_MODEL_DTO` (Mongoose schemas `Address`, `Customer`, `Product`, `Cart`, `Order`), and `1 DATASTORE` (`nosql-db`), with `fineGrainedExtrasCount = 50` and `residualUngroundedCount = 0`.
- **What CAN Be Concluded:** High macro-component recall (`100%` alias-aware entity & relationship-pair recall, `0` ungrounded entities, `100%` archive file existence on `104/104` relationships, `1.0000` direction/type accuracy on matched macro pairs).
- **What CANNOT Be Concluded:** Generalized entity precision (`~0.11–0.12`) cannot be equated to extraction hallucination, nor can `CurdJavaDemo` (`F1 = 1.0`) or `nodejs_microservice` be cited as independent generalization proof.

---

## 4. Ground-Truth Audit (`independent-ground-truth-validation.md`)

- **Verified Discrepancy Before Correction:**
  - `evaluation/ground_truth/CurdJavaDemo.json` and `CurdJavaDemo.zip`'s actual `StudentController.java` declare the **7 REST endpoints**: `POST /api/student/create`, `GET /api/student/get`, `GET /api/student/getAll`, `PUT /api/student/update/{id}`, `DELETE /api/student/delete/{id}`, `DELETE /api/student/deleteall`, and `PATCH /api/student/soft-delete/{id}`.
  - Prior [independent-ground-truth-validation.md](../reports/independent-ground-truth-validation.md) Section 2.1 erroneously claimed non-existent routes (`POST /create`, `GET /all`, `GET /{id}`, `PUT /{id}`, `DELETE /{id}`, `GET /search`, `GET /count`) and Section 1.1 cited non-existent filenames (`curd_java_demo.json`, `ai_customer_feedback_analyzer.json`, `inspected_test_repos.json`).
- **Resolution & Usability Verdict:**
  - Both discrepancies in `reports/independent-ground-truth-validation.md` have now been corrected directly against `StudentController.java` and `evaluation/ground_truth/*.json`.
  - **Usability:** Valid *strictly* as an internal source-inspection and negative-test (`CASE-A..CASE-H`) consistency record; **still NOT usable as independent validation accuracy** because all three `evaluation/ground_truth/*.json` files remain explicitly tagged `NOT_INDEPENDENT`.

---

## 5. Risk Model Assessment (`phase2-unified-7dim-v1`)

- **Identity & Determinism:** Hand-weighted seven-dimension structural risk heuristic enforced identically in Python (`unified_risk_engine.py`) and TypeScript (`unifiedRiskEngine.ts`) using decimal `ROUND_HALF_UP`.
- **Weights (`sum = 100`):**
  1. `coupling` (`w = 16`): `average_total_degree / 5.0`, excess edge density ratio, capped network density.
  2. `criticality` (`w = 16`): Hub concentration (`0.60 * max + 0.40 * mean_top3` across normalized in-degree, Brandes betweenness, and upstream blast ratio).
  3. `spof` (`w = 20`): Operational path-severance SPOF count (`CRITICAL=1.0, HIGH=0.75, MEDIUM=0.45, LOW=0.25`) & max affected operational ratio (excluding DTOs/API endpoints/UI/utilities).
  4. `cycles` (`w = 16`): Tarjan SCC cycle-participation share & elementary circuit count.
  5. `external_exposure` (`w = 8`): Fraction of external service dependencies & distinct internal callers.
  6. `depth_propagation` (`w = 10`): SCC-condensation longest chain (`depth - 1`) & mean upstream blast share.
  7. `broken_fragile` (`w = 14`): Dangling edges, unresolved symbols, low-confidence ratio, missing provenance, limited-scope penalties; deterministic `10.5` (`d_7 = 0.75`) when metrics are `UNAVAILABLE`.
- **Thresholds:** `LOW < 25.0 <= MEDIUM < 50.0 <= HIGH < 70.0 <= CRITICAL`.
- **Assumptions & Explicit Scientific Boundary:** Hand-tuned weights represent interpretable engineering priors (bounded sensitivity of `+/-2.10` pts under `+/-20%` single-dimension weight shifts in `test-phase2-unified-risk.ts`). **It is NOT an empirically trained or validated software-failure / outage predictor.**

---

## 6. Integration Audit (Neo4j, Ollama, PostgreSQL)

| Technology | Verified Codebase Status | Concrete Evidence |
| :--- | :--- | :--- |
| **Neo4j** | **Not integrated** | `0` imports, drivers, connection strings, or `bolt://` references across `src/`, `objective2/`, or `backend/`. Graph topology runs strictly in-memory via NetworkX (Python) and TS adjacency structures. |
| **Ollama** | **Unimplemented / Orphan dependency only** | Appears solely as package name `ollama` on line `7` of legacy `backend/requirements.txt`; `0` Python imports or HTTP calls anywhere. Active AI Assistant (`objective2/backend/app/assistant/providers/`) uses Groq, Google Gemini, and xAI Grok. |
| **PostgreSQL** | **Analyzed target DB pattern only; NOT used for app storage** | `psycopg2` / `asyncpg` / `postgres://` appear only in static analyzer detectors (`codebaseAnalyzer.ts`, `codebase_service.py`, `csharpAnalyzer.ts`, `goAnalyzer.ts`, `extractor.py`) and test fixtures (`traceiq_test_project/`) to recognize PostgreSQL inside uploaded repos. Application storage uses SQLite (`objective2/backend/app/database/session.py` -> `objective2.db`; legacy `backend/app/core/config.py` -> `traceiq.db`). |

---

## 7. Final Fresh Post-Edit Verification Report

Executed cleanly inside `%TEMP%\traceiq-live-runtime` **after** final edits to `src/App.tsx`, `src/components/graph/ArchitectureGraph.tsx`, `scripts/run_phase5_regression_tests.ts`, `scripts/test-test2-real-compare.ts`, and `reports/independent-ground-truth-validation.md`:

| Check | Outcome | Exact Counts / Notes |
| :--- | :---: | :--- |
| `npx tsc -b` | **PASS (`0`)** | 0 TypeScript compiler errors |
| `npm run build` (`vite v8.2.2`) | **PASS (`0`)** | `2,256` modules transformed (`55.97s`) |
| `npx oxlint src/App.tsx src/components/graph/ArchitectureGraph.tsx` | **PASS (`0`)** | `0` errors, `1` pre-existing warning (`setHasMountedArchGraph` in `src/App.tsx:171`) |
| Objective 2 `pytest tests -q` | **PASS (`0`)** | **`131 passed, 0 failed, 0 skipped, 13 warnings`** (`24.90s`). *Note on historical `129 passed, 2 skipped`: clean checkouts without external ZIPs skip `test_feedback_analyzer_extraction.py` and `test_phishing_zip_extraction.py` via `@pytest.mark.skipif`, yielding `129 + 2 = 131`.* |
| `scripts/test-final-refinement.ts` | **PASS (`0`)** | **`5 passed, 0 failed`** (`FR-01..FR-05`, `0` runtime console errors, live PDF/DOCX/JSON downloads) |
| `scripts/test-phase4-resizable-inspector.ts` | **PASS (`0`)** | **`11 passed, 0 failed`** |
| `scripts/run_phase5_regression_tests.ts` | **PASS (`0`)** | **`12 passed, 0 failed`** (`Test 5 = 5,534ms`, `Test 10 = 13 -> 4 -> 13` identical node sets) |
| `scripts/test-phase5-simulation.ts` | **PASS (`0`)** | **`9/9` suites passed** |
| `scripts/test-phase6-metrics.ts` | **PASS (`0`)** | Passed (`E_dir`/`E_undir` & `0.125 -> 0.13` `ROUND_HALF_UP` parity) |
| `scripts/test-cross-engine-parity.ts` | **PASS (`0`)** | Passed (core + real repos + 11 simulation scenarios, `0` mismatches) |
| `scripts/test-phase2-unified-risk.ts` | **PASS (`0`)** | Passed (incl. `+/-2.10` pt weight perturbation bound) |
| `scripts/test-phase2-springboot.ts` | **PASS (`0`)** | **`9/9` passed, `0` failed** |
| `scripts/test-phase3-execution-flow.ts` | **PASS (`0`)** | **`13/13` passed, `0` failed** |
| `scripts/test-phase5-decision-center.ts` | **PASS (`0`)** | **`8 passed, 0 failed`** |
| `scripts/test-phase6-reporting.ts` | **PASS (`0`)** | **`13 passed, 0 failed`** (incl. Microsoft Word 16 COM verification) |
| `scripts/test-phase7-csharp.ts` | **PASS (`0`)** | **`10 passed, 0 failed`** (incl. live Chromium upload) |
| `scripts/test-phase8-go.ts` | **PASS (`0`)** | **`10 passed, 0 failed`** (incl. live Chromium upload) |
| `scripts/test-phase8-celery.ts` | **PASS (`0`)** | Passed (`B-20..B-23`) |
| `scripts/test-phase8-java-overloads.ts` | **PASS (`0`)** | **`24/24` passed** |
| `scripts/test-phase8-sse-client.ts` | **PASS (`0`)** | Passed (`C-09`, `C-10`, `EOF-01/02`) |
| `scripts/evaluate_accuracy.ts` | **PASS (`0`)** | **`8/8` negative tests + `8/8` evaluator self-tests passed** |
| `scripts/test_traceiq_ai_assistant.cjs` | **PASS (`0`)** | **`11 passed, 0 failed`** (live Chromium `:5173`, launcher, key pool, masking, Analyze Screen, Decision Overview, `0` severe errors) |

**Explicitly Remaining Failures / Out-of-Scope Gaps:**
1. `scripts/verify_tests_a_through_h.ts` (`4/8` FAIL: `Test A` missing LandingPage click & obsolete 7-subitem `collapse-toggle-decision`; `Test B`/`C` obsolete pre-Phase-2 bounding boxes/aspect ratios; `Test H` hardcoded legacy `entities.length === 14` vs current `29`) — **obsolete**, superseded by `test-phase5-decision-center.ts`, `test-phase5-simulation.ts`, and `run_phase5_regression_tests.ts`.
2. Legacy `backend/tests/` (`33` tests) requires `pydantic-settings` in its separate `backend/requirements.txt` environment (`objective2/backend` is the sole unified backend on `:8001`).
3. `scripts/test-test2-real-compare.ts` has a clean import path now (`../src/engine/directCompareEngine`), but still references an external user path (`%USERPROFILE%\Desktop\fixtures\Test2-main - Copy.zip`).
4. Host evaluation lacked `.NET SDK` and `Go SDK` for compiler-AST cross-checking.

---

## 8. Claim-to-Evidence Traceability & Implementation vs. Experiment Separation

| Proposed Research Claim | Classification | Exact Source Implementation | Exact Automated Tests | Datasets / Benchmarks | Exact Experimental Outputs |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SPOF inflation reduction (`+37.5%` to `+433%`)** | **Implemented role-gating invariant + Experimentally validated comparative reduction (4 systems)** | `src/engine/graphProjectionService.ts:39-72` (`DEPENDENCY_RELATIONSHIP_TYPES`), `src/engine/componentClassifier.ts:20-244` (`classifyComponent`, `operational_spof_eligible`), `src/engine/objective2AnalysisEngine.ts:688,773`, `objective2/backend/app/services/spof_service.py:9,82,186` (`detect_spofs`), `classifier_service.py` | `test_phase1_1_contracts_and_spofs.py`, `test_phase1_2_semantics.py`, `test_phase2_unified_risk.py` (`test_dto_and_api_excluded_from_operational_spof_risk`), `test-graph-projections.ts`, `test-phase1-2-semantics.ts`, `test-phase2-unified-risk.ts` | Synthetic `BridgeAndArtifactTrap`, `CurdJavaDemo.zip`, `microservices-demo-main.zip`, `startupsense-main.zip` | `E4_baselines_ablation_sim.json`, `table4_baselines_ablation.md`, `fig3_spof_risk_ablation.svg` (`microservices-demo`: `11 vs 8`; `CurdJavaDemo`: `3 vs 2`; `BridgeAndArtifactTrap`: `4 vs 2`; `startupsense`: `16 vs 3`) |
| **`124/124` archive file provenance** | **Experimentally measured provenance coverage on E1 (no independent GT line oracle)** | `src/engine/codebaseAnalyzer.ts` (`SourceEvidence` attachment), `scripts/evaluate_accuracy.ts:81-84,643-691` (`fileExistsInArchiveCount`, `positiveSourceLineCount`, `manifestOrDatasetWithoutLineCount`) | `scripts/evaluate_accuracy.ts` (`EVAL-03`), `scripts/test-phase2-springboot.ts`, `scripts/test_phase2_java.ts`, `scripts/run_phase5_regression_tests.ts` (`Test 2`) | `CurdJavaDemo.zip` (`18` rels), `AI-Customer-Feedback-Analyzer-main.zip` (`2` rels), `nodejs_microservice-master.zip` (`104` rels) | `E1_evaluate_accuracy_results.json`, `table2_evidence_provenance.md` (`124/124` archive file hit rate `1.0000`, `117` positive code lines, `7` manifest omissions, `0` missing code lines) |
| **Cross-runtime determinism (`ROUND_HALF_UP`, `G_dep`, `cycle_rank`, 7-dim risk)** | **Verified implementation & mathematical equivalence invariant (caveat on `.4f` legacy helpers)** | `src/engine/unifiedRiskEngine.ts:59` (`roundHalfUp`, BigInt + hundredths sum), `objective2/backend/app/services/unified_risk_engine.py:51` (`round_half_up`), `objective2AnalysisEngine.ts:861-936`, `complexity_service.py:22-207`, `graphProjectionService.ts` / `graph_projection_service.py` | `scripts/test-cross-engine-parity.ts` (`14` tie boundaries + `14` core/real repos + `11` sim), `scripts/test-phase6-metrics.ts`, `test_metric_explanations.py` (`14` tests), `test_phase2_unified_risk.py` (`13` tests) | `7` canonical graph topologies, synthetic tie-boundary suite, `CurdJavaDemo.zip`, `microservices-demo-main.zip`, `startupsense-main.zip` | `E1_tsx_suites_log.txt` (`EXIT=0`), `pytest` (`131 passed, 0 failed`), `0` parity mismatches on canonical scores/weighted dims *(secondary `.4f` density/centrality retains `round()` vs `roundTo`)* |
| **Scaling to `204,838` LOC (`nestjs`)** | **Experimentally measured single-host runtime & heap telemetry (accuracy unmeasured on >100-file repos)** | `src/engine/codebaseAnalyzer.ts:672` (`analyzeCodebaseZip`), `typescriptAnalyzer.ts`, `javaMavenAnalyzer.ts`, `objective2AnalysisEngine.ts` | `E3` 5-trial Node/TSX scaling harness; `run_phase5_regression_tests.ts` (`Test 5` `claude-code` `5,534ms`); `verify_tests_a_through_h.ts` (`Test D` `2,748ms`) | `7` OSS ZIPs (`CurdJavaDemo`, `nodejs_microservice`, `kit-master`, `microservices-demo`, `spring-cloud-alibaba`, `claude-code`, `nest-master` `2,461` files / `204,838` LOC) | `E3_scaling_benchmark.json`, `table3_scaling_benchmark.md`, `fig2_scaling_benchmark.svg` (`nestjs` parse `1,992.02 ms` mean, `SD=143.28 ms`, graph `779.54 ms`, peak heap `126.05 MB`; `spring-cloud-alibaba` `7,846.31 ms` mean) |
| **Sequential simulation ledger conservation** | **Verified algebraic conservation invariant (`sum ΔR_t == R_n - R_0`) & cross-engine parity (not empirical causality)** | `src/engine/changeSimulatorEngine.ts:363-805` (`simulateChange`), `objective2/backend/app/services/simulation_service.py:296-780` (`simulate_change`), `unifiedRiskEngine.ts:2044` / `unified_risk_engine.py:1956` (`computeCallerBreakageExposure`) | `test_change_simulation.py` (`14` tests), `scripts/test-phase5-simulation.ts` (`9/9`), `scripts/test-cross-engine-parity.ts` (`11/11` sim scenarios), `test_phase2_unified_risk.py` | Synthetic mutation scenarios + `CurdJavaDemo.zip` (3-step mutation chain) | `E4_baselines_ablation_sim.json`, `table5_simulation_trajectory.md`, `fig4_simulation_trajectory.svg` (`16.6 -> 16.0 -> 18.0 -> 11.2`, `netDelta = sumStepDeltas = -5.4`, `inputImmutable=true`, `callerBreakageAdjusted=24.6`) |

---

## 9. IEEE Research Readiness Assessment

- **Claims SAFE to Make Today:**
  1. Verified cross-runtime mathematical determinism across TypeScript and Python on `G_dep`, `cycle_rank`, `ROUND_HALF_UP` degree/risk arithmetic, 7-dimension structural scoring (`phase2-unified-7dim-v1`), and additive sequential simulation conservation ($\sum \Delta R_t = R_n - R_0$) with decoupled broken-caller exposure.
  2. Experimentally demonstrated reduction of non-operational SPOF false-positive inflation (`+37.5%` to `+433%` vs unfiltered graphs across 4 benchmark systems) and recovery of degree-1 bridge bottlenecks missed by static In-Degree and PageRank baselines.
  3. Experimentally measured single-host polyglot static extraction scaling up to `204,838` LOC (`1,992 ms` mean, `<= 126.05 MB` peak heap) and `124/124` (`100%`) archive-file provenance existence across the 3 E1 benchmark archives.
- **Claims That MUST NOT Be Made Yet (Unsupported):**
  1. **Independent benchmark accuracy:** `CurdJavaDemo`, `AI-Customer-Feedback-Analyzer`, and `nodejs_microservice` ground truths (`evaluation/ground_truth/*.json`) are `NOT_INDEPENDENT` (`F1 = 1.0` / `0.1875` cannot be cited as unbiased external precision/recall); only unseen source-first `Test2-main.zip` qualitative error taxonomy is independent, and multi-annotator $\kappa$ benchmarks (`spring-petclinic`, `full-stack-fastapi-template`, `eShopOnWeb`) remain pending.
  2. **Predictive validity for software failure/outages:** `phase2-unified-7dim-v1` is a hand-weighted structural heuristic (`16/16/20/16/8/10/14`), NOT an empirically trained or validated defect/outage predictor.
  3. **Graph/LLM/Relational backend stack claims:** Neo4j, Ollama, and PostgreSQL application persistence are NOT implemented in TRACEIQ.
  4. **Statistical significance or compiler-oracle soundness for C#/Go:** Single-host latency timings have no cross-language statistical significance claim, and host `.NET`/`Go` compilers were absent.
- **IEEE Paper Drafting Verdict:** **READY FOR IEEE PAPER DRAFTING (CONDITIONALLY RESEARCH-READY FOR SUBMISSION)** — All technical, architectural, UI, cross-engine parity, baseline ablation, scaling, and traceability foundations are verified and conflict-free so the paper manuscript, architecture, methodology, threat disclosures, and tables/figures can be drafted immediately, while completing external dual-annotator ground truthing ($\kappa$) and `.NET`/`Go` compiler cross-checks before external conference submission.
