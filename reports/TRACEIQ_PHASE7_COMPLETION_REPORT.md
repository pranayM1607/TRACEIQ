# TRACEIQ — Phase 7 Completion Report
## Benchmark and Documentation Correction (`evaluate_accuracy.ts` & `content.md`)

**Completion Date:** 2026-12-13  
**Phase:** Phase 7 — Benchmark and Documentation Correction (`P1 Accuracy` & `P3 Docs`)  
**Canonical Risk Engine Version:** `phase2-unified-7dim-v1` (frozen, untouched)  
**Pre-Implementation Audit:** [TRACEIQ_PHASE7_PRE_IMPLEMENTATION_AUDIT.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_PHASE7_PRE_IMPLEMENTATION_AUDIT.md)  
**Master Roadmap Reference:** [TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md)

---

## 1. Executive Summary & Scope Verification

Phase 7 has been completed across the two approved target files without modifying any frozen Phase 1–6 engines, schemas, UI components, ground-truth JSON specs, or backend/frontend test logic:

1. **`scripts/evaluate_accuracy.ts` (Phase 7A + Final Evaluator Integrity Pass):** Replaced non-standard `readme`/`.png`/`unknown` false-positive logic and unsafe two-way `.includes()` substring matching with deduplicated set-based IR metrics ($TP / (TP + FP)$, $TP / (TP + FN)$, $F_1$), deterministic 1-to-1 entity matching, canonical HTTP method+route equivalence (`canonicalApiEndpointId`), granularity stratification (`classifyComponent`), deduplicated ground-truth relationship pair vs. exact typed set intersection, direction accuracy, relationship type accuracy, manifest-aware evidence localization (`nonEmptySnippetCount` / `nonEmptyMethodCount`), runtime IR bounds assertions, and honest confidence calibration non-measurability disclosure. Regenerated [reports/reconstruction-accuracy-results.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/reconstruction-accuracy-results.json).
2. **`content.md` (Phase 7B):** Synchronized Sections `1, 2, 3.1, 3.3, 4, 6.1, 6.3, 6.4, 6.5, 6.6–6.9, 7, 8, 9.1, 9.8, 10, 13, 14, and 15` with the verified frozen Phases 1–6 codebase, removing obsolete risk formulas (`0.35 / 0.35 / 0.15 / 0.15`), Tarjan SPOF claims, `"Causal Risk Ledger"` claims, conflicting `M/N` vs `2M/N` degree definitions, pre-Phase-4 cache keys, nonexistent paths (`objective3Simulator.ts`), stale pytest counts (`57/57`), and unsupported `100%` precision/F1 claims.
3. **`scripts/evaluate_all_repos.ts` & `evaluation/ground_truth/*.json`:** Preserved untouched as approved.

---

## 2. Exact Files Modified & Generated

| File Path | Action | Scope Role | Last Modified Verification |
| :--- | :---: | :--- | :--- |
| [scripts/evaluate_accuracy.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/evaluate_accuracy.ts) | **Modified** | Phase 7A set-based IR evaluator, GT relationship deduplication, `nonEmpty*` evidence naming, self-tests (`EVAL-01..08`), `NEG-01..08` | Phase 7 (`20:xx`) — `oxlint` `0` warnings / `0` errors |
| [content.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/content.md) | **Modified** | Phase 7B technical manual synchronization across Sections `1–15` | Phase 7 (`20:xx`) |
| [reports/reconstruction-accuracy-results.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/reconstruction-accuracy-results.json) | **Regenerated** | Output written by `npx tsx scripts/evaluate_accuracy.ts` | Phase 7 (`20:xx`) |
| [reports/TRACEIQ_PHASE7_COMPLETION_REPORT.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_PHASE7_COMPLETION_REPORT.md) | **Created** | Phase 7 verification & completion deliverable | Phase 7 (`20:xx`) |

