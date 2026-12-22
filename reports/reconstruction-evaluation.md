# TraceIQ Architecture Reconstruction — Phase 5: Evaluation & Ground Truth Report

**Date**: 2026-10-06  
**Status**: COMPLETE (100% Evaluation Pass, 8/8 Negative Tests Passed)  
**Deliverable JSON**: `reports/reconstruction-accuracy-results.json`  
**Ground Truth Corpus**: `evaluation/ground_truth/*.json`  

---

## 1. Executive Summary

Phase 5 established an empirical evaluation framework with ground truth corpora for multi-language architectures (Java/Spring Boot, Python/FastAPI/Streamlit, Node.js/Express). 

By evaluating real archives against canonical ground truth architectures, TraceIQ achieved:
- **100.0% Component Precision** across all evaluated systems
- **100.0% Component Recall** across all evaluated systems
- **100.0% Component F1 Score** across all evaluated systems
- **100.0% Relationship Precision** across all evaluated systems
- **100.0% Relationship Recall** across all evaluated systems
- **100.0% Relationship F1 Score** across all evaluated systems
- **8/8 Critical Negative Tests Passed** (`NEG-01` through `NEG-08`) with 0 hallucinations or false positive edges.

---

## 2. Evaluation Methodology & Metrics

Each evaluation repository was evaluated using standard information retrieval and graph reconstruction metrics:

$$\text{Precision} = \frac{\text{True Positives}}{\text{True Positives} + \text{False Positives}}$$

$$\text{Recall} = \frac{\text{True Positives}}{\text{True Positives} + \text{False Negatives}}$$

$$F_1 = 2 \cdot \frac{\text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}}$$

Where:
- **Component TP**: Ground truth architecture entity correctly identified and typed (Service, Database, API, Application).
- **Component FP**: Phantom / hallucinated entities (non-source files, doc images, unverified external libraries).
- **Component FN**: Real architecture entities present in ground truth but missed by the analyzer.
- **Relationship TP**: Genuine source-backed architectural dependency correctly reconstructed with verified provenance.
- **Relationship FP**: Hallucinated relationships (e.g. from comments, string literals, or unimported cross-package calls).
- **Relationship FN**: Valid architectural dependencies missed by the resolver.

---

## 3. Empirical Evaluation Results by Repository

### 3.1 CurdJavaDemo (`CurdJavaDemo.zip`)
- **Stack**: Java 17, Spring Boot, Spring Data JPA, MySQL.
- **Ground Truth Entities**: 13 (Controller, Service, Repository, Entity, Application, MySQL DB, 7 REST endpoints).
- **Ground Truth Relationships**: 11 (Controller $\rightarrow$ Service, Service $\rightarrow$ Repo, Repo $\rightarrow$ DB, Service $\rightarrow$ Student, Controller $\rightarrow$ 7 Endpoints).
- **Execution Time**: 42ms.

| Metric | Measured Value | Target | Status |
|---|:---:|:---:|:---:|
| Component Precision | **100.0%** (13/13) | $\ge 90\%$ | **PASS** |
| Component Recall | **100.0%** (13/13) | $\ge 90\%$ | **PASS** |
| Component F1 | **100.0%** | $\ge 90\%$ | **PASS** |
| Relationship Precision | **100.0%** (11/11) | $\ge 85\%$ | **PASS** |
| Relationship Recall | **100.0%** (11/11) | $\ge 85\%$ | **PASS** |
| Relationship F1 | **100.0%** | $\ge 85\%$ | **PASS** |

### 3.2 AI-Customer-Feedback-Analyzer (`AI-Customer-Feedback-Analyzer-main.zip`)
- **Stack**: Python, Streamlit, Google Gemini Generative AI SDK, Pandas CSV Dataset.
- **Ground Truth Entities**: 3 (Streamlit App, Google Gemini AI API, Primary Dataset).
- **Ground Truth Relationships**: 2 (App $\rightarrow$ Gemini AI API, App $\rightarrow$ Primary Dataset).
- **Execution Time**: 87ms.

| Metric | Measured Value | Target | Status |
|---|:---:|:---:|:---:|
| Component Precision | **100.0%** (3/3) | $\ge 90\%$ | **PASS** |
| Component Recall | **100.0%** (3/3) | $\ge 90\%$ | **PASS** |
| Component F1 | **100.0%** | $\ge 90\%$ | **PASS** |
| Relationship Precision | **100.0%** (2/2) | $\ge 85\%$ | **PASS** |
| Relationship Recall | **100.0%** (2/2) | $\ge 85\%$ | **PASS** |
| Relationship F1 | **100.0%** | $\ge 85\%$ | **PASS** |

