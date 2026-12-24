# TRACEIQ Ground-Truth Annotation Protocol (Stage 3 — `v2-independent-gt`)

To overcome the circular calibration limitation (`NOT_INDEPENDENT`) identified in Stage 2, independent reference architectures must be constructed strictly under the protocol below before running TRACEIQ on newly annotated repositories.

---

## 1. Blinding & Independence Rule
1. **Strict Pre-Run Blinding:** Human annotators must inspect **only** the raw source repository (`pom.xml`, `go.mod`, `*.csproj`, `package.json`, source files, `docker-compose.yml`, config files) and **must lock** the reference JSON before executing TRACEIQ on that repository.
2. **Never Calibrate to Extractor IDs:** Reference components use natural source names and semantic categories (`RUNTIME_SERVICE`, `DATASTORE`, `EXTERNAL_SYSTEM`, `API_ENDPOINT`, `DATA_MODEL_DTO`, etc.); matching to TRACEIQ uses documented normalization rules, not post-hoc ID renaming.

---

## 2. Explicit Granularity Tiers

Each repository must declare one granularity tier upfront so evaluators never penalize legitimate fine-grained abstractions as errors:
- **`TIER_A_CONTAINER_SERVICE`:** Deployable services/containers, external APIs, logical queues, and datastores only. Evaluators project TRACEIQ outputs using `is_runtime_component === true` (and/or service/container clustering) when scoring against Tier A.
- **`TIER_B_CLASS_AND_ROUTE`:** Controllers, services, repositories, DbContexts, middleware, workers, domain models/DTOs, declared HTTP API routes, datastores, and external endpoints. Suitable for small/medium single-app repositories (`<= 150` source files).

---

## 3. Annotation Schema (`gt-schema-v2`)

Each reference record specifies:
```json
{
  "repository": "string",
  "commit_sha": "string",
  "license": "SPDX-ID",
  "granularity_tier": "TIER_A_CONTAINER_SERVICE | TIER_B_CLASS_AND_ROUTE",
  "annotators": ["Annotator-1", "Annotator-2"],
  "components": [
    {
      "canonical_name": "OrderService",
      "category": "RUNTIME_SERVICE",
      "source_file": "Services/OrderService.cs",
      "line_range": "10-48"
    }
  ],
  "relationships": [
    {
      "source": "OrderController",
      "target": "OrderService",
      "type": "CALLS",
      "direction_verified": true,
      "source_file": "Controllers/OrdersController.cs",
      "line_range": "24-31",
      "ambiguity_status": "DETERMINISTIC | DYNAMIC_UNRESOLVABLE"
    }
  ]
}
```

---

## 4. Inclusion, Direction & Provenance Rules
1. **Directed Edge Semantics:** `(u, v)` means `u` depends on, invokes, queries, publishes to, imports, or exposes `v`. Route endpoints point `Controller -[EXPOSES]-> API`. Message brokers orient `Producer -[PUBLISHES]-> Topic/Queue -[SUBSCRIBES]-> Worker`.
2. **Negative Exclusions:** Comments, string literals, log text, standard-library imports (`java.util`, `os`, Node built-ins), and third-party libraries (unless modeled as explicit `External System` boundaries like payment/LLM APIs) are **excluded** from internal component/edge truth.
3. **Dynamic Expressions:** Calls built via runtime string concatenation, `reflect`, `importlib`, or IoC dynamic dispatch where static targets are unidentifiable are labeled `ambiguity_status = "DYNAMIC_UNRESOLVABLE"` rather than ground-truth confirmed edges.
4. **Line Provenance Requirement:** Every deterministic relationship requires a manually verified 1-indexed `source_file` and `line_range` directly inspected in source.

---

## 5. Multi-Reviewer Reconciliation Protocol (For Full IEEE Benchmark Study)
- Two software engineering reviewers annotate at least a `25%` overlapping subset (or `100%` of Tier B repositories) independently.
- Measure pre-reconciliation agreement via **Cohen's kappa ($\kappa$)** on component inclusion and edge classification (`CALLS`/`USES`/`QUERIES`/`EXPOSES`/`PUBLISHES`/`SUBSCRIBES`).
- Disagreements are resolved by joint line-by-line code inspection and recorded in an adjudication log before freezing the ground-truth artifact.
