# TRACEIQ Evaluation Metrics and Baseline Strategy (Stage 3)

## 1. Evaluation Metrics Mapped to Research Questions

### 1.1 Architecture Reconstruction & Evidence Quality (RQ1)
Computed via deduplicated set intersections (`evaluate_accuracy.ts` / `qualityMetrics.ts`):
- **Entity Precision, Recall, $F_1$** (evaluated separately under *Strict Canonical* and *Alias/Route-Aware* modes, stratified by `ComponentRoleCategory`).
- **Directed Relationship-Pair Precision, Recall, $F_1$:** Exact match on `(source, target, direction)` ignoring relationship label.
- **Exact Typed Relationship Precision, Recall, $F_1$:** Exact match on `(source, target, direction, type)`.
- **Direction Accuracy:** $\frac{\text{ForwardMatched}}{\text{ForwardMatched} + \text{ReversedOnlyMatched}}$.
- **Relationship-Type Accuracy:** $\frac{\text{ExactTypeMatched}}{\text{MatchedForwardPairs}}$.
- **Evidence Quality Metrics:**
  - *Archive Path Validity Rate:* fraction of extracted `sourceEvidence.file` entries existing inside the source archive.
  - *Positive Line Citation Rate:* fraction of non-manifest source relationships carrying 1-indexed line numbers ($>0$).
  - *Ground-Truth Line Match Rate (when `gt-schema-v2` line annotations exist):* line-interval overlap tolerance $\pm 2$ lines against human-verified `line_range`. *(Unavailable for legacy `gt/*.json`.)*

### 1.2 Criticality, SPOF Soundness & Risk Consistency (RQ2)
Because longitudinal production MTTR/outage labels do not exist in this dataset, RQ2 metrics verify **mathematical soundness and baseline differentiation** (explicitly avoiding using reconstruction $F_1$ as a proxy for risk accuracy):
- **Counterfactual Reachability Precision:** On any flagged transit SPOF $v$, verify $\exists (s, t)$ reachable in $G_{\text{dep}}$ such that $t$ is unreachable from $s$ in $G_{\text{dep}} \setminus \{v\}$ (exact reachability oracle verification = `100%` by construction).
- **Non-Runtime False-Positive Suppression Rate:** Percentage of structural bridges/sinks (`DATA_MODEL_DTO`, `API_ENDPOINT`, `LIBRARY_GENERATED`, `SOURCE_MODULE`) excluded from operational SPOF candidacy (`operational_spof_eligible === false`) compared against naive degree/raw-graph baselines.
- **Transit Articulation Recovery:** Ability to detect low fan-in bridge SPOFs ($d_{\text{in}} = 1$) missed by in-degree top-$k$ ranking.

### 1.3 Change Simulation, Reproducibility & Performance Scaling (RQ3)
- **Cross-Engine Reproducibility Rate:** Proportion of repositories & topologies where TypeScript and Python engines produce exact bit-for-bit identical 7-dimension risk scores, `cycle_rank`, `average_total_degree`, `average_out_degree`, SPOF counts, and simulation step deltas (`0` tolerance mismatches).
- **Simulation Invariants:** Model immutability (`deepStrictEqual` of `M_0` pre/post run), validation atomicity (`HTTP 400` / error leaves `M_0` untouched), sum-of-step-deltas conservation ($\sum \Delta R_i = R(M_n) - R(M_0)$), and caller-breakage separation.
- **Performance Scaling Metrics:** Mean, median, min, max execution duration (`ms`), throughput (`files/s`, `LOC/s`), and Node process memory (`heapUsed`, `rss` in MB) over `n = 5` repeated runs per repository size tier.

---

## 2. Baseline Comparison Strategy

### 2.1 Quantitative In-Domain Algorithmic Baselines (Executed on Identical Inputs in Stage 4)
1. **Baseline `B1` — Naive In-Degree Ranking:** Flags top-ranked nodes strictly by in-degree $d_{\text{in}}(v) \ge 2$ without counterfactual path removal or role filtering. Tests whether degree alone captures transit bottlenecks or over-flags non-runtime DTOs/APIs.
2. **Baseline `B2` — PageRank-Only Ranking:** Ranks critical nodes strictly by PageRank ($\alpha = 0.85$) without counterfactual severance or 7-dimension multi-factor fusion.
3. **Ablation `A1` — Unfiltered Raw Graph (No Projection Separation or Classifier Gating):** Computes SPOFs and complexity directly over all raw edges (`EXPOSES`, `CONTAINS`, `CALLS`, `USES`) and all entity types, quantifying the noise prevented by Phase 1 `GraphProjectionService` and Phase 1.2 `componentClassifier`.

### 2.2 Qualitative Ecosystem Baseline Matrix (No Fabricated Benchmarks)
For external industry tools (`SonarQube`/linters, `Structurizr`/C4, `Dependabot`/CycloneDX SBOM, `OpenTelemetry`), Stage 5 provides an **explicitly labeled qualitative feature & granularity comparison** because those tools target different problem formulations (style bugs, manual diagrams, package CVEs, or live runtime traces) and were not executed on matching reference architectures.
