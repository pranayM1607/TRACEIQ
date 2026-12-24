# TRACEIQ — Empirical Results Analysis (`E1`–`E4`)

**Objective:** Synthesize empirical results across `E1` (verification suites & existing benchmarks), `E2` (unseen source-first evaluation), `E3` (multi-scale 5-trial scaling), and `E4` (baselines, ablation, and sequential counterfactual simulation), citing only observed outputs recorded in `04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/`.

**Visualizations & Publication Tables:**
- Tables: [table1_reconstruction_accuracy.md](TRACEIQ_PUBLICATION_TABLES/table1_reconstruction_accuracy.md), [table2_evidence_provenance.md](TRACEIQ_PUBLICATION_TABLES/table2_evidence_provenance.md), [table3_scaling_benchmark.md](TRACEIQ_PUBLICATION_TABLES/table3_scaling_benchmark.md), [table4_baselines_ablation.md](TRACEIQ_PUBLICATION_TABLES/table4_baselines_ablation.md), [table5_simulation_trajectory.md](TRACEIQ_PUBLICATION_TABLES/table5_simulation_trajectory.md).
- Figures: [fig1_reconstruction_accuracy.svg](TRACEIQ_PUBLICATION_FIGURES/fig1_reconstruction_accuracy.svg), [fig2_scaling_benchmark.svg](TRACEIQ_PUBLICATION_FIGURES/fig2_scaling_benchmark.svg), [fig3_spof_risk_ablation.svg](TRACEIQ_PUBLICATION_FIGURES/fig3_spof_risk_ablation.svg), [fig4_simulation_trajectory.svg](TRACEIQ_PUBLICATION_FIGURES/fig4_simulation_trajectory.svg).

---

## 1. RQ1 — Reconstruction Precision, Recall, Granularity Effects & Evidence Grounding

### 1.1 Regression, Parity & Semantic Invariant Verification (`E1`)

All `131` FastAPI backend pytest assertions (`0` failed, `13` third-party warnings), `tsc -b`, `vite build` (`2,256` modules), `oxlint` (`0` errors/warnings), and all `11` TypeScript verification suites exited `0`. Crucially:
- **Negative & Boundary Controls (`8/8` `NEG`, `8/8` `EVAL`):** TRACEIQ demonstrated `0` false cross-package collisions (`NEG-01`), `0` non-source artifact entities from `README`/`.png`/`.json` files (`NEG-02`), `0` false edges from comments/string literals (`NEG-03`, `NEG-04`), and proper isolation of unimported packages (`NEG-06`, `NEG-07`).
- **Cross-Language Deep AST/Static Coverage:** JLS Phase 1–3 Java overload/varargs resolution (`24/24`), Spring Boot DI/JPA/HTTP/Kafka (`9/9`), Celery multi-dispatch parsing (`B-20..B-23`), C#/ASP.NET Core (`10/10`), and Go/Gin/Echo/GORM (`10/10`) all executed cleanly without regressions, including live Chromium upload E2E runs for C# and Go.

### 1.2 Why Precision Diverges Across Granularity Tiers (`E1` & `E2`)

Examining [table1_reconstruction_accuracy.md](TRACEIQ_PUBLICATION_TABLES/table1_reconstruction_accuracy.md) and [fig1_reconstruction_accuracy.svg](TRACEIQ_PUBLICATION_FIGURES/fig1_reconstruction_accuracy.svg) reveals high recall alongside sharp precision sensitivity to **abstraction-tier mismatch**:
1. **Aligned Granularity (`CurdJavaDemo`, `CLASS_AND_ROUTE`):** Strict Entity `F1 = 1.0000` (`13/13`), Alias Pair `F1 = 0.9167` (`P=0.8462, R=1.0000`), Direction `1.0000`, Type `1.0000`. Two extra pairs (`studentrepo=>student`, `studentcontroller=>student`) reflect `REFERENCES_TYPE`/`USES` edges emitted alongside typed method calls (`Typed F1 = 0.7586`).
2. **Coarse-Grained Infrastructure Ground Truth (`nodejs_microservice`, `MACRO_SERVICE_AND_INFRA`):** Strict Entity Precision drops to `0.1053` (Alias `0.1228`) even though Alias Recall reaches `1.0000` (`7/7` GT macro nodes recovered) and Coarse-Core Pair Precision is `0.9167` (`residualUngroundedCount = 0`). The `50` unmatched entities (`25 RUNTIME_SERVICE`, `19 API_ENDPOINT`, `6 DATA_MODEL_DTO`) are genuine Express controllers, routes, and Mongoose schemas absent from the 7-node macro GT.
3. **Unseen Source-First Benchmark (`Test2-main.zip`, `E2`):** Without any benchmark-specific aliases, TRACEIQ achieved Entity Recall `0.8400` (`21/25`), Entity Precision `0.4375`, Pair Recall `0.5417`, Pair Precision `0.1383`, Direction Accuracy `1.0000` (`13/13`), and Type Accuracy `0.9231` (`12/13`). Error decomposition isolated three non-fabricated causes:
   - *Slug mismatch (`3/4` missed entities):* External APIs (`flight-api`, `hotel-api`, `google-gemini-api`) were extracted without the GT `-ext` suffix.
   - *Module-level over-segmentation (`27` FP entities / `81` FP pairs):* Helper/model files (`app/__init__.py`, `app/models/requests.py`, React UI files) were promoted to component nodes.
   - *Attribute-chained Python calls (`11` FN pairs):* Calls via `self.flight_agent.search(...)` in `app/graph.py` were not statically resolved to the agent entity because Python analyzer tracking focuses on direct imports/aliases rather than instance-attribute type propagation.

