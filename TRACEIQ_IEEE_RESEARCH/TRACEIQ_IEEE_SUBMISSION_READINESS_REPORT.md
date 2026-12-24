# TRACEIQ — IEEE Submission Readiness Report

**Document Version:** 1.0  
**Evaluated Repository:** `C:\Users\<username>\TRACEIQ` (`main` @ `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`)  
**Audit Date:** 2026-12-24  

---

## 1. Executive Final Verdicts

| Assessment Dimension | Explicit Verdict | Concise Evidence-Backed Rationale |
| :--- | :--- | :--- |
| **Independent Accuracy Validation** | **PENDING** *(Partial Source-First Single-Reviewer Completed; Full Dual-Annotator Multi-Language Study Pending)* | Blinded source-first evaluation executed on held-out Python (`Test2-main` Entity F1 `0.5753`, `RAG-Research-Assistant` Entity F1 `0.8571`) and TypeScript (`startupsense-main` Entity F1 `0.8254`) with Macro Entity F1 `0.7526` (`R=0.9343`, DirAcc `1.0000`, ClassAcc `0.9457`), **but** evaluation was single-reviewer (two-annotator Cohen's $\kappa$ = `PENDING_EXTERNAL_HUMAN_ANNOTATION`), Java/JS legacy GTs are `NOT_INDEPENDENT`, and C#/Go rely on synthetic internal fixtures (`TraceIQCSharpDemo`, `TraceIQGoDemo`) plus unannotated `go-kit`. |
| **Risk Model Status** | **HEURISTIC ONLY** *(Mathematically Sound & Rank-Stable; Not Empirically Validated Against Outages)* | Canonical 7-dimension weights `(16, 16, 20, 16, 8, 10, 14)` preserve exact ordinal rank across all `14` $\pm 20\%$ OAT weight perturbations ($\rho = 1.0000, \tau = 1.0000$, max drift $\le 2.6$ pts) and strongly outperform inversely scaled raw graph density ($\rho = -0.7143$) and PageRank ($\rho = -0.7479$). However, weights remain hand-crafted domain priors with zero production defect/MTTR outcome fitting. |
| **Multi-Language & Compiler Validation** | **PARTIAL** | Real native AST parsing succeeded for Python `3.13.15` (`ast.parse`, `36` files, `0` syntax errors — diagnosing `18` `self.<attr>.<method>` blind spots) and TypeScript `6.0.3` (`ts.createSourceFile`, `14` files, `0` parse errors, `10/10` routes matched). However, `javac`/`mvn`, `.NET SDK`, and `go` compiler toolchains are **absent on the evaluation host**, leaving Java, C#, and Go compiler-AST cross-checks unexecuted. |
| **IEEE Submission Readiness** | **NOT READY** *(Ready for Manuscript Drafting; NOT Yet Ready for Final IEEE Submission)* | Internal verification is complete (`131` backend tests, `11` TSX suites, `0` build/lint errors, TS–Python parity verified, live UI fixed), **but** external 5-language dual-annotator ground truth ($\kappa \ge 0.80$) and native compiler cross-checks for Java/.NET/Go must be completed before making generalizable empirical claims in an IEEE camera-ready/peer submission. |

---

## 2. Verification Matrix: Verified Properties vs. Outstanding Empirical Gaps

| Claim / Property | Verified? | Exact Primary Evidence | Limitation / Caveat |
| :--- | :---: | :--- | :--- |
| **1. Counterfactual directed SPOF & non-runtime filtering** | **YES** | [V3_spof_simulation_validation.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V3_spof_simulation_validation.json), [V3_py_spof_sim_check.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V3_py_spof_sim_check.json), [E4_baselines_ablation_sim.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/E4_baselines_ablation_sim.json) | Static articulation assumes active-passive non-replicated failure model unless topology models replicas explicitly |
| **2. Cross-runtime TS vs Python exact mathematical parity** | **YES** | `131` pytest (`test_phase6_metrics.py`, `test_phase2_unified_risk.py`, `test_change_simulation.py`) + `scripts/test-cross-engine-parity.ts` (`EXIT=0`) + controlled `V3`/`V3-PY` (`["cache","choke","core"]`) | Enforced deterministically via `ROUND_HALF_UP` and canonical `phase2-unified-7dim-v1` |
| **3. Sequential simulation ledger conservation & immutability** | **YES** | `CurdJavaDemo` 4-step (`netDelta = sumStepDeltas = -9.9`, `inputImmutable = true`, broken deps `1`) + Python 2-step (`-17.6 = -17.6`) | Sequential attribution is order-dependent counterfactual telemetry, not independent causal Shapley attribution |
| **4. 7-dimension risk ordinal stability under $\pm 20\%$ OAT noise** | **YES** | [V2_risk_weight_sensitivity.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V2_risk_weight_sensitivity.json) (`9` real repos $\times$ `19` profiles: $\rho=1.0000, \tau=1.0000$ across all `14` OAT runs) | Discrete band edges (`25.0`, `50.0`) remain sensitive when scores sit within $\pm 2$ pts of thresholds |
| **5. Multi-scale linear/sub-quadratic runtime up to 204,838 LOC** | **YES** | [E3_scaling_benchmark.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/E3_scaling_benchmark.json) (`nest-master`: `2,461` files / `204,838` LOC parsed in `1,992.02 ms` mean, heap `126.05 MB`) | `spring-cloud-alibaba` (`841` Java files) required `7,846.31 ms` due to deep cross-file POM/AST symbol resolution |
| **6. Source-first unseen reconstruction accuracy (Python & TS)** | **PARTIAL** | [V1_multilang_and_rag_eval.json](04_EXPERIMENTAL_EXECUTION/TRACEIQ_RAW_RESULTS/V1_multilang_and_rag_eval.json) (`Macro Ent F1=0.7526`, `DirAcc=1.0000`, `ClassAcc=0.9457`, `144/144` archive paths valid) | Single-reviewer only (`κ` pending); Pair F1 (`0.5799` macro / `0.3518` micro) & Typed F1 (`0.3114` macro) depressed by module-level FPs and `CALLS` vs `IMPORTS`/`CONNECTS_TO` label conflation |
| **7. Native compiler AST cross-validation** | **PARTIAL** | Python `3.13.15` `ast.parse` (`36` files) & TS `6.0.3` `ts.createSourceFile` (`14` files) | `javac`/`mvn`, `.NET SDK`, and `go` absent on evaluation host |
| **8. Multi-language dual-annotator external benchmark (all 5 langs)** | **NO (PENDING)** | `TestIQCSharpDemo` & `TraceIQGoDemo` internal fixtures (`10/10` pass) + unannotated `kit-master.zip` (`288` files) | No external dual-annotated real Java, C#, or Go reference JSONs exist yet |
| **9. Empirical outage / defect / MTTR prediction validation** | **NO** | Heuristic stability proved; zero production outage telemetry in corpus | Cannot claim risk score predicts real incident rates |

---

## 3. Threats to Validity

### 3.1 Internal Validity
- **Circular Legacy Benchmarks:** `evaluation/ground_truth/*.json` (`CurdJavaDemo`, `AI-Customer-Feedback-Analyzer`, `nodejs_microservice`) cannot establish generalization because they were authored with visibility into TRACEIQ's development outputs.
- **Parser Pattern Approximations:** All 5 language extractors use regex/token/state-machine heuristics rather than compiler semantic graphs:
  - Python misses instance-attribute chains (`self.<agent>.<method>(...)`, verified at `18` calls in `Test2-main` via `ast.parse`), raising edge False Negatives (`Pair R=0.5417`).
  - TypeScript/Python classify SDK invocations (`@google/genai`, `GoogleGenerativeAI`) as `CALLS` instead of `CONNECTS_TO` and emit `api-get-seg` for Express static catch-alls (`app.get('*')`).

### 3.2 External Validity
- **Small Independent Repository Sample (`N=3`):** Only 3 held-out archives (`Test2-main`, `RAG-Research-Assistant-main`, `startupsense-main`) received blinded source-first annotation, all Python or TypeScript web/LLM stacks. Generalization to large enterprise Java/Spring (`spring-cloud-alibaba`), real ASP.NET Core solutions, and real Go microservices remains unmeasured for F1 accuracy.
- **Host Toolchain Absence:** Because `.NET SDK`, `go`, and `javac` were absent on the evaluation host, C#, Go, and Java semantic ambiguity resolution could not be cross-checked against live compiler bindings.

### 3.3 Construct Validity
- **Granularity Mismatch & Label Taxonomy Divergence:** Coarse GT abstractions (`nodejs_microservice`, `F1=0.2188`) treat extracted APIs and DTOs as false positives even when structurally present in source code; dual-tier evaluation (`CONTAINER` vs `MODULE_CLASS_AND_BOUNDARY`) is essential in any paper submission.
- **Heuristic Structural Risk Construct:** Weighted dimension aggregation quantifies static coupling, cycles, SPOFs, and unresolved edges mathematically, not runtime failure probability (which depends on traffic, retries, circuit breakers, replicas, and deployment isolation absent from static repositories).

---

## 4. Concrete Action Checklist Before IEEE Submission

To transition from **NOT READY (Manuscript Draft Ready)** to **SUBMISSION READY**:

1. **Complete Dual-Annotator External Benchmark (`R1`–`R8` across all 5 languages):** Have two independent annotators apply `TRACEIQ_GROUND_TRUTH_ANNOTATION_GUIDELINES.md` to at least 2 real OSS repositories per language (Java, Python, TS/JS, C#/ASP.NET Core, Go), measure pre-adjudication Cohen's $\kappa \ge 0.80$, adjudicate, and report single-pass precision/recall/F1.
2. **Execute Missing Native Compiler Cross-Checks (`javac`, `.NET SDK`, `go`):** Run static AST / symbol cross-checks in an environment equipped with JDK 17+, .NET 8/10 SDK (Roslyn), and Go 1.22+ (`go/ast` & `go/types`) to benchmark overload/DI/interface precision directly against compiler ground truth.
3. **Remediate Top Measured Precision/Recall Deficits (Optional Follow-up PR, Post-Freeze):**
   - Resolve `self.<attr>` type assignments in `pythonAnalyzer.ts` (`Test2-main` `18` chained calls).
   - Suppress duplicate `server` + `server-service` / `exportutils-service` + `mod-exportutils` emissions and ignore wildcard static fallback `app.get('*')` in `typescriptAnalyzer.ts`.
   - Standardize LLM/HTTP external SDK relationship labeling (`CONNECTS_TO` vs `CALLS`) across Python/TS extractors.
4. **Preserve Scope Integrity in Manuscript Text:** Present the 7-dimension risk model strictly as an interpretable structural risk index verified for rank stability ($\rho = 1.0000$ under $\pm 20\%$ OAT) and counterfactual SPOF separation, avoiding unverified incident-prediction claims unless longitudinal defect datasets are added.
