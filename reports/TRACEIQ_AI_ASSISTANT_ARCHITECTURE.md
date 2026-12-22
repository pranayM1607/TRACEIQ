# TraceIQ AI Decision-Support Copilot & Multi-API-Key Failover Engine

## Architecture & Implementation Overview

TraceIQ features an AI Decision-Support Copilot that performs real-time architectural evaluations, single point of failure (SPOF) reviews, dependency risk audits, and deployment impact prediction using live LLMs with automatic multi-API-key failover.

---

## 1. Quick Start & Configuration

1. Copy `.env.example` to `.env` in the project root or in `objective2/backend/.env`:
   ```bash
   cp .env.example .env
   ```

2. Add your API keys (supports comma-separated keys for load balancing and automatic failover):
   ```env
   AI_PROVIDER=gemini
   GEMINI_API_KEYS=AIzaSyA...Key1,AIzaSyB...Key2,AIzaSyC...Key3
   OPENAI_API_KEYS=sk-proj-...Key1,sk-proj-...Key2
   GEMINI_MODEL=gemini-2.5-flash
   OPENAI_MODEL=gpt-4o-mini
   COOLDOWN_SECONDS=60
   ```

3. Launch backend:
   ```bash
   cd objective2/backend
   python -m uvicorn app.main:app --port 8001
   ```

4. Launch frontend:
   ```bash
   npm run dev
   ```

---

## 2. Key Architecture Components

- **`MultiKeyManager` (`objective2/backend/app/assistant/key_manager.py`)**:
  Thread-safe key management tracking status (`ACTIVE`, `COOLDOWN`, `INVALID`), cooldown countdown timers, and round-robin selection. Never exposes raw keys over network APIs.

- **`FailoverManager` (`objective2/backend/app/assistant/failover_manager.py`)**:
  Orchestrates transparent key failovers:
  - Catches `HTTP 429` (Rate limits) -> puts key on temporary cooldown, immediately rotates to next key.
  - Catches `HTTP 401/403` (Invalid credentials) -> permanently disqualifies key.
  - Catches `HTTP 5xx / Timeouts` -> applies backoff with jitter and rotates.
  - If primary provider (e.g. Gemini) runs out of available keys, falls back to secondary provider (e.g. OpenAI).

- **`ContextRetrievalService` (`objective2/backend/app/assistant/context_retrieval_service.py`)**:
  Grounds LLM responses in verified system facts:
  - Active screen & navigation context.
  - Selected component node.
  - Real-time Objective 2 graph metrics (SPOFs, cycles, coupling, overall risk score).
  - Objective 3 change simulator blast radius.
  - Sanitizes user input against prompt injection attacks.

- **`TraceIQAssistant` (`src/components/assistant/TraceIQAssistant.tsx`)**:
  - React 19 UI with expandable drawer and floating launcher pill.
  - Server-Sent Events (`text/event-stream`) streaming typewriter effect.
  - "Analyze Screen" one-click action.
  - Dynamic prompt suggestions tailored to active route.
  - Key pool health and status modal (masked keys, active/cooldown counts).
