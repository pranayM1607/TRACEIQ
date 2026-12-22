# TRACEIQ — Phase 8 Pre-Implementation Audit
## Additional Reliability Work (`P2 Security & Reliability`)

**Audit Date:** 2026-12-13  
**Audit Mode:** Strictly Read-Only Pre-Implementation Audit (Zero source, config, database, or ground-truth edits)  
**Authoritative Phase:** **Phase 8 — Additional Reliability Work (`P2 Security & Reliability`)**  
**Frozen Baselines:** Phases `1`, `1.1`, `1.2`, `2` (`phase2-unified-7dim-v1`), `2.1` (`phase2.1-explainable-v1`), `2.2`, `4` (`P0-CACHE-01`), `5` (`P0-SIM-01`), `6` (`P0-MET-01`/`P0-MET-02`), and `7` (`phase7-set-based-ir-v1` + synchronized `content.md`)

---

## Section 1 — Executive Summary

An independent source-code, test-harness, and non-destructive probe audit confirms that **all three original Phase 8 findings remain open** in the current repository (`src/`, `objective2/backend/`, `scripts/`), though each behaves slightly differently in live code than summarized in early audit notes:

| Workstream | Primary Target | Original Status | Live Verified Status | Implementation Readiness |
| :--- | :--- | :--- | :--- | :--- |
| **A. Java Method Overload Resolution** | `src/engine/javaMavenAnalyzer.ts` (`resolveMethod`, call-site extraction) | Approximate (`m.parameters.length === argCount`) | **CONFIRMED OPEN** — Same-arity overloads (`f(int)` vs `f(String)`) unconditionally return the first declaration (`matching[0]`) with `confidence: 'HIGH'`. Additional parser nuances verified: constructors skipped in `cls.methods`, nested-call commas miscount `argCount`, local variable types unparsed, and Step 4D2 floors `'LOW'` call confidence to `'MEDIUM'`. | **Ready** (isolated to symbol resolution; requires careful confidence parity check with Phase 2 Dim 7) |
| **B. Celery Queue-to-Worker Tracing** | `src/engine/pythonAnalyzer.ts` (`analyzePythonCodebase`) | Partial (`@celery.task` heuristic noted) | **CONFIRMED OPEN (Differs from Legacy Note)** — Current code actually detects `.delay(...)` / `.apply_async(...)` calls and emits `producer -[CONNECTS_TO]-> celery-broker` (`type: 'Service'`), NOT `@celery.task`! Decorator parsing (`@app.task`, `@shared_task`), `queue='...'`, `task_routes`, `send_task(...)`, and **queue/broker-to-worker edges** are missing. Also, existing test `scripts/test_phase3_python.ts` `PY-08` still checks obsolete `'PRODUCES'` rather than `'CONNECTS_TO'`. | **Ready with Scoping Conditions** (must prevent Phase 1.2/Phase 2/Phase 7 regressions on non-Celery repos and keep queue semantics static-honest) |
| **C. SSE Heartbeat & Client-Disconnect Cleanup** | `objective2/backend/app/assistant/endpoints.py` & streaming pipeline | Unprotected SSE stream | **CONFIRMED OPEN** — `/api/v1/assistant/stream` neither injects FastAPI `Request` nor polls `req.is_disconnected()`, sends zero periodic SSE heartbeat comments (`: heartbeat\n\n`) during up to `35.0s` upstream `httpx` TTFB/backoff waits, and has no explicit producer-task cancellation / `aclose()` cleanup on disconnect. Frontend `assistantApiClient.ts` also lacks `AbortController`, and fast-path emits `type: "end"` instead of `"done"`. | **Ready** (lowest cross-phase regression risk; zero impact on Phase 1–7 graph or benchmark outputs) |

**Fresh Non-Destructive Verification Executed During This Audit:**
- Objective 2 assistant failover suite (`objective2/backend/.venv/Scripts/python.exe -m pytest tests/test_assistant_failover.py -v`): **33 passed, 0 failed** (with `2` Starlette/AnyIO deprecation warnings) in `2.65s`. Currently contains HTTP `/chat` quick-response coverage, **zero** `/api/v1/assistant/stream` SSE disconnect/heartbeat tests.
- In-memory non-destructive `npx tsx -` probes on synthetic Java and Celery fixtures (zero files written to disk or `reports/`): confirmed both Workstream A same-arity overload selection (`handle(int)` selected with `HIGH` for `proc.handle("abc")`) and Workstream B omission of worker/queue edges (`worker_caller-service -[CONNECTS_TO]-> celery-broker` only, no edge to task worker, `CALLS` emitted solely via Python import).

---

## Section 2 — Original Roadmap Requirements

