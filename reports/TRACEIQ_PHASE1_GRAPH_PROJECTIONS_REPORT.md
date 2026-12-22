# TraceIQ Phase 1 — Semantically Correct Graph Projections (P0-REL-01) Verification & Implementation Report

**Status:** COMPLETE  
**Remediation Phase:** Phase 1 (P0-REL-01 — Relationship-Type Conflation Remediation)  
**Verification Date:** 2026-11-22  
**Engines:** TypeScript (`src/engine/`) & Python (`objective2/backend/app/services/`)

---

## Executive Summary

Phase 1 addresses the confirmed critical architectural defect **P0-REL-01 (Relationship-Type Conflation)** identified in `TRACEIQ_P0_SOURCE_CODE_VERIFICATION_AUDIT.md`. Prior to this implementation, both the TypeScript analysis engine and Python NetworkX service treated all architectural edges indiscriminately—conflating structural containment (`CONTAINS`), API route declarations (`EXPOSES`), and runtime invocations (`CALLS`, `USES`, `QUERIES`). This conflation artificially distorted graph density, inflated node degrees, misattributed Single Points of Failure (SPOFs), and caused non-runtime structural changes to trigger false-positive dependency alerts.

In Phase 1, semantically distinct, derived, immutable graph projections have been implemented across both TypeScript and Python. Crucially, **100% of the original architecture model is preserved**—no entities, relationships, IDs, provenance metadata, or line ranges are dropped or mutated. 

All unit tests across 10 distinct graph topologies passed with exact cross-engine parity. Validation on three real repositories (`CurdJavaDemo`, `microservices-demo`, `startupsense`) verified zero loss of entities or relationships, complete isolation of non-dependency edges from the dependency graph, and 100% build success across all 3 frontends and both backend test suites (96/96 tests passed).

---

## 1. Files Created and Modified

### Created Files
1. **`src/engine/graphProjectionService.ts`**
   - Implements TypeScript graph projection service with immutable derived views (`dependency`, `containment`, `apiExposure`, `other`).
   - Standardized relationship categorization and query helpers.
2. **`objective2/backend/app/services/graph_projection_service.py`**
   - Implements Python graph projection service mirroring TypeScript semantics.
   - Provides `GraphProjections` container with `ProjectionSummary`, dictionary serialization, and snake_case + camelCase property access.
3. **`scripts/test-graph-projections.ts`**
   - Dedicated TypeScript test suite verifying the 10 core topologies, invariance, metadata retention, and Objective 2 graph isolation.
4. **`objective2/backend/tests/test_graph_projections.py`**
   - Pytest unit suite verifying the 10 topologies, case insensitivity, mixed graph routing, custom relationship retention, and pipeline isolation.
5. **`scripts/test-real-repo-projections.ts`**
   - Automated verification script running end-to-end AST analysis and projection validation across real ZIP archives (`CurdJavaDemo`, `microservices-demo`, `startupsense`).
6. **`reports/TRACEIQ_PHASE1_GRAPH_PROJECTIONS_REPORT.md`**
   - This comprehensive Phase 1 completion report.

### Modified Files
1. **`src/engine/objective2AnalysisEngine.ts`**
   - Integrated `GraphProjectionService.projectRelationships()`.
   - Adjacency maps (`outAdj`, `inAdj`), undirected graph adjacency for SPOF detection (`undirAdj`), and complexity metrics (cyclomatic complexity, average degree, density) now construct strictly on the **dependency** projection ($E_{dep}$).
   - `highRiskDependencies` now evaluates on $E_{dep}$.
   - Retains 100% of original entities and relationships in `result.architecture`.
2. **`src/engine/structuralRiskEngine.ts`**
   - Integrated `GraphProjectionService`.
   - `computeImpactAnalysis` now restricts upstream reverse adjacency to dependency-bearing relationships, preventing structural parent containment or route exposure from falsely being flagged as upstream runtime dependents.
   - `calculateModelRiskScore` now evaluates coupling ratio, bottlenecks, and articulation points strictly on $E_{dep}$.
   - Broken dependency detection evaluates only severed runtime callers ($E_{dep}$).
