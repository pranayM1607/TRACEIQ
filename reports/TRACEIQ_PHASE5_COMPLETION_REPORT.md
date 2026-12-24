# TRACEIQ — Phase 5 Completion Report
## P0-SIM-01: Sequential Change Simulation & Modeled Structural Risk Attribution

**Completion Date:** 2026-12-13  
**Phase:** Phase 5 — Correct Change Simulator Attribution Terminology and Calculation (`P0-SIM-01`)  
**Canonical Risk Engine Version:** `phase2-unified-7dim-v1` (unchanged)  
**Pre-Implementation Audit Reference:** [TRACEIQ_PHASE5_PRE_IMPLEMENTATION_AUDIT.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/reports/TRACEIQ_PHASE5_PRE_IMPLEMENTATION_AUDIT.md)  
**Master Roadmap Reference:** [TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/reports/TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md)

---

## 1. Executive Summary

Phase 5 (`P0-SIM-01`) — including its Final Corrective Pass — has been completed across Python (`objective2/backend`) and TypeScript (`src/`). TraceIQ's Hypothetical Change Simulator executes a **deterministic, sequentially evaluated simulation pipeline** producing strictly pure canonical Objective 2 scores $R(M_i)$ at every intermediate snapshot, a reconciled **`Modeled Structural Risk Attribution Ledger`**, a separated **`CallerBreakageExposure`** contract-breakage signal, and **exact** Python–TypeScript decimal rounding and summation parity.

### Key Outcomes
- **Strictly Pure Objective 2 Intermediate & Aggregate Scoring:** Every state $M_0, M_1, \dots, M_n$ evaluates strictly through `AnalysisPipeline.execute_analysis` / `Objective2AnalysisEngine.analyzeArchitecture` under `phase2-unified-7dim-v1`. Canonical `current_risk_score`, `hypothetical_risk_score`, `risk_delta`, `sequential_steps`, and `modeled_risk_ledger` never fold caller-breakage shock penalties or cumulative floors into Objective 2 scores.
- **Separated Caller-Breakage Exposure Signal:** When removing a target severs surviving baseline caller edges from $M_0$, unresolved caller contracts are reported in `broken_dependencies` and quantified in the additive `caller_breakage_exposure` object (`broken_dependency_count`, `affected_callers`, `removed_targets`, `contract_breakage_penalty`, `exposure_adjusted_score`, `exposure_delta_from_baseline`, `exposure_severity`, `has_unresolved_callers`, `summary`), tracked independently from canonical Objective 2 risk.
- **Exact Python–TypeScript Decimal Rounding & Summation Parity:** Replaced binary float rounding hacks (`+ 1e-12`) in TypeScript with exact `BigInt` decimal-string `ROUND_HALF_UP`, normalized `-0.0` in Python `round_half_up`, and switched canonical 7-dimension `total_score` / `totalScore` aggregation in both engines to exact decimal/integer-hundredths summation before 1-decimal rounding. Zero score tolerance (`0.1` pt `SCORE_TOL` removed); all 1-decimal scores, deltas, and dimension weights match identically across engines.
- **Modeled Terminology & Non-Causal Disclosures:** Canonical `modeled_risk_ledger` (`ModeledRiskFactor` / `ModeledRiskFactorItem`) is paired with backward-compatible deprecated alias `causal_risk_ledger` (`CausalRiskFactor` / `CausalRiskFactorItem`). All UI views and assistant grounding text disclose order-dependent modeled structural risk shifts rather than empirical causality.
- **Strict Atomic Validation & Deterministic SHA-256 IDs:** Invalid batches fail atomically (`SimulationValidationError` / HTTP `400`), empty queues run single-evaluation no-ops, and omitted synthetic IDs use identical UTF-8 SHA-256 hashes across Python and TypeScript.

---

## 2. Files Modified & Created

