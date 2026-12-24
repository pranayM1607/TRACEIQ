# TRACEIQ — OBJECTIVE 2 COMPLETION AUDIT

**Audit Date:** 2026-12-12  
**Audit Scope:** Independent completion review of **Objective 2** following Phases 1, 1.1, 1.2, 2 (`phase2-unified-7dim-v1`), and 2.1  
**Audit Constraint:** Strictly audit-only. Zero source files, formulas, risk weights, databases, or test suites were modified.

---

## Executive Verdict

**Objective 2 core analytical engines, mathematical models, evidence traceability, backend APIs, and cross-engine TypeScript/Python parity are COMPLETE and verified.**  
However, **full milestone sign-off has 4 bounded partial items / integration rough edges** (detailed in Sections 3, 4, and 5) plus cross-phase items intentionally scoped for **Phase 4** (Assistant SHA-256 cache key), **Phase 5** (sequential step-by-step Change Simulator deltas), and **Phase 7** (`content.md` specification sync). Before transitioning to **Objective 3 remediation/completion**, a concise **Objective 2 Hardening & Integration Cleanup (Phase 2.2)** is recommended to close the remaining UI/API/documentation inconsistencies without altering any Phase 2 formulas or weights.

---

## 1. Original Objective 2 Requirements (Source-Grounded)

Derived strictly from the official roadmap documents ([Problem statement & Objective---TraceIQ.pdf](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/docs/presentations/Problem%20statement%20&%20Objective---TraceIQ.pdf), [TraceIQ_Objective_1.pdf](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/docs/presentations/TraceIQ_Objective_1.pdf) Table 5, and [content.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/content.md) Sections 2, 6, and 7):

1. **Directed Dependency Graph Construction & Semantic Isolation:** Convert reconstructed entities and relationships into directed dependency graphs (`G_dep = (V, E_unique)`) while preserving containment (`CONTAINS`) and API exposure (`EXPOSES`) separately without inflating dependency metrics.
2. **Component & Topological Graph Metrics:** Calculate per-component in/out/total degree, distinct callers vs. parallel link counts, Brandes betweenness centrality, PageRank, undirected cycle rank (`E - V + P`), directed density, average degree, WCC/SCC counts, and max dependency chain depth.
3. **Critical Services Identification:** Rank structurally important services and transit hubs deterministically (`CriticalityService` + normalized hub scores).
4. **Single Points of Failure (SPOFs) Detection:** Identify transit articulation bottlenecks and shared terminal datastores/external sinks while distinguishing non-runtime code artifacts (`DATA_MODEL_DTO`, `API_ENDPOINT`, `UI_COMPONENT`, `LIBRARY_GENERATED`).
5. **High-Risk Dependencies & Cycle Detection:** Detect cyclic dependency loops (Johnson simple cycles + Tarjan SCC) and score high-risk dependency pairs once per unique `(source, target)` edge while retaining all parallel evidence observations.
6. **System-Level Structural Risk Scoring & Evidence Explainability:** Provide a canonical, normalized `0–100` composite risk model (`phase2-unified-7dim-v1`), 7-dimension breakdown, evidence completeness, and structured findings linked to physical source files/line ranges.
7. **Backend API, Persistence, and UI Integration:** Expose FastAPI endpoints (`/analyze`, `/projects/{id}/analysis`, `/critical-components`, `/spofs`, `/complexity`, `/risk-analysis`, `/metrics`, `/simulate`), persist runs to SQLite, and power root Unified UI (`RiskAnalysisPage`), standalone Objective 2 UI (`objective2/frontend`), Objective 3, Objective 4 Decision Center, Reports, and TraceIQ Assistant.

---

## 2. Completed Requirements

