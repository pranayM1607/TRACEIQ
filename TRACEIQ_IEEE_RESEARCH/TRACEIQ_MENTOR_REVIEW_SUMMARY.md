# TRACEIQ — IEEE Research Readiness & Mentor Review Summary

**Prepared For:** Project Mentor / Research Reviewer  
**Evaluated Baseline:** `C:\Users\<username>\TRACEIQ` (`main` @ `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`, read-only preservation enforced; runtime isolated under `%TEMP%\traceiq-live-runtime`).

---

## 1. Executive Verdict

**Is TRACEIQ ready for an IEEE conference paper today?**  
**Almost — the engineering implementation, cross-engine mathematical verification, ablation superiority (`E4`), multi-scale performance evidence (`E3`), and transparent limitations are conference-grade, while independent multi-annotator ground truth ($\kappa$) and host compiler validation for C#/Go are the two mandatory human-step tasks remaining before submission.**

---

## 2. Direct Candid Answers to the 9 Core Mentor Questions

### Q1. What is genuinely verified and working in the codebase right now?
- `131` FastAPI backend pytest assertions (`0` failed), `npx tsc -b` (`0` errors), `npm run build` (`vite v8.2.2`, `2,256` modules), `oxlint` (`0` errors/warnings), and all `11` TypeScript/Chromium E2E verification suites (`exit=0`) passed on `17f5e64`.
- Exact `ROUND_HALF_UP` numerical parity between TypeScript (`unifiedRiskEngine.ts`, `objective2AnalysisEngine.ts`, `changeSimulatorEngine.ts`) and Python (`unified_risk_engine.py`, `complexity_service.py`, `simulation_service.py`) holds across baseline repositories, `10` sequential simulation scenarios, and decimal tie boundaries (`0.125 -> 0.13`).

### Q2. What are the genuine research contributions vs. engineering integration?
- **Research/Methodological Contributions:** (1) Semantics-aware graph projection (`G_dep`) + operational role filtering suppressing artifact SPOFs by `37.5%`–`433%` while catching degree-1 bridge nodes missed by In-Degree/PageRank baselines (`E4`); (2) Auditable 7-dimension risk formulation (`phase2-unified-7dim-v1`) with cross-runtime `ROUND_HALF_UP` determinism; (3) Conserved sequential counterfactual simulation ledger separated from broken-caller contract penalties; (4) Granularity-tiered reconstruction benchmark with `100%` archive-verified provenance.
- **Engineering Integration (not claimed as theoretical novelty):** Client Web Worker ZIP extraction, ReactFlow canvas, PDF/DOCX/JSON exporters, heuristic execution-flow overlay, secret-redacted SSE AI Copilot, and `%TEMP%` runtime isolation.

### Q3. What did the independent accuracy & unseen-repo evaluation (`E1` & `E2`) actually show?
- On `CurdJavaDemo` (`CLASS_AND_ROUTE`), Strict Entity F1 is `1.0000` and Alias Pair F1 is `0.9167`. On coarse `nodejs_microservice`, Alias Recall is `1.0000` and Coarse-Core Pair Precision is `0.9167`, while raw Pair Precision appears low (`0.1122`) due to `50` genuine finer-grained route/schema nodes absent from the 7-node macro ground truth.
- On unseen source-first `Test2-main.zip` (`E2`, `69` files, `8,152` lines, `179.44 ms`), TRACEIQ achieved `0.8400` Entity Recall, `0.5753` Entity F1, `1.0000` Direction Accuracy (`13/13`), and `0.9231` Type Accuracy (`12/13`), exposing three concrete issues: external entity `-ext` slug divergence (`3/4` FNs), helper-file node over-segmentation (`27` FP entities), and missed attribute-chained calls (`self.flight_agent.search(...)`, `11` FN edges).

### Q4. Why did `spring-cloud-alibaba` scale differently from `nestjs` in `E3`?
- `nestjs` (`2,461` files, `204,838` LOC, `1,315` entities) parsed in `1,992.02 ms` mean (`SD = 143.28 ms`, peak heap `126.05 MB`). `spring-cloud-alibaba` (`841` files, `72,829` LOC, `1,957` raw edges) averaged `7,846.31 ms` (`SD = 1,635.59 ms`) because Java analysis runs cross-file JLS overload/type applicability and Maven POM inheritance resolution, whereas TypeScript analysis performs faster regex import/barrel scanning.

