# TRACEIQ Existing Evaluation Audit (Stage 2)

**Commit:** `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`  
**Audited Artifacts:** `evaluation/ground_truth/*.json`, `scripts/evaluate_accuracy.ts`, `scripts/evaluate_all_repos.ts`, `reports/reconstruction-accuracy-results.json`, `reports/independent-ground-truth-validation.md`, `reports/TRACEIQ_PHASE7_COMPLETION_REPORT.md`, `TRACEIQ_PHASE7_CSHARP_COMPLETION_REPORT.md`, `TRACEIQ_PHASE8_GO_COMPLETION_REPORT.md`.

---

## 1. Existing Evaluator Implementations

TRACEIQ contains **two distinct evaluation scripts** on disk with very different methodological rigor:

### 1.1 Canonical Set-Based IR Evaluator (`scripts/evaluate_accuracy.ts` — `phase7-set-based-ir-v1`)
Corrected during Phase 7 to eliminate prior non-standard FP suppression (`readme`/`.png`/`unknown`) and unsafe `.includes()` substring collisions:
1. **Strict Canonical Matching (`strictEntityMatching`):** 1-to-1 greedy assignment matching normalized ID slug (`normIdSlug`) or trimmed lowercase name (`normExactName`), with zero unrestricted substrings.
2. **Alias / Route-Aware Matching (`aliasAwareEntityMatching`):** Extends strict matching solely via:
   - `CANONICAL_HTTP_ROUTE_EQUIVALENCE` (`canonicalApiEndpointId` for `type === 'API'`)
   - Explicit profile map (`explicitAliases`, specifically `proxy <-> nginx-proxy` verified in `nginx.conf` / `docker-compose.yml` for `nodejs_microservice`).
3. **Standard Set-Based Confusion Matrix (`computeIrMetrics`):**
   - `TP` = matched unique ground-truth count
   - `FP = max(0, |predictedUnique| - TP)`
   - `FN = max(0, |expectedUnique| - TP)`
   - Zero-denominator rule: `precision = 1.0` iff `tp + fp === 0 && fn === 0`, else `0.0`; symmetric for `recall`; `f1 = 2PR / (P + R)` when `P + R > 0` else `0.0`.
4. **Relationship Separation:** Independently computes:
   - Directed Pair Precision/Recall/F1 (`source=>target`)
   - Exact Typed Triple Precision/Recall/F1 (`source=>target::TYPE`)
   - Direction Accuracy (`forwardMatched / (forwardMatched + reversedOnlyMatched)`)
   - Type Accuracy (`exactTypeMatched / matchedForwardPairs`)
   - Deduplicates both ground-truth and extracted pair/triple sets after endpoint resolution (`EVAL-04`..`EVAL-08`).
5. **Evidence & Calibration Integrity:** Separately checks archive path existence, positive source lines vs. manifest/dataset edges lacking lines, non-empty snippet/method fields, and explicitly reports:
   - `groundTruthEvidenceReferenceAvailable: false` (GT JSON lacks expected file/line citations)
   - `confidenceCalibration.status: "NOT_MEASURABLE_INSUFFICIENT_LABELED_OUTCOMES"`.

### 1.2 Legacy Multi-Repo Script (`scripts/evaluate_all_repos.ts`) — Deprecated Methodological Characteristics
- Evaluates up to `10` hardcoded archives under `testing files/` using inline TypeScript arrays (`GROUND_TRUTH`).
- Still uses legacy entity-ID set comparison (`detectedEntityIds` vs `expectedEntities`), expects older `python-service` entity IDs, lacks strict vs. alias separation, lacks `evaluate_accuracy.ts`'s negative tests (`NEG-01..08`), and mixes `EXPOSES` with dependency edges without granularity stratification. Consequently, numbers from `evaluate_all_repos.ts` are treated as historical engineering checks, **not** publication-grade IR benchmarks.

---

