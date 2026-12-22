# TraceIQ — Final Phase 1.1 Acceptance Audit

**Date:** 2026-12-03  
**Audit Scope:** Independent read-only technical review of Phase 1.1 corrective implementation prior to Phase 2  
**Audit Rules Enforced:** Zero modifications to source files, mathematical formulas, schemas, databases, or test fixtures.

---

## Executive Verdict & Acceptance Recommendation

**Recommendation: CONDITIONALLY ACCEPTED FOR PHASE 1.1 COMPLETION (PROCEED TO PHASE 2 WITH TARGETED FORMULA & EXTRACTOR ITEMS LOGGED FOR PHASE 2).**

Phase 1.1 successfully achieves its primary engineering goal: eliminating schema incompatibility, parallel-edge double-counting, cross-engine divergence, and UI projection conflation between TypeScript and Python without breaking existing features or altering historical repository coverage. Across all **11 benchmark cases** (`8` controlled topologies + `CurdJavaDemo`, `microservices-demo`, `startupsense`), the TypeScript and Python engines now produce **0 mismatches** on every compared graph, SPOF, dependency-risk, and structural-score metric.

However, this independent audit confirms **four remaining mathematical and upstream extraction limitations** that should be explicitly understood and scheduled for Phase 2 rather than hidden:
1. **$M = E - V + 2P$ is McCabe's control-flow cyclomatic formula rather than standard graph cycle rank ($\nu = E - V + P$)**, inflating structural complexity by $+P$ on sparse graphs with isolated singletons (and `CONTENT.MD` still refers to `"McCabe Cyclomatic Complexity"`).
2. **Java static extraction assigns `CALLS` to several non-invocation constructs** in `CurdJavaDemo` (field injection line 17 in `StudentController`, generic type bound `JpaRepository<Student, Long>` in `StudentRepo`, DTO return/parameter types in `StudentController`), and keeps 14 duplicate API endpoints (`sanitizeId` double-hyphen bug across extractors).
3. **Graph-theoretic SPOFs vs. operational SPOFs are frequently conflated by upstream entity granularity:** POJOs/entities (`Student`), TypeScript type files (`types.ts`), React components (`App`, `IdeaInputForm`), generated protobufs (`demo_pb2`), and logging helpers (`logger`) share edges in `G_dep` and trigger `TRANSIT` or `SHARED_DATASTORE` SPOF findings even though they are compile-time/in-process modules rather than independently deployed runtime processes.
4. **`test-cross-engine-parity.ts` validates full end-to-end parity independently**, but omits assertions on a few secondary output fields (`formula_explanation`, `spof.severed_paths`, `high_risk_dependencies[].supporting_evidence`, and per-node `max_dependency_depth`).

---

## 1. Verification of Graph Complexity Formula (`Dependency Graph Cycle Rank`)

### 1.1 Exact Implementation Inspected
Both engines operate identically on the simple directed dependency projection $G_{dep} = (V, E_{unique})$:
- **TypeScript (`src/engine/objective2AnalysisEngine.ts:800, 839–856`):**
  ```ts
  const cyclomatic = N > 0 ? Math.max(1, E_unique - N + 2 * weaklyConnectedComponents) : 0;
  ```
  where $N = |V|$, `E_unique` $= |E_{unique}|$, and `weaklyConnectedComponents` is $P$ computed via BFS over undirected adjacency of $G_{dep}$.
- **Python (`objective2/backend/app/services/complexity_service.py:63–68, 174`):**
  ```python
  num_components = nx.number_weakly_connected_components(G)
  cyclomatic = max(1, e - n + (2 * num_components))
  ```
  where `n = G.number_of_nodes()`, `e = G.number_of_edges()`, and `P = nx.number_weakly_connected_components(G)`.
