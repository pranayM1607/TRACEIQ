# TRACEIQ — Phase 6: Comprehensive Reporting System Completion Report

## 1. Report Architecture & Single-Source Data Flow

Phase 6 introduces a unified, schema-versioned reporting layer (`traceiq-report-v1.0`) built strictly on top of existing TRACEIQ analysis engines without modifying parsers, graph projection logic, risk formulas, execution-flow algorithms, or change-simulation math.

```
ArchitectureModel (+ optional ChangeSimulationResult & historical baseline)
  └─▶ buildComprehensiveReport()  [src/reporting/reportBuilder.ts]
        ├── Reuses Objective2AnalysisEngine.analyzeArchitecture()
        ├── Reuses GraphProjectionService.projectRelationships()
        ├── Reuses Objective4DecisionEngine (priorities, blast radius, remediation, metric explanations)
        ├── Reuses executionFlowEngine (listExecutionEntryPoints, traceExecutionPath)
        ├── Reuses classifyRelationshipState() [CONFIRMED / INFERRED / UNRESOLVED]
        └── Reuses buildReportComparison() [src/reporting/reportComparison.ts + computeArchitectureDiff]
              │
              ▼
    Normalized TraceIQReportDocument (13 Sections + Metadata + Comparison)
      ├──▶ In-App Report Preview  [src/components/pages/ReportsPage.tsx]
      ├──▶ PDF Export (lazy-loaded) [src/reporting/pdfExporter.ts] (+ PNG diagram)
      ├──▶ DOCX Export (lazy-loaded)[src/reporting/docxExporter.ts] (+ PNG diagram)
      └──▶ JSON Export & Validation [src/reporting/jsonExporter.ts]
```

All four outputs (In-App Preview, PDF, DOCX, and JSON) consume the exact same normalized `TraceIQReportDocument` produced by `buildComprehensiveReport()`, ensuring cross-format consistency.

---

## 2. Description of All 13 Report Sections

1. **Section 1 — Executive Summary:** Plain-language overview combining repository identity, analysis date, schema/engine version, modeled structural risk score (`0–100` and severity level), evidence completeness, top findings, major risks, recommendations, and documented limitations.
2. **Section 2 — Project Profile and Analysis Scope:** Distinguishes user-provided metadata (`systemName`, `version`, `inputType`, uploaded filename) from detected repository characteristics (languages inferred from AST metadata/file extensions, scanned files/folders, component/relationship counts, exclusions, and limited-architecture notices).
3. **Section 3 — Analysis Methodology:** Documents the 6-stage deterministic pipeline (`Architecture Reconstruction -> Dependency Graph Projection -> Structural Complexity Analysis -> Seven-Dimension Risk Analysis -> Blast Radius Analysis -> Change Simulation`), `CONFIRMED` / `INFERRED` / `UNRESOLVED` classifications, and explicit static-analysis boundary (no runtime APM telemetry claims).
4. **Section 4 — Architecture Overview:** Summarizes entity-type distribution, protocol breakdown, API/persistence/external boundaries, structural observations, representative dependency chains, and embeds a live Dagre-positioned PNG topology diagram (`renderArchitectureDiagramPng`) rendered from the actual reconstructed model.
5. **Section 5 — Component and Service Inventory:** Structured table detailing name, type, role category, technology, source origin, file path & line ranges, degree counts, component risk score/level, SPOF status, connected components, and evidence-backed responsibilities (without fabricating business roles from names alone).
6. **Section 6 — Dependency Relationship Analysis:** Full relationship summary including unique dependency pairs (`E_dir`), API/containment projection counts, `CONFIRMED` / `INFERRED` / `UNRESOLVED` tallies, representative dependency chains, and per-edge evidence provenance.
7. **Section 7 — Execution Flow Analysis:** Reconstructs entry-point static execution paths via `executionFlowEngine` with explicit `Static Call-Flow Reconstruction — Not Runtime Telemetry` labeling, step ordering, branches, unresolved steps, and confirmation counts.
8. **Section 8 — Structural Metrics and Complexity:** Reports canonical metrics (`node_count`, `edge_count` `E_dir`, `weakly_connected_components`, `density`, `average_total_degree`, `average_out_degree`, `cycles_count`, `cycle_rank`) alongside plain-language explanations of what each metric measures and why it matters.
9. **Section 9 — Risk Assessment:** Presents the canonical `phase2-unified-7dim-v1` score, all seven dimension weighted scores/severities, and individual evidence-linked findings with explanations, architectural consequences, and source file citations.
10. **Section 10 — Critical Components and Single Points of Failure:** Lists detected SPOFs, high-risk bottlenecks, caller counts, blast radius, betweenness, PageRank, and documented failure consequences.
11. **Section 11 — Blast Radius and Impact Analysis:** Reports direct callers, transitive upstream dependents, downstream dependencies, intersected execution paths, and reachability scope/limitations for the selected (or highest-priority) target component.
12. **Section 12 — Change Simulation and Recommendations:** Displays interactive `ChangeSimulationResult` outcomes (or an explicitly labeled in-memory remediation projection if no interactive simulation was passed) with baseline-vs-projected score delta, modeled ledger attribution, and traceable engineering recommendations.
13. **Section 13 — Evidence, Limitations, and Conclusion (+ Historical Comparison):** Provides source file/line citations, unresolved relationship reasons, missing signals, known static-analysis blind spots, final architectural conclusion, suggested next steps, and historical delta tables when a compatible baseline is selected.

