# TRACEIQ — Ground Truth Annotation Guidelines (`gt-schema-v2`)

**Document Version:** 1.0  
**Companion Specification:** `TRACEIQ_INDEPENDENT_VALIDATION_PROTOCOL.md`  
**Purpose:** Standardized manual rules for independent software architects to annotate source-first reference architectures (`components`, `relationships`, roles, directions, and line evidence) with reproducible inter-annotator agreement.

---

## 1. JSON Schema Specification (`gt-schema-v2`)

Every independently annotated benchmark file must follow `gt-schema-v2`:

```json
{
  "repository": "<repo-slug>",
  "archive": "<zip-filename>",
  "schema_version": "gt-schema-v2",
  "granularity_tier": "TIER_A_CONTAINER_AND_INFRA | TIER_B_MODULE_CLASS_AND_BOUNDARY",
  "blinding_note": "Annotated purely from raw repository source before running TRACEIQ.",
  "annotators": ["Reviewer-1-ID", "Reviewer-2-ID"],
  "cohens_kappa": {
    "entity_inclusion": null,
    "relationship_existence_and_direction": null,
    "relationship_type": null,
    "status": "PENDING_DUAL_HUMAN_ANNOTATION"
  },
  "components": [
    {
      "id": "<deterministic-slug>",
      "name": "<Human-Readable Component Name>",
      "category": "RUNTIME_SERVICE | UI_COMPONENT | API_ENDPOINT | DATASTORE | QUEUE_BROKER | EXTERNAL_SYSTEM | DATA_MODEL_DTO | SOURCE_MODULE",
      "source_file": "<relative/path/in/archive>",
      "line_range": "<start>-<end>"
    }
  ],
  "relationships": [
    {
      "source": "<component-id>",
      "target": "<component-id>",
      "type": "CALLS | EXPOSES | QUERIES | CONNECTS_TO | PUBLISHES | SUBSCRIBES | IMPORTS | USES | IMPLEMENTS | EXTENDS",
      "source_file": "<relative/path/in/archive>",
      "line_range": "<start>-<end>"
    }
  ]
}
```

---

## 2. Granularity Tier Selection Rules

Before inspecting source files in depth, both annotators agree at the manifest level which tier applies:

- **Use `TIER_A_CONTAINER_AND_INFRA`** when the repository defines independently deployable containers/processes (`docker-compose.yml`, Kubernetes manifests, or separate per-service `package.json`/`Dockerfile` roots such as `nodejs_microservice` or `microservices-demo`). Include only deployable services, databases, brokers, gateways, and external systems.
- **Use `TIER_B_MODULE_CLASS_AND_BOUNDARY`** when evaluating a single application/service monolith or modular service (`Test2-main`, `startupsense-main`, `CurdJavaDemo`, ASP.NET Core / Go modular APIs). Include runtime entrypoints, controllers, services, repositories, exposed HTTP routes, UI entry/views, datastores, and external APIs.

---

## 3. Component Category & Boundary Decision Rules

| Category | Inclusion Criteria (Source Evidence Required) | Explicit Negative Exclusions |
| :--- | :--- | :--- |
| **`RUNTIME_SERVICE`** | Entrypoint servers (`FastAPI()`, `express()`, `SpringApplication`), injected `@Service`/`@Repository`/controller components, LangGraph/worker orchestrators, executable CLI/pipeline scripts (`app.py`) | Pure `__init__.py` barrel files, type definition modules with zero runtime calls, config constants |
| **`UI_COMPONENT`** | Frontend views/panels/components importing API clients or rendering interactive state (`src/App.tsx`, `src/components/*.tsx`) | Static CSS stylesheets, asset files, test mocks |
| **`API_ENDPOINT`** | Explicit framework route bindings (`@app.get`, `app.post`, `[HttpGet]`, `r.GET`, `@GetMapping`) | Static asset catch-all middleware (`app.get('*')`), route prefixes inside UI fetch helpers |
| **`DATASTORE`** | Actual driver/ORM/engine instantiation (`MySQL`, `PostgreSQL`, `MongoDB`, `Redis`, `FAISS`, SQLite `Database()`, `DbContext`, GORM DB) | Framework names mentioned only inside README prose, prompt strings, comments, or unused dependencies |
| **`QUEUE_BROKER`** | Logical message queue/topic bound via producer or consumer decorator/client (`Celery` queue, `Kafka` topic, RabbitMQ exchange, buffered Go channel) | Task definition functions lacking worker execution/routing evidence |
| **`EXTERNAL_SYSTEM`** | Third-party SDK client initialization or live HTTP/HTTPS host target (`GoogleGenAI`, `OpenAI`, `Tavily`, `OpenWeather`, `api.github.com`, `reddit.com`, `hn.algolia.com`) | Example documentation URLs, local `localhost` dev proxy URLs, XML schema namespaces (`xmlns`) |
| **`DATA_MODEL_DTO`** | Annotated domain entities/DTOs/structs passed as schema payloads (included only in `TIER_B` if referenced cross-layer) | Flagged strictly non-operational for SPOF evaluation (`operational_spof_eligible = false`) |