| File Path | Role in Phase 5 & Final Corrective Pass |
| :--- | :--- |
| [objective2/backend/app/models/schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py) | Added `DimensionDeltaItem`, `CallerBreakageExposure`, `ModeledRiskFactorItem` (+ deprecated `CausalRiskFactorItem`), `SequentialSimulationStep`, `SIMULATION_ATTRIBUTION_METHODOLOGY_NOTE`, raw `ProposedChange` HTTP 400 validation, and full parity fields on `ChangeSimulationResult`. |
| [objective2/backend/app/services/unified_risk_engine.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py) | Added exact `Decimal` dimension-sum aggregation before `round_half_up(..., 1)`, `-0.0 -> 0.0` normalization, `compute_caller_breakage_exposure`, `ModeledRiskFactorItem` typing, and removed the legacy `shock_offset` canonical override from `compute_delta_and_ledger` even when `removed_entities` is supplied (returning `caller_breakage_exposure` separately instead; risk weights/formulas/thresholds unchanged). |
| [objective2/backend/app/services/simulation_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/simulation_service.py) | Implemented deterministic SHA-256 synthetic IDs, strict atomic validation, empty no-op single evaluation, pure Objective 2 sequential $M_1 \dots M_n$ scoring, recalculated `ArchitectureStats`, separate `caller_breakage_exposure`, deterministic BFS paths, `recommended_checks`, and `modeled_risk_ledger`. |
| [objective2/backend/app/api/endpoints.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/api/endpoints.py) | Wrapped `SimulationValidationError` into HTTP `400` descriptive responses in `POST /api/v1/simulate`. |
| [objective2/backend/app/assistant/context_retrieval_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py) | Updated `[ACTIVE SIMULATION BLAST RADIUS & MODELED ATTRIBUTION (Objective 3)]` context block with non-causal disclosure and `modeled_risk_ledger` support (Phase 4 SHA-256 cache untouched). |
| [src/types/architecture.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/types/architecture.ts) | Added `DimensionDeltaItem`, `CallerBreakageExposure`, `ModeledRiskFactor` (+ `@deprecated` `CausalRiskFactor`), `SequentialSimulationStep`, and extended `StructuralRiskDelta` / `ChangeSimulationResult`. |
| [src/engine/unifiedRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/unifiedRiskEngine.ts) | Replaced `+ 1e-12` rounding workaround with exact `BigInt` decimal-string `roundHalfUp`, exact integer-hundredths dimension summation before 1-decimal rounding, `computeCallerBreakageExposure`, and removed the legacy `shockOffset` canonical override from `computeDeltaAndLedger` even when `removedEntities` is supplied (returning `callerBreakageExposure` separately instead; risk weights/formulas/thresholds unchanged). |
| [src/engine/changeSimulatorEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/changeSimulatorEngine.ts) | Implemented pure-TS FIPS 180-4 `sha256Hex`, `deterministicSimId`, `SimulationValidationError`, pure Objective 2 sequential $M_1 \dots M_n$ evaluation, separate `caller_breakage_exposure`, deterministic BFS paths, and full Python parity fields. |
| [src/engine/structuralRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/structuralRiskEngine.ts) | Updated `computeStructuralRiskDelta` to pass `diff.removedNodes || []` into hardened `UnifiedRiskEngine.computeDeltaAndLedger`, consuming pure Objective 2 canonical delta (`R(changed) - R(original)`) and separate `brokenDependencies` / `callerBreakageExposure` without duplicating detection logic. |
| [src/services/api.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/services/api.ts) | Added `ApiError(status, message)` extracting FastAPI JSON `detail` for HTTP `400` surfacing without masking validation errors via client fallback. |
| [src/components/pages/ChangeSimulatorPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ChangeSimulatorPage.tsx) | Replaced UI staging `Date.now()`/`Math.random()` with `deterministicSimId`, rendered `CANONICAL RISK METRICS` separately from `BROKEN DEPENDENCIES & EXPOSURE` (`Caller-Breakage Exposure Score`), migrated tab/headings to `"Modeled Structural Risk Attribution Ledger"`, and added `data-testid` automation hooks. |
| [src/components/compare/DirectCompareView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx) | Replaced sandbox ID randomness with `deterministicSimId`, migrated Tab 4 to `"Modeled Structural Risk Attribution Ledger"`, and rendered `caller_breakage_exposure` alongside canonical sandbox simulation deltas. |
| [objective2/backend/tests/test_change_simulation.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/tests/test_change_simulation.py) | Expanded to 14 tests covering sequential steps, opposing edits, validation atomicity, deterministic rounding boundary values, removal + caller-removal exposure clearing, and order-dependent dimension interactions. |
| [objective2/backend/tests/test_phase2_unified_risk.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/tests/test_phase2_unified_risk.py) | Updated `test_simulation_remove_target_separates_caller_breakage_and_conserves_canonical_ledger` to assert pure canonical Objective 2 ledger conservation, separated `caller_breakage_exposure`, and direct `compute_delta_and_ledger(..., removed_entities=[...])` canonical safety. |
| [scripts/test-phase2-unified-risk.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/test-phase2-unified-risk.ts) | Updated check `10c` to verify canonical delta conservation (`R(M1) - R(M0)`), separate `caller_breakage_exposure.exposure_adjusted_score`, `computeStructuralRiskDelta`, and direct `UnifiedRiskEngine.computeDeltaAndLedger(..., [removedEntity])` canonical safety. |
| [scripts/test-phase5-simulation.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/test-phase5-simulation.ts) | **New:** 9-suite TypeScript simulation test verifying reconciliation, no-op eval counts, 9 invalid batch rejections, decimal `ROUND_HALF_UP` boundaries, canonical vs breakage exposure separation, and order-dependent trajectories. |
| [scripts/test-cross-engine-parity.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/test-cross-engine-parity.ts) | Enforced exact equality (`checkEq`) on `structural_risk_score`, `system_risk.score`, all 7 `dim[key].weighted_score` values, 14 rounding boundary values, and 11 Phase 5 simulation scenarios; retained documented tolerances only on continuous internal metrics. |
| [scripts/run_phase5_regression_tests.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/run_phase5_regression_tests.ts) | Updated browser Tests `1` and `10` to click `"Open Workspace"` on `LandingPage` before accessing workspace upload controls, verified Repository B (`AI-Customer-Feedback-Analyzer-main.zip`) legitimately extracts 4 distinct entities (`streamlit-app`, `app-service`, `google-gemini-api`, `primary-dataset`), updated Test `10`'s expected count from `3` to `4`, and enforced strict node-ID equality (`A1 == A2`) and zero stale node-ID carryover across `A -> B -> A` switches. |

