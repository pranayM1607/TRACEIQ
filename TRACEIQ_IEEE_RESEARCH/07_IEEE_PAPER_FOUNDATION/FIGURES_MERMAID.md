# TRACEIQ — IEEE Paper Architecture & Methodology Diagrams (Mermaid)

All Mermaid diagrams follow IEEE manuscript clarity standards and match the verified implementation at commit `17f5e64a9e4a706ec039f04cef3a685b10e0c6c3`.

---

## Diagram 1: End-to-End Multi-Language Static Reconstruction & Risk Pipeline

```mermaid
flowchart LR
    Z["Codebase ZIP Archive"] --> W["Client Worker / Node Sync Extractor"]
    W --> D{"Language & Manifest Router"}
    D -->|"Java / Spring"| J["javaMavenAnalyzer (JLS Overload & Beans)"]
    D -->|"Python / Celery"| P["pythonAnalyzer (Routes, ORM, Celery Queues)"]
    D -->|"TS / JS / Express"| T["typescriptAnalyzer (Barrels, Routes, Models)"]
    D -->|"C# / ASP.NET Core"| C["csharpAnalyzer (DI, EF Core, Controllers)"]
    D -->|"Go / Gin / Echo"| G["goAnalyzer (Handlers, GORM, Channels)"]
    D -->|"Docker / K8s"| K["Manifest & Service Binding Scanner"]
    J & P & T & C & G & K --> IR["Canonical Common IR (V0, R, SourceEvidence)"]
    IR --> GP["GraphProjectionService"]
    GP -->|"DEPENDENCY_RELATIONSHIP_TYPES"| GDEP["Simple Directed Projection G_dep = (V, E_dir)"]
    GP -->|"Structural / Non-Dep Edges"| GSTR["Containment & Schema View (CONTAINS, EXPOSES, HAS_FIELD)"]
    GDEP --> OB2["Objective 2 Graph & Risk Engine"]
    OB2 --> SPOF["Counterfactual Operational SPOF Detector"]
    OB2 --> RISK["7-Dim Risk Ledger (ROUND_HALF_UP)"]
    GDEP & SPOF & RISK --> SIM["Sequential Counterfactual Simulator (M0..Mk)"]
    IR & GDEP & SIM --> REP["Decision Center UI, PDF/DOCX/JSON Reports & Grounded Copilot"]
```

---

## Diagram 2: Semantics-Aware Projection (`G_dep`) & Operational SPOF Filtering (`E4`)

```mermaid
flowchart TD
    RAW["Raw Union Graph (E.g. BridgeAndArtifactTrap / startupsense)"] --> SPLIT{"RelationshipType Filter"}
    SPLIT -->|"CALLS, USES, DEPENDS_ON, CONNECTS_TO, QUERIES, LOADS, IMPORTS, PUBLISHES, SUBSCRIBES"| COLLAPSE["Collapse Parallel Ordered Pairs onto Unique E_dir"]
    SPLIT -->|"CONTAINS, EXPOSES, HAS_FIELD, REFERENCES_TYPE, RETURNS"| STRIP["Exclude from Topological Coupling & Cycles"]
    COLLAPSE --> CAT{"ComponentCategory Gate"}
    CAT -->|"MICROSERVICE, DATABASE, CACHE, QUEUE, EXTERNAL_SERVICE, RUNTIME_SERVICE"| ELIG["SPOF-Eligible Operational Pool"]
    CAT -->|"API_ENDPOINT, DATA_MODEL_DTO, UI_COMPONENT, CONFIG, UTILITY"| SUP["Suppress from Articulation / SPOF Scoring"]
    ELIG --> CF["Counterfactual Removal Test (G_dep without v)"]
    CF -->|"Reachability Cuts or SCC Partition > 0"| OUT["Verified Operational SPOFs (E4: Eliminates +37.5% to +433% Inflation)"]
```

---

## Diagram 3: Sequential Counterfactual Mutation & Exposure Separation (`C3`)

```mermaid
sequenceDiagram
    participant U as Architect / What-If Plan
    participant S as Simulation Engine (TS / Python)
    participant E as UnifiedRiskEngine (phase2-unified-7dim-v1)
    participant B as Caller-Breakage Evaluator

    U->>S: Baseline Snapshot M0 + Mutations [m1, m2, ..., mk]
    S->>E: Deep-clone M0 (inputImmutable=true), score R(M0)
    loop For each step t = 1..k
        S->>S: Validate target/edge existence (deterministic validation_error on invalid step)
        S->>S: Apply mutation mt -> Snapshot Mt
        S->>E: Recompute G_dep(Mt), operational SPOFs, Tarjan SCCs, R(Mt)
        S->>S: delta_t = round_half_up(R(Mt) - R(M_{t-1}), 1)
    end
    S->>B: Inspect removed components/edges for dangling caller contracts (c_b)
    B-->>S: floor = min(100, R(M0) + min(25, 8*c_b)); exposure_adjusted = max(R(Mk), floor)
    S-->>U: Conserved modeled_risk_ledger (sum delta_t == R(Mk) - R(M0)) + Separate Caller-Breakage Score
```

---

## Diagram 4: Dual-Runtime Execution & Verification Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser Client Runtime (:5173)"]
        TS["TypeScript Analyzers + UnifiedRiskEngine + ChangeSimulator"]
        UI["ReactFlow Canvas + Decision Center + PDF/DOCX/JSON Export"]
    end
    subgraph Backend["FastAPI Objective 2 Service (:8001)"]
        PY["Python GraphService + Complexity + UnifiedRiskEngine + Simulation"]
        SSE["SSE Copilot Endpoint (SHA-256 Cache + Failover + Heartbeat)"]
    end
    TS <-->|"Exact ROUND_HALF_UP Canonical Contract Verified in E1"| PY
    UI <-->|"POST /api/v1/assistant/query/stream (AbortSignal)"| SSE
```