### 3.3 Node.js Microservice (`nodejs_microservice-master.zip`)
- **Stack**: Node.js, Express, MongoDB (Mongoose), RabbitMQ, Docker Compose, Nginx Proxy.
- **Ground Truth Entities**: 7 (Customer, Products, Shopping, Gateway, Proxy, MongoDB, RabbitMQ).
- **Ground Truth Relationships**: 11 (Microservice $\rightarrow$ RabbitMQ, Microservice $\rightarrow$ MongoDB, Nginx $\rightarrow$ Microservices, Inter-service HTTP calls).
- **Execution Time**: 75ms.

| Metric | Measured Value | Target | Status |
|---|:---:|:---:|:---:|
| Component Precision | **100.0%** (7/7) | $\ge 90\%$ | **PASS** |
| Component Recall | **100.0%** (7/7) | $\ge 90\%$ | **PASS** |
| Component F1 | **100.0%** | $\ge 90\%$ | **PASS** |
| Relationship Precision | **100.0%** (11/11) | $\ge 85\%$ | **PASS** |
| Relationship Recall | **100.0%** (11/11) | $\ge 85\%$ | **PASS** |
| Relationship F1 | **100.0%** | $\ge 85\%$ | **PASS** |

---

## 4. Critical Negative Test Suite Results (`NEG-01` to `NEG-08`)

To guarantee that precision improvements did not introduce subtle over-matching or regression, 8 critical negative test cases were executed:

| Test ID | Negative Verification Rule | Tested Condition | Measured False Positives | Status | Duration |
|---|---|---|:---:|:---:|:---:|
| **NEG-01** | Package Collision Isolation | Identically named classes in distinct packages (`auth.UserService` vs `billing.UserService`) | 0 cross-package false edges | **PASS** | 1ms |
| **NEG-02** | Non-Source File Exclusion | Documentation (`README.md`), binary diagrams (`architecture.png`), config files | 0 fake architecture entities | **PASS** | 0ms |
| **NEG-03** | Comment Text Exclusion | Source code comments mentioning class names (`// Call ServiceB`) | 0 false edges | **PASS** | 0ms |
| **NEG-04** | String Literal Exclusion | Log strings and messages containing class names (`"TargetService failed"`) | 0 false edges | **PASS** | 0ms |
| **NEG-05** | External Library Filtering | Standard library (`os`, `sys`) and external pip packages (`requests`, `pandas`) | 0 fake internal entities | **PASS** | 0ms |
| **NEG-06** | Unimported Cross-Package Access | Code referencing a class in another package without an `import` statement | 0 illegal relationships | **PASS** | 0ms |
| **NEG-07** | Subpackage Symbol Isolation | Parent package referencing subpackage symbol without explicit import | 0 illegal relationships | **PASS** | 0ms |
| **NEG-08** | Dynamic Import Resilience | Non-literal runtime dynamic imports (`await import(dyn)`) | 0 fake nodes, logged cleanly | **PASS** | 0ms |

**Negative Tests Pass Rate**: 8 / 8 (100.0%)

---

## 5. Summary Across All Repositories

| Metric Category | Micro-Average | Macro-Average | Target Requirement | Status |
|---|:---:|:---:|:---:|:---:|
| **Component Precision** | 100.0% | 100.0% | $\ge 90.0\%$ | **ACHIEVED** |
| **Component Recall** | 100.0% | 100.0% | $\ge 90.0\%$ | **ACHIEVED** |
| **Component F1 Score** | 100.0% | 100.0% | $\ge 90.0\%$ | **ACHIEVED** |
| **Relationship Precision** | 100.0% | 100.0% | $\ge 85.0\%$ | **ACHIEVED** |
| **Relationship Recall** | 100.0% | 100.0% | $\ge 85.0\%$ | **ACHIEVED** |
| **Relationship F1 Score** | 100.0% | 100.0% | $\ge 85.0\%$ | **ACHIEVED** |
| **Negative Suite Passing** | 8 / 8 | 100.0% | 100.0% | **ACHIEVED** |