---

## 3. Canonical Rounding & Summation Contract

To eliminate all IEEE-754 binary64 boundary drift between Python and TypeScript:

1. **Decimal `ROUND_HALF_UP` Specification:**
   - **Python (`round_half_up` in `unified_risk_engine.py`):** Converts `Decimal(str(val))` (after normalizing negative zero) and quantizes via `Decimal.quantize(..., rounding=ROUND_HALF_UP)`, normalizing `-0.0 -> 0.0`.
   - **TypeScript (`roundHalfUp` in `unifiedRiskEngine.ts`):** Parses `Math.abs(val).toString()` into integer/fractional digit strings and rounds exact decimal digits using arbitrary-precision `BigInt` (`nextDigit >= 5` rounds away from zero; `-0 -> 0`).
2. **Exact Dimension Summation:**
   - Each of the 7 dimension `weighted_score` values is rounded to `2` decimal places (`round_half_up(..., 2)` / `roundHalfUp(..., 2)`).
   - Because JavaScript IEEE-754 addition of 2-decimal numbers such as `[4.97, 6.36, 14, 0, 0, 6.4, 1.22]` produced `32.949999999999996` (rounding to `32.9`) instead of exact decimal `32.95` (`33.0`), TypeScript now sums scaled integer hundredths (`Math.round(d.weighted_score * 100)`) and Python sums exact `Decimal(str(d.weighted_score))` before applying 1-decimal `ROUND_HALF_UP`.
3. **Explicit Boundary Verification (14 Cases, Exact Equality in TS & PY):**
   - `1.225 -> 1.23`, `1.2249999999999999 -> 1.22`, `1.2250000000000001 -> 1.23`, `1.2250000000000003 -> 1.23`
   - `-1.225 -> -1.23`, `-1.2249999999999999 -> -1.22`, `-1.2250000000000003 -> -1.23`
   - `-45.05 -> -45.1`, `45.04 -> 45.0`, `45.05 -> 45.1`
   - `(0.35 / 4.0) * 14.0 -> 1.22` (float64 value `1.2249999999999999`)
   - `1.005 -> 1.01`, `-1.005 -> -1.01`, `-0.0 -> 0.0`

