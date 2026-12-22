# TraceIQ — Phase 1 UI and Semantic Consistency Verification Report

**Target Validation Case:** `CurdJavaDemo` (`testing files/CurdJavaDemo.zip` — StudentService repository: **20 entities**, **21 relationships**)  
**Verification Date:** 2026-12-03  
**Scope:** Read-only inspection and semantic verification of `GraphProjectionService` (TypeScript & Python), UI views, SPOF semantics, duplicate risk findings, and cross-module consistency.  
**Constraints Observed:** Zero modifications to source code, risk formulas, SPOF algorithms, simulator attribution, or UI styling. Phase 2 was not implemented.

---

## Executive Summary

Phase 1's `GraphProjectionService` successfully isolates the 21 original `CurdJavaDemo` relationships into **7 `dependency` relationships** (`1 USES`, `5 CALLS`, `1 QUERIES`) and **14 `apiExposure` relationships** (`EXPOSES`), with `0 containment` and `0 other`, in both TypeScript (`src/engine/graphProjectionService.ts`) and Python (`objective2/backend/app/services/graph_projection_service.py`), while preserving 100% of original entities and relationships.

However, deep verification against the `CurdJavaDemo` repository uncovered **six critical semantic and cross-module consistency issues**:

1. **Non-Deduplicated Caller Adjacency in TS Engine (`objective2AnalysisEngine.ts`):** Parallel dependency edges between the same component pair (`StudentService -> StudentRepo` via both `USES` and `CALLS`) are stored twice in `inAdj['studentrepo']`, causing `StudentRepo` to report **2 direct callers (`["studentservice", "studentservice"]`)** instead of **1 distinct caller (`StudentService`)** across SPOF analysis, component metrics, Risk Analysis, and Decision Center UIs.
2. **Duplicate High-Risk Dependency Presentation & Double Score Attribution (`RiskAnalysisPage.tsx`, `objective2AnalysisEngine.ts`, `simulation_service.py`):** `StudentService -> StudentRepo` appears twice in `high_risk_dependencies` (`USES` and `CALLS`). Because `RiskAnalysisPage.tsx` omits relationship `type` and hardcodes `evidenceFile: 'relationship-contract'`, the UI renders two visually identical findings, and both risk engines apply `2 * 3.5 = 7.0` points for the same pair.
3. **UI Pages Bypassing `GraphProjectionService`:** `DependenciesPage.tsx`, `ExecutiveOverviewPage.tsx`, `ArchitectureDetailsPanel.tsx`, and `ServiceNode.tsx` still count raw `model.relationships` (21) or classify `USES` under `"Database Links"` without consulting `GraphProjectionService`.
4. **TS vs. Python Engine Divergence (`21.3` LOW vs. `47.0` MEDIUM; `1` SPOF vs. `3` SPOFs):** TS uses **Tarjan undirected articulation points** (`1` SPOF: `StudentRepo`) and retains parallel edges (`E_dep = 7`), whereas Python uses **`nx.DiGraph()`** (collapsing parallel edges to `E_dep = 6`), **directed counterfactual reachability + shared terminal sink heuristic** (`3` SPOFs: `StudentService`, `StudentRepo`, `Student`), and actual connected component counts (`P = 16` vs. hardcoded `P = 1` in TS).
5. **Python Backend Pydantic Schema Rejection on Real TS Models (`schemas.py`):** `objective2/backend/app/models/schemas.py` types `ArchitectureRelationship.confidence` as `Optional[float]`, whereas `reconstructArchitecture()` emits string literals (`'HIGH' | 'MEDIUM' | 'LOW'`), causing 21 `float_parsing` validation errors if a real frontend-extracted `CurdJavaDemo` payload is posted directly to `/api/v1/analyze`.
6. **Upstream Extractor Duplication & Static-vs-Runtime Labeling:** Dual execution of `javaMavenAnalyzer.ts` and `codebaseAnalyzer.ts` with differing `sanitizeId()` logic duplicates the 7 Spring endpoints into 14 `API` entities (`14 EXPOSES` edges), and field/type references (`StudentController -> StudentService`, `StudentRepo -> Student`, `StudentController -> Student`) are emitted as `CALLS` relationships.

---

## 1. Relationship Classification & Source Evidence Verification (`CurdJavaDemo`)

### 1.1 Projection Inventory Summary
Across `testing files/CurdJavaDemo.zip`, both TypeScript `GraphProjectionService.projectRelationships()` and Python `GraphProjectionService.project_relationships()` produce identical partition counts:

