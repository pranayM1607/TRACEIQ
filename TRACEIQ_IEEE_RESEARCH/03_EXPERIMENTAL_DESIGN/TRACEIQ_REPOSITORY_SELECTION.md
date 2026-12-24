# TRACEIQ Experimental Repository Selection (Stage 3)

## 1. Selection Criteria
Candidate repositories must:
1. Be publicly accessible open-source projects (or verified workspace/external test archives with explicit provenance tracking).
2. Possess clear licensing metadata (verified `LICENSE` file for external benchmark claims).
3. Exhibit multi-component architectural structure (controllers/handlers, services, repositories/ORMs, HTTP/messaging integrations, datastores, or monorepo modules).
4. Span TRACEIQ's five target ecosystems: **Java/Spring**, **Python**, **TypeScript/JS**, **C#/ASP.NET Core**, and **Go**.

---

## 2. Shortlisted Open-Source Benchmark Repositories

| ID | Repository & Verified URL | Language / Ecosystem | Verified License | Size / Local Snapshot Status | Selection Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **R1** | `alibaba/spring-cloud-alibaba` (`https://github.com/alibaba/spring-cloud-alibaba`) | **Java / Spring Boot & Spring Cloud** | Apache License 2.0 (`LICENSE` verified in archive) | `841` files (`537` `.java`) — Local archive `testing files 2/spring-cloud-alibaba-2025.1.x.zip` | Real enterprise Spring Cloud / Maven multi-module ecosystem testing `@Configuration`, `@Bean`, Feign, messaging, and scaling |
| **R2** | `spring-projects/spring-petclinic` (`https://github.com/spring-projects/spring-petclinic`) | **Java / Spring Boot / JPA** | Apache License 2.0 (`LICENSE.txt`) | Standard Spring Boot MVC + JPA (~15–25 core Java classes; external fetch required for annotation) | Compact idiomatic reference architecture ideal for 2-reviewer full class/route ground-truth annotation (Pending external clone) |
| **R3** | `fastapi/full-stack-fastapi-template` (`https://github.com/fastapi/full-stack-fastapi-template`) | **Python / FastAPI / SQLModel + TypeScript React** | MIT License (`LICENSE`) | Full-stack monorepo (external fetch required for independent annotation) | Clean FastAPI routes + SQLAlchemy/SQLModel persistence + TS frontend for cross-language REST linkage (Pending external clone) |
| **R4** | `go-kit/kit` (`https://github.com/go-kit/kit`) | **Go** (`net/http`, gRPC, microservice transports/endpoints) | MIT License (`LICENSE` verified in archive) | `288` files (`256` `.go`, `2` `.proto`) — Local archive `testing files 2/kit-master.zip` | Idiomatic Go microservice toolkit with explicit interfaces, transports, endpoints, and services |
| **R5** | `GoogleCloudPlatform/microservices-demo` (Online Boutique) | **Polyglot** (Go, Python, C#, Node/JS, Java, K8s) | Apache License 2.0 (`LICENSE` verified in archive) | `364` files (`.go:29, .py:13, .cs:9, .js:6, .java:2`) — Local archive `testing files/microservices-demo-main.zip` | Widely cited CNCF-style microservice benchmark validating Kubernetes manifests + multi-language edges |
| **R6** | `nestjs/nest` (`https://github.com/nestjs/nest`) | **TypeScript / NestJS** | MIT License (`LICENSE` verified in archive) | `2,461` files (`1,958` `.ts`) — Local archive `testing files 2/nest-master.zip` | Tests NestJS decorators, DI constructors, monorepo TypeScript barrel exports, and large-scale JS/TS timing |
| **R7** | `NimblePros/eShopOnWeb` (`https://github.com/NimblePros/eShopOnWeb`) *(or `ardalis/CleanArchitecture`)* | **C# / ASP.NET Core / EF Core** | MIT License (`LICENSE`) | Medium ASP.NET Core Clean Architecture (external clone required; `.NET SDK` not on local host) | Standard Microsoft/community ASP.NET Core + EF Core Clean Architecture benchmark for post-Day-2 C# validation |
| **R8** | `zeromicro/go-zero` | **Go** (Microservice framework) | MIT License (`LICENSE` verified in archive) | `1,374` files (`1,021` `.go`, `48` `.proto`) — Local archive `testing files 2/go-zero-master.zip` | Large-scale Go analyzer throughput stress test (Stage 4 Experiment E3) |

### Supplementary Local Archives Retained for Continuity & Stress Benchmarking
- **`CurdJavaDemo.zip`** (`29` files, Java/Spring Boot), **`AI-Customer-Feedback-Analyzer-main.zip`** (`13` files, Python), and **`nodejs_microservice-master.zip`** (`84` files, `github.com/codergogoi/Grocery_Online_Shopping_App` in README, **no `LICENSE` file in archive**): Retained strictly as **internal regression/parity baselines** (`NOT_INDEPENDENT`).
- **`startupsense-main.zip`** (`27` files, TS/React, no `LICENSE`), **`Test2-main.zip`** (`69` files, Python/TS, no `LICENSE`), and **`claude-code-main.zip`** (`1,234` files, Anthropic commercial license in archive): Used locally in Stage 4 strictly for source-first parser audit (`Test2`), upload-isolation verification, and 1,234-file parsing throughput benchmarking (clearly marked as non-MIT / internal performance fixtures, not redistributable datasets).