---

## 3. In-App Report Preview

- **Entry Points:** Accessible directly from the **Decision Center** header bar (`Full Report & Export`, `data-testid="dc-open-report-btn"`) and from the persistent sidebar (`Reports`, `#/reports`), preserving the four Decision Center sections intact.
- **Features ([ReportsPage.tsx](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/components/pages/ReportsPage.tsx)):**
  - Sticky desktop Table of Contents (`data-testid="report-toc"`) & compact mobile section jump menu across Sections `1..13`.
  - Live Blast Radius focus component selector (`report-blast-target-select`).
  - Historical baseline selector, **Save Snapshot** control, and **Import Baseline JSON** upload input with inline schema/repository validation messages.
  - Export buttons for **PDF**, **DOCX**, **JSON**, and **Print**, with async loading spinners, completion confirmation (`report-export-status`), and explicit error alerts (`report-export-error`).
  - Expandable evidence provenance entries in Section 13 revealing recorded extraction methods, confidence, and code snippets.

---

## 4. PDF, DOCX & JSON Export Implementation

- **PDF Export ([pdfExporter.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/pdfExporter.ts)):** Uses lazy-loaded `jspdf` (`4.2.1`) and `jspdf-autotable` (`5.0.9`) to generate A4 multi-page PDFs with a dark branded Cover Page, dynamically populated **Table of Contents** (real rendered page numbers stamped in a post-pass), running page headers/footers (`Page X of Y`), wrapped source paths (`makePathWrappable`), styled repeating-header tables sized inside page margins, embedded PNG topology diagram in Section 4, and clean page breaks.
- **DOCX Export ([docxExporter.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/docxExporter.ts)):** Uses lazy-loaded `docx` (`9.19.0`) to produce valid Office Open XML (`.docx`) documents containing Cover Page metadata, `TableOfContents`, `Heading1` / `Heading2` hierarchy across all 13 sections, editable OOXML `<w:tbl>` tables with repeating headers, Word `Header`/`Footer` page numbering fields (`PageNumber.CURRENT` / `PageNumber.TOTAL_PAGES`), embedded PNG architecture diagram (`ImageRun`), and evidence tables.
- **JSON Export ([jsonExporter.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/jsonExporter.ts)):** Serializes `TraceIQReportDocument` under `reportSchemaVersion: "traceiq-report-v1.0"` and validates root schema keys plus strict `1..13` section ordering via `validateExportedReportJson()`.

---

## 5. Libraries Selected, Justification & Bundle-Size Impact