3. **`src/engine/changeSimulatorEngine.ts`**
   - Integrated `GraphProjectionService`.
   - Reverse adjacency maps (`inAdjHypo`, `inAdjCurr`) and broken required dependency analysis now evaluate strictly on dependency relationships, eliminating false cascade alerts for containment or API endpoints.
4. **`objective2/backend/app/services/graph_service.py`**
   - Updated `GraphService.build_networkx_graph(architecture, projection="dependency")` defaulting to `"dependency"`.
   - Added `build_dependency_graph()`, `build_containment_graph()`, `build_api_exposure_graph()`, and `build_full_graph()`.
5. **`objective2/backend/app/services/pipeline_service.py`**
   - `AnalysisPipeline.execute_analysis` now builds the dependency graph for topological metrics, SPOF analysis, and complexity.
   - Passes `dep_relationships` from `GraphProjectionService.get_dependency_relationships(architecture)` to `RiskService.analyze_dependency_risks`.
   - Output `Objective2AnalysisResult.architecture` retains 100% of all entities and relationships.
6. **`objective2/backend/app/models/schemas.py`**
   - Updated `RelationshipType = str` and `EntityType = str` to support arbitrary fine-grained AST types (`LOADS`, `EXPOSES_ROUTE`, `CONSTRUCTS`, etc.) without Pydantic validation failures.
   - Added `confidence: Optional[float] = 1.0` and extended `SourceEvidence` with `lineRange`, `evidenceSnippet`, and `method` fields matching TypeScript AST parser schemas.

---

## 2. Projection Definitions

Every relationship in TraceIQ is categorized into one of four orthogonal semantic projections:

| Projection Category | Description | Edge Type Membership (Case-Insensitive) | Architectural Purpose |
|:---|:---|:---|:---|
| **`dependency`** | Operational or static dependency where the source entity depends on, invokes, or accesses the target entity. | `CALLS`, `USES`, `DEPENDS_ON`, `CONNECTS_TO`, `QUERIES`, `LOADS`, `IMPORTS`, `PUBLISHES`, `SUBSCRIBES` | Used for all dependency density, centrality, bottleneck, circular cycle, SPOF, impact propagation, and risk scoring. |
| **`containment`** | Structural composition and hierarchy where a parent container encapsulates a child component or file. | `CONTAINS` | Used for repository organization, folder trees, and modular hierarchy. Strictly excluded from dependency density and SPOFs. |
| **`apiExposure`** | Boundary surface exposure where a service controller or gateway exposes a network route or HTTP endpoint. | `EXPOSES`, `EXPOSES_ROUTE` | Used for API cataloging, attack surface measurement, and client interface mapping. Not treated as an internal service invocation. |
| **`other`** | Fine-grained static analysis relationships, type inheritance, metadata links, or custom third-party relations. | `REFERENCES_TYPE`, `CONSTRUCTS`, `EXTENDS`, `IMPLEMENTS`, `DECLARES_METHOD`, `DECLARES_FIELD`, `NOTIFIES`, `WRITES`, etc. | Retained 100% in the architecture model for inspection and lineage; excluded from runtime failure propagation. |

---

## 3. Relationship Direction Rules

