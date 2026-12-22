# TraceIQ First Project Review — Architecture Slide Integration Report

**Date:** October 12, 2026  
**Presentation:** `reports/first-review/TraceIQ_First_Review_Presentation_Animated.pptx`  
**Inserted Slide:** Slide 06 (between Slide 05 *Objectives* and Slide 07 *System Workflow*)  
**Total Slide Count:** 16 Slides (expanded from 15)

---

## 1. Executive Summary

As requested, a dedicated, animated **System Architecture** slide has been designed and inserted immediately following **Slide 5 (Project Objectives)** in the TraceIQ First Review PowerPoint presentation.

The new slide bridges high-level project goals and low-level pipeline workflow by presenting a clear, left-to-right, 5-stage architectural model:
1. **Repository Input** (`01 • INGESTION`)
2. **Source Analysis** (`02 • SCANNING`)
3. **Architecture Reconstruction** (`⚡ CORE ENGINE` — highlighted primary component)
4. **Graph & Risk Analysis** (`04 • TOPOLOGY`)
5. **Decision Support** (`05 • GOVERNANCE`)

The slide incorporates custom directional connectors (`→`), a prominent **Key Architectural Takeaway** banner, and an entrance animation sequence matching the motion design observed in the reference videos.

All subsequent slide numbering, category section badges, and footer pagination across the entire 16-slide deck have been updated.

---

## 2. Slide Specifications & Visual Design

| Property | Value / Specification |
| :--- | :--- |
| **Slide Position** | **Slide 06 of 16** (Shifting former slides 6–15 to 7–16) |
| **Category Badge** | `06 • SYSTEM ARCHITECTURE` (Calibri 9.5 pt Bold, Navy `#1D4ED8`, Soft Blue Fill `#EFF5FF`, Border `#CBD5E1`) |
| **Slide Title** | **TraceIQ – System Architecture** (Cambria 25 pt Bold, Deep Navy `#16233F`) |
| **Subtitle** | *From source code to architecture insights and change-risk analysis.* (Calibri 11.5 pt, Slate `#5A6472`) |
| **Layout Aspect Ratio** | 16:9 Widescreen (13.33 in × 7.50 in / 960 pt × 540 pt) |
| **Theme / Palette** | Clean academic white background (`#FFFFFF`), light slate cards (`#F8FAFC`), navy blue accents (`#1D4ED8`, `#2563EB`), dark slate typography (`#0F172A`, `#334155`) |
| **Core Engine Callout** | Step 3 highlighted with royal navy border (`#2563EB`, 2.0 pt), soft indigo background (`#EEF4FF`), and prominent `⚡ CORE ENGINE` badge |
| **Connectors** | 4 custom horizontal right arrows (`msoShapeRightArrow`, 18 pt × 12 pt, Royal Blue `#3B82F6`) centered between stages |
| **Takeaway Banner** | Bottom full-width container (`#F1F5F9` fill, `#CBD5E1` border, 4 pt navy left accent bar) summarizing architecture value |
| **Footer** | Left: `TraceIQ • First Project Review (October 2026) | Dept. of CSE&BS, RGMCET (Autonomous)`<br>Right: `06 / 16` |

---

## 3. Five-Stage Conceptual Flow & Codebase Grounding

The diagram directly represents the static analysis pipeline implemented in the TraceIQ codebase:

```
+------------------+       +------------------+       +--------------------------+       +----------------------+       +--------------------+
|  01 • INGESTION  |  -->  |  02 • SCANNING   |  -->  |     ⚡ CORE ENGINE       |  -->  |    04 • TOPOLOGY     |  -->  |  05 • GOVERNANCE   |
| Repository Input |       | Source Analysis  |       | Architecture Reconstruct |       | Graph & Risk Analysis|       |  Decision Support  |
+------------------+       +------------------+       +--------------------------+       +----------------------+       +--------------------+
```

### Stage 1: Repository Input (`01 • INGESTION`)
* **Conceptual Role:** Secure ingestion of target software repository without runtime dependencies.
* **Codebase Implementation:** 
  * Ingestion controller accepts compressed ZIP archives or local folder paths via web UI.
  * Sanitizes paths to eliminate path-traversal vulnerabilities (Zip Slip defense).
  * Catalogs repository file inventory, computes Lines of Code (LOC), and determines language distribution (Java, Python, TypeScript).
* **Output Artifact:** Raw codebase file catalog and metadata inventory.

