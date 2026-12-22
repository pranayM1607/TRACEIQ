# TraceIQ — Phase 1.2: Architecture Semantics and Metric Corrections Report

**Date:** 2026-12-03  
**Scope:** Resolution of remaining mathematical, semantic, identity, and entity-classification findings from `reports/TRACEIQ_PHASE1_1_FINAL_ACCEPTANCE_AUDIT.md` (P0-1 through P0-4, P1-5, P1-6).  
**Boundaries Enforced:** No Phase 2 composite risk-weight changes, no fabricated runtime evidence, all extracted entities and relationships preserved in the architecture model, no UI redesign.

---

## 1. Problems Corrected

| ID | Issue Identified in Acceptance Audit | Corrective Action Implemented |
|:---|:---|:---|
| **P0-1** | Structural complexity used $M = \max(1, E - V + 2P)$ (McCabe control-flow formula), inflating sparse dependency graphs by $+P$ (+1 per isolated node), and `CONTENT.MD` still used `"McCabe Cyclomatic Complexity"`. | Implemented standard undirected cycle rank **`cycle_rank = max(0, E_undirected - V + P)`** across TypeScript and Python (`E` = unique undirected dependency edges, `V` = vertices, `P` = connected components). Added `cycle_rank` and `undirected_edge_count` fields (retaining `cyclomatic_complexity = cycle_rank` for schema compatibility), updated UI cards/modals and `CONTENT.MD`, and eliminated `"McCabe"` phrasing. |
| **P0-2** | Java extractors labeled field injections (`StudentController.java:17`), generic parameters (`JpaRepository<Student, Long>`), and DTO return/parameter types (`ResponseEntity<Student>`, `@RequestBody Student`) as `CALLS`, and deduplication hid real method invocations at call sites (`StudentController.java:25`). | Separated Java relationship extraction across `javaMavenAnalyzer.ts` and `codebaseAnalyzer.ts`: `CALLS` strictly for actual method invocations (`StudentRepo.save`, `StudentService.StudentCreate`, static calls); `USES` strictly for dependency injection / service-repo field declarations; `REFERENCES_TYPE` for generic arguments, return types, parameter DTOs, and non-service fields; `CONSTRUCTS` for `new Type(...)`; `EXTENDS` and `IMPLEMENTS` for inheritance/interfaces. |
| **P0-3** | Inconsistent `sanitizeId` implementations (`codebaseAnalyzer.ts` omitted hyphen collapsing while `javaMavenAnalyzer.ts` collapsed `-+`) produced duplicate API endpoint nodes (e.g., `14` API entities for `7` Spring routes in `CurdJavaDemo`, plus duplicates in `startupsense`). | Extracted canonical ID & route normalization into `src/engine/entityIdentity.ts` (`sanitizeId`, `normalizeRoutePath`, `canonicalApiEndpointId`, `appendEntityEvidence`) shared across Java, Python, TypeScript, and generic extractors. Preserves provenance from multiple analyzers inside `entity.evidenceList` while keeping distinct HTTP methods, parameterized vs literal routes (`{id}` vs `id`), nested routes, and hyphenated paths separate. |
| **P0-4** | Every plain Java class, `@Entity` POJO, generated stub (`demo_pb2`), logger utility, TypeScript type file (`types.ts`), and bundled React UI component was treated as a `Service` node eligible for operational SPOF flagging, while `.yaml`/`.yml` paths could misclassify manifest-backed runtime services (`api-gateway`, `currencyservice`, `emailservice`) if unchecked. | Introduced deterministic evidence-based classification (`src/engine/componentClassifier.ts` & `objective2/backend/app/services/classifier_service.py`) distinguishing `RUNTIME_SERVICE`, `DATASTORE`, `EXTERNAL_SYSTEM`, `API_ENDPOINT`, `SOURCE_MODULE`, `DATA_MODEL_DTO`, `LIBRARY_GENERATED`, `UI_COMPONENT`, and `CONFIG_ARTIFACT`. Added 3-way SPOF distinction (`OPERATIONAL_SPOF_CANDIDATE`, `STRUCTURAL_ARTICULATION_ONLY`, `DEPENDENCY_CRITICAL_ARTIFACT`, `NON_SPOF`) preserving all entities while limiting `is_spof` / operational candidates to runtime-eligible components and framing explanations as static topology candidates without claiming observed runtime outage. |
| **P1-5** | `scripts/test-cross-engine-parity.ts` omitted checks on `formula_explanation`, `spof.severed_paths`, per-node `direct_callers` list & `max_dependency_depth`, `supporting_evidence` contents, isolated/2-cycle cycle rank, and artifact-vs-runtime SPOF classification. | Extended `scripts/test-cross-engine-parity.ts` to assert all fields above plus added `SPOF-8` (isolated vertices -> `cycle_rank=0`), `SPOF-9` (bidirectional 2-cycle `E_undir=1 -> cycle_rank=0`), `SPOF-10` (artifact vs runtime SPOF eligibility), and `CurdJavaDemo` canonical endpoint/relationship checks. Added dedicated `scripts/test-phase1-2-semantics.ts` and `objective2/backend/tests/test_phase1_2_semantics.py`. |

