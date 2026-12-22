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

## 2. Engine Capabilities & Supported Languages

### Supported Languages & File Types
| Language | Extensions | Primary Parser Mechanism | Strengths | Initial Limitations Addressed in Phases 2-4 |
|---|---|---|---|---|
| **Java** | `.java`, `pom.xml` | `javaMavenAnalyzer.ts` (AST declarations, Maven POM XML parser, `JavaSymbolResolver`) | Multi-module POM hierarchy, class/interface parsing, annotations (`@RestController`, `@Service`, `@Repository`), Spring route extraction, field injection. | Simple class name collisions across packages; loose regex fallback in `codebaseAnalyzer.ts`; overloaded methods lack parameter signature resolution. |
| **Python** | `.py`, `requirements.txt`, `pyproject.toml` | Backend: Python `ast.parse`. Frontend: `pythonAnalyzer.ts`. | FastAPI/Flask route decorators, known SDK extractors (Gemini, OpenAI, Stripe, Sentry), relative import depth traversal. | Multi-line parenthesized imports; aliased imports (`as`); SQLAlchemy ORM models; Celery task brokers. |
| **JavaScript / TypeScript** | `.js`, `.jsx`, `.ts`, `.tsx`, `package.json` | `typescriptAnalyzer.ts` (AST-like parser, `TsModuleResolver`, NestJS, React JSX, monorepo workspaces). | Detects relative imports, Express routes, CommonJS and ES modules, React component trees, NestJS DI. | Barrel re-exports; dynamic import resilience; monorepo workspace package aliases. |
| **Go** | `.go`, `go.mod` | Regex & environment var mapper | Microservice address mapping (`mustMapEnv`). | Basic regex pattern matching. |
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

---

## 4. Canonical Evidence Model

Every reconstructed architecture entity and relationship contains deterministic source evidence conforming to `SourceEvidence`:
```typescript
interface SourceEvidence {
  file: string;                      // Exact path in repository
  line: number;                      // 1-indexed start line
  lineEnd?: number;                  // 1-indexed end line
  lineRange?: string;                // e.g. "45-52"
  snippet: string;                   // Exact code snippet from source
  description: string;               // Human-readable rationale
  method: string;                    // Parser / extractor identifier
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  resolutionStatus?: SymbolResolutionStatus;
  unresolvedReason?: string;
}
```

---

## 5. Measured Baseline Results (Phase 1 Synthetic Benchmark)

The baseline verification script (`scripts/run_phase1_baseline.ts`) executed four fundamental invariants:

| Test ID | Test Category | Specification | Result | Execution Time |
|---|---|---|:---:|:---:|
| **TEST-1A** | Repository Inventory Retention | 100% of files cataloged; 0 fake architecture entities created from README, images, or configs. | **PASS** | 22ms |
| **TEST-1B** | Direct Dependency Resolution | Service A $\rightarrow$ Service B `CALLS` edge extracted with exact source evidence, file path, and line number. | **PASS** | 2ms |
| **TEST-1C** | Unresolved Reference Isolation | Calls to unknown types do NOT fabricate phantom entities or high-confidence edges. | **PASS** | 2ms |
| **TEST-1D** | Deterministic Repeatability | Consecutive runs on identical input produce 100% identical entities, IDs, relationships, and evidence hashes. | **PASS** | 2ms |

---

## 6. Real Testing Files Baseline Metrics

The empirical measurements from actual test repositories in `testing files/`:

| Repository Archive | File Size | Cataloged Files | Extracted Entities | Extracted Relationships | Breakdown of Entities | Analysis Time |
|---|---|:---:|:---:|:---:|---|:---:|
| `CurdJavaDemo.zip` | 28.7 KB | 29 | 13 | 14 | Service: 5, Database: 1, API: 7 | 24ms |
| `AI-Customer-Feedback-Analyzer-main.zip` | 1173.5 KB | 13 | 3 | 2 | Application: 1, External System: 1, Database: 1 | 81ms |
| `nodejs_microservice-master.zip` | 1299.9 KB | 84 | 26 | 41 | Service: 6, Database: 1, API: 19 | 55ms |
| `microservices-demo-main.zip` | 10892.2 KB | 364 | 14 | 19 | Service: 13, Database: 1 | 197ms |
| `Test2-main.zip` | 3461.6 KB | 69 | 25 | 21 | Application: 1, Service: 14, External System: 5, API: 4, Database: 1 | 84ms |
| `startupsense-main.zip` | 134.7 KB | 27 | 21 | 20 | Application: 1, External System: 4, Service: 2, Database: 1, API: 12, Module: 1 | 31ms |

---

## 7. Audit Conclusion

The baseline proves the core architecture pipeline is operational, deterministic, and fast (all archives analyzed in $<200$ms). 
The audit revealed targeted accuracy gaps across Java symbol disambiguation, Python AST resolution, and TypeScript/JavaScript language-aware parsing, which were systematically implemented and verified in subsequent phases.
