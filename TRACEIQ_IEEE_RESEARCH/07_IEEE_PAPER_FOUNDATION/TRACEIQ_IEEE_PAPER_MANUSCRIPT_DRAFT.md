# TRACEIQ: Semantics-Aware Multi-Language Architecture Reconstruction, Counterfactual Risk Attribution, and Deterministic Change Simulation

**Document Status:** Complete 16-Section IEEE Technical Foundation Manuscript Draft (all empirical claims, formulas, counts, and BibTeX citation keys strictly verified against `HEAD` commit `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`).

---

## 1. Title & Author Metadata Block

- **Title:** *TRACEIQ: Semantics-Aware Polyglot Software Architecture Reconstruction with Counterfactual Bottleneck Filtering and Reproducible Change-Risk Simulation*
- **Target Venue:** IEEE International Conference on Software Architecture (ICSA) / IEEE International Conference on Software Maintenance and Evolution (ICSME) — Research or Tool/Empirical Track
- **Author Placeholder:** `[Pranay M. et al., Department of Computer Science & Engineering]`

---

## 2. Structured Abstract

Software architecture reconstruction (SAR) tools routinely extract structural models from codebases, yet two practical failures limit their utility for architectural risk triage: (i) evaluating centrality or cut-vertex bottlenecks on unfiltered dependency graphs conflates non-operational code artifacts (DTOs, route stubs, protobuf definitions, type declarations) with runtime single points of failure (SPOFs), and (ii) existing impact analyzers isolate changed artifact sets without computing reproducible risk trajectories across sequential refactorings. We present **TRACEIQ**, a zero-build polyglot architecture intelligence platform unifying client-side static analyzers across Java/Spring Boot, Python/Celery, TypeScript/JavaScript, C#/ASP.NET Core, and Go with a semantics-aware directed dependency projection ($G_{\text{dep}}$), an auditable seven-dimensional structural risk ledger (`phase2-unified-7dim-v1`), and an additive sequential counterfactual change simulator enforced across dual TypeScript and Python runtimes via a deterministic base-10 `ROUND_HALF_UP` contract. Across `131` backend tests, `11` TypeScript/E2E verification suites (`exit=0`), a `7`-repository scaling benchmark up to `204,838` lines (`1,992.02 ms` mean parse for TypeScript NestJS, peak heap `126.05 MB`), and an unseen source-first benchmark (`Test2-main.zip`: `1.0000` direction accuracy, `0.9231` type accuracy), semantic projection eliminates `+37.5%` to `+433%` artifact SPOF inflation relative to unfiltered graphs and captures low-in-degree bridge services missed by static in-degree and PageRank baselines, while strictly conserving sequential simulation risk deltas ($\sum \Delta R_t = R_n - R_0$). We candidly disclose non-independent existing benchmarks, parser bounds on attribute-chained Python calls, and missing host `.NET`/`Go` compilers as open threats prior to formal benchmark expansion.

---

## 3. Keywords (IEEE Index Terms)

Software Architecture Reconstruction, Static Dependency Analysis, Counterfactual Change Simulation, Single Point of Failure, Structural Risk Attribution, Microservices, Reproducibility.

---

## 4. Introduction & Motivation

Modern microservice and modular monolithic applications combine heterogeneous languages, web frameworks, asynchronous queues, and container manifests \cite{cerny2022microservice,soldani2018pains}. While foundational software architecture reconstruction (SAR) frameworks \cite{ducasse2009software,garcia2013comparative} and microservice static extractors \cite{bushong2021using} recover component graphs without runtime telemetry, engineering teams still struggle to answer two operational questions prior to refactoring: *which runtime nodes represent genuine structural single points of failure*, and *how does an ordered sequence of architectural edits cumulatively raise or lower systemic risk*?

Evaluating graph metrics directly over raw extracted syntax graphs causes systematic distortion. As Azadi et al. \cite{azadi2019architectural} observed across smell detectors, terminology and projection choices strongly alter architectural diagnosis. In practice, raw static graphs mix operational invocation edges with structural containment (`EXPOSES`), schema typing (`HAS_FIELD`, `REFERENCES_TYPE`), and shared utility declarations. Centrality heuristics such as degree or PageRank \cite{brin1998anatomy,zimmermann2008predicting} therefore over-rank DTOs, generated protobuf stubs, and route declarations while overlooking degree-1 transit bridges whose removal disconnects entire workflows. Meanwhile, change impact analysis \cite{arnold1993impact,lehnert2011taxonomy} identifies impacted artifact sets statically without quantifying counterfactual step-by-step risk deltas or decoupling structural improvement from broken-caller contract penalties.