- **Selected Packages (`package.json` / `package-lock.json`):**
  - `jspdf@4.2.1` + `jspdf-autotable@5.0.9`: TypeScript-native client-side vector PDF & multi-page wrapped table generation compatible with browser and Node verification.
  - `docx@9.19.0`: Official TypeScript OOXML generator supporting native editable tables, true headings, headers/footers, and embedded PNG images cleanly verified via existing `jszip@3.10.1`.
- **Vite Production Bundle Impact (`dist/assets`):**
  - Heavy exporter libraries are dynamically imported (`await import('jspdf')`, `await import('docx')`), producing split on-demand chunks:
    - `pdfExporter-*.js`: `12.72 kB` (`4.75 kB` gzip)
    - `docxExporter-*.js`: `10.54 kB` (`3.81 kB` gzip)
    - `jspdf.es.min-*.js`: `399.23 kB` (`129.62 kB` gzip, loaded only on PDF export)
    - `jspdf.plugin.autotable-*.js`: `30.31 kB` (`9.65 kB` gzip, loaded only on PDF export)
    - `dist-*.js` (`docx`): `301.44 kB` (`90.05 kB` gzip, loaded only on DOCX export)
  - Main initial entry chunk (`index-*.js`): `1,523.52 kB` (`391.50 kB` gzip) vs Phase 5 baseline `1,451.50 kB` (`372.63 kB` gzip) — `+72.02 kB` uncompressed (`+18.87 kB` gzipped) for the full 13-section Report Preview, builder, comparison, history store, and canvas diagram modules.
- *Minor note:* During two large PDF table renders inside `test-phase6-reporting.ts`, `jspdf-autotable` logged `Of the table content, 4 units width could not fit page` before automatically wrapping/fitting cell contents without truncation or overlap.

---

## 6. Historical Comparison Behavior

Implemented in [reportHistoryStore.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/reportHistoryStore.ts) and [reportComparison.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/reportComparison.ts):

- Persists non-demo analysis snapshots cleanly under `traceiq.report.history.v1` (with in-memory fallback) and integrates with `persistedComparison` baselines and imported JSON reports (`traceiq-report-v1.0` or `ArchitectureModel`).
- Prevents self-comparison (`getSelectablePreviousBaselines` excludes matching current snapshot identity/fingerprint).
- Validates baseline schemas and blocks cross-repository comparisons (`incompatible_schema` and `unrelated_repository` states) rather than computing misleading diffs.
- Computes added/removed/changed components (`computeArchitectureDiff`), relationship diffs, metric deltas, risk/SPOF/cycle deltas, and shared-component blast-radius changes when compatible.

---

## 7. Files Created and Modified

### Created Files
- [reportTypes.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/reportTypes.ts)
- [reportBuilder.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/reportBuilder.ts)
- [reportComparison.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/reportComparison.ts)
- [reportHistoryStore.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/reportHistoryStore.ts)
- [diagramRenderer.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/diagramRenderer.ts)
- [jsonExporter.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/jsonExporter.ts)
- [pdfExporter.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/pdfExporter.ts)
- [docxExporter.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/docxExporter.ts)
- [test-phase6-reporting.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/scripts/test-phase6-reporting.ts)
- [TRACEIQ_PHASE6_REPORTING_COMPLETION_REPORT.md](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/TRACEIQ_PHASE6_REPORTING_COMPLETION_REPORT.md)

### Modified Files
- [package.json](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/package.json) & `package-lock.json`
- [ReportsPage.tsx](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/components/pages/ReportsPage.tsx)
- [DecisionCenterShell.tsx](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/components/pages/decision/DecisionCenterShell.tsx)
- [App.tsx](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/App.tsx)

*(Zero analyzers, parsers, risk formulas, simulation engines, or Objective 2 backend files were modified.)*

---

## 8. Verification, PDF/DOCX/JSON Validation & Regression Results

All verification ran in isolated `%TEMP%\traceiq-phase6-verify` (deleted after evidence capture):