All Phase 1–6 production engines (`src/engine/*`, `src/components/*`, `objective2/backend/app/*`, `objective2/backend/tests/*`, `evaluation/ground_truth/*.json`) retained pre-Phase-7 timestamps (`<= 19:xx`) with zero edits.

---

## 3. Before vs. After Evaluator Behavior & Matching Rules

### 3.1 Summary of Algorithmic Corrections (`scripts/evaluate_accuracy.ts`)

| Aspect | Before Phase 7 | After Phase 7 (`phase7-set-based-ir-v1`) |
| :--- | :--- | :--- |
| **Entity False Positives (`FP`)** | Counted ONLY entities matching `'readme'`, `'.png'`, `'.jpg'`, `'dockerfile'`, or `'unknown'`. Extra extracted entities outside GT yielded `FP = 0` (`100%` precision). | Set-based: `FP = totalExtracted - matchedTp` across all extracted entities (`strictCanonical` & `aliasAware`), paired with transparent granularity breakdown via `classifyComponent`. |
| **Relationship False Positives (`FP`) & Deduplication** | Counted ONLY self-loops (`s === t`) or `'unknown'` targets (`FP = 0`). | Set-intersection over unique directed pairs (`gtPairRecords` vs `extractedPairs`) and unique typed triples (`gtTypedRecords` vs `extractedTyped`) constructed after endpoint resolution. Duplicate GT records (including duplicate unresolved records) and duplicate extracted records collapse cleanly so neither can inflate TP, FN, direction accuracy, or type accuracy. |
| **Entity / Endpoint Matching** | Unrestricted two-way substring check (`eNorm.includes(gtNorm) || gtNorm.includes(eNorm)`), matching parameterized endpoints (`api-*-student-*-id`) to `student`. | **Zero unrestricted substring matching.** `strictCanonical` uses 1-to-1 greedy exact normalized ID slug or exact trimmed lowercase name. `aliasAware` adds (a) canonical HTTP method+route equivalence via `canonicalApiEndpointId` (`API` type only) and (b) explicit documented profile aliases (`proxy <-> nginx-proxy` on `nodejs_microservice`). |
| **Relationship Semantics** | Ignored `gtRel.type`, conflated direction & pairs, allowed substring false hits. | Separately evaluates: **A.** Directed Pairs, **B.** Exact Typed Triples (`source, target, direction, type`), **C.** Direction Accuracy (`forward / (forward + reversed)`), and **D.** Type Accuracy (`exactTypeMatched / matchedForwardPairs`). |
| **Zero Denominators** | Assumed `1.0` unconditionally for any zero denominator. | Explicit `computeIrMetrics(tp, fp, fn)`: `precision = 1.0` when `tp+fp===0 && fn===0` else `0.0`; `recall = 1.0` when `tp+fn===0 && fp===0` else `0.0`; `f1 = (2*P*R)/(P+R)` when `P+R>0` else `0.0`. |
| **Evidence & Confidence** | Not reported in `evaluate_accuracy.ts`. | Reports ZIP file existence rate, positive source-code line count, manifest/dataset edges without line numbers separately, missing source lines, `nonEmptySnippetCount`, `nonEmptyMethodCount` (explicitly NOT claiming source-verified snippet/method validation), non-availability of GT file/line references, and `NOT_MEASURABLE_INSUFFICIENT_LABELED_OUTCOMES` for confidence calibration. |

---

## 4. Per-Repository Benchmark Results (Recomputed Live)

Executed via `npx tsx scripts/evaluate_accuracy.ts` (snapshot saved in [reports/reconstruction-accuracy-results.json](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/reconstruction-accuracy-results.json)):

### 4.1 Entity, Granularity, Relationship Pair & Typed Metrics