## 2. Previously Recorded Benchmark Results (`reports/reconstruction-accuracy-results.json`, 2026-12-13)

**Authoritative Provenance Warning:** Explicitly flagged inside both `reports/independent-ground-truth-validation.md` and `reports/reconstruction-accuracy-results.json` as **`NOT_INDEPENDENT`**: the 3 files in `evaluation/ground_truth/` were originally authored during Phase 5 with visibility into `reports/inspected_test_repos.json` (`CurdJavaDemo`, `AI-Customer-Feedback-Analyzer`, `nodejs_microservice`).

| Repository | Granularity Tier | Mode | Entities (`TP/FP/FN`) | Entity `P / R / F1` | Rel Pairs (`TP/FP/FN`) | Rel Pair `P / R / F1` | Typed Rels (`TP/FP/FN`) | Typed `P / R / F1` | Dir Acc | Type Acc |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `CurdJavaDemo` | `CLASS_AND_ROUTE` | Strict / Alias | `13 / 0 / 0` | `1.00 / 1.00 / 1.00` | `11 / 2 / 0` | `0.846 / 1.00 / 0.917` | `11 / 7 / 0` | `0.611 / 1.00 / 0.759` | `100.0%` | `100.0%` |
| `AI-Customer-Feedback-Analyzer` | `MODULE_AND_BOUNDARY` | Strict / Alias | `3 / 1 / 0` | `0.75 / 1.00 / 0.857` | `2 / 0 / 0` | `1.00 / 1.00 / 1.00` | `1 / 1 / 1` | `0.50 / 0.50 / 0.50` | `100.0%` | `50.0%` |
| `nodejs_microservice` | `MACRO_SERVICE_AND_INFRA` | Strict | `6 / 51 / 1` | `0.105 / 0.857 / 0.188` | `8 / 90 / 3` | `0.082 / 0.727 / 0.147` | `8 / 96 / 3` | `0.077 / 0.727 / 0.139` | — | — |
| `nodejs_microservice` | `MACRO_SERVICE_AND_INFRA` | Alias-Aware | `7 / 50 / 0` | `0.123 / 1.00 / 0.219` | `11 / 87 / 0` | `0.112 / 1.00 / 0.202` | `11 / 93 / 0` | `0.106 / 1.00 / 0.191` | `100.0%` | `100.0%` |

- **Negative & Integrity Suites Embedded in `evaluate_accuracy.ts`:** `EVAL-01..08` (`8/8` PASS) and `NEG-01..08` (`8/8` PASS: cross-package collision, non-source files, comment strings, string literals, Python stdlib/external packages, missing import access, subpackage isolation, dynamic `import()` resilience).

---

## 3. Existing Automated Verification Coverage Beyond Accuracy

Across completion reports (`TRACEIQ_PHASE7_COMPLETION_REPORT.md`, `TRACEIQ_PHASE8_GO_COMPLETION_REPORT.md`, `TRACEIQ_PHASE6_REPORTING_COMPLETION_REPORT.md`) and test directories:
- **Backend (`objective2/backend/tests/`):** 17 `pytest` test files covering graph projections, complexity/degree parity, counterfactual SPOFs, `ROUND_HALF_UP`, sequential simulation, caller breakage, SHA-256 cache invariance, SSE heartbeats/disconnect cleanup, failover, and ZIP safety. *(Latest prior documented run: `129 passed, 2 skipped` / `131 passed`; needs fresh re-execution in Stage 4.)*
- **Client Engines (`scripts/`):** Focused TypeScript suites for Java/Spring Boot, Python/Celery, TypeScript/JS, C#/ASP.NET Core (`TraceIQCSharpDemo`), Go (`TraceIQGoDemo`), execution flow reconstruction, simulation, reporting exporters, and `test-cross-engine-parity.ts`.
- **Gap:** All historical runs prior to Stage 4 must be re-verified live on the exact `17f5e64` tree before citing them in the IEEE manuscript.