- **`npx tsc -b` & `npm run build`:** Passed (`0` errors; `2254 modules transformed`).
- **`scripts/test-phase6-reporting.ts`:** **13 passed, 0 failed** (covering all 18 Phase 6 test requirements):
  - `P6-01/02`: Canonical 13-section report generated from real `CurdJavaDemo.zip` (`StudentService`) + simulation result (`risk=29`).
  - `P6-03/04`: Empty & partial/missing-optional-field models rendered 13 sections cleanly.
  - `P6-05/06`: Exact line numbers & `17C / 2I / 1U` classifications preserved (`20` cited items).
  - `P6-08` (**PDF validation**): Saved `traceiq_report_studentservice_v1_0_0.pdf` (`293,533` bytes, `13` pages); verified `%PDF-1.` header, `%%EOF` trailer, TOC page numbers, `Page 13 of 13` footers, and all 13 section titles via stream text extraction.
  - `P6-09` (**DOCX validation**): Saved `traceiq_report_studentservice_v1_0_0.docx` (`28,658` bytes); reopened with `JSZip` verifying `[Content_Types].xml`, `_rels/.rels`, `word/document.xml` (`<w:tbl>`, `Heading1` styles across all 13 sections), headers, and footers.
  - `P6-10` (**JSON validation**): Validated `traceiq-report-v1.0` JSON (`139,273` chars) against `validateExportedReportJson`.
  - `P6-11`: Cross-format consistency verified across Model, JSON, PDF, and DOCX (`StudentService`, `29/100`, `DynamicClient.java`).
  - `P6-12`: 65-component, 90-edge, 137-character path stress test rendered cleanly (`29` PDF pages, `34,699` DOCX bytes).
  - `P6-13/17`, `P6-14/15`, `P6-16`: Verified empty baseline guard, self-exclusion, `+1/-1` component diffs, metric deltas, risk delta (`17 -> 28`), malformed/bad-schema rejection, and unrelated-repository blocking.
  - `P6-07` & `P6-18` (**Live Browser**): Entered Report Preview from Decision Center, rendered all 13 sections & TOC, verified invalid baseline warning UI, downloaded real `.pdf`, `.docx` (verified `+1 embedded PNG` inside `word/media/` via `JSZip`), and `.json` files in Chrome, tested `640x900` mobile layout, with `0` console/page errors.
- **Regression Suites:**
  - `scripts/test-phase5-decision-center.ts`: **8 passed, 0 failed**
  - `scripts/test-phase4-resizable-inspector.ts`: **11/11 passed, 0 failed**
  - `scripts/run_phase5_regression_tests.ts`: **12/12 passed**
  - `scripts/verify_browser_graph.ts`: **Passed** (`0` uncaught/console errors)
  - `scripts/test-phase3-execution-flow.ts`: **13/13 passed, 0 failed**
  - `scripts/test-phase2-springboot.ts`: **9/9 passed, 0 failed**
  - `scripts/test_phase2_java.ts`: **23/23 passed**
  - `scripts/test_phase3_python.ts`: **12/12 passed**
  - `scripts/test_phase4_ts.ts`: **12/12 passed**
  - `scripts/test-cross-engine-parity.ts`: **Passed**
  - Objective 2 backend `python -m pytest -q`: **131 passed, 15 warnings (`0` failed)**

---

## 9. Final Git, Integrity & Repository Size Audit

- **Git Branch & HEAD:** `main` at `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3` (unchanged; zero commits or pushes performed).
- **`git fsck --full --strict`:** Passed (`exit 0`).
- **Before vs. After Repository Size:**
  - Before Phase 6: `29,911,886` bytes (`28.53 MiB`), `583` files, `114` dirs.
  - After Phase 6 (before this report): `30,113,657` bytes (`28.72 MiB`), `592` files, `115` dirs (`+0.19 MiB`).