---

## 2. Files Changed & Created

- **Created:**
  - `src/engine/entityIdentity.ts` — Shared `sanitizeId`, `normalizeRoutePath`, `normalizeHttpMethod`, `canonicalApiEndpointId`, and `appendEntityEvidence`.
  - `src/engine/componentClassifier.ts` — Evidence-based entity classification helper (`classifyComponent`, `ensureEntityClassification`).
  - `objective2/backend/app/services/classifier_service.py` — Mirror Python component classification service (`classify_component`).
  - `objective2/backend/tests/test_phase1_2_semantics.py` — Python unit tests for undirected cycle rank (`E - V + P`) and 3-way runtime-vs-artifact SPOF classification.
  - `scripts/test-phase1-2-semantics.ts` — TS verification suite for P0-2 Java AST relationships, P0-3 route canonicalization, and `CurdJavaDemo` end-to-end semantics.
- **Modified:**
  - `src/types/architecture.ts` — Added `ComponentRoleCategory`, `SpofClassification`, entity classification/provenance fields (`evidenceList`, `component_category`, `is_runtime_component`, `operational_spof_eligible`, `classification_reason`), `SpofAnalysis` 3-way fields, and `ComplexityAnalysis` (`cycle_rank`, `undirected_edge_count`).
  - `objective2/backend/app/models/schemas.py` — Added corresponding Phase 1.2 fields on `ArchitectureEntity`, `SpofAnalysis`, and `ComplexityAnalysis`.
  - `objective2/backend/app/services/complexity_service.py` — Implemented `cycle_rank = max(0, e_undirected - n + num_components)` using `nx.Graph(G).number_of_edges()` and `E - V + P` explanations.
  - `objective2/backend/app/services/spof_service.py` — Added `classifier_service.classify_component`, 3-way SPOF classification flags, and static-topology candidate wording.
  - `src/engine/objective2AnalysisEngine.ts` — Implemented identical undirected cycle rank (`E_undirected - N + weaklyConnectedComponents`), entity classification enforcement, and 3-way SPOF detection & explanations.
  - `src/engine/javaMavenAnalyzer.ts` — Added `typeReferences` AST extraction (generics, return types, DTO params), classified `@Entity`/DTOs/plain classes as `Module`, changed Step 4C field declarations from `CALLS` to `USES`/`REFERENCES_TYPE`, added Step 4F (`REFERENCES_TYPE`), and switched routes to `canonicalApiEndpointId` with provenance merging.
  - `src/engine/codebaseAnalyzer.ts` — Shared `entityIdentity` & `componentClassifier`, merged `evidenceList` in `registerEntity`, switched Spring/FastAPI/Express routes to `canonicalApiEndpointId`, and replaced broad Section D.3 `CALLS` regex with syntax-specific `CONSTRUCTS`, static `CALLS`, DI `USES`, and generic/signature `REFERENCES_TYPE`.
  - `src/engine/pythonAnalyzer.ts` — Classified generated `_pb2`/`_pb2_grpc` stubs and `logger`/utility helpers as `Library` (`LIBRARY_GENERATED`) and adopted `canonicalApiEndpointId`.
  - `src/engine/typescriptAnalyzer.ts` — Classified React components (`UI_COMPONENT`), `types.ts`/`.d.ts` (`SOURCE_MODULE`), and helper utils (`LIBRARY_GENERATED`) and adopted `canonicalApiEndpointId`.
  - `src/engine/architectureReconstructor.ts` — Applied `ensureEntityClassification` and `appendEntityEvidence` during model reconstruction.
  - `src/components/pages/RiskAnalysisPage.tsx`, `objective2/frontend/src/types/analysis.ts`, `objective2/frontend/src/components/triage/RiskTriageView.tsx` — Updated metric cards and explanation modals to `Cycle Rank (E - V + P)` over unique undirected edges.
  - `objective2/backend/tests/test_metric_explanations.py` & `objective2/backend/tests/test_phase1_1_contracts_and_spofs.py` — Updated formula string assertions to `"E - V + P"` and verified `cycle_rank == max(0, E_undirected - V + P)`.
  - `scripts/test-cross-engine-parity.ts` — Extended P1-5 parity checks across complexity formulas, per-node `max_dependency_depth` & `direct_callers`, SPOF 3-way classifications, `severed_paths`, `supporting_evidence`, provenance, and added `SPOF-8..10`.
  - `CONTENT.MD` — Updated Section 6.1.3 and overview tables from McCabe $M - N + 2P$ to Undirected Dependency Graph Cycle Rank ($\text{cycle\_rank} = E_{\text{undirected}} - V + P$).