### Q5. Does counterfactual SPOF filtering measurably improve upon standard graph baselines (`E4`)?
- Yes. Static In-Degree $\ge 2$ (`B1`) missed all `CurdJavaDemo` bottlenecks (`0` detected), missed `bridge/core` on `BridgeAndArtifactTrap`, and missed `4/8` transit SPOFs on `microservices-demo`. PageRank High (`B2`) flagged generated protobuf (`demo_pb2`, `demo_pb2_grpc`), `logger`, and `types-service` artifacts while missing critical services. Unfiltered ablation (`A1`) inflated SPOFs from `3` to `16` on `startupsense` (`risk 25.0 -> 37.7`).

### Q6. Are there any remaining implementation gaps between TypeScript and Python?
- Yes, honestly documented in `01_IMPLEMENTATION_AUDIT/TRACEIQ_IMPLEMENTATION_GAPS.md`: (1) Python backend `/api/v1/codebase/upload` (`CodebaseService`) uses lighter extraction than TS's 5 dedicated language analyzers and lacks `executionFlowEngine.ts` parity; (2) `classifier_service.py` lacks TS's `dbcontext`, `middleware`, `gin`, and `gorm` markers; (3) secondary 4-decimal metrics (`density`, `betweenness`, `pagerank`) still use ties-to-even `round()` vs JS `roundTo`.

### Q7. How trustworthy are the existing benchmarks?
- Only as baseline regression checks: `evaluation/ground_truth/*.json` are explicitly tagged `NOT_INDEPENDENT` (`E1`), and `evaluate_accuracy.ts` contains a `proxy <-> nginx-proxy` profile alias rule. Our unseen `Test2-main.zip` (`E2`) mitigated analyzer-specific tuning, but true publication rigor requires 2 independent annotators per shortlisted repo (`spring-petclinic`, `full-stack-fastapi-template`, `eShopOnWeb`) with Cohen's $\kappa \ge 0.80$.

### Q8. What native tooling / compiler limits remain?
- Windows evaluation host lacked `.NET SDK` (`dotnet`) and `Go SDK` (`go`), so C# (`10/10`) and Go (`10/10`) accuracy was tested against curated synthetic fixtures and headless Chromium E2E runs rather than compiler-AST ground truth or large annotated enterprise C#/Go ground truths.

### Q9. What exact action plan takes TRACEIQ from this audit to IEEE submission?
1. Complete dual-reviewer annotation ($\kappa$) on `spring-petclinic`, `full-stack-fastapi-template`, and `eShopOnWeb` using the `03_EXPERIMENTAL_DESIGN/TRACEIQ_GROUND_TRUTH_ANNOTATION_PROTOCOL.md` rubric.
2. Add instance-attribute type propagation (`self.<attr>.method()`) in `pythonAnalyzer.ts` to close the `E2` attribute-chaining recall gap (`0.5417 ->` higher without sacrificing precision) and optionally align external entity suffixing.
3. Run `.NET`/Roslyn and `go/types` compiler cross-checks on a host with both SDKs installed.
4. Render [FIGURES_MERMAID.md](07_IEEE_PAPER_FOUNDATION/FIGURES_MERMAID.md) and embed `fig1`–`fig4` SVGs into the IEEE LaTeX double-column template with [TRACEIQ_VERIFIED_REFERENCES.bib](08_REFERENCES/TRACEIQ_VERIFIED_REFERENCES.bib).

---

## 3. Research Folder Map (`TRACEIQ_IEEE_RESEARCH/`)

- `01_IMPLEMENTATION_AUDIT/` — Source audit, traceability matrix, formula verification, implementation gaps.
- `02_EXISTING_EVALUATION_AUDIT/` — Existing evaluation audit, dataset inventory, benchmark limitations.
- `03_EXPERIMENTAL_DESIGN/` — Experimental design (`E1`–`E4`), repo selection, v2 annotation protocol, metrics.
- `04_EXPERIMENTAL_EXECUTION/` — Experiment log, reproducibility record, raw `E1`–`E4` JSON outputs, `Test2` snapshot.
- `05_RESULTS_AND_COMPARISON/` — CSV/MD publication tables (`table1`–`table5`), data-driven SVGs (`fig1`–`fig4`), results, comparative, and threats-to-validity analyses.
- `06_LITERATURE_AND_RESEARCH_GAP/` — Related work (`19` entries), gap analysis, research vs. engineering contributions.
- `07_IEEE_PAPER_FOUNDATION/` — Complete 16-section IEEE manuscript draft & Mermaid diagrams.
- `08_REFERENCES/` — `23` DOI-verified BibTeX entries (`TRACEIQ_VERIFIED_REFERENCES.bib`).
