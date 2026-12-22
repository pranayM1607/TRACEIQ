# TRACEIQ — Architecture Reconstruction Engine: Baseline Audit Report (Phase 1)

**Generated:** 2026-10-06  
**Status:** COMPLETE (Baseline Established)  
**Deliverable JSON:** `reports/reconstruction-baseline-tests.json`

---

## 1. Executive Summary

This report establishes the empirical baseline for TraceIQ's architecture reconstruction engine prior to implementing Phases 2–5 accuracy improvements. 
TraceIQ reconstructs Level 2 semantic software architecture topologies from uploaded repositories or archive bundles. The pipeline consists of:
```
Repository / ZIP
    ↓
1. Inventory Construction (100% file retention)
    ↓
2. Source + Manifest Analysis (POM, package.json, requirements.txt, docker-compose, k8s)
    ↓
3. Language-Aware Parsing (Java, Python, TypeScript/JavaScript, Go, Dart, C#)
    ↓
4. Symbol Resolution & Type Checking
    ↓
5. Relationship Extraction with Source Evidence & Line Ranges
    ↓
6. Canonical Architecture Model (Entities, Relationships, Protocols)
    ↓
7. Architecture Graph Canvas & Downstream Intelligence (Risk, Impact, Change Simulator, Decision Center)
```

---

## 2. Current Engine Capabilities & Supported Languages

### Supported Languages & File Types
| Language | Extensions | Primary Parser Mechanism | Current Strengths | Weaknesses / Limitations |
|---|---|---|---|---|
| **Java** | `.java`, `pom.xml` | `javaMavenAnalyzer.ts` (AST declarations, Maven POM XML parser, `JavaSymbolResolver`) | Multi-module POM hierarchy, class/interface parsing, annotations (`@RestController`, `@Service`, `@Repository`), Spring route extraction, field injection. | Simple class name collisions across packages; loose regex fallback in `codebaseAnalyzer.ts` (lines 2896–2931) can match string literals/comments; overloaded methods lack parameter signature resolution. |
| **Python** | `.py`, `requirements.txt`, `pyproject.toml` | Backend: Python `ast.parse`. Frontend: Line-by-line regex in `codebaseAnalyzer.ts`. | FastAPI/Flask route decorators, known SDK extractors (Gemini, OpenAI, Stripe, Sentry), relative import depth traversal. | Frontend lacks real AST parser; multi-line imports can be missed; aliased imports (`as`) not tracked through variable usages; function calls lack local symbol resolution. |
| **JavaScript / TypeScript** | `.js`, `.jsx`, `.ts`, `.tsx`, `package.json` | Regex in `codebaseAnalyzer.ts` (`import ... from`, `require(...)`, Express routes, HTTP clients). | Detects relative imports, Express routes, common client HTTP calls (axios/fetch), Mongoose/MongoDB connections. | Regex-only; lacks AST-based symbol table; does not resolve named vs default imports to symbol definitions; cannot track alias collisions (`Service as UserService`); does not parse React JSX component relationships (`<UserProfile />`). |
| **Go** | `.go`, `go.mod` | Regex & environment var mapper | Microservice address mapping (`mustMapEnv`). | Basic regex pattern matching; no AST type solver. |
| **Dart / Flutter** | `.dart`, `pubspec.yaml` | Regex module resolver | Relative/package imports, Flutter entry points. | Heuristic import matching. |
| **C# / .NET** | `.cs`, `.csproj` | Regex config/service mapper | Redis cart / configuration bindings. | Basic regex matching. |

---

## 3. Supported Relationship Types

The canonical architecture model supports the following semantic relationship types:
- `CALLS`: Synchronous or in-process invocation (e.g. Controller $\rightarrow$ Service, HTTP client $\rightarrow$ API).
- `USES`: Library, framework, or dependency usage (e.g. Service $\rightarrow$ Repository, Service $\rightarrow$ AWS SDK).
- `CONNECTS_TO`: Message broker or network connection (e.g. Service $\rightarrow$ RabbitMQ).
- `IMPORTS`: Static source file or module import (e.g. file-level dependency).
- `CONTAINS`: Module containment (e.g. Maven parent $\rightarrow$ child module).
- `EXPOSES`: Route or API exposure (e.g. Controller $\rightarrow$ HTTP endpoint).
- `QUERIES`: Database query execution (e.g. Repository $\rightarrow$ MySQL/MongoDB/Postgres).
- `LOADS`: Machine learning model or asset loading (e.g. Service $\rightarrow$ ML Model Store).
- `WRITES`: Persistent filesystem writing (e.g. Service $\rightarrow$ JSON store).
- `REFERENCES_TYPE`: Static type reference without direct call site.
- `CONSTRUCTS`: Class constructor instantiation (`new Foo()`).
- `EXTENDS`: Object-oriented class inheritance.
- `IMPLEMENTS`: Interface implementation.
- `DEPENDS_ON_MODULE`: Inter-module dependency declared in POM.

---

## 4. Current Evidence Model