| Projection Category | Count | Edge Types Included | Preserved in Model? |
|:---|:---:|:---|:---:|
| **`dependency`** | **7** | `USES` (1), `CALLS` (5), `QUERIES` (1) | Yes (100%) |
| **`containment`** | **0** | — | Yes (100%) |
| **`apiExposure` / `api_exposure`** | **14** | `EXPOSES` (14) | Yes (100%) |
| **`other`** | **0** | — | Yes (100%) |
| **Total Relationships** | **21** | **All original IDs, evidence, metadata retained** | **21 / 21 (100%)** |

### 1.2 Detailed Evidence Audit of Requested Relationships

| Relationship | Original Type | Source → Target | Extraction Method (Code Location) | Evidence File & Line Range | Actual Code Snippet | Projection Category | Semantic Nature |
|:---|:---:|:---|:---|:---|:---|:---|:---|
| **StudentService → StudentRepo (`USES`)** | `USES` | `studentservice` → `studentrepo` | `Java Field AST Analyzer` (`javaMavenAnalyzer.ts:1597`) | `StudentService.java` line `19` | `private StudentRepo studentRepo;` | `dependency` | **Static dependency (field declaration / Spring constructor injection binding).** Does not prove an invocation site by itself; runtime invocation occurs separately at lines 30, 36, 43, 50, 55, 59, 70, 75, 80. |
| **StudentService → StudentRepo (`CALLS`)** | `CALLS` | `studentservice` → `studentrepo` | `Java Method Call AST Parser` (`javaMavenAnalyzer.ts:1726`) | `StudentService.java` line `30` | `Student studentservice = studentRepo.save(studentReq);` | `dependency` | **Runtime in-process interaction** (method call on injected Spring Data JPA repository proxy). *Companion edge to the `USES` edge above.* |
| **StudentService → Student (`CALLS`)** | `CALLS` | `studentservice` → `student` | `Java Method Call AST Parser` (`javaMavenAnalyzer.ts:1726`) | `StudentService.java` line `29` | `studentReq.setDeleted(false);` | `dependency` | **Runtime in-process POJO / JPA `@Entity` method call.** Executes at runtime inside the JVM process, not an inter-service network call (`Student` is a domain entity class in `entity/Student.java`, typed as `Service`). |
| **StudentRepo → MySQL (`QUERIES`)** | `QUERIES` | `studentrepo` → `mysql-database-student` | `Spring Data JPA Extractor` (`javaMavenAnalyzer.ts:1749`) | `StudentRepo.java` lines `11–17` | `public interface StudentRepo extends JpaRepository<Student , Long>{ ... }` | `dependency` | **Framework-mediated runtime datastore dependency** inferred statically from `JpaRepository<Student, Long>` + `application.properties` (`jdbc:mysql://localhost:3306/student`). |
| **StudentController → API endpoints (`EXPOSES`, 14 edges)** | `EXPOSES` | `studentcontroller` → 14 `API` entities (7 routes × 2 extractors) | `Spring Route Extractor` (`javaMavenAnalyzer.ts:1682` & `codebaseAnalyzer.ts:2965`) | `StudentController.java` lines `23–29`, `31–39`/`30–39`, `41–46`/`40–46`, `49–55`/`48–55`, `57–63`, `65–73`, `76–84`/`75–84` | `@PostMapping("/create")`, `@GetMapping("/get")`, `@GetMapping("/getAll")`, `@DeleteMapping("/delete/{id}")`, `@DeleteMapping("/deleteall")`, `@PutMapping("/update/{id}")`, `@PatchMapping("/soft-delete/{id}")` | `apiExposure` (TS) / `api_exposure` (Py) | **API exposure** (HTTP boundary declaration). Represents endpoints exposed by the controller, not outbound service calls. |

### 1.3 Additional Dependency Edges Present in `CurdJavaDemo` (Static References Labeled `CALLS`)
Inspection of all 7 `dependency` relationships revealed three additional `CALLS` edges extracted from static declarations/type references:
1. **`StudentController → StudentService` (`rel-studentcontroller-studentservice-CALLS`)**: Extracted by `Java Field AST Analyzer` (`javaMavenAnalyzer.ts:1586-1597`), evidence `StudentController.java:17` (`private StudentService studentService;`). Note that `javaMavenAnalyzer.ts:1586` classifies any field in a `@RestController` as `'CALLS'` rather than `'USES'`. Thus, the edge evidence is a **static field declaration**, even though actual runtime calls (`studentService.StudentCreate(...)`, etc.) exist at lines 25, 34, 44, 52, 60, 68, 79.
2. **`StudentRepo → Student` (`rel-studentrepo-student-CALLS`)**: Extracted by `Spring Dependency Injection Extractor` (`codebaseAnalyzer.ts:3001-3017`), evidence `StudentRepo.java:11–17` (`public interface StudentRepo extends JpaRepository<Student , Long>{...}`). This is a **static generic type parameter reference**, not a runtime call, mislabeled as `CALLS`.
3. **`StudentController → Student` (`rel-studentcontroller-student-CALLS`)**: Extracted by `Spring Dependency Injection Extractor` (`codebaseAnalyzer.ts:3001-3017`), evidence `StudentController.java:23–29` (`@PostMapping("/create") public ResponseEntity<Student> StudentCreate(@RequestBody Student student)...`). This is a **static DTO/entity type reference** in a method signature, not an inter-service call, mislabeled as `CALLS`.

