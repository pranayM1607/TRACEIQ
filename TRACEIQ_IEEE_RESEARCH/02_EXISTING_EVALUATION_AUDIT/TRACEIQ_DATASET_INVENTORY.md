# TRACEIQ Dataset and Fixture Inventory (Stage 2)

Every dataset, test fixture, and external archive verified on disk on 2026-12-24 (`TRACEIQ` repo + `C:\Users\<username>\TRACEIQ-External-Testing-Resources\`).

---

## 1. Existing Ground-Truth Evaluation Corpus (`evaluation/ground_truth/`)

| Repository | Language | Framework(s) | Archive File Count (`code` files) | GT Entities | GT Relationships | Granularity | Ground-Truth Independence | Evaluation Status |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| **`CurdJavaDemo`** | Java | Spring Boot, Spring Data JPA, MySQL | `29` files (`6` `.java`) | `13` | `11` | `CLASS_AND_ROUTE` (classes, DB, 7 APIs) | **Internal / Calibrated (`NOT_INDEPENDENT`)** | Evaluated in `evaluate_accuracy.ts` & Phase reports |
| **`AI-Customer-Feedback-Analyzer`** | Python | Streamlit, Pandas, Google Gemini SDK | `13` files (`1` `.py`) | `3` | `2` | `MODULE_AND_BOUNDARY` (app, dataset, API) | **Internal / Calibrated (`NOT_INDEPENDENT`)** | Evaluated in `evaluate_accuracy.ts` |
| **`nodejs_microservice`** | JavaScript | Express.js, Mongoose, AMQPLib, Nginx, Docker Compose | `84` files (`56` `.js`) | `7` | `11` | `MACRO_SERVICE_AND_INFRA` (coarse 7-node) | **Internal / Calibrated (`NOT_INDEPENDENT`)** | Evaluated in `evaluate_accuracy.ts` (severe granularity gap vs. 57 extracted nodes) |

---

## 2. In-Repo Synthetic & Smoke Test Fixtures

| Fixture / Directory | Location | Language | Frameworks / Constructs | Files | GT Spec Status | Evaluation Status |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **`TraceIQCSharpDemo`** | `tests/fixtures/csharp/TraceIQCSharpDemo/` | C# | ASP.NET Core MVC + Minimal APIs, EF Core `DbContext`, DI, Middleware, MassTransit | `15` | Assertion-based (`scripts/test-phase7-csharp.ts`, not `ground_truth/*.json`) | Static TypeScript fixtures only (no `.NET SDK` build) |
| **`TraceIQGoDemo`** | `tests/fixtures/go/TraceIQGoDemo/` | Go | `net/http`, Gin/Echo fixtures, GORM, `database/sql`, Kafka/NATS, channels, goroutines | `9` | Assertion-based (`scripts/test-phase8-go.ts`, not `ground_truth/*.json`) | Static TypeScript fixtures only (no `Go SDK` build) |
| **Backend Upload Smoke ZIPs** | `objective2/backend/*.zip`, `objective2/test_codebase.zip`, `backend/*.zip` | Mixed / Malformed | Synthetic Node/TS, Python modular, React+FastAPI, traversal & malformed ZIP edge cases | `8` small ZIPs | Pytest assertions (`test_codebase_upload.py`, etc.) | Active backend upload unit tests |

---

## 3. External Testing Archives Present Outside Repository (`C:\Users\<username>\TRACEIQ-External-Testing-Resources\`)

### 3.1 `testing files/` (Previously Referenced in `scripts/evaluate_all_repos.ts` & Parity Tests)

| Archive | Total Archive Files | Detected Source Breakdown | Historical Usage in Repo | Formal GT JSON (`evaluation/ground_truth/`)? |
| :--- | :---: | :--- | :--- | :--- |
| `CurdJavaDemo.zip` | `29` | `.java: 6` | Canonical benchmark + parity (`16.6`) + E2E | Yes (`CurdJavaDemo.json` — `NOT_INDEPENDENT`) |
| `AI-Customer-Feedback-Analyzer-main.zip` | `13` | `.py: 1` | Canonical benchmark | Yes (`AI-Customer-Feedback-Analyzer.json` — `NOT_INDEPENDENT`) |
| `nodejs_microservice-master.zip` | `84` | `.js: 56` | Canonical benchmark | Yes (`nodejs_microservice.json` — `NOT_INDEPENDENT`) |
| `microservices-demo-main.zip` | `364` | `.go: 29, .py: 13, .cs: 9, .proto: 8, .js: 6, .java: 2` | Parity test (`33.6` K8s mode) & screenshot | Inline `evaluate_all_repos.ts` list only |
| `startupsense-main.zip` | `27` | `.tsx: 9, .ts: 5` | Parity test (`25.0`) & regression Test 10 | Inline `evaluate_all_repos.ts` list only |
| `RAG-Research-Assistant-main.zip` | `8` | `.py: 1` | `evaluate_all_repos.ts` only | Inline only |
| `Test2-main.zip` | `69` | `.py: 34, .tsx: 5, .ts: 2, .js: 2` | `evaluate_all_repos.ts`, `test-test2-real-compare.ts` | Inline only |
| `phishing-ai-extention-main (1).zip` | `58` | `.py: 7, .js: 3` | `test_phishing_zip_extraction.py`, `evaluate_all_repos.ts` | Inline only |
| `agent-skills-main.zip` | `196` | `.js: 32, .py: 2, .tsx: 1` | `evaluate_all_repos.ts` | Inline only |
| `claude-code-main.zip` | `1234` | `.ts: 974, .tsx: 21, .py: 21` | `run_phase5_regression_tests.ts` (1,234-file stress test) | Inline only |

### 3.2 `testing files 2/` (Unreferenced Multi-Scale Open-Source Archives On Disk)

| Archive | Total Archive Files | Primary Code Extensions | Observed Status in Scripts | Suitability for Stage 3/4 Experiments |
| :--- | :---: | :--- | :--- | :--- |
| `kit-master.zip` (Go Kit) | `288` | `.go: 256, .proto: 2` | **Previously Untested** | Strong medium Go architecture & scalability candidate |
| `spring-cloud-alibaba-2025.1.x.zip` | `841` | `.java: 537, .js: 1` | **Previously Untested** | Medium-large Java/Spring microservice candidate |
| `go-zero-master.zip` | `1374` | `.go: 1021, .proto: 48, .ts: 1` | **Previously Untested** | Large Go framework scalability test |
| `apollo-master.zip` | `1595` | `.java: 766, .js: 125, .py: 2` | **Previously Untested** | Large Java enterprise architecture scaling test |
| `nest-master.zip` | `2461` | `.ts: 1958, .proto: 12, .js: 7` | **Previously Untested** | Large TypeScript/NestJS scaling test |
| `dubbo-3.3.zip` | `4847` | `.java: 4050, .proto: 10` | **Previously Untested** | Multi-thousand-file Java stress test |
| `istio-master.zip` | `6702` | `.go: 2032, .js: 7, .java: 7, .proto: 7, .py: 6` | **Previously Untested** | Massive polyglot Go stress test |
| `nacos-develop.zip` | `7121` | `.java: 5291, .js: 672, .ts: 161, .tsx: 125` | **Previously Untested** | Very large Java+JS/TS scaling test |
| `backstage-master.zip` | `12240` | `.ts: 5542, .tsx: 1852, .js: 438` | **Previously Untested** | Very large (>200 MB ZIP) monorepo stress candidate (note backend `MAX_FILE_COUNT=5000` limit) |
