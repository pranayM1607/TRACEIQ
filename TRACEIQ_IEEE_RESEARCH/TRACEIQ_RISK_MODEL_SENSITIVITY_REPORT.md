# TRACEIQ — Risk Model Sensitivity and Structural Consistency Report

**Document Version:** 1.0  
**Engine Version:** `phase2-unified-7dim-v1` ([unifiedRiskEngine.ts](../src/engine/unifiedRiskEngine.ts), [unified_risk_engine.py](../objective2/backend/app/services/unified_risk_engine.py))  
**Canonical Weights:** $(w_1,\dots,w_7) = (16, 16, 20, 16, 8, 10, 14)$ summing to $100$; risk tiers `LOW < 25.0`, `MEDIUM [25.0, 50.0)`, `HIGH [50.0, 70.0)`, `CRITICAL >= 70.0`.  
**Raw Sensitivity Data:** [V2_risk_weight_sensitivity.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V2_risk_weight_sensitivity.json)

---

## 1. Epistemic Positioning: Structural Consistency vs. Empirical Failure Prediction

> [!IMPORTANT]
> The TRACEIQ 7-dimensional Unified Risk Score is a **deterministically normalized multi-factor structural heuristic**, **NOT** an empirically fitted or trained statistical predictor of production outages, CVEs, or MTTR. Weight values `(16, 16, 20, 16, 8, 10, 14)` represent bounded engineering domain priors across distinct static topology signals. Accordingly, the experiments below evaluate **rank stability under weight perturbation** and **discriminative separation from single-metric graph baselines**, rather than claiming predictive failure accuracy.

### The Seven Additive Weighted Dimensions

| Key | Dimension Label | Weight | Structural Signal Summary |
| :--- | :--- | :---: | :--- |
| `coupling` | Dependency Coupling | `16` | Normalized `average_total_degree`, damped graph density, and excess mesh edges above spanning forest $(E_{\text{dir}} - (N - P))$ |
| `criticality` | Centrality Concentration | `16` | Composite `0.60 * peak + 0.40 * mean(top-3)` hub leverage (`0.35 * in_degree_norm + 0.35 * betweenness + 0.30 * upstream_reach`) |
| `spof` | Operational SPOF Exposure | `20` | Counterfactual severance prevalence and severity over runtime-eligible components (`is_operational_spof_candidate = true`) |
| `cycles` | Dependency Cycle Density | `16` | SCC prevalence and simple directed cycle participation on $G_{\text{dep}}$ |
| `external_exposure` | External Fragile Surface | `8` | External dependency call concentration relative to internal caller pool |
| `depth_propagation` | Propagation & Fanout Depth | `10` | Maximum dependency path depth and reverse-BFS upstream blast radius ratio |
| `broken_fragile` | Unresolved & Fragile Telemetry | `14` | Missing targets, unresolved/ambiguous calls (`UNRESOLVED` / `AMBIGUOUS`), low confidence edges, or incomplete telemetry prior (`0.75`) |

---

## 2. Canonical Baseline (`W0`) Profiles Across 9 Real Repositories

All 9 archives span tiny `4`-node scripts (`AI-Customer-Feedback`, `RAG-Research-Assistant`) to `564`-node distributed cloud frameworks (`spring-cloud-alibaba`):