- **Forbidden Directories (`node_modules`, `.venv`, `dist`):** `0` on Desktop.
- **Live Server & Temp Cleanup:** `%TEMP%\traceiq-phase6-verify` removed (`TMP_REMOVED=True`); ports `5173` and `8001` stopped (`PORTS_5173_8001_LISTENING=0`).
- **Independent Verified Backup (`C:\Users\prana\TRACEIQ-final-verified-backup-20261220`):** Present and untouched.

---

## 10. Known Limitations & Phase 7 Handoff

- **Browser Canvas Diagram in Headless Node:** `diagramRenderer.ts` uses browser `<canvas>` 2D API, so PNG diagram embedding runs in browser exports (verified in `P6-18`) and degrades cleanly without crashing in pure headless Node runs.
- **PDF Width Fit Warning on Very Wide Stress Tables:** `jspdf-autotable` logged `4 units width could not fit page` on two large table passes before auto-wrapping cell text cleanly.
- **Phase 7 Remaining Work:** C# and Go static language analyzer support has not been started in Phase 6 and remains queued for Phase 7 upon user authorization.

---

## 11. Final Verification & Quality Fixes (Issue A & Issue B)

### Issue A — Original PDF Table-Width Warning & Root Cause
- **Original Observation:** In the initial Phase 6 verification run, `jspdf-autotable` logged `Of the table content, 4 units width could not fit page` during two wide table renders (`CurdJavaDemo.zip` report in `P6-08` and the 65-component stress test in `P6-12`).
- **Root Cause:** Unbreakable contiguous source tokens (deep nested paths and long CamelCase/uppercase identifiers exceeding column inner padding) and narrow header columns caused `jspdf-autotable` to expand `minWidth` beyond the assigned printable column widths (`usableW`), exceeding page width by ~4 mm.
- **Exact Correction ([pdfExporter.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/pdfExporter.ts)):**
  - Replaced heuristic `/` breaking with font-metric-aware `wrapTokenToFit()` and `wrapTextForPdfWidth()` using `doc.getTextWidth()`, breaking only tokens wider than column inner bounds cleanly while leaving normal identifiers and numeric values (`29/100`, `17/2`) untouched.
  - Added header minimum-width enforcement plus proportional slack trimming inside `renderTable()` so `sum(colWidths)` deterministically equals printable `usableW` (`182 mm`), enabled `showHead: 'everyPage'` with `margin.bottom: 18`, and sized the Cover disclosure box height dynamically from wrapped line count.
- **Wide-Table, Long-Path & Rendered Page Inspection Results:**
  - **`CurdJavaDemo.zip` (`StudentService`):** `294,412` bytes, `13` pages, **0 table width warnings**.
  - **65-Component Stress Test (90 edges, 137-character paths):** `28` pages, repeating table headers verified (`15` occurrences of `Source Location`), **0 table width warnings**.
  - **Live Browser Export (`Cloud Retail Microservices Platform`):** `92,172` bytes with embedded PNG diagram and **0 browser console warnings or errors**.
  - **Visual Page Inspection:** Rendered PDF pages inspected in headless Chrome showed aligned header bands, dotted TOC leaders (`Page 3..Page 12`), non-clipped tables, crisp static disclosure framing, and footer separation.

