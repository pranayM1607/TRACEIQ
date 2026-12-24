# TRACEIQ Implementation Gaps & Discrepancies (Stage 1)

This document catalogs verified architectural asymmetries, parity gaps, and technical boundaries observed directly in source code at commit `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`.

---

## 1. Major Client–Backend Architecture Reconstruction Split (Critical Finding)

- **Observation:** Browser-side ZIP analysis (`analyzeCodebaseZip()` in `src/engine/codebaseAnalyzer.ts`) invokes specialized multi-language static analyzers (`javaMavenAnalyzer.ts`, `pythonAnalyzer.ts`, `typescriptAnalyzer.ts`, `csharpAnalyzer.ts`, `goAnalyzer.ts`) plus `executionFlowEngine.ts`. By contrast, uploading a ZIP directly to the FastAPI backend (`POST /api/v1/codebase/upload` in `objective2/backend/app/api/endpoints.py:110-169`) invokes `CodebaseService.extract_from_zip()` (`codebase_service.py`) and `DependencyExtractor.extract_dependencies()` (`dependency_extractor.py`).
- **Technical Difference:**
  - Python `DependencyExtractor` uses `ast.parse` for Python import resolution and regex for JS/Java/Go/C#/C++/Ruby/PHP/Rust/Dart import & route scanning, feeding coarse folder-derived services in `CodebaseService`.
  - Backend reconstruction lacks the TS engine's Java Maven multi-module POM graph, JLS 3-phase overload/varargs resolution, Spring DI/JPA/Feign/Kafka extraction, Celery producer-queue-worker semantics, C# ASP.NET Core / EF Core / MassTransit extraction, Go Gin/Echo/GORM/goroutine/channel extraction, and `ExecutionFlowMethodHint` emission.
- **Research Paper Implication:** Evaluation papers must specify **which extractor** (client TypeScript analyzers vs. backend `CodebaseService`) generated an `ArchitectureModel`. When the UI analyzes a codebase locally and passes the resulting JSON `ArchitectureModel` to `/api/v1/analyze` or `/api/v1/assistant/stream`, both runtimes score the identical canonical IR.

---

## 2. Component Classifier Drift on C# and Go Entities

- **Locations:** `src/engine/componentClassifier.ts:75-144` vs. `objective2/backend/app/services/classifier_service.py:84-136`.
- **Discrepancy:** TS `classifyComponent` includes explicit C# and Go runtime markers (`role` in `{dbcontext, middleware, consumer}`, `@ApiController` / `apicontroller`, `asp.net`, `.net`, `ef core`, `entity framework`, `masstransit`, `mediatr`, `gin`, `gorm`, `go http`, `go worker`, `go service`, `go repository`) and C#/Go data-model path checks. Python `classify_component` omits those C#/Go tokens.
- **Runtime Impact:** Low when TS client sends pre-classified entities (`component_category`, `is_runtime_component`, `operational_spof_eligible` populated), because Python lines `35-46` preserve existing classification flags. Impact would appear if raw unclassified C#/Go entities were posted directly to Python endpoints.

---

## 3. Secondary Metric Rounding Policy Split (`.4f` Ties-to-Even vs. `ROUND_HALF_UP`)

- **Locations:**
  - `complexity_service.py:80` (`density = round(e / (n * (n - 1)), 4)`) vs. `objective2AnalysisEngine.ts:864` (`roundTo(E_unique / (N * (N - 1)), 4)`).
  - `metrics_service.py:162-163` (`round(float(betweenness), 4)`, `round(float(pagerank), 4)`) vs. `objective2AnalysisEngine.ts:608-609` (`roundTo(..., 4)`).
  - `criticality_service.py:72, 123-127` (`round(..., 4)`) vs. `objective2AnalysisEngine.ts:980-1031` (`roundTo(..., 4)`).
  - `risk_service.py:105` (`round(..., 3)`) vs. `objective2AnalysisEngine.ts:1106` (`roundTo(..., 3)`).
- **Discrepancy:** While Phase 5/6 standardized `ROUND_HALF_UP` across unified 7-dimension risk scores, simulation deltas, `average_total_degree`, and `average_out_degree`, secondary 3–4 decimal graph metrics still use Python banker's rounding (`round`) vs. JS `Math.round((val + Number.EPSILON) * 10^d) / 10^d`, creating potential `0.0001` rounding edge differences on exact midpoints (such as $1/N$ ties) if normalized scores hit exact half-steps.

---

## 4. `InventoryFile.category` Schema Enum Divergence

- **Locations:** `src/types/architecture.ts:163-174` vs. `objective2/backend/app/models/schemas.py:147` & `codebase_service.py:56-118`.
- **Discrepancy:** TypeScript `FileCategory` enumerates `asset`, `unanalyzed`, `unsupported`, `unknown`, `model_artifact`, `dataset`, `documentation`, `source`, `config`, `manifest`, `other`, omitting `'test'` and `'script'`. Python `detect_file_category` emits `'test'` and `'script'`, omitting `'asset'`, `'unanalyzed'`, `'unsupported'`, `'unknown'`. Because `schemas.py:147` types `category: str`, cross-boundary serialization succeeds, though inventory breakdowns differ depending on extractor.

---

## 5. Absence of Native Compiler AST / Verification Backends

- Java, TypeScript, C#, and Go client analyzers operate via lexical masking and bounded regex/brace heuristics rather than `javac`, `ts.createProgram`, Roslyn, or `go/types`.
- `.NET SDK` and `Go SDK` are unavailable on the audited host, leaving C# and Go extraction unverified against native compiler semantics or built binaries.

---

## 6. Client-Only Features Without Backend Equivalents

- **Execution Flow Engine (`src/engine/executionFlowEngine.ts`):** Present only in TypeScript client; backend `objective2/backend/app/services/` contains only an orphan `flow_trace_service.cpython-313.pyc` bytecode artifact with no `.py` source module.
- **Secret Redaction Utility (`src/utils/secretRedactor.ts`):** Applied thoroughly in client config extraction, snippets, UI, and reports; backend `codebase_service.py` lacks equivalent config credential redaction, and backend assistant sanitizes only API key token prefixes inside SSE error messages (`assistant/endpoints.py:145`).
- **13-Section Reporting Exporters (`src/reporting/`):** HTML5 Canvas, PDF, and DOCX generation execute solely in browser/DOM contexts.

---

## 7. Legacy Prototypes Retained in Repository

- `backend/` (legacy Objective 1 prototype), `frontend/`, and `objective2/frontend/` remain in the repository alongside active `src/` (`:5173`) and `objective2/backend/` (`:8001`). They are excluded from normal startup (`scripts/start-traceiq.ps1`), but must be clearly scoped out when describing the active TRACEIQ architecture in academic text.