### 1.4 Root Cause of 14 API Entities (`EXPOSES`) Instead of 7
Both `javaMavenAnalyzer.ts:1641` and `codebaseAnalyzer.ts:2921` extract the same 7 `@*Mapping` routes from `StudentController.java`. However:
- `javaMavenAnalyzer.ts:1068` defines `sanitizeId()` with `.replace(/-+/g, '-')` (producing `api-post-api-student-create`).
- `codebaseAnalyzer.ts:4271` defines `sanitizeId()` **without** collapsing consecutive hyphens (producing `api-post--api-student-create`).

Because the IDs differ by a double hyphen `--`, deduplication fails and 14 `API` entities + 14 `EXPOSES` relationships are created for 7 HTTP endpoints.

---

## 2. Graph and Dependency Page Consistency Verification

| Check Item | Observed Behavior | Status | Evidence & File Locations |
|:---|:---|:---:|:---|
| **Architecture Graph displays all 20 components & 21 relationships** | `ArchitecturePage` header shows `20 Components • 21 Relationships`. `computeBaseGraphLayout` and `decorateGraphVisuals` map all 20 `entities` to nodes and all 21 `relationships` to edges without filtering when filters are `'ALL'`. `ArchitectureTopologyPage` likewise shows `20 Nodes`, `21 Edges`. | **PASS** | `src/components/pages/ArchitecturePage.tsx:59-88`, `src/engine/graphLayout.ts:771-938`, `src/components/pages/decision/ArchitectureTopologyPage.tsx:71-90` |
| **Dependencies Page displays all 21 original relationships without losing provenance** | `DependenciesPage` sets `relationships = model.relationships || []` (21 rows) and displays `source`, `target`, `type`, `protocol`, `confidence`, `file`, `method`, and `snippet`. **Minor provenance gap:** neither the table row nor the citation modal displays `sourceEvidence.line` or `lineRange` (whereas `EvidencePage` and `ArchitectureDetailsPanel` do). | **PARTIAL PASS** | `src/components/pages/DependenciesPage.tsx:33, 191-265, 299-334` |
| **Dependency analytics use only the `dependency` projection** | **Engine level:** YES — `Objective2AnalysisEngine` and Python `AnalysisPipeline` / `GraphService` isolate the 7 `dependency` edges via `GraphProjectionService`.<br/>**UI level:** NO — zero files in `src/components/` import `GraphProjectionService`. UI summary counters read raw `model.relationships`. | **FAIL (UI)** | `Select-String "GraphProjectionService" src/components/**/*.tsx` (0 matches); `src/components/pages/DependenciesPage.tsx:33-42` |
| **API exposure (`EXPOSES`) excluded from ordinary dependency metrics** | **Engine level:** Excluded (`E_dep = 7` in TS; `6` collapsed edges in Python).<br/>**UI level:** Conflated in 4 UI places:<br/>1. `DependenciesPage.tsx:97-98, 275`: KPI card `"Total Connections: 21"` and table footer `"Showing 21 of 21 dependencies"`.<br/>2. `ExecutiveOverviewPage.tsx:85-87`: Header badge displays `"21 Dependencies"` while KPI cards show `density = 1.8%` and `avgDegree = 0.70` computed on `E_dep = 7`.<br/>3. `ArchitectureDetailsPanel.tsx:205, 423`: `StudentController` shows `"Outgoing Dependencies (16)"` (2 dependency + 14 `EXPOSES`).<br/>4. `ServiceNode.tsx:126-129` + `graphLayout.ts:808`: `StudentController` node badge shows `"16 out"`. | **FAIL (UI)** | `src/components/pages/DependenciesPage.tsx:97-98, 275`; `src/components/pages/decision/ExecutiveOverviewPage.tsx:85-87`; `src/components/details/ArchitectureDetailsPanel.tsx:204-205, 423`; `src/engine/graphLayout.ts:807-808` |
| **Displayed counts calculated from correct projection** | In `DependenciesPage.tsx:36-39`:<br/>• `"Service Calls"` = `5` (counts `type === 'CALLS'` only; omits `USES` and `QUERIES`).<br/>• `"Database Links"` = `2` (checks `QUERIES || USES || CONNECTS_TO` without checking target `type === 'Database'`, wrongly counting `StudentService -> StudentRepo [USES]` as a database link alongside `StudentRepo -> MySQL [QUERIES]`). | **FAIL (UI)** | `src/components/pages/DependenciesPage.tsx:36-39, 102-112` |

