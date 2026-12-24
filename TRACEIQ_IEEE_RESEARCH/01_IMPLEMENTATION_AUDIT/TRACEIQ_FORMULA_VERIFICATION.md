# TRACEIQ Mathematical Formula Verification (Stage 1)

Every formulation below is extracted directly from verified source files in `src/engine/` and `objective2/backend/app/services/` at commit `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`.

---

## 1. Deterministic Decimal Contract (`ROUND_HALF_UP`)

- **Function:** `round_half_up(val, decimals)` (`unified_risk_engine.py:51-55`) / `roundHalfUp(val, decimals)` (`unifiedRiskEngine.ts:59-105`)
- **Mathematical Definition:** Exact base-10 quantization rounding ties $\ge 5$ away from zero ($0.125 \to 0.13$, $1.225 \to 1.23$, normalizing `-0.0` to `0.0`).
- **Scope Used:** All 7 unified risk dimensions (`weighted_score`, `normalized_score`), total `system_risk.score`, `average_total_degree`, `average_out_degree`, `evidence_completeness`, `risk_delta`, `step_delta`, and `CallerBreakageExposure`.

---

## 2. Semantic Dependency Graph Projections & Basic Metrics

Let raw entities be $V_0$ and raw relationships be $R$. Partition $R$ disjointly using `GraphProjectionService`:
$$R_{\text{dep}} = \{r \in R \mid \text{upper}(r.\text{type}) \in \{\text{CALLS}, \text{USES}, \text{DEPENDS\_ON}, \text{CONNECTS\_TO}, \text{QUERIES}, \text{LOADS}, \text{IMPORTS}, \text{PUBLISHES}, \text{SUBSCRIBES}\}\}$$

Collapse parallel ordered dependency records $(u, v)$ onto unique edges $E_{\text{dir}}$ (`GraphService.build_networkx_graph`, `Objective2AnalysisEngine`):
$$G_{\text{dep}} = (V, E_{\text{dir}}), \quad E_{\text{undir}} = \{\{u, v\} \mid (u, v) \in E_{\text{dir}} \lor (v, u) \in E_{\text{dir}}\}, \quad G_{\text{undir}} = (V, E_{\text{undir}})$$

Let $N = |V|$, $E = |E_{\text{dir}}|$, $E_u = |E_{\text{undir}}|$, and $P = \text{WCC}(G_{\text{dep}})$.