### 1.3 Source-Evidence Grounding (`E1`)

Across `CurdJavaDemo` (`18` rels), `AI-Customer-Feedback-Analyzer` (`2` rels), and `nodejs_microservice` (`104` rels), `124/124` (`100%`) extracted relationships resolve to real files verified in the ZIP archive (`fileExistsInArchiveRate = 1.0000`), with `117/124` carrying positive source-code line citations and `7/124` accurately omitting line numbers on manifest/dataset artifacts rather than fabricating lines (`sourceCodeMissingLineCount = 0`).

---

## 2. RQ3 — Multi-Scale Performance & Memory Scaling (`E3`)

Evaluating `7` real open-source repositories spanning `29` to `2,461` files (`1,178` to `204,838` lines) over `5` cold trials ([table3_scaling_benchmark.md](TRACEIQ_PUBLICATION_TABLES/table3_scaling_benchmark.md), [fig2_scaling_benchmark.svg](TRACEIQ_PUBLICATION_FIGURES/fig2_scaling_benchmark.svg)) demonstrates a strong **language-depth effect** rather than pure LOC proportionality:
- **Linear-Like Fast Regex/Import Scanning (TypeScript / JS / Go):** `nestjs` (`2,461` files, `204,838` LOC, `1,315` entities) parsed in `1,992.02 ms` mean (`SD = 143.28 ms`), while `claude-code` (`1,234` files, `85,704` LOC) took `2,239.99 ms` (`SD = 99.60 ms`) and `go-kit` (`288` files) took `169.98 ms`.
- **Deep Cross-File AST / Overload / POM Resolution (Java):** `spring-cloud-alibaba` (`841` files, `72,829` LOC, `564` entities, `1,957` raw relationships) averaged `7,846.31 ms` (`median = 8,651.60 ms`, `SD = 1,635.59 ms`) — nearly **4x slower** than `nestjs` despite containing roughly one-third the LOC — because `javaMavenAnalyzer.ts` performs multi-pass symbol-table overload applicability, POM inheritance, and Spring bean wiring across files.
- **Objective 2 Graph Analysis Overhead & Memory Bounds:** Even on `nestjs` (`1,315` nodes, `704` projected edges, `cycleRank = 111`), counterfactual SPOF, betweenness, PageRank, and 7-dimension risk evaluation completed in `779.54 ms` mean, and peak Node heap remained bounded at `126.05 MB` (`< 130 MB` across all 7 repositories).

---

## 3. RQ2 — Semantic Graph Filtering & Counterfactual Simulation (`E4`)

### 3.1 Semantic Projection Impact on Risk & SPOF Precision

Comparing `TRACEIQ` against unfiltered ablation `A1` ([table4_baselines_ablation.md](TRACEIQ_PUBLICATION_TABLES/table4_baselines_ablation.md)):
- Across all four evaluated systems, structural edge filtering (`G_dep`) reduced noisy edges (`BridgeAndArtifactTrap`: `10 -> 6`; `CurdJavaDemo`: `13 -> 4`; `startupsense`: `47 -> 27`) and excluded non-operational nodes (`DTOs`, REST endpoint stubs, protobuf/logger utilities, UI components) from counterfactual articulation/disconnect tests.
- Consequently, unfiltered `A1` over-reported SPOFs by `+50%` on `CurdJavaDemo` (`3` vs `2`), `+37.5%` on `microservices-demo` (`11` vs `8`), `+100%` on `BridgeAndArtifactTrap` (`4` vs `2`), and `+433%` on `startupsense` (`16` vs `3`, flagging all `9` API route endpoints and `4` frontend/type modules), inflating composite risk scores by `+4.4` to `+12.7` points (`25.0 -> 37.7` on `startupsense`; `33.6 -> 46.7` on `microservices-demo`).

### 3.2 Sequential Simulation Invariants

On `CurdJavaDemo` (`3` steps: Add Component `-0.6`, Add Dependency `+2.0`, Remove Component `-6.8`; [fig4_simulation_trajectory.svg](TRACEIQ_PUBLICATION_FIGURES/fig4_simulation_trajectory.svg)):
- Baseline state immutability held (`inputImmutable = true`).
- Cumulative canonical trajectory moved monotonically with step recomputation (`16.6 -> 16.0 -> 18.0 -> 11.2`), strictly conserving the additive risk ledger (`sumStepDeltas = -5.4 === netDelta = 11.2 - 16.6`).
- Removing a component broke `1` incoming caller contract (`brokenDepsCount = 1`), triggering the isolated `callerBreakageAdjusted = 24.6` exposure warning without corrupting canonical structural risk reduction (`11.2`).