To ensure mathematical consistency across all graph algorithms (DFS, BFS, Tarjan's SCC, NetworkX DiGraph), relationship directions adhere to the following strict conventions:

```mermaid
flowchart LR
    subgraph Dependency ["Dependency Projection (A -> B: A depends on B)"]
        SvcA["OrderService (Source)"] -->|"CALLS / USES / QUERIES"| SvcB["PaymentService / DB (Target)"]
    end
    subgraph Containment ["Containment Projection (Parent -> Child)"]
        Repo["Root Repository"] -->|"CONTAINS"| Mod["Billing Module"]
    end
    subgraph Exposure ["API Exposure Projection (Service -> Route)"]
        Svc["UserController"] -->|"EXPOSES"| EP["/api/v1/users"]
    end
```

1. **Dependency Relationships (`A -> B`)**:
   - `Source (A)` is the caller/consumer/dependent.
   - `Target (B)` is the callee/provider/dependency.
   - **Direction Semantics:** $A \to B$ means "$A$ requires $B$ to operate".
   - **Forward Adjacency ($Out(A)$):** Components that $A$ depends upon (outbound dependencies).
   - **Reverse Adjacency ($In(B)$):** Upstream components that depend on $B$ (callers / blast radius).
   - **Impact Propagation:** When target $B$ changes or fails, impact flows along reverse edges to callers in $In(B)$.

2. **Containment Relationships (`P -> C`)**:
   - `Source (P)` is the enclosing container / package / folder.
   - `Target (C)` is the enclosed component / class / file.
   - **Isolation:** Never traversed during runtime failure impact analysis.

3. **API Exposure Relationships (`S -> R`)**:
   - `Source (S)` is the service or controller declaring the route.
   - `Target (R)` is the route / URI pattern / contract.
   - **Isolation:** An exposed route is not an external caller or callee of the service.

---

## 4. Consumer Migration List

The following table documents every engine component and consumer migrated in Phase 1:

| Consumer Component | File Path | Migration Action Performed | Projection Applied |
|:---|:---|:---|:---|
| **Python NetworkX Builder** | `objective2/backend/app/services/graph_service.py` | Default graph builder now filters to dependency projection. Added explicit builder methods for all projections. | `dependency` (default) |
| **Python Analysis Pipeline** | `objective2/backend/app/services/pipeline_service.py` | Constructed topological graph and edge risk evaluation on dependency projection while preserving full architecture in output. | `dependency` |
| **Python Risk Service** | `objective2/backend/app/services/risk_service.py` | Edge-level risk scoring and high-risk dependency identification now operates on projected dependency edges. | `dependency` |
| **TS Objective 2 Analysis Engine** | `src/engine/objective2AnalysisEngine.ts` | Adjacency lists (`outAdj`, `inAdj`), undirected adjacency (`undirAdj`), SPOF cut-vertex search, density, cyclomatic complexity, and edge risk scoring now execute on `projections.dependency`. | `dependency` |
| **TS Structural Risk Engine** | `src/engine/structuralRiskEngine.ts` | Upstream caller propagation (`upstreamMap`), coupling ratio, bottleneck detection, articulation points, and severed dependency analysis migrated to dependency projection. | `dependency` |
| **TS Change Simulator Engine** | `src/engine/changeSimulatorEngine.ts` | Upstream BFS propagation (`inAdjHypo`, `inAdjCurr`) and severed caller detection migrated to dependency projection. | `dependency` |
| **Model Invariance Preservation** | All consumers | Retained 100% of all entities and relationships in the returned `ArchitectureModel` data structure across all pipelines. | Complete Model (All Projections) |

---

## 5. Unit Test Results: 10 Required Topologies

Both TypeScript and Python test suites were executed against the 10 required topologies and edge cases:

| Topology # | Name / Test Case | Primary Relationship Type | Expected Category | TS Result | Python Result | Conservation Invariant |
|:---:|:---|:---|:---|:---:|:---:|:---:|
| **1** | Single Invocational Dependency | `CALLS` | `dependency` | **PASS** | **PASS** | Total = 1, Dep = 1, Cont = 0, API = 0, Other = 0 |
| **2** | Utility / Static Usage | `USES` | `dependency` | **PASS** | **PASS** | Total = 1, Dep = 1, Cont = 0, API = 0, Other = 0 |
| **3** | Explicit System Dependency | `DEPENDS_ON` | `dependency` | **PASS** | **PASS** | Total = 1, Dep = 1, Cont = 0, API = 0, Other = 0 |
| **4** | Infrastructure Connection | `CONNECTS_TO` | `dependency` | **PASS** | **PASS** | Total = 1, Dep = 1, Cont = 0, API = 0, Other = 0 |
| **5** | Data Store Query | `QUERIES` | `dependency` | **PASS** | **PASS** | Total = 1, Dep = 1, Cont = 0, API = 0, Other = 0 |
| **6** | Dynamic Module Load | `LOADS` | `dependency` | **PASS** | **PASS** | Total = 1, Dep = 1, Cont = 0, API = 0, Other = 0 |
| **7** | Package Containment | `CONTAINS` | `containment` | **PASS** | **PASS** | Total = 1, Dep = 0, Cont = 1, API = 0, Other = 0 |
| **8** | Route Exposure | `EXPOSES`, `EXPOSES_ROUTE` | `apiExposure` | **PASS** | **PASS** | Total = 2, Dep = 0, Cont = 0, API = 2, Other = 0 |
| **9** | Mixed Graph Topology | Mixed (7 edges of all types) | Mixed Projections | **PASS** | **PASS** | Total = 7, Dep = 3, Cont = 1, API = 2, Other = 1 |
| **10** | Unknown / Custom Relationships | `NOTIFIES`, `INHERITS_FROM`, custom | `other` | **PASS** | **PASS** | Total = 3, Dep = 0, Cont = 0, API = 0, Other = 3 |

### Invariance & Metadata Retention Checks
- **Provenance & Line Ranges:** 100% retained. Verified that `sourceEvidence.file`, `lineRange`, `method`, and `confidence` are identical before and after projection.
- **Reference Preservation:** Output relationship objects preserve identical IDs, sources, and targets without cloning drift.
- **Conservation Formula:** Verified that for all inputs:
  $$\text{totalCount} = \text{dependencyCount} + \text{containmentCount} + \text{apiExposureCount} + \text{otherCount}$$

---

## 6. Python–TypeScript Parity Verification

Cross-engine parity was verified across edge cases and normalization behavior:

1. **Case-Insensitive Normalization:**
   - Both engines normalize types using `.trim().toUpperCase()` / `.strip().upper()`.
   - Verified on variants: `"calls"`, `"Calls"`, `"CALLS"`, `"  cAlLs  "`, `"depends_on"`, `"Depends_On"`. All resolve identically to `dependency`.
2. **Objective 2 Graph Isolation Test:**
   - In a test topology with `RepoRoot -CONTAINS-> ServiceA`, `RepoRoot -CONTAINS-> ServiceB`, `ServiceA -EXPOSES-> /login`, and `ServiceA -CALLS-> ServiceB`:
   - **TypeScript Engine:**
     - Dependency graph edge count: `1`
     - `RepoRoot` in-degree = 0, out-degree = 0 (isolated in dependency view)
     - `/login` in-degree = 0, out-degree = 0 (isolated in dependency view)
     - `ServiceA` out-degree = 1, in-degree = 0; `ServiceB` in-degree = 1, out-degree = 0
     - Returned architecture model: 4 entities, 4 relationships (**100% preserved**)
   - **Python NetworkX Engine:**
     - Dependency graph edge count: `1`
     - `RepoRoot` in-degree = 0, out-degree = 0
     - `/login` in-degree = 0, out-degree = 0
     - `ServiceA` out-degree = 1, in-degree = 0; `ServiceB` in-degree = 1, out-degree = 0
     - Returned architecture model: 4 entities, 4 relationships (**100% preserved**)
   - **Parity Result:** **100% EXACT PARITY** between Python and TypeScript.

---

## 7. Real-Repository Validation Results

The projection service was tested against real extracted repositories using `scripts/test-real-repo-projections.ts`:

| Repository Archive | Entities Extracted | Total Relationships | Dependency Projection ($E_{dep}$) | Containment Projection | API Exposure Projection | Other Types | Obj2 Graph Edge Count | Full Architecture Retained | Status |
|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **`CurdJavaDemo.zip`** | 20 | 21 | **7** (33.3%) | 0 (0.0%) | **14** (66.7%) | 0 (0.0%) | 7 | 21 / 21 (100%) | **PASS** |
| **`microservices-demo-main.zip`** | 29 | 43 | **41** (95.3%) | 0 (0.0%) | **1** (2.3%) | **1** (2.3%) | 41 | 43 / 43 (100%) | **PASS** |
| **`startupsense-main.zip`** | 45 | 48 | **28** (58.3%) | 0 (0.0%) | **19** (39.6%) | **1** (2.1%) | 28 | 48 / 48 (100%) | **PASS** |

### Key Real-Repository Findings
1. **`CurdJavaDemo` (Spring Boot Java):**
   - Contains 14 `EXPOSES` edges representing Spring `@RestController` endpoint routes (`/api/student/create`, `/getall`, etc.) and 7 dependency edges (`USES`: 1, `CALLS`: 5, `QUERIES`: 1).
   - *Impact of Projection:* Isolating the 14 `EXPOSES` edges prevents endpoint routes from inflating controller fan-out, eliminating false-positive bottleneck flags on the REST controller.
2. **`microservices-demo` (Multi-service Go/Java/Node):**
   - 41 dependency edges (`CALLS`: 40, `USES`: 1), 1 `EXPOSES` edge, and 1 `CONSTRUCTS` edge (categorized safely as `other`).
   - *Impact of Projection:* Objective 2 dependency graph contains exactly 41 edges. The `CONSTRUCTS` and `EXPOSES` relationships remain 100% visible in the UI and exported architecture model.
3. **`startupsense` (Next.js / Node / TypeScript):**
   - 28 dependency edges (`CALLS`: 26, `USES`: 2), 19 `EXPOSES` edges (Next.js API route handlers), and 1 `WRITES` edge (categorized as `other`).
   - *Impact of Projection:* API handlers no longer pollute the call-graph density.

---

## 8. Build & Regression Test Results

All regression suites and production frontend builds were executed:

### Test Suites
1. **TypeScript Graph Projection Suite (`scripts/test-graph-projections.ts`):**  
   `10/10` topology test cases PASSED + Invariance Test PASSED + Isolation Test PASSED.
2. **Objective 2 Python Pytest Suite (`objective2/backend/tests`):**  
   `63/63` tests PASSED (including all 6 tests in `test_graph_projections.py`).
3. **Objective 1 Python Pytest Suite (`backend/tests`):**  
   `33/33` tests PASSED.
4. **Real Analyze & Compare Suite (`scripts/test-real-analyze-compare.ts`):**  
   `6/6` end-to-end integration tests PASSED.
5. **Architecture Diff Suite (`scripts/test-architecture-diff.ts`):**  
   `11/11` regression tests PASSED.
6. **Multi-Repo Evaluation Runner (`scripts/evaluate_all_repos.ts`):**  
   Executed across all test fixtures with zero unhandled exceptions or crashes.

### Frontend Builds
1. **Root Frontend (`npm run build`):**  
   `tsc -b && vite build` $\to$ **SUCCESS** (2,026 modules transformed, built in 1.50s).
2. **Objective 2 Frontend (`npm --prefix objective2/frontend run build`):**  
   `tsc -b && vite build` $\to$ **SUCCESS** (2,007 modules transformed, built in 2.23s).
3. **Objective 1 Frontend (`npm --prefix frontend run build`):**  
   `vite build` $\to$ **SUCCESS** (2,864 modules transformed, built in 2.16s).

---

## 9. Remaining Limitations & Boundary Guarantees

In accordance with the mandatory scope boundaries of Phase 1:
- **No Phase 2 Risk Formula Modifications:** Mathematical weights for the composite risk formula, density exponents, and criticality scoring remain in their baseline state and were not altered during this phase.
- **No SPOF Algorithm Modifications:** The articulation point / biconnected component logic itself was not altered; it now correctly evaluates upon the dependency projection rather than the conflated graph.
- **No UI Re-layouts:** Frontends continue to render their standard views without layout disruption.
- **Static Usage vs. Dynamic Invocations:** While `CALLS`, `USES`, `DEPENDS_ON`, and `QUERIES` are now unified under the `dependency` projection, distinguishing purely compile-time type usage from dynamic runtime RPC invocations depends on the fidelity of the upstream language analyzer (e.g. AST vs regex extraction). Phase 1 guarantees that non-dependency relationships (`CONTAINS`, `EXPOSES`) are strictly separated.

---

## Conclusion & Readiness for Phase 2

Phase 1 (P0-REL-01) is complete and verified across both runtimes. The architecture graph projections provide a mathematically sound foundation for downstream risk scoring, SPOF detection, and change impact analysis without altering the underlying raw architectural models.

**Phase 1 is complete. Awaiting user approval before proceeding to Phase 2 (P0-RISK-01 / P0-MET-01 — Risk Score Formulation & SPOF Criteria).**
