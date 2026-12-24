# TRACEIQ Experimental Design (Stage 3)

**Target System:** TRACEIQ Architecture Intelligence Platform (`main` @ `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`)  
**Timeline Scope:** Two-Day Mentor-Review Research Audit (distinguishing experiments executable live in Stage 4 from multi-week external annotation extensions marked pending)

---

## 1. Refined Research Questions

Because the Stage 2 audit confirmed that the repository currently lacks longitudinal production outage logs or external double-blind annotations, initial research questions are scoped strictly to claims verifiable from static analysis, graph mathematics, and reproducible executions:

- **RQ1 (Multi-Language Static Reconstruction Accuracy & Provenance):** *How accurately and reproducibly does TRACEIQ extract architectural components, typed directed dependencies, and file/line evidence across multi-language source repositories without executing target code?*
- **RQ2 (Graph-Theoretic Criticality & Counterfactual SPOF Effectiveness):** *How does counterfactual path-removal SPOF detection (`G_dep \ {v}`) combined with operational role filtering (`componentClassifier`) compare against naive degree and centrality baselines in identifying architectural bottlenecks and eliminating non-runtime false positives?*
- **RQ3 (Counterfactual Change Simulation & Cross-Engine Reproducibility):** *To what extent do sequential in-memory architecture mutations (`M_0 -> M_n`) preserve model immutability, achieve exact Python–TypeScript numerical parity (`ROUND_HALF_UP`), isolate caller-contract breakage from canonical structural risk, and scale across repository sizes?*

---

## 2. Four-Experiment Execution Plan (`E1`–`E4`)

### Experiment `E1`: Cross-Engine Verification, Unit Regressions & Parity Audit
- **Purpose:** Independently re-execute all backend (`pytest`), TypeScript engine/UI/reporting suites (`npx tsx`), build/lint checks (`tsc -b && vite build`, `oxlint`), cross-engine parity (`test-cross-engine-parity.ts`), and the Stage 2 `evaluate_accuracy.ts` runner in isolated `%TEMP%\traceiq-live-runtime` after zero modifications to source.
- **Pass Criteria:** Exit code `0`, exact command logs captured, zero skipped unexplained failures, `0` parity mismatches across real and synthetic topologies.

### Experiment `E2`: Source-First Reference Architecture & Baseline Reconstruction Check
- **Purpose:** To avoid circular calibration bias identified in `evaluation/ground_truth/`, evaluate TRACEIQ on:
  1. The 3 existing internal benchmarks (`CurdJavaDemo`, `AI-Customer-Feedback-Analyzer`, `nodejs_microservice`) **labeled transparently as internal baselines**, AND
  2. An **unseen local multi-service archive** (`Test2-main.zip`, 69 files across Python FastAPI/multi-agent orchestrator + TypeScript React frontend) whose actual source files are read directly **before** inspecting TRACEIQ's JSON output to construct a source-first reference model (`v2` prototype with file+line provenance), measuring precision, recall, F1, direction, type, and archive localization rates.
- *(Pending beyond Day 2: Multi-reviewer double-blind annotation of external C#/Go/Java/Python/TS repositories per `TRACEIQ_GROUND_TRUTH_ANNOTATION_PROTOCOL.md`.)*

### Experiment `E3`: Multi-Scale Performance & Memory Scaling Benchmark
- **Purpose:** Measure client static analyzer latency and Node memory (`heapUsed`, `rss`) across **5 repeated warm/cold invocations** on 7 real archives spanning 2 orders of magnitude (`29` to `2,461` files):
  1. `CurdJavaDemo.zip` (`29` files, Java)
  2. `nodejs_microservice-master.zip` (`84` files, JS/Node)
  3. `kit-master.zip` (`288` files, Go)
  4. `microservices-demo-main.zip` (`364` files, Polyglot/K8s)
  5. `spring-cloud-alibaba-2025.1.x.zip` (`841` files, Java)
  6. `claude-code-main.zip` (`1,234` files, TS/Python)
  7. `nest-master.zip` (`2,461` files, TS)
- **Metrics Reported:** Mean, median, min, max execution latency (`ms`), files/sec, total lines processed, extracted entities, relationships, unresolved symbol counts, and peak heap delta (`MB`).

### Experiment `E4`: Graph Structural Baselines & Ablation Comparison (RQ2 / RQ3)
- **Purpose:** Compare TRACEIQ's algorithmic pipeline against three controlled quantitative ablations/baselines executed on identical extracted graphs (`CurdJavaDemo`, `microservices-demo`, `startupsense`, plus 7 canonical topologies incl. Diamond, Chain, Reciprocal Pair, Cycle, and Shared Non-Runtime DTO Bottleneck):
  1. **Baseline `B1` (Naive In-Degree Ranking):** Flags highest in-degree nodes without counterfactual path removal or role filtering.
  2. **Baseline `B2` (PageRank-Only Ranking):** Ranks bottlenecks solely by PageRank $\alpha = 0.85$.
  3. **Ablation `A1` (Unfiltered Raw Graph — Pre-Phase-1.2):** Runs SPOF/complexity directly on raw relationships (`EXPOSES`/`CONTAINS` included) without `componentClassifier` gating.
  4. **TRACEIQ Full (`phase2-unified-7dim-v1`):** `GraphProjectionService` ($G_{\text{dep}}$) + `SpofService` counterfactual reachability + `componentClassifier` operational gating + sequential simulator immutability/delta checks.
- **External Qualitative Baseline:** Qualitative matrix comparing TRACEIQ against documented capabilities of SonarQube/ESLint, C4/Structurizr, Dependabot/SBOM, and OpenTelemetry (explicitly labeled qualitative since equivalent multi-language architectural outputs are not directly commensurable without running those external platforms).