---

## 3. Investigation of Duplicate Risk Findings (`StudentService → StudentRepo`)

### 3.1 Root Cause Determination
On the Risk Analysis page (`src/components/pages/RiskAnalysisPage.tsx`), `StudentService → StudentRepo` appears **twice** in the Findings table with identical visible titles:
- Row A: `High-Risk Dependency: StudentService → StudentRepo` (`CRITICAL`, `Coupling`, `2 callers`)
- Row B: `High-Risk Dependency: StudentService → StudentRepo` (`CRITICAL`, `Coupling`, `2 callers`)

**Confirmed Origin:** These two findings originate from **two distinct extracted relationship records representing different relationship types connecting the same `(source, target)` component pair**:

1. **`rel-studentservice-studentrepo-USES`** (`type: "USES"`, `protocol: "Spring Data JPA Injection"`, `confidence: "HIGH"`)
   - Evidence: `StudentService.java`, line `19` (`private StudentRepo studentRepo;`, method: `Java Field AST Analyzer`)
   - Risk evaluation (TS): `0.2 (base) + 0.35 (target SPOF) + 0.25 (target CRITICAL) = 0.80` (`CRITICAL`)
2. **`rel-studentservice-studentrepo-CALLS`** (`type: "CALLS"`, `protocol: "Java In-Process Method Call"`, `confidence: "MEDIUM"`)
   - Evidence: `StudentService.java`, line `30` (`Student studentservice = studentRepo.save(studentReq);`, method: `Java Method Call AST Parser`)
   - Risk evaluation (TS): `0.2 (base) + 0.35 (target SPOF) + 0.25 (target CRITICAL) = 0.80` (`CRITICAL`)

They are **not** duplicate risk-rule executions on one edge, nor identical duplicate extractions of the same line.

### 3.2 Why the UI & Risk Score Mishandle This Case
1. **UI Loss of Distinguishing Context (`RiskAnalysisPage.tsx:188-215`):**
   - `title` is constructed solely from names: `` `High-Risk Dependency: ${srcEnt?.name} → ${tgtEnt?.name}` `` (line `197`), omitting `dep.type` (`USES` vs `CALLS`) and `dep.protocol`.
   - `evidenceFile` is hardcoded to `'relationship-contract'` (line `204`) instead of reading the relationship's actual `sourceEvidence.file` and `lineRange`.
   - Consequently, both rows appear identical to the user in both the table and progressive-disclosure modal.
2. **Duplicate Score Attribution (`objective2AnalysisEngine.ts:51-54` & `simulation_service.py:47-51`):**
   - Both engines compute the high-risk dependency penalty as `min(15.0, highRiskDeps.length * 3.5)`.
   - Because `high_risk_dependencies` is keyed per relationship rather than deduplicated/aggregated per component pair for structural risk scoring, `(StudentService, StudentRepo)` receives `2 × 3.5 = 7.0` points instead of `3.5` points (inflating the TS structural risk score by `+3.5` pts from `17.8` to `21.3`).
   - Note that Python `RiskService.analyze_dependency_risks` (`risk_service.py:46`) also receives all 7 `dep_relationships` and therefore scores both `rel-studentservice-studentrepo-USES` (`0.65`, `HIGH`) and `rel-studentservice-studentrepo-CALLS` (`0.65`, `HIGH`), contributing twice to Python's `high_risk_dependencies` count (`6` high/critical edges instead of `5` unique pairs).

---

## 4. SPOF Semantics & Distinct Callers vs. Relationship Count Verification

### 4.1 Dependency Graph Reconstruction for `CurdJavaDemo`
The isolated `dependency` projection ($V = 20$, $E_{dep} = 7$ directed multi-edges / $6$ simple directed edges) contains **15 isolated nodes** (14 `API` endpoints + `CurdJavaDemoApplication`) and **1 connected 5-node component**:

```mermaid
flowchart LR
    SC["StudentController<br/>(Service)"] -->|"CALLS (L17 field)"| SS["StudentService<br/>(Service)"]
    SC -->|"CALLS (L23-29 type ref)"| ST["Student<br/>(Service / @Entity)"]
    SS -->|"USES (L19 field)<br/>CALLS (L30 .save())"| SR["StudentRepo<br/>(Service / JpaRepo)"]
    SS -->|"CALLS (L29 .setDeleted())"| ST
    SR -->|"CALLS (L11-17 generic)"| ST
    SR -->|"QUERIES (L11-17 JpaRepo)"| DB[("MySQL Database<br/>(Database)")]
```

