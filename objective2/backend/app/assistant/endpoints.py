import os
import re
import json
import uuid
import time
import hmac
import asyncio
import contextlib
import threading
from typing import Dict, Any, Optional, List, AsyncIterator
from collections import defaultdict
import anyio
from fastapi import APIRouter, HTTPException, Depends, Header, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from starlette.types import Receive, Scope, Send

from .assistant_service import assistant_service
from .key_manager import key_manager
from .config import AssistantConfig

router = APIRouter(prefix="/assistant", tags=["TraceIQ AI Decision Copilot"])

# ------------------------------------------------------------------------------
# Rate Limiting & Admin Auth Utilities
# ------------------------------------------------------------------------------
_REGISTRATION_ATTEMPTS: Dict[str, List[float]] = defaultdict(list)
_RATE_LIMIT_LOCK = threading.Lock()
MAX_REGISTRATIONS_PER_MINUTE = int(os.getenv("MAX_REGISTRATIONS_PER_MINUTE", "10"))

def check_registration_rate_limit(client_ip: str) -> None:
    now = time.time()
    with _RATE_LIMIT_LOCK:
        # Purge records older than 60 seconds
        attempts = [t for t in _REGISTRATION_ATTEMPTS[client_ip] if now - t < 60.0]
        if len(attempts) >= MAX_REGISTRATIONS_PER_MINUTE:
            raise HTTPException(
                status_code=429,
                detail=f"Rate limit exceeded: Maximum {MAX_REGISTRATIONS_PER_MINUTE} key registration requests per minute.",
            )
        attempts.append(now)
        _REGISTRATION_ATTEMPTS[client_ip] = attempts

def verify_admin_authorization(
    request: Request,
    x_admin_token: Optional[str] = Header(None, alias="X-Admin-Token"),
    authorization: Optional[str] = Header(None),
) -> None:
    expected_token = AssistantConfig.get_admin_token()
    if not expected_token:
        raise HTTPException(
            status_code=403,
            detail="Runtime key registration is disabled: TRACEIQ_ADMIN_TOKEN is not configured on the server. Set TRACEIQ_ADMIN_TOKEN in objective2/backend/.env.",
        )

    provided_token = x_admin_token

    if not provided_token and authorization:
        parts = authorization.strip().split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            provided_token = parts[1]
        elif len(parts) == 1:
            provided_token = parts[0]

    # Validate constant time comparison
    if not provided_token or not hmac.compare_digest(provided_token.strip(), expected_token):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized: Valid administrative token required for runtime key pool registration.",
        )

# ------------------------------------------------------------------------------
# Request Schemas
# ------------------------------------------------------------------------------
class AssistantChatRequest(BaseModel):
    session_id: Optional[str] = Field(default=None, description="Client conversation session ID")
    query: str = Field(..., description="User query or command for the assistant")
    active_route: Optional[str] = Field(default=None, description="Active frontend route/screen")
    selected_node: Optional[str] = Field(default=None, description="Currently selected component node")
    project_id: Optional[str] = Field(default=None, description="Active project / repository ID")
    is_demo_workspace: bool = Field(default=False, description="Flag indicating if the user is explicitly viewing a demo workspace")
    architecture: Optional[Dict[str, Any]] = Field(default=None, description="Active architecture model")
    metrics: Optional[Dict[str, Any]] = Field(default=None, description="Current Objective 2 metrics/SPOFs")
    simulation: Optional[Dict[str, Any]] = Field(default=None, description="Active change simulation data")

class ResetSessionRequest(BaseModel):
    session_id: str

class TestKeyRequest(BaseModel):
    provider: str
    api_key: str
    admin_token: Optional[str] = Field(default=None, description="Optional admin token passed in payload")

# ------------------------------------------------------------------------------
# Endpoints
# ------------------------------------------------------------------------------
@router.get("/status")
def get_assistant_status() -> Dict[str, Any]:
    """
    Returns public health, configured providers, and key failover health metrics.
    NEVER exposes secret API keys.
    """
    health_data = key_manager.get_sanitized_status()
    primary = AssistantConfig.get_provider()
    total_active = sum(p.get("active_keys", 0) for p in health_data.values())
    total_keys = sum(p.get("total_keys", 0) for p in health_data.values())

    return {
        "status": "ready" if total_active > 0 else "no_active_keys",
        "primary_provider": primary,
        "total_keys_configured": total_keys,
        "active_keys_count": total_active,
        "providers": health_data,
        "models": {
            "groq": AssistantConfig.get_groq_model(),
            "gemini": AssistantConfig.get_gemini_model(),
            "grok": AssistantConfig.get_xai_model(),
            "openai": AssistantConfig.get_openai_model(),
        },
    }

@router.post("/chat")
async def chat_endpoint(request: AssistantChatRequest) -> Dict[str, Any]:
    """
    Synchronous/JSON endpoint for the AI Assistant with automatic multi-key failover.
    """
    session_id = request.session_id or f"sess-{uuid.uuid4().hex[:8]}"
    try:
        result = await assistant_service.ask_assistant(
            session_id=session_id,
            user_query=request.query,
            active_route=request.active_route,
            selected_node=request.selected_node,
            project_id=request.project_id,
            is_demo_workspace=request.is_demo_workspace,
            architecture=request.architecture,
            metrics=request.metrics,
            simulation=request.simulation,
        )
        return result
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc))

DEFAULT_SSE_HEARTBEAT_INTERVAL_SECONDS = 12.0
_CREDENTIAL_PATTERN = re.compile(r"(?:gsk_|AIza|sk-|xai-)[A-Za-z0-9_\-]{8,}")