### Issue B — Real Microsoft Word DOCX Rendering Validation
- **Rendering Environment Used:** Real **Microsoft Word 16.0** (`C:\Program Files\Microsoft Office\root\Office16\WINWORD.EXE`) via Windows COM automation (`Word.Application`, LibreOffice absent).
- **DOCX Improvements Applied ([docxExporter.ts](file:///C:/Users/prana/OneDrive/Desktop/final%20year%20project/TRACEIQ/src/reporting/docxExporter.ts)):**
  - Added `keepNext: true` on `Heading1` / `Heading2` paragraphs to prevent orphaned section headings at page bottoms.
  - Added `cantSplit: true` and equal percentage column sizing (`WidthType.PERCENTAGE`) across `TableRow`/`TableCell`, plus `makeWordWrappable()` inserting zero-width break opportunities strictly after path slashes (`/` and `\`) inside long >28-char tokens so filenames (e.g., `DynamicClient.java`) stay intact while long paths wrap safely inside cells.
- **Word 16.0 COM Rendering Findings:**
  - Live browser-exported DOCX (`95,030` bytes, `+1` embedded diagram PNG inside `word/media/`) opened cleanly in Microsoft Word 16.0 (`$word.Documents.Open(..., $false, $true)`), executed `$toc.Update()`, `$doc.Fields.Update()`, `$doc.Repaginate()`, and exported cleanly via `ExportAsFixedFormat(..., 17)` to PDF (`425,096` bytes): **`17` rendered pages, `17` editable Word tables, `1` embedded diagram image**.
  - Visual inspection of the Word-rendered PDF confirmed running headers, properly populated Table of Contents with page references (`Pages 2..16`), dotted TOC leaders, purple table headers, clean margins, and zero clipped text.
  - *Noted Minor Observations & Documented Limitations:*
    1. Microsoft Word prompts/requires field updating (`TablesOfContents.Update()` / `Fields.Update()`, enabled via `updateFields: true`) to populate TOC page numbers when first opened interactively; a static Section Directory table immediately follows the TOC so navigation remains usable even before field refresh.
    2. Equal-width percentage sizing (`Math.floor(100 / colCount)%`) in `docxExporter.ts` gives numeric `#` columns the same width as `Summary` columns in 4-column summary tables, though all cell text remains legible without clipping.
    3. Word COM read-only `Documents.Open` threw an ignorable post-export `RPC_E_DISCONNECTED` COM exception on `$doc.Close()` in STA teardown after PDF export had already completed (`SIZE=323,595`–`425,096` bytes); handled safely with COM release guards.

### Updated Complete Verification & Integrity Results (`%TEMP%\traceiq-p6fv-verify`, Removed After Run)

- **`npx tsc -b` & `npm run build`:** Passed (`0` errors; `2254` modules; `docxExporter` `10.78 kB`, `pdfExporter` `13.97 kB`, main `index` `1,523.52 kB`).
- **`scripts/test-phase6-reporting.ts`:** **13 passed, 0 failed** (explicitly enforcing `0` PDF table width warnings + Microsoft Word 16.0 COM rendering validation).
- **Regression Suites:**
  - `scripts/test-phase5-decision-center.ts`: **8 passed, 0 failed**
  - `scripts/test-phase4-resizable-inspector.ts`: **11/11 passed, 0 failed**
  - `scripts/run_phase5_regression_tests.ts`: **12/12 passed**
  - `scripts/verify_browser_graph.ts`: **Passed** (`0` uncaught/console errors)
  - `scripts/test-phase3-execution-flow.ts`: **13/13 passed, 0 failed**
  - `scripts/test-phase2-springboot.ts`: **9/9 passed, 0 failed**
  - `scripts/test_phase2_java.ts`: **23/23 passed**
  - `scripts/test_phase3_python.ts`: **12/12 passed**
  - `scripts/test_phase4_ts.ts`: **12/12 passed**
  - `scripts/test-cross-engine-parity.ts`: **Passed**
  - Objective 2 backend `python -m pytest -q`: **131 passed, 15 warnings (`0` failed)**
- **Final Repository Integrity & Size:**
  - `HEAD` unchanged (`17f5e64a9e4a706ec039f04cef3a685b10e0c6c3` on `main`); zero commits or pushes; `git fsck --full --strict` passed (`exit 0`).
  - Pre-verification baseline: `30,131,024` bytes (`28.74 MiB`), `593` files, `115` dirs. Post-verification (before updating this report): `30,140,974` bytes (`28.74 MiB`), `593` files, `115` dirs.
  - Zero `node_modules`, `.venv`, or `dist` folders on Desktop (`FORBIDDEN_DIRS_COUNT=0`); `%TEMP%\traceiq-p6fv-verify` removed (`TMP_REMOVED=True`); ports `5173`/`8001` stopped (`PORTS_5173_8001_LISTENING=0`); backup `C:\Users\prana\TRACEIQ-final-verified-backup-20261220` intact.