---

## 3. Java Relationship Extraction Examples (`CurdJavaDemo`)

Inspecting `testing files/CurdJavaDemo.zip` demonstrates exact semantic separation before vs. after Phase 1.2:

| Edge (`CurdJavaDemo`) | Pre-Phase 1.2 Extraction | Post-Phase 1.2 Extraction (Exact Types & Evidence) |
|:---|:---|:---|
| `StudentController -> StudentService` | `CALLS` attached to line `17` field declaration (`Java Field AST Analyzer`, protocol `Java Type Reference`) | **`USES`** at `StudentController.java:17` (`private StudentService studentService;`) **+** **`CALLS`** at `StudentController.java:25` (`studentService.StudentCreate(student)`) **+** **`REFERENCES_TYPE`** (`StudentController.java:19` constructor/method signature) |
| `StudentService -> StudentRepo` | `USES` (`StudentService.java:19`) + `CALLS` (`StudentService.java:30`) | **`USES`** (`StudentService.java:19`, `private StudentRepo studentRepo;`) **+** **`CALLS`** (`StudentService.java:30`, `studentRepo.save(studentReq)`) **+** **`REFERENCES_TYPE`** (constructor signature line 20) |
| `StudentService -> Student` | `CALLS` (`StudentService.java:29`, `studentReq.setDeleted(false)`) | **`CALLS`** (`StudentService.java:29`, in-process POJO setter; target `Student` is now typed `Module` / `DATA_MODEL_DTO`) **+** **`REFERENCES_TYPE`** (return/param signatures) |
| `StudentRepo -> Student` | `CALLS` (`StudentRepo.java:11–17`, `JpaRepository<Student , Long>`) *(false call)* | **`REFERENCES_TYPE`** (`StudentRepo.java:11–17`, protocol `Java Generic Type Parameter`) — zero `CALLS` edge |
| `StudentController -> Student` | `CALLS` (`StudentController.java:23–29`, `@RequestBody Student student`) *(false call)* | **`REFERENCES_TYPE`** (`StudentController.java:24`, protocol `Java DTO / Parameter Type Reference`) — zero `CALLS` edge |
| `StudentRepo -> MySQL` | `QUERIES` (`StudentRepo.java:11–17`) | **`QUERIES`** (`StudentRepo.java:11–17`, `Spring Data JPA / Hibernate`) |