---

## 4. Relationship Type & Direction Semantics

All directed edges $(u \to v)$ denote **"component $u$ depends on, invokes, exposes, or emits to component $v$"**:

1. **`EXPOSES` (`Service -> API_ENDPOINT`):** Server/controller registers and serves the route. *(Note: frontend client `fetch('/api/x')` is `CALLS` / `CONNECTS_TO` toward the endpoint, NOT `EXPOSES`.)*
2. **`CALLS` (`Caller -> Callee` or `UI -> API_ENDPOINT`):** Synchronous function/method invocation, DI service call, HTTP RPC call, or FE `fetch()` invocation. **Never** emit `CALLS` from callee back to caller, and **never** emit `CALLS` for async queue dispatch (use `PUBLISHES` / `SUBSCRIBES`).
3. **`QUERIES` (`Service/Repository -> DATASTORE`):** Database/vector-store read or write operation (SQL query, JPA repository, GORM, EF Core `DbContext`, FAISS index lookup).
4. **`CONNECTS_TO` (`Service -> EXTERNAL_SYSTEM`):** External third-party SaaS/LLM/REST integration via SDK or HTTP client (`@google/genai`, `OpenWeatherMap`, `GitHub API`, `FeignClient`).
5. **`PUBLISHES` (`Producer -> QUEUE_BROKER`) / `SUBSCRIBES` (`QUEUE_BROKER -> Worker/Consumer`):** Directionality preserves actual event flow (`Producer -> Queue -> Consumer`). Note specifically that declaring `@app.task` in a module without worker startup evidence does **not** create `Queue -> Module SUBSCRIBES`.
6. **`IMPORTS` / `USES` (`Module -> Module` or `Service -> DTO/Interface`):** Compile-time module import or field/parameter type dependency. Distinguish strictly from runtime `CALLS`.

---

## 5. Handling Dynamic Ambiguity & Negative Traps

Annotators must record potential dynamic ambiguity without fabricating edges:
- **Dynamic dispatch / reflection / variable URLs:** Mark candidate component or call with `"status": "AMBIGUOUS_DYNAMIC"` and record expected `unresolvedSymbols` expectation rather than inventing concrete targets.
- **String-literal / prompt / comment traps:** Specifically annotate negative traps observed in source code (e.g., PostgreSQL/Redis names inside LLM prompt strings in `server.ts`, or helper mentions inside comments) under `"negative_exclusions": [...]` to test static-analyzer false-positive immunity.
- **Instance attribute chains (Python `self.agent.run` / JS higher-order callbacks):** Trace the constructor assignment (`self.agent = FlightAgent(...)`) to determine whether a static typed dependency exists in ground truth; if traceable purely statically via `self` type annotation or constructor init, include the dependency edge so parser blind spots are accurately measured as False Negatives.

---

## 6. Two-Annotator Workflow & Cohen's $\kappa$ Computation

To claim **validated independent multi-annotator ground truth** in a final IEEE submission, future human execution must follow this five-step protocol:

1. **Independent Annotation Pass:** Annotator A and Annotator B independently receive only the raw repository archive and these guidelines (neither sees TRACEIQ output or each other's JSON).
2. **Pre-Adjudication Alignment Matrix:** Align Annotator A and Annotator B entities via `source_file` + canonical symbol/route key over the union candidate pool $U = C_A \cup C_B$, forming confusion counts $(n_{11}, n_{10}, n_{01}, n_{00})$ for entity inclusion, directed pair inclusion, and relationship type label agreement.
3. **Inter-Annotator Agreement Calculation:** Compute unweighted Cohen's kappa:
   $$\kappa = \frac{p_o - p_e}{1 - p_e}, \quad p_o = \frac{n_{11}+n_{00}}{N}, \quad p_e = \frac{(n_{11}+n_{10})(n_{11}+n_{01}) + (n_{01}+n_{00})(n_{10}+n_{00})}{N^2}$$
   Target publication acceptance threshold: $\kappa \ge 0.80$ (near-perfect agreement per Landis & Koch) before adjudication.
4. **Adjudication Pass:** Disagreements ($n_{10}, n_{01}$) are resolved by a senior adjudicator referencing exact source line ranges, producing the locked adjudication log (`adjudicated_reason`).
5. **Single-Pass Frozen Evaluation:** Execute TRACEIQ once per adjudicated archive; never re-edit the adjudicated dataset to accommodate TRACEIQ errors.