Every reconstructed relationship contains a `SourceEvidence` object:
```typescript
interface SourceEvidence {
  file: string;                      // Relative path within repository
  line: number;                     // 1-indexed start line
  lineEnd?: number;                 // End line of code block
  lineRange?: string;               // E.g. "42-55"
  snippet?: string;                 // Exact source excerpt
  description?: string;             // Human-readable rationale
  method?: string;                  // Name of extractor / parser
  confidence: 'HIGH'|'MEDIUM'|'LOW';// Confidence assessment
  resolutionStatus?: string;        // E.g. RESOLVED_INTERNAL
  unresolvedReason?: string;        // Diagnostic explanation if unresolved
}
```

---

## 5. Identified Weaknesses & Improvement Opportunities

1. **Java Package Disambiguation (Phase 2):**
   - When two packages define a class with the same simple name (e.g. `com.example.auth.Service` and `com.example.billing.Service`), both currently map to `id = sanitizeId("Service") = "service"`, causing an ID collision. Disambiguation must use package-qualified identifiers when simple names collide.
2. **Regex Over-Matching in `codebaseAnalyzer.ts` (Phase 2):**
   - Lines 2896–2931 in `codebaseAnalyzer.ts` iterate through all lines of Java files and match `\b${escaped}\b` against all entity names. This creates false positive edges when an entity name appears in string literals (`"StudentService"`) or comments (`// StudentService`).
3. **Python Symbol Resolution (Phase 3):**
   - Frontend Python parsing currently relies on single-line regex. It cannot track:
     - Multi-line `from ... import (...)` statements.
     - Aliased imports (`from services import StudentService as SService`).
     - Object instantiation followed by method call (`svc = SService(); svc.create()`).
     - Class method vs module function distinctions.
4. **JavaScript / TypeScript Language-Aware Parsing (Phase 4):**
   - Relies on regex import patterns. Lacks symbol-level resolution for:
     - Named imports (`import { UserService } from './UserService'`).
     - Default imports (`import UserService from './UserService'`).
     - Method call chains (`service.createUser()`).
     - React JSX component hierarchy (`<UserProfile />`).
     - Alias collisions (`import { Service as UserService }`).

---

## 6. Phase 1 Test Results

### Empirical Test Execution
| Test ID | Test Name | Expected Behavior | Actual Measured Result | Status | Duration |
|---|---|---|---|:---:|:---:|
| **TEST-1A** | Complete Repository Inventory Retention | 6 files retained in inventory (100%), no fake architecture entities from README or images. | Retained 6/6 files; 0 fake entities. | **PASS** | 32ms |
| **TEST-1B** | Simple Dependency Resolution | A $\rightarrow$ B dependency extracted with concrete source evidence file and line. | Extracted `a -[CALLS]-> b` with `com/example/A.java:L4`. | **PASS** | 7ms |
| **TEST-1C** | Unresolved Reference (Negative Test) | Variable referencing non-existent `UnknownService` must not create fake entity or high-confidence edge. | Fake entities: 0; Fake edges: 0. Unresolved symbol logged. | **PASS** | 15ms |
| **TEST-1D** | Deterministic Repeatability | Consecutive runs on identical input produce identical entities, relationships, and stable IDs. | Entities match: true; Relationships match: true; IDs match: true. | **PASS** | 32ms |

---

## 7. Real Testing Files Baseline Metrics

The following empirical measurements were recorded from actual test repositories in `testing files/`:

| Repository Archive | File Size | Cataloged Files | Extracted Entities | Extracted Relationships | Breakdown of Entities | Analysis Time |
|---|---|:---:|:---:|:---:|---|:---:|
| `CurdJavaDemo.zip` | 28.7 KB | 29 | 13 | 14 | Service: 5, Database: 1, API: 7 | 24ms |
| `AI-Customer-Feedback-Analyzer-main.zip` | 1173.5 KB | 13 | 3 | 2 | Application: 1, External System: 1, Database: 1 | 81ms |
| `nodejs_microservice-master.zip` | 1299.9 KB | 84 | 26 | 41 | Service: 6, Database: 1, API: 19 | 55ms |
| `microservices-demo-main.zip` | 10892.2 KB | 364 | 14 | 19 | Service: 13, Database: 1 | 197ms |
| `Test2-main.zip` | 3461.6 KB | 69 | 25 | 21 | Application: 1, Service: 14, External System: 5, API: 4, Database: 1 | 84ms |
| `startupsense-main.zip` | 134.7 KB | 27 | 21 | 20 | Application: 1, External System: 4, Service: 2, Database: 1, API: 12, Module: 1 | 31ms |

---

## 8. Baseline Conclusion

The baseline proves the core architecture pipeline is operational, deterministic, and fast (all archives analyzed in $<200$ms). 
The audit reveals clear accuracy gaps in Java symbol disambiguation, Python AST resolution, and TypeScript/JavaScript language-aware parsing. 
These findings directly motivate the targeted enhancements in **Phase 2 (Java/Maven)**, **Phase 3 (Python)**, and **Phase 4 (JS/TS)**.
