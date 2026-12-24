# TRACEIQ — Literature Research Gap Analysis

**Objective:** Synthesize cross-cutting structural, algorithmic, and empirical gaps across the 23 verified scholarly references (`08_REFERENCES/TRACEIQ_VERIFIED_REFERENCES.bib`), and establish precise, honest boundaries around what TRACEIQ does — and does **not** — claim to innovate.

---

## 1. Cross-Cutting Literature Gap Comparison Matrix

| Research / Capability Criterion | Classical SAR (`ducasse2009software`, `mitchell2006automatic`, `garcia2013comparative`, `lutellier2018measuring`) | Microservice Static SAR & Smells (`bushong2021using`, `cerny2022microservice`, `rademacher2020modeling`, `walker2020automated`, `fontana2017arcan`, `azadi2019architectural`) | Network Metrics & CIA (`zimmermann2008predicting`, `arnold1993impact`, `lehnert2011taxonomy`) | Explainable SE & Graph Counterfactuals (`dam2018explainable`, `pradoromero2023survey`) | **TRACEIQ** |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Zero-Build Polyglot Code Extraction** | Typically single-language or compiler-frontend bound (C/C++/Java) | Often Java/Spring-centric or MDE-driven (`rademacher2020modeling`) | Language-agnostic binary or change-set graphs | Domain-agnostic or GNN-focused | **5 client-side analyzers** (Java/Spring, Python/Celery, TS/JS, C#/.NET, Go) + K8s/Compose over ZIP |
| **Structural vs. Operational Projection Separation (`G_dep`)** | Rarely distinguishes schema/DTO imports from runtime coupling | Separates smells (`fontana2017arcan`), varies in taxonomy (`azadi2019architectural`) | Uses raw unweighted or call dependency graphs | Theoretical perturbation spaces | **Explicit semantic projection (`G_dep`)** stripping `CONTAINS`/`EXPOSES`/`USES` + role categorization (`E4`) |
| **Counterfactual Path-Severance SPOFs** | Not addressed | Centrality/hub smells without reachability cut analysis | Degree/betweenness predictors without articulation suppression | Formulated for GNN explanations (`pradoromero2023survey`) | **Exact node-deletion reachability delta** scoped strictly to `OPERATIONAL_COMPONENT_CATEGORIES` |
| **Deterministic Unified Risk Attribution** | Modularization quality (MQ) | Categorical smell flags (`walker2020automated`) | Defect-prediction regression models | Post-hoc black-box feature attribution | **Auditable 7-dimension linear ledger** (`phase2-unified-7dim-v1`) with `ROUND_HALF_UP` TS/Python parity |
| **Sequential Counterfactual What-If Ledger** | Static snapshot recovery | Static snapshot smells | Static impact set (`arnold1993impact`) | Single-step minimal perturbation | **Ordered immutable mutation chains** ($M_0 \to \dots \to M_k$) with additive ledger conservation + separated caller breakage |
| **Archive-Verified Evidence Provenance** | Line tracking varies by parser | Code-level AST citations in Spring analyzers | Often file/binary granularity | Core principle (`dam2018explainable`), rarely enforced on IR edges | **`SourceEvidence` per entity/edge** (`100%` archive file existence verified in `E1`) |

---

## 2. Three Primary Research Gaps Addressed

### Gap G1: Semantic Pollution in Unfiltered Architectural Risk & SPOF Graphs
Microservice smell detectors (`walker2020automated`, `fontana2017arcan`) and network-metric predictors (`zimmermann2008predicting`) flag hubs or cyclic clusters directly on dependency graphs, while Azadi et al. (`azadi2019architectural`) document widespread metric definition drift across tools. In polyglot repositories containing REST route objects, DTO schemas, generated protobuf stubs (`demo_pb2`), and type definitions (`types-service`), evaluating topological centrality or cut-vertex importance directly on the raw union graph conflates **high schema reuse** with **operational fragility**. Our `E4` experiment demonstrates that unfiltered graph projection inflates SPOF counts by `+37.5%` to `+433%` and misses low-in-degree bridge services caught only when combining semantic edge filtering (`G_dep`) with counterfactual reachability disconnection.

### Gap G2: Disconnect Between Static Reconstruction, Impact Analysis, and Reproducible Quantitative Attribution
Software architecture reconstruction (`ducasse2009software`, `bushong2021using`, `cerny2022microservice`) typically terminates in visual component graphs or smell lists, whereas change impact analysis (`arnold1993impact`, `lehnert2011taxonomy`) computes affected sets without quantifying structural risk trajectories across ordered refactorings. Conversely, explainable SE (`dam2018explainable`) calls for practitioner-verifiable rationale tied to code artifacts, and graph counterfactual work (`pradoromero2023survey`) largely remains within ML/GNN surrogate explanations. TRACEIQ bridges these three lines via deterministic counterfactual removal on `G_dep` coupled to an immutable sequential risk-attribution ledger (`R_t = R_{t-1} + \Delta_t`) that preserves exact `Decimal ROUND_HALF_UP` reproducibility between browser (TypeScript) and server (Python).

### Gap G3: Lack of Dual-Tier, Provenance-Aware SAR Evaluation Across Polyglot Benchmarks
Prior SAR benchmarks (`garcia2013comparative`, `lutellier2018measuring`) highlight sensitivity to dependency precision and ground-truth granularity. Coarse service-level ground truths (`nodejs_microservice` with 7 macro nodes) falsely penalize fine-grained AST extractors (`0.1228` entity precision despite `1.0000` recall and `0.9167` coarse-core precision in `E1`), while failing to record archive-verified line provenance. Explicit granularity-tier reporting paired with set-based unique pair/triple deduplication isolates true extraction misses (`self.agent.method()` attribute chaining in `E2`) from abstraction mismatch.

---

## 3. Explicit Non-First-Claim Boundaries (Intellectual Honesty)

To maintain strict IEEE peer-review rigor, this work explicitly **does not claim**:
1. Novel graph-theoretic algorithms — Brandes betweenness (`brandes2001faster`), PageRank (`brin1998anatomy`), Tarjan SCCs (`tarjan1972depth`), and Johnson elementary circuits (`johnson1975finding`) are standard algorithms adapted to software dependency graphs.
2. First-ever microservice static extraction or OO coupling metrics — static extraction builds upon insights articulated by `bushong2021using`, `cerny2022microservice`, and `chidamber1994metrics`.
3. Empirical outage prediction — the `phase2-unified-7dim-v1` weights (`16/16/20/16/8/10/14`) are transparent heuristic weights bounded by `+/-20%` sensitivity (`+/-2.10` points in `E1`), not regressions fitted on longitudinal failure logs.
4. Sound whole-program compiler points-to analysis — client-side regex/structural parsing intentionally trades full intra-procedural dataflow completeness (such as Python attribute chains observed in `E2`) for zero-build multi-language speed and client execution.
