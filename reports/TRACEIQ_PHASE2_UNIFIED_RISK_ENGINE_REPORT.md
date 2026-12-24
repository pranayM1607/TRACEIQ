# TraceIQ — Phase 2: Unified Structural Risk Engine Report

## 1. Executive Summary

Phase 2 establishes one mathematically consistent, evidence-backed, 0–100 normalized structural risk engine across both TypeScript (`src/engine/`) and Python (`objective2/backend/app/services/` and `backend/app/services/`) built on the semantically filtered dependency projection (`GraphProjectionService`), undirected cycle rank, and Phase 1.2 runtime/artifact classifications (`ComponentRoleCategory`).

---

## 2. Step 1 Audit of Pre-Existing Risk Calculations

Before designing the canonical model, four incompatible risk scoring implementations and multiple mismatched threshold conventions were identified across TraceIQ:

| Component / File | Legacy Formula / Rule | Legacy Thresholds | Identified Defects |
| :--- | :--- | :--- | :--- |
| `Objective2AnalysisEngine` / `SimulationService` | `coupling<=25 + spof<=30 + cycle<=20 + highRiskDeps<=15 + extAndDepth<=10`, clamped `[5.0, 100.0]` | `CRITICAL >= 70`, `HIGH >= 50`, `MEDIUM >= 30`, `LOW < 30` | Minimum floor of `5.0` even for empty-edge isolated graphs; double-counted SPOFs across `spof`, `highRiskDeps`, and `criticality`; double-counted cycles across `cycle` and `highRiskDeps`; lumped external systems with propagation depth; omitted broken/fragile dependencies. |
| `src/engine/structuralRiskEngine.ts` | Legacy `calculateModelRiskScore`: `20 + min(30, round(rel/node*15)) + bottlenecks(deg>=3)*8 + ext*6 + spofs*12` using undirected DFS `findArticulationPoints` | Delegated score to Objective 2 while computing ad-hoc ledger points (`-3` pruned) | Ledgers conflicted with `chgScore - origScore`, used stale undirected articulation points rather than Phase 1.2 runtime-filtered directed counterfactual SPOFs. |
| `src/engine/changeSimulatorEngine.ts` | Ad-hoc ledger (`+15` broken, `+4` added edge, `-3.5` pruned edge, `+12` SPOF) combined with `Objective2AnalysisEngine` | Same as Objective 2 | Point ledger did not decompose the score delta (`sum(ledger) != risk_delta` on non-broken changes); removing targets lowered raw topology score unless overridden. |
| `backend/app/services/graph_analysis.py` | `min(100, min(max_degree*15, 45) + min(cycles*20, 30) + min(isolated*5, 25))` | `>= 70`, `>= 40` in `generate_recommendation` | Disagreed completely with Objective 2, penalized isolated components (`+5` each), omitted SPOFs, external exposure, and propagation depth. |
| UI Pages (`ExecutiveOverviewPage`, `RiskPrioritiesPage`, `DecisionCenterLandingPage`, `RiskAnalysisPage`, `objective4DecisionEngine`) | Mixed hardcoded thresholds | Decision pages used `>= 70 / >= 45 / >= 25`; `RiskAnalysisPage` used `>= 60 / >= 35`; `high_risk_dependencies` used `0.70 / 0.50 / 0.30`; `component_risks` used `0.65 / 0.45 / 0.25` | System and component risk badges displayed conflicting severity tiers across views. |
| `objective2/backend/app/assistant/context_retrieval_service.py` | Averaged `cr.risk_score` (`0.0–1.0` scale) and formatted directly as `"{avg_risk}/100"` | None | Misreported fractional component risk scores (e.g., `0.4/100`) as system-level `/100` scores to the AI assistant. |

---

## 3. Canonical 7-Dimension Risk Model (`phase2-unified-7dim-v1`)

Implemented in [unifiedRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/unifiedRiskEngine.ts) and [unified_risk_engine.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py):

### 3.1 Canonical Severity Thresholds
Applied uniformly across system risk scores (`0–100`), individual dimension severities (`normalized_score * 100`), component risk summaries (`component_risks`), dependency pair risks (`high_risk_dependencies`), UI badges, Decision Center, Change Simulator, Reports, and TraceIQ Assistant:
- `CRITICAL`: `score >= 70.0` (normalized `>= 0.70`)
- `HIGH`: `50.0 <= score < 70.0` (`0.50 <= norm < 0.70`)
- `MEDIUM`: `25.0 <= score < 50.0` (`0.25 <= norm < 0.50`)
- `LOW`: `score < 25.0` (`norm < 0.25`)

*(Note: Structural centrality importance `CriticalityService.criticality_tier` remains a distinct centrality ranking metric at `0.70 / 0.45 / 0.25`.)*