| Requirement | Implementation Evidence | Verification Basis |
| :--- | :--- | :--- |
| **Semantic Graph Projections** | [graphProjectionService.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/graphProjectionService.ts), [graph_projection_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/graph_projection_service.py), [graph_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/graph_service.py) | Fresh `test-cross-engine-parity.ts` (`14/14 PASS`) & `pytest` (`88 passed`) |
| **Component & Graph Complexity Metrics** | [metrics_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/metrics_service.py), [complexity_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/complexity_service.py), [objective2AnalysisEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective2AnalysisEngine.ts) | Fresh `test-cross-engine-parity.ts` (`0` mismatches on degree, density, cycle rank `E - V + P`, WCC, SCC, depth, betweenness, PageRank) |
| **Criticality Ranking & Parallel-Edge Risk** | [criticality_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/criticality_service.py), [risk_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/risk_service.py) | Aggregated `(source, target)` risk scoring with preserved supporting observations verified across TS & Python |
| **SPOF Semantics & Artifact Eligibility** | [spof_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/spof_service.py), [classifier_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/classifier_service.py), [componentClassifier.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/componentClassifier.ts) | Verified on directed counterfactual reachability, shared sink (`distinct_callers >= 2`), DTO/API exclusion across 11 synthetic + 3 real repos |
| **Canonical 7-Dimension Risk Engine (`phase2-unified-7dim-v1`)** | [unifiedRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/unifiedRiskEngine.ts), [unified_risk_engine.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py) | Preserves weights (`16,16,20,16,8,10,14`), thresholds (`70/50/25`), exact `0.0` clean score, `10.5` `UNAVAILABLE` prior |
| **7-Dimension Evidence Traceability & Local Component Attribution** | Same canonical engines + [schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py), [architecture.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/types/architecture.ts) | Fresh `test-phase2-1-explainability.ts` (`14/14` synthetic + `CurdJavaDemo` `7/7`, `microservices-demo` `16/16`, `startupsense` `16/16` source-linked findings) |
| **TypeScript / Python Cross-Engine Parity** | Both canonical pipelines (`pipeline_service.py` & `objective2AnalysisEngine.ts`) | Fresh `test-cross-engine-parity.ts`: **14/14 PASS (0 mismatches)** including findings, source locations, formulas, and `component_attributions` |
| **Backend REST Endpoints & Confidence Contract** | [endpoints.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/api/endpoints.py), [schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py) | Fresh `pytest` (`test_phase2_1_explainability.py`, `test_phase1_1_contracts_and_spofs.py`, `test_codebase_upload.py` pass inside `88 passed`) |
| **Root UI Risk Analysis & Decision Center Integration** | [RiskAnalysisPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/RiskAnalysisPage.tsx), [objective4DecisionEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective4DecisionEngine.ts), [ReportsPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ReportsPage.tsx) | Displays 7 dimensions, interactive formula drawer, source snippets, `decision-evidence` jump, and canonical component attribution |
| **AI Assistant Verified Context Grounding** | [context_retrieval_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py), [prompt_builder.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/prompt_builder.py) | Verified injection of `system_risk`, 7 dimensions, findings + `file:line_range` provenance, and selected component attribution |

---

## 3. Partially Completed Requirements

