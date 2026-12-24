# TraceIQ — Phase 4 Completion Report: Fix Assistant Cache Identity (`P0-CACHE-01`)

**Date:** 2026-12-13  
**Phase Name & Finding:** **Phase 4 — Fix Assistant cache identity** (`P0-CACHE-01`)  
**Canonical Risk Model Preserved:** `phase2-unified-7dim-v1` (weights, thresholds, and formulas strictly unchanged)

---

## 1. Original Defect (`P0-CACHE-01`)

In [context_retrieval_service.py:55](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py), `ContextRetrievalService.get_trusted_backend_analysis` keyed `_analysis_cache` purely by:

```python
cache_key = f"{project_id or 'anon'}:{sys_name}:{len(entities)}:{len(relationships)}"
```

Because only project identifier, system name, entity count (`N`), and relationship count (`M`) entered the key, two architectures with completely different dependency topologies, entity classifications, source evidence, confidence ratings, or scope flags—sharing equal `(project_id, systemName, N, M)`—collided on the exact same cache slot and returned stale `Objective2AnalysisResult` metrics, SPOFs, risk scores, and findings to the TraceIQ AI Decision Copilot.

---

## 2. Old vs. New Cache Key Design

| Attribute | Legacy Design (`Pre-Phase 4`) | New Design (`Phase 4`) |
| :--- | :--- | :--- |
| **Cache Key Format** | `f"{project_id or 'anon'}:{sys_name}:{len(entities)}:{len(relationships)}"` | `f"{canonical_payload['project_id']}:{sha256_hex_digest}"` |
| **Topology Sensitivity** | None (`N, M` counts only) | Captures sorted edges `(source, target, type, id)` and sorted entities `(id, name, type)` |
| **Classification / Evidence Sensitivity** | None | Captures runtime/artifact flags, entity `metadata`, `sourceEvidence`, `confidence` / `confidence_label` / `confidence_score`, `resolutionStatus`, `unresolvedReason`, `isLimitedArchitecture`, `scope`, `unresolvedSymbols`, `externalDependencies` |
| **Schema / Model Version Binding** | None | Binds `"phase2-unified-7dim-v1"` and `"phase2.1-explainable-v1"` tokens into the hashed payload |
| **Insertion-Order Invariance** | Count-only | Strictly invariant to `entities`, `relationships`, `evidenceList`, `associatedFiles`, `unresolvedSymbols`, and `externalDependencies` insertion order |
| **Non-Determinism Guard** | N/A | Zero timestamps (`extractedAt`) or random UUIDs in hashed payload |

---

## 3. Canonical Architecture Fields Included & Rationale

Implemented in [ContextRetrievalService.build_canonical_architecture_payload](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py):

1. **Architecture-Level Fields:**
   - `project_id` (normalized string, `"anon"` fallback), `systemName`, `inputType` (`"codebase"` vs `"blueprint"` affects provenance completeness checks in Dimension 7).
   - `scope`, `scopeReason`, `isLimitedArchitecture` (checking both `architecture_dict.isLimitedArchitecture` and `inventory.is_limited_architecture`), `limitedArchitectureReason` — directly triggers `broken-fragile-limited-arch` `+0.30` Dimension 7 penalty and warning signals.
   - `risk_formula_version` (`"phase2-unified-7dim-v1"`) and `analysis_schema_version` (`"phase2.1-explainable-v1"`) — prevents cross-version cache reuse if engine constants evolve in future releases.
   - `unresolvedSymbols` and `externalDependencies` (`architecture_dict.externalDependencies` or `inventory.external_dependencies`), deterministically canonicalized and sorted.
   - Top-level `metadata` normalized recursively (`_canonicalize_value`) with sorted dictionary keys and NaN-safe float normalization (`round(val, 6)`).

2. **Canonical Entities (Sorted by `(id, name, type)`):**
   - Core identity & semantics: `id`, `name`, `type`, `technology`, `source`, `description`.
   - Phase 1.2 runtime classification overrides: `component_category`, `is_runtime_component`, `operational_spof_eligible`, `classification_reason` — determines operational SPOF eligibility in `classifier_service.classify_component` and `SpofService`.
   - Evidence & metadata consumed by classifier and Phase 2.1 lineage: `sourceEvidence` (`_canonicalize_source_evidence`), sorted `evidenceList`, sorted `associatedFiles`, and recursively sorted `metadata` (covering `role`, `kind`, `runtime`, `annotations`, `filePath`, `line`, `endLine`, `lineRange`, `snippet`, `layer`, `port`, `framework`).

