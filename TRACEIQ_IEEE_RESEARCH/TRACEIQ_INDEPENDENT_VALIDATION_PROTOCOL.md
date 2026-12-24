# TRACEIQ — Independent Validation Protocol

**Document Version:** 1.0  
**Baseline Commit:** `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3` (`main`)  
**Scope:** Independent multi-language architecture reconstruction validation, structural risk sensitivity, counterfactual SPOF/simulation verification, and native compiler/AST cross-checking.

---

## 1. Purpose and Separation from Legacy Self-Authored Benchmarks

Legacy ground-truth files stored under `evaluation/ground_truth/` (`CurdJavaDemo.json`, `AI-Customer-Feedback-Analyzer.json`, `nodejs_microservice.json`) carry an explicit independence caveat: they were authored internally and aligned alongside early development runs (`groundTruthIndependenceStatus: "NOT_INDEPENDENT"`). Therefore, IEEE-grade evaluation separates all validation benchmarks into three strict provenance tiers:

1. **`SOURCE_FIRST_SINGLE_REVIEWER` (Held-Out Blinded Protocol Executed Here):** Reference architectures constructed strictly by inspecting raw archive source files and manifests **before** running `analyzeCodebaseZip()`, without inspecting or tailoring to TRACEIQ's extracted graph, slug conventions, or confidence tags. Evaluated on held-out Python (`Test2-main`, `RAG-Research-Assistant-main`) and TypeScript (`startupsense-main`).
2. **`NOT_INDEPENDENT` (Legacy Internal Benchmarks Retained for Regression Tracking Only):** `CurdJavaDemo` (Java / Spring Boot), `AI-Customer-Feedback-Analyzer` (Python / Streamlit), and `nodejs_microservice` (JavaScript / Express), reported in an isolated section rather than mixed into unseen claims.
3. **`SYNTHETIC_INTERNAL_FIXTURE` / `REAL_OSS_NO_GROUND_TRUTH_YET`:** `tests/fixtures/csharp/TraceIQCSharpDemo` and `tests/fixtures/go/TraceIQGoDemo` verify feature parsing coverage deterministically, while `kit-master.zip` (`go-kit`, 288 files / 30,252 LOC) provides structural scalability checks. Neither represents external ground-truth accuracy until dual-annotator real-repository references are completed.