| Item | Current State | Exact Evidence & Gap |
| :--- | :--- | :--- |
| **1. Standalone Objective 2 UI (`objective2/frontend`) Parity with Phase 2.1 & Metric Labeling** | **Partially Completed** | [RiskTriageView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/frontend/src/components/triage/RiskTriageView.tsx#L196-L228) renders the 7-dimension summary strip and `missing_signals`, **but**: (a) line `969`–`982` prints `Calculation: {complexity.edge_count} / {complexity.node_count} = {complexity.average_degree}` where `average_degree` is actually `2*E/V` (arithmetic/terminology error from `P0-MET-02`), (b) line `1114` still claims cycles run on `"the directed multigraph"`, (c) there is no findings provenance/source-location inspector modal, and (d) [ComponentInspectionDrawer.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/frontend/src/components/details/ComponentInspectionDrawer.tsx#L58) still reads `component_risks` without surfacing `system_risk.component_attributions`. |
| **2. Average Degree UI Terminology (`P0-MET-02`)** | **Partially Completed** | [complexity_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/complexity_service.py#L19) computes `average_degree = (2 * E_dir) / V` (Average Total Degree), yet [ExecutiveOverviewPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/ExecutiveOverviewPage.tsx#L158) (`avg deg`), [RiskTriageView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/frontend/src/components/triage/RiskTriageView.tsx#L133) (`Avg Degree` / `E / V` display), and [objective4DecisionEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective4DecisionEngine.ts#L617) do not distinguish `Average Total Degree (2E/V)` from `Average Out-Degree (E/V)`. |
| **3. Legacy SQLite Read-Back Freshness** | **Partially Completed** | All existing `226` rows in root [objective2.db](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2.db) and `32` rows in [objective2/backend/objective2.db](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/objective2.db) deserialize cleanly without crashing (`0` errors). However, only `8/226` root rows have `system_risk` (`4` have `component_attributions`) and `0/32` nested DB rows have `system_risk`. [endpoints.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/api/endpoints.py#L171-L180) returns old persisted JSON verbatim from `GET /api/v1/projects/{id}/analysis` without re-hydrating `system_risk`. |
| **4. Root Documentation (`content.md`) Synchronization** | **Partially Completed** | Cycle rank (`E - V + P`) was updated in [content.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/content.md#L471-L478), **but** Section `6.4` (`L526-556`) still documents the superseded 4-term score (`0.35 density + 0.35 SPOF + 0.15 cycles + 0.15 scale`) and `75+ CRITICAL` threshold, Section `6.5` (`L560-569`) documents the obsolete component priority formula, and Section `6.1` (`L457`) states `M/N` instead of `2M/N`. *(Scoped for Phase 7 documentation cleanup.)* |

---

## 4. Missing or Unintegrated Requirements

| Item | Status | Observed Code Evidence |
| :--- | :--- | :--- |
| **1. Backend-to-Unified-UI Analysis Persistence Loop** | **Implemented but Not Integrated** | [TraceIQApi.runAnalysis](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/services/api.ts#L26-L44) (`/api/v1/analyze` on `:8001`) has **zero callers** anywhere in `src/`. All unified UI pages (`RiskAnalysisPage`, Decision Center, `DirectCompareView`, `ReportsPage`) compute Objective 2 solely in-browser via [Objective2AnalysisEngine](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective2AnalysisEngine.ts). Consequently, interactive unified UI uploads never write to Objective 2 SQLite or share backend run IDs unless Simulation or AI Assistant is invoked. |
| **2. Assistant Content-Based Cache Identity (`P0-CACHE-01`)** | **Not Implemented** *(Deferred to Phase 4)* | [ContextRetrievalService.get_trusted_backend_analysis](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py#L55) still keys `_analysis_cache` via `f"{project_id or 'anon'}:{sys_name}:{len(entities)}:{len(relationships)}"`. Two distinct topologies with equal `N` and `M` under the same `project_id`/`systemName` collide. |
| **3. Large-Scale Optimization for Counterfactual SPOF Search** | **Not Implemented** | [SpofService.detect_spofs](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/spof_service.py#L28-L59) and [objective2AnalysisEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective2AnalysisEngine.ts#L607-L635) iterate every candidate node `v` over every baseline reachable pair `(s, t)` calling `has_path(G \ {v}, s, t)` ($O(V \cdot |R_{\text{pairs}}| \cdot (V+E))$). On dense/chained DAGs (`N >= 80–120`), execution exceeds 10–25 seconds whereas 13–36 node sparse repos complete in `2–10 ms`. |
| **4. Objective 1 Backend Score Parity** | **Divergent Implementation** | [backend/app/services/graph_analysis.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/backend/app/services/graph_analysis.py#L203-L308) calculates only 5 of 7 Phase 2 dimensions (`coupling:16 + criticality:16 + spof:20 + cycles:16 + depth:10`, max `78`), omitting `external_exposure` (8) and `broken_fragile` (14). While unused by Unified UI `:5173` or Objective 2 `:8001`, standalone Objective 1 backend `:8000` still serves that incomplete score. |

---

## 5. Cross-Objective Integration Audit

| Consumer / Workflow | Consumes Canonical Objective 2 Outputs? | Integration Verdict & Details |
| :--- | :---: | :--- |
| **Objective 3: Change Simulator** ([ChangeSimulatorPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ChangeSimulatorPage.tsx), [changeSimulatorEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/changeSimulatorEngine.ts), [simulation_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/simulation_service.py)) | **YES** (Hybrid `:8001` API + TS fallback) | Calls `TraceIQApi.simulateChange` (`/api/v1/simulate` at L387) and falls back to `ChangeSimulatorEngine.simulateChange` (L390). Both delegate baseline/hypothetical analysis and ledger computation to `UnifiedRiskEngine.computeDeltaAndLedger` with exact `sum(ledger.points) == risk_delta` conservation. *(Phase 5 caveat remains: multi-change batches still evaluate net `hypo - curr` rather than sequential intermediate steps $M_1, M_2, \dots$.)* |
| **Objective 3: Impact Analysis & Diff** ([structuralRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/structuralRiskEngine.ts), [ImpactAnalysisPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ImpactAnalysisPage.tsx)) | **YES** (Client TS) | `computeImpactAnalysis` uses `GraphProjectionService` dependency projection; `computeStructuralRiskDelta` delegates directly to `UnifiedRiskEngine.computeDeltaAndLedger`. |
| **Objective 3: Direct Architecture Compare** ([DirectCompareView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx)) | **YES** (Client TS) | Evaluates `V1` and `V2` via `Objective2AnalysisEngine`, directional delta via `UnifiedRiskEngine`, and displays real ledger broken-dependency points (no hardcoded `+15.0 pts`). |
| **Objective 4: Decision Center** ([objective4DecisionEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective4DecisionEngine.ts), `ExecutiveOverviewPage`, `RiskPrioritiesPage`, `ChangePropagationPage`, `RemediationProjectionPage`, `ServiceInsightsPage`, `SourceEvidencePage`) | **YES** (Client TS) | Uses `Objective2AnalysisEngine`, `system_risk.component_attributions` (`local_7dim_exposure_v1`), `system_risk.dimensions`, `70/50/25` thresholds, and Phase 2 simulation presets (`ChangeSimulatorEngine`). |
| **Reports** ([ReportsPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ReportsPage.tsx)) | **YES** (Client TS) | Displays `GraphProjectionService` counts, `system_risk.score`, `evidence_completeness`, all 7 dimension cards, and top evidence-linked findings. |
| **TraceIQ AI Assistant** ([context_retrieval_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py), [TraceIQAssistant.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/assistant/TraceIQAssistant.tsx)) | **YES** (Authoritative `:8001` Python) | Runs `AnalysisPipeline.execute_analysis` on backend `:8001` and grounds responses in `system_risk`, 7 dimensions, verified findings, `file:line_range` sources, SPOFs, and critical components. *(Subject to `P0-CACHE-01` cache key collision bug on equal `N, M` graphs until Phase 4.)* |

---

## 6. Unresolved Technical Limitations & Unused Code

1. **Orphaned Backend Service (`flow_trace_service.py`):** [objective2/backend/app/services/flow_trace_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/flow_trace_service.py) has **0** imports or references across `objective2/backend/app/`.
2. **Duplicate SQLite Files When CWD Varies:** Root `objective2.db` (`226` runs) vs. `objective2/backend/objective2.db` (`32` legacy runs) exist because [objective2/backend/app/database/session.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/database/session.py) uses relative `sqlite:///./objective2.db`.
3. **Counterfactual SPOF Algorithmic Cost ($O(V \cdot |R_{\text{pairs}}| \cdot (V+E))$):** Fast (`~2–10 ms`) on 13–36 node repositories, but slow (`>10–25 s`) on dense synthetic chains of `80–120+` nodes because `has_path` is re-run per `(s, t)` pair inside the `for v in V` loop rather than single-source BFS from `s in ancestors(v)` on `G \ {v}`.
4. **Nonlinear Finding Attribution (`risk_contribution = null`):** Shared multi-finding dimensions (`criticality`, multiple `spof`, multiple `cycles`, multiple `external_exposure`, multiple `broken_fragile` buckets) report `null` per-finding points alongside `dimension_weighted_score` rather than falsely splitting non-additive saturation caps.
5. **Static Evidence Boundaries:** Structural risk and SPOF candidacy rely strictly on parsed AST/manifest models; runtime replica sets, circuit breakers, and live latency metrics are not inferred.

---

## 7. Verification Results (Fresh Runs vs. Prior Baseline Runs)

### 7.1 Executed Fresh During This Audit
| Command | Result | Observed Details |
| :--- | :--- | :--- |
| `objective2\backend\.venv\Scripts\python.exe -m pytest objective2/backend/tests -o pythonpath=objective2/backend -q` | **88 passed** (`6` warnings, `6.19s`) | Includes projections, Phase 1.1 SPOF/contracts, Phase 2 unified risk, and Phase 2.1 explainability & API/Assistant tests |
| `backend\venv\Scripts\python.exe -m pytest backend/tests -o pythonpath=backend -q` | **33 passed** (`1` warning, `2.71s`) | Objective 1 backend regression suite |
| `npx tsx scripts/test-phase2-1-explainability.ts` | **PASS** (`14/14` synthetic + `3/3` real repos) | `CurdJavaDemo`: `16.6 [LOW]`, `2.31 ms`, `7/7` sourced; `microservices-demo`: `33.6 [MEDIUM]`, `9.29 ms`, `16/16` sourced; `startupsense`: `25 [MEDIUM]`, `8.54 ms`, `16/16` sourced |
| `npx tsx scripts/test-cross-engine-parity.ts` | **14/14 PASS** (`0` mismatches, `21s`) | Exact TS–Python parity across 11 topologies + 3 real repos (`CurdJavaDemo`, `microservices-demo`, `startupsense`) |
| Read-only SQLite `analysis_runs` schema audit (`objective2.db`, `objective2/backend/objective2.db`) | **258 / 258 OK** (`226 + 32`, `0` deserialization errors) | Confirmed backward compatibility; identified legacy rows lacking `system_risk` / `component_attributions` |

### 7.2 Prior Phase 2.1 Final-State Baseline Runs (No Code Changes Since Execution)
- Builds: `npm run build` (`2029` modules), `npm --prefix objective2/frontend run build` (`2007` modules), `npm --prefix frontend run build` (`2864` modules) — all exited `0`.
- TS regression scripts: `test-phase2-unified-risk.ts` (**PASS**), `test-real-analyze-compare.ts` (**6/6 PASSED**), `test-graph-projections.ts` (**PASS**), `test-real-repo-projections.ts` (**PASS**), `test-phase1-2-semantics.ts` (**PASS**), `test_phase2_java.ts` (**23/23 PASSED**), `test-architecture-diff.ts` (**11 passed, 1 optional ZIP skipped**).

---

## 8. Recommended Next Implementation Phase

Proceed next with a tightly scoped **Phase 2.2 — Objective 2 Hardening & Integration Polish** (before starting **Objective 3** work, e.g., Phase 5 sequential simulation attribution) covering only the observed defects above:

1. **Fix `RiskTriageView.tsx` (`objective2/frontend`):** Fix the `E / V = 2E/V` average-degree formula typo (`L969–982`), clarify `Average Total Degree (2E/V)` vs `Average Out-Degree (E/V)` across UI labels (`RiskTriageView`, `ExecutiveOverviewPage`), replace `"directed multigraph"` wording (`L1114`), and add `system_risk.findings` / `component_attributions` display to `RiskTriageView` and `ComponentInspectionDrawer`.
2. **Legacy DB Backfill on Read & Removal of Dead Service:** In `GET /api/v1/projects/{id}/analysis` (`endpoints.py`), if a loaded legacy `AnalysisRecord` has `system_risk is None`, compute/attach `UnifiedRiskEngine.compute_unified_risk` lazily in memory before returning; remove or archive orphaned `flow_trace_service.py` once verified unused.
3. **Counterfactual SPOF Reachability Optimization (Exact-Equivalence Preserving):** Replace the inner `for [s, t] in baselinePairs` per-pair `has_path` call with a single BFS from each `s in ancestors(v)` on `G \ {v}` (plus exact ancestor/descendant pruning), preserving identical mathematical output while eliminating the multi-second bottleneck on `80–120+` node graphs.
4. **Decide Unified UI -> `:8001` Persistence Policy:** Either wire background `TraceIQApi.runAnalysis` sync in unified UI analysis flows (keeping fast TS immediate rendering with optional backend persistence) or explicitly document client-only vs. `/api/v1/simulate` + `/api/v1/assistant` split.

*(Keep **Phase 4** `P0-CACHE-01`, **Phase 5** `P0-SIM-01` Objective 3 sequential simulation, and **Phase 7** `content.md` updates in their planned roadmap slots.)*

---

## 9. Acceptance Criteria for Objective 2 Sign-Off

Objective 2 can be marked **100% Complete for Transition to Objective 3** when:

1. All **Completed** checks (`88` Objective 2 pytest, `14/14` explainability, `14/14` cross-engine parity with `0` mismatches, and all `3` frontend builds) remain green.
2. `RiskTriageView.tsx` and `ComponentInspectionDrawer.tsx` (`objective2/frontend`) display accurate `Average Total Degree (2E/V)` formulas, simple-graph `G_dep` terminology, `system_risk.findings` evidence, and `component_attributions`.
3. `GET /api/v1/projects/{id}/analysis` guarantees non-null `system_risk` even when reading pre-Phase-2 SQLite `analysis_runs` rows.
4. Counterfactual SPOF detection (`spof_service.py` and `objective2AnalysisEngine.ts`) maintains bit-for-bit output equivalence while completing a `120`-node / `240`-edge benchmark DAG in `< 1 second`.
5. No obsolete 3-factor component scoring (`0.1 + 0.4*crit + 0.35*spof + 0.25*cycle`), dead `TraceIQApi.runAnalysis` / orphaned `flow_trace_service.py` ambiguities, or Objective 1 vs. Objective 2 score contradictions remain undocumented or unaddressed.