3. **Canonical Relationships (Sorted by `(source, target, type, id)`):**
   - Core graph structure: `id`, `source`, `target`, `type`, `protocol`.
   - Phase 1.1 / 2.1 provenance & fragility inputs: normalized `confidence`, `confidence_label`, `confidence_score`, `extractionMethod`, `resolutionStatus`, `unresolvedReason`, `description`, and full `sourceEvidence` (`file`, `line`, `lineEnd`, `lineRange`, `snippet`, `statement`, `description`, `method`, `folderModule`, `confidence`, `confidence_label`, `confidence_score`, `resolutionStatus`, `unresolvedReason`).

---

## 4. SHA-256 Implementation Details

- [ContextRetrievalService.compute_architecture_cache_key](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py):
  1. Calls `build_canonical_architecture_payload(architecture_dict, project_id=project_id)`.
  2. Serializes the canonical payload deterministically via:
     ```python
     json.dumps(canonical_payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
     ```
  3. Computes `hashlib.sha256(serialized.encode("utf-8")).hexdigest()`.
  4. Formats key as `f"{canonical_payload['project_id']}:{digest}"`.
- Added explicit invalidation helper `ContextRetrievalService.clear_analysis_cache()` and bounded capacity constant `MAX_CACHE_ENTRIES = 50` preserving existing `> MAX_CACHE_ENTRIES` reset semantics while keeping `_analysis_cache.clear()` fully compatible.

---

## 5. Files Changed