### Stage 2: Source Analysis (`02 • SCANNING`)
* **Conceptual Role:** Static syntactic inspection and extraction of architectural entities.
* **Codebase Implementation:**
  * Polyglot parsers: Java Spring Boot analyzer (Spring annotations, class hierarchies), Python FastAPI/Flask AST parser (`ast` module, Pydantic schemas, route decorators), TypeScript/Node.js AST parser (Express routing, ES6/CommonJS imports).
  * Manifest parsers: Extracts build metadata from `pom.xml`, `package.json`, and dependency manifests.
  * Captures declarations, imports, and method invocations with exact line-level source provenance.
* **Output Artifact:** Syntactic tokens, declared entities, and raw reference evidence.

### Stage 3: Architecture Reconstruction (`⚡ CORE ENGINE` — Highlighted)
* **Conceptual Role:** Transforming isolated source declarations into a unified system model.
* **Codebase Implementation:**
  * **Canonical Architecture Model (CAM):** Normalizes heterogeneous language artifacts into standard architectural categories: Controllers, Services, Repositories, APIs, and Data Models.
  * **Global Symbol Linker:** Maintains a project-wide registry to resolve cross-file symbol invocations and namespaces.
  * **Disambiguation Engine:** Eliminates naming collisions across subpackages, matches imports to concrete definitions, and filters out noise (comments, docstrings, string literals).
* **Output Artifact:** Standardized Canonical Architecture Model (CAM).

### Stage 4: Graph & Risk Analysis (`04 • TOPOLOGY`)
* **Conceptual Role:** Graph topological computation, risk identification, and visual layout.
* **Codebase Implementation:**
  * Interactive React Flow Directed Acyclic Graph (DAG) canvas with semantic layering, custom styling, search filters, and zoom/pan controls.
  * Topology metrics: Computes in-degree, out-degree, and centrality to identify critical hub components.
  * Structural risk detection: Identifies circular dependency cycles, architectural coupling hotspots, and single points of failure (SPOFs).
* **Output Artifact:** Fully attributed architectural dependency graph and structural risk indicators.

### Stage 5: Decision Support (`05 • GOVERNANCE`)
* **Conceptual Role:** Developer and reviewer decision-making prior to software change deployment.
* **Codebase Implementation:**
  * **Traceable Source Proof:** Every node and dependency edge links directly back to exact source file paths and code snippets in the side-drawer inspector.
  * **Change Impact Simulation:** Predicts blast radius and dependency propagation paths before code edits are deployed.
  * **Architecture Governance:** Evaluates boundary violations and guides safe refactoring and deployment decisions.
* **Output Artifact:** Actionable change risk insights and evidence-backed governance recommendations.

---

## 4. Animation Sequence & Timing

The animations are structured sequentially so the student can explain each stage during the presentation without rushing:

| Seq # | Target Element | Shape Name | Effect Type | Trigger | Duration | Delay | Purpose |
| :---: | :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| **01** | Section Badge | `Rectangle 1` | **Fade** (10) | With Previous | 0.40s | 0.00s | Header entrance |
| **02** | Slide Title | `TextBox 2` | **Fade** (10) | With Previous | 0.40s | 0.00s | Header entrance |
| **03** | Subtitle | `TextBox 3` | **Fade** (10) | With Previous | 0.40s | 0.00s | Header entrance |
| **04** | Card 1 Container | `Rectangle 4` | **Fade** (10) | After Previous | 0.35s | 0.00s | Step 1 reveal |
| **05** | Card 1 Content | `TextBox 5` | **Fade** (10) | With Previous | 0.35s | 0.00s | Step 1 text reveal |
| **06** | Connector Arrow 1 | `Right Arrow 6` | **Wipe** (22) | After Previous | 0.25s | 0.00s | Flow toward Step 2 |
| **07** | Card 2 Container | `Rectangle 7` | **Fade** (10) | After Previous | 0.35s | 0.00s | Step 2 reveal |
| **08** | Card 2 Content | `TextBox 8` | **Fade** (10) | With Previous | 0.35s | 0.00s | Step 2 text reveal |
| **09** | Connector Arrow 2 | `Right Arrow 9` | **Wipe** (22) | After Previous | 0.25s | 0.00s | Flow toward Step 3 |
| **10** | Card 3 Container | `Rectangle 10` | **Float In** (30) | After Previous | 0.40s | 0.00s | **Core Engine emphasis** |
| **11** | Card 3 Content | `TextBox 11` | **Fade** (10) | With Previous | 0.40s | 0.00s | Core Engine text reveal |
| **12** | Connector Arrow 3 | `Right Arrow 12` | **Wipe** (22) | After Previous | 0.25s | 0.00s | Flow toward Step 4 |
| **13** | Card 4 Container | `Rectangle 13` | **Fade** (10) | After Previous | 0.35s | 0.00s | Step 4 reveal |
| **14** | Card 4 Content | `TextBox 14` | **Fade** (10) | With Previous | 0.35s | 0.00s | Step 4 text reveal |
| **15** | Connector Arrow 4 | `Right Arrow 15` | **Wipe** (22) | After Previous | 0.25s | 0.00s | Flow toward Step 5 |
| **16** | Card 5 Container | `Rectangle 16` | **Fade** (10) | After Previous | 0.35s | 0.00s | Step 5 reveal |
| **17** | Card 5 Content | `TextBox 17` | **Fade** (10) | With Previous | 0.35s | 0.00s | Step 5 text reveal |
| **18** | Takeaway Banner Box | `Rectangle 18` | **Float In** (30) | After Previous | 0.45s | 0.10s | Key takeaway summary |
| **19** | Takeaway Accent Bar | `Rectangle 19` | **Fade** (10) | With Previous | 0.45s | 0.00s | Accent bar reveal |
| **20** | Takeaway Text | `TextBox 20` | **Fade** (10) | With Previous | 0.45s | 0.00s | Summary text reveal |