| Repository | $N$ | $E_{\text{dep}}$ | Density | Avg Tot Deg | Max PageRank | Op SPOFs | Cycles | $W_0$ Score (Tier) | `coup` | `crit` | `spof` | `cyc` | `ext` | `dep` | `brok` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`AI-Customer-Feedback`** | 4 | 2 | 0.1667 | 1.00 | 0.2938 | 0 | 0 | **10.2 (`LOW`)** | 3.22 | 3.00 | 0.00 | 0.00 | 2.67 | 1.33 | 0.00 |
| **`RAG-Research-Assistant`** | 4 | 2 | 0.1667 | 1.00 | 0.2938 | 0 | 0 | **10.2 (`LOW`)** | 3.22 | 3.00 | 0.00 | 0.00 | 2.67 | 1.33 | 0.00 |
| **`CurdJavaDemo`** | 13 | 4 | 0.0256 | 0.62 | 0.1487 | 2 | 0 | **16.6 (`LOW`)** | 1.30 | 3.44 | 8.67 | 0.00 | 0.00 | 3.20 | 0.00 |
| **`startupsense`** | 36 | 27 | 0.0214 | 1.50 | 0.1453 | 3 | 0 | **25.0 (`MEDIUM`)** | 3.57 | 2.27 | 9.50 | 0.00 | 5.84 | 3.83 | 0.00 |
| **`microservices-demo`** | 29 | 40 | 0.0493 | 2.76 | 0.1138 | 8 | 0 | **33.6 (`MEDIUM`)** | 7.74 | 3.71 | 16.92 | 0.00 | 0.00 | 5.20 | 0.00 |
| **`nodejs_microservice`** | 57 | 52 | 0.0163 | 1.82 | 0.0828 | 13 | 0 | **37.4 (`MEDIUM`)** | 4.90 | 9.77 | 20.00 | 0.00 | 0.00 | 2.69 | 0.00 |
| **`spring-cloud-alibaba`** | 564 | 446 | 0.0014 | 1.58 | 0.0439 | 25 | 1 | **42.1 (`MEDIUM`)** | 3.81 | 8.28 | 20.00 | 1.86 | 1.25 | 4.81 | 2.11 |
| **`Test2-main`** | 48 | 86 | 0.0381 | 3.58 | 0.1679 | 20 | 0 | **48.6 (`MEDIUM`)** | 10.46 | 9.96 | 20.00 | 0.00 | 2.53 | 5.66 | 0.00 |
| **`go-kit`** | 257 | 233 | 0.0035 | 1.81 | 0.0288 | 12 | 10 | **52.3 (`HIGH`)** | 4.40 | 9.98 | 20.00 | 8.98 | 0.38 | 6.25 | 2.26 |

---

## 3. Weight Sensitivity Experiment (`W0`–`W4` + 14 OAT $\pm 20\%$ Profiles)

We evaluated `18` alternative weight vectors across all `9` architectures via `UnifiedRiskEngine.computeUnifiedRisk(..., { weightsOverride })`:

| Profile ID | Description / Weight Shifts | Spearman $\rho$ vs $W_0$ | Kendall $\tau$ vs $W_0$ | Mean $|\Delta|$ (pts) | Max $|\Delta|$ (pts) | Band Flips ($/9$) | Flipped Repositories |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`W0_Canonical`** | Baseline `(16, 16, 20, 16, 8, 10, 14)` | `1.0000` | `1.0000` | `0.00` | `0.0` | `0/9` | None |
| **`W1_Uniform`** | Equal weighting (`14.29` each; `broken=14.26`) | `1.0000` | `1.0000` | `3.48` | `6.2` | `1/9` | `go-kit` (`52.3 HIGH -> 47.1 MEDIUM`) |
| **`W2_SPOFHeavy`** | Heavy SPOF prior (`spof=36`, others reduced) | `1.0000` | `1.0000` | `7.69` | `13.0` | `3/9` | `nodejs_microservice` (`50.4`), `Test2-main` (`59.0`), `spring-cloud-alibaba` (`54.1`) -> `HIGH` |
| **`W3_CouplingCycleHeavy`** | Structural mesh/cycle skew (`coupling=28, cycles=28`) | `0.9832` | `0.9429` | `4.00` | `8.3` | `2/9` | `startupsense` (`19.6 LOW`), `go-kit` (`49.4 MEDIUM`) |
| **`W4_FragileExtHeavy`** | Reliability/ext skew (`broken=28, ext=18`) | `0.9496` | `0.8857` | `6.43` | `11.6` | `2/9` | `microservices-demo` (`24.8 LOW`), `go-kit` (`40.7 MEDIUM`) |
| **`OAT_spof_+20 / -20`** | Single-dimension $\pm 20\%$ renormalized | **`1.0000`** | **`1.0000`** | `1.46` / `1.58` | `2.4` / `2.6` | `1/9` / `1/9` | `Test2-main` (`50.6 HIGH`) / `startupsense` (`24.1 LOW`) |
| **`OAT_cycles_+20 / -20`** | Single-dimension $\pm 20\%$ renormalized | **`1.0000`** | **`1.0000`** | `0.74` / `0.81` | `1.5` / `1.6` | `1/9` / `1/9` | `startupsense` (`24.2 LOW`) / `Test2-main` (`50.2 HIGH`) |
| **`OAT_broken_fragile_+-20`** | Single-dimension $\pm 20\%$ renormalized | **`1.0000`** | **`1.0000`** | `0.74` / `0.78` | `1.3` / `1.4` | `1/9` / `1/9` | `startupsense` (`24.3 LOW`) / `Test2-main` (`50.0 HIGH`) |
| **`OAT_coupling_+-20`** | Single-dimension $\pm 20\%$ renormalized | **`1.0000`** | **`1.0000`** | `0.38` / `0.40` | `0.8` / `0.8` | `1/9` / `0/9` | `startupsense` (`24.9 LOW`) |
| **`OAT_criticality_+-20`** | Single-dimension $\pm 20\%$ renormalized | **`1.0000`** | **`1.0000`** | `0.34` / `0.37` | `0.7` / `0.8` | `1/9` / `0/9` | `startupsense` (`24.7 LOW`) |
| **`OAT_ext_+-20`** | Single-dimension $\pm 20\%$ renormalized | **`1.0000`** | **`1.0000`** | `0.48` / `0.48` | `0.8` / `0.8` | `0/9` / `1/9` | `startupsense` (`24.2 LOW`) |
| **`OAT_depth_+-20`** | Single-dimension $\pm 20\%$ renormalized | **`1.0000`** | **`1.0000`** | `0.20` / `0.19` | `0.3` / `0.4` | `0/9` / `1/9` | `startupsense` (`24.7 LOW`) |