---

## 4. Cycle-Rank Calculations & Before/After Real Repository Values

Formula in both TS (`objective2AnalysisEngine.ts`) and Python (`complexity_service.py`):
$$\text{cycle\_rank} = \max(0,\; E_{\text{undirected}} - V + P)$$
where $E_{\text{undirected}}$ counts unique unordered pairs `{u, v}` in $G_{dep}$, $V$ is total graph vertices, and $P$ is connected components in $G_{undir}$ (equivalently weakly connected components of $G_{dep}$). Isolated vertices contribute `+1` to $V$ and `+1` to $P$, contributing `0` to `cycle_rank`. Bidirectional 2-cycles (`A <-> B`) collapse to $E_{\text{undirected}} = 1$ (contributing `0` undirected chord loops while still tracked in directed `cycles_count = 1`).

| Repository | Metric | Before Phase 1.2 (Phase 1.1) | After Phase 1.2 (Both TS & Python) | Explanation of Change |
|:---|:---|---:|---:|:---|
| **`CurdJavaDemo`** | Entities / Total Rels | `20` / `21` | **`13` / `18`** | `14` duplicated APIs collapsed to **`7` canonical APIs**; fake `CALLS` removed & `REFERENCES_TYPE` separated (`6` dep edges, `7 EXPOSES`, `5 REFERENCES_TYPE`). |
| | Unique Dir / Undir Edges | `6` / `6` | **`4` / `4`** | Remaining `G_dep` edges form an acyclic tree (`SC->SS->SR->MySQL` and `SS->Student`). |
| | Connected Components ($P$) | `16` | **`9`** | `1` connected core (`5` nodes) + `8` isolated nodes (`CurdJavaDemoApplication` + `7` APIs). |
| | **Cycle Rank** | `18` ($6 - 20 + 2(16)$) | **`0`** ($4 - 13 + 9$) | Correctly `0` for an acyclic dependency tree. |
| | Operational SPOFs | `3` (inc. `Student` POJO) | **`2`** (`StudentService`, `StudentRepo`) | `Student` (`@Entity`) excluded (`DATA_MODEL_DTO`). |
| | Risk Score | `47.0` | **`33.3`** | Lowered due to removing false `Student` SPOF & false `StudentController/Repo -> Student` critical edges (weights unchanged). |
| **`microservices-demo`** | Entities / Total Rels | `29` / `43` | **`29` / `43`** | All 29 entities preserved (`demo_pb2` & `logger` typed `Library`; `adservice` K8s/Java merged cleanly). |
| | Unique Dir / Undir / $P$ | `41` / — / `7` | **`40` / `40` / `7`** | Static interface reference separated into `REFERENCES_TYPE`. |
| | **Cycle Rank** | `26` | **`18`** ($40 - 29 + 7$) | Eliminates $+P$ inflation; undirected loop count matches `18`. |
| | Operational SPOFs | `11` (inc. `demo_pb2`, `logger`) | **`8`** | Excludes non-runtime `demo_pb2` & `logger` utilities as `DEPENDENCY_CRITICAL_ARTIFACT`. |
| | Risk Score | `66.6` | **`56.4`** | Reflects removal of artifact SPOF inflation without modifying risk weights. |
| **`startupsense`** | Entities / Total Rels | `45` / `48` | **`36` / `48`** | Duplicate frontend/backend API route nodes merged into canonical API identities (`9` duplicates eliminated). |
| | Unique Dir / Undir / $P$ | `27` / — / `26` | **`27` / `27` / `17`** | Canonical API consolidation reduced isolated components $P$ from `26` to `17`. |
| | **Cycle Rank** | `34` | **`8`** ($27 - 36 + 17$) | Accurately reflects the undirected cross-links in the app import/API graph. |
| | Operational SPOFs | `7` (inc. `types.ts`, React UI) | **`3`** (`Server Backend`, `Gemini API`, `Reddit API`) | `types.ts` classified `DEPENDENCY_CRITICAL_ARTIFACT`; React `App`/`IdeaInputForm`/`ValidationReportView` classified `STRUCTURAL_ARTICULATION_ONLY`. |
| | Risk Score | `58.4` | **`59.4`** | Slightly shifts density `27/(36*35)` due to removing duplicate API vertices while removing UI/types artifact SPOFs (weights unchanged). |