| Symbol / Field | Formula in Code | Guards & Edge Cases | Source Location |
| :--- | :--- | :--- | :--- |
| `in_degree`, `out_degree`, `total_degree` | $d_{\text{in}}(v) = |\{u : (u,v) \in E_{\text{dir}}\}|$, $d_{\text{out}}(v) = |\{w : (v,w) \in E_{\text{dir}}\}|$, $d_{\text{total}}(v) = d_{\text{in}}(v) + d_{\text{out}}(v)$ | Simple edges only; raw record counts stored separately | `metrics_service.py:126-130`, `objective2AnalysisEngine.ts:605-615` |
| `average_total_degree` *(alias `average_degree`)* | $\overline{d}_{\text{total}} = \text{round\_half\_up}\!\left(\frac{2E}{N}, 2\right)$ | $0.0$ if $N = 0$ | `complexity_service.py:74-75`, `objective2AnalysisEngine.ts:861-862` |
| `average_out_degree` | $\overline{d}_{\text{out}} = \text{round\_half\_up}\!\left(\frac{E}{N}, 2\right)$ | $0.0$ if $N = 0$ | `complexity_service.py:77`, `objective2AnalysisEngine.ts:863` |
| `density` | $D = \frac{E}{N(N-1)}$ rounded to 4 decimals | $0.0$ if $N \le 1$. *(Note: Python `round` vs TS `roundTo`)* | `complexity_service.py:80`, `objective2AnalysisEngine.ts:864` |
| `cycle_rank` *(alias `cyclomatic_complexity`)* | $\text{cycle\_rank} = \max(0,\; E_u - N + P)$ | Evaluated strictly on undirected projection $G_{\text{undir}}$ | `complexity_service.py:87`, `objective2AnalysisEngine.ts:867` |
| `betweenness_centrality` | $C_B^{\text{norm}}(v) = \frac{1}{(N-1)(N-2)}\sum_{s\neq v\neq t}\frac{\sigma_{st}(v)}{\sigma_{st}}$ | $0.0$ if $N \le 2$; rounded to 4 decimals (`round` vs `roundTo`) | `metrics_service.py:114,162`, `objective2AnalysisEngine.ts:481-535,608` |
| `pagerank` | $PR_{k+1}(u) = \frac{1-\alpha}{N} + \alpha\left(\sum_{v \in \text{In}(u)}\frac{PR_k(v)}{d_{\text{out}}(v)} + \frac{1}{N}\sum_{d_{\text{out}}(w)=0} PR_k(w)\right)$ | $\alpha=0.85, \epsilon=10^{-6}$, `max_iter=200` (Python fallback `100`) | `metrics_service.py:73-97,116`, `objective2AnalysisEngine.ts:538-572` |
| `max_dependency_depth` | Longest directed path length in $G_{\text{dep}}$ (if DAG) else in SCC condensation $\text{DAG}(G_{\text{dep}})$ | Python falls back to `3` on exception; TS computes condensation directly | `complexity_service.py:108-118`, `objective2AnalysisEngine.ts:825-849` |
| Heuristic Complexity Rating (`complexity_rating`) | $\text{pts} = \text{step}(D; .06/.12/.20 \to 1/2/3) + \text{step}(\text{cycle\_rank}; 2/5/10 \to 1/2/3) + 3\mathbb{I}[\text{cycles}>0] + \text{step}(\text{depth}; 3/5 \to 1/2)$ | `HIGH >= 7.0`, `MEDIUM >= 3.5`, `LOW < 3.5` | `complexity_service.py:122-157`, `objective2AnalysisEngine.ts:869-884` |

---

## 3. Component Criticality & Edge Risk Heuristics (Secondary Ranking Signals)

- **Component Criticality (`CriticalityService` `criticality_service.py:46-83` / `Objective2AnalysisEngine` `:948-986`):**
  Let $\hat{x}(v) = 0$ if $\max x < 10^{-9}$, $0.5$ if $\max x - \min x < 10^{-9}$, else $\text{clamp}_{[0,1]}\!\left(\frac{x(v) - \min x}{\max x - \min x}\right)$.
  $$\text{Crit}(v) = 0.30\,\hat{C}_B(v) + 0.25\,\widehat{PR}(v) + 0.20\,\hat{d}_{\text{in}}(v) + 0.15\,\widehat{\text{upstream}}(v) + 0.10\,\mathbb{I}[\text{is\_spof}(v)]$$
  Tiers: `CRITICAL >= 0.70`, `HIGH >= 0.45`, `MEDIUM >= 0.25`, `LOW < 0.25`.
- **Pair Edge Risk (`RiskService` `risk_service.py:74-108` / `Objective2AnalysisEngine` `:1074-1107`):**
  For each unique ordered pair $(u, v) \in E_{\text{dir}}$:
  $$R_{\text{edge}}(u, v) = \min\!\Big(1.0,\; 0.15 + 0.35\,\mathbb{I}[\text{spof}(v)] + 0.25\,\mathbb{I}[\text{crit}(v)=\text{CRIT}] + 0.15\,\mathbb{I}[\text{crit}(v)=\text{HIGH}] + 0.30\,\mathbb{I}[(u,v) \in \text{CycleEdges}] + 0.15\,\mathbb{I}[d_{\text{in}}(v) \ge 4]\Big)$$
  Tiers via `classify_normalized_risk_level`: `>= 0.70 CRITICAL`, `>= 0.50 HIGH`, `>= 0.25 MEDIUM`, `< 0.25 LOW`. *(Note: inspects cycles within enumerated `simple_cycles[:10]`.)*