### Key Sensitivity Findings
1. **Exact Local Ordinal Invariance:** Across **all `14` One-at-a-Time ($\pm 20\%$) weight perturbations**, repository ordering stays strictly invariant ($\rho = 1.0000$, $\tau = 1.0000$). Maximum score drift across all 9 repos is $\le 2.6$ pts (`OAT_spof_minus20`), and all `1/9` band transitions occur solely because `startupsense` (`25.00`) sits directly on the exact `25.0` `LOW/MEDIUM` boundary and `Test2-main` (`48.6`) sits `1.4` pts below `50.0`.
2. **Macro Skew Resilience:** Even under extreme non-canonical weight profiles (`W1` Uniform $\rho=1.0000$, `W2` SPOF=36 $\rho=1.0000$, `W3` $\rho=0.9832$, `W4` $\rho=0.9496$), relative architectural ordering remains strongly preserved, though **discrete tier boundaries (`LOW`/`MEDIUM`/`HIGH`) are sensitive when SPOF or Cycle priors shift dramatically** (`up to 3/9` flips under `W2_SPOFHeavy`).

---

## 4. Comparison Against Single-Metric Graph Baselines (`W0` Correlations)

| Raw Single-Metric Baseline | Pearson $r$ vs $W_0$ | Spearman $\rho$ vs $W_0$ | Empirical Limitation Observed Across Real Repos |
| :--- | :---: | :---: | :--- |
| **Graph Density ($E / (N(N-1))$)** | `-0.7500` | `-0.7143` | **Inversely correlated with scale:** Tiny 4-node scripts (`0.1667`) look `119x` denser than `564`-node `spring-cloud-alibaba` (`0.0014`). |
| **Max PageRank ($\max_v PR(v)$)** | `-0.8100` | `-0.7479` | **Inversely correlated with scale:** $1/N$ PageRank normalization assigns higher peak score (`0.2938`) to `4`-node apps than `go-kit` (`0.0288`). |
| **Average Total Degree** | `+0.7060` | `+0.7479` | Captures local fanout (`Test2-main` `3.58`), but cannot distinguish cyclic feedback (`go-kit` `10` cycles at degree `1.81`) from acyclic trees. |
| **Operational SPOF Count** | `+0.8422` | `+0.8824` | Strongest single correlate, yet treats `spring-cloud-alibaba` (`25` SPOFs across `564` nodes -> SPOF dim saturates at `20.0`) identically to `Test2-main` unless normalized alongside cycles, coupling, and fragility. |

---

## 5. Honest Assessment and Future Empirical Calibration Path

- **Current Status:** Risk sensitivity results demonstrate **high internal mathematical stability** and **clear superiority over naive density/PageRank single-metric baselines**.
- **Not Yet Empirically Validated:** Because these 9 benchmarks contain no historical incident rates, failure counts, churn/defect densities, or outage severity outcomes, the 7 weights `(16, 16, 20, 16, 8, 10, 14)` remain **heuristic structural priors** rather than learned predictors.
- **Recommended Future Study:** Correlate TRACEIQ's 7 uncalibrated normalized dimension vectors $(d_1,\dots,d_7)$ against historical microservice post-mortem frequency or Git defect-fix churn via regularized ordinal regression / out-of-fold cross-validation.