*(Note: in `microservices-demo`, observed values from parity output: $V = 29, E_{\text{dir}} = 40, E_{\text{undir}} = 40, \text{cycle\_rank} = 18 \implies P = 7$ since $40 - 29 + 7 = 18$.)*

---

## 5. Endpoint Identity Validation (`canonicalApiEndpointId`)

Validated via `scripts/test-phase1-2-semantics.ts` and `CurdJavaDemo` / `startupsense`:
- **Hyphenated & Param Normalization:** `PATCH /api/student/soft-delete/{id}` and `PATCH /api/student/soft-delete/:id/` both produce identical canonical ID `api-patch-api-student-soft-delete-param-id-f4dad`.
- **Nested vs Hyphenated Paths:** `GET /api/users/orders` (`api-get-api-users-orders`) and `GET /api/users-orders` (`api-get-api-users-orders-<hash>`) remain distinct.
- **Path Params vs Literals:** `GET /api/users/{id}/profile` (`...param-id-profile`) does not collide with literal `GET /api/users/id/profile` (`...id-profile`).
- **HTTP Methods Preserved:** `GET /api/items/{id}` and `DELETE /api/items/{id}` remain distinct (`api-get-...` vs `api-delete-...`).
- **Long Nested Paths (>60 chars):** Unique 5-char structural hash prevents truncation collisions.
- **Multi-Analyzer Provenance Merging:** In `CurdJavaDemo`, `POST /api/student/create` carries `evidenceList.length >= 2` preserving evidence from both `Spring MVC Route Annotation Parser` (`javaMavenAnalyzer.ts`) and `Annotation & AST Pattern Parser` (`codebaseAnalyzer.ts`).

---

## 6. SPOF Eligibility Rules & 3-Way Classification

Both `src/engine/componentClassifier.ts` and `objective2/backend/app/services/classifier_service.py` enforce identical evidence-based categories:
- **Operational-Eligible (`operational_spof_eligible = true`):**
  - `RUNTIME_SERVICE` (deployable services, K8s/Docker deployments, Spring `@RestController`/`@Service`/`@Repository`/`@SpringBootApplication`, Express/NestJS/FastAPI/Flask/gRPC servers, or untyped synthetic `Service`/`Application` blueprints)
  - `DATASTORE` (`type === 'Database'`)
  - `EXTERNAL_SYSTEM` (`type === 'External System'`)
- **Non-Runtime Code Artifacts (`operational_spof_eligible = false`, preserved in `entities[]` & `spofs[]`):**
  - `DATA_MODEL_DTO` (`@Entity`/`@Table`/`@Embeddable`/`@Document`/DTO/`record`/model paths)
  - `API_ENDPOINT` (`type === 'API'`)
  - `LIBRARY_GENERATED` (`type === 'Library'`, `*_pb2*` protobuf stubs, `logger`/`utils`/`helpers` without server role)
  - `UI_COMPONENT` (React/Vue/Angular browser UI components)
  - `SOURCE_MODULE` (`type === 'Module'`, `types.ts`/`.d.ts`, non-repository Java interfaces, plain non-stereotype classes)
  - `CONFIG_ARTIFACT` (config files `.properties`/`.yml` when not representing a runtime `Service`/`Application`)