### 3.2 Weights and Dimension Specifications (Sum = 100)

All calculations run on the simple directed **dependency projection** $G_{\text{dep}} = (V, E_{\text{unique}})$ produced by `GraphProjectionService` (excluding `CONTAINS`, `EXPOSES`, `EXPOSES_ROUTE`, `REFERENCES_TYPE`, `EXTENDS`, `IMPLEMENTS`, and parallel duplicate relationship inflation) combined with Phase 1.2 runtime classifications (`classifyComponent`):

1. **Dependency Coupling (`coupling`, Weight = 16)**
   - Formula: If $E_{\text{unique}} = 0$ or $N \le 1$, $\text{norm} = 0$. Otherwise:
     $$\text{norm} = \text{clamp}_{[0,1]}\!\left(0.45 \cdot \min\!\left(1, \frac{\bar{d}}{5}\right) + 0.30 \cdot \min\!\left(1, \frac{E_{\text{excess}}}{\max(2, N)}\right) + 0.25 \cdot \min\!\left(1, \frac{\rho \cdot \min(1, N/6)}{0.25}\right)\right)$$
     where $E_{\text{excess}} = \max(0, E_{\text{unique}} - (N - P))$ is edges beyond a minimal spanning forest.
   - Limitations: Unique edge pairs reflect structural wiring density rather than runtime request throughput.

2. **Dependency Criticality (`criticality`, Weight = 16)**
   - Formula: Evaluated across runtime-eligible components $V_{\text{eval}}$ (falling back to all entities only when a static repo contains zero classified runtime components). For each $v \in V_{\text{eval}}$:
     $$\text{hub}(v) = 0.35 \cdot \min\!\left(1, \frac{\text{in\_deg}(v)}{\max(3, \min(8, 0.35(N-1)))}\right) + 0.35 \cdot \text{betweenness}(v) + 0.30 \cdot \min\!\left(1, \frac{\text{upstream}(v)}{\max(3, \min(10, 0.5(N-1)))}\right)$$
     $$\text{norm} = 0.60 \cdot \max_v \text{hub}(v) + 0.40 \cdot \text{mean}(\text{top}_3(\text{hub}))$$
   - Zero Double-Counting: Excludes the binary SPOF flag used in Dimension 3.

3. **Structural Articulation & SPOF Candidates (`spof`, Weight = 20)**
   - Formula: Evaluates only `is_operational_spof_candidate == true` (excluding `DATA_MODEL_DTO`, `API_ENDPOINT`, `UI_COMPONENT`, `LIBRARY_GENERATED`, and single-caller parallel edges):
     $$\text{norm} = 0.60 \cdot \min\!\left(1, \frac{\sum_{s \in \text{op\_spofs}} w_{\text{sev}}(s)}{\max(3, \min(8, 0.4 \cdot N_{\text{eligible}}))}\right) + 0.40 \cdot \max_{s \in \text{op\_spofs}} \min\!\left(1, \frac{\text{affected}(s)}{\max(2, \min(12, N-1))}\right)$$
     with $w_{\text{sev}} \in \{\text{CRITICAL}:1.0, \text{HIGH}:0.75, \text{MEDIUM}:0.45, \text{LOW}:0.25\}$.
   - Limitations: Static topology identifies single points without runtime replica/failover cluster awareness.