---

## 4. Canonical Seven-Dimensional Risk Engine (`phase2-unified-7dim-v1`)

Identical across `src/engine/unifiedRiskEngine.ts` and `objective2/backend/app/services/unified_risk_engine.py`:

Let $w = (16, 16, 20, 16, 8, 10, 14)$ with $\sum_{k=1}^7 w_k = 100$.  
Runtime evaluation pool $V_{\text{eval}}$ = runtime entities if non-empty, else all entities; $N_{\text{eval}} = |V_{\text{eval}}|$, $N_{\text{elig}} = |V_{\text{spof\_eligible}}|$.

1. **Coupling ($w_1 = 16$):**  
   Zero if $E = 0$ or $N \le 1$; else:
   $$d_1 = \text{clamp}_{[0,1]}\!\left(0.45\,\min\!\left(1,\frac{\overline{d}_{\text{total}}}{5.0}\right) + 0.30\,\min\!\left(1,\frac{\max(0, E - (N - P))}{\max(2, N)}\right) + 0.25\,\min\!\left(1,\frac{D \cdot \min(1, N/6.0)}{0.25}\right)\right)$$

2. **Criticality ($w_2 = 16$):**  
   For $v \in V_{\text{eval}}$, $\text{inCap} = \max(3, \min(8, 0.35\max(1, N-1)))$, $\text{blastCap} = \max(3, \min(10, 0.5\max(1, N-1)))$:
   $$\text{hub}(v) = \text{clamp}_{[0,1]}\!\left(0.35\,\min\!\left(1,\frac{d_{\text{in}}(v)}{\text{inCap}}\right) + 0.35\,C_B^{\text{norm}}(v) + 0.30\,\min\!\left(1,\frac{\text{upstream}(v)}{\text{blastCap}}\right)\right)$$
   If $E > 0$: $d_2 = \text{clamp}_{[0,1]}\!\left(0.60 \max_{v \in V_{\text{eval}}} \text{hub}(v) + 0.40 \cdot \text{mean\_top3}(\text{hub})\right)$.

3. **SPOF Articulation ($w_3 = 20$):**  
   Over operational SPOFs $S_{\text{op}}$ with severity weights `{CRITICAL: 1.0, HIGH: 0.75, MEDIUM: 0.45, LOW: 0.25}`:
   $$d_3 = \text{clamp}_{[0,1]}\!\left(0.60\,\min\!\left(1,\frac{\sum_{s \in S_{\text{op}}} \text{sev}(s)}{\max(3, \min(8, 0.4\max(1, N_{\text{elig}})))}\right) + 0.40\,\max_{s \in S_{\text{op}}}\min\!\left(1,\frac{\text{affected}(s)}{\max(2, \min(12, N-1))}\right)\right)$$

4. **Cyclic Dependencies ($w_4 = 16$):**  
   Using full Tarjan SCC membership (`|SCC| >= 2` or self-loop) unioned with `simple_cycles` into $V_{\text{cyc}}$:
   $$d_4 = \text{clamp}_{[0,1]}\!\left(0.55\,\min\!\left(1,\frac{|V_{\text{cyc}}| / N}{0.50}\right) + 0.45\,\min\!\left(1,\frac{\max(\text{cycles\_count}, \mathbb{I}[|V_{\text{cyc}}|>0])}{4.0}\right)\right)$$

5. **External Exposure ($w_5 = 8$):**  
   With external entity set $V_{\text{ext}}$ and distinct non-external callers $C_{\text{ext}}$ calling into $V_{\text{ext}}$:
   $$d_5 = \text{clamp}_{[0,1]}\!\left(0.55\,\min\!\left(1,\frac{|V_{\text{ext}}|}{\max(3, 0.35\max(1, N_{\text{eval}}))}\right) + 0.45\,\min\!\left(1,\frac{|C_{\text{ext}}|}{\max(1, N_{\text{eval}} - |V_{\text{eval}} \cap V_{\text{ext}}|)}\right)\right)$$