Every entity in `spofs[]` is assigned one of four explicit classifications:
1. `OPERATIONAL_SPOF_CANDIDATE` (`is_spof = true`) — structural cut-vertex or $\ge 2$-caller sink **and** `operational_spof_eligible = true` (explicitly caveats static topology & unverified replication/failover).
2. `STRUCTURAL_ARTICULATION_ONLY` (`is_spof = false`) — non-runtime artifact whose removal severs directed paths in the module/UI graph (e.g., `startupsense` `App`, `IdeaInputForm`, `ValidationReportView`).
3. `DEPENDENCY_CRITICAL_ARTIFACT` (`is_spof = false`) — non-runtime shared leaf/type/utility artifact imported by $\ge 2$ components (e.g., `types.ts`, `demo_pb2`, `logger`).
4. `NON_SPOF` (`is_spof = false`).

---

## 7. Cross-Engine Parity Results (`scripts/test-cross-engine-parity.ts`)

All **14 benchmark cases** achieved **0 mismatches** between independent TypeScript and Python calculations:

| Case | Status | Nodes | Unique Dir Edges (TS/PY) | Dep Rels (TS/PY) | Cycle Rank (TS/PY) | Cycles (TS/PY) | Operational SPOFs (TS/PY) | Risk Score (TS/PY) | Mismatches |
|:---|:---:|---:|:---:|:---:|:---:|:---:|:---:|:---:|---:|
| `SPOF-1 Linear Chain (A -> B -> C)` | PASS | 3 | 2 / 2 | 2 / 2 | 0 / 0 | 0 / 0 | 1 / 1 | 28.8 / 28.8 | 0 |
| `SPOF-2a Directed Cycle (A -> B -> C -> A)` | PASS | 3 | 3 / 3 | 3 / 3 | 1 / 1 | 1 / 1 | 3 / 3 | 70.5 / 70.5 | 0 |
| `SPOF-2b Alternate Path Diamond (A->B->D, A->C->D)` | PASS | 4 | 4 / 4 | 4 / 4 | 1 / 1 | 0 / 0 | 1 / 1 | 34 / 34 | 0 |
| `SPOF-3 Shared DB (Svc1,Svc2,Svc3 -> DB)` | PASS | 4 | 3 / 3 | 3 / 3 | 0 / 0 | 0 / 0 | 1 / 1 | 33.8 / 33.8 | 0 |
| `SPOF-4 Parallel Edges Single Caller (Svc1 --USES+CALLS--> Repo)` | PASS | 2 | 1 / 1 | 2 / 2 | 0 / 0 | 0 / 0 | 0 / 0 | 17.5 / 17.5 | 0 |
| `SPOF-5 Two Distinct Callers One Target (Svc1,Svc2 -> Target)` | PASS | 3 | 2 / 2 | 2 / 2 | 0 / 0 | 0 / 0 | 1 / 1 | 32.3 / 32.3 | 0 |
| `SPOF-6 Disconnected Components (A->B->C and D->E)` | PASS | 5 | 3 / 3 | 3 / 3 | 0 / 0 | 0 / 0 | 1 / 1 | 23 / 23 | 0 |
| `SPOF-7 API Exposure Edges Excluded (Ctrl --EXPOSES--> EP1,EP2)` | PASS | 4 | 1 / 1 | 1 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 5 / 5 | 0 |
| `SPOF-8 Isolated Vertices Cycle Rank = 0 (E=0, V=4, P=4)` | PASS | 4 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 5 / 5 | 0 |
| `SPOF-9 Bidirectional 2-Cycle (A <-> B -> Undir Edge=1, CycleRank=0)` | PASS | 2 | 2 / 2 | 2 / 2 | 0 / 0 | 1 / 1 | 0 / 0 | 35 / 35 | 0 |
| `SPOF-10 Runtime Services vs Code Artifact Eligibility (DTO/Types)` | PASS | 4 | 4 / 4 | 4 / 4 | 1 / 1 | 0 / 0 | 1 / 1 | 34 / 34 | 0 |
| `RealRepo: CurdJavaDemo` | PASS | 13 | 4 / 4 | 6 / 6 | 0 / 0 | 0 / 0 | 2 / 2 | 33.3 / 33.3 | 0 |
| `RealRepo: microservices-demo` | PASS | 29 | 40 / 40 | 40 / 40 | 18 / 18 | 0 / 0 | 8 / 8 | 56.4 / 56.4 | 0 |
| `RealRepo: startupsense` | PASS | 36 | 27 / 27 | 28 / 28 | 8 / 8 | 0 / 0 | 3 / 3 | 59.4 / 59.4 | 0 |