From [TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_MASTER_ROADMAP_RECONCILIATION.md#L65-L88) and [TRACEIQ_P0_SOURCE_CODE_VERIFICATION_AUDIT.md](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/reports/TRACEIQ_P0_SOURCE_CODE_VERIFICATION_AUDIT.md#L183-L285):

- **Authoritative Phase Identity:** **Phase 8 — Additional Reliability Work** (`P2 Security & Reliability`, scheduled post-Phase 7).
- **Exact Authorized Scope (Three Workstreams Only):**
  1. **Workstream A:** Improve Java method overload resolution in `src/engine/javaMavenAnalyzer.ts` to use parameter type information alongside arity rather than `m.parameters.length === argCount` alone.
  2. **Workstream B:** Implement explicit Celery producer-to-queue and queue-to-worker dependency-edge tracing in `src/engine/pythonAnalyzer.ts`.
  3. **Workstream C:** Harden `/api/v1/assistant/stream` Server-Sent Events (`endpoints.py` and streaming stack) with active SSE heartbeat pings and client-disconnect cancellation/cleanup.
- **Boundary Rules:**
  - Do **not** alter Objective 2 risk formulas, weights, thresholds, or canonical engine identifier (`phase2-unified-7dim-v1`).
  - Do **not** alter Phase 4 SHA-256 Assistant cache key construction (`context_retrieval_service.py`).
  - Do **not** alter Phase 5 sequential Change Simulator attribution (`simulation_service.py`, `changeSimulatorEngine.ts`).
  - Do **not** alter Phase 6 complexity/degree formulas (`cycle_rank = E - V + P`, `ROUND_HALF_UP`).
  - Do **not** alter Phase 7 evaluator rules or ground-truth JSON specs (`evaluation/ground_truth/*.json`).
  - Do **not** execute `scripts/test_phase2_java.ts` or `scripts/test_phase3_python.ts` unguarded during read-only inspection because both directly overwrite `reports/reconstruction-*.json` on completion.

---

## Section 3 — Workstream A: Java Method Overload Resolution

### 3.1 Observed Source Implementation & Line-Level Root Causes

Primary file: [javaMavenAnalyzer.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/engine/javaMavenAnalyzer.ts)

1. **Discarded Call-Site Argument Expressions (`L87-95`, `L793-814`):**
   - `JavaMethodCallSite` (`L87-95`) stores `targetVar`, `methodName`, `line`, `snippet`, `isConstructor`, `constructedType`, and `argCount?: number`. It captures **neither** the raw argument substring (`rawArgs`) **nor** inferred per-argument types (`argTypes?: string[]`).
   - At `L796` (constructors) and `L813` (method calls), extraction runs:
     ```ts
     const argCount = rawArgs ? rawArgs.split(',').length : 0;
     ```
     **Nested-comma defect:** A call such as `compute(Math.max(1, 2), "x")` splits on all commas inside `rawArgs`, miscounting `argCount` as `3` instead of `2`. Furthermore, `rawArgs` is discarded immediately after computing `argCount`.
2. **Method Declaration Parameter Parsing (`L706`, `L742-755`):**
   - `cls.methods` (`JavaMethodDecl`, `L97-107`) parses parameter lists via `rawParams.split(',')`, stripping `<...>` generics (`pTypeRaw.split('<')[0].trim()`) into `{ name: pName, type: pType }`.
   - **Constructors skipped:** `L706` requires a return type token before method name (`returnType methodName(...)`), so Java constructors are omitted from `cls.methods`. `Varargs` (`String... items`) retains `...` in `pType`.
   - Generic parameter types such as `List<String>` are collapsed to raw `List`, which is adequate for primary JVM overload resolution (due to erasure) when paired safely, though typed literals/expressions must normalize equivalently.
3. **Missing Local Variable & Field Inference (`L773-836`, `L1023-1062`):**
   - `JavaSymbolResolver.resolveVariableType()` (`L1023-1062`) searches: (a) containing `sourceMethod.parameters`, (b) any parameter across `sourceClass.methods`, (c) `sourceClass.fields`, (d) class name match (`resolveType`), and (e) PascalCase class lookup. Local variable declarations inside method bodies (`String s = "hi"; int n = 1; Service svc = ctx.getBean(...);`) are not extracted, leaving call-site identifier arguments typed only if they correspond to parameters or fields.
4. **Arity-Only Selection & Unchecked Confidence (`L1068-1109`):**
   - `resolveMethod(targetClass, methodName, argCount)` (`L1068-1109`):
     - If `matching.length === 1`, returns `{ method: matching[0], confidence: 'HIGH', isStatic }`.
     - If `matching.length > 1` and `argCount !== undefined`, executes:
       ```ts
       const exactArgMatch = matching.find((m) => m.parameters.length === argCount);
       if (exactArgMatch) return { method: exactArgMatch, confidence: 'HIGH', isStatic };
       ```
     - **Verified defect:** Non-destructive in-memory execution on `class Processor { void handle(int count) {} void handle(String payload) {} }` queried with `resolveMethod(procCls, 'handle', 1)` returned `{ method: { name: 'handle', parameters: [{ name: 'count', type: 'int' }] }, confidence: 'HIGH' }`, unconditionally claiming `HIGH` confidence even when multiple single-parameter overloads exist.
     - Additionally, `resolveMethod` only scans `targetClass.methods` without walking `targetClass.superClass` when an inherited method matches.
5. **Step 4D2 Confidence Floor (`L1884-1899`):**
   - In Step 4D2 (`L1884-1899`), `const callConfidence = methodRes.confidence === 'LOW' ? 'MEDIUM' : methodRes.confidence;` upgrades any `'LOW'` ambiguity signal from `resolveMethod` to `'MEDIUM'`.
   - Crucially, existing edge test `JAVA-08` in [test_phase2_java.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test_phase2_java.ts#L380-L419) (`reports/reconstruction-java-maven-tests.json:60-65`) only tests distinct-arity overloading (`compute(int)` vs `compute(int, int)`).

### 3.2 Smallest Safe Fix Design (Workstream A)

1. **Balanced Top-Level Argument Splitter + Raw Argument Capture:**
   - Replace naive `rawArgs.split(',')` with depth-aware scanning tracking `(...)`, `<...>`, `[...]`, `{...}`, and string/char literals `"..."` / `'...'` so `foo(bar(1, 2), "a,b")` yields exact `argCount = 2` and `rawArgList = ['bar(1, 2)', '"a,b"']`.
2. **Local Variable Declaration Pass Inside Method Bodies (`sourceMethod` scope):**
   - Extract simple local variable declarations (`Final? Type varName [= ...]`) scoped to the enclosing `JavaMethodDecl` so `String id = ...; svc.find(id)` resolves `id -> String`.
3. **Call-Site Argument Type Inference (`argTypes: Array<string | null>`):**
   - Infer types conservatively from observable static evidence only:
     - Literals: `"..."` -> `String`; `'a'` -> `char`; `true`/`false` -> `boolean`; integer literals -> `int`; `...L` -> `long`; decimal literals -> `double`; `...f`/`...F` -> `float`; `null` -> `null` (reference-compatible).
     - `new Foo(...)` -> `Foo`.
     - Identifiers -> `resolveVariableType(sourceClass, sourceMethod, expr)`.
     - Expressions with unknown/chained return types -> `null` (unknown, triggers fallback/ambiguity rules rather than guessing).
4. **Java Compatibility Scoring in `resolveMethod(targetClass, methodName, argCount, argTypes)`:**
   - Precedence per candidate with `parameters.length === argCount` (and optional `...` varargs compatibility only when non-varargs fail):
     1. **Exact type match** (`int` === `int`, `String` === `String`, `Integer` vs `Integer`).
     2. **Primitive widening & boxing/unboxing compatibility** (`byte -> short -> int -> long -> float -> double`, `char -> int`; `int <-> Integer`, etc.).
     3. **Reference subtype / interface assignability** (via resolved `superClass` / `interfaces`, `Object` catch-all, `null` compatible with non-primitive types).
     4. **Disambiguation rule:**
        - **Unique best tier match:** select candidate with `confidence: 'HIGH'` (if exact/widening) or `'MEDIUM'` (if inferred via `null` or partial unknown types).
        - **Tie among >= 2 same-tier candidates OR unknown `argTypes` with >1 same-arity candidates:** deterministically select first tie candidate **without claiming `HIGH`**, returning `confidence: 'MEDIUM'` (with explicit ambiguity metadata / warning if unresolved), and stop silently masking overload ambiguity as `HIGH`.
        - Never fabricate runtime dispatch semantics across uninspected bytecode/reflection.

### 3.3 Required Test Matrix (Workstream A)

| ID | Scenario | Expected Behavior |
| :--- | :--- | :--- |
| **A-01** | Different arities (`f(int)` vs `f(int, int)`) | Exact match via balanced arg count, `HIGH` confidence (`JAVA-08` preserved). |
| **A-02** | Same arity, exact distinct types (`handle(int)` vs `handle(String)`) with `"abc"` vs `42` | Selects `handle(String)` for `"abc"`, `handle(int)` for `42`, both `HIGH`. |
| **A-03** | Primitive widening (`log(long)` vs `log(String)`) called with `42` | Matches `log(long)` cleanly via Java primitive widening order. |
| **A-04** | Inheritance / interface assignability (`save(BaseEntity)` vs `save(String)` called with `Student extends BaseEntity`) | Matches `save(BaseEntity)` via class hierarchy check. |
| **A-05** | Unknown/chained expression argument (`handle(other.compute())`) with 2 same-arity candidates | Falls back deterministically without crashing; **must NOT** report `HIGH` confidence (downgrades to `MEDIUM`/ambiguous). |
| **A-06** | Nested commas & string commas (`process(map.get(a, b), "x,y")`) | Top-level splitter yields `argCount === 2`, not `4`. |
| **A-07** | Autoboxing / wrapper (`set(Integer)` vs `set(String)` with literal `7`) | Selects `set(Integer)` via deterministic boxing rank. |
| **A-08** | `null` literal against single vs overloaded reference params (`send(String)` vs `send(Order)`) | Matches uniquely if only 1 reference param; marks ambiguous (`MEDIUM`, never `HIGH`) when 2 reference overloads tie on `null`. |
| **A-09** | Ambiguous tie or local variable (`String x = getId(); svc.find(x)`) | Resolves local `x -> String`; on genuine tie (`send(null)`), deterministically selects & marks non-`HIGH`. |

---

## Section 4 — Workstream B: Celery Queue-to-Worker Dependency Tracing

### 4.1 Observed Source Implementation & Line-Level Facts

Primary file: [pythonAnalyzer.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/engine/pythonAnalyzer.ts)  
Orchestrator: [codebaseAnalyzer.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/engine/codebaseAnalyzer.ts#L1291-L1325) (`L3745-3762`)

1. **Current Celery Extraction Behavior:**
   - Inside `extractFileFacts` (`L343-353`):
     ```ts
     const celeryDelayMatch = trimmed.match(/([a-zA-Z0-9_]+)\.(?:delay|apply_async)\s*\(/);
     if (celeryDelayMatch) {
       callSites.push({ target: celeryDelayMatch[1], method: 'delay', line, snippet: trimmed, isDelay: true });
     }
     ```
   - `hasCelery` flags Python files containing `from celery` / `import celery` or `c.isDelay`, tagging `technology` as `'Python / Celery'` (`L670`).
   - At `L774-799`, if **any** call site in file `pf` has `c.isDelay`:
     - Registers entity `{ id: 'celery-broker', name: 'Celery Task Queue', type: 'Service', technology: 'Celery / AMQP / Redis' }` (defaulting in `componentClassifier.ts:90` / `classifier_service.py:98` to `RUNTIME_SERVICE`, `operational_spof_eligible: true`).
     - Emits edge: `registerRel(serviceId, 'celery-broker', 'CONNECTS_TO', 'Celery Task Queue Protocol', ..., 'Celery Task Extractor', 'HIGH')`.
   - **What is completely absent:**
     - Zero parsing of `@app.task`, `@celery.task`, `@shared_task`, `@worker.task` decorators (or their `name=...`, `queue=...` keyword arguments).
     - Zero parsing of `Celery(...)` initialization, `include=[...]`, `autodiscover_tasks(...)`, `app.conf.task_routes`, or `task_queues`.
     - Zero extraction of `app.send_task('task.name', ..., queue='...')` or `.apply_async(..., queue='...')` routing kwargs.
     - Zero representation of named Celery queues (`default` vs named queue channels) when configured, and **zero broker/queue-to-worker subscription edges** back to the defining worker module (`tasks.py` -> `tasks-service`).
   - Verified via non-destructive `npx tsx -` probe: given `tasks.py` (`@app.task(queue='emails') def send_email(...)`) and `worker_caller.py` (`send_email.delay()`, `send_email.apply_async([], queue='emails')`), `analyzePythonCodebase` emitted `worker_caller-service -[CONNECTS_TO]-> celery-broker` and import-driven `worker_caller-service -[CALLS]-> tasks-service`, with **zero queue nodes** and **zero edges from broker/queue to `tasks-service`**.
2. **Discovered Test Discrepancy (`PY-08`):**
   - In [scripts/test_phase3_python.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/scripts/test_phase3_python.ts#L322), test `PY-08` asserts:
     ```ts
     assert(
       res.relationships.some((r) => r.type === 'PRODUCES' && r.target === 'celery-broker'),
       ...
     );
     ```
     However, `pythonAnalyzer.ts:790` actually emits `'CONNECTS_TO'`, and `'PRODUCES'` is **not** even in `DEPENDENCY_RELATIONSHIP_TYPES` (`graphProjectionService.ts` / `graph_projection_service.py` contain `CALLS`, `USES`, `DEPENDS_ON`, `CONNECTS_TO`, `QUERIES`, `LOADS`, `IMPORTS`, `PUBLISHES`, `SUBSCRIBES`). Neither Phase 1.1 nor Phase 6 updated `PY-08`, meaning `test_phase3_python.ts` currently fails on `PY-08` if executed!
3. **Manifest Overlap in `codebaseAnalyzer.ts` (`L3745-3762`):**
   - `codebaseAnalyzer.ts:3750-3761` separately registers `'redis-cache'` (`type: 'Database'`, `technology: 'Redis / Celery'`) if `REDIS_HOST`/`redis://` exists alongside `celery` in `requirements.txt`, connected via `'USES'`. Queue-to-worker tracing in `pythonAnalyzer.ts` must preserve compatibility with this manifest rule without duplicating nodes for the same artifact.

### 4.2 Relationship Type & Granularity Design (Workstream B)

1. **Preserve Projection Membership Without Breaking Phase 1–2 Parity:**
   - `GraphProjectionService` (TS & Python) already includes `PUBLISHES`, `SUBSCRIBES`, `CONNECTS_TO`, and `CALLS` in `DEPENDENCY_RELATIONSHIP_TYPES`. Using **`PUBLISHES`** (or retaining `CONNECTS_TO` where generic) and **`SUBSCRIBES`** for Celery producer -> queue/broker -> worker **requires zero modification to frozen `GraphProjectionService`**!
   - **Important Granularity Check:** Defining queue nodes as `type: 'Service'` (`RUNTIME_SERVICE`) places them in `operational_spof_eligible: true` (`componentClassifier.ts:90` matches `tech.includes('celery')`). That is accurate for a dedicated broker (`celery-broker`), whereas logical channel/queue splits or direct broker->worker edges must avoid creating spurious SPOFs unless evidenced by distinct broker/queue targets. For benchmark stability (`AI-Customer-Feedback-Analyzer` has zero Celery usage, so `evaluate_accuracy.ts` on existing 3 benchmark repos stays 100% unchanged), Celery queue nodes/edges must activate **strictly when explicit Celery evidence exists**.
2. **Minimal Safe Extraction Rules (Evidence-Backed Only):**
   - **Task Definition Registry:** Extract `@app.task(...)` / `@celery.task(...)` / `@shared_task(...)` + following `def task_fn(...)`, recording canonical task name (`name='...'` fallback `module.task_fn`), defining `serviceId`, explicit decorator `queue='...'` if present, line number, and snippet.
   - **Routing Configuration Extraction:** Parse static `task_routes = { ... }` / `app.conf.task_routes` entries mapping task pattern/name -> queue string, and `Celery(..., broker=..., include=[...])` / `app.autodiscover_tasks([...])` wiring.
   - **Producer Dispatch Resolution:** On `task_fn.delay(...)`, `task_fn.apply_async(..., queue=...)`, or `send_task('task.name', ..., queue=...)`:
     - Preserve producer -> `'celery-broker'` (`CONNECTS_TO`) **or** named queue target `'celery-queue-<sanitized>'` when an explicit queue name is resolved (`PUBLISHES` / `CONNECTS_TO`), maintaining compatibility for `celery-broker` consumers (`PY-08` should be reconciled cleanly to accept valid dependency relationship semantics aligned with `GraphProjectionService`).
   - **Queue/Broker-to-Worker Subscription Edge:** Link `'celery-broker'` (and/or resolved queue entity) `-[SUBSCRIBES]->` defining worker `serviceId` (evidenced by the `@task` decorator / `Celery(..., include=...)` / `autodiscover_tasks`), rather than only a dead-end node! Never emit a direct `producer -[CALLS]-> worker` edge from `.delay()`/`.apply_async()` alone (note: an explicit Python `import` still emits `IMPORTS`/`CALLS` only from real Python syntax), and **never** connect unrelated tasks/workers merely because both use Celery unless they share an evidenced queue/task target or explicit routing rule!

### 4.3 Required Test Matrix (Workstream B)

| ID | Scenario | Expected Behavior |
| :--- | :--- | :--- |
| **B-01** | Producer `.delay()` -> `@app.task` in separate worker module | Producer links to broker/queue; broker/queue links `SUBSCRIBES` to defining worker `serviceId` with line/snippet evidence. |
| **B-02** | `.apply_async(..., queue='emails')` matching `@shared_task(queue='emails')` | Resolves `'emails'` queue channel connecting producer and email worker exclusively. |
| **B-03** | Named custom task (`@app.task(name='billing.charge')`) triggered via `app.send_task('billing.charge')` | Resolves cross-file without direct Python import; links producer -> broker/queue -> billing worker. |
| **B-04** | Static `app.conf.task_routes = {'reports.*': {'queue': 'reports'}}` | Routes matching tasks to `reports` queue and links to matching worker. |
| **B-05** | `Celery('app', include=['pkg.tasks'])` / `app.autodiscover_tasks(['orders'])` | Captures worker module registration cleanly without requiring fragile runtime heuristics. |
| **B-06** | Two independent queues (`queue='a'` on `worker_a`, `queue='b'` on `worker_b`) | Producer dispatching only to `'a'` does **NOT** create spurious edges to `worker_b`! |
| **B-07** | Dynamic queue variable (`apply_async(queue=dyn_q)`) or unknown `send_task(task_var)` | Falls back cleanly to default `celery-broker` with `MEDIUM` / unresolved warning; zero fabricated queue edges. |
| **B-08** | Multi-worker fan-out on shared queue (`queue='default'`) vs import-only `CALLS` | Both workers connect from shared queue without conflating async `.delay()` with synchronous direct `CALLS`. |
| **B-09** | Non-Celery Python codebase (e.g., `AI-Customer-Feedback-Analyzer`) | Zero Celery entities/edges created; Phase 7 accuracy benchmark output 100% invariant. |

---

## Section 5 — Workstream C: SSE Heartbeat & Client-Disconnect Cleanup

### 5.1 Observed Streaming Stack Trace (End-to-End)

Inspected files:
- Backend endpoint: [endpoints.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/assistant/endpoints.py#L139-L174)
- Assistant orchestrator: [assistant_service.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/assistant/assistant_service.py#L75-L139)
- Failover manager: [failover_manager.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/assistant/failover_manager.py#L145-L345)
- Streaming providers: [groq_provider.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/assistant/providers/groq_provider.py#L161-L198), [gemini_provider.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/assistant/providers/gemini_provider.py#L157-L190)
- Config timeouts: [config.py](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/objective2/backend/app/assistant/config.py#L115-L119) (`REQUEST_TIMEOUT_SECONDS = 35.0`)
- Frontend SSE consumer: [assistantApiClient.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/src/services/assistantApiClient.ts#L261-L338)
- Dev proxy: [vite.config.ts](file:///c:/Users/prana/Desktop/final%20year%20project/TRACEIQ/vite.config.ts#L1-L22) (`/api` -> `http://127.0.0.1:8001`)

**Verified Architectural Gaps in Current SSE Pipeline:**

1. **No `Request` Parameter or Disconnect Polling (`endpoints.py:139-174`):**
   - `stream_endpoint(request: AssistantChatRequest)` accepts only the Pydantic body (`AssistantChatRequest`), omitting FastAPI's `http_request: Request`.
   - `event_generator()` simply loops `async for event in assistant_service.stream_assistant(...)` and yields `f"data: {json.dumps(event)}\n\n"`.
2. **Unbounded Silent Hang During Slow TTFB / Failover Backoff:**
   - Each provider (`GroqProvider`, `GeminiProvider`) opens an `httpx.AsyncClient(timeout=35.0)` (`config.py:117`), and `failover_manager.py:294` performs `await asyncio.sleep(jitter)` between retries across keys/providers.
   - While awaiting the first token (`anext(aiter)` blocked on upstream HTTP or backoff sleep), `event_generator()` yields **zero bytes**, causing proxies, Vite dev server, or browsers to see an idle HTTP connection for up to `35+` seconds and leaving no opportunity for Starlette/FastAPI disconnect detection until the next `yield` raises or `anext()` returns!
3. **Why Both `asyncio.wait_for`/`wait` AND Explicit Task Cancellation / `aclose()` Are Required:**
   - Simply checking `if await http_request.is_disconnected(): break` at the top of `async for event in aiter:` **fails when `aiter` is blocked waiting on slow upstream chunks** — the check only runs after an event arrives!
   - Conversely, racing `next_event_task = asyncio.create_task(aiter.__anext__())` against a `heartbeat_interval` timeout (and periodic disconnect checks in `finally:`):
     - Emits standard SSE comment heartbeats (`: heartbeat\n\n` — RFC-compliant SSE that is **already safely ignored** by `assistantApiClient.ts:296`: `if (!trimmed || !trimmed.startsWith('data:')) continue;`), keeping the TCP socket active without polluting chat token streams!
     - Periodically checks `await http_request.is_disconnected()` **even when the LLM produces 0 tokens**.
     - On client disconnect or `asyncio.CancelledError`, explicitly cancels the pending `next_event_task`, awaits it safely (`contextlib.suppress`), and invokes `await aiter.aclose()` inside `try ... finally` so `failover_manager` / `groq_provider` / `gemini_provider` exit their `async with client.stream(...)` & `async with httpx.AsyncClient(...)` context managers immediately (note: both providers catch `Exception`, **not** `BaseException`/`CancelledError`, so prompt cancellation closes sockets cleanly!).
4. **Frontend Consumer & Schema Nuances (`assistantApiClient.ts` & `assistant_service.py`):**
   - `assistantApiClient.ts:261-338` uses `fetch('/api/v1/assistant/stream', ...)` without passing an `AbortSignal` (`signal?: AbortSignal`), preventing the React drawer from aborting an in-flight stream cleanly on close/clear/unmount.
   - `assistant_service.py:104` fast-path emits `{"type": "end", ...}` whereas `failover_manager.py:230` emits `{"type": "done", ...}` and `assistantApiClient.ts:324` checks `event.type === 'done'` (working only via EOF fallback at `L334`). Aligning terminal payload semantics or accepting `'done' | 'end'` consistently avoids subtle UI stalls when a stream remains open briefly for cleanup.
   - `assistant_service.py:133-136` appends turns to `conv_service.add_turn` only after full loop completion, meaning aborted streams naturally avoid writing partial truncated turns to history.

### 5.2 Smallest Safe Fix Design (Workstream C)

- Inject `http_request: Request` into `stream_endpoint` (`endpoints.py:140`) without changing route path, request model (`AssistantChatRequest`), or response headers (`Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`).
- Extract a clean, reusable async generator wrapper (configurable heartbeat interval via env/parameter defaulting ~`10–15s` in production and millisecond-overridable in unit tests) that:
  1. Races `anext(aiter)` against heartbeat timeout & disconnect check.
  2. Yields `: heartbeat\n\n` when upstream stalls past interval.
  3. Breaks cleanly when `await http_request.is_disconnected()` returns `True` or `StopAsyncIteration` occurs.
  4. In `finally:`, cancels any pending `__anext__` task and `await aiter.aclose()` with `asyncio.shield` / `suppress(StopAsyncIteration, asyncio.CancelledError)` so underlying `httpx` streams close deterministically.
- Add optional `signal?: AbortSignal` parameter to `assistantApiClient.ts` `streamMessage(...)` (and wire cleanup if active in `TraceIQAssistant.tsx`) without changing non-streaming `/chat` behavior or Assistant cache keys.

### 5.3 Required Test Matrix (Workstream C)

| ID | Scenario | Expected Behavior |
| :--- | :--- | :--- |
| **C-01** | Slow upstream TTFB exceeding heartbeat interval (`fake_stream` delays before first token) | Emits `: heartbeat\n\n` comments before/between tokens; delivers full tokens unmodified afterwards. |
| **C-02** | Mid-stream pause between tokens | Heartbeat keepalives emitted on stall without corrupting `data: {...}` JSON lines. |
| **C-03** | Client disconnects (`is_disconnected() -> True`) while generator is idle-blocked on upstream `asyncio.Event.wait()` | Promptly exits stream loop, cancels in-flight upstream task, triggers `aclose()` cleanup of provider `AsyncClient`. |
| **C-04** | Client cancels/closes mid-token (`GeneratorExit` / `CancelledError`) | `finally:` runs `aclose()` and cancels child task; no zombie background task warnings or leaked tasks. |
| **C-05** | Multiple concurrent SSE streams, one disconnects | Only disconnected stream cancels; sibling active stream finishes unaffected. |
| **C-06** | Provider failover sleep during retry (`failover_manager` 429 -> backup) while delayed or disconnected | Heartbeat stays alive across failover; disconnect during failover stops subsequent provider attempts. |
| **C-07** | Fast-path quick response stream (`/stream` with greeting `"hi"`) | Completes immediately without unnecessary heartbeat delay and closes cleanly. |
| **C-08** | Upstream exception mid-stream | Yields sanitized SSE error payload, closes upstream generator cleanly, logs without leaking raw secrets/API keys. |
| **C-09** | Frontend SSE line parser (`assistantApiClient.ts`) receiving `: heartbeat\n\n` comments & optional `AbortSignal` | Skips `: heartbeat\n\n` cleanly (`L296`), respects `AbortSignal` without throwing unhandled rejection if aborted intentionally. |

---

## Section 6 — Cross-Phase Compatibility & Frozen Baseline Protection

| Frozen Phase / Artifact | Phase 8 Interaction Assessment | Protection Rule |
| :--- | :--- | :--- |
| **Phases 1, 1.1, 1.2** (`graphProjectionService`, `entityIdentity`, `componentClassifier`, `classifier_service`) | **Zero changes needed** to projections or classifiers. `CONNECTS_TO`, `PUBLISHES`, `SUBSCRIBES`, `CALLS`, `USES` are already members of `DEPENDENCY_RELATIONSHIP_TYPES`. Workstream A only adjusts overload candidate matching/confidence in `javaMavenAnalyzer.ts`. | Do NOT modify `graphProjectionService.*`, `entityIdentity.ts`, or `componentClassifier.*` / `classifier_service.py`. |
| **Phase 2 / 2.1 / 2.2** (`unifiedRiskEngine.ts`, `unified_risk_engine.py`, `spof_service.py`, `phase2-unified-7dim-v1`) | **Formulas untouched.** Note: in `unifiedRiskEngine.ts:794,829`, Dimension 7 (`broken_fragile`, weight `14`) checks `confidence === 'LOW'` (`0.50 * lowConfCount`), while `javaMavenAnalyzer.ts:1895` currently floors `'LOW'` call confidence to `'MEDIUM'`. Therefore, any confidence change between `'HIGH'` and `'MEDIUM'` leaves Dim 7 numerically identical, whereas emitting `'LOW'` or `UNRESOLVED` symbols would legitimately register in Dim 7. Verify all 3 real benchmark repositories remain parity-identical after Phase 8! | Zero changes to `unifiedRiskEngine.*`, `spof_service.py`, risk weights, or thresholds. Run full real-repo + parity regressions (`test-cross-engine-parity.ts`, `test_phase2_1_explainability.py`). |
| **Phase 4** (`context_retrieval_service.py`, `P0-CACHE-01`) | **Zero changes.** SHA-256 canonical cache identity (`project_id`, sorted entities/relationships, evidence/confidence) stays completely untouched; Assistant `/stream` disconnect cleanup wraps only response delivery in `endpoints.py` + `assistantApiClient.ts`. | Do NOT alter `build_canonical_architecture_dict` or `_compute_architecture_digest`. |
| **Phase 5** (`simulation_service.py`, `changeSimulatorEngine.ts`, `P0-SIM-01`) | **Zero changes.** No Phase 8 workstream touches sequential mutation logic or modeled risk ledger conservation. | Re-run `test-phase5-simulation.ts` & backend simulation pytest suite to verify zero regression. |
| **Phase 6** (`complexity_service.py`, `objective2AnalysisEngine.ts`, `ROUND_HALF_UP`) | **Zero changes** unless a Java overload fix alters `CurdJavaDemo` edge set (expected `0` topology change on `CurdJavaDemo` since its endpoints/DTOs/repo calls preserve exact `(source, target, type)` pairs — verify explicitly!). | Re-run full Phase 6 topology + `ROUND_HALF_UP` parity tests and verify identical `CurdJavaDemo` `cycle_rank`, `average_total_degree`, and `average_out_degree`. |
| **Phase 7** (`scripts/evaluate_accuracy.ts`, `content.md`, `evaluation/ground_truth/*.json`) | **Ground-truth JSON files frozen (`0` edits).** Workstream A must not degrade `CurdJavaDemo` accuracy (`100%` Entity F1, `100%` Direction, `100%` Type); Workstream B must not pollute `AI-Customer-Feedback-Analyzer` (`0` Celery files) or `nodejs_microservice`. Wait until Phase 8 finishes to run `evaluate_accuracy.ts` verification (without modifying benchmark rules). | Never alter `evaluation/ground_truth/*.json` or Phase 7 IR scoring formulas. |

---

## Section 7 — Proposed Phase 8 Implementation Scope

### In-Scope Files (Smallest Safe Set)
- **Workstream C:**
  - `objective2/backend/app/assistant/endpoints.py` (inject `Request`, bounded heartbeat/disconnect SSE generator with `aclose()`/task cancellation)
  - Optionally `objective2/backend/app/assistant/assistant_service.py` (harmonize fast-path `"type": "done"`/`"end"` or leave `"done"` while keeping backward compatibility) & `src/services/assistantApiClient.ts` (`AbortSignal` support + safe abort handling; optionally `src/components/assistant/TraceIQAssistant.tsx` cleanup ref on close/unmount)
  - Tests: `objective2/backend/tests/test_assistant_failover.py` (or dedicated `test_assistant_sse.py`)
- **Workstream A:**
  - `src/engine/javaMavenAnalyzer.ts` (balanced argument splitter, local variable declaration map, argument type inference, typed compatibility `resolveMethod`, conservative ambiguity confidence)
  - Tests: extend non-destructive Java unit suite (`scripts/test_phase2_java.ts` — note: make Phase 8 overload checks self-contained or runnable cleanly) or add dedicated Phase 8 unit test script
- **Workstream B:**
  - `src/engine/pythonAnalyzer.ts` (Celery task decorator registry, explicit queue/`task_routes`/`include`/`autodiscover_tasks`/`send_task`, queue/broker-to-worker `SUBSCRIBES` + producer queue/broker attribution)
  - Fix stale `PY-08` `'PRODUCES'` expectation in `scripts/test_phase3_python.ts:322` (only with explicit Phase 8 authorization, alongside dedicated `B-01..B-09` tests)

### Out-of-Scope / Strictly Excluded
- All frozen Phase 1–7 mathematical engines (`unifiedRiskEngine.ts`, `unified_risk_engine.py`, `spof_service.py`, `complexity_service.py`, `simulation_service.py`, `changeSimulatorEngine.ts`, `context_retrieval_service.py`, `graphProjectionService.*`, `componentClassifier.*`, `classifier_service.py`)
- `evaluation/ground_truth/*.json` and Phase 7 scoring metrics in `scripts/evaluate_accuracy.ts`
- Non-Celery manifest heuristics in `codebaseAnalyzer.ts` unless proven duplicate bug appears
- UI layout redesigns, server consolidation, Git history changes, or repository cleanup

---

## Section 8 — Prioritized Implementation Plan

Ranked explicitly by **(1) runtime/resource reliability severity, (2) regression risk to frozen Phase 1–7 baselines, (3) implementation complexity, and (4) test determinism**:

### Priority 1 — Workstream C: SSE Heartbeat & Client-Disconnect Cleanup
- **Why First:** Highest runtime reliability benefit (eliminates unbounded `35s` silent proxy waits and leaked async HTTP generator streams on user cancellation), **zero risk** of altering any static analysis entity/edge, Phase 2 risk score, Phase 6 topology metric, or Phase 7 accuracy benchmark. Fast deterministic async tests (`asyncio.Event` + mock ASGI `Request`).
- **Execution Steps:** Implement heartbeat/disconnect generator wrapper + task cancel/`aclose()` in `endpoints.py` -> add optional `AbortSignal` cleanly in `assistantApiClient.ts` -> verify mocked ASGI disconnect, timeout heartbeat, concurrent streams, and `pytest tests/` pass cleanly.

### Priority 2 — Workstream A: Java Method Overload Resolution
- **Why Second:** Bounded inside `src/engine/javaMavenAnalyzer.ts`; improves call-site target selection & confidence honesty on overloaded signatures while preserving entity sets and (on `CurdJavaDemo`) existing endpoints/relations. Requires careful verification against `CurdJavaDemo` extraction & Phase 7 metrics.
- **Execution Steps:** Replace `rawArgs.split(',')` with balanced top-level splitter -> add local variable type extraction per method -> add argument expression typing -> implement Java overload compatibility ranker with non-`HIGH` ambiguity handling -> verify all `JAVA-01..23`, `A-01..09`, and `CurdJavaDemo` parity/accuracy invariants.

### Priority 3 — Workstream B: Celery Queue-to-Worker Dependency Tracing
- **Why Third:** Introduces new Python static-extraction edge/node logic (`SUBSCRIBES`, optional queue nodes, reconciling `PY-08` `'PRODUCES'` mismatch), carrying the highest surface area for subtle interactions with Phase 1.2 runtime classification (`RUNTIME_SERVICE`), Phase 2 SPOF/coupling/external scoring, and `codebaseAnalyzer.ts`. Implementing C and A first locks down a clean verified base before introducing new Python dependency edges.
- **Execution Steps:** Parse `@app.task`/`@shared_task`/`@celery.task` + `task_routes`/`include`/`autodiscover_tasks` -> parse `.delay`/`apply_async`/`send_task` queue targeting -> emit broker/queue `SUBSCRIBES` edges to worker modules with explicit queue isolation -> add `B-01..09` tests + reconcile `PY-08` -> verify real-repo invariance & all frontend/backend regressions.

---

## Section 9 — Final Recommendation

**Verdict: `APPROVE FOR IMPLEMENTATION` across all three workstreams (`C -> A -> B`), subject to three explicit conditions:**

1. **Confidence Honesty vs. Dim 7 Consistency (Workstream A):** Explicitly decide during Step A implementation whether ambiguous same-arity ties emit `confidence: 'MEDIUM'` (matching existing `L1895` behavior, keeping Phase 2 Dim 7 invariant for unresolved ties) or `'LOW'` (registering overload ambiguity directly in Dim 7 `broken_fragile`). Pre-audit recommends `'MEDIUM'` for non-broken static ambiguity unless symbol resolution truly fails, preventing unintended score inflation on un-typed local calls while stopping false `'HIGH'` claims.
2. **Stale `PY-08` Reconciliation & Queue Node Semantics (Workstream B):** Explicitly authorize reconciling `scripts/test_phase3_python.ts:322` (`'PRODUCES'` -> `'CONNECTS_TO'`/`'PUBLISHES'`, matching `GraphProjectionService` and live `pythonAnalyzer.ts:790`) and keep Celery queue extraction strictly gated on explicit Celery syntax so non-Celery repos remain 100% unchanged.
3. **Standard SSE Comment Keepalives (Workstream C):** Use RFC-standard SSE comment pings (`: heartbeat\n\n`) rather than synthetic JSON events so `assistantApiClient.ts:296` ignores them natively without breaking UI JSON parsing or chat history.

---

## Section 10 — Phase 8 Acceptance Checklist

- [ ] **C-1:** `/api/v1/assistant/stream` injects `Request`, emits `: heartbeat\n\n` while awaiting slow upstream responses, and exits cleanly when `is_disconnected()` becomes `True`.
- [ ] **C-2:** Disconnecting mid-wait or mid-stream cancels active `anext` tasks and runs `aclose()` on provider generators/HTTP clients cleanly (verified via ASGI/async tests with zero dangling tasks).
- [ ] **C-3:** `assistantApiClient.ts` handles `: heartbeat\n\n` cleanly and exposes/supports `AbortSignal` cancellation.
- [ ] **A-1:** `javaMavenAnalyzer.ts` counts top-level arguments cleanly across nested calls/string literals and extracts local method variable declarations.
- [ ] **A-2:** `resolveMethod` resolves same-arity Java overloads by exact type -> widening/boxing -> reference hierarchy, and never assigns `HIGH` confidence when argument types are unknown or overloaded candidates tie.
- [ ] **A-3:** Existing `JAVA-01..23` plus new `A-01..09` overload tests pass with `CurdJavaDemo` topology, Phase 2 risk scores, and Phase 7 accuracy preserved.
- [ ] **B-1:** `pythonAnalyzer.ts` parses Celery task decorators (`@app.task`, `@shared_task`, `@celery.task`), `queue=`, `task_routes`, `include`/`autodiscover_tasks`, and `send_task(...)`.
- [ ] **B-2:** Emits evidenced producer -> queue/broker -> worker (`SUBSCRIBES`) dependency edges without false cross-queue links or fabricated call edges.
- [ ] **B-3:** New `B-01..09` Celery tests pass, `PY-08` is reconciled consistently with `GraphProjectionService`, and existing non-Celery repos remain invariant.
- [ ] **REG-1:** Full frozen baseline verification passes after Phase 8 implementation: backend `pytest` suite (`100%` pass), `test-cross-engine-parity.ts` (`0` mismatches), `test-phase5-simulation.ts`, `test-phase6-*`, real-repo `evaluate_accuracy.ts` invariants, and all three frontend production builds (`npm run build` in root, `objective1`, and `objective2/frontend` where configured).
