# TRACEIQ — Phase 7 Pre-Implementation Audit
## Benchmark Calibration (`evaluate_accuracy.ts`) & Technical Manual Synchronization (`content.md`)

**Audit Date:** 2026-12-13  
**Audit Mode:** Strictly Read-Only Audit (Zero modifications to source code, tests, schemas, configuration, databases, or UI files)  
**Frozen Prerequisite Phases:** Phases 1, 1.1, 1.2, 2, 2.1, 2.2, 4, 5, and 6 (including Phase 6 `ROUND_HALF_UP` degree parity & `test_metric_explanations.py` cleanup, verified `115 passed, 0 failed`)  
**Roadmap Reference:** [TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md)  
**Primary Audit Reference:** [TRACEIQ_P0_SOURCE_CODE_VERIFICATION_AUDIT.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_P0_SOURCE_CODE_VERIFICATION_AUDIT.md)

---

## 1. Original Phase 7 Requirements

### 1.1 Authoritative Phase Title, Issue Mapping, Severity & Dependencies
- **Original Phase Name:** `Phase 7 — Benchmark and documentation correction` (`Master Correctness Remediation Sequence`, Section 9; synthesized in [TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md#L64))
- **Sprint / Finding Mapping from [TRACEIQ_P0_SOURCE_CODE_VERIFICATION_AUDIT.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_P0_SOURCE_CODE_VERIFICATION_AUDIT.md#L247-L289):**
  - **P1 Accuracy (`P1-2` / Section H):** Recalibrate ground-truth benchmark precision, recall, and F1 metrics in `scripts/evaluate_accuracy.ts`; soften/correct indefensible `"100% Precision, Recall, and F1"` claims; separate completeness/recall from set-based precision and explain fine-grained entity extraction granularity.
  - **P3 Documentation (`P3-1` / Section B.2 & H):** Synchronize `content.md` with production mathematical formulas (Sections 6.1, 6.3, 6.4, 6.5, 6.9), Change Simulator modeled attribution terminology & sequential evaluation (Section 8), Assistant SHA-256 cache & grounding behavior (Sections 9.1, 9.8), inaccurate file paths/counts (Sections 1, 2, 7, 13, 14), and benchmark methodology disclosures (Section 10).
- **Dependencies:** Depends on functional stabilization of **Phases 1–6** (`P0-REL-01`, `P0-RISK-01`, `P0-SPOF-01` directed counterfactual, `P0-CACHE-01`, `P0-SIM-01`, `P0-MET-01/02`) so that documentation and evaluation scripts reflect the final frozen engine behavior rather than intermediate states.
- **Note on Priority Labeling:** The remediation roadmap labels Phase 7 under **P1 Accuracy** (`evaluate_accuracy.ts`) & **P3 Documentation** (`content.md`). It does not introduce a new formal `P0-*` code defect ID; rather, we assign clean audit workstream tracking IDs (`P7-ACC-01..04` for Accuracy/Benchmarking and `P7-DOC-01..06` for Documentation Sync) mapped directly to the original P1/P3 items below.

### 1.2 Verbatim Phase 7 Specification Requirements
From Section 9 of the Master Correctness Remediation Specification:
1. Inspect `scripts/evaluate_accuracy.ts` and the benchmark ground-truth data (`evaluation/ground_truth/`).
2. Use standard set-based IR definitions:
   - $\text{Precision} = TP / (TP + FP)$
   - $\text{Recall} = TP / (TP + FN)$
   - $F_1 = 2 \times \text{Precision} \times \text{Recall} / (\text{Precision} + \text{Recall})$
3. Do not define false positives exclusively as `README` files, `.png` files, `.jpg` files, `Dockerfile`, or `"unknown"` artifacts.
4. Keep extraction completeness separate from precision.
5. Report separately:
   - Entity extraction recall.
   - Entity extraction precision.
   - Relationship extraction precision and recall.
   - Relationship direction accuracy.
   - Relationship type accuracy.
   - Evidence localization accuracy.
   - Confidence calibration, if measurable.
6. Do not penalize legitimate fine-grained extraction simply because a high-level ground truth omits it; distinguish entity granularity and define matching rules explicitly before calculating metrics.
7. Update `content.md` to reflect actual production behavior, correct inaccurate source paths, and replace unsupported claims of empirical causal attribution with modeled structural attribution.
8. **Strict Honesty Rule:** Do not invent benchmark improvements or fabricate extraction numbers.

---

## 2. Current Implementation Assessment

### 2.1 Benchmark Scripts & Ground-Truth Corpus (`evaluate_accuracy.ts`, `evaluate_all_repos.ts`, `evaluation/ground_truth/`)

| Asset / File | Inspected State | Verified Findings |
| :--- | :--- | :--- |
| [scripts/evaluate_accuracy.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/evaluate_accuracy.ts) (`L92-L195`, `L434-L465`) | Legacy Phase 5 evaluation script (dated `2026-10-06` in `reconstruction-evaluation.md`) | **Not yet updated (0% of Phase 7 benchmark changes implemented).**<br>1. `compFP` (`L122-L132`) counts ONLY entities whose name contains `'readme'`, `'.png'`, `'.jpg'`, `'dockerfile'`, or `'unknown'`. Unmatched extracted entities outside ground truth are completely ignored in `FP`, artificially yielding **100% precision**.<br>2. `relFP` (`L160-L165`) counts ONLY self-loops (`s === t`) or `'unknown'` strings — ignoring all ungrounded extra edges.<br>3. Component matching (`L101-L112`) uses two-way substring matching (`eNorm.includes(gtNorm) || gtNorm.includes(eNorm)`), allowing multiple GT entries to match the same entity or partial token substrings to pass.<br>4. Relationship matching (`L145-L151`) uses two-way substring matching on `source`/`target` and **never checks `gtRel.type`**, **direction inversion**, or **evidence validity**.<br>5. No granularity stratification (coarse `Service`/`Datastore` vs fine-grained `API_ENDPOINT`, `DATA_MODEL_DTO`, internal `SOURCE_MODULE` sub-handlers), no confidence distribution/calibration reporting, and writes straight to [reports/reconstruction-accuracy-results.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/reconstruction-accuracy-results.json) (which still shows `"100%"` / `1.0` across all metrics from `2026-11-22`). |
| [scripts/evaluate_all_repos.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/evaluate_all_repos.ts) | Standalone multi-repo script (`GROUND_TRUTH` across 10 zips) | Uses strict set membership on `entity.id` (`TP = in GT`, `FP = not in GT`), which *does* expose ungrounded `FP`s (`fpEntitiesList`), **but** still omits `type` comparison on `expectedEdges` (`L273-L277` only checks `e.source === dEdge.source && e.target === dEdge.target`), has stale pre-Phase-1.2 route IDs (`api-post--api-...` double-hyphen slugs), does not distinguish granularity tiers, and does not check confidence calibration or Phase 1.2 `component_category`. |
| [evaluation/ground_truth/CurdJavaDemo.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/evaluation/ground_truth/CurdJavaDemo.json) | 13 components, 11 relationships | **Ground-Truth Drift Discovered:**<br>1. Parameterized endpoint IDs (`api-put-api-student-update-id`, `api-delete-api-student-delete-id`, `api-patch-api-student-soft-delete-id`) no longer match Phase 1.2 canonical `entityIdentity.ts` IDs (`api-put-api-student-update-param-id`, `api-delete-api-student-delete-param-id`, `api-patch-api-student-soft-delete-param-id-f4dad`).<br>2. Relationships `studentservice -> studentrepo` and `studentservice -> student` in GT list `CALLS`, whereas Phase 1.2 Java extraction separates `USES` (DI field), `CALLS` (method invocation), and `REFERENCES_TYPE` (signature/generic).<br>3. Worse, dry-run execution proved `evaluate_accuracy.ts`'s two-way substring matcher matched 3 missed GT `EXPOSES` endpoint IDs (`api-put-...`, `api-delete-...`, `api-patch-...`) falsely against `studentcontroller -[REFERENCES_TYPE]-> student` solely because `"student"` is a substring of `"apiputapistudentupdateid"`! |
| [evaluation/ground_truth/AI-Customer-Feedback-Analyzer.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/evaluation/ground_truth/AI-Customer-Feedback-Analyzer.json) | 3 components, 2 relationships | **Verified Dry-Run Findings:** Extractor produces `4` entities (`streamlit-app`, `app-service`, `google-gemini-api`, `primary-dataset`) and `2` relationships (`streamlit-app -[CALLS]-> google-gemini-api`, `streamlit-app -[QUERIES]-> primary-dataset`). Strictly, Entity Precision = `3/4` (`75.0%`), Recall = `3/3` (`100.0%`). Relationship Type Accuracy = `1/2` (`50.0%` — GT expects `CONNECTS_TO`, extractor emits `CALLS`). Evidence `primary-dataset` query cites `file: "google paly store_reviews.csv"` with `line: undefined`. |
| [evaluation/ground_truth/nodejs_microservice.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/evaluation/ground_truth/nodejs_microservice.json) | 7 coarse components, 11 coarse relationships | **Verified Dry-Run Findings:** Extractor produces **`57` entities** (`31 RUNTIME_SERVICE`, `19 API_ENDPOINT`, `6 DATA_MODEL_DTO`, `1 DATASTORE`) and **`104` relationships** (`EXPOSES: 46, CALLS: 43, DEPENDS_ON: 9, CONNECTS_TO: 3, QUERIES: 3`). Strictly matching coarse GT IDs yields `6/57` (`10.5%` Entity Precision) because GT uses `"proxy"` whereas extracted ID is `"nginx-proxy"`, and `50` extracted entities are fine-grained sub-modules, routes, and schemas omitted from the coarse GT. Evidence has `104/104` valid files/snippets, `98/104` positive line numbers (`6` `package.json` manifest-derived edges have `line: undefined`). |

### 2.2 Technical Manual Verification (`content.md` Sections 1–16)

Reading all `1,186` lines of [content.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/content.md) against live files revealed **partial prior updates alongside extensive stale/contradictory specifications**:

| `content.md` Location | Current Text / Claim | Live Codebase Reality (Verified) | Status |
| :--- | :--- | :--- | :---: |
| **Sec 1 (`L22`, `L31-38`, `L60`)** | Box & prose list `Counterfactual SPOF Analysis | Cycle Rank (E - V + P)` (partially updated earlier), **but** `L31` still says `Causal Risk Ledger`, `L32` claims `8 Dedicated Decision Center Workspaces` (diagram in `Sec 7` lists only `7`), and `L60` cites legacy deterministic example `$55.0/100$, $71.0/100$` (before Phase 2). | **Partially Updated / Stale** |
| **Sec 2 (`L88-96`)** | Capability 2 (`L89`) still claims `Tarjan Articulation Points & Counterfactual SPOF Isolation`; Capability 3 (`L92, L95`) claims `CAUSAL RISK LEDGER` & `+/- point attribution per atomic mutation` without modeled sequential disclosure or caller-breakage exposure. | Active SPOF engine (`spof_service.py`, `objective2AnalysisEngine.ts`) uses directed counterfactual reachability ($G \setminus \{v\}$) + shared sink + 3-way runtime eligibility (`OPERATIONAL_SPOF_CANDIDATE`, etc.), NOT undirected Tarjan DFS. | **Stale** |
| **Sec 3.1 (`L158-199`)** | Omits Phase 1.1/1.2/2/5/6 model fields: `confidence_label`, `confidence_score`, `component_category`, `is_runtime_component`, `operational_spof_eligible`, `evidenceList`, extended `RelationshipType` (`REFERENCES_TYPE`, `CONSTRUCTS`, `EXTENDS`, `IMPLEMENTS`), and updated `isSPOF` comment (no longer Tarjan AP). | Verified in [src/types/architecture.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/types/architecture.ts#L1-L125) and [objective2/backend/app/models/schemas.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/models/schemas.py). | **Stale** |
| **Sec 3.3 (`L223-227`) & Sec 4 (`L280`)** | `L225` says `Tarjan articulation points, and McCabe complexity`; `L280` says `Tarjan SPOF Detection`; `L316` says overload resolution uses `argCount` (true for Phase 8 deferral, should stay accurate). Also Sec 4 lacks Phase 1.2 AST relationship refinement (`USES` vs `CALLS` vs `REFERENCES_TYPE`, canonical API endpoint IDs). | Phase 1.2 & Phase 6 eliminated McCabe (`cycle_rank = max(0, E_undir - V + P)`) and directed counterfactual SPOF replaced Tarjan DFS. | **Stale** |
| **Sec 6.1 (`L454-478`)** | **6.1.1 Average Degree:** Formula box (`L457`) says `|E|/|V| = M/N`, while `L458` prose says `"Sum the incoming and outgoing degrees... divide by N"` (`2M/N`) and example `L460` computes `25/10 = 2.50`! **Internal contradiction + Phase 6 mismatch.**<br>**6.1.2 Coupling Density:** Uses generic $M$ without noting simple directed dependency projection $E_{\text{dir}}$ (`CONTAINS`/`EXPOSES` excluded).<br>**6.1.3 Cycle Rank:** Already updated in Phase 1.2 to $E_{\text{undirected}} - V + P$, though minor clarification of Phase 6 `E_dir` vs `E_undir` helps. | Phase 6 ([complexity_service.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/services/complexity_service.py#L73-L87), [objective2AnalysisEngine.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/engine/objective2AnalysisEngine.ts#L861-L867)) computes:<br>- `average_total_degree` (= `average_degree` alias) = $\text{round\_half\_up}(2E_{\text{dir}}/V, 2)$<br>- `average_out_degree` = $\text{round\_half\_up}(E_{\text{dir}}/V, 2)$<br>- `density` = $E_{\text{dir}} / (V(V-1))$ on `G_dep` projection (`GraphProjectionService`). | **Contradictory / Stale** |
| **Sec 6.3 (`L510-523`)** | Titled `Tarjan's Articulation Points & Single Points of Failure (SPOFs)`, describes DFS `dfn/low` on undirected projection of $G$ and `C(G \ v) > C(G)`. | Actual engine (`spof_service.py`, `objective2AnalysisEngine.ts`) uses directed counterfactual reachability on $G_{\text{dep}} \setminus \{v\}$ + shared terminal sink (`out_degree == 0` / DB / External with $\ge 2$ distinct callers) + runtime component classification (`OPERATIONAL_SPOF_CANDIDATE`, `STRUCTURAL_ARTICULATION_ONLY`, `DEPENDENCY_CRITICAL_ARTIFACT`, `NON_SPOF`). | **Incorrect** |
| **Sec 6.4 (`L526-556`)** | Documents retired 4-factor formula ($0.35 C_{\text{density}} + 0.35 C_{\text{SPOF}} + 0.15 C_{\text{cycles}} + 0.15 C_{\text{scale}}$) with `D/0.15` saturation and thresholds `25 / 50 / 75`. | Actual engine (`phase2-unified-7dim-v1` in [unifiedRiskEngine.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/engine/unifiedRiskEngine.ts#L20-L36) & [unified_risk_engine.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py#L23-L39)) uses **7 dimensions** summing to `100` (`spof: 20, coupling: 16, criticality: 16, cycles: 16, broken_fragile: 14, depth_propagation: 10, external_exposure: 8`), `ROUND_HALF_UP` exact decimal aggregation, evidence completeness tracking, and thresholds **`CRITICAL >= 70.0, HIGH >= 50.0, MEDIUM >= 25.0, LOW < 25.0`**. | **Obsolete Formula** |
| **Sec 6.5 (`L559-569`)** | Documents retired 4-factor component score (`0.40 blast + 0.30 SPOF + 0.15 cycle + 0.15 fanin`). | Actual engine (`local_7dim_exposure_v1`, [unified_risk_engine.py:1722-1780](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py#L1722-L1780)) computes component-level `component_attributions` (`local_score_0_to_100`) and projects `risk_score = local_score_0_to_100 / 100`. | **Obsolete Formula** |
| **Sec 6.6–6.9 (`L572-615`)** | `6.6` Blast Radius ($G^T$) omits dependency-projection filtering (`EXPOSES`/`CONTAINS` excluded); `6.7–6.8` accurate conceptually but omits `CallerBreakageExposure` separation; `6.9` formulas match IR math in prose, though not matching old `evaluate_accuracy.ts` code. | Needs Phase 1 projection note + Phase 5 pure canonical delta vs `caller_breakage_exposure` separation. | **Needs Clarification** |
| **Sec 7 (`L618-642`)** | Heading & `L620` say **`Eight Dedicated Workspaces`**, but ASCII diagram lists `1..7`! | [Sidebar.tsx](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/components/layout/Sidebar.tsx#L46-L53) has **7** DecisionSubSection routes (`overview, topology, priorities, propagation, remediation, insights, evidence`) plus `DecisionCenterLandingPage` (`decision` overview route). Count mismatch must be stated unambiguously (`7` dedicated domain views + landing overview). | **Count Mismatch** |
| **Sec 8 (`L645-685`)** | Titled `Hypothetical Change Simulator & Causal Risk Ledger`; `L668` diagram shows `Causal Risk Ledger`; `8.2` titled `Causal Risk Attribution` claiming `"empirical point-reduction metrics"`. | Phase 5 (`P0-SIM-01`) migrated UI/schema to canonical **`Modeled Structural Risk Attribution Ledger`** (`modeled_risk_ledger`, `causal_risk_ledger` deprecated alias), pure Objective 2 sequential states $M_0 \to M_1 \to \dots \to M_n$ ($\Delta R_i = R(M_i) - R(M_{i-1})$), `SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE` non-causal disclosure, atomic HTTP `400` validation, and separated `CallerBreakageExposure`. | **Incorrect Terminology** |
| **Sec 9.1 & 9.8 (`L709`, `L738`, `L806-811`)** | `L709` & `L809` state `_analysis_cache` key is `project_id:systemName:|V|:|E|`; `L738` claims `Tarjan-verified Single Points of Failure`. | Phase 4 ([context_retrieval_service.py:231-248](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py#L231-L248)) replaced cache identity with `<project_id>:<sha256>` over canonically sorted `build_canonical_architecture_payload(...)` incorporating `phase2-unified-7dim-v1` and `phase2.1-explainable-v1`; `L420-476` grounds 7-dim findings, provenance, `cycle_rank`, `average_total_degree`, `average_out_degree`, counterfactual SPOFs, and modeled simulation attribution. | **Stale (Pre-Phase 4/2.1/6)** |
| **Sec 10 (`L814-854`)** | Claims internal consistency `"100% precision, recall, and F1"` (`L826`) and omits Phase 7 set-based precision / granularity / direction / type / evidence / confidence evaluation breakdown. | [reports/independent-ground-truth-validation.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/independent-ground-truth-validation.md) stays valid as historical baseline (`NOT_INDEPENDENT`), but `Sec 10` must align with updated `evaluate_accuracy.ts` set-based metrics and non-100% precision on coarse vs fine-grained repos. | **Stale Claims** |
| **Sec 13 (`L935-1064`)** | **Inaccurate Source Paths & Missing Core Modules:**<br>- Lists non-existent `src/engine/objective3Simulator.ts` (`L1022`) instead of [changeSimulatorEngine.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/engine/changeSimulatorEngine.ts).<br>- Omits `unifiedRiskEngine.ts`, `graphProjectionService.ts`, `componentClassifier.ts`, `entityIdentity.ts`, `structuralRiskEngine.ts`, `directCompareEngine.ts`, `architectureDiffEngine.ts`, `architectureReconstructor.ts`, `src/services/api.ts`.<br>- Backend listing (`L1054-1064`) omits `unified_risk_engine.py`, `graph_projection_service.py`, `classifier_service.py`, `metrics_service.py`, `complexity_service.py`, `simulation_service.py`, `codebase_service.py`, and lists `spof_service.py` as `Tarjan articulation point isolation`.<br>- `L1062` claims `Pytest Backend Suite (57/57 tests)` with only `test_assistant_failover.py` shown. | All cited files verified on disk; `objective2/backend/tests/` currently has **19 test modules (`115` pytest tests)**, not 1 file / 57 tests! Also `src/services/context_retrieval_service.py` never existed (`objective2/backend/app/assistant/context_retrieval_service.py` is accurate in tree `L1043`, though `P0` audit noted stale wording elsewhere). | **Broken Paths & Incomplete Tree** |
| **Sec 14 (`L1072-1114`)** | `L1076` claims `<600ms` bundle build (measured root build `~1.6–3.1s`); `L1077-1081` says `Pytest - 57/57 Passed`; omits Phase 1–6 verification suites (`test-phase2-unified-risk.ts`, `test-phase2-1-explainability.ts`, `test-phase5-simulation.ts`, `test-phase6-metrics.ts`, `test-cross-engine-parity.ts`, `test-graph-projections.ts`, `test-phase1-2-semantics.ts`, `run_phase5_regression_tests.ts`). | Freshly observed `pytest`: **`115 passed, 15 warnings`**; builds `~1.6–3.8s`. | **Outdated Metrics & Commands** |
| **Sec 15 (`L1121-1166`)** | Shows `cd objective2\backend` followed by `--app-dir objective2/backend` (`L1123-1124`) — a contradictory working directory (`objective2/backend/objective2/backend` fails if run sequentially from `objective2\backend`). | Correct command from root or `objective2\backend` via `run_backend.py` (`uvicorn app.main:app` inside `objective2\backend`) documented in [TRACEIQ_DEVELOPMENT_STARTUP_GUIDE.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_DEVELOPMENT_STARTUP_GUIDE.md). | **Buggy Command** |

---

## 3. Missing Functionality (Phase 7 Delta)

Summarizing everything required by Phase 7 that does **not** currently exist:

1. **Standard Set-Based Benchmark Evaluator (`P7-ACC-01`):**
   - `scripts/evaluate_accuracy.ts` lacks true set-based `TP`, `FP`, `FN` counting against ground truth (`FP = extracted \ matched_GT`, NOT `readme/.png/unknown`).
   - Still must separate **extraction completeness / recall** (`GT-covered / |GT|`) from **strict precision** (`matched / |Extracted|`).
   - Needs explicit, deterministic matching & granularity normalization rules **defined before computing metrics**, separating:
     - **Matched Ground Truth (`TP`)**
     - **Fine-Grained Valid Architectural Entities (`Granular Extras`)** — e.g., extracted `API_ENDPOINT`, `DATA_MODEL_DTO`, or internal `SOURCE_MODULE` handlers/routes when the ground-truth schema only enumerates macro `Service`/`Datastore` components (must not silently penalize valid fine-grained extraction *as* hallucination, yet must transparently report both **Strict Precision** against coarse GT and **Granularity-Aware / Verified Precision**).
     - **Unverified / Ungrounded Entities (`FP_ungrounded`)** — entities absent from GT and not accounted for as valid fine-grained architecture artifacts or source-verified entities.
2. **Granular Relationship, Direction, Type, Evidence & Confidence Metrics (`P7-ACC-02`):**
   - Currently `evaluate_accuracy.ts` conflates all relationship accuracy into one `sourceMatches && targetMatches` substring check (which falsely passed 3 mismatched endpoints via `"student"` substring overlap in `CurdJavaDemo`!).
   - Missing required metric channels:
     1. `entityRecall` and `entityPrecision` (+ `entityF1`) — reported cleanly at both strict and granularity-stratified levels.
     2. `relationshipRecall` and `relationshipPrecision` (+ `relationshipF1`) — strict pair+direction matching without two-way substring collisions.
     3. `relationshipDirectionAccuracy` — proportion of matched pairs whose direction `source -> target` matches GT (distinguishing reversed edges `target -> source` from completely missed edges).
     4. `relationshipTypeAccuracy` — exact semantic type match (`CALLS`, `USES`, `QUERIES`, `CONNECTS_TO`, `EXPOSES`, `DEPENDS_ON`, `REFERENCES_TYPE`) among matched directed pairs, clearly reporting semantic evolution (e.g., Phase 1.2 `USES`+`CALLS`+`REFERENCES_TYPE` separating DI vs call vs generic parameter, or `CALLS` vs `CONNECTS_TO` in Python).
     5. `evidenceLocalizationAccuracy` — breakdown verifying (a) `fileExistsInZip`, (b) `hasPositiveLineNumber` (`line > 0` or manifest exception noted explicitly), and (c) `hasNonEmptySnippet` + `hasMethod`, reported honestly without masking missing line numbers on CSV (`primary-dataset`) or `package.json` manifest edges.
     6. `confidenceCalibration` — measurable breakdown of confidence tiers (`HIGH`, `MEDIUM`, `LOW`, numeric `confidence_score`) vs match/evidence validity status across extracted relationships (since ground truth does not carry binary truth probabilities for calibration curve AUC/ECE, report measurable empirical calibration buckets: e.g., valid-evidence & GT-matched rates by `HIGH`/`MEDIUM`/`LOW` tier, stating sample-size limits explicitly).
3. **Ground-Truth Consistency Audit Without Metric Fabrication (`P7-ACC-03`):**
   - `evaluation/ground_truth/CurdJavaDemo.json` has pre-Phase-1.2 endpoint IDs (`api-put-api-student-update-id` vs Phase 1.2 canonical `api-put-api-student-update-param-id`) and labels `StudentService -> StudentRepo` / `Student -> Student` purely as `CALLS`.
   - Decision required before or during Phase 7 implementation: normalize matching rules cleanly (e.g., canonical route path comparison via `normalizeRoutePath` or updated schema metadata alongside strict ID match) and explicitly document why GT coarse labels (`nodejs_microservice.json` `proxy` vs `nginx-proxy`, `AI-Customer-Feedback-Analyzer.json` `CONNECTS_TO` vs `CALLS`) differ from AST extraction, **without lowering bar or fabricating 100% scores**.
4. **Cross-Document Technical Manual Reconciliation (`P7-DOC-01..06`):**
   - Complete update of [content.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/content.md) Sections `1, 2, 3.1, 3.3, 4, 6.1, 6.3, 6.4, 6.5, 6.6–6.9, 7, 8, 9, 10, 13, 14, 15, 16` to match the verified Phases 1–6 codebase.

---

## 4. File-Level Implementation Plan

| Issue ID | Current Status | Files Requiring Modification | Exact Technical Changes Required |
| :--- | :--- | :--- | :--- |
| **`P7-ACC-01`** | Not implemented | [scripts/evaluate_accuracy.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/evaluate_accuracy.ts) | 1. Replace `readme/.png/.jpg/dockerfile/unknown` FP rule with strict deterministic set-based matching (`TP`, `FP`, `FN`) for both entities and relationships.<br>2. Replace two-way `.includes()` token matching with exact canonical ID / canonical route / explicit alias normalization (preventing `"student"` substring false matches).<br>3. Separate **Strict GT Set Metrics** from **Granularity-Aware Metrics** (using `classifyComponent` / `component_category` to bucket extracted fine-grained `API_ENDPOINT`, `DATA_MODEL_DTO`, and internal `SOURCE_MODULE` sub-nodes absent from coarse GT without inflating/hiding FP counts). |
| **`P7-ACC-02`** | Not implemented | [scripts/evaluate_accuracy.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/evaluate_accuracy.ts) | Add explicit metrics & structured JSON output fields for:<br>- `entityRecall`, `entityPrecision`, `entityF1` (strict & granularity-adjusted)<br>- `relationshipRecall`, `relationshipPrecision`, `relationshipF1`<br>- `relationshipDirectionAccuracy` (matched directed vs reversed)<br>- `relationshipTypeAccuracy` (exact relationship type match + confusion notes)<br>- `evidenceLocalizationAccuracy` (`fileInZipPct`, `positiveLinePct`, `nonEmptySnippetPct`, `fullLocalizationPct`)<br>- `confidenceCalibration` (`byTier`: `HIGH`/`MEDIUM`/`LOW` counts, evidence-complete %, and GT-match rate where measurable) |
| **`P7-ACC-03`** | Conflicted / drifted | [evaluation/ground_truth/*.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/evaluation/ground_truth/CurdJavaDemo.json) *(read/annotation or matching metadata — verify approval policy)*, [scripts/evaluate_all_repos.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/evaluate_all_repos.ts) | Align matching rules (`canonicalApiEndpointId` / normalized HTTP route equivalence, documented granularity level per benchmark repo: `CurdJavaDemo` = class+route level, `AI-Customer-Feedback-Analyzer` = module+external level, `nodejs_microservice` = service+infra macro level). Optionally harmonize `evaluate_all_repos.ts` with the same directional/type/evidence helpers or add clear deprecation note if superseded by `evaluate_accuracy.ts`. |
| **`P7-ACC-04`** | Stale output (`2026-11-22`) | [reports/reconstruction-accuracy-results.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/reconstruction-accuracy-results.json) *(and optional update note in `reconstruction-evaluation.md`)* | Re-run updated `scripts/evaluate_accuracy.ts` to regenerate honest, reproducible benchmark output in `reports/reconstruction-accuracy-results.json` preserving `NEG-01..08` and recording non-100% metrics truthfully. |
| **`P7-DOC-01`** | Obsolete formulas | [content.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/content.md) (`Sec 6.1, 6.3, 6.4, 6.5, 6.6–6.8`) | Rewrite Section 6 mathematical specs to match production:<br>- `6.1`: Explicitly define $G_{\text{dep}} = (V, E_{\text{dir}})$ & projections (`GraphProjectionService`), `average_total_degree` ($2E_{\text{dir}}/V$), `average_out_degree` ($E_{\text{dir}}/V$), `ROUND_HALF_UP` policy, `density`, and `cycle_rank` ($E_{\text{undir}} - V + P$).<br>- `6.3`: Document directed counterfactual SPOF isolation ($G_{\text{dep}} \setminus \{v\}$), shared terminal sink detection, and 3-way artifact eligibility (`OPERATIONAL_SPOF_CANDIDATE`, `STRUCTURAL_ARTICULATION_ONLY`, `DEPENDENCY_CRITICAL_ARTIFACT`, `NON_SPOF`) — remove Tarjan DFS misstatement.<br>- `6.4`: Replace retired 4-term formula with canonical **7-dimension model** (`phase2-unified-7dim-v1`, weights `16/16/20/16/8/10/14`, thresholds `70/50/25`, exact decimal summation, Phase 2.1 evidence completeness & attribution).<br>- `6.5`: Document `local_7dim_exposure_v1` component attribution.<br>- `6.6–6.8`: Document Phase 1 projection filtering + Phase 5 pure Objective 2 compare/simulation deltas separated from `CallerBreakageExposure`. |
| **`P7-DOC-02`** | Incorrect terminology | [content.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/content.md) (`Sec 1, 2, 8`) | Replace all `Causal Risk Ledger` / `Causal Attribution` empirical claims with **`Modeled Structural Risk Attribution Ledger`**, sequential intermediate evaluation $M_0 \to M_1 \to \dots \to M_n$, order-dependent interaction disclosures (`SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE`), atomic HTTP `400` validation, and `CallerBreakageExposure` separation (`causal_risk_ledger` noted only as deprecated alias). |
| **`P7-DOC-03`** | Pre-Phase 4 cache | [content.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/content.md) (`Sec 9.1, 9.8`) | Update `9.1` & `9.8` from `project_id:systemName:|V|:|E|` & `Tarjan` to Phase 4 canonical **SHA-256 content hash** (`compute_architecture_cache_key`, insertion-order invariance, `phase2-unified-7dim-v1` + `phase2.1-explainable-v1` schema tokens) and Phase 2.1/6 grounded context injection. |
| **`P7-DOC-04`** | Outdated benchmark claims | [content.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/content.md) (`Sec 1.2, 6.9, 10`) | Sync `6.9` and `10` with the new set-based IR metrics, granularity rules, direction/type/evidence/confidence breakdowns, and measured honest values from regenerated `reconstruction-accuracy-results.json` (eliminating indefensible 100% precision claims). |
| **`P7-DOC-05`** | Inaccurate schemas & paths | [content.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/content.md) (`Sec 3.1, 3.3, 4, 7, 13, 14, 15`) | 1. Fix `7` vs `8` Decision Center count (`7` domain views + landing screen).<br>2. Sync `3.1` & `4` with Phase 1.1/1.2 schema & parser extensions.<br>3. Fix Sec 13 tree (`changeSimulatorEngine.ts`, `unifiedRiskEngine.ts`, `graphProjectionService.ts`, `componentClassifier.ts`, `entityIdentity.ts`, `structuralRiskEngine.ts`, `unified_risk_engine.py`, `complexity_service.py`, `simulation_service.py`, `graph_projection_service.py`, `classifier_service.py`, 19 pytest modules).<br>4. Fix Sec 14 verified commands & counts (`115 passed` pytest, Phase 1–6 TS test scripts, actual build timing ranges).<br>5. Fix Sec 15 conflicting `--app-dir` uvicorn invocation command. |
| **`P7-TEST-01`** | Missing | *(New)* deterministic test script (e.g., `scripts/test-phase7-benchmark.ts`) | Deterministic unit/integration assertions verifying `evaluate_accuracy.ts` set-based IR math (rejecting synthetic false matches like substring overlaps, distinguishing reversed edges, catching wrong relationship types, detecting missing file/line evidence, and enforcing `precision = TP/(TP+FP)`, `recall = TP/(TP+FN)`). |

---

## 5. Acceptance Criteria

Phase 7 will be accepted **only when all criteria below pass**:

1. **`evaluate_accuracy.ts` Mathematical & Semantic Correctness:**
   - Zero reliance on `readme/.png/.jpg/dockerfile/unknown`-only false positive definitions; standard set-based $TP / (TP + FP)$ and $TP / (TP + FN)$ applied cleanly.
   - Matching rules are explicit, asymmetric against accidental substring collisions (confirmed `"student"` bug eliminated), and deterministic before metrics calculation.
   - Reports all required dimensions separately:
     - Entity extraction recall & precision (plus F1), with coarse-vs-fine granularity stratification documented and measured transparently.
     - Relationship extraction recall & precision (plus F1).
     - Relationship direction accuracy (`source -> target` vs reversed `target -> source`).
     - Relationship type accuracy (`CALLS`, `USES`, `QUERIES`, `CONNECTS_TO`, `EXPOSES`, etc.).
     - Evidence localization accuracy (`file`, positive `line`, non-empty `snippet`).
     - Confidence calibration summary across confidence tiers (`HIGH`, `MEDIUM`, `LOW`).
   - Negative suite (`NEG-01..08`) still passes `8/8`.
   - Zero fabricated extraction improvements or tuned rules hiding genuine precision/type gaps.
2. **`content.md` 100% Consistency with Frozen Codebase (Phases 1–6):**
   - Zero occurrences of defunct 4-term `0.35 density / 0.35 SPOF / 75+ CRITICAL` formula as active code, `M - N + 2P` / `"McCabe"` complexity attribution, undirected `Tarjan` SPOF claim, `project_id:systemName:|V|:|E|` cache key claim, or `"Causal Risk Ledger"` / `"empirical"` causal claims (deprecated compatibility aliases explicitly labeled as deprecated).
   - `Section 6.1.1` resolves the `M/N` vs `2M/N` internal contradiction cleanly into `Average Total Degree (2E_dir/V)` and `Average Out-Degree (E_dir/V)`.
   - Every file path and command listed in Sections 13–15 exists and executes cleanly on disk.
   - Section 10 benchmark numbers match `reports/reconstruction-accuracy-results.json` verbatim.
3. **Zero Regression on Frozen Phases 1–6:**
   - Unchanged files verified for Phases 2, 4, 5, and 6 core engines (`unifiedRiskEngine.ts`, `unified_risk_engine.py`, `complexity_service.py`, `context_retrieval_service.py`, `simulation_service.py`, `changeSimulatorEngine.ts`, `objective2AnalysisEngine.ts`, schemas, UI components).

---

## 6. Regression Testing Strategy

Because Phase 7 modifies evaluation tooling (`scripts/evaluate_accuracy.ts`, optionally `scripts/evaluate_all_repos.ts`) and documentation (`content.md`) rather than runtime analysis engines, verification centers on **benchmark integrity tests + full frozen-baseline preservation checks**:

1. **New Phase 7 Benchmark Verification (`scripts/test-phase7-benchmark.ts`):**
   - Synthetic confusion-matrix fixtures verifying exact `TP`, `FP`, `FN`, Precision, Recall, and F1 arithmetic.
   - Substring collision regression test (verifying `api-put-api-student-update-id` never falsely matches `student`).
   - Reversed-direction test (`B -> A` counted as direction error against `A -> B`).
   - Relationship-type mismatch test (`CALLS` vs `CONNECTS_TO` counted as direction-valid, type-mismatch).
   - Missing-evidence test (missing file or `line <= 0` properly lowers localization accuracy rather than passing silently).
   - Granularity stratification check (verifying `API_ENDPOINT` / `DATA_MODEL_DTO` extras are classified separately from hallucinated entities while still reported transparently in strict precision).
2. **Real Corpus Execution:**
   - Run `npx tsx scripts/evaluate_accuracy.ts` against `CurdJavaDemo.zip`, `AI-Customer-Feedback-Analyzer-main.zip`, and `nodejs_microservice-master.zip` and verify output JSON matches code behavior cleanly.
3. **Full Regression & Build Verification (Frozen Phases 1–6 Guard):**
   - Backend Pytest: `.\.venv\Scripts\python.exe -m pytest tests/ -v` (must remain **`115 passed, 0 failed`**).
   - Cross-engine parity: `npx tsx scripts/test-cross-engine-parity.ts` (`16/16` parity + `14/14` rounding + `11/11` simulation).
   - Phase 6 complexity suite: `npx tsx scripts/test-phase6-metrics.ts`.
   - Phase 5 simulation suite: `npx tsx scripts/test-phase5-simulation.ts`.
   - Phase 2 & 2.1 risk/explainability suites: `npx tsx scripts/test-phase2-unified-risk.ts`, `npx tsx scripts/test-phase2-1-explainability.ts`.
   - Phase 1 / 1.2 / compare suites: `npx tsx scripts/test-graph-projections.ts`, `npx tsx scripts/test-phase1-2-semantics.ts`, `npx tsx scripts/test-real-analyze-compare.ts`.
   - All 3 production builds: root (`npm run build`), `objective2/frontend`, and `frontend`.

---

## 7. Risks and Dependencies

### 7.1 Technical & Methodological Risks
1. **Risk of "Moving the Goalposts" in Ground Truth vs Matcher:**
   - Modifying `CurdJavaDemo.json` or relaxing matching rules to artificially force Precision/Recall back up to `100%` violates Phase 7's core integrity constraint (`Do not invent benchmark improvements`).
   - **Mitigation:** Keep existing macro ground-truth baselines intact (documenting structural granularity levels explicitly: macro-service vs class+route) OR handle canonical route ID format evolution transparently with dual reporting (**Strict Exact Set** alongside **Canonical-Route / Granularity-Aware Set**), so both raw unadjusted precision (`~10–12%` on `nodejs_microservice` with 57 extracted nodes vs 7 coarse GT nodes; `75%` on `AI-Customer-Feedback-Analyzer`) and granularity-explained recall/precision are visible.
2. **Evidence Line-Number Exception Semantics (`package.json` & `.csv`):**
   - Manifest-level dependencies (`package.json` in `nodejs_microservice`) and dataset files (`google paly store_reviews.csv` in `AI-Customer-Feedback-Analyzer`) legitimately lack source-code line numbers (`line: undefined`), even though file existence and snippet provenance are populated.
   - **Mitigation:** Report granular sub-metrics under `evidenceLocalizationAccuracy`: `fileInArchivePct`, `lineNumberPresentPct` (strict positive line), `manifestOrDatasetAwareLinePct` (explicitly distinguishing source code lines from file/manifest edges), and `snippetPresentPct` — avoiding hidden gaps without fabricating line numbers.
3. **Accidental Engine Edits:**
   - Observing real AST differences (`CONNECTS_TO` vs `CALLS` in Python, `app-service` extra entity in Streamlit, 6 missing line numbers in `package.json`) might tempt tuning `pythonAnalyzer.ts` or `codebaseAnalyzer.ts`.
   - **Mitigation:** Strict Phase 7 freeze — benchmark **measures** the frozen analyzers honestly; analyzer extraction changes (Java overloads, Celery, etc.) belong to **Phase 8** or later explicit tasks.
4. **Independence Disclosure (`NOT_INDEPENDENT`):**
   - `evaluation/ground_truth/` was originally constructed internally ([independent-ground-truth-validation.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/independent-ground-truth-validation.md)); Phase 7 fixes the *metric computation* and reports real FP/type/evidence behavior cleanly while preserving the honest `NOT_INDEPENDENT` audit disclosure in both `reconstruction-accuracy-results.json` and `content.md`.

### 7.2 Dependencies
- **Blocked Until Now (Now Satisfied):** Phases 1, 1.1, 1.2, 2, 2.1, 2.2, 4, 5, and 6 are all implemented, audited, and frozen. Zero runtime blocker remains before Phase 7.
- **Independent from Runtime Code:** Because Phase 7 touches only benchmark/evaluation scripts and documentation (`scripts/evaluate_accuracy.ts`, `reports/reconstruction-accuracy-results.json`, `content.md`, new benchmark unit test script), it has **zero dependency risk** toward frozen application APIs, UI, SQLite DBs, or risk scores.
- **Downstream Link to Phase 8:** Optional Phase 8 parser refinements (Java overload resolution, Celery queue edges, SSE heartbeat) remain untouched and unstarted until after Phase 7 approval.

---

## 8. Recommended Implementation Sequence

Once approved, execute Phase 7 in five controlled steps:

1. **Step 1 — Lock Benchmark Specification & Granularity Rules:**
   - Formalize exact matching rules (entity canonical ID/alias rules, entity granularity categories via `component_category`, directed pair matching, direction-reversal detection, relationship-type comparison, evidence localization checks, and confidence-tier calibration buckets) without modifying analyzers or fabricating GT targets.
2. **Step 2 — Refactor `scripts/evaluate_accuracy.ts` (and align/annotate `evaluate_all_repos.ts` if approved):**
   - Implement strict set-based IR math (`TP/(TP+FP)`, `TP/(TP+FN)`), separate recall from precision, output all 7 requested accuracy/localization/calibration dimensions, preserve `NEG-01..08`, and regenerate [reports/reconstruction-accuracy-results.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/reconstruction-accuracy-results.json).
3. **Step 3 — Add Deterministic Phase 7 Benchmark Self-Tests (`scripts/test-phase7-benchmark.ts`):**
   - Verify the evaluator's own IR arithmetic, substring-collision immunity, direction/type checks, and missing-evidence detection cleanly.
4. **Step 4 — Synchronize `content.md` End-to-End:**
   - Update mathematical specifications (`Sec 6.1, 6.3, 6.4, 6.5, 6.6–6.9`), Change Simulator modeled ledger & sequential attribution (`Sec 1, 2, 8`), Assistant SHA-256 cache & grounding (`Sec 9`), Benchmark findings (`Sec 10`), architecture tree & schema docs (`Sec 3, 4, 7, 13`), and verified test/startup commands (`Sec 14, 15`) with exact verified links and freshly measured benchmark numbers.
5. **Step 5 — Run Full Verification & Frozen-Baseline Regression Check:**
   - Execute Phase 7 tests + `evaluate_accuracy.ts` + full pytest (`115 passed`), all Phase 1–6 parity/simulation/risk/complexity TS suites, and all 3 frontend production builds; confirm zero diffs on frozen Phase 2/4/5/6 engine files; deliver `reports/TRACEIQ_PHASE7_COMPLETION_REPORT.md`.

---

### Items Requiring Clarification / User Decision Before Approval
1. **Granularity & Ground Truth Handling (`evaluation/ground_truth/CurdJavaDemo.json`):** `CurdJavaDemo.json` uses pre-Phase-1.2 route IDs (`api-delete-api-student-delete-id`) and labels `StudentService -> StudentRepo` / `Student` as `CALLS` whereas Phase 1.2's frozen analyzer emits `api-delete-api-student-delete-param-id` (name still matches `"DELETE /api/student/delete/{id}"`) and `USES` + `CALLS` + `REFERENCES_TYPE`. Should Phase 7 keep `CurdJavaDemo.json` read-only and resolve canonicalized HTTP method+path equivalence inside `evaluate_accuracy.ts`'s matcher rules (reporting the type/granularity gap transparently), OR allow metadata annotation on `CurdJavaDemo.json`? *(Recommended: Keep `CurdJavaDemo.json` untouched as a historical ground truth spec and implement explicit, deterministic HTTP method+route equivalence + granularity rules in `evaluate_accuracy.ts`, reporting exact type-match vs pair-match separately.)*
2. **Scope of `scripts/evaluate_all_repos.ts`:** Should `evaluate_all_repos.ts` also be updated/harmonized with relationship-type/direction/granularity reporting during Phase 7, or kept untouched with focus strictly on `scripts/evaluate_accuracy.ts`? *(Recommended: Keep primary Phase 7 focus on `scripts/evaluate_accuracy.ts` per original spec, and optionally note `evaluate_all_repos.ts` status unless requested.)*

---

**Audit Status: COMPLETE — Read-Only Verification Finished**  
Zero source files, tests, schemas, configs, or UI files were modified. Waiting for explicit approval before implementing Phase 7.