---

## 4. Separation of Canonical Risk & Caller-Breakage Exposure

Canonical Objective 2 structural risk and unresolved-contract breakage exposure serve distinct analytical purposes and are no longer conflated:

1. **Canonical Structural Risk (`current_risk_score`, `hypothetical_risk_score`, `risk_delta`, `sequential_steps`, `modeled_risk_ledger`):**
   - Evaluates strictly $R(M_i) = \text{Objective2AnalysisEngine}(M_i)$ for every state $M_0 \dots M_n$.
   - Sequential telescoping holds identically at exact 1-decimal precision:
     $$\sum_{i=1}^{n} \Delta R_i = \sum_{i=1}^{n} \big(R(M_i) - R(M_{i-1})\big) = R(M_n) - R(M_0) = \Delta R_{\text{total}}$$
   - For example, removing `payment-db` in a shared database topology shifts surviving graph topology risk from `23.5` to `8.2` ($\Delta R = -15.3$), because the surviving graph no longer connects through that removed node.
2. **Caller-Breakage Exposure (`broken_dependencies`, `caller_breakage_exposure`):**
   - Computed identically by `UnifiedRiskEngine.compute_caller_breakage_exposure` ([unified_risk_engine.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py#L1956)) and `UnifiedRiskEngine.computeCallerBreakageExposure` ([unifiedRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/unifiedRiskEngine.ts#L2044)).
   - Independently tracks surviving $M_i$ callers whose required dependencies from $M_0$ point to components deleted without an explicit `remove_dependency` cleanup step, using:
     - `penalty = min(25, broken_dependency_count * 8)` (rounded to 1 decimal place)
     - `floor_score = min(100, baseline_score + penalty)` (rounded to 1 decimal place)
     - `exposure_adjusted_score = max(canonical_score, floor_score)` (rounded to 1 decimal place)
     - When `broken_dependency_count == 0`, `penalty = 0.0`, `exposure_adjusted_score = canonical_score`, and `has_unresolved_callers = false`.
   - **Verified Numerical Example (`test_phase2_unified_risk.py` & `test-phase2-unified-risk.ts` check `10c`):** On `API -> OrderSvc -> OrderDB` (`baseline_score = 23.5`), removing `OrderDB` produces `1` broken dependency (`OrderSvc -> OrderDB`), canonical `canonical_score = 8.2` (`risk_delta = -15.3`), and separate caller-breakage exposure:
     - `penalty = min(25, 1 * 8) = 8.0`
     - `floor_score = min(100, 23.5 + 8.0) = 31.5`
     - `exposure_adjusted_score = max(8.2, 31.5) = 31.5` (`exposure_delta_from_baseline = +8.0`, `exposure_severity = "HIGH"`).
   - If a subsequent mutation explicitly removes the surviving caller or decouples the dependency, `has_unresolved_callers` clears to `false` (`penalty = 0.0`, `exposure_adjusted_score = canonical_score`).

### Shared Risk-Delta Helper Audit (`compute_delta_and_ledger` / `computeDeltaAndLedger`)

An exhaustive codebase audit located every caller of `compute_delta_and_ledger` and `computeDeltaAndLedger`:
- **Python callers:** [simulation_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/simulation_service.py#L710) (passes `removed_entities=[]`).
- **TypeScript callers:** [changeSimulatorEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/changeSimulatorEngine.ts#L800) (`[]`) and [structuralRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/structuralRiskEngine.ts#L122) (`diff.removedNodes || []`, consumed by [directCompareEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/directCompareEngine.ts#L135), [scripts/test-real-analyze-compare.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/test-real-analyze-compare.ts#L478), and [scripts/test-phase2-unified-risk.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/test-phase2-unified-risk.ts#L340); historical scratch script `src/engine/test_audit_scratch.ts` also calls `computeStructuralRiskDelta`).
- **Corrective Hardening:** Previously, passing non-empty `removed_entities` into `compute_delta_and_ledger` / `computeDeltaAndLedger` still invoked `floor_score` / `shock_offset` overrides inside the helper itself. That legacy canonical override has been completely removed from both helpers: even when `removed_entities` is supplied (as in `computeStructuralRiskDelta` or direct callers), `hypothetical_assessment`, `hypothetical_risk_score`, `risk_delta`, and `ledger` remain strictly pure Objective 2 calculations, while `broken_dependencies` and `caller_breakage_exposure` (`callerBreakageExposure`) are returned as separate fields. Regression assertions covering direct `removed_entities` calls pass in both `test_phase2_unified_risk.py` and `test-phase2-unified-risk.ts`.

---

## 5. Sequential Simulation & Validation Behavior

Both `SimulationService.simulate_change` (Python) and `ChangeSimulatorEngine.simulateChange` (TypeScript) share one deterministic pipeline:
- **Atomic Batch Validation (`SimulationValidationError` / HTTP `400`):** Rejects missing component IDs, missing relationship IDs/endpoints, empty names/types, duplicate entity/relationship IDs, `add_dependency` referencing missing entities or entities deleted in an earlier step of the same batch, unknown action strings, and malformed objects before mutating any state or database record.
- **No-Op Fast-Path (`changes == []`):** Evaluates baseline $M_0$ once, returns deep-cloned `hypothetical_architecture`, `risk_delta = 0.0`, `modeled_risk_ledger = []`, `causal_risk_ledger = []`, and `sequential_steps = []`.
- **Sequential Ledger & Trajectory Match:** Both `sequential_steps` and `modeled_risk_ledger` carry identical `step_index`, `mutation_id`, `mutation_type`, `affected_target`, `previous_risk_score`, `current_risk_score`, `points` ($\Delta R_i$), `severity_change`, and per-dimension deltas (`dimension_changes`).
- **Deterministic SHA-256 IDs:** `sim-comp-{step}-{sha256[:8]}`, `sim-rel-{step}-{sha256[:8]}`, and `sim-chg-{step}-{sha256[:8]}` match byte-for-byte across Python and TypeScript.

---

## 6. Python–TypeScript Cross-Engine Parity

Executed `npx tsx scripts/test-cross-engine-parity.ts`:
- **Decimal Rounding Contract:** `14/14` boundary values exact equality (`===`).
- **Core & Real-Repository Parity Matrix (`14/14` cases, `0` mismatches):**
  - **Exact Equality (`===`):** `structural_risk_score`, `system_risk.score`, all 7 dimension `weighted_score` values (2-decimal normalized), `system_risk.risk_level`, `assessment_status`, `findings` structure & source provenance, `spofs` counts/classifications/severed components, `complexity` integer counts (`node_count`, `edge_count`, `undirected_edge_count`, `cycle_rank`, `cycles_count`, `scc_count`, `weakly_connected_components`, `max_dependency_depth`), and `high_risk_dependencies` evidence sets.
  - **Intentional Continuous-Float Tolerances (`checkApprox`):** Retained solely on unrounded/iterative graph or ratio intermediates where cross-library floating-point approximation is intentional: `confidence_score` (`1e-6`), `complexity.density` (`1e-4`), `complexity.average_degree` (`1e-4`), `betweenness_centrality` (`1e-3`, Brandes), `pagerank` (`1e-3`, iterative convergence), `criticality_score` (`1e-2`), dependency pair `risk_score` (`1e-2`), `dim[key].normalized_score` (`0.005`, 4-dec intermediate derived from continuous centrality), `evidence_completeness` (`0.01`), `component_attributions.local_score_0_to_100` (`0.15`), and `component_risks.risk_score` (`0.005`).
- **Phase 5 Simulation Parity Suite (`11/11` scenarios, `0` mismatches — 100% Exact Equality across `current_risk_score`, `hypothetical_risk_score`, `risk_delta`, all step scores/deltas, baseline & step 7-dimension `weighted_score`/`normalized_score`, `dimension_changes`, severity transitions, generated IDs, intermediate snapshots, `broken_dependencies`, `caller_breakage_exposure`, `modeled_risk_ledger`, `aggregate_dimension_deltas`, and `recommended_checks`):**

| Scenario | Validation (TS / PY) | Canonical $\Delta R$ (TS / PY) | Steps | Mismatches |
| :--- | :--- | :---: | :---: | :---: |
| `Sim_Empty_NoOp` | `VALID` | `0 / 0` | `0 / 0` | `0` |
| `Sim_Single_RemoveDep` | `VALID` | `-23.9 / -23.9` | `1 / 1` | `0` |
| `Sim_MultiStep_DeterministicIDs_Cycle` | `VALID` | `11.7 / 11.7` | `3 / 3` | `0` |
| `Sim_Opposing_AddThenRemove` | `VALID` | `0 / 0` | `2 / 2` | `0` |
| `Sim_RemoveTarget_BrokenContract` | `VALID` | `-6.3 / -6.3` | `1 / 1` | `0` |
| `Sim_RemoveTarget_ThenDecoupleAndRemoveCaller` | `VALID` | `-21.6 / -21.6` | `3 / 3` | `0` |
| `Sim_OrderA_ExtAndCycle` | `VALID` | `15.4 / 15.4` | `3 / 3` | `0` |
| `Sim_OrderB_CycleThenExt` | `VALID` | `15.4 / 15.4` | `3 / 3` | `0` |
| `Sim_NonCommutative_ValidOrder` | `VALID` | `1.1 / 1.1` | `2 / 2` | `0` |
| `Sim_NonCommutative_ReversedInvalid` | `validation_error / validation_error` | `N/A` | `0` | `0` |
| `Sim_Invalid_RemovedEarlierTarget` | `validation_error / validation_error` | `N/A` | `0` | `0` |

---

## 7. API Compatibility & Frontend Changes

- **`risk_delta` & `hypothetical_risk_score`:** Strictly equal pure Objective 2 canonical values $R(M_n)$ and $R(M_n) - R(M_0)$.
- **`modeled_risk_ledger` & `causal_risk_ledger`:** `modeled_risk_ledger` is canonical; deprecated `causal_risk_ledger` remains synchronized identically for legacy consumers.
- **`broken_dependencies` & `caller_breakage_exposure`:** Additive `caller_breakage_exposure` surfaces unresolved contract penalties (`exposure_adjusted_score`, `exposure_delta_from_baseline`, `exposure_severity`) alongside `broken_dependencies` without mutating canonical scores.
- **UI Consistency ([ChangeSimulatorPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ChangeSimulatorPage.tsx), [DirectCompareView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx)):** Displays `CANONICAL RISK METRICS` (`Before (R₀)`, `After (Rₙ)`, `Delta (ΔR)`), separates `BROKEN DEPENDENCIES & EXPOSURE`, labels Tab 1 / Tab 4 as **`Modeled Structural Risk Attribution Ledger`**, renders aggregate reconciliation (`Sum(ΔRᵢ) = ... • Aggregate ΔR = ...`), and discloses order dependence.

---

## 8. Live Browser Verification (Backend `127.0.0.1:8001` & Frontend `127.0.0.1:5173`)

Both servers were started per [TRACEIQ_DEVELOPMENT_STARTUP_GUIDE.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/reports/TRACEIQ_DEVELOPMENT_STARTUP_GUIDE.md), verified healthy (`HTTP 200` on `/api/v1/health` and `/`), tested live via Puppeteer, and cleanly stopped afterward (`0` residual listeners on `8001`/`5173`):

1. **Live Change Simulator E2E Browser Check (`7/7 PASSED`):**
   - Loaded `Testing Files/CurdJavaDemo.zip` via the UI upload modal and navigated to Change Simulator.
   - Executed empty no-op run (`Sum(ΔRᵢ) = +0 pts • Aggregate ΔR = 0 pts`, empty ledger notice).
   - Staged 3 sequential modifications (`+ Stripe Gateway` preset + manual `AuditTrailService` component) and verified 3 sequential ledger rows (`#1`–`#3`) and exact reconciliation (`Sum(ΔRᵢ) = +2.9 pts • Aggregate ΔR = +2.9 pts`).
   - Executed `- Outage (SPOF)` preset and verified `BROKEN DEPENDENCIES & EXPOSURE` rendered unresolved dependency links plus separated `Caller-Breakage Exposure Score` (`tracked separately from canonical Objective 2 score`).
   - Verified client validation banner (`"Component name is required."`) and live backend `POST http://127.0.0.1:8001/api/v1/simulate` `HTTP 400` atomic rejection on invalid dependency targets.
   - Observed `0` browser console errors, `0` uncaught `pageerror`s, `0` client fallback warnings, and `3/3` `HTTP 200` `/api/v1/simulate` API responses.
2. **Repaired Phase 5 Browser & Direct Regression Script `scripts/run_phase5_regression_tests.ts` (`12/12 PASSED`):**
   - Verified all 4 entities extracted from Repository B (`AI-Customer-Feedback-Analyzer-main.zip`) directly against archive source files (`app.py`, `requirements.txt`, `google paly store_reviews.csv`): `streamlit-app` (`Application`), `app-service` (`Service`, Python AST parser for `app.py`), `google-gemini-api` (`External System`, `import google.generativeai as genai`), and `primary-dataset` (`Database`, `google paly store_reviews.csv`). All four are distinct and source-backed; updated Test `10` expected node count to `4` with explicit `A1 == A2` and stale-entity isolation assertions.
   - **Individual Results (Latest Live Server Run):**
     1. **Test 1 — Built-in sample ZIP (Browser End-to-End):** **PASS** (`13976ms` — Completed: `true`, Files inspected: `10`, Nodes rendered: `21`, Title: `"OrderController Platform"`, Error: `none`).
     2. **Test 2 — Small Java repository (`CurdJavaDemo.zip`):** **PASS** (`78ms` — `29` files scanned, `13` entities, `18` rels, valid provenance).
     3. **Test 3 — Small Python repository (`AI-Customer-Feedback-Analyzer-main.zip`):** **PASS** (`189ms` — `13` files scanned, `4` entities: `Streamlit App`, `App Service`, `Google Gemini Generative AI API`, `Google Paly Store Reviews Store`).
     4. **Test 4 — Multi-module Maven repository:** **PASS** (`7ms` — Parent + `2` modules + distinct internal/external deps).
     5. **Test 5 — Large repository stress test (`1,234` files):** **PASS** (`2411ms` — `1234/1234` cataloged & scanned).
     6. **Test 6 — Deep directory nesting (`30` levels):** **PASS** (`29ms` — `30/30` cataloged, deepest `file_level_30.ts`).
     7. **Test 7 — Dependency cycle handling:** **PASS** (`4ms` — `2` rels, `1` cycle, layout terminates cleanly).
     8. **Test 8 — Repeated references & duplicate safety:** **PASS** (`6ms` — `4` unique entities, `0` duplicates).
     9. **Test 9 — Malformed ZIP and malformed source handling:** **PASS** (`18ms` — safe error reporting & inventory preservation).
     10. **Test 10 — Repeated uploads (`A -> B -> A`, Browser Test):** **PASS** (`17909ms` — `A1=13`, `B=4` [`app-service,google-gemini-api,primary-dataset,streamlit-app`], `A2=13`, `A1==A2: true`, `NoStaleB: true`, `NoStaleA2: true`).
     11. **Test 11 — Downstream regression verification:** **PASS** (`80ms` — Risk `16.6`, model entities preserved `13/13`).
     12. **Test 12 — Reproducibility verification:** **PASS** (`31ms` — `13` entities, `18` rels, identical IDs across runs).

---

## 9. Full Regression & Frontend Build Results

All checks below ran cleanly after the final edits (`unifiedRiskEngine.ts`, `unified_risk_engine.py`, `structuralRiskEngine.ts`, and `run_phase5_regression_tests.ts`):

| Check | Command | Outcome | Observed Counts / Notes |
| :--- | :--- | :--- | :--- |
| **Full Backend Pytest Suite** | `.\.venv\Scripts\python.exe -m pytest tests/ -v` | **PASSED** | `105 passed, 15 warnings in 6.80s` (`0` failed/skipped; includes `14` change simulation tests, `6` Phase 2 tests incl. direct `compute_delta_and_ledger` caller check, Phase 2.1/2.2 & Phase 4 SHA-256 Assistant cache tests) |
| **Phase 2 Unified Risk & Conservation (TS)** | `npx tsx scripts/test-phase2-unified-risk.ts` | **PASSED** | `11` synthetic cases (incl. `10c`: `curr=23.5, canonicalHypo=8.2, canonicalDelta=-15.3, breakageExposureAdjusted=31.5`, plus `computeStructuralRiskDelta` & `UnifiedRiskEngine.computeDeltaAndLedger` direct helper checks) + `3` real repos |
| **Phase 2.1 Explainability (TS)** | `npx tsx scripts/test-phase2-1-explainability.ts` | **PASSED** | `14/14` synthetic explainability cases + `3/3` real repos |
| **Phase 5 TypeScript Simulation Suite** | `npx tsx scripts/test-phase5-simulation.ts` | **PASSED** | `9/9` suites passed (`single`, `3-step reconciliation`, `opposing`, `empty no-op`, `9 atomic rejections`, `isolation/IDs`, `decimal ROUND_HALF_UP boundaries`, `exposure separation`, `dimension interactions`) |
| **Cross-Engine Parity (TS vs PY)** | `npx tsx scripts/test-cross-engine-parity.ts` | **PASSED** | `14/14` rounding boundary + `14/14` core/real-repo (`checkEq` on scores & 7 `weighted_score`s) + `11/11` simulation parity (`0` mismatches) |
| **Real Analyze & Real Compare Suite** | `npx tsx scripts/test-real-analyze-compare.ts` | **PASSED** | `6/6` tests passed |
| **12-Test Browser & Direct Suite** | `npx tsx scripts/run_phase5_regression_tests.ts` | **PASSED** | `12/12` passed (`Test 10` repeated `A -> B -> A` isolation passed `13 -> 4 -> 13`) |
| **Live Simulator E2E Check** | Puppeteer E2E against `127.0.0.1:5173` & `8001` | **PASSED** | `7/7` passed (`0` console/page errors, `3/3` HTTP `200` `/api/v1/simulate`, live HTTP `400` check) |
| **Root TraceIQ Build** | `npm run build` | **PASSED** | `tsc -b && vite build` succeeded in `1.74s` (`2029` modules) |
| **Objective 2 Frontend Build** | `cd objective2\frontend && npm run build` | **PASSED** | `tsc -b && vite build` succeeded in `891ms` (`2007` modules) |
| **Objective 1 Frontend Build** | `cd frontend && npm run build` | **PASSED** | `vite build` succeeded in `1.31s` (`2864` modules) |

---

## 10. Remaining Limitations

1. **Order Dependence of Sequential Attribution:** Reordering mutations changes intermediate $\Delta R_i$ values when non-commutative dependencies or saturating Objective 2 caps are active (explicitly disclosed in `attribution_methodology_note` and UI headers).
2. **Static Topology Scope:** Both canonical risk (`phase2-unified-7dim-v1`) and `caller_breakage_exposure` operate over extracted static architecture graphs rather than runtime traffic telemetry.
3. **Compare-Mode Direct Diff (`StructuralRiskDelta`):** Static V1-vs-V2 diffing in `structuralRiskEngine.ts` compares two snapshots directly and produces dimension-level attribution rather than an ordered mutation step log; sandbox simulations inside both `ChangeSimulatorPage` and `DirectCompareView` run sequential step evaluation.
4. **Continuous Graph Metrics vs Normalized Risk Scores:** `test-cross-engine-parity.ts` enforces exact equality on canonical risk scores, 7 dimension `weighted_score`s, simulation scores/deltas, and `caller_breakage_exposure`, while retaining tiny floating-point tolerances only on unrounded/iterative continuous graph metrics (`betweenness_centrality`, `pagerank`, `density`, `average_degree`, `local_score_0_to_100`).

---

## 11. Final Phase 5 Completion Assessment

**Status: PHASE 5 COMPLETE AND VERIFIED**

All Phase 5 requirements, review corrections, and test cleanup items are complete and verified across **105/105 backend pytest tests**, **12/12 browser & direct regression tests**, **7/7 live Change Simulator E2E checks**, **39/39 cross-engine parity checks** (`14` rounding boundaries + `14` core/real repos + `11` simulation scenarios), **9/9 TS simulation suites**, **Phase 2 & 2.1 validation suites**, **6/6 real analyze/compare checks**, and **all 3 frontend production builds**.

Stopping after Phase 5 as instructed; ready for final review before Phase 6.