---

## 8. Regression Suites & Production Builds Executed

All checks below ran cleanly after final edits:

1. **Objective 1 Backend Pytest (`backend\venv\Scripts\python.exe -m pytest -o pythonpath=backend backend/tests -v`):** **`33 passed`**, 1 deprecation warning (`3.57s`, exit code 0).
2. **Objective 2 Backend Pytest (`objective2\backend\.venv\Scripts\python.exe -m pytest -o pythonpath=objective2/backend objective2/backend/tests -v`):** **`78 passed`**, 5 warnings (`7.00s`, exit code 0), including `test_phase1_1_contracts_and_spofs.py` (`10 passed`) and `test_phase1_2_semantics.py` (`5 passed`).
3. **Phase 1.2 Semantics Suite (`npx tsx scripts/test-phase1-2-semantics.ts`):** All P0-2, P0-3, and `CurdJavaDemo` checks passed (exit code 0).
4. **Java + Maven Suite (`npx tsx scripts/test_phase2_java.ts`):** **`23/23 PASSED`** (exit code 0).
5. **Cross-Engine Parity (`npx tsx scripts/test-cross-engine-parity.ts`):** **`14/14 PASS`**, `0` mismatches (exit code 0).
6. **Graph Projections (`npx tsx scripts/test-graph-projections.ts`):** All 10 cases, invariance, and Objective 2 isolation passed (exit code 0).
7. **Real Repository Projections (`npx tsx scripts/test-real-repo-projections.ts`):** `CurdJavaDemo`, `microservices-demo`, `startupsense` conservation & isolation passed (exit code 0).
8. **Analyze & Compare (`npx tsx scripts/test-real-analyze-compare.ts`):** **`6/6` passed** (exit code 0).
9. **Architecture Diff (`npx tsx scripts/test-architecture-diff.ts`):** Tests 1–11 passed; Bonus Test 12 skipped because optional external `phishing-ai-extention-main (1).zip` was not present in Downloads (exit code 0).
10. **Frontend Production Builds:**
    - Root (`npm run build`): `tsc -b && vite build` passed (`2028 modules`, `3.08s`, exit code 0).
    - Objective 2 (`npm --prefix objective2/frontend run build`): `tsc -b && vite build` passed (`2007 modules`, `3.03s`, exit code 0).
    - Secondary UI (`npm --prefix frontend run build`): `vite build` passed (`2864 modules`, `2.96s`, exit code 0).

---

## 9. Remaining Limitations (Out of Phase 1.2 Scope)

- **Process vs. Intra-Application Boundary in Monoliths:** In single-process monolithic Spring Boot apps like `CurdJavaDemo`, `@Service` and `@Repository` beans are classified as `RUNTIME_SERVICE` (operational candidates inside the Spring container graph), even though they deploy inside one JVM rather than across network hops. Distinguishing intra-JVM bean edges from cross-network microservice edges belongs to Phase 2 deployment/protocol weighting.
- **Unverbified Flask / Client Fetch Endpoints:** Flask `@app.route('/path')` without explicit HTTP verb (`codebaseAnalyzer.ts:2375`) and frontend `fetch('/api/...')` client nodes (`codebaseAnalyzer.ts:2788`) preserve their existing `api-<route>` slug pattern (`sanitizeId` still collapses consecutive hyphens via shared helper).
- **Static Operational Limits:** Static codebase analysis cannot directly verify Kubernetes replica counts, load-balancer health checks, active-active DB clustering, or runtime traffic weights; all SPOF outputs remain graph-based operational candidates until runtime/deployment evidence is supplied.
