# TRACEIQ — Comparative Analysis Against Baselines, Ablation & Architectural Methodologies

**Purpose:** Evaluate TRACEIQ's structural bottleneck detection and risk attribution against local topological baselines (`B1`, `B2`), feature ablation (`A1`), dual-engine parity targets (TypeScript vs. Python), and structural expectations drawn from prior architectural recovery literature.

---

## 1. Quantitative Comparison Against Topological Baselines (`B1`, `B2`) and Ablation (`A1`)

Data derived directly from [E4_baselines_ablation_sim.json](../04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/E4_baselines_ablation_sim.json) and visualized in [fig3_spof_risk_ablation.svg](TRACEIQ_PUBLICATION_FIGURES/fig3_spof_risk_ablation.svg).

| System | TRACEIQ Operational SPOFs | `B1` (In-Degree >= 2) | `B2` (PageRank High) | `A1` (Unfiltered Raw Graph) | Key Diagnostic Failure Mode Exposed in Baselines |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`BridgeAndArtifactTrap`** | `bridge, core` (`2`) | `dto` (`1`) | `db, dto` (`2`) | `bridge, core, dto, ep1` (`4`) | `B1` & `B2` are fooled by high fan-in onto data-transfer (`dto`) / sink (`db`) nodes and achieve **0% recall** on the 1-caller articulation bridge (`bridge`, `core`). |
| **`CurdJavaDemo`** | `studentrepo, studentservice` (`2`) | *None* (`0`) | `mysql-database-student` (`1`) | `student, studentrepo, studentservice` (`3`) | In linear layered MVC chains (`in-degree = 1`), `B1` misses every bottleneck (`0` detected); `B2` highlights only the terminal sink; `A1` misclassifies `Student` DTO as an operational SPOF. |
| **`microservices-demo`** | `cartservice, checkoutservice, currencyservice, emailservice, frontend, paymentservice-server-service, productcatalogservice, shippingservice` (`8`) | `8` nodes (misses `4` transit services; flags `demo_pb2`, `demo_pb2_grpc`, `logger`) | `demo_pb2-service, demo_pb2_grpc-service, logger-service` (`3`) | `11` nodes (adds `adservice, demo_pb2-service, logger-service`) | `B1` achieves only 50% coverage of operational SPOFs (`4/8`), missing critical checkout/payment/email/frontend transit bottlenecks while raising false alarms on generated protobuf & logging artifacts (`B2` flags **exclusively** artifacts!). |
| **`startupsense`** | `google-gemini-api, reddit-api, server` (`3`) | `google-gemini-api, reddit-api, types-service` (`3`) | `types-service` (`1`) | `16` nodes (+ `9` endpoints + `4` UI/type modules) | `B1` & `B2` concentrate rank/fan-in onto `types-service` (pure TypeScript types imported by multiple modules) and miss `server`; `A1` explodes into `13` non-runtime false positives (`risk = 37.7` vs `25.0`). |

### Analytical Takeaway
Degree-only (`B1`) and PageRank-only (`B2`) centrality metrics confuse **structural utility/schema reuse** (DTOs, protobuf stubs, type files, loggers) with **operational failure propagation**, while systematically failing on low-in-degree bridge services (`in-degree = 1`) whose removal disconnects downstream workflows. Filtering non-dependency edges (`IMPORTS`, `REFERENCES_TYPE`, `HAS_FIELD`) and scoping counterfactual articulation/reachability tests to operational runtime components resolves both failure modes simultaneously.

---

## 2. Dual-Engine Parity vs. Static Scope Asymmetry (TypeScript Client vs. Python Backend)

| Dimension | TypeScript Engine (`src/engine/`) | Python Backend (`objective2/backend/app/`) | Comparative Verdict |
| :--- | :--- | :--- | :--- |
| **Graph Metrics & `G_dep` Projection** | `graphProjectionService.ts` + `objective2AnalysisEngine.ts` | `graph_projection_service.py` + `graph_service.py` + `complexity_service.py` | **Exact Parity (`E1`):** `E_dir`, `E_undir`, `cycle_rank`, `average_total_degree`, `average_out_degree`, `ROUND_HALF_UP` match strictly. |
| **7-Dim Risk & Counterfactual Simulation** | `unifiedRiskEngine.ts` + `changeSimulatorEngine.ts` | `unified_risk_engine.py` + `simulation_service.py` | **Exact Canonical Parity (`E1`):** Verified across all baseline repos & 10 sequential multi-step scenarios (`15.4/15.4`, `1.1/1.1`, identical `validation_error`). |
| **Multi-Language Static Parsing** | 5 dedicated analyzers (Java/Spring, Python/Celery, TS/JS, C#/.NET, Go) + `executionFlowEngine.ts` | Server-side `CodebaseService` + `DependencyExtractor` (lighter regex/manifest extraction; lacks C#/Go classifier markers & execution flow) | **Asymmetric Capability:** Full deep static fidelity requires client/TS analyzer execution; server-side upload is a secondary fallback path. |
| **Secondary Metrics (`.3f`/`.4f` rounding)** | JS `Math.round`-based `roundTo` in legacy density/betweenness helpers | Python built-in `round()` in `metrics_service.py` / `criticality_service.py` | **Subtle Tie Divergence:** Canonical 7-dim risk (`ROUND_HALF_UP`) matches strictly; secondary UI metrics can differ by `1e-4` on exact decimal halves. |

---

## 3. Positioning Relative to Literature Tool Paradigms

Rather than claiming superiority over mature whole-program compilers, TRACEIQ occupies a distinct middle layer in the static-analysis design space:
1. **Versus Single-Language Deep AST/Bytecode Tools (e.g., Soot/WALA/Roslyn):** Deep compiler-IR analyzers offer sounder intra-procedural points-to resolution (`self.agent.method()` chains that TRACEIQ missed in `E2` `Test2`), but require buildable SDKs (`.NET SDK`, `Go`, Maven dependencies) and cannot run client-side in a browser. TRACEIQ trades dynamic/points-to completeness for **zero-build polyglot ZIP analysis** (< 2s on `2,461` TS files) with deterministic cross-language IR projection.
2. **Versus Architecture Recovery Clustering Tools (e.g., Bunch, ACDC, ARC):** Classical SAR clusters files into subsystems; TRACEIQ stops at multi-type typed component/endpoint reconstruction (`CLASS_AND_ROUTE` to polyglot services) paired directly with counterfactual SPOF risk attribution and sequential what-if simulation.
3. **Versus Unweighted Topology Metrics / Centrality Linters:** As demonstrated in `E4`, replacing `in-degree >= 2` or raw PageRank with `G_dep` projection + `COMPONENT_CATEGORY` filtering eliminates artifact traps (`dto`, `types-service`, `demo_pb2`) while catching 1-caller bridge bottlenecks.