### 4.2 Why `StudentRepo` Qualifies as a SPOF & Counterfactual Reachability Check
Removing `StudentRepo` from the dependency graph yields consistent SPOF status under **both** graph formulations, for structurally verifiable reasons:

- **In TypeScript (`objective2AnalysisEngine.ts:272-338`, Undirected Tarjan Articulation Point):**
  - On the undirected projection of $G_{dep}$, `{StudentController, StudentService, Student}` forms a cycle/triangle (`SC—SS`, `SS—ST`, `SC—ST`), and `StudentRepo` connects `{StudentService, Student}` to the leaf node `MySQL Database (student)`.
  - Baseline undirected connected components = **16** (15 isolated singletons + 1 five-node core cluster).
  - Counterfactual removal of `StudentRepo` increases undirected connected components to **17**, partitioning the core cluster into `["studentservice", "student", "studentcontroller"]` and isolated `["mysql-database-student"]`.
  - Therefore, `StudentRepo` is the **only** undirected articulation point (`isCut = {'studentrepo'}`).
- **In Python (`spof_service.py:7-155`, Directed Counterfactual Reachability + Shared Sink Rule):**
  - Baseline directed reachable pairs $|R_G| = 9$: `(SC→SS), (SC→ST), (SC→SR), (SC→MySQL), (SS→SR), (SS→ST), (SS→MySQL), (SR→ST), (SR→MySQL)`.
  - Removing `StudentRepo` ($G' = G \setminus \{\text{studentrepo}\}$) severs **2 transitive directed pairs** ($s \ne \text{studentrepo}, t \ne \text{studentrepo}$):
    1. `studentcontroller → mysql-database-student` (path `studentcontroller → studentservice → studentrepo → mysql-database-student`)
    2. `studentservice → mysql-database-student` (path `studentservice → studentrepo → mysql-database-student`)
  - No alternate directed path exists to `mysql-database-student`. Hence `StudentRepo` is confirmed as `is_spof = True` (`spof_type = "TRANSIT"`, `severity = "HIGH"`).

### 4.3 Influence of API Exposure & Static-Only Relationships on SPOF Results
- **API Exposure (`EXPOSES`) Influence:** **NONE (0 impact).** All 14 `EXPOSES` edges are excluded by `GraphProjectionService` before SPOF detection in both TypeScript and Python. All 14 `API` nodes have degree `0` in $G_{dep}$.
- **Static-Only Relationship Influence:** **SIGNIFICANT.**
  1. `StudentService → StudentRepo (USES)` (static field declaration) creates a **second parallel edge** from `studentservice` to `studentrepo`. In TypeScript, this inflates `StudentRepo`'s `in_degree`, `affected_components_count`, and `severed_components` from `1` to `2` (`["studentservice", "studentservice"]`).
  2. `StudentController → StudentService (CALLS, line 17 field)` + `StudentController → Student (CALLS, method signature type ref)` + `StudentRepo → Student (CALLS, JpaRepository<Student, Long> generic arg)` directly alter SPOF outcomes:
     - In **TS**, the static `StudentController → Student` edge closes an undirected triangle (`SC—SS—ST—SC`), preventing `StudentService` from being detected as an undirected articulation point even though **directed** traffic from `StudentController` to `StudentRepo` and `MySQL` passes exclusively through `StudentService`!
     - In **Python**, the static `StudentRepo → Student` and `StudentController → Student` edges give the POJO `Student` `in_degree = 3` (`out_degree = 0`), triggering `is_shared_sink_spof` (`spof_service.py:71-74`) and classifying a plain Java `@Entity` class (`Student`) as a `SHARED_DATASTORE` SPOF!

### 4.4 Additional Verification — SPOF Candidates: Incoming Edges vs. Distinct Callers

Every component with incoming dependency edges (all SPOF candidates in `CurdJavaDemo`) was evaluated:

| Candidate Component | Incoming Dep-Edge Count | Distinct Direct Upstream Components | Duplicate `(source, target)` Pairs | TS `is_spof` (Undirected Cut Vertex) | TS `affected_components_count` / Reported Callers | Python `is_spof` (Directed Counterfactual + Sink) | Python `affected_components_count` / `disconnected_paths_count` |
|:---|:---:|:---:|:---|:---:|:---|:---:|:---:|
| **`StudentRepo`** (`studentrepo`) | **2** | **1** (`studentservice`) | **`studentservice → studentrepo`** (`USES` + `CALLS`) | **`true`** (`HIGH`, `TRANSIT`) | **`2`** (`["studentservice", "studentservice"]`) *(Duplicate bug)* | **`true`** (`HIGH`, `TRANSIT`) | **`3`** (`mysql-database-student`, `studentcontroller`, `studentservice`) / `2` paths |
| **`StudentService`** (`studentservice`) | **1** | **1** (`studentcontroller`) | None | `false` *(masked by undirected triangle via `Student`)* | `1` (`["studentcontroller"]`) | **`true`** (`HIGH`, `TRANSIT`) | **`3`** (`mysql-database-student`, `studentcontroller`, `studentrepo`) / `2` paths |
| **`Student`** (`student`) | **3** | **3** (`studentcontroller`, `studentrepo`, `studentservice`) | None | `false` *(triangle & leaf in undirected)* | `3` (`["studentservice", "studentrepo", "studentcontroller"]`) | **`true`** (`HIGH`, `SHARED_DATASTORE`) | **`3`** (`studentcontroller`, `studentrepo`, `studentservice`) / `3` paths |
| **`MySQL Database`** (`mysql-database-student`) | **1** | **1** (`studentrepo`) | None | `false` | `1` (`["studentrepo"]`) | `false` *(direct_callers = 1 < 2)* | `0` / `0` |

### 4.5 Algorithmic Basis & UI Misrepresentation of Multiple Edges as Independent Callers
1. **Is SPOF based on counterfactual reachability or heuristics?**
   - **Python (`spof_service.py`):** **Actual directed counterfactual reachability** ($G' = G \setminus \{v\}$, checking `nx.has_path(G_sub, s, t)` for all baseline reachable pairs) for `TRANSIT` SPOFs (`StudentRepo`, `StudentService`), **combined with a degree-based heuristic** (`(entity.type in ("Database", "External System") or G.out_degree(v) == 0) and len(direct_callers) >= 2`) for `SHARED_DATASTORE` SPOFs (which flags `Student`).
   - **TypeScript (`objective2AnalysisEngine.ts:272-338`):** **Tarjan's undirected articulation-point (cut-vertex) algorithm** — **NOT** counterfactual directed reachability and **NOT** degree heuristics. Furthermore, it populates `severed_components` using raw `inAdj[v]` (`callers = inAdj.get(e.id) || []`) instead of computing components isolated by removing `v`!
2. **Confirmed UI instances describing multiple edges from one component (`StudentService → StudentRepo`) as multiple independent callers:**
   - **`RiskAnalysisPage.tsx:78`:** For `StudentRepo`, renders: `"Structural bottleneck bridging disjoint subgraphs. Failure directly isolates 2 dependent component(s)."` and displays `2 callers` in the `In-Degree / Blast` column (`spof.affected_components_count = 2`).
   - **`Objective4DecisionEngine.ts:135-136, 204-206` & `ServiceInsightsPage.tsx:146-148, 196`:**
     - `ServiceInsightsPage` displays `Incoming Callers: 2` (`"Direct consumers"`) and lists **`StudentService` twice** under `"Direct Incoming Callers (2)"`.
     - `whyExplanation` reads: `"...because 2 direct caller(s) require it, it represents an architectural Single Point of Failure (SPOF)..."`.
     - `recommendedChecks[0]` literally prints: `"Review contract and interface stability for 2 dependent caller service(s): StudentService, StudentService."`
   - **`ChangePropagationPage.tsx:125-129`:** Renders `"2. Directly Affected Callers (2)"` and displays `"StudentService, StudentService"`.
   - **`RiskPrioritiesPage.tsx:193`:** Shows `Direct Dependents: 2` for `StudentRepo`.
   - **`ImpactAnalysisPage.tsx:144`:** Shows `2 direct callers + 0 transitive` for `StudentRepo` (since `upstream_callers_count` is `2` via deduplicated BFS `[studentservice, studentcontroller]`, `2 - 2 = 0` transitive, hiding `StudentController` as a transitive caller!).

---

## 5. Cross-Module Consistency Matrix

Comparison across all TraceIQ modules for `CurdJavaDemo.zip`:

| Metric / Aspect | Underlying Reconstructed Model | Architecture Graph (`ArchitecturePage`) | Dependencies Page (`DependenciesPage`) | Risk Analysis Page (`Objective2AnalysisEngine` TS) | Decision Center (`Objective4DecisionEngine` TS) | Python Backend (`AnalysisPipeline` / `SimulationService`) |
|:---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Entity Count** | **20** | **20** | N/A (references 20 nodes) | **20** | **20** | **20** *(Pydantic fails on string `confidence` unless coerced; see §5.1)* |
| **Original Relationship Count** | **21** | **21** | **21** | **21** (preserved in `.architecture`) | **21** (header shows `"21 Dependencies"`) | **21** (preserved in `.architecture`) |
| **Dependency Edges Analyzed** | `7` (`USES`:1, `CALLS`:5, `QUERIES`:1) | Displays all `21` edges | Displays all `21`; labels `21` as dependencies; `"Database Links"`=`2` | **7** (multi-edge adjacency preserves both `USES` & `CALLS`) | **7** (delegates to TS Obj2 engine) | **6** in `nx.DiGraph` (`USES`+`CALLS` collapsed); **7** in `RiskService` |
| **Density / Avg Degree** | — | — | — | `1.8%` (`0.018`) / `0.70` | `1.8%` / `0.70` | `1.58%` (`0.0158`) / `0.60` |
| **Cyclomatic Complexity** | — | — | — | **`1`** (hardcodes `P = 1`) | **`1`** | **`18`** (`M = 6 - 20 + 2*16`) |
| **SPOF Count (`is_spof`)** | — | — | — | **1** (`StudentRepo`) | **1** (`StudentRepo`) | **3** (`StudentService`, `StudentRepo`, `Student`) |
| **`StudentRepo` Direct Callers** | 1 distinct (`StudentService`), 2 edges | 2 incoming edges shown | 2 incoming edges shown | **2** (`["studentservice", "studentservice"]`) | **2** (`StudentService, StudentService`) | **1** (`["studentservice"]`, due to `DiGraph` collapse) |
| **High-Risk Dep Findings (`CRITICAL`+`HIGH`)** | — | — | — | **2** (`StudentService → StudentRepo` `USES` [0.8] & `CALLS` [0.8]) | N/A (component-centric) | **6** (`3`→`Student` [0.75 CRITICAL], `2`→`StudentRepo` [0.65 HIGH], `1`→`StudentService` [0.65 HIGH]) |
| **Critical Components (`CRITICAL` tier)** | — | — | — | **2** (`Student`: 0.77, `StudentRepo`: 0.72) | **2** (`Student`: 77/100, `StudentRepo`: 72/100) | **1** (`Student`: 0.70; `StudentRepo` is `HIGH` at `0.6549`) |
| **Structural Risk Score** | — | — | — | **`21.3 / 100` (`LOW`)** | **`21.3 / 100` (`LOW`)** | **`47.0 / 100` (`MEDIUM`)** |

### 5.1 Critical Cross-Engine Schema Incompatibility Discovered
During live parity execution of the Python backend on the TypeScript-extracted `CurdJavaDemo` JSON model:
- `reconstructArchitecture()` produces `ArchitectureRelationship.confidence` as string enum `'HIGH' | 'MEDIUM' | 'LOW'` (`src/types/architecture.ts:56, 107`).
- `objective2/backend/app/models/schemas.py:49` defines `confidence: Optional[float] = 1.0`.
- Submitting the TS `CurdJavaDemo` model to Python `ArchitectureModel(**data)` / `/api/v1/analyze` triggers **21 Pydantic `ValidationError` (`float_parsing`)** errors (`Input should be a valid number, unable to parse string as a number, input_value='HIGH'`).
- Note also that `objective2/backend/app/services/graph_service.py` constructs a simple `nx.DiGraph`, silently collapsing parallel edges `(u, v)` with distinct types (`USES` and `CALLS`) into a single edge.

---

## 6. Tests & Verification Commands Executed

All tests and verification scripts were executed during this audit on the untouched workspace:

1. **TypeScript Graph Projection Suite (`npx tsx scripts/test-graph-projections.ts`):**
   - **Result:** **PASS** — 10/10 projection topologies passed, metadata retention verified, Objective 2 isolation verified.
2. **Real Repository Projection Validation (`npx tsx scripts/test-real-repo-projections.ts`):**
   - **Result:** **PASS** — `CurdJavaDemo.zip` (20 entities, 21 rels $\to$ 7 dep, 14 apiExposure), `microservices-demo-main.zip` (29 entities, 43 rels $\to$ 41 dep, 1 apiExposure, 1 other), `startupsense-main.zip` (45 entities, 48 rels $\to$ 28 dep, 19 apiExposure, 1 other); 100% conservation & model retention.
3. **Objective 2 Python Pytest Suite (`objective2\backend\.venv\Scripts\python.exe -m pytest -o pythonpath=objective2/backend objective2/backend/tests -v`):**
   - **Result:** **63 / 63 PASSED** (including 6/6 in `test_graph_projections.py`).
4. **Live `CurdJavaDemo.zip` AST Extraction & Cross-Engine Audit (stdin TypeScript + Python verification scripts):**
   - Verified all 20 entity IDs/files/types, all 21 relationship `sourceEvidence` records and Java source lines inside `CurdJavaDemo.zip`, TS `Objective2AnalysisEngine` + `Objective4DecisionEngine` metrics, Python `AnalysisPipeline` + `SimulationService` metrics (with `confidence` coerced in-memory), counterfactual directed & undirected partitions, and distinct-caller vs. edge counts.

---

## 7. Required Corrections (For Subsequent Remediation Phases)

No source files were altered in this verification phase. The following targeted corrections are recommended for upcoming remediation work:

1. **Deduplicate Direct Callers / Dependencies in TS Adjacency Construction (`src/engine/objective2AnalysisEngine.ts:86-99, 238-259, 315-338`):**
   - Maintain a deduplicated set of adjacent component IDs per node for `direct_callers`, `direct_dependencies`, `in_degree`, `out_degree`, `severed_components`, and `affected_components_count`, while keeping multi-edge provenance separately where needed (or clarify edge count vs. distinct component count).
   - Ensure `severed_components` and `affected_components_count` reflect distinct impacted components rather than repeating `["studentservice", "studentservice"]`.
2. **Resolve Duplicate Findings Presentation & Score Double-Counting (`src/components/pages/RiskAnalysisPage.tsx:188-215`, `src/engine/objective2AnalysisEngine.ts:51-54`, `objective2/backend/app/services/simulation_service.py:47-51`):**
   - In `RiskAnalysisPage.tsx`, display `dep.type` (e.g., `USES` vs `CALLS`), protocol, and actual `sourceEvidence.file:lineRange` (or group/aggregate parallel relationships per `(source_id, target_id)` pair while listing all contributing relationship evidences).
   - Aggregate high-risk dependency scoring by unique `(source_id, target_id)` component pair so multiple relationship types between the same two components do not double-charge the composite structural risk score.
3. **Align SPOF Algorithm Semantics Between TS & Python (Phase 2 / Algorithmic Parity):**
   - Replace TS's undirected Tarjan articulation-point check (`objective2AnalysisEngine.ts:272-338`) with **directed counterfactual reachability** matching Python's `SpofService.detect_spofs`, and fix TS's hardcoded `weakly_connected_components: 1` (`P`) in cyclomatic complexity.
   - Refine Python's `is_shared_sink_spof` rule (`spof_service.py:71-74`) and TS/Python entity classification so plain domain DTO/@Entity classes (e.g., `Student` POJO) are not classified as `SHARED_DATASTORE` SPOFs solely because `out_degree == 0`.
4. **Preserve Multi-Edges in Python `GraphService` (`objective2/backend/app/services/graph_service.py:20`) or Track Edge Multiplicity Explicitly:**
   - Currently `nx.DiGraph()` silently overwrites `rel-studentservice-studentrepo-USES` with `rel-studentservice-studentrepo-CALLS`, making Python `E_dep = 6` while TS `E_dep = 7`. Document or unify edge-collapsing vs. multigraph aggregation across both engines.
5. **Migrate UI Pages to `GraphProjectionService` (`DependenciesPage.tsx`, `ExecutiveOverviewPage.tsx`, `ArchitectureDetailsPanel.tsx`, `graphLayout.ts`):**
   - Update `DependenciesPage.tsx` summary cards (`Total Connections` vs `Dependency Edges` vs `API Endpoints`), fix `"Database Links"` so it requires `targetEntity.type === 'Database'` (not `USES` between two services), and display `sourceEvidence.lineRange` in the Dependencies table/modal.
   - Update `ExecutiveOverviewPage.tsx:85-87` badge from `{relationships.length} Dependencies` to distinguish total edges (`21 Edges`) from projected dependencies (`7 Dependencies`).
   - Update `ArchitectureDetailsPanel.tsx:423` to separate `EXPOSES` API endpoints from `"Outgoing Dependencies"`.
6. **Fix Pydantic `confidence` Type in `objective2/backend/app/models/schemas.py:49`:**
   - Change `confidence: Optional[Union[float, str]] = 1.0` (and align `SourceEvidence.confidence`) so real TS-extracted models post cleanly to `/api/v1/analyze` without `float_parsing` errors.
7. **Fix Double API Endpoint Extraction & Static `CALLS` Misclassification (`src/engine/javaMavenAnalyzer.ts` & `src/engine/codebaseAnalyzer.ts`):**
   - Unify `sanitizeId()` across `javaMavenAnalyzer.ts:1068` and `codebaseAnalyzer.ts:4271` (or skip duplicate Spring route extraction in `codebaseAnalyzer.ts` when already handled by `javaMavenAnalyzer.ts`) so 7 endpoints do not produce 14 duplicate API nodes.
   - Classify `@RestController` field declarations (`StudentController -> StudentService` line 17), generic type parameters (`JpaRepository<Student, Long>`), and method parameter/return types (`Student`) as `USES` or `REFERENCES_TYPE` rather than `CALLS`.