*(Multi-reviewer external human annotation — required to compute inter-annotator Cohen's $\kappa$ across all five target languages — remains **PENDING_EXTERNAL_HUMAN_ANNOTATION**.)*

---

## 2. Blinding and Pre-Registration Rules

Every candidate repository evaluated under independent validation must satisfy four strict rules:

1. **Zero Output Leakage:** Annotators inspect only raw source code, build manifests (`pom.xml`, `package.json`, `requirements.txt`, `pyproject.toml`, `*.csproj`, `go.mod`), container/infra definitions, and architecture documentation (`README.md`) **prior** to running TRACEIQ extraction.
2. **Locked Immutable Reference Commit:** Ground-truth component and relationship JSON files (`gt-schema-v2-source-first`) are frozen before running the evaluation harness (`scripts/evaluate_accuracy.ts` or standalone evaluation runner). Post-hoc additions to match TRACEIQ outputs or post-hoc entity deletions are prohibited.
3. **Zero Special-Case Corpus Exclusions:** All extracted entities that do not map 1-to-1 to a ground-truth entity count honestly as False Positives ($FP$), including fine-grained module over-segmentation (`API_ENDPOINT`, `SOURCE_MODULE`, duplicate service wrappers, or utility files) and non-executable string-literal false extractions if emitted.
4. **Canonical Parity Mode:** Extracted metrics must come directly from `analyzeCodebaseZip()` / `Objective2AnalysisEngine.analyzeArchitecture()` (`src/engine/`) with zero hardcoded repository overrides.

---

## 3. Repository Selection and Inclusion / Exclusion Criteria

| Criterion | Inclusion Requirement | Exclusion Rule |
| :--- | :--- | :--- |
| **Language Coverage** | Public open-source projects across Java/Spring, Python, TypeScript/JS, C#/ASP.NET Core, and Go | Proprietary closed archives or single-file toy snippets without service boundaries |
| **Build & Dependency Explicitness** | Contains inspectable source files plus explicit build/dependency manifests (`pom.xml`, `package.json`, `requirements.txt`, `*.csproj`, `go.mod`) | Minified bundles lacking source syntax or generated-only binary archives |
| **Architectural Signal** | Contains at least 2 communicating boundaries (HTTP handlers/routes, DI service layers, data stores, external SDK/HTTP clients, or message queues) | Documentation-only repositories (`awesome-*`) or pure algorithm utility libraries with zero service boundaries |
| **Licensing & Redistribution** | Permissive OSI license (`MIT`, `Apache-2.0`, `BSD-3-Clause`) or documented local academic project archive | Restrictive or unclear licensing preventing reproducible open verification |

### Evaluated Language Matrix in This Study

| Language Ecosystem | Evaluated Repositories / Fixtures | Provenance / Independence Tier |
| :--- | :--- | :--- |
| **Java (Spring Boot / Cloud)** | `CurdJavaDemo` (`29` files), `microservices-demo` (polyglot `364` files), `spring-cloud-alibaba` (`841` files) | Legacy `NOT_INDEPENDENT` (`CurdJavaDemo`); scale/sensitivity (`spring-cloud-alibaba`, `microservices-demo`) |
| **Python (FastAPI / Streamlit)** | `Test2-main` (`69` files), `RAG-Research-Assistant-main`, `AI-Customer-Feedback-Analyzer-main` | **Blinded Source-First** (`Test2-main`, `RAG-Research-Assistant-main`); legacy `NOT_INDEPENDENT` (`AI-Customer-Feedback-Analyzer`) |
| **TypeScript / JavaScript** | `startupsense-main` (`27` files), `nodejs_microservice` (`84` files), `nest-master` (`2,461` files) | **Blinded Source-First** (`startupsense-main`); legacy `NOT_INDEPENDENT` (`nodejs_microservice`); scale (`nest-master`) |
| **C# (.NET / ASP.NET Core)** | `TraceIQCSharpDemo` (`15` files) | **`SYNTHETIC_INTERNAL_FIXTURE`** (external C# benchmark pending) |
| **Go (net/http, Gin/Echo, GORM)** | `TraceIQGoDemo` (`9` files), `kit-master` (`go-kit`, `288` files) | **`SYNTHETIC_INTERNAL_FIXTURE`** (`TraceIQGoDemo`); unannotated OSS structural scan (`kit-master`) |

---

## 4. Granularity-Aware Evaluation & Standard IR Matching Protocol

TRACEIQ models architectures across two distinct abstraction granularities defined explicitly during annotation:

- **Tier A — `CONTAINER_AND_INFRA`:** Deployable services, frontends, datastores, message brokers, and external third-party APIs (e.g., `nodejs_microservice`).
- **Tier B — `MODULE_CLASS_AND_BOUNDARY`:** Controllers/handlers, service classes/modules, repositories, REST route endpoints, datastores, and external APIs (e.g., `Test2-main`, `startupsense-main`, `CurdJavaDemo`).

### Matching and Deduplication Rules
1. **Unique Entity Matching (1-to-1 Greedy Deterministic Assignment):** Match extracted entity $e$ to ground-truth entity $g$ via exact normalized `id` / `name` (`strict`), exact `source_file` path equality for internal modules (excluding APIs/external stores to prevent multi-entity collapse), or canonical HTTP verb + parameterized route normalization (`canonicalApiEndpointId` in `src/engine/entityIdentity.ts` normalizing `:id`, `{id}`, `<id>`). **Substring heuristics are strictly forbidden.**
2. **Unique Directed Pair Evaluation (`Pair P/R/F1`):** Deduplicate both ground-truth and extracted relationships to unique directed pairs $(u, v)$ after entity mapping. Duplicate relationship records or parallel types do not inflate $TP_{\text{pair}}$.
3. **Exact Typed Triple Evaluation (`Typed P/R/F1`):** Deduplicate to unique $(u, v, \text{type})$ triples. Both $TP_{\text{pair}}$ and $TP_{\text{typed}}$ are reported separately so relationship-label mismatches (`CALLS` vs `CONNECTS_TO`) remain visible.
4. **Direction Accuracy & Classification Accuracy:**
   - $\text{Direction Accuracy} = \frac{\text{ForwardMatched}}{\text{ForwardMatched} + \text{ReversedOnlyMatched}}$
   - $\text{Component Classification Accuracy} = \frac{\text{CategoryMatchedEntities}}{|\text{MatchedEntities}|}$ across `RUNTIME_SERVICE`, `UI_COMPONENT`, `API_ENDPOINT`, `DATASTORE`, `EXTERNAL_SYSTEM`, and `SOURCE_MODULE`.
5. **Source-Evidence Verification:** Verify on all extracted relationships that (a) `sourceEvidence.file` resolves to a real path inside the ZIP archive and (b) source-code relationships carry positive 1-indexed line citations ($\text{line} > 0$).

---

## 5. Risk Sensitivity, Counterfactual SPOF & Compiler Validation Protocol

1. **Multi-Dimension Weight Sensitivity & Baseline Comparison (`V2`):** Execute `UnifiedRiskEngine.computeUnifiedRisk()` across `9` real archives using canonical weights $W_0=(16,16,20,16,8,10,14)$, uniform weights $W_1$, three extreme thematic skews ($W_2$ SPOF-heavy, $W_3$ coupling/cycle-heavy, $W_4$ fragility/external-heavy), and all `14` One-at-a-Time ($\pm 20\%$ renormalized) perturbations, evaluating Spearman $\rho$, Kendall $\tau$, score drift, band flips, and correlation against raw graph baselines (`density`, `average_total_degree`, `max_pagerank`, `op_spof_count`).
2. **Counterfactual SPOF & Sequential Simulation Validation (`V3`):** Verify reachability severance ($G_{\text{dep}} \setminus \{v\}$), redundant bypass immunity, DTO non-operational exclusion, reverse-BFS blast radius, ledger conservation ($\sum \Delta R_i = R(M_n) - R(M_0)$), model immutability, and TypeScript–Python parity (`AnalysisPipeline` / `SimulationService`).
3. **Native Compiler & AST Cross-Check (`V4`):** Probe all native host toolchains (`python -m ast`, `typescript` compiler API, `javac`/`mvn`, `dotnet`, `go`), run exact AST parses where installed, compare structural extraction directly against native ASTs, and explicitly record missing SDKs without substituting approximations.