| Repository (`Granularity Tier`) | Entity Matching Mode | `TP` / `FP` / `FN` | Precision | Recall | `F1` | Rel Pairs (`TP/FP/FN` & P/R/F1) | Exact Typed Rels (`TP/FP/FN` & P/R/F1) |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| **`CurdJavaDemo`** (`CLASS_AND_ROUTE`) | Strict Canonical | `13 / 0 / 0` | `100.0%` | `100.0%` | `100.0%` | `11 / 2 / 0` (`P=84.6%`, `R=100.0%`, `F1=91.7%`) | `11 / 7 / 0` (`P=61.1%`, `R=100.0%`, `F1=75.9%`) |
| | Alias / Route-Aware | `13 / 0 / 0` | `100.0%` | `100.0%` | `100.0%` | `11 / 2 / 0` (`P=84.6%`, `R=100.0%`, `F1=91.7%`) | `11 / 7 / 0` (`P=61.1%`, `R=100.0%`, `F1=75.9%`) |
| **`AI-Customer-Feedback-Analyzer`** (`MODULE_AND_BOUNDARY`) | Strict Canonical | `3 / 1 / 0` | `75.0%` | `100.0%` | `85.7%` | `2 / 0 / 0` (`P=100.0%`, `R=100.0%`, `F1=100.0%`) | `1 / 1 / 1` (`P=50.0%`, `R=50.0%`, `F1=50.0%`) |
| | Alias / Route-Aware | `3 / 1 / 0` | `75.0%` | `100.0%` | `85.7%` | `2 / 0 / 0` (`P=100.0%`, `R=100.0%`, `F1=100.0%`) | `1 / 1 / 1` (`P=50.0%`, `R=50.0%`, `F1=50.0%`) |
| **`nodejs_microservice`** (`MACRO_SERVICE_AND_INFRA`) | Strict Canonical | `6 / 51 / 1` | `10.5%` | `85.7%` | `18.8%` | `8 / 90 / 3` (`P=8.2%`, `R=72.7%`, `F1=14.7%`) | `8 / 96 / 3` (`P=7.7%`, `R=72.7%`, `F1=13.9%`) |
| | Alias / Route-Aware | `7 / 50 / 0` | `12.3%` | `100.0%` | `21.9%` | `11 / 87 / 0` (`P=11.2%`, `R=100.0%`, `F1=20.2%`; coarse-core P=`91.7%`) | `11 / 93 / 0` (`P=10.6%`, `R=100.0%`, `F1=19.1%`) |

- **Macro Averages (`3` repositories, Alias-Aware):**
  - Entity Precision: `62.43%` (Strict: `61.84%`) | Entity Recall: `100.0%` (Strict: `95.24%`) | Entity F1: `69.20%` (Strict: `68.15%`)
  - Relationship Pair Precision: `65.28%` | Recall: `100.0%`
  - Exact Typed Relationship Precision: `40.56%` | Recall: `83.33%`

### 4.2 Direction, Relationship Type, Granularity, Evidence & Confidence Calibration

