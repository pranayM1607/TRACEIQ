# TRACEIQ Benchmark and Evaluation Limitations (Stage 2)

For an IEEE Software Engineering manuscript, existing Phase 1–8 tests verify internal determinism and bug regressions, **not** full independent empirical validity. Below are the verified benchmark limitations discovered in Stage 2:

---

## 1. Non-Independent Ground Truth (`NOT_INDEPENDENT`)
- `reports/independent-ground-truth-validation.md` documents that all three JSON specifications in `evaluation/ground_truth/` (`CurdJavaDemo.json`, `AI-Customer-Feedback-Analyzer.json`, `nodejs_microservice.json`) were crafted during Phase 5 while inspecting prior TRACEIQ outputs in `reports/inspected_test_repos.json` (`NOT_INDEPENDENT`).
- **Academic Consequence:** Precision/recall numbers against these three files cannot be published as unbiased external ground-truth performance without clearly labeling them as internal regression sanity baselines and conducting independent ground-truth annotation.

## 2. Very Small Sample Size ($N = 3$) & Uneven Language Representation
- `evaluate_accuracy.ts` evaluates only `3` repositories (`1` Java, `1` Python, `1` JavaScript).
- TypeScript, C#, and Go have **zero** JSON ground-truth benchmarks in `evaluation/ground_truth/`. They are currently verified only via synthetic unit fixtures (`TraceIQCSharpDemo`, `TraceIQGoDemo`) or Kubernetes manifest abstractions (`microservices-demo`).

## 3. Severe Granularity Mismatch (`nodejs_microservice`)
- `nodejs_microservice.json` lists only `7` macro nodes (`5` services + `MongoDB` + `RabbitMQ`), omitting all Express routes, Mongoose models, and internal service/repository handlers.
- Because TRACEIQ extracts component/endpoint-level architecture (`57` entities across `RUNTIME_SERVICE`, `API_ENDPOINT`, and `DATA_MODEL_DTO`), standard set-based evaluation penalizes legitimate fine-grained discoveries as `50` false positives (`Precision = 12.28%`, `F1 = 21.88%`), whereas coarse-core pair precision is `91.67%`. Any publishable benchmark must define explicit granularity rules beforehand (coarse container-level vs. class/route-level).

## 4. Absence of Ground-Truth File/Line Evidence Annotations
- `evaluation/ground_truth/*.json` specifies only `{id, name, type}` and `{source, target, type}` without manually annotated `{file, lineRange}` ground truth.
- Therefore, `evidenceLocalization` in `evaluate_accuracy.ts` (`fileExistsInArchiveRate`, `nonEmptySnippetCount`, `positiveSourceLineCount`) proves structural well-formedness and archive path existence, **not** line-level semantic correctness (`groundTruthEvidenceReferenceAvailable: false`).

## 5. Non-Measurable Confidence Calibration
- Relationships emit ordinal confidence labels (`HIGH`, `MEDIUM`, `LOW`), while ground-truth corpora lack independent correctness labels over uncertain edges (`confidenceCalibration.status = "NOT_MEASURABLE_INSUFFICIENT_LABELED_OUTCOMES"`). Empirical calibration curves (ECE / Brier score) cannot yet be plotted.

## 6. No Independent Ground Truth for Risk, SPOFs, Execution Flows, or Change Simulation
- Reconstruction precision/recall validates entity/edge recovery (`RQ1`), **not** whether SPOF flags or 7-dimension risk scores (`RQ2`, `RQ3`) predict real production outages, MTTR, or developer refactoring effort. Currently, `RQ2` and `RQ3` rely on mathematical/counterfactual soundness verification and cross-engine parity (`0` mismatches), not longitudinal failure-incident correlation.

## 7. Host Compiler & Build Verification Gaps
- On the audited Windows workstation, neither `.NET SDK` nor `Go SDK` was installed (`dotnet build` returned missing SDK; `go` CLI not found). C# and Go static parsers were never validated against compiler-emitted ASTs or type resolution on compiled builds.

## 8. Legacy Script Divergence (`evaluate_all_repos.ts`) & Performance Variability Data Missing
- `scripts/evaluate_all_repos.ts` retains deprecated matching heuristics and has not been migrated to `phase7-set-based-ir-v1`.
- Existing completion reports record single-point run timings (e.g., `45ms`, `90ms`, `<2s` for `1,234` files) without multi-run distributions (mean, median, min/max, memory footprint across size tiers from 10 to 5,000+ files).