* **Slide Transition:** `Push Left` (`ppEffectPushLeft`, 3853) with duration `0.60s`, maintaining visual continuity with preceding and subsequent slides.

---

## 5. Deck-Wide Pagination & Section Badge Updates

With the insertion of Slide 06, all subsequent slides shifted by +1 and total slide count expanded from 15 to 16. The following updates were verified:

| New Slide # | Title / Topic | Updated Section Badge | Updated Page Number |
| :---: | :--- | :--- | :---: |
| **01** | Title Slide | *(Title Header)* | `01 / 16` |
| **02** | Presentation Agenda | `02   AGENDA` | `02 / 16` |
| **03** | Project Context & Motivation | `03   CONTEXT & PROBLEM` | `03 / 16` |
| **04** | Literature Review & Research Gap | `04   LITERATURE REVIEW` | `04 / 16` |
| **05** | Project Objectives | `05   OBJECTIVES` | `05 / 16` |
| **06** | **TraceIQ – System Architecture** *(NEW)* | **`06 • SYSTEM ARCHITECTURE`** | **`06 / 16`** |
| **07** | Objective 1: System Workflow | `07   SYSTEM WORKFLOW` *(updated from 06)* | `07 / 16` *(updated from 06/15)* |
| **08** | Objective 1: Implementation Details | `08   IMPLEMENTATION` *(updated from 07)* | `08 / 16` *(updated from 07/15)* |
| **09** | Demo: Repository Ingestion & Inventory | `09   DEMONSTRATION` *(updated from 08)* | `09 / 16` *(updated from 08/15)* |
| **10** | Demo: Architecture Graph | `10   DEMONSTRATION` *(updated from 09)* | `10 / 16` *(updated from 09/15)* |
| **11** | Demo: Source Code Evidence | `11   DEMONSTRATION` *(updated from 10)* | `11 / 16` *(updated from 10/15)* |
| **12** | Testing and Results | `12   EVALUATION` *(updated from 11)* | `12 / 16` *(updated from 11/15)* |
| **13** | Challenges and Solutions | `13   ENGINEERING CHALLENGES` *(updated from 12)* | `13 / 16` *(updated from 12/15)* |
| **14** | Current Progress & Future Work | `14   STATUS & ROADMAP` *(updated from 13)* | `14 / 16` *(updated from 13/15)* |
| **15** | Conclusion & Next Steps | `15   CONCLUSION` *(updated from 14)* | `15 / 16` *(updated from 14/15)* |
| **16** | Thank You & Discussion | *(Closing Header)* | `16 / 16` *(updated from 15/15)* |

---

## 6. Verification & Quality Assurance

1. **PowerPoint COM Automation Integrity:**
   * Script executed via native Windows COM automation (`PowerPoint.Application 16.0`).
   * No shape overlapping, text clipping, or missing font styles.
2. **Visual Inspection:**
   * High-resolution preview rendered and inspected at `reports/first-review/slides_preview_animated/slide_06.png`.
   * Directional right arrows (`msoShapeRightArrow`, 33) verified centered and distinct.
   * Highlighted border and soft background tint on Card 3 verified.
3. **Playback & Transition Verification:**
   * Full slideshow playback run tested across all 16 slides via `scratch/test_slideshow_playback.ps1`.
   * Sequential reveal sequence verified through timeline inspection.
4. **Preservation of Existing Assets:**
   * All original student names, roll numbers, guide details, project objectives, screenshots, and evaluation tables preserved without unwanted modification.
