# TRACEIQ — PHASE 2.1 COMPLETION REPORT: RISK EVIDENCE TRACEABILITY, EXPLAINABILITY & VALIDATION

**Date:** 2026-12-12  
**Canonical Risk Engine Version:** `phase2-unified-7dim-v1`  
**Status:** Complete & Verified (Awaiting Review)

---

## 1. Initial Implementation Audit

The initial pre-implementation evidence audit ([TRACEIQ_PHASE2_1_EVIDENCE_AUDIT.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/reports/TRACEIQ_PHASE2_1_EVIDENCE_AUDIT.md)) inspected all Phase 2 TypeScript and Python engines, schemas, API endpoints, assistant context builders, and frontend consumers. All Phase 2 weights (`coupling: 16`, `criticality: 16`, `spof: 20`, `cycles: 16`, `external_exposure: 8`, `depth_propagation: 10`, `broken_fragile: 14`), severity thresholds (`CRITICAL >= 70.0`, `HIGH >= 50.0`, `MEDIUM >= 25.0`, `LOW < 25.0`), and numerical calculations were confirmed intact.

## 2. Missing Functionality Identified & Resolved

1. **Formula Metadata Drift:** `coupling` (`0.40/6 + 0.35/0.30 + 0.25/2N`), `spof` (missing `min(8, ...)` and `min(12, N-1)` caps), `criticality` (omitted `in_deg_cap` and `blast_cap` inputs), and `broken_fragile` (abbreviated penalty formula) did not match the exact arithmetic executed by `unifiedRiskEngine.ts` and `unified_risk_engine.py`.
2. **Incomplete Finding Coverage (3 of 7):** `UnifiedRiskAssessment.findings` previously emitted records only for `spof`, `cycles`, and a single catch-all `broken-fragile-summary` (which omitted standalone `low_conf_count` and `missing_ev_count` cases), leaving `coupling`, `criticality`, `external_exposure`, and `depth_propagation` with zero structured findings.
3. **Missing Source Evidence Traceability:** `UnifiedRiskFinding` stored only `evidence_refs: string[]`, dropping extracted file paths, line ranges, snippets, extraction methods, confidence levels, symbol resolution status, and relationship IDs.
4. **Legacy 3-Factor Component Scoring & UI Drift:** `ComponentRiskSummary` (`risk_service.py`, `objective2AnalysisEngine.ts`) used an obsolete 3-factor formula (`0.1 + 0.4*crit + 0.35*spof + 0.25*cycle`, imposing a `0.1` baseline floor even on isolated nodes); `RiskPrioritiesPage.tsx` displayed an obsolete priority formula (`0.40*(BlastRadius/N) + ...`); `DirectCompareView.tsx` hardcoded a `+15.0 pts structural breakage` badge; and `RiskAnalysisPage.tsx` linked incomplete evidence to `'structural-risk-audit'` instead of physical files/relationships.

## 3. Final Evidence Model

Added `RiskSourceLocation`, extended `UnifiedRiskFinding`, and introduced `ComponentRiskAttribution` identically across [architecture.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/types/architecture.ts), [schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py), and [analysis.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/frontend/src/types/analysis.ts):

- **`RiskSourceLocation`**: `{ relationship_id?, component_id?, file?, line_start?, line_end?, line_range?, snippet?, extraction_method?, confidence?, resolution_status? }` (snippets bounded deterministically to `<= 280` chars; never fabricated when absent).
- **`UnifiedRiskFinding` extensions**: `related_component_ids`, `risk_contribution` (exact points when uniquely attributable, `null` when multiple findings interact nonlinearly inside a capped dimension), `dimension_weighted_score`, `dimension_weight`, `triggering_condition`, `supporting_relationship_ids`, `source_locations`, `confidence` (`HIGH`/`MEDIUM`/`LOW`/`MIXED`/`UNAVAILABLE`), `evidence_completeness` (`0.0–1.0`), `explanation`, `calculation_version`.
- **`ComponentRiskAttribution`** & **`ComponentRiskSummary` alignment**: `local_score_0_to_100`, `risk_level`, 7-key `dimension_scores`, `evidence_completeness`, `finding_ids`, `source_locations`, `attribution_basis` (`"local_7dim_exposure_v1"` or `"unavailable_telemetry_prior"`), and `limitations`.