| File | Change Summary |
| :--- | :--- |
| [objective2/backend/app/assistant/context_retrieval_service.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/app/assistant/context_retrieval_service.py) | Implemented `_canonicalize_value`, `_canonicalize_source_evidence`, `build_canonical_architecture_payload`, `compute_architecture_cache_key`, `clear_analysis_cache`, `MAX_CACHE_ENTRIES`, and replaced the count-based cache key in `get_trusted_backend_analysis`. |
| [objective2/backend/tests/test_assistant_failover.py](file:///C:/Users/<username>/Desktop/final%20project/TRACEIQ/objective2/backend/tests/test_assistant_failover.py) | Preserved `test_context_retrieval_analysis_cache` and added comprehensive tests covering topology collision prevention, entity/evidence/metadata invalidation, insertion-order invariance, cache eviction, explicit clearing, and empty/`None` architecture handling. |

*(Zero changes made to risk scoring formulas, weights, thresholds, Objective 2 graph algorithms, Objective 3 simulator, frontends, databases, or server configuration.)*

---

## 6. New Phase 4 Tests & Fresh Verification Results

Executed cleanly after final edits: `objective2\backend\.venv\Scripts\python.exe -m pytest objective2/backend/tests/test_assistant_failover.py -o pythonpath=objective2/backend -v` (**33 passed, 2 warnings in 4.67s**).

| Test Function | Requirement Covered | Fresh Result |
| :--- | :--- | :---: |
| `test_context_retrieval_analysis_cache` | Identical architecture cache reuse (`res2 is res1`) | **PASSED** |
| `test_cache_no_collision_for_different_topology_same_size` | Equal `project_id`, `systemName`, `N=4`, `M=3` (linear chain vs fan-in star) produce distinct 64-char SHA-256 digests and distinct SPOF sets (`["svc-b", "svc-c"]` vs `["svc-d"]`) | **PASSED** |
| `test_cache_invalidates_on_entity_type_and_evidence_and_metadata` | Changes to entity `type` (`Service` -> `Library`), `confidence` (`HIGH` -> `LOW`), `sourceEvidence.file`, `isLimitedArchitecture`/`scope`, `entity.metadata`, and `unresolvedSymbols` each yield distinct SHA-256 keys (`7` unique digests) and recomputed risk scores | **PASSED** |
| `test_cache_insertion_order_invariance` | Shuffling (reversing) both `entities` and `relationships` yields identical SHA-256 key and hits cached analysis (`r2 is r1`) | **PASSED** |
| `test_cache_eviction_invalidation_and_empty_architecture` | `None`/empty architectures return `None` with 0 cache entries; `clear_analysis_cache()` invalidates entries; inserting `> MAX_CACHE_ENTRIES` (`50`) triggers bounded eviction back to `1` entry cleanly | **PASSED** |

---

## 7. Regression & Build Results (Post-Final-Edit Fresh Runs)

| Suite / Build Command | Fresh Outcome | Details / Warnings |
| :--- | :---: | :--- |
| `objective2\backend\.venv\Scripts\python.exe -m pytest objective2/backend/tests/test_assistant_failover.py -o pythonpath=objective2/backend -v` | **33 passed** (4.67s) | 2 deprecation warnings (`starlette.testclient`/`httpx`, `anyio.abc`). |
| `objective2\backend\.venv\Scripts\python.exe -m pytest objective2/backend/tests -o pythonpath=objective2/backend -q` | **94 passed** (4.67s) | Includes `test_assistant_failover.py`, `test_phase2_1_explainability.py`, `test_phase2_2_hardening.py`; 15 deprecation warnings (`testclient`, `anyio`, `datetime.utcnow`). |
| `npx tsx scripts/test-phase2-1-explainability.ts` | **PASS** | `14/14` synthetic + `3/3` real repos (`CurdJavaDemo`, `microservices-demo`, `startupsense`). |
| `npx tsx scripts/test-spof-performance.ts` | **PASS** | `5/5` brute-force SPOF equivalence checks + `N=20..120` scaling (`N=120` in `1688.94 ms`). |
| `npx tsx scripts/test-cross-engine-parity.ts` | **PASS** | `14/14` parity cases passed (`0` mismatches). |
| `npm run build` | **PASS** (`2.35s`) | Root unified Vite build (`2029` modules, `tsc -b && vite build`); non-blocking chunk size notice. |
| `npm --prefix objective2/frontend run build` | **PASS** (`2.64s`) | Standalone Objective 2 build (`2007` modules); non-blocking chunk size notice. |
| `npm --prefix frontend run build` | **PASS** (`2.32s`) | Legacy Objective 1 build (`2864` modules); non-blocking chunk size notice. |

*(Zero skipped tests across all suites above.)*

---

## 8. Cache Eviction and Invalidation Verification

- **Capacity Bound Preserved:** `MAX_CACHE_ENTRIES = 50` retains the exact threshold of the previous implementation (`if len(cls._analysis_cache) > cls.MAX_CACHE_ENTRIES: cls._analysis_cache.clear()`), verified via inserting `51` distinct keys (`len == 51`) followed by the `52nd` insert resetting `_analysis_cache` cleanly to `len == 1`.
- **Explicit Invalidation Preserved:** Both `ContextRetrievalService.clear_analysis_cache()` and direct `ContextRetrievalService._analysis_cache.clear()` invalidate stored entries immediately so subsequent calls recompute fresh `Objective2AnalysisResult` objects (`r2 is not r1`).

---

## 9. Remaining Limitations

1. **Full Cache Clear Eviction Strategy:** Matching prior bounded eviction semantics (`len > 50 -> clear()`), the 52nd distinct cache entry clears all prior entries rather than evicting only the least-recently-used key (`OrderedDict` / LRU). This avoids unbounded growth in long-running processes without changing eviction behavior semantics.
2. **Process-Local Cache Scope:** `_analysis_cache` remains in-memory per Python worker process (`objective2/backend`), independent of SQLite `analysis_runs` persistence (`endpoints.py`).
3. **Dict-Order Sensitivity Inside Nested Freeform `entity.metadata` Lists:** While dictionary keys in `entity.metadata`, entity ordering (`id, name, type`), relationship ordering (`source, target, type, id`), `evidenceList`, `associatedFiles`, `unresolvedSymbols`, and `externalDependencies` are canonicalized and sorted, arbitrary list properties nested inside `entity.metadata` (such as custom arrays) retain their caller list order because generic list ordering can carry semantic meaning (e.g., ordered paths).