4. **Cyclic Dependencies (`cycles`, Weight = 16)**
   - Formula: Counts directed SCC membership ($|\text{SCC}| \ge 2$ or self-loop via Tarjan's SCC) and simple directed cycles:
     $$\text{norm} = 0.55 \cdot \min\!\left(1, \frac{|V_{\text{cyclic}}| / N}{0.50}\right) + 0.45 \cdot \min\!\left(1, \frac{\text{cycles\_count}}{4}\right)$$

5. **External Dependency Exposure (`external_exposure`, Weight = 8)**
   - Formula: Measures external third-party system ratio and distinct internal callers targeting external boundaries:
     $$\text{norm} = 0.55 \cdot \min\!\left(1, \frac{N_{\text{ext}}}{\max(3, 0.35 \cdot N_{\text{eval}})}\right) + 0.45 \cdot \min\!\left(1, \frac{|\text{callers\_to\_ext}|}{\max(1, N_{\text{eval}} - N_{\text{ext}})}\right)$$

6. **Dependency Depth & Propagation (`depth_propagation`, Weight = 10)**
   - Formula: Evaluates SCC-condensed DAG longest path depth $D_{\max}$ and average transitive blast-radius reach:
     $$\text{norm} = 0.60 \cdot \min\!\left(1, \frac{\max(0, D_{\max} - 1)}{5}\right) + 0.40 \cdot \min\!\left(1, \frac{\text{mean}(\text{upstream}(v) / \max(3, N-1))}{0.50}\right)$$

7. **Broken or Fragile Dependencies & Missing Evidence (`broken_fragile`, Weight = 14)**
   - Signals:
     - Dangling relationship endpoints referencing missing entities + active broken contracts from component removal.
     - `UNRESOLVED` / `AMBIGUOUS` symbol resolution status (`0.75` weight), `LOW` / `< 0.5` confidence (`0.50` weight), and codebase relationships lacking both file evidence and confidence (`0.35` weight).
     - `isLimitedArchitecture` coverage gaps (`+0.30` penalty) and missing metric signals (`+0.25` penalty).
     - When architecture entities or topology metrics are unavailable/empty (`assessment_status = 'UNAVAILABLE'`), `dim7_norm = 0.75` (`10.5 / 100`) and `evidence_completeness = 0.0` so missing telemetry never silently returns zero risk.

---

## 4. Consumer Migration Summary

- [objective2AnalysisEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective2AnalysisEngine.ts) & [pipeline_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/pipeline_service.py): Compute and attach `system_risk` (`UnifiedRiskAssessment`); unified `getRiskLevel` and `component_risks` thresholds.
- [risk_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/risk_service.py): Aligned `high_risk_dependencies` and `component_risks` tiers to `classify_normalized_risk_level`.
- [simulation_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/simulation_service.py) & [changeSimulatorEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/changeSimulatorEngine.ts): Replaced manual ad-hoc causal ledgers with `UnifiedRiskEngine.computeDeltaAndLedger`, ensuring exact ledger conservation (`sum(ledger.points) == risk_delta`) and breakage floor protection when deleting required targets.
- [structuralRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/structuralRiskEngine.ts): Removed legacy `calculateModelRiskScore` and undirected `findArticulationPoints`; delegated `computeStructuralRiskDelta` to `UnifiedRiskEngine`.
- [objective4DecisionEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective4DecisionEngine.ts), [ExecutiveOverviewPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/ExecutiveOverviewPage.tsx), [RiskPrioritiesPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/RiskPrioritiesPage.tsx), [DecisionCenterLandingPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/DecisionCenterLandingPage.tsx): Removed inconsistent `>= 45` thresholds; read canonical `system_risk.risk_level` / `getRiskLevel`.
- [RiskAnalysisPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/RiskAnalysisPage.tsx), [ReportsPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ReportsPage.tsx), [RiskTriageView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/frontend/src/components/triage/RiskTriageView.tsx): Migrated severity thresholds (`70/50/25`), preserved SPOF `MEDIUM`/`LOW` severities, surfaced incomplete-evidence findings, and displayed the 7-dimension breakdown.
- [context_retrieval_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py): Fixed `avg_risk` `/100` bug to inject canonical `system_risk` score, level, completeness, 7 dimension scores, and missing signals.
- [graph_analysis.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/backend/app/services/graph_analysis.py): Replaced legacy Objective 1 `calculate_risk_score` (`max_degree*15 + cycles*20 + isolated*5`) and `generate_recommendation` thresholds with the canonical topological formulation and `70/50/25` tiers.

---

## 5. Observed Validation, Parity, and Sensitivity Results

### 5.1 Synthetic 10-Case Validation Suite (`scripts/test-phase2-unified-risk.ts`)

| Test Case | Legacy Score | Unified Score | Level | Evidence Status | Key Verified Invariant |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `1_IsolatedNodes` | 5.0 | **0.0** | `LOW` | `COMPLETE` | Zero coupling/SPOF/cycle removes artificial `5.0` floor |
| `2_LinearChain` | 42.3 | **31.9** | `MEDIUM` | `COMPLETE` | Transit chain SPOFs + propagation depth reflected |
| `3_HighlyCoupledMesh` | 52.5 | **44.1** | `MEDIUM` | `COMPLETE` | Elevated coupling dimension without SPOF inflation |
| `4_DirectedCycles` | 82.8 | **56.4** | `HIGH` | `COMPLETE` | Multi-cycle SCC saturation without double-counting edge risk |
| `5_SharedDatabase` | 33.8 | **25.5** | `MEDIUM` | `COMPLETE` | Shared DB operational SPOF identified cleanly |
| `6_ExternalDependencies` | 13.5 | **14.1** | `LOW` | `COMPLETE` | External boundary surface and internal callers captured |
| `7_ParallelEdges1Caller` | 17.5 | **8.2** | `LOW` | `COMPLETE` | Identical to single-edge baseline (`8.2`), `0` SPOFs |
| `8_MultiCallersVsDTO` | 31.7 | **22.5** | `LOW` | `COMPLETE` | `StudentDTO` and `RouteAPI` excluded from operational SPOF risk |
| `9_DisconnectedComponents` | 5.0 | **6.3** | `LOW` | `COMPLETE` | Component count properly separated; `cycle_rank = 0` |
| `10a_IncompleteEvidence` | 28.8 | **35.9** | `MEDIUM` | `INCOMPLETE_EVIDENCE` | Dangling target + `UNRESOLVED` + limited scan elevates Dimension 7 |
| `10b_EmptyUnavailable` | 0.0 | **10.5** | `LOW` | `UNAVAILABLE` | Missing entities/metrics (`0%` completeness) never return silent `0.0` |
| Simulation Target Removal | — | `23.5 -> 31.5 (+8.0)` | `LOW -> MEDIUM` | — | Removing `OrderDB` increases risk; ledger sums exactly to `+8.0` and matches `structuralRiskEngine.ts` |

### 5.2 Real Repository Scores & Weight Sensitivity Analysis (+/-20% Single-Dimension Sweeps)

| Repository | Legacy Before | Unified After | Level | Completeness | `coupling` | `criticality` | `spof` | `cycles` | `ext` | `depth` | `broken` | +/-20% Sweep Range | Max Drift |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `CurdJavaDemo` | 33.3 | **16.6** | `LOW` | 100% | 1.30 | 3.44 | 8.67 | 0.00 | 0.00 | 3.20 | 0.00 | `15.5 – 17.6` | `1.10` |
| `startupsense` | 59.4 | **25.0** | `MEDIUM` | 100% | 3.57 | 2.27 | 9.50 | 0.00 | 5.84 | 3.83 | 0.00 | `24.1 – 25.9` | `0.90` |
| `microservices-demo` | 56.4 | **33.6** | `MEDIUM` | 100% | 7.74 | 3.71 | 16.93 | 0.00 | 0.00 | 5.20 | 0.00 | `31.5 – 35.5` | `2.10` |

- Baseline risk ordering (`microservices-demo > startupsense > CurdJavaDemo`) corrected the legacy inversion where `startupsense` (59.4) ranked above `microservices-demo` (56.4) due to double-counted external/SPOF penalties.
- Across all 14 single-dimension `+/-20%` weight perturbations per repository (renormalized to 100), maximum drift was `+/-2.10` points and ordinal ranking remained invariant.

### 5.3 Executed Test Suites & Builds

| Suite / Command | Result | Scope / Notes |
| :--- | :--- | :--- |
| `objective2\backend\.venv\Scripts\python.exe -m pytest objective2/backend/tests -o pythonpath=objective2/backend -q` | **84 passed** (5 deprecation warnings) | Includes 6 new Phase 2 unit tests in `test_phase2_unified_risk.py` |
| `backend\venv\Scripts\python.exe -m pytest backend/tests -o pythonpath=backend -q` | **33 passed** (1 deprecation warning) | Objective 1 FastAPI & graph analysis backend tests |
| `npx tsx scripts/test-cross-engine-parity.ts` | **14/14 PASS** (0 mismatches) | Verified exact TS–Python parity on total score, all 7 dimension scores, severities, evidence completeness, findings, `component_risks`, and SPOFs across 11 fixtures + 3 real repos |
| `npx tsx scripts/test-phase2-unified-risk.ts` | **PASS** | Synthetic 10-case validation, simulation conservation, real repo comparison, `+/-20%` weight sensitivity |
| `npx tsx scripts/test-graph-projections.ts` | **PASS** (10/10 + invariance + isolation) | Projection separation regression |
| `npx tsx scripts/test-real-repo-projections.ts` | **PASS** (3/3 repos) | `CurdJavaDemo`, `microservices-demo`, `startupsense` |
| `npx tsx scripts/test-phase1-2-semantics.ts` | **PASS** (3/3 suites) | Canonical API IDs, Java AST relationships, `CurdJavaDemo` semantics |
| `npx tsx scripts/test_phase2_java.ts` | **23/23 PASSED** | Java + Maven extraction regression |
| `npx tsx scripts/test-real-analyze-compare.ts` | **6/6 PASSED** | Analyze, snapshot immutability, compare, impact, canonical ledger (`+4.8` exact sum) |
| `npx tsx scripts/test-architecture-diff.ts` | **PASS** (11 passed, 1 optional ZIP skipped) | Skipped optional external phishing ZIP not present in `Downloads` |
| `npm run build` | **PASS** (`tsc -b && vite build`, 2029 modules) | Built cleanly after final edit |
| `npm --prefix objective2/frontend run build` | **PASS** (`tsc -b && vite build`, 2007 modules) | Built cleanly after `objective2/frontend` edits |
| `npm --prefix frontend run build` | **PASS** (`vite build`, 2864 modules) | Built cleanly |