- **Formula string & UI documentation:** Both engines emit `"Dependency Graph Cycle Rank (Structural Complexity): M = E - V + 2P = ..."` (`complexity_service.py:174`, `objective2AnalysisEngine.ts:839`). UI views ([RiskAnalysisPage.tsx:411-419](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/components/pages/RiskAnalysisPage.tsx#L411-L419), [RiskTriageView.tsx:950-988](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/frontend/src/components/triage/RiskTriageView.tsx#L950-L988)) display $M = E - V + 2P$ with $P =$ weakly connected components.

### 1.2 Identity of $P$
- $P$ is **strictly Weakly Connected Components (`weakly_connected_components`)** (treating directed edges as undirected), **not** Strongly Connected Components (`scc_count`), which is computed separately (`20` in `CurdJavaDemo`, `28` in `microservices-demo`, `45` in `startupsense`).

### 1.3 Mathematical Appropriateness & Comparison with Standard Cycle Rank
- **Standard undirected graph cycle rank (circuit rank / cyclomatic number / first Betti number):**
  $$\nu(G) = |E| - |V| + P$$
  Properties: $\nu(G) \ge 0$, and $\nu(G) = 0$ iff the underlying undirected graph is a forest (acyclic). An isolated vertex ($V=1, E=0, P=1$) contributes $0 - 1 + 1 = 0$.
- **Implemented formula ($M = |E_{unique}| - |V| + 2P$):**
  Derived from McCabe (1976) for multi-procedure control-flow graphs (where each of $P$ disconnected subprograms implies a virtual exit-to-entry back edge, adding $+P$ to $\nu(G)$).
- **Confirmed mathematical flaw when applied to dependency graphs:**
  For a software dependency graph containing isolated nodes (e.g., `EXPOSES`-only API endpoints or entrypoints), each isolated singleton contributes $0 - 1 + 2(1) = +1$, not $0$:

| Repository | $V$ | $E_{unique}$ | $P$ (WCC) | Directed Cycles (`cycles_count`) | Standard Cycle Rank ($\nu = E - V + P$) | Implemented Value ($M = E - V + 2P$) | Difference ($+P$) |
|:---|---:|---:|---:|---:|---:|---:|---:|
| `CurdJavaDemo` | 20 | 6 | 16 | 0 | **2** *(2 undirected triangles)* | **18** | +16 |
| `microservices-demo` | 29 | 41 | 7 | 1 | **19** | **26** | +7 |
| `startupsense` | 45 | 27 | 26 | 0 | **8** | **34** | +26 |
| *Degenerate: 20 isolated nodes ($E=0$)* | 20 | 0 | 20 | 0 | **0** | **20** | +20 |

  Because `cyclomatic > 10` awards the maximum `+3.0` complexity score contribution (`complexity_service.py:114`, `objective2AnalysisEngine.ts:807`), disconnected graphs with isolated nodes are systematically scored as highly cyclic/complex.

### 1.4 Documentation & Labeling Status
- **Engines & UIs (Phase 1.1):** `"McCabe"` references were removed from `complexity_service.py`, `schemas.py`, `objective2AnalysisEngine.ts`, `RiskAnalysisPage.tsx`, `RiskTriageView.tsx`, and `test_metric_explanations.py`. However, calling $E - V + 2P$ `"Dependency Graph Cycle Rank"` remains mathematically imprecise (standard cycle rank is $E - V + P$), `RiskTriageView.tsx:988` still describes `"structural execution paths and routing circuits"`, and JSON schema field names remain `cyclomatic_complexity` and `cyclomatic_number`.
- **Stale root documentation (`CONTENT.MD:22, 88, 471–478`):** Still documents `"McCabe Cyclomatic Complexity for Distributed Architectures ($M_{\text{cyclomatic}} = M - N + 2P$)"`.

---

## 2. Verification of Java Relationship Extraction Semantics (`CurdJavaDemo`)

Actual source files inside `testing files/CurdJavaDemo.zip` were inspected against the extractors in `src/engine/javaMavenAnalyzer.ts` and `src/engine/codebaseAnalyzer.ts` and the live reconstructed model (`20` entities, `21` relationships: `7` dependency + `14` `EXPOSES`).

### 2.1 Complete Audit of All `CALLS` and `USES` Relationships in `CurdJavaDemo`

| Relationship ID (`CurdJavaDemo`) | Edge | Assigned Type & Protocol | Extractor & Source Location | Evidence File & Line(s) | Actual Java Construct in `CurdJavaDemo.zip` | Accuracy Assessment |
|:---|:---|:---|:---|:---|:---|:---|
| `rel-studentservice-studentrepo-USES` | `StudentService -> StudentRepo` | `USES` (`Spring Data JPA Injection`) | `Java Field AST Analyzer` (`javaMavenAnalyzer.ts:1586`) | `StudentService.java:19` (`private StudentRepo studentRepo;`) | **Field injection / declaration** (populated via constructor on lines 20–24). | **ACCURATE.** Static dependency binding; companion runtime calls occur separately on lines 30–80. |
| `rel-studentservice-studentrepo-CALLS` | `StudentService -> StudentRepo` | `CALLS` (`Java In-Process Method Call`, `MEDIUM`) | `Java Method Call AST Parser` (`javaMavenAnalyzer.ts:1718–1726`) | `StudentService.java:30` (`Student studentservice = studentRepo.save(studentReq);`) | **Method invocation / Spring Data repository access** (also lines 36, 43, 50, 55, 59, 70, 75, 80). | **ACCURATE (in-process).** Genuine method call on injected JPA repository interface. |
| `rel-studentservice-student-CALLS` | `StudentService -> Student` | `CALLS` (`Java In-Process Method Call`) | `Java Method Call AST Parser` (`javaMavenAnalyzer.ts:1718–1726`) | `StudentService.java:29` (`studentReq.setDeleted(false);`) | **POJO getter/setter method invocation on `@Entity` domain class** (`Student.java:8 @Entity`). | **SYNTACTICALLY A METHOD CALL, ARCHITECTURALLY MIS-SCOPED.** It is an in-memory POJO setter on a domain model, not an inter-service call (`Student` is typed `Service`). |
| `rel-studentcontroller-studentservice-CALLS` | `StudentController -> StudentService` | `CALLS` (`Java Type Reference`) | `Java Field AST Analyzer` (`javaMavenAnalyzer.ts:1584–1600`) | `StudentController.java:17` (`private StudentService studentService;`) | **Field declaration / constructor injection** (actual calls occur at lines 25, 34, 44, 52, 60, 68, 79). | **INACCURATE EVIDENCE-LABEL BINDING.** Because `isSourceController ? 'CALLS'` labels the *field declaration* as `CALLS` and `registerRel` deduplicates on `(source, target, type)` (`codebaseAnalyzer.ts:1023`), the later call sites at lines 25–79 are shadowed by line 17's field declaration (and tagged with protocol `'Java Type Reference'`). |
| `rel-studentrepo-student-CALLS` | `StudentRepo -> Student` | `CALLS` (`Java Method Call`) | `Spring Dependency Injection Extractor` (`codebaseAnalyzer.ts:2995–3017`) | `StudentRepo.java:11–17` (`public interface StudentRepo extends JpaRepository<Student , Long>`) | **Generic type parameter reference** inside Spring Data interface declaration (`JpaRepository<Student, Long>`). | **CLEARLY INACCURATE LABEL.** No method invocation or object construction exists; `typeRefRegex` at `codebaseAnalyzer.ts:2995` makes modifiers optional, matching bare `\bStudent\b` in type parameters. Should be `REFERENCES_TYPE` (or domain-model binding), not `CALLS`. |
| `rel-studentcontroller-student-CALLS` | `StudentController -> Student` | `CALLS` (`Spring @Autowired / Dependency Injection`) | `Spring Dependency Injection Extractor` (`codebaseAnalyzer.ts:2995–3017`) | `StudentController.java:23–29` (`public ResponseEntity<Student> StudentCreate(@RequestBody Student student)`) | **Return type / `@RequestBody` DTO parameter type reference**. | **CLEARLY INACCURATE LABEL & PROTOCOL.** Neither `@Autowired` DI nor a method invocation on `Student` exists here; `StudentController` calls `studentService`, never `Student`. Should be `REFERENCES_TYPE`, not `CALLS`. |

*(Additional non-`CALLS`/`USES` check: `rel-studentrepo-mysql-database-student-QUERIES` correctly identifies Spring Data JPA inheritance at `StudentRepo.java:11–17`. All 14 `EXPOSES` edges come from 7 `@*Mapping` routes extracted twice with inconsistent `sanitizeId` hyphen collapsing between `javaMavenAnalyzer.ts:1068` and `codebaseAnalyzer.ts:4271`.)*

### 2.2 Structural Impact of Inaccurate Labels
Those static type-reference `CALLS` edges directly affect graph topology in `CurdJavaDemo`: because both `StudentController -> Student` and `StudentRepo -> Student` are placed in the `dependency` projection with `Student` having `out_degree = 0`, `Student` acquires `3` distinct callers and is flagged as a `SHARED_DATASTORE` SPOF.

---

## 3. Independent Validation of SPOF Findings Across Real Repositories

Both engines implement identical SPOF rules (`spof_service.py:26–155`, `objective2AnalysisEngine.ts`):
- **`TRANSIT` criterion:** Removing node $v$ ($G' = G_{dep} \setminus \{v\}$) destroys at least one directed path $(s, t)$ where $s \neq v$ and $t \neq v$.
- **`SHARED_DATASTORE` criterion:** Terminal sink node $v$ (`entity.type in {"Database", "External System"}` or `out_degree(v) == 0`) has `distinct_direct_callers_count >= 2`.

Below is the independent counterfactual verification for every reported SPOF across all three repositories.

### 3.1 `CurdJavaDemo` — 3 Reported SPOFs

| SPOF Component | Reported Type & Severity | Distinct Direct Callers (In-Links) | Counterfactual Removal ($G_{dep} \setminus \{v\}$) & Severed Components | Criterion & Graph vs. Operational Distinction |
|:---|:---|:---|:---|:---|
| `StudentService` (`studentservice`) | `TRANSIT` (`HIGH`) | `1` (`studentcontroller`) | Severs `2` paths (`SC->SR`, `SC->MySQL`); `3` affected (`mysql-database-student`, `studentcontroller`, `studentrepo`). | **Structural disconnection (directed cut vertex).** Graph-theoretically valid on extracted edges; operationally single-JVM process where all classes live in one Spring Boot app. |
| `StudentRepo` (`studentrepo`) | `TRANSIT` (`HIGH`) | `1` (`studentservice`; `2` links: `USES`+`CALLS`) | Severs `2` paths (`SC->MySQL`, `SS->MySQL`); `3` affected (`mysql-database-student`, `studentcontroller`, `studentservice`). Correctly counts `1` distinct caller (fixed in Phase 1.1). | **Structural disconnection (directed bridge to MySQL).** Graph-theoretically valid; operationally co-located JVM repository interface fronting MySQL. |
| `Student` (`student`) | `SHARED_DATASTORE` (`HIGH`) | `3` (`studentcontroller`, `studentrepo`, `studentservice`) | Terminal sink (`out_deg=0`) directly depended on by `3` nodes; removing disconnects `3` callers (`3` paths). | **Shared-sink criterion.** **Graph-theoretic artifact of extraction granularity:** `Student` is an in-memory `@Entity` POJO class receiving static type-reference `CALLS` edges, not an external database or runtime server whose outage happens independently. |

### 3.2 `microservices-demo` — 11 Reported SPOFs

| SPOF Component | Reported Type & Severity | Distinct Direct Callers (In-Links) | Out-Deg | Counterfactual Result & Severed Nodes | Criterion & Graph vs. Operational Distinction |
|:---|:---|:---|---:|:---|:---|
| `Frontend` (`frontend`) | `TRANSIT` (`CRITICAL`) | `1` (`loadgenerator`) | 7 | Severs `14` paths from `loadgenerator` to `14` downstream services/modules (`15` affected). | **Structural disconnection.** Valid topological gateway (`loadgenerator -> frontend -> backend services`), though `loadgenerator` is a test harness. In production K8s, Pod replicas mitigate single-instance failure unless ingress/service fails globally. |
| `AdService` (`adservice`) | `TRANSIT` (`HIGH`) | `2` (`adserviceimpl`, `frontend`) | 1 | Severs `2` paths (`frontend -> adserviceimpl`, `loadgenerator -> adserviceimpl`); `3` affected. | **Structural disconnection on split class/interface.** Note `adservice <-> adserviceimpl` is the 1 mutual cycle: Java interface `AdService` and its impl class `AdServiceImpl` were modeled as separate service nodes. |
| `Checkoutservice` (`checkoutservice`) | `TRANSIT` (`HIGH`) | `1` (`frontend`) | 6 | Severs `4` paths to leaf/non-alternate targets (`emailservice`, `paymentservice`) from `frontend` & `loadgenerator` (`4` affected). (Note: `cartservice`, `currencyservice`, `productcatalogservice`, `shippingservice` still retain alternate paths directly from `frontend`.) | **Structural disconnection.** Valid directed orchestrator cut-point for checkout-only downstreams (`email`, `payment`). |
| `Cartservice` (`cartservice`) | `TRANSIT` (`HIGH`) | `2` (`checkoutservice`, `frontend`) | 1 | Severs `3` paths reaching `redis-cart` (`checkoutservice`, `frontend`, `loadgenerator -> cartservice -> redis-cart`; `4` affected). | **Structural disconnection.** Valid single service fronting `redis-cart`; graph topology assumes 1 logical instance (`no redundancy modeling`). |
| `Emailservice` (`emailservice`) | `TRANSIT` (`HIGH`) | `1` (`checkoutservice`) | 3 | Severs `3` paths (`checkoutservice` -> `demo_pb2-service`, `demo_pb2_grpc-service`, `logger-service`; `4` affected). | **Structural disconnection (partially inflated by code modules).** Downstream targets are internal Python/gRPC modules (`demo_pb2`, `logger`), not remote services. |
| `Server Service` (`paymentservice-server-service`) | `TRANSIT` (`MEDIUM`) | `1` (`paymentservice-module-service`) | 2 | Severs `1` path (`paymentservice-module-service -> charge-service`; `2` affected). | **Structural disconnection (internal file split).** Node modules `index`/`server`/`charge` inside one PaymentService decomposed into 3 graph nodes. |
| `Currencyservice` (`currencyservice`) | `SHARED_DATASTORE` (`HIGH`) | `2` (`checkoutservice`, `frontend`) | 0 | Terminal microservice (`out_deg=0`) shared by `2` callers; severs `3` paths (`checkoutservice`, `frontend`, `loadgenerator`; `3` affected). | **Shared-sink criterion.** Graph leaf heuristic flags any leaf service with $\ge 2$ callers identically to a database. Operationally stateless gRPC microservice (horizontally replicable), not an un-replicated database. |
| `Productcatalogservice` (`productcatalogservice`) | `SHARED_DATASTORE` (`HIGH`) | `3` (`checkoutservice`, `frontend`, `recommendationservice`) | 0 | Terminal microservice (`out_deg=0`) shared by `3` callers (`4` paths, `4` affected including `loadgenerator`). | **Shared-sink criterion.** Same note as above: graph-theoretically shared leaf service, operationally stateless replicable microservice. |
| `Shippingservice` (`shippingservice`) | `SHARED_DATASTORE` (`HIGH`) | `2` (`checkoutservice`, `frontend`) | 0 | Terminal microservice (`out_deg=0`) shared by `2` callers (`3` paths, `3` affected). | **Shared-sink criterion.** Same note as above: leaf microservice flagged by `out_deg == 0 and callers >= 2`. |
| `Demo Pb2 Service` (`demo_pb2-service`) | `SHARED_DATASTORE` (`CRITICAL`) | `7` (`client`, `demo_pb2_grpc`, `email_client`, `email_server`, `emailservice`, `recommendation_server`, `recommendationservice`) | 0 | Shared leaf with `7` direct callers (`10` paths, `10` affected). | **Shared-sink criterion (extractor artifact).** Generated protobuf code module (`demo_pb2.py`), not a deployable runtime datastore or network service. |
| `Logger Service` (`logger-service`) | `SHARED_DATASTORE` (`CRITICAL`) | `8` (`client`, `email_client`, `email_server`, `emailservice`, `paymentservice-module`, `paymentservice-server`, `recommendation_server`, `recommendationservice`) | 0 | Shared leaf with `8` direct callers (`11` paths, `11` affected). | **Shared-sink criterion (extractor artifact).** Shared Python/Node logging utility module/symbol, not a runtime service failure domain. |

### 3.3 `startupsense` — 7 Reported SPOFs

| SPOF Component | Reported Type & Severity | Distinct Direct Callers (In-Links) | Out-Deg | Counterfactual Result & Severed Nodes | Criterion & Graph vs. Operational Distinction |
|:---|:---|:---|---:|:---|:---|
| `App` (`app-service`) | `TRANSIT` (`CRITICAL`) | `1` (`main-service`) | 8 | Severs `10` paths from `main-service` to `8` UI child modules + `exportutils-service` & `sampleideas-service` (`11` affected). | **Structural disconnection (React module import graph).** Valid cut-vertex in static ES import graph; operationally bundled into a single browser SPA bundle. |
| `IdeaInputForm` (`ideainputform-service`) | `TRANSIT` (`HIGH`) | `1` (`app-service`; `2` parallel links) | 2 | Severs `2` paths (`app -> sampleideas`, `main -> app -> sampleideas`; `3` affected). Correctly counts `1` distinct caller (fixed in Phase 1.1). | **Structural disconnection (React UI component).** Browser component module, not an independent operational service. |
| `ValidationReportView` (`validationreportview-service`) | `TRANSIT` (`HIGH`) | `1` (`app-service`) | 2 | Severs `2` paths (`app -> exportutils`, `main -> app -> exportutils`; `3` affected). | **Structural disconnection (React UI component).** Browser component module bundled in SPA. |
| `Server Backend` (`server`) | `TRANSIT` (`HIGH`) | `1` (`react-example`) | 4 | Severs `2` paths (`react-example -> github-api`, `react-example -> hackernews-api`; `3` affected; note `google-gemini-api` & `reddit-api` also have direct links from `react-example`). | **Structural disconnection.** Valid operational backend API proxy between SPA client and upstream third-party APIs (`GitHub`, `HackerNews`). |
| `Google Gemini Generative AI API` (`google-gemini-api`) | `SHARED_DATASTORE` (`HIGH`) | `2` (`react-example`, `server`) | 0 | Shared `External System` (`out_deg=0`) called by `react-example` and `server` (`2` paths, `2` affected). | **Shared-sink criterion.** Valid external SaaS API dependency shared by frontend & backend. |
| `Reddit Search API` (`reddit-api`) | `SHARED_DATASTORE` (`HIGH`) | `2` (`react-example`, `server`) | 0 | Shared `External System` (`out_deg=0`) called by `react-example` and `server` (`2` paths, `2` affected). | **Shared-sink criterion.** Valid external SaaS API dependency shared by frontend & backend. |
| `Types Service` (`types-service`) | `SHARED_DATASTORE` (`CRITICAL`) | `7` (`app`, `comparisonview`, `exportutils`, `ideainputform`, `sampleideas`, `savedreportsmodal`, `validationreportview`) | 0 | Shared sink (`out_deg=0`) imported by `7` components (`8` paths, `8` affected including `main-service`). | **Shared-sink criterion (extractor artifact).** TypeScript compile-time interface module (`types.ts`) erased at runtime; has zero operational outage semantics. |

### 3.4 Key Methodological Observation on Graph vs. Operational SPOFs
Graph-theoretic counterfactual analysis over `G_dep` accurately answers the mathematical question *"which nodes act as directed cut-vertices or $\ge 2$-caller sinks in the extracted dependency graph?"* (with 100% deterministic agreement between TS and Python). However:
- Static code graphs make **zero runtime redundancy distinction** (single logical service vs replicated Kubernetes Deployment), and
- Current entity extraction includes non-runtime artifacts (`@Entity` POJOs, `types.ts`, React sub-components, generated `demo_pb2`, logger helpers) as `Service` nodes.

Consequently, only a subset of reported SPOFs (e.g., `Frontend`, `Checkoutservice`, `Cartservice`, `Currencyservice`, `Productcatalogservice`, `Shippingservice` in `microservices-demo`; `Server Backend`, `google-gemini-api`, `reddit-api` in `startupsense`) correspond to independent runtime operational units.

---

## 4. Validation of Automated Parity Test (`scripts/test-cross-engine-parity.ts`)

Direct inspection of `scripts/test-cross-engine-parity.ts` (lines 1–460) and its prior execution output confirms:

1. **Identical architecture payload supplied to both engines:** **PASS.** `compareEngines(label, model)` (`lines 103–106`) passes the exact `model` object into `Objective2AnalysisEngine.analyzeArchitecture(model, model.systemName)` and serializes `JSON.stringify(model)` via temp file to Python `ArchitectureModel(**payload)` -> `AnalysisPipeline.execute_analysis` (`lines 14–63`).
2. **Independent calculation in each engine:** **PASS.** TypeScript runs pure TS graph algorithms in-process; Python executes a fresh subprocess (`objective2/backend/.venv/Scripts/python.exe`) using NetworkX services (`graph_service`, `metrics_service`, `spof_service`, `complexity_service`, `criticality_service`, `risk_service`, `simulation_service`). Neither imports or calls the other.
3. **No cross-contamination of expected values:** **PASS.** Synthetic fixtures use independent structural assertions in `assertFn` (`lines 279–375`, e.g., `['B']`, `distinct_direct_callers_count === 3`, `!repoSpof.is_spof`, `weakly_connected_components === 2`), and `compareEngines` performs symmetric pairwise equality checks between independently computed TS and Python outputs.
4. **Breadth of compared metrics:** **PASS (core + detailed), with 4 minor unasserted fields:**
   - **Verified parity fields (`lines 121–236`):** P0-1 `confidence`/`confidence_label`/`confidence_score`, `complexity` (`node_count`, `edge_count`, `unique_dependency_pairs_count`, `dependency_relationships_count`, `total_relationships_count`, `cyclomatic_complexity`, `scc_count`, `weakly_connected_components`, `max_dependency_depth`, `cycles_count`, `complexity_rating`, `density` $\pm 10^{-4}$, `average_degree` $\pm 10^{-4}$, `simple_cycles`), per-node (`in_degree`, `out_degree`, `direct_callers_count`, `incoming_relationship_count`, `outgoing_relationship_count`, `upstream_callers_count`, `downstream_dependents_count`, `max_propagation_depth`, `betweenness_centrality` $\pm 10^{-3}$, `pagerank` $\pm 10^{-3}$), `critical_components` (`criticality_score` $\pm 10^{-2}$, `criticality_level`), `spofs` (`is_spof`, `spof_type`, `affected_components_count`, `disconnected_paths_count`, `distinct_direct_callers_count`, `incoming_relationship_count`, `severity`, sorted `severed_components`), `high_risk_dependencies` (`length`, `risk_level`, `risk_score` $\pm 10^{-2}$, `supporting_relationship_count`, sorted `supporting_relationship_types`), and `structural_risk_score` ($\pm 0.01$).
   - **Unasserted secondary fields:** `complexity.formula_explanation`, per-node `max_dependency_depth` & path arrays, `spof.severed_paths`, and `high_risk_dependencies[].supporting_evidence` contents.
5. **Coverage of parallel edges and directed cycles:** **PASS.** Parallel edges are verified in `SPOF-4` (`USES` + numeric `0.85 CALLS` on 1 caller -> target), `RealRepo: CurdJavaDemo` (`StudentService -> StudentRepo` `USES`+`CALLS`), and `RealRepo: startupsense` (`28` dep edges / `27` unique pairs). Directed cycles are verified in `SPOF-2a` (`A -> B -> C -> A`), `SPOF-2b` (redundant alternate-path diamond), and `RealRepo: microservices-demo` (`adservice <-> adserviceimpl`).

---

## 5. Evidence Executed During Audit & Regression Baseline

All inspections in this audit were read-only:
- Complexity formula grep and code inspection across `src/engine/objective2AnalysisEngine.ts`, `objective2/backend/app/services/complexity_service.py`, `RiskAnalysisPage.tsx`, `RiskTriageView.tsx`, and `CONTENT.MD`.
- Full source file extraction inside `testing files/CurdJavaDemo.zip` (`StudentController.java`, `StudentService.java`, `StudentRepo.java`, `Student.java`, `CurdJavaDemoApplication.java`) cross-checked against `javaMavenAnalyzer.ts` and `codebaseAnalyzer.ts`.
- Read-only TS extraction & Objective 2 inspection across all 3 real repositories (`CurdJavaDemo.zip`, `microservices-demo-main.zip`, `startupsense-main.zip`), verifying every entity, relationship, and SPOF output.
- Full code audit of `scripts/test-cross-engine-parity.ts`, `objective2/backend/tests/test_metric_explanations.py`, and `objective2/backend/app/services/spof_service.py`.

*(Prior Phase 1.1 verification runs executed immediately before this read-only audit recorded `33/33` passing Objective 1 pytest tests, `73/73` passing Objective 2 pytest tests, `11/11` passing cross-engine parity cases with `0` mismatches, passing TS projection/analyze tests, Tests 1–11 passing on `test-architecture-diff.ts` with Bonus Test 12 skipped due to missing optional external zip, and `0`-error production builds for all 3 frontend apps.)*

---

## 6. Summary Matrix: Confirmed vs. Remaining Phase 2 Items

| Category | Status After Phase 1.1 | Action Recommended |
|:---|:---|:---|
| Schema & confidence contract (`HIGH`/`MEDIUM`/`LOW` + float) | **Confirmed Correct** | Accept for Phase 1.1 |
| Simple-graph parallel-edge handling & provenance retention | **Confirmed Correct** | Accept for Phase 1.1 |
| TS–Python algorithmic parity (`0` mismatches across 11 cases) | **Confirmed Correct** | Accept for Phase 1.1 |
| UI projection separation (`GraphProjectionService`) & caller counts | **Confirmed Correct** | Accept for Phase 1.1 |
| Complexity formula $E - V + 2P$ vs $\nu = E - V + P$ (`cyclomatic_complexity`) & `CONTENT.MD` | **Remaining Mathematical / Doc Limitation** | Address in **Phase 2** (decide whether to switch complexity score to $\nu = E - V + P$ on non-isolated subgraph or rename index accurately, and update `CONTENT.MD`) |
| Java `CALLS` on fields/generics/DTOs + duplicate 14 Spring API endpoints | **Remaining Extractor Semantic Issue** | Address in **Phase 2 / Extractor Pass** (distinguish `REFERENCES_TYPE` from runtime `CALLS`, fix `sanitizeId` `--` mismatch in `codebaseAnalyzer.ts:4271`) |
| POJO / `types.ts` / `demo_pb2` / `logger` / React module nodes in runtime SPOF pool | **Remaining Modeling Granularity Issue** | Address in **Phase 2** (separate domain models/libraries/utility modules from deployable runtime services in risk/SPOF scoring) |