def get_sse_heartbeat_interval() -> float:
    raw = os.getenv("SSE_HEARTBEAT_INTERVAL_SECONDS", str(DEFAULT_SSE_HEARTBEAT_INTERVAL_SECONDS)).strip()
    try:
        parsed = float(raw)
        return parsed if parsed > 0 else DEFAULT_SSE_HEARTBEAT_INTERVAL_SECONDS
    except ValueError:
        return DEFAULT_SSE_HEARTBEAT_INTERVAL_SECONDS


def _sanitize_sse_error_message(message: str) -> str:
    return _CREDENTIAL_PATTERN.sub("[REDACTED]", message)


class DisconnectAwareStreamingResponse(StreamingResponse):
    """
    Starlette 1.6.0 cancels `stream_response` via AnyIO cancel scope on ASGI < 2.4
    disconnects (or raises ClientDisconnect on OSError for ASGI >= 2.4) without
    explicitly invoking `body_iterator.aclose()`. Shielded `aclose()` in `finally`
    guarantees generator teardown regardless of suspension point.
    """

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            await super().__call__(scope, receive, send)
        finally:
            aclose = getattr(self.body_iterator, "aclose", None)
            if aclose is not None:
                with anyio.CancelScope(shield=True):
                    with contextlib.suppress(asyncio.CancelledError, StopAsyncIteration, Exception):
                        await aclose()


async def iter_sse_events_with_heartbeat(
    event_iterator: AsyncIterator[Dict[str, Any]],
    heartbeat_interval: Optional[float] = None,
) -> AsyncIterator[str]:
    """
    Wraps an upstream assistant event iterator to emit RFC-compliant SSE heartbeat
    comments (`: heartbeat\\n\\n`) while waiting on idle upstream generation without
    cancelling active provider reads, while cancelling pending tasks and closing the
    upstream async iterator cleanly on client disconnect or cancellation.
    """
    interval = (
        heartbeat_interval
        if heartbeat_interval is not None and heartbeat_interval > 0
        else get_sse_heartbeat_interval()
    )
    anext_fn = event_iterator.__anext__
    next_task: Optional[asyncio.Task[Dict[str, Any]]] = None

    try:
        while True:
            next_task = asyncio.create_task(anext_fn())
            while not next_task.done():
                done, _ = await asyncio.wait({next_task}, timeout=interval)
                if not done:
                    yield ": heartbeat\n\n"

            completed_task = next_task
            next_task = None
            try:
                event = completed_task.result()
            except StopAsyncIteration:
                break

            payload = json.dumps(event)
            yield f"data: {payload}\n\n"
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        err_event = json.dumps({"type": "error", "message": _sanitize_sse_error_message(str(exc))})
        yield f"data: {err_event}\n\n"
    finally:
        with anyio.CancelScope(shield=True):
            if next_task is not None:
                if not next_task.done():
                    next_task.cancel()
                with contextlib.suppress(asyncio.CancelledError, StopAsyncIteration, Exception):
                    await next_task
            aclose = getattr(event_iterator, "aclose", None)
            if aclose is not None:
                with contextlib.suppress(asyncio.CancelledError, StopAsyncIteration, Exception):
                    await aclose()


@router.post("/stream")
async def stream_endpoint(request: AssistantChatRequest):
    """
    SSE Streaming endpoint for real-time response generation with multi-key failover.
    """
    session_id = request.session_id or f"sess-{uuid.uuid4().hex[:8]}"

    upstream_stream = assistant_service.stream_assistant(
        session_id=session_id,
        user_query=request.query,
        active_route=request.active_route,
        selected_node=request.selected_node,
        project_id=request.project_id,
        is_demo_workspace=request.is_demo_workspace,
        architecture=request.architecture,
        metrics=request.metrics,
        simulation=request.simulation,
    )

    return DisconnectAwareStreamingResponse(
        iter_sse_events_with_heartbeat(upstream_stream),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )

@router.post("/reset")
def reset_session(request: ResetSessionRequest) -> Dict[str, Any]:
    """
    Clears conversation history for the specified session.
    """
    assistant_service.conv_service.clear_session(request.session_id)
    return {"status": "cleared", "session_id": request.session_id}

@router.post("/register-key")
def register_key_endpoint(
    request_data: TestKeyRequest,
    req: Request,
    x_admin_token: Optional[str] = Header(None, alias="X-Admin-Token"),
    authorization: Optional[str] = Header(None),
) -> Dict[str, Any]:
    """
    Allows securely registering an additional API key at runtime into the backend key pool.
    Requires administrative authorization token and enforces rate limits and format validation.
    """
    client_ip = req.client.host if req.client else "127.0.0.1"
    check_registration_rate_limit(client_ip)

    # Check auth (header, bearer, or in body)
    if not (x_admin_token or authorization):
        if request_data.admin_token:
            x_admin_token = request_data.admin_token
    verify_admin_authorization(req, x_admin_token=x_admin_token, authorization=authorization)

    prov = request_data.provider.lower()
    if prov == "xai":
        prov = "grok"
    if prov not in ("groq", "gemini", "grok", "openai"):
        raise HTTPException(status_code=400, detail="Unsupported provider. Must be 'groq', 'gemini', 'grok', or 'openai'.")
    if not request_data.api_key.strip():
        raise HTTPException(status_code=400, detail="API key cannot be empty.")

    try:
        result = key_manager.add_key_runtime(prov, request_data.api_key.strip())
        return result
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
