# TRACEIQ — Threats to Validity & Methodological Limitations

**Purpose:** Document every identified threat to Construct, Internal, External, and Conclusion validity in TRACEIQ's design and `E1`–`E4` empirical evaluation, stated transparently for IEEE peer review.

---

## 1. Construct Validity

1. **Non-Independent Existing Benchmarks (`E1`):** `CurdJavaDemo`, `AI-Customer-Feedback-Analyzer`, and `nodejs_microservice` ground truths under `evaluation/ground_truth/*.json` are explicitly tagged `NOT_INDEPENDENT` (`benchmarkVersion: phase7-set-based-ir-v1`). Using them to validate generalized precision/recall without disclosure would represent severe confirmation bias. We mitigate this partially via `E2` (`Test2-main.zip`), built source-first without analyzer-specific tuning, while flagging independent dual-annotator ground truth with inter-rater agreement ($\kappa$) as mandatory pre-submission work.
2. **Granularity-Tier Mismatch Confounding Set-Based Precision:** `nodejs_microservice` GT models `7` macro containers while TRACEIQ emits `57` route/schema/service nodes, driving Alias Pair Precision to `0.1122` despite `1.0000` recall and `0.9167` coarse-core precision (`residualUngroundedCount = 0`). Standard IR metrics penalize unannotated finer-grained entities identically to hallucinations unless reported per granularity tier.
3. **Composite Risk Score Calibration (`phase2-unified-7dim-v1`):** The seven dimension weights (`16, 16, 20, 16, 8, 10, 14` across Coupling, Criticality, SPOF, Cycles, External Exposure, Depth, and Fragility, bounded `+/-2.10` pts sensitivity under `+/-20%` weight perturbation in `E1`) represent engineering-principled heuristics rather than empirically fitted parameters trained against production outage logs or incident postmortems.
4. **Ordinal Confidence Without Probability Calibration:** `HIGH` / `MEDIUM` / `LOW` tags reflect deterministic heuristic matching tiers rather than calibrated posterior probabilities (`confidenceCalibration.measurable = false` in `E1`).

---

## 2. Internal Validity

1. **Heuristic Static Parsers vs. Full Type/Points-To Resolution:** Aside from the JLS Phase 1–3 overload resolver in `javaMavenAnalyzer.ts` (`24/24` synthetic checks), the Python, TypeScript, C#, and Go extractors rely on lexical/structural pattern scanners rather than full compiler-backed ASTs. As proven in `E2` (`Test2`), attribute-chained calls (`self.flight_agent.search(...)`) yield false negatives (`11` missed edges), and dynamic reflection/metaprogramming remains out of reach.
2. **Absence of `.NET` and `Go` Compilers on Evaluation Host:** While Java overload resolution was cross-checked conceptually against `javac` behavior in Phase 8A tests, host verification lacked native `dotnet` and `go` toolchains, preventing compiler-oracle cross-validation on C# and Go resolution edges.
3. **Client-Server Capability Asymmetry:** `codebase_service.py` / `dependency_extractor.py` on the Python backend do not replicate TS's C#/Go/execution-flow analyzers, and `classifier_service.py` lacks TS's `dbcontext`, `middleware`, `gin`, and `gorm` markers. Live experiments `E2`–`E4` therefore exercised the canonical TS static analysis pipeline coupled with verified Python/TS risk parity.
4. **Minor Secondary Rounding Divergence:** Canonical 7-dim scores and degree metrics (`ROUND_HALF_UP`) match strictly across TS and Python (`E1`), but secondary metrics in `metrics_service.py` / `criticality_service.py` (`density`, `betweenness`, `pagerank`, legacy `Crit`) use `.4f`/`.3f` ties-to-even vs JS `Math.round` ties-away-from-zero.

---

## 3. External Validity

1. **Sample Size for End-to-End Reconstruction Accuracy (`n = 4`):** Full entity/relationship/evidence accuracy was measured on `4` repositories (`CurdJavaDemo`, `AI-Customer-Feedback-Analyzer`, `nodejs_microservice`, `Test2-main`), none exceeding `100` source files. While `E3` (`n = 7` up to `2,461` files) proves runtime scaling and topology extraction on `nestjs`, `spring-cloud-alibaba`, `claude-code`, and `go-kit`, ground-truth accuracy F1 on C#, Go, and enterprise multi-module repositories (`> 500` files) has not yet been measured against independent multi-reviewer labels.
2. **Absence of Longitudinal Runtime Validation:** TRACEIQ scores structural risk statically (`R in [0, 100]`) and simulates counterfactual edits deterministically; predictive validity against historical bug density, change-proneness, MTTR, or production incidents remains unverified.

---

## 4. Conclusion Validity & Mitigation Roadmap

- **Current Claim Boundary:** Empirical evidence rigorously supports claims of (a) sub-10s multi-language client-side structural extraction up to `204k` LOC / `126 MB` heap, (b) deterministic cross-engine TS/Python numerical parity on canonical risk and degree metrics, (c) `100%` file-archived provenance grounding (`E1`), and (d) suppression of non-operational topological SPOF false positives relative to degree/PageRank baselines (`E4`).
- **Required Pre-Submission Upgrades:** Independent dual-reviewer ground-truth annotation (with Cohen's $\kappa$) on shortlisted C#/Go/Java/Python systems (`spring-petclinic`, `full-stack-fastapi-template`, `eShopOnWeb`), compiler-oracle cross-checks on Linux/Windows SDKs, and correlation against issue/commit churn metrics.