TRACEIQ resolves these gaps within a zero-build polyglot workflow operating directly on repository ZIP archives (`Section 6`) while adhering strictly to explainable, code-grounded traceability \cite{dam2018explainable}.

---

## 5. Related Work & Research Gap Positioning

TRACEIQ intersects four research lines (detailed comparison in `06_LITERATURE_AND_RESEARCH_GAP/`):
1. **Classical & Microservice Architecture Recovery:** Search-based modularization tools such as Bunch \cite{mitchell2006automatic} and comparative SAR studies \cite{garcia2013comparative,lutellier2015comparing,lutellier2018measuring} establish that dependency precision and abstraction alignment govern recovery F1. Microservice-oriented work \cite{bushong2021using,rademacher2020modeling,shatnawi2022leveraging,cerny2022microservice} extracts service endpoints and client calls statically, whereas TRACEIQ extends zero-build recovery across five languages with explicit archive-verified `SourceEvidence` and dual granularity reporting.
2. **Architectural Smells & Structural Graph Metrics:** Arcan \cite{fontana2017arcan} and MSANose \cite{walker2020automated} identify cyclic and hub-like smells, while Chidamber and Kemerer \cite{chidamber1994metrics} and Zimmermann and Nagappan \cite{zimmermann2008predicting} link network centrality (betweenness \cite{brandes2001faster}, degree) to defect proneness. TRACEIQ goes beyond unfiltered hub flags by applying semantic graph projection ($G_{\text{dep}}$) and role-restricted counterfactual path disconnection.
3. **Change Impact Analysis & Graph Counterfactuals:** Classical CIA frameworks \cite{arnold1993impact,lehnert2011taxonomy} compute impact sets, while Prado-Romero et al. \cite{pradoromero2023survey} survey graph counterfactual interventions ($G \to G'$) primarily for ML model explanation. TRACEIQ operationalizes deterministic counterfactual node deletion and ordered structural edits with conserved risk ledgers.
4. **Explainable Software Analytics:** Following Dam et al. \cite{dam2018explainable}, every TRACEIQ risk score decomposes deterministically into seven weighted dimensions anchored to source files and lines.

---

## 6. TRACEIQ System Architecture Overview

TRACEIQ adopts a dual-runtime architecture (`Fig. 1` in `FIGURES_MERMAID.md`):
- **Client-Side Static Analysis & Interactive Decision Layer (TypeScript / React / Web Worker, port `5173`):** Five language-specific static analyzers (`javaMavenAnalyzer.ts`, `pythonAnalyzer.ts`, `typescriptAnalyzer.ts`, `csharpAnalyzer.ts`, `goAnalyzer.ts`) orchestrated by `codebaseAnalyzer.ts` ingest ZIP archives directly in-browser (`zipExtraction.worker.ts`) into a common Intermediate Representation (`V_0, R, SourceEvidence`). The client runs `GraphProjectionService`, `Objective2AnalysisEngine`, `UnifiedRiskEngine`, `ChangeSimulatorEngine`, `ExecutionFlowEngine`, and PDF/DOCX/JSON exporters.
- **FastAPI Objective 2 Verification & Grounded Assistant Backend (Python, port `8001`):** Mirrors graph projection (`graph_projection_service.py`), graph/complexity metrics (`graph_service.py`, `metrics_service.py`, `complexity_service.py`, backed by NetworkX), counterfactual SPOFs (`spof_service.py`), seven-dimension risk (`unified_risk_engine.py`), and sequential simulation (`simulation_service.py`), alongside a secret-redacted SSE AI Copilot endpoint (`assistant/endpoints.py`). Note that server-side archive ingestion (`codebase_service.py`) provides lighter extraction without the five client language analyzers or execution-flow reconstruction.

---

## 7. Multi-Language Static Reconstruction & Evidence Model

Each analyzer emits typed entities (`ComponentType`, normalized via `componentClassifier.ts` into operational vs. non-operational `ComponentCategory`) and typed directed relationships carrying `SourceEvidence` (`file`, `line` positive for code and omitted on manifests without fabricating lines, `snippet`, `method`, `confidence` $\in \{\text{HIGH}, \text{MEDIUM}, \text{LOW}\}$). Notable static precision mechanisms include:
- **Java / Spring Boot:** JLS Phase 1 (strict fixed-arity), Phase 2 (boxing/widening), and Phase 3 (varargs) overload and constructor applicability with array covariance/primitive invariance, plus Spring DI, `@Bean`, JPA, RestTemplate/WebClient/Feign, and Kafka tracing.
- **Python / Celery:** Package isolation, Django/FastAPI/Flask routing, and multi-dispatch same-line `send_task()` / `.apply_async()` / `.delay()` Celery routing separating producer `PUBLISHES` and explicit worker `SUBSCRIBES` edges from false synchronous `CALLS`.
- **C# / ASP.NET Core & Go:** Attribute-route/DI/EF Core scanning and `net/http`/Gin/Echo/GORM/goroutine-channel extraction.

---

## 8. Semantics-Aware Graph Modeling (`G_dep`) & Graph Theory Foundations

Let raw extracted entities be $V_0$ and raw relationship records be $R$. Using `GraphProjectionService`, TRACEIQ partitions $R$ into structural containment/typing edges and operational dependency records:
$$R_{\text{dep}} = \{r \in R \mid \text{upper}(r.\text{type}) \in \{\text{CALLS}, \text{USES}, \text{DEPENDS\_ON}, \text{CONNECTS\_TO}, \text{QUERIES}, \text{LOADS}, \text{IMPORTS}, \text{PUBLISHES}, \text{SUBSCRIBES}\}\}$$
Collapsing parallel ordered records onto unique pairs forms the **simple directed dependency projection** $G_{\text{dep}} = (V, E_{\text{dir}})$ and **simple undirected projection** $G_{\text{undir}} = (V, E_{\text{undir}})$ where $E_{\text{undir}} = \{\{u,v\} \mid (u,v) \in E_{\text{dir}} \lor (v,u) \in E_{\text{dir}}\}$. Let $N = |V|$, $E = |E_{\text{dir}}|$, $E_u = |E_{\text{undir}}|$, and $P = \text{WCC}(G_{\text{dep}})$. TRACEIQ enforces unambiguous graph-theoretic definitions across TypeScript and Python:
$$\text{cycle\_rank}(G_{\text{dep}}) = \max(0,\; E_u - N + P), \qquad \overline{d}_{\text{total}} = \text{round\_half\_up}\!\left(\frac{2E}{N}, 2\right), \qquad \overline{d}_{\text{out}} = \text{round\_half\_up}\!\left(\frac{E}{N}, 2\right)$$
Shortest-path Brandes betweenness $C_B^{\text{norm}}(v)$ \cite{brandes2001faster}, damped PageRank ($\alpha = 0.85$) \cite{brin1998anatomy}, Tarjan SCCs \cite{tarjan1972depth}, Johnson elementary circuits \cite{johnson1975finding}, and SCC-condensation dependency depth are computed strictly over $G_{\text{dep}}$.

---

## 9. Operational Single Point of Failure (SPOF) Formulation

To prevent non-operational artifacts (`API_ENDPOINT`, `DATA_MODEL_DTO`, UI modules, utilities) from masquerading as failure bottlenecks, candidate SPOF evaluation is restricted to `OPERATIONAL_COMPONENT_CATEGORIES` ($\text{MICROSERVICE}$, $\text{DATABASE}$, $\text{CACHE}$, $\text{QUEUE}$, $\text{EXTERNAL\_SERVICE}$, $\text{RUNTIME\_SERVICE}$). For each operational node $v$, TRACEIQ constructs counterfactual graph $G_{\text{dep}} \setminus \{v\}$ and evaluates disconnected weakly-connected components and severed upstream-caller-to-downstream-sink reachability, flagging $v \in S_{\text{op}}$ whenever structural disconnection impacts operational dependents rather than relying on raw degree thresholds.

---

## 10. Unified Seven-Dimensional Structural Risk Ledger (`phase2-unified-7dim-v1`)

Under weights $w = (16, 16, 20, 16, 8, 10, 14)$ ($\sum_{k=1}^7 w_k = 100$) across Coupling ($d_1$), Criticality Concentration ($d_2$), SPOF Articulation ($d_3$), Cyclic Dependencies ($d_4$, union of Tarjan SCCs with $|SCC| \ge 2$ or self-loops and enumerated circuits), External Exposure ($d_5$), Depth & Propagation ($d_6$), and Broken/Fragile Dependencies ($d_7$), normalized dimension intensities $d_k \in [0, 1]$ aggregate via a shared decimal `ROUND_HALF_UP` contract ($0.125 \to 0.13$, eliminating IEEE-754 floating-point ties-to-even drift between Python `round()` and JavaScript `Math.round`):
$$W_k = \text{round\_half\_up}(d_k \cdot w_k,\; 2), \qquad R(G_{\text{dep}}) = \text{round\_half\_up}\!\left(\sum_{k=1}^{7} W_k,\; 1\right) \in [0, 100]$$
Risk bands map deterministically (`CRITICAL >= 70.0`, `HIGH >= 50.0`, `MEDIUM >= 25.0`, `LOW < 25.0`). Incomplete graphs (`UNAVAILABLE`) default deterministically to $R = 10.5$ ($d_7 = 0.75$) rather than hiding missing evidence behind zero risk.

---

## 11. Sequential Counterfactual Change Simulation (`modeled_risk_ledger`)

Given baseline state $M_0$ and an ordered mutation sequence $(m_1, \dots, m_k)$ (`add_component`, `remove_component`, `add_dependency`, `remove_dependency`), `SimulationService` / `ChangeSimulatorEngine` deep-clones $M_0$ (`inputImmutable = true`) and evaluates $M_t = m_t(M_{t-1})$ sequentially using full $G_{\text{dep}}$ recomputation and `phase2-unified-7dim-v1` scoring:
$$\Delta R_t = \text{round\_half\_up}(R(M_t) - R(M_{t-1}),\; 1), \qquad \sum_{t=1}^{k} \Delta R_t = \text{round\_half\_up}(R(M_k) - R(M_0),\; 1)$$
Separately from canonical structural risk $R(M_k)$, any active caller contracts orphaned by component deletion ($c_b = |\text{broken\_dependencies}|$) trigger a bounded **Caller-Breakage Exposure** overlay:
$$\text{exposure\_adjusted} = \text{round\_half\_up}\!\Big(\max\!\big(R(M_k),\; \min(100.0,\; \text{round\_half\_up}(R(M_0) + \min(25.0,\; 8.0 \cdot c_b),\; 1))\big),\; 1\Big)$$
This preserves ledger additivity while alerting architects to short-term API/caller breakage during decomposition.

---

## 12. Experimental Methodology & Evaluation Protocol (`E1`–`E4`)

All live experiments ran cleanly on `HEAD` `17f5e64` inside `%TEMP%\traceiq-live-runtime` (Windows 11 Build `26300`, Intel Core i5-1335U, `15.69 GB` RAM, Node `v26.7.0`, Python `3.13.15`) against three research questions:
- **RQ1 (Reconstruction Accuracy, Negative Controls & Evidence Provenance — `E1`, `E2`):** Executed `evaluate_accuracy.ts` (`CurdJavaDemo`, `AI-Customer-Feedback-Analyzer`, `nodejs_microservice`, `8/8` negative controls, `8/8` evaluator invariants) plus an unseen source-first benchmark on `Test2-main.zip` (`69` files, `8,152` lines; `25` GT components, `24` rels) alongside `131` backend pytest tests and `11` TSX verification suites.
- **RQ2 (Semantic Projection, Baselines & Simulation — `E4`):** Compared `TRACEIQ` against static In-Degree $\ge 2$ (`B1`), PageRank High (`B2`), and Unfiltered Raw-Graph Ablation (`A1`) across `BridgeAndArtifactTrap`, `CurdJavaDemo`, `microservices-demo`, and `startupsense`, plus a 3-step sequential simulation on `CurdJavaDemo`.
- **RQ3 (Multi-Scale Runtime & Memory Scaling — `E3`):** Executed `5` independent cold trials per repository across `7` real archives spanning `29` to `2,461` files (`1,178` to `204,838` LOC).

---

## 13. Empirical Results & Comparative Analysis

- **E1 Verification & Parity:** All `131` pytest assertions, `tsc -b`, `vite build` (`2,256` modules), `oxlint`, and all `11` TSX suites exited `0`, confirming exact TS/Python parity across baseline repos, `10` simulation scenarios (`15.4/15.4`, `1.1/1.1`), `0.125 -> 0.13` rounding boundaries, `24/24` JLS overload checks, `10/10` C# & `10/10` Go checks (with live Chromium uploads), `8/8` negative controls, and `100%` (`124/124`) archive file existence in evidence grounding.
- **E1 & E2 Accuracy & Granularity Sensitivity (`Fig. 1`, `Table 1`):** `CurdJavaDemo` (`CLASS_AND_ROUTE`) achieved `1.0000` Strict Entity F1 and `0.9167` Pair F1. On `nodejs_microservice` (`MACRO_SERVICE_AND_INFRA`), Alias Recall reached `1.0000` and Coarse-Core Pair Precision reached `0.9167`, while raw Pair Precision dropped to `0.1122` solely from extracting `50` finer-grained Express routes/Mongoose schemas omitted in the 7-node macro GT. On unseen `Test2-main.zip` (`179.44 ms`), TRACEIQ obtained `0.8400` Entity Recall (`21/25`), `0.5753` Entity F1, `1.0000` Direction Accuracy (`13/13`), and `0.9231` Type Accuracy (`12/13`), revealing slug-naming mismatch on `3` external APIs (`-ext` suffix), `27` helper-file over-segmentations, and `11` missed `self.agent.method()` attribute-chained edges in `app/graph.py`.
- **E3 Scaling (`Fig. 2`, `Table 3`):** `nestjs` (`2,461` files, `204,838` LOC, `1,315` entities) parsed in `1,992.02 ms` mean (`SD=143.28 ms`, graph `779.54 ms`, peak heap `126.05 MB`). Conversely, `spring-cloud-alibaba` (`841` files, `72,829` LOC, `1,957` raw edges) averaged `7,846.31 ms` (`SD=1,635.59 ms`), proving extraction latency is governed by AST/overload/POM resolution depth rather than raw LOC alone.
- **E4 Baselines, Ablation & Simulation (`Fig. 3`, `Fig. 4`, `Table 4`, `Table 5`):** `A1` over-flagged SPOFs by `+37.5%` to `+433%` (`startupsense`: `16` vs `3`, risk `37.7` vs `25.0`; `microservices-demo`: `11` vs `8`, risk `46.7` vs `33.6`). `B1` (`In-Degree >= 2`) missed `bridge`/`core`, missed both `CurdJavaDemo` bottlenecks (`0` detected), and missed `4/8` transit services on `microservices-demo`, while `B2` (`PageRank`) flagged protobuf/logger/types artifacts exclusively on `microservices-demo` and `startupsense`. In `CurdJavaDemo` simulation, `R_0 = 16.6 -> 16.0 -> 18.0 -> 11.2 = R_3` conserved `netDelta = sumStepDeltas = -5.4` (`inputImmutable = true`) while isolating `brokenDepsCount = 1` into `callerBreakageAdjusted = 24.6`.

---

## 14. Threats to Validity & Methodological Limitations

1. **Ground-Truth Independence & Sample Size (`n=4`):** The three `E1` benchmarks are explicitly marked `NOT_INDEPENDENT`; only `Test2-main` (`E2`) was annotated source-first. Independent dual-reviewer ground truths with inter-rater Cohen's $\kappa$ across enterprise C#/Go/Java repositories remain pending pre-submission work.
2. **Heuristic Parsers & Host Compiler Availability:** Lexical/structural scanning misses complex attribute chains (`self.agent.search()` in `E2`) and lacks whole-program points-to soundness. Native `.NET` and `Go` compilers were unavailable on the Windows evaluation host.
3. **Client-Server Parity Asymmetry & Heuristic Risk Weights:** Python backend `CodebaseService` omits the client TS deep analyzers; secondary density/PageRank helpers still use 4-decimal ties-to-even `round()` rather than `round_half_up`; and `phase2-unified-7dim-v1` weights (`16/16/20/16/8/10/14`) require longitudinal outage-correlation calibration.

---

## 15. Conclusion & Future Pre-Submission Work

TRACEIQ establishes that coupling semantic graph projection ($G_{\text{dep}}$) and operational role filtering with a dual-runtime `ROUND_HALF_UP` risk and counterfactual simulation contract prevents structural artifact false positives, preserves ledger conservation across multi-step what-if edits, and scales reliably under `130 MB` heap up to `204k` LOC. Before formal IEEE submission, future work will complete dual-annotator ground truthing (`spring-petclinic`, `full-stack-fastapi-template`, `eShopOnWeb`, measuring $\kappa$), add attribute-type propagation in Python, run compiler-oracle cross-validation for C# and Go, and test empirical risk-weight correlation against historical defect and churn datasets.

---

## 16. Verified Bibliography Mapping

All citation keys in this manuscript resolve 1-to-1 to verified DOI entries in [TRACEIQ_VERIFIED_REFERENCES.bib](../08_REFERENCES/TRACEIQ_VERIFIED_REFERENCES.bib).