In addition, fixed `ArchitectureRelationship._sync_confidence_contract` in [schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py#L113-L122) so explicit top-level string `confidence` (e.g., `"LOW"`) is never silently overridden by `sourceEvidence.confidence_label`.

## 4. Seven-Dimensional Explainability

All seven dimensions in [unifiedRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/unifiedRiskEngine.ts) and [unified_risk_engine.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py) now emit strictly dimension-specific structured findings:

| Dimension | Finding ID(s) | Dimension-Specific Evidence Attached |
| :--- | :--- | :--- |
| `coupling` | `finding-coupling-topology` | Top coupled `validDepRels` sorted by incident degree (`<= 12` rels) & their `source_locations` |
| `criticality` | `crit-{component_id}` (top-3 hubs) | Incoming caller dependency edges targeting `hub.id` + hub entity declaration |
| `spof` | `spof-{id}` & `spof-artifact-{id}` | Incoming edges targeting candidate, severed component IDs/paths; non-runtime artifacts flagged `LOW` with `risk_contribution = 0.0` |
| `cycles` | `cycle-{i}` / `cycle-scc-0` | Strictly the directed feedback edges `(u -> v)` forming that cycle + their files/lines |
| `external_exposure` | `ext-{external_id}` | Strictly internal-to-external boundary crossing edges targeting that external system |
| `depth_propagation` | `finding-depth-propagation` | Strictly consecutive chain edges along the peak `longest_downstream_path` / `longest_upstream_path` |
| `broken_fragile` | `broken-fragile-removed`, `-dangling`, `-unresolved`, `-low-confidence`, `-missing-evidence`, `-limited-arch`, `finding-unavailable-telemetry` | Each failure/uncertainty class isolated with only its matching relationship/entity records (`evidence_completeness = 0.0` on dangling/unresolved/missing evidence) |

## 5. Score Contribution Explanation

- Corrected `RiskDimensionScore.formula` and `inputs` metadata for `coupling`, `criticality`, `spof`, and `broken_fragile` to match exact executed Phase 2 arithmetic in both engines.
- Removed the obsolete 3-factor `0.1 + 0.4*crit + 0.35*spof + 0.25*cycle` component risk calculation from [objective2AnalysisEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective2AnalysisEngine.ts) and [risk_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/risk_service.py). Both pipelines now project canonical local 7-dimension Phase 2 exposure via `buildComponentRiskSummaries` / `build_component_risk_summaries` (evaluated over component-scoped topology and incident edges, explicitly noting nonlinearity so component scores are never treated as a linear split of `system_risk.score`).

## 6. API & Assistant Context Changes

- **`objective2/backend/app/api/endpoints.py`**: Extended `/api/v1/projects/{project_id}/risk-analysis` to return `system_risk` alongside `high_risk_dependencies` and `component_risks`; `/analyze`, `/codebase/upload`, `/projects/{id}/analysis`, and `/simulate` automatically serialize extended `UnifiedRiskFinding` and `component_attributions`.
- **`objective2/backend/app/assistant/context_retrieval_service.py` & `prompt_builder.py`**: Extended grounded context injection with top verified findings (`dimension`, `severity`, `title`, `risk_contribution`, `confidence`, `evidence_completeness`, `supporting_relationship_ids`, and sanitized `source_locations` `file:line_range`) plus active component exposure breakdown when `selected_node` is focused, and reinforced anti-fabrication prompt rules.

## 7. Frontend Changes

- **[RiskAnalysisPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/RiskAnalysisPage.tsx)**: Clickable 7-dimension breakdown cards toggle an interactive formula/inputs/evidence drawer and dimension filter; table consumes all 7 dimensions' canonical findings alongside `high_risk_dependencies`; finding modal displays contribution, triggering condition, confidence, completeness %, `source_locations` snippets, limitations, and a `"View Source Evidence"` navigation button (`decision-evidence`).
- **[RiskPrioritiesPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/RiskPrioritiesPage.tsx)** & **[objective4DecisionEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective4DecisionEngine.ts)**: Replaced legacy priority formula in UI and switched component risk ranking/summary to `component_attributions`.
- **[DirectCompareView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx)**: Replaced hardcoded `+15.0 pts structural breakage` badge with actual broken/fragile dimension points from `risk.ledger`.
- **[ServiceInsightsPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/ServiceInsightsPage.tsx)**, **[ExecutiveOverviewPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/ExecutiveOverviewPage.tsx)**, **[ReportsPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ReportsPage.tsx)**, and **[RiskTriageView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/frontend/src/components/triage/RiskTriageView.tsx)**: Added 7-dimension attribution breakdowns, evidence completeness indicators, limitations, and findings provenance summaries.

## 8. Synthetic Test Results

Executed `npx tsx scripts/test-phase2-1-explainability.ts` (**14/14 synthetic cases passed**) and `objective2/backend/tests/test_phase2_1_explainability.py`:

1. `1_NoDependencies` -> `score=0`, `0` findings, `local_score=0`.
2. `2_HighlyCoupled` -> `coupling` + `criticality` findings with exact coupled/hub relationship IDs.
3. `3_Cycle` -> `cycle-0` resolves exact `3` cycle feedback edges and `3` source locations.
4. `4_StructuralArticulation` -> `ValidationUtils` (`Module`) flagged `spof-artifact-mod-util` (`risk_contribution=0.0`).
5. `5_OpSPOF` -> operational transit `AuthService` links `r1` and severed components.
6. `6_DTONonSpof` -> `OrderDTO` excluded from operational SPOF score (`spof=0`).
7. `7_ExternalDep` -> `ext-stripe` links `PaymentService` and `r-ext`.
8. `8_Dangling` -> `broken-fragile-dangling` emitted with `evidence_completeness=0`.
9. `9_Unresolved` -> `broken-fragile-unresolved` preserves static ambiguity limitation.
10. `10_Ambiguous` -> triggers both `broken-fragile-unresolved` and `broken-fragile-low-confidence`.
11. `11_Incomplete` -> splits `broken-fragile-missing-evidence` and `broken-fragile-limited-arch` (`INCOMPLETE_EVIDENCE`).
12. `12_UnavailableTelemetry` -> `UNAVAILABLE` conservative `10.5`, `evidence_completeness=0.0`, `finding-unavailable-telemetry`.
13. `13_MultiFinding` -> `CoreOrchestrator` linked cleanly to `8` findings across dimensions.
14. `14_ZeroFindings` -> clean isolated services return `0` findings and `COMPLETE` status.

## 9. Real Repository Validation & Performance Measurements

Measured from `npx tsx scripts/test-phase2-1-explainability.ts` using existing archives in `testing files/`:

| Repository | Entities | Total Rels | Dep Unique Edges | Risk Score & Level | Completeness | Findings | With Source Evidence | Incomplete Findings | Dimensions Triggered | Analysis Runtime (TS) | `system_risk` Payload Size |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| `CurdJavaDemo` | 13 | 18 | 4 | `16.6 [LOW]` | `100%` | 7 | 7 | 0 | `coupling:1, criticality:3, spof:2, depth_propagation:1` | `1.99 ms` | `41.98 KB` |
| `microservices-demo` | 29 | 43 | 40 | `33.6 [MEDIUM]` | `100%` | 16 | 16 | 0 | `coupling:1, criticality:3, spof:11, depth_propagation:1` | `8.80 ms` | `93.78 KB` |
| `startupsense` | 36 | 48 | 27 | `25.0 [MEDIUM]` | `100%` | 16 | 16 | 0 | `coupling:1, criticality:3, spof:7, external_exposure:4, depth_propagation:1` | `6.18 ms` | `89.86 KB` |

## 10. TypeScript / Python Cross-Engine Parity

Executed `npx tsx scripts/test-cross-engine-parity.ts`: **14 / 14 PASS (0 mismatches)** across all 11 synthetic topologies and all 3 real repositories (`CurdJavaDemo`, `microservices-demo`, `startupsense`), verifying exact agreement on:
- `system_risk.score`, `risk_level`, `assessment_status`, `evidence_completeness`,
- all 7 dimension `weight`, `formula`, `normalized_score`, `weighted_score`, `severity`,
- all `system_risk.findings` (`id`, `dimension`, `severity`, `component_id`, `risk_contribution`, `confidence`, `evidence_completeness`, `supporting_relationship_ids`, `source_locations`),
- `component_attributions` (`local_score_0_to_100`, `risk_level`, `evidence_completeness`, `finding_ids`), and `component_risks`.

*(Note: Replaced locale-dependent `.localeCompare()` with ASCII code-unit tie-breaking `cmpStr()` in `unifiedRiskEngine.ts` so tie-breaks on underscores/hyphens match Python `sorted()` identically on `microservices-demo`.)*

## 11. Complete Regression & Build Verification

| Suite / Command | Outcome | Notes |
| :--- | :--- | :--- |
| `npx tsx scripts/test-phase2-1-explainability.ts` | **PASS** (14/14 synthetic + 3/3 real repos) | Verified source lineage & bounded performance |
| `npx tsx scripts/test-cross-engine-parity.ts` | **PASS** (14/14, 0 mismatches) | Full TS–Python parity including Phase 2.1 fields |
| `objective2\backend\.venv\Scripts\python.exe -m pytest objective2/backend/tests -o pythonpath=objective2/backend -q` | **88 passed** (6 warnings) | Includes 4 new tests in `test_phase2_1_explainability.py` |
| `backend\venv\Scripts\python.exe -m pytest backend/tests -o pythonpath=backend -q` | **33 passed** (1 warning) | Objective 1 backend regression suite |
| `npx tsx scripts/test-phase2-unified-risk.ts` | **PASS** | All 10+1 synthetic cases, delta conservation, sensitivity |
| `npx tsx scripts/test-real-analyze-compare.ts` | **6/6 PASSED** | Analyze, snapshot immutability, compare, ledger |
| `npx tsx scripts/test-graph-projections.ts` | **PASS** | Projection isolation checks |
| `npx tsx scripts/test-real-repo-projections.ts` | **PASS** | 3/3 real repos projection invariance |
| `npx tsx scripts/test-phase1-2-semantics.ts` | **PASS** | 3/3 semantic suites |
| `npx tsx scripts/test_phase2_java.ts` | **23/23 PASSED** | Java + Maven extraction regression |
| `npx tsx scripts/test-architecture-diff.ts` | **11 passed, 1 skipped** | Optional external phishing ZIP absent from Downloads |
| `npm run build` | **PASS** (`tsc -b && vite build`, 2029 modules) | Built cleanly |
| `npm --prefix objective2/frontend run build` | **PASS** (`tsc -b && vite build`, 2007 modules) | Built cleanly |
| `npm --prefix frontend run build` | **PASS** (`vite build`, 2864 modules) | Built cleanly |

## 12. Known Limitations & Remaining Work

1. **Nonlinear Multi-Finding Attribution:** When multiple findings trigger inside a shared capped dimension (e.g., multiple operational SPOFs sharing `max(reach)` and `min(8, ...)` caps), `risk_contribution` is reported as `null` alongside `dimension_weighted_score` rather than splitting nonlinear totals arbitrarily.
2. **Static Analysis Scope:** All risk findings and evidence reflect static repository parsing; runtime failover replicas, circuit breakers, and production request rates are not inferred when absent from source/config files.
3. **Database & Cache Hygiene:** Existing SQLite analysis cache records created prior to Phase 2.1 retain the old serialized JSON schema until re-analyzed. Content-based Assistant cache key hardening remains scoped to Phase 4.

## 13. Changed File List

- **Schemas & Types:** [src/types/architecture.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/types/architecture.ts), [objective2/backend/app/models/schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py), [objective2/frontend/src/types/analysis.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/frontend/src/types/analysis.ts)
- **Engines & Pipeline:** [src/engine/unifiedRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/unifiedRiskEngine.ts), [src/engine/objective2AnalysisEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective2AnalysisEngine.ts), [objective2/backend/app/services/unified_risk_engine.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py), [objective2/backend/app/services/risk_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/risk_service.py), [objective2/backend/app/services/pipeline_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/pipeline_service.py)
- **Backend API & Assistant:** [objective2/backend/app/api/endpoints.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/api/endpoints.py), [objective2/backend/app/assistant/context_retrieval_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py), [objective2/backend/app/assistant/prompt_builder.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/prompt_builder.py)
- **Frontend Consumers:** [src/engine/objective4DecisionEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective4DecisionEngine.ts), [src/components/pages/RiskAnalysisPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/RiskAnalysisPage.tsx), [src/components/pages/decision/RiskPrioritiesPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/RiskPrioritiesPage.tsx), [src/components/pages/decision/ServiceInsightsPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/ServiceInsightsPage.tsx), [src/components/pages/decision/ExecutiveOverviewPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/ExecutiveOverviewPage.tsx), [src/components/pages/ReportsPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ReportsPage.tsx), [src/components/compare/DirectCompareView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx), [objective2/frontend/src/components/triage/RiskTriageView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/frontend/src/components/triage/RiskTriageView.tsx)
- **Tests & Reports:** [scripts/test-cross-engine-parity.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/test-cross-engine-parity.ts), [scripts/test-phase2-1-explainability.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/test-phase2-1-explainability.ts), [objective2/backend/tests/test_phase2_1_explainability.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/tests/test_phase2_1_explainability.py), [reports/TRACEIQ_PHASE2_1_EVIDENCE_AUDIT.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/reports/TRACEIQ_PHASE2_1_EVIDENCE_AUDIT.md), [reports/TRACEIQ_PHASE2_1_COMPLETION_REPORT.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/reports/TRACEIQ_PHASE2_1_COMPLETION_REPORT.md)