6. **Depth & Propagation ($w_6 = 10$):**  
   If $E > 0$ with $\text{mean\_blast} = \frac{1}{|M_{\text{eval}}|}\sum_{m \in M_{\text{eval}}}\frac{\text{upstream}(m)}{\max(3, N-1)}$:
   $$d_6 = \text{clamp}_{[0,1]}\!\left(0.60\,\min\!\left(1,\frac{\max(0, \text{max\_depth} - 1)}{5.0}\right) + 0.40\,\min\!\left(1,\frac{\text{mean\_blast}}{0.50}\right)\right)$$

7. **Broken / Fragile Dependencies ($w_7 = 14$):**  
   With broken count $b = |\text{dangling}| + b_{\text{extra}}$, valid dep edges $r_v$, unresolved $u$, low-confidence $l$, missing-provenance $m_p$:
   $$\text{brokenSev} = \mathbb{I}[b>0]\left(0.45 + 0.55\min\!\left(1,\frac{b}{\max(2, 0.30\max(1, r_v))}\right)\right), \quad \text{fragile} = \frac{0.75 u + 0.50 l + 0.35 m_p}{\max(2, r_v + b)}$$
   $$d_7 = \min\!\big(1,\; \text{brokenSev} + \min(1 - \text{brokenSev},\; \text{fragile} + 0.30\,\mathbb{I}[\text{limited}] + 0.25\,\mathbb{I}[\text{missingSignals}])\big)$$

8. **Overall Score & Unavailable Guard:**
   $$W_k = \text{round\_half\_up}(d_k \cdot w_k,\; 2), \qquad R(G) = \text{round\_half\_up}\!\left(\sum_{k=1}^{7} W_k,\; 1\right)$$
   Tiers: `CRITICAL >= 70.0`, `HIGH >= 50.0`, `MEDIUM >= 25.0`, `LOW < 25.0`. When entities or topology metrics are unavailable (`UNAVAILABLE`), $d_{1..6} = 0$, $d_7 = 0.75$, giving $R = 10.5$.

---

## 5. Sequential Change Simulation & Caller-Breakage Exposure

- **Step Risk Delta (`SimulationService.simulate_change`, `ChangeSimulatorEngine.simulateChange`):**
  $$\Delta R_i = \text{round\_half\_up}(R(M_i) - R(M_{i-1}),\; 1), \qquad \Delta R_{\text{total}} = \text{round\_half\_up}(R(M_n) - R(M_0),\; 1)$$
- **Caller-Breakage Exposure (`computeCallerBreakageExposure` / `compute_caller_breakage_exposure`):**
  Given $c_b = |\text{broken\_dependencies}|$ unresolved caller contracts after `remove_component`:
  $$\text{penalty} = \min(25.0,\; 8.0 \cdot c_b), \qquad \text{floor} = \min(100.0,\; \text{round\_half\_up}(R(M_0) + \text{penalty},\; 1))$$
  $$\text{exposure\_adjusted\_score} = \text{round\_half\_up}(\max(R(M_n),\; \text{floor}),\; 1)$$

---

## 6. Offline Accuracy Evaluation Metrics (`src/engine/qualityMetrics.ts`, `scripts/evaluate_accuracy.ts`)

- Let $TP, FP, FN$ be set-intersection cardinalities of deduplicated normalized entity or dependency sets:
  $$\text{Precision} = \frac{TP}{TP + FP}, \qquad \text{Recall} = \frac{TP}{TP + FN}, \qquad F_1 = \frac{2 \cdot \text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}}$$
  *(Note: When $TP + FP = 0$ or $TP + FN = 0$, returns `1.0` only if $TP = FP = FN = 0$, else `0.0`.)*
