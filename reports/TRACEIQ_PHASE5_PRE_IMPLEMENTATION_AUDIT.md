# TRACEIQ — Phase 5 Pre-Implementation Audit (P0-SIM-01)

**Audit Date:** 2026-12-13  
**Audit Mode:** Strictly Read-Only Pre-Implementation Audit (Zero modifications to source code, tests, databases, snapshots, dependencies, risk formulas, weights, thresholds, APIs, UI, or Phase 4 `P0-CACHE-01` implementation)  
**Target Phase:** Phase 5 — Correct Change Simulator Attribution Terminology and Sequential Risk Delta Calculation (`P0-SIM-01`)

---

## 1. Executive Summary

A read-only source-code audit was completed across TraceIQ's TypeScript and Python Change Simulator engines, canonical `UnifiedRiskEngine` delta/ledger logic, REST API schemas, Objective 3/4 frontend consumers, AI Assistant grounding integration, and existing test suites.

### Headline Verdict
1. **Batch-Only Execution (`P0-SIM-01`) Confirmed:** Both [ChangeSimulatorEngine.simulateChange](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/changeSimulatorEngine.ts#L18-L311) and [SimulationService.simulate_change](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/simulation_service.py#L33-L258) apply all staged mutations in a single loop onto one cloned architecture before executing Objective 2 analysis once for $M_0$ and once for $M_n$. Neither engine constructs intermediate states $M_1, M_2, \dots, M_{n-1}$ or computes sequential step deltas $\Delta R_i = R(M_i) - R(M_{i-1})$.
2. **Causal Misnomer Confirmed Across Stack:** Both engines, API schemas, TypeScript interfaces, UI headings, and documentation label deterministic graph-metric shifts as `Causal Risk Ledger`, `Deterministic Causal Attribution`, `Causal Attribution`, and `causal_risk_ledger` rather than modeled structural risk attribution (**`Modeled Structural Risk Attribution Ledger`**).
3. **Previously Unflagged Runtime & Parity Defects Discovered:**
   - **API Schema Omission Breaks `ChangeSimulatorPage` Online:** Python's Pydantic `ChangeSimulationResult` ([schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py#L507-L520)) omits `broken_dependencies`, `recommended_checks`, and `why_risk_changed` that TypeScript returns ([changeSimulatorEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/changeSimulatorEngine.ts#L306-L308)). Because [ChangeSimulatorPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ChangeSimulatorPage.tsx#L387-L391) queries `/api/v1/simulate` first, the `BROKEN DEPENDENCIES` card falsely reports `"None — All required dependencies remain resolved."` whenever the backend succeeds.
   - **Nondeterministic Auto-Generated IDs:** Both `SimulationService` (`uuid.uuid4().hex[:8]`) and `ChangeSimulatorEngine` (`Math.random()`) synthesize random IDs whenever `component.id` or `relationship.id` is omitted, breaking repeatability and cross-engine parity.
   - **Stale Entity Maps & Missing Invalid/Duplicate/Empty Mutation Guards:** Removing a component leaves its ID in `entityMap` / `entity_id_map`, permitting later `add_dependency` mutations in the same batch to attach dangling edges to deleted entities; invalid targets and duplicate entity IDs are silently accepted or dropped without explicit error/status handling.
4. **Readiness Verdict:** **Prerequisite architectural/schema decisions required prior to coding** (specifically API backward-compatibility aliasing for `causal_risk_ledger`, Python parity fields, deterministic synthetic IDs, invalid/empty mutation handling, and per-step breakage-floor interaction semantics).

---

## 2. Files Inspected

| Subsystem | Exact File Path | Inspected Scope / Focus |
| :--- | :--- | :--- |
| **Python Simulator Service** | [simulation_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/simulation_service.py#L1-L258) | Deep-copy mutation loop, GraphService call, pipeline invocations, `compute_delta_and_ledger` integration, return model |
| **TypeScript Simulator Engine** | [changeSimulatorEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/changeSimulatorEngine.ts#L1-L311) | Deep-copy mutation loop, BFS propagation, `computeDeltaAndLedger` integration, TS-only fields |
| **TypeScript Delta / Ledger Engine** | [unifiedRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/unifiedRiskEngine.ts#L1840-L2029) | `computeDeltaAndLedger`, broken dependency detection, floor shock offset, half-up rounding, residual absorption |
| **Python Delta / Ledger Engine** | [unified_risk_engine.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py#L1775-L1978) | `compute_delta_and_ledger` parity with TS |
| **Compare Structural Delta Engine** | [structuralRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/structuralRiskEngine.ts#L1-L213) | `computeImpactAnalysis`, `computeStructuralRiskDelta`, `generateChangeStory` |
| **Direct Compare Engine** | [directCompareEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/directCompareEngine.ts#L90-L164) | Frozen snapshot comparison flow invoking `computeStructuralRiskDelta` |
| **Decision Engine (Obj 4)** | [objective4DecisionEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/objective4DecisionEngine.ts#L525-L575) | `projectRemediation` calling `ChangeSimulatorEngine.simulateChange` |
| **Backend API Schemas** | [schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py#L470-L520) | `ProposedChange`, `CausalRiskFactorItem`, `ChangeStoryStep`, `ChangeSimulationRequest`, `ChangeSimulationResult` |
| **Backend Simulation Endpoint** | [endpoints.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/api/endpoints.py#L305-L323) | `POST /api/v1/simulate` request validation & dispatch |
| **Frontend API Client** | [api.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/services/api.ts#L46-L72) | `TraceIQApi.simulateChange` fetch wrapper |
| **TypeScript Architecture Types** | [architecture.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/types/architecture.ts#L480-L525) & [L805-L856](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/types/architecture.ts#L805-L856) | `CausalRiskFactor`, `StructuralRiskDelta`, `ProposedChange`, `ChangeSimulationResult` |
| **Primary Change Simulator UI** | [ChangeSimulatorPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ChangeSimulatorPage.tsx#L1-L1350) | Target selection, staging UI, online backend + TS fallback, result banners, Causal Risk Ledger table |
| **Compare Sandbox UI** | [DirectCompareView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx#L215-L265), [L390-L445](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx#L390-L445), [L1420-L1575](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx#L1420-L1575), [L2070-L2272](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx#L2070-L2272) | Compare risk delta view & TS-only sandbox simulator |
| **Decision Center Consumers** | [RemediationProjectionPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/RemediationProjectionPage.tsx#L1-L180), [DecisionCenterLandingPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/decision/DecisionCenterLandingPage.tsx#L95-L130) | In-memory remediation projection display |
| **AI Assistant Context** | [context_retrieval_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py#L475-L499), [assistant_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/assistant_service.py#L95-L139), [prompt_builder.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/prompt_builder.py#L9) | Grounding block `[ACTIVE SIMULATION BLAST RADIUS (Objective 3)]` |
| **Roadmap & Spec Docs** | [content.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/content.md#L580-L710), [TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/reports/TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md#L1-L170), [TRACEIQ_P0_SOURCE_CODE_VERIFICATION_AUDIT.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/reports/TRACEIQ_P0_SOURCE_CODE_VERIFICATION_AUDIT.md#L310-L332) | Original Phase 5 (`P0-SIM-01`) specification |
| **Existing Simulation Tests** | [test_change_simulation.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/tests/test_change_simulation.py#L1-L126), [test_phase2_unified_risk.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/tests/test_phase2_unified_risk.py#L140-L157), [test-phase2-unified-risk.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/test-phase2-unified-risk.ts#L305-L345), [run_phase5_regression_tests.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/run_phase5_regression_tests.ts#L515-L600), [verify_tests_a_through_h.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/verify_tests_a_through_h.ts#L595-L625), [verify_assistant_removal_tests.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/verify_assistant_removal_tests.ts#L475-L515), [run-architecture-reconstruction-tests.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/run-architecture-reconstruction-tests.ts#L795-L830), [universal_analysis_test_matrix.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/universal_analysis_test_matrix.ts#L785-L820), [test-cross-engine-parity.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/scripts/test-cross-engine-parity.ts#L1-L45) | Regression and parity assertions |

---

## 3. Existing Implementation Behavior

### 3.1 Mutation Execution Flow (Python & TypeScript)
1. **Cloning Baseline Architecture:**
   - Python (`simulation_service.py:50`): `hypothetical = current_architecture.model_copy(deep=True)`.
   - TypeScript (`changeSimulatorEngine.ts:24`): `const hypothetical: ArchitectureModel = JSON.parse(JSON.stringify(currentArchitecture))`.
2. **Batch Mutation Application Loop:**
   - Python (`simulation_service.py:63-129`) and TypeScript (`changeSimulatorEngine.ts:37-90`) iterate sequentially through `changes` (`add_component`, `remove_component`, `add_dependency`, `remove_dependency`) mutating the single `hypo_entities` / `hypoEntities` and `hypo_relationships` / `hypoRelationships` arrays in memory.
   - Removing a component automatically filters incident relationships (`r.source != found.id and r.target != found.id`).
   - **Crucial observation:** No graph projection, NetworkX/TS graph build, SPOF check, or risk evaluation runs between mutation $i$ and mutation $i+1$.
3. **Propagation Analysis:**
   - After all mutations are applied, propagation paths are traced on the dependency projection from upstream callers (`G^T`) toward `directly_affected_ids`.
   - Python uses `GraphService.build_networkx_graph(current_architecture)` (`simulation_service.py:132-133`), `nx.ancestors(G_active, changed_id)` and `nx.shortest_path(G_active, anc_id, changed_id)` (`L153-167`).
   - TypeScript projects active dependency edges via `GraphProjectionService.projectRelationships(...)` (`changeSimulatorEngine.ts:105`) and runs BFS traversal (`L135-146`).
4. **Risk Scoring & Ledger Construction:**
   - Both engines run full Objective 2 analysis **strictly twice**: once on `current_architecture` ($M_0$) and once on final `hypothetical` ($M_n$).
   - Both delegate delta and ledger generation to `UnifiedRiskEngine.computeDeltaAndLedger` (`unifiedRiskEngine.ts:1840-2029`) / `UnifiedRiskEngine.compute_delta_and_ledger` (`unified_risk_engine.py:1775-1978`).
   - Both also prepend/populate narrative steps and a summary ledger fallback entry titled `"Deterministic Causal Attribution"` (`category="Causal Attribution"`) at `simulation_service.py:240-242` and `changeSimulatorEngine.ts:241-243` if needed.

### 3.2 Frontend Consumers & Transport Routing
- **Standalone Change Simulator (`ChangeSimulatorPage.tsx`):**
  - Baseline UI risk uses `Objective2AnalysisEngine.analyzeArchitecture(activeBaseModel, 'sim-base')` (`L94-100`).
  - Executing simulation (`handleRunSimulation`, `L375-399`) calls `TraceIQApi.simulateChange(activeBaseModel, stagedChanges, 'sim-workspace')` (`POST /api/v1/simulate`), catching backend errors and falling back to client-side `ChangeSimulatorEngine.simulateChange`.
- **Compare Mode Sandbox (`DirectCompareView.tsx`):**
  - Calls `ChangeSimulatorEngine.simulateChange` directly in TypeScript (`L425`), bypassing `TraceIQApi.simulateChange`.
  - Compare Mode diff banner (`computeStructuralRiskDelta` in `structuralRiskEngine.ts`) also delegates to `UnifiedRiskEngine.computeDeltaAndLedger`.
- **Decision Center Remediation Projection (`RemediationProjectionPage.tsx` + `objective4DecisionEngine.ts`):**
  - Calls `ChangeSimulatorEngine.simulateChange` inside `Objective4DecisionEngine.projectRemediation` (`L530`), surfacing overall baseline/projected scores and topology shift summaries (`L558-575`).
- **AI Assistant Context (`context_retrieval_service.py`):**
  - Reads optional `simulation_data` (`affected_components`, `risk_score_delta`, `propagation_paths`) at `L488-497`. Does **not** read `causal_risk_ledger` or intermediate sequential steps.

---

## 4. Confirmed Defects

| Defect ID | Severity | Location | Verified Technical Defect |
| :--- | :--- | :--- | :--- |
| **SIM-DEF-01** (`P0-SIM-01`) | **High** | `simulation_service.py:63-204`, `changeSimulatorEngine.ts:37-199`, `content.md:681-684` | **No Intermediate Sequential Attribution ($\Delta R_i$):** Multi-change batches apply every mutation at once and only compute $R(M_n) - R(M_0)$ globally. Although `content.md` Sec 8.2 explicitly claims $\Delta R_i = R(M_i) - R(M_{i-1})$, intermediate states $M_1, \dots, M_{n-1}$ are never instantiated or scored. |
| **SIM-DEF-02** (`P0-SIM-01`) | **Medium / High** | 9 production files + docs (Section 6 table) | **Misleading Empirical Causal Claims:** UI tabs, tables, docstrings, schemas, and `simulation_service.py:240-242` / `changeSimulatorEngine.ts:241-243` claim `"Causal Risk Ledger"`, `"Itemized Causal Risk Attribution"`, and `"Causal Attribution"`, conflating deterministic static graph-metric changes with empirical real-world causality. |
| **SIM-DEF-03** | **High** | `schemas.py:507-520`, `simulation_service.py:249-258`, `ChangeSimulatorPage.tsx:387-391, 1091-1186` | **Python Schema Strips `broken_dependencies`, `recommended_checks`, and `why_risk_changed`:** TS computes and returns these three fields; Python Pydantic `ChangeSimulationResult` omits them. When `/api/v1/simulate` responds `200 OK`, `ChangeSimulatorPage` receives `undefined` for `broken_dependencies` and falsely displays *"None — All required dependencies remain resolved."* even when active callers lose required targets. |
| **SIM-DEF-04** | **Medium** | `simulation_service.py:66-67, 93-94`, `changeSimulatorEngine.ts:41, 65` | **Nondeterministic Auto-Generated IDs:** Omitting `id` on an added component or dependency triggers `uuid.uuid4().hex[:8]` in Python and `Math.random().toString(36).substring(2, 9)` in TypeScript. Identical inputs do not guarantee identical IDs or cross-engine JSON equality. |
| **SIM-DEF-05** | **Medium** | `simulation_service.py:80-89`, `changeSimulatorEngine.ts:50-60` | **Stale `entity_id_map` / `entityMap` & Missing Mutation Validation:** `remove_component` deletes from the entity list without deleting from the lookup map (`entity_id_map` / `entityMap`; plus unused `entity_name_map` in Python). A subsequent `add_dependency` referencing the deleted component resolves against the stale map, marks it directly affected, and inserts a dangling relationship. Duplicate component IDs overwrite map entries while appending duplicate nodes; nonexistent `component_id` / `relationship_id` targets are silently ignored. |
| **SIM-DEF-06** | **Low** | `simulation_service.py:128-129`, `changeSimulatorEngine.ts:88-90` | **Stale `hypothetical.stats`:** `hypothetical.entities` and `hypothetical.relationships` are mutated while `hypothetical.stats` retains baseline $M_0$ counts (or remains unset). |
| **SIM-DEF-07** | **Low** | `ChangeSimulatorPage.tsx:1091-1117` | **Batch Empty-Changes Acceptance:** `SimulationService` and `ChangeSimulatorEngine` execute two full analyses when `changes = []` instead of fast-pathing an explicit zero-delta no-op step/result. (`endpoints.py:317` only checks non-empty `current_architecture.entities`.) |

---

## 5. Mathematical Verification

### 5.1 Current Delta & Ledger Conservation (`M_n` vs `M_0`)
Inspected in `unifiedRiskEngine.ts:1892-2005` and `unified_risk_engine.py:1817-1953`:
1. Both engines calculate $R_{\text{curr}} = \text{round\_half\_up}(\text{curr.score}, 1)$ and raw $R_{\text{hypo,raw}} = \text{round\_half\_up}(\text{hypo.score}, 1)$ under canonical engine `phase2-unified-7dim-v1`.
2. When `brokenDependencies.length > 0`, a breakage floor is enforced:
   $$\text{floorScore} = \min\Big(100.0,\; \text{round\_half\_up}\big(R_{\text{curr}} + \min(25.0,\; |\text{brokenDependencies}| \times 8.0),\; 1\big)\Big)$$
   If $R_{\text{hypo,raw}} < \text{floorScore}$, then $\text{shockOffset} = \text{floorScore} - R_{\text{hypo,raw}}$ and $R_{\text{hypo}} = \text{floorScore}$.
3. Overall net risk delta is:
   $$\Delta R = \text{round\_half\_up}(R_{\text{hypo}} - R_{\text{curr}}, 1)$$
4. Each dimension $d \in \{1..7\}$ computes:
   $$\Delta_d = \text{round\_half\_up}(d_{\text{hypo}}.\text{weighted\_score} - d_{\text{curr}}.\text{weighted\_score}, 1)$$
   with `shockOffset` added to `broken_fragile` when active.
5. **Residual Reconciliation Defect / Trade-off:** Because each dimension delta is independently rounded to 1 decimal place before summing (`ledgerSum`), rounding residuals (`abs(residual) >= 0.05`) are absorbed directly onto **`ledger[0].points`** (`ledger[0].points = roundHalfUp(ledger[0].points + residual, 1)`). While this enforces exact conservation $\sum \text{ledger}_d.\text{points} = \Delta R$ for the single $M_0 \to M_n$ transition, it silently shifts rounding error onto whichever dimension appears first in `ledger` (typically `coupling`) rather than isolating a rounding residual or explicit tolerance note.

### 5.2 Sequential Mathematical Verification ($\Delta R_i = R(M_i) - R(M_{i-1})$)
Let $M_0$ be the baseline clone and $M_i = \text{apply}(M_{i-1}, c_i)$ for ordered changes $c_1, c_2, \dots, c_n$.
1. **Exact Telescoping Identity:**
   If each state $M_i$ produces a 1-decimal score $R(M_i) \in [0, 100]$ and each step records $\Delta R_i = \text{round\_half\_up}(R(M_i) - R(M_{i-1}), 1)$, then because exact 1-decimal differences require no further rounding (`(a/10) - (b/10)` is an exact integer multiple of `0.1`), the mathematical identity holds **without rounding drift**:
   $$\sum_{i=1}^{n} \Delta R_i = \sum_{i=1}^{n} \big(R(M_i) - R(M_{i-1})\big) = R(M_n) - R(M_0)$$
2. **Path / Order Dependence & Non-Additivity (Critical Limitation to Surface):**
   - Several Phase 2 dimensions are **capped/saturated** (`min(1.0, ...)`) or **bounded at 100.0**, and **breakage floor shock offsets** depend on comparing step state against step predecessor (or $M_0$):
     - *Example 1 (Opposing or Saturation Order):* Adding a cycle first (`cycles` saturates) then decoupling an unrelated edge yields a different intermediate $\Delta R_1, \Delta R_2$ than applying them in reverse order, even though $M_n$ and $R(M_n) - R(M_0)$ remain equal for commutative edits.
     - *Example 2 (Non-Commutative Edits):* `add_component(X)` followed by `add_dependency(A -> X)` succeeds and raises coupling/exposure; reversing the order (`add_dependency(A -> X)` before `add_component(X)`) fails or produces a dangling/broken dependency!
     - *Example 3 (Breakage Floor Semantics Across Steps):* Currently `computeDeltaAndLedger(curr, hypo)` lifts `hypoScore` using `currScore + min(25, len(broken) * 8)`. In a multi-step sequence (`remove_dependency` in step 1 vs `remove_component` in step 2, OR `remove_component` in step 1 creating broken dependency, then `remove_dependency` in step 2 severing the broken caller edge), computing `floorScore` incrementally per step $M_{i-1} \to M_i$ versus evaluating $M_0 \to M_n$ directly can produce different $R(M_n)$ if step $i$'s floor latches higher than global raw risk $R_{\text{raw}}(M_n)$!
     - **Design Requirement:** In Phase 5, `R(M_i)` at each intermediate stage should represent the canonical Objective 2 score of state $M_i$ (or if the caller-breakage floor applies per transition, the floor rule between transition-specific broken links vs state-intrinsic dangling links in Dimension 7 must be explicitly specified so $\sum \Delta R_i$ reconciles consistently with $R(M_n) - R(M_0)$).

---

## 6. Terminology Findings

Complete codebase inventory of terminology implying empirical/proven causality in non-test production source and active documentation:

| File Path | Line(s) | Current Wording / Identifier | Recommended Modeled Terminology |
| :--- | :--- | :--- | :--- |
| [architecture.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/types/architecture.ts#L481-L511) | L481, L497, L511 | `IMPACT ANALYSIS & CAUSAL RISK MODELS`, `interface CausalRiskFactor`, `ledger: CausalRiskFactor[]` | `ModeledRiskFactor` (keep `CausalRiskFactor` deprecated TS type alias for BC) |
| [architecture.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/types/architecture.ts#L805-L851) | L805, L824, L851 | `OBJECTIVE 3: CHANGE SIMULATOR & CAUSAL RISK`, `CausalRiskFactorItem`, `causal_risk_ledger` | `modeled_risk_ledger` + optional/transition alias `causal_risk_ledger` |
| [ChangeSimulatorPage.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/pages/ChangeSimulatorPage.tsx#L483-L1255) | L483, L854, L1164, L1190, L1203, L1237, L1243, L1255 | `"itemized causal risk attribution"`, `"causal risk ledger"`, `"Causal Risk Ledger"`, `"Itemized Causal Risk Attribution"`, `"Causal Factor"` | `"Modeled Structural Risk Attribution Ledger"`, `"Modeled Structural Risk Factor"`, explicit non-causal disclosure caption |
| [changeSimulatorEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/changeSimulatorEngine.ts#L186-L304) | L186, L241, L243, L304 | `// 5. ... & Causal Risk Ledger`, `title: 'Deterministic Causal Attribution'`, `category: 'Causal Attribution'`, `causal_risk_ledger` | `'Modeled Structural Risk Attribution'`, `'Modeled Risk Attribution'` |
| [structuralRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/structuralRiskEngine.ts#L110) | L110 | `* Computes deterministic structural risk delta and itemized Causal Risk Ledger` | `Modeled Structural Risk Attribution Ledger` |
| [unifiedRiskEngine.ts](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/engine/unifiedRiskEngine.ts#L5-L1904) | L5, L53, L1841, L1904 | `CausalRiskFactor` comments/types | `ModeledRiskFactor` |
| [schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py#L479-L518) | L479, L491, L518 | `# ... & Causal Risk Ledger Schemas`, `class CausalRiskFactorItem`, `causal_risk_ledger` | `ModeledRiskFactorItem` + `modeled_risk_ledger` (retaining `CausalRiskFactorItem` / `causal_risk_ledger` alias) |
| [endpoints.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/api/endpoints.py#L313) | L313 | `...and Causal Risk Ledger.` | `Modeled Structural Risk Attribution Ledger` |
| [simulation_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/simulation_service.py#L12-L256) | L12, L45, L192, L203, L237, L240, L242, L256 | `"Deterministic Causal Attribution"`, `"Causal Attribution"`, `causal_risk_ledger` | `"Modeled Structural Risk Attribution"`, `"Modeled Risk Attribution"` |
| [unified_risk_engine.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/services/unified_risk_engine.py#L8-L1947) | L8, L1827, L1846-1947 | `CausalRiskFactorItem` | `ModeledRiskFactorItem` |
| [content.md](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/content.md#L645-L684) | L645, L668, L681 | `Causal Risk Ledger`, `Causal Risk Attribution` | Defer doc rewrite to Phase 7 (`Modeled Structural Risk Attribution Ledger`) |

*Note:* [DirectCompareView.tsx](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/src/components/compare/DirectCompareView.tsx#L1424) uses `risk.attributionStatement` (`STRUCTURAL RISK POSTURE`), and `RemediationProjectionPage.tsx` uses `"Projected Outcome"` / `"Risk Reduction"` (no `"causal"` occurrences).

---

## 7. State-Integrity Findings

1. **Baseline & Snapshot Immutability (Verified Sound):**
   - `SimulationService.simulate_change` (`L50`) deep-copies `current_architecture` via Pydantic `model_copy(deep=True)`.
   - `ChangeSimulatorEngine.simulateChange` (`L24`) deep-copies `currentArchitecture` via `JSON.parse(JSON.stringify(currentArchitecture))`.
   - Regression tests (`test_change_simulation.py`, `run_phase5_regression_tests.ts:547-548`, `verify_tests_a_through_h.ts:617`, `universal_analysis_test_matrix.ts:802-804`) confirm `current_architecture` and saved snapshots remain unmodified after simulation.
   - `POST /api/v1/simulate` (`endpoints.py:305-323`) performs zero SQLite writes; persistent project records are untouched.
2. **Intermediate State Integrity (Currently Missing):**
   - Intermediate models $M_1, \dots, M_{n-1}$ do not exist; any step-by-step array introduced in Phase 5 must snapshot/deep-clone each $M_i$ independently (or treat each $M_i$ snapshot as immutable) so later steps $c_{i+1}$ never retroactively mutate earlier $M_i$ analysis objects.
3. **Failure & Partial-Mutation Integrity Gaps:**
   - Because mutation validation happens mid-loop without atomic pre-checks or explicit error signaling, partially invalid sequences (`add_component` succeeds, subsequent `add_dependency` targets an invalid ID, or `remove_component` leaves stale `entityMap` entries) produce mutated `hypothetical` architectures with silent no-ops or dangling edges rather than failing safely leaving baseline untouched.
   - Because auto-generated IDs rely on `uuid4` / `Math.random()`, repeated calls on changes lacking explicit IDs fail deterministic repeatability.

---

## 8. Cross-Engine Discrepancies

| Area | TypeScript (`ChangeSimulatorEngine`) | Python (`SimulationService`) | Impact |
| :--- | :--- | :--- | :--- |
| **Response Fields (`ChangeSimulationResult`)** | Populates `broken_dependencies`, `recommended_checks`, `why_risk_changed` (`L306-308`) | Schema (`schemas.py:507-520`) **omits all 3 fields**; `SimulationService` only sets `causal_risk_ledger`, `change_story` (`L249-258`) | Online UI falsely shows `0 Broken Dependencies` & default generic check (`ChangeSimulatorPage.tsx:1091-1186`) |
| **Propagation Graph Source & Order** | Builds reverse adjacency on `hypoRelationships` (`changeSimulatorEngine.ts:105`) + BFS (`L135-146`) | Calls `GraphService.build_networkx_graph(current_architecture)` + `nx.ancestors` / `nx.shortest_path` (`L132-167`) | Set iteration order over `ancestors` vs queue-ordered BFS can yield different path orderings and tie-broken shortest paths on diamonds |
| **Auto-Generated Synthetic IDs** | `comp-${Math.random().toString(36).substring(2, 9)}` / `rel-${Math.random()...}` (`L41, L65`) | `comp-{uuid.uuid4().hex[:8]}` / `rel-{uuid.uuid4().hex[:8]}` (`L67, L94`) | Nondeterministic and guaranteed mismatch across TS and Python if `id` is omitted |
| **Frontend Routing Split** | `DirectCompareView` (`L425`) & `Objective4DecisionEngine` (`L530`) call TS directly | `ChangeSimulatorPage` (`L387`) calls Python `/api/v1/simulate` first, falling back to TS on failure | Users observe different fields (`broken_dependencies`) depending on which page runs the simulation |
| **Unified Risk Delta (`computeDeltaAndLedger`)** | `unifiedRiskEngine.ts:1840-2029` | `unified_risk_engine.py:1775-1978` | Core 7-dim delta, breakage floor, and residual logic are **aligned** for a single net transition |

---

## 9. Missing Tests

### Fresh Baseline Test Execution
- Executed `objective2/backend/.venv/Scripts/python.exe -m pytest tests/test_change_simulation.py -v` (working dir `objective2/backend`): **3 passed in 0.85s** (`test_simulation_add_component_and_dependency`, `test_simulation_remove_dependency`, `test_simulation_remove_component_cascades`).
- Inspected existing assertions across `test_change_simulation.py`, `test_phase2_unified_risk.py:146-157`, `test-phase2-unified-risk.ts:311-331`, `run_phase5_regression_tests.ts:538-562`, `verify_tests_a_through_h.ts:603-618`, `verify_assistant_removal_tests.ts:487-494`, `run-architecture-reconstruction-tests.ts:805-818`, `universal_analysis_test_matrix.ts:797-808`, and `test-cross-engine-parity.ts` (which does **not** test `simulateChange` / `simulate_change` parity).

### Gap Matrix (10 Required Phase 5 Test Categories)

| Required Test Category | Current Status | Specific Missing Coverage |
| :--- | :--- | :--- |
| 1. **Single mutation** | Partial | Tested for 1x `remove_component` / `remove_dependency`, not asserting sequential step array `[step_1]` or `modeled_risk_ledger` |
| 2. **Multiple sequential mutations** | **Missing** | `test_simulation_add_component_and_dependency` runs `[add_component, add_dependency]` as a batch; zero verification of $M_0 \to M_1 \to M_2$ intermediate states or $\Delta R_1, \Delta R_2$ |
| 3. **Opposing mutations** | **Missing** | No test for `add_dependency` followed by `remove_dependency` (or `add_component` then `remove_component`) checking step deltas cancel or surface order-sensitive floor/saturation effects |
| 4. **Invalid mutations** | **Missing** | No test for nonexistent `component_id`, nonexistent `relationship_id`, `add_dependency` referencing missing/already-removed entity, or malformed payload handling |
| 5. **Duplicate mutations** | **Missing** | No test for duplicate `component.id` in `add_component`, duplicate `relationship.id` / duplicate edge in `add_dependency`, or repeated `remove_component` |
| 6. **Empty mutation list** | **Missing** | No test validating `changes = []` behavior ($\Delta R = 0.0$, unchanged model, zero spurious findings/checks) |
| 7. **Snapshot immutability** | Partial | Checked for baseline model & snapshot counts in TS; needs strict deep-equality invariance assertions on `M_0`, V1/V2 snapshots, and step clones $M_1, \dots, M_{n-1}$ |
| 8. **Ledger reconciliation** | Partial | Checked for net aggregate `ledger_sum == risk_delta` (`test_phase2_unified_risk.py:156`, `test-phase2-unified-risk.ts:322`); **missing** multi-step telescoping check $\sum_{i=1}^n \Delta R_i = R(M_n) - R(M_0)$ |
| 9. **Deterministic execution** | **Missing** | No repeatability test for `simulateChange` / `simulate_change` (especially when synthetic IDs are omitted or paths are sorted) |
| 10. **TypeScript–Python parity** | **Missing** | `test-cross-engine-parity.ts` checks `AnalysisPipeline` parity only; zero parity tests comparing `ChangeSimulatorEngine.simulateChange` vs `SimulationService.simulate_change` |

---

## 10. Recommended Implementation Plan

Without changing `phase2-unified-7dim-v1` formulas, dimension weights, or severity thresholds:

1. **Step 1 — Resolve Architectural & Schema Decisions (Pre-Coding Gate):** Confirm the 4 design choices listed in Section 12.
2. **Step 2 — Deterministic IDs, Map Hygiene & Mutation Validation (TS + Python):**
   - Replace `uuid4` / `Math.random()` fallback IDs with deterministic content-based hashes/counters (e.g. `sim-comp-{step_idx}-{slug}` / SHA-256 prefix) so omitted IDs are repeatable and identical across TS & Python.
   - Update `entityMap` / `entity_id_map` properly on `remove_component` (`delete` / `pop`), reject or explicitly record invalid/duplicate mutations cleanly without mutating $M_0$, handle `changes=[]` explicitly, and refresh `hypothetical.stats`.
3. **Step 3 — Sequential Intermediate State Evaluation ($M_0 \to M_1 \to \dots \to M_n$):**
   - Execute each mutation $c_i$ onto a deep clone of $M_{i-1}$ to produce immutable $M_i$, run canonical Objective 2 analysis (`AnalysisPipeline` / `Objective2AnalysisEngine`) on $M_i$, and compute step delta $\Delta R_i = R(M_i) - R(M_{i-1})$ plus per-step factor attribution (`step_attributions` / `sequential_steps`), retaining net aggregate ledger reconciliation (`Sum(ΔR_i) == R(M_n) - R(M_0)`).
   - Align `propagation_paths` deterministic ordering between TS and Python, and expose `broken_dependencies`, `recommended_checks`, `why_risk_changed` on Python `ChangeSimulationResult`.
4. **Step 4 — Modeled Terminology & Non-Causal Disclosures (Backend, Types, UI):**
   - Introduce `"Modeled Structural Risk Attribution Ledger"` / `modeled_risk_ledger` / `ModeledRiskFactor` / `"Modeled Structural Risk Attribution"` across schemas, engines, and `ChangeSimulatorPage.tsx`, `DirectCompareView.tsx`, `structuralRiskEngine.ts`, and AI Assistant context/prompts.
   - Surface explicit UI/response notes explaining that sequential $\Delta R_i$ reflects **mutation order and dimension saturation/breakage-floor interactions**, not empirical runtime causality.
5. **Step 5 — Comprehensive Tests & Cross-Engine Parity Suite:**
   - Implement all 10 synthetic/edge-case tests in pytest + TS parity script (`test-cross-engine-parity.ts` extended for simulation) and run full Objective 1, Objective 2, Phase 4, simulation, and frontend build checks. *(Defer `content.md` rewrite to Phase 7 per roadmap.)*

---

## 11. Risks and Backward-Compatibility Considerations

1. **Breaking `causal_risk_ledger` / `CausalRiskFactor` JSON Consumers:**
   - External or cached consumers, existing test scripts (`test-phase2-unified-risk.ts:322`, `universal_analysis_test_matrix.ts:817`), and Phase 2 tests assert `.causal_risk_ledger`. Renaming the field outright without keeping a transition alias would break existing tests and any mixed-version frontend/backend pair.
   - **Mitigation:** Emit **`modeled_risk_ledger`** as the primary canonical field while retaining **`causal_risk_ledger`** as a synchronized deprecated compatibility alias (and `CausalRiskFactor` as a TS type alias) until Phase 7 cleanup, or update all internal callers atomically while preserving API alias.
2. **Performance Cost of $n+1$ Analyses on Multi-Step Batches:**
   - Running Objective 2 analysis at every intermediate step $M_1, \dots, M_n$ multiplies compute time by $n+1$ instead of $2$.
   - **Mitigation:** Phase 2.2 hardened Python (`130.7 ms` at $N=120$) and TS (`916 ms` at $N=120$) SPOF complexity, and typical interactive Change Simulator queues hold $1–10$ staged changes. Still, capping or deduplicating identical intermediate steps (e.g. `changes=[]`) prevents unnecessary latency.
3. **Breakage-Floor Latching vs Step Semantics:**
   - If step 1 deletes a database (`remove_component`) creating a broken edge (raising `floorScore`) and step 2 deletes the broken edge's caller (`remove_component`), the global net comparison $M_0 \to M_n$ has `0` broken dependencies whereas $M_0 \to M_1$ temporarily had `>=1`. If sequential steps permanently latch step 1's floor offset, $\sum \Delta R_i$ would stay artificially elevated; computing pure Objective 2 scores per $M_i$ cleanly (or applying transition-floor only if $M_n$ still leaves unresolved links relative to $M_0$) must be decided cleanly so $\sum \Delta R_i = R(M_n) - R(M_0)$ holds without contradiction.

---

## 12. Final Implementation Readiness Assessment

**Verdict: READY AFTER 4 EXPLICIT ARCHITECTURAL / SCHEMA DECISIONS (No Prerequisite Phase Fixes Required)**

All Phase 1–4 dependencies (`GraphProjectionService`, `phase2-unified-7dim-v1`, Phase 2.1 evidence/ledger lineage, Phase 2.2 SPOF scalability, and Phase 4 SHA-256 Assistant cache identity) are complete and stable. No prerequisite phase blocker exists, **however four concrete design decisions require sign-off before Phase 5 implementation begins**:

1. **Backward-Compatibility Field Policy:** Should Python & TS `ChangeSimulationResult` expose **`modeled_risk_ledger`** alongside a deprecated **`causal_risk_ledger`** compatibility alias (recommended to keep Phase 2 tests/clients unbroken), or perform a hard rename across all internal tests and schemas?
2. **Invalid & Empty Mutation Policy:** When a `changes` entry targets a missing `component_id`/`relationship_id`, creates a duplicate entity ID, or attempts `add_dependency` on a missing/removed entity, should the simulator (a) fail fast with HTTP `400` / thrown error leaving $M_0$ untouched, or (b) record an explicit per-step `FAILED` / `SKIPPED` status in the sequential step ledger without mutating state? And should `changes = []` return a `0.0`-delta no-op result or `400`?
3. **Breakage-Floor Interaction Across Intermediate Steps:** When evaluating sequential steps $M_0 \to M_1 \to \dots \to M_n$, should intermediate $R(M_i)$ be pure Objective 2 scores (with breakage penalty represented solely through broken/dangling dependency semantics at $M_i$, guaranteeing order-independent endpoint $R(M_n)$) or apply pairwise transition `floorScore` relative to $M_{i-1}$ / $M_0$?
4. **Python `ChangeSimulationResult` Parity Expansion:** Confirm adding `broken_dependencies`, `recommended_checks`, `why_risk_changed`, and sequential `modeled_steps` (`ΔR_i = R(M_i) - R(M_{i-1})`) to [schemas.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/models/schemas.py#L507-L520) so online `ChangeSimulatorPage` matches offline `ChangeSimulatorEngine` and `DirectCompareView`.