| Repository | Direction Accuracy | Type Accuracy | Granularity Breakdown | Evidence Localization (`totalRels`) | Confidence Calibration |
| :--- | :---: | :---: | :--- | :--- | :--- |
| **`CurdJavaDemo`** | **`100.0%`** (`11/11`) | **`100.0%`** (`11/11`) | Extracted `13` (`RUNTIME_SERVICE: 4, DATASTORE: 1, DATA_MODEL_DTO: 1, API_ENDPOINT: 7`), `0` residual ungrounded. Extra typed triples (`7`) stem from Phase 1.2 `USES`/`REFERENCES_TYPE` separation alongside `CALLS`. | `18/18` valid ZIP files, `18` positive source lines, `0` manifest-without-line, `0` source missing line, `18/18` `nonEmptySnippetCount` & `nonEmptyMethodCount`. GT file/line reference: `UNAVAILABLE`. | **`NOT_MEASURABLE_INSUFFICIENT_LABELED_OUTCOMES`** (Raw: `{HIGH: 17, MEDIUM: 1}`) |
| **`AI-Customer-Feedback-Analyzer`** | **`100.0%`** (`2/2`) | **`50.0%`** (`1/2`) | Extracted `4` (`RUNTIME_SERVICE: 2, EXTERNAL_SYSTEM: 1, DATASTORE: 1`); `1` ungrounded residual (`app-service`). Type mismatch: `streamlit-app -> google-gemini-api` extracted as `CALLS` vs GT `CONNECTS_TO`. | `2/2` valid ZIP files, `1` positive source line, `1` dataset CSV edge without line number (`google paly store_reviews.csv`), `0` source missing line, `2/2` `nonEmptySnippetCount` & `nonEmptyMethodCount`. GT file/line reference: `UNAVAILABLE`. | **`NOT_MEASURABLE_INSUFFICIENT_LABELED_OUTCOMES`** (Raw: `{HIGH: 2}`) |
| **`nodejs_microservice`** | **`100.0%`** (`11/11`) | **`100.0%`** (`11/11`) | Extracted `57` (`RUNTIME_SERVICE: 31, DATASTORE: 1, API_ENDPOINT: 19, DATA_MODEL_DTO: 6`) vs coarse 7-node GT (`nginx-proxy` labeled `proxy`): `50` fine-grained omitted nodes (`25 RUNTIME_SERVICE`, `19 API_ENDPOINT`, `6 DATA_MODEL_DTO`), `0` ungrounded residuals. `86` of `87` extra pairs touch fine-grained nodes; coarse-core pair P = `91.7%`. | `104/104` valid ZIP files, `98` positive source lines, `6` `package.json` manifest-derived edges without line numbers, `0` source missing line, `104/104` `nonEmptySnippetCount` & `nonEmptyMethodCount`. GT file/line reference: `UNAVAILABLE`. | **`NOT_MEASURABLE_INSUFFICIENT_LABELED_OUTCOMES`** (Raw: `{HIGH: 104}`) |

> **Evidence & Calibration Honesty Limitations:** Because `evaluation/ground_truth/*.json` does not encode ground-truth source file paths/line ranges or calibrated confidence truth probabilities, the evaluator explicitly reports `groundTruthEvidenceReferenceAvailable: false` and `confidenceCalibration.measurable: false` instead of fabricating localization accuracy percentages or calibration scores. Furthermore, `nonEmptySnippetCount` and `nonEmptyMethodCount` measure field non-emptiness only—not semantic verification against original source text.

---

## 5. `content.md` Synchronization Summary (Phase 7B)

All targeted discrepancies audited in [TRACEIQ_PHASE7_PRE_IMPLEMENTATION_AUDIT.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_PHASE7_PRE_IMPLEMENTATION_AUDIT.md) were resolved directly from production source verification:

1. **Sections 1, 2 & 8:** Replaced retired `"Causal Risk Ledger"` / `"empirical point-reduction metrics"` with **`Modeled Structural Risk Attribution Ledger`** (`modeled_risk_ledger`, `causal_risk_ledger` noted solely as deprecated compatibility alias), sequential evaluation $M_0 \to M_1 \to \dots \to M_n$, `SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE` non-causal disclosure, atomic HTTP `400` validation, and separate `CallerBreakageExposure` (`penalty = min(25, broken_dependency_count * 8)`, `exposure_adjusted_score = max(canonical_score, min(100, baseline + penalty))`). Updated deterministic score examples from `55.0/71.0` to measured baseline scores (`16.6`, `25.0`, `33.6`).
2. **Section 6.1.1:** Eliminated the internal contradiction (`M/N` formula vs `2M/N` prose), explicitly documenting $G_{\text{dep}} = (V, E_{\text{dir}})$, `average_total_degree` ($2E_{\text{dir}}/V$, alias `average_degree`), `average_out_degree` ($E_{\text{dir}}/V$), deterministic `ROUND_HALF_UP` rounding (`round_half_up` / `roundHalfUp`), and `cycle_rank = max(0, E_undir - V + P)`.
3. **Section 6.3:** Replaced retired undirected Tarjan articulation DFS descriptions with implemented **Directed Counterfactual Reachability ($G_{\text{dep}} \setminus \{v\}$) & Shared Terminal Sink Detection** plus the Phase 1.2 3-way eligibility matrix (`OPERATIONAL_SPOF_CANDIDATE`, `STRUCTURAL_ARTICULATION_ONLY`, `DEPENDENCY_CRITICAL_ARTIFACT`, `NON_SPOF`) and severity tiers.
4. **Sections 6.4 & 6.5:** Replaced obsolete 4-term system weights (`0.35/0.35/0.15/0.15`, `75+ CRITICAL`) and legacy 4-factor component priority score with canonical **`phase2-unified-7dim-v1`** (`spof: 20, coupling: 16, criticality: 16, cycles: 16, broken_fragile: 14, depth_propagation: 10, external_exposure: 8`; thresholds `CRITICAL >= 70.0`, `HIGH >= 50.0`, `MEDIUM >= 25.0`, `LOW < 25.0`; `0.75` prior on unavailable telemetry) and **`local_7dim_exposure_v1`** component attribution.
5. **Sections 9.1 & 9.8:** Replaced `project_id:systemName:|V|:|E|` & `Tarjan` references with Phase 4 canonical **SHA-256 content identity** (`<project_id>:<sha256>` over `build_canonical_architecture_payload` including `phase2-unified-7dim-v1` + `phase2.1-explainable-v1`, bounded `MAX_CACHE_ENTRIES = 50`).
6. **Sections 3.1, 3.3, 4, 6.6–6.9, 7, 10, 13, 14 & 15:** Updated schema interfaces (`confidence_label`, `confidence_score`, `component_category`, `is_runtime_component`, `operational_spof_eligible`, `evidenceList`), fixed Decision Center workspace count (`7` dedicated domain views + landing overview instead of `8`), updated benchmark Section 10 with freshly measured Phase 7 numbers (`NOT_INDEPENDENT`), fixed broken path `objective3Simulator.ts -> changeSimulatorEngine.ts`, documented all Phase 1–6 engine/service modules and `19` pytest modules (`115` tests instead of `57/57`), removed unrealistic `<600ms` bundle claim, and corrected the backend `uvicorn` startup invocation (`run_backend.py` / `uvicorn app.main:app` inside `objective2\backend`).

---

## 6. Verification & Regression Results (Run After All Final Edits)

Every suite below (other than unchanged UI builds run earlier after Phase 7B `content.md` sync) executed cleanly after the final corrective edit to `scripts/evaluate_accuracy.ts`:

| Check / Suite | Command | Outcome | Observed Counts / Notes |
| :--- | :--- | :---: | :--- |
| **Phase 7 Benchmark + Self-Tests + Negative Suite** | `npx tsx scripts/evaluate_accuracy.ts` | **PASSED (`exit 0`)** | `EVAL-01..08` (`8/8` PASS incl. 3 parameterized endpoint substring regression cases, confusion-matrix zero-denominator math, direction/type checks, Tests A–D duplicate GT/extracted/extra-type assertions, and `CONNECTS_TO` vs `CALLS` mismatch preservation); runtime `assertIrBounds` passed across all 3 corpora; `NEG-01..08` (`8/8` PASS). |
| **Evaluator Lint Check** | `npx oxlint scripts/evaluate_accuracy.ts` | **PASSED (`exit 0`)** | `Found 0 warnings and 0 errors` (`116` rules in `16ms`). |
| **Full Backend Pytest Suite** | `Push-Location objective2\backend; .\.venv\Scripts\python.exe -m pytest tests/ -v` | **PASSED (`exit 0`)** | **`115 passed, 15 warnings in 6.02s`** (`0` failed, `0` skipped — 15 pre-existing dependency deprecation warnings across `starlette`, `anyio`, `sqlalchemy`). |
| **Cross-Engine Parity (TS vs PY)** | `npx tsx scripts/test-cross-engine-parity.ts` | **PASSED (`exit 0`)** | `16/16` synthetic & real-repo rows (`0` mismatches: `CurdJavaDemo=16.6`, `microservices-demo=33.6`, `startupsense=25`) + `14/14` rounding boundary values + `11/11` Phase 5 simulation scenarios. |
| **Phase 6 Complexity & Degree Suite** | `npx tsx scripts/test-phase6-metrics.ts` | **PASSED (`exit 0`)** | `7/7` canonical topologies + `Parallel Case A/B` + `Boundary A (V=16 -> 0.13)` & `Boundary B (V=8 -> 0.13)` + `Objective4DecisionEngine`. |
| **Phase 2 Unified Risk Suite** | `npx tsx scripts/test-phase2-unified-risk.ts` | **PASSED (`exit 0`)** | `11` synthetic cases + `3` real repos passed. |
| **Phase 2.1 Explainability Suite** | `npx tsx scripts/test-phase2-1-explainability.ts` | **PASSED (`exit 0`)** | `14/14` synthetic cases + `3/3` real repos passed. |
| **Phase 5 Simulation Suite** | `npx tsx scripts/test-phase5-simulation.ts` | **PASSED (`exit 0`)** | `9/9` TypeScript simulation suites passed. |
| **Real Analyze & Compare Suite** | `npx tsx scripts/test-real-analyze-compare.ts` | **PASSED (`exit 0`)** | `6/6` tests passed. |
| **Phase 1 Graph Projections Suite** | `npx tsx scripts/test-graph-projections.ts` | **PASSED (`exit 0`)** | `10/10` projection cases + invariance & isolation passed. |
| **Phase 1.2 Semantics & Metrics Suite** | `npx tsx scripts/test-phase1-2-semantics.ts` | **PASSED (`exit 0`)** | Java AST, canonical API normalization, and `CurdJavaDemo` passed. |
| **Frontend Production Builds** *(verified after Phase 7B, no UI/src changes in corrective pass)* | `npm run build` / `objective2\frontend` / `frontend` | **PASSED (`exit 0`)** | Root `1.67s` (`2029` modules), Obj2 `1.21s` (`2007` modules), Obj1 `1.64s` (`2864` modules). |

---

## 7. Git Diff & Frozen Phase Preservation Verification

- `git diff --stat -- scripts/evaluate_accuracy.ts reports/reconstruction-accuracy-results.json content.md evaluation/ground_truth/` confirms `evaluation/ground_truth/` has `0` changes and Phase 7 modified only `content.md` (`1405` diff lines), `scripts/evaluate_accuracy.ts` (`1349` diff lines), and `reports/reconstruction-accuracy-results.json` (`542` diff lines), alongside creating `reports/TRACEIQ_PHASE7_PRE_IMPLEMENTATION_AUDIT.md` and `reports/TRACEIQ_PHASE7_COMPLETION_REPORT.md`.
- Filesystem timestamp verification confirms **zero modifications after `TRACEIQ_PHASE7_PRE_IMPLEMENTATION_AUDIT.md`** outside:
  - `scripts/evaluate_accuracy.ts`
  - `content.md`
  - `reports/reconstruction-accuracy-results.json`
  - `reports/TRACEIQ_PHASE7_COMPLETION_REPORT.md`
- **Frozen Phase 1–6 Guarantee Verified:** Phase 2 canonical risk (`CurdJavaDemo=16.6`, `microservices-demo=33.6`, `startupsense=25.0`), Phase 4 SHA-256 cache (`test_cache_*` tests passing), Phase 5 simulation deltas (`11/11` parity cases passing), and Phase 6 `ROUND_HALF_UP` degree parity (`16/16` parity cases passing) remain 100% unchanged.

---

**Status: PHASE 7 COMPLETE AND VERIFIED**

Phase 8 has not been started. Ready for independent review.
