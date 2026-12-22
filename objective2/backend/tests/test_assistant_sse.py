import asyncio
import json
from contextlib import asynccontextmanager
from typing import Any, Dict, List

import httpx
import pytest
from fastapi.testclient import TestClient
from starlette.requests import ClientDisconnect

from app.main import app
from app.assistant import endpoints as assistant_endpoints
from app.assistant.assistant_service import assistant_service
from app.assistant.failover_manager import FailoverManager
from app.assistant.key_manager import MultiKeyManager
from app.assistant.providers.base import BaseAIProvider, ServerTemporaryError
from app.assistant.providers.groq_provider import GroqProvider


def _make_empty_key_manager() -> MultiKeyManager:
    km = MultiKeyManager()
    km._keys_by_provider = {"groq": [], "grok": [], "gemini": [], "openai": []}
    km._rr_index = {"groq": 0, "grok": 0, "gemini": 0, "openai": 0}
    return km


def _build_asgi_stream_scope() -> Dict[str, Any]:
    return {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/api/v1/assistant/stream",
        "raw_path": b"/api/v1/assistant/stream",
        "query_string": b"",
        "headers": [(b"content-type", b"application/json")],
        "client": ("127.0.0.1", 51234),
        "server": ("127.0.0.1", 8001),
    }


def _parse_sse_lines(raw_text: str) -> List[Dict[str, Any]]:
    events: List[Dict[str, Any]] = []
    for line in raw_text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith(":") or not stripped.startswith("data:"):
            continue
        events.append(json.loads(stripped[5:].strip()))
    return events


async def _run_raw_asgi_stream_request(
    payload: Dict[str, Any],
    disconnect_after_body_chunks: int | None = None,
    disconnect_delay: float = 0.0,
    slow_send_delay: float = 0.0,
) -> Dict[str, Any]:
    body_bytes = json.dumps(payload).encode("utf-8")
    recv_queue: asyncio.Queue[Dict[str, Any]] = asyncio.Queue()
    await recv_queue.put({"type": "http.request", "body": body_bytes, "more_body": False})

    status_code = None
    headers: List[tuple[bytes, bytes]] = []
    chunks: List[str] = []

    async def receive() -> Dict[str, Any]:
        return await recv_queue.get()

    async def send(message: Dict[str, Any]) -> None:
        nonlocal status_code, headers
        if message["type"] == "http.response.start":
            status_code = message["status"]
            headers = list(message.get("headers", []))
        elif message["type"] == "http.response.body":
            chunk_bytes = message.get("body", b"")
            if chunk_bytes:
                chunks.append(chunk_bytes.decode("utf-8"))
                if (
                    disconnect_after_body_chunks is not None
                    and len(chunks) == disconnect_after_body_chunks
                ):
                    if disconnect_delay > 0:
                        asyncio.get_running_loop().call_later(
                            disconnect_delay,
                            recv_queue.put_nowait,
                            {"type": "http.disconnect"},
                        )
                    else:
                        await recv_queue.put({"type": "http.disconnect"})
                    if slow_send_delay > 0:
                        await asyncio.sleep(slow_send_delay)

    await app(_build_asgi_stream_scope(), receive, send)
    return {
        "status": status_code,
        "headers": headers,
        "chunks": chunks,
        "raw": "".join(chunks),
    }


@pytest.mark.anyio
async def test_c01_sse_heartbeat_emitted_before_slow_first_token(monkeypatch):
    """C-01: Slow upstream TTFB triggers periodic `: heartbeat\\n\\n` comments before tokens."""
    monkeypatch.setenv("SSE_HEARTBEAT_INTERVAL_SECONDS", "0.02")
    monkeypatch.setenv("PRIMARY_AI_PROVIDER", "groq")

    async def delayed_first_token(**kwargs):
        await asyncio.sleep(0.085)
        yield {"type": "start", "provider": "groq", "masked_key": "...test"}
        yield {"type": "chunk", "delta": "First token"}
        yield {"type": "done", "provider": "groq", "masked_key": "...test"}

    monkeypatch.setattr(assistant_service, "stream_assistant", delayed_first_token)

    result = await _run_raw_asgi_stream_request({"query": "Explain system risk", "session_id": "c01"})
    assert result["status"] == 200

    chunks = result["chunks"]
    first_data_idx = next(i for i, c in enumerate(chunks) if c.startswith("data:"))
    heartbeats_before_first_token = [c for c in chunks[:first_data_idx] if c == ": heartbeat\n\n"]
    assert len(heartbeats_before_first_token) >= 2

    parsed = _parse_sse_lines(result["raw"])
    assert [e["type"] for e in parsed] == ["start", "chunk", "done"]
    assert parsed[1]["delta"] == "First token"


@pytest.mark.anyio
async def test_c02_sse_heartbeat_emitted_during_midstream_pause(monkeypatch):
    """C-02: Mid-stream pause emits heartbeats while leaving streamed token deltas intact."""
    monkeypatch.setenv("SSE_HEARTBEAT_INTERVAL_SECONDS", "0.02")
    monkeypatch.setenv("PRIMARY_AI_PROVIDER", "groq")

    async def paused_midstream(**kwargs):
        yield {"type": "start", "provider": "groq", "masked_key": "...mid"}
        yield {"type": "chunk", "delta": "Alpha "}
        await asyncio.sleep(0.085)
        yield {"type": "chunk", "delta": "Beta"}
        yield {"type": "done", "provider": "groq", "masked_key": "...mid"}

    monkeypatch.setattr(assistant_service, "stream_assistant", paused_midstream)

    result = await _run_raw_asgi_stream_request({"query": "Pause test", "session_id": "c02"})
    assert result["status"] == 200

    chunks = result["chunks"]
    alpha_idx = next(i for i, c in enumerate(chunks) if '"Alpha "' in c)
    beta_idx = next(i for i, c in enumerate(chunks) if '"Beta"' in c)
    between_heartbeats = [c for c in chunks[alpha_idx + 1 : beta_idx] if c == ": heartbeat\n\n"]
    assert len(between_heartbeats) >= 2

    parsed = _parse_sse_lines(result["raw"])
    deltas = "".join(e["delta"] for e in parsed if e["type"] == "chunk")
    assert deltas == "Alpha Beta"


@pytest.mark.anyio
async def test_c03_client_disconnect_during_blocked_upstream_cancels_and_closes_httpx(monkeypatch):
    """
    C-03: Real Starlette ASGI `http.disconnect` while blocked inside GroqProvider/httpx stream
    cancels the pending upstream task, closes httpx.AsyncClient, skips partial history save,
    and leaves zero orphaned asyncio tasks.
    """
    monkeypatch.setenv("SSE_HEARTBEAT_INTERVAL_SECONDS", "0.02")
    monkeypatch.setenv("PRIMARY_AI_PROVIDER", "groq")

    session_id = "c03-disconnect-session"
    assistant_service.conv_service.clear_session(session_id)

    km = _make_empty_key_manager()
    km.add_key_runtime("groq", "gsk_C03TestKeyAlpha1234567890ABCDEF")
    local_fm = FailoverManager(km)
    local_fm.providers = {"groq": GroqProvider()}

    stream_entered = asyncio.Event()
    upstream_closed = asyncio.Event()
    httpx_stream_closed = False
    httpx_client_exited = False

    class BlockingStream(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b'data: {"choices": [{"delta": {"content": "Part1"}}]}\n\n'
            stream_entered.set()
            try:
                await asyncio.Event().wait()
            finally:
                upstream_closed.set()

        async def aclose(self) -> None:
            nonlocal httpx_stream_closed
            httpx_stream_closed = True
            upstream_closed.set()

    class MockTransport(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, stream=BlockingStream(), request=request)

    original_async_client = httpx.AsyncClient

    @asynccontextmanager
    async def mock_client_ctx(*args, **kwargs):
        nonlocal httpx_client_exited
        try:
            async with original_async_client(transport=MockTransport(), timeout=30.0) as client:
                yield client
        finally:
            httpx_client_exited = True

    monkeypatch.setattr("app.assistant.providers.groq_provider.httpx.AsyncClient", mock_client_ctx)
    monkeypatch.setattr(assistant_service, "failover_mgr", local_fm)

    tasks_before = set(asyncio.all_tasks())
    result = await _run_raw_asgi_stream_request(
        {"query": "What is my risk score?", "session_id": session_id},
        disconnect_after_body_chunks=2,  # start + Part1 chunk
        disconnect_delay=0.06,
    )

    assert result["status"] == 200
    assert upstream_closed.is_set()
    assert httpx_stream_closed
    assert httpx_client_exited
    assert ": heartbeat\n\n" in result["chunks"]
    assert assistant_service.conv_service.get_history(session_id) == []

    await asyncio.sleep(0)
    tasks_after = set(asyncio.all_tasks()) - tasks_before
    assert not any(not t.done() for t in tasks_after)


@pytest.mark.anyio
async def test_c03b_spec_24_oserror_during_heartbeat_triggers_generator_aclose():
    """Verify ASGI spec_version >= 2.4 OSError during heartbeat still closes upstream generator."""
    closed = False
    started = asyncio.Event()

    async def upstream():
        nonlocal closed
        try:
            yield {"type": "start", "provider": "groq", "masked_key": "...24"}
            started.set()
            await asyncio.Event().wait()
        finally:
            closed = True

    resp = assistant_endpoints.DisconnectAwareStreamingResponse(
        assistant_endpoints.iter_sse_events_with_heartbeat(upstream(), heartbeat_interval=0.015),
        media_type="text/event-stream",
    )

    async def recv():
        return {"type": "http.disconnect"}

    sent_count = 0

    async def send(msg):
        nonlocal sent_count
        if msg["type"] == "http.response.body":
            sent_count += 1
            if sent_count >= 2:
                raise BrokenPipeError("client socket closed")

    scope = {"type": "http", "asgi": {"version": "3.0", "spec_version": "2.4"}}
    with pytest.raises(ClientDisconnect):
        await resp(scope, recv, send)

    assert started.is_set()
    assert closed


@pytest.mark.anyio
async def test_c04_client_cancellation_during_active_stream_yield(monkeypatch):
    """C-04: Disconnect right when `send()` pauses after yielding runs `finally` and `aclose()`."""
    monkeypatch.setenv("SSE_HEARTBEAT_INTERVAL_SECONDS", "0.02")
    monkeypatch.setenv("PRIMARY_AI_PROVIDER", "groq")
    closed = False

    async def active_stream(**kwargs):
        nonlocal closed
        try:
            yield {"type": "start", "provider": "groq", "masked_key": "...c04"}
            yield {"type": "chunk", "delta": "Chunk-1"}
            yield {"type": "chunk", "delta": "Chunk-2"}
            yield {"type": "done", "provider": "groq", "masked_key": "...c04"}
        finally:
            closed = True

    monkeypatch.setattr(assistant_service, "stream_assistant", active_stream)

    tasks_before = set(asyncio.all_tasks())
    result = await _run_raw_asgi_stream_request(
        {"query": "Cancel during active stream", "session_id": "c04"},
        disconnect_after_body_chunks=2,
        disconnect_delay=0.0,
        slow_send_delay=0.05,
    )

    assert closed
    assert result["status"] == 200
    assert len(result["chunks"]) < 4

    await asyncio.sleep(0)
    tasks_after = set(asyncio.all_tasks()) - tasks_before
    assert not any(not t.done() for t in tasks_after)


@pytest.mark.anyio
async def test_c05_two_concurrent_streams_one_disconnects_other_completes(monkeypatch):
    """C-05: Two concurrent SSE streams are isolated; cancelling one leaves the sibling intact."""
    monkeypatch.setenv("SSE_HEARTBEAT_INTERVAL_SECONDS", "0.02")
    monkeypatch.setenv("PRIMARY_AI_PROVIDER", "groq")

    closed_streams: List[str] = []

    async def mock_stream_assistant(**kwargs):
        sid = kwargs["session_id"]
        try:
            yield {"type": "start", "provider": "groq", "masked_key": f"...{sid}"}
            if sid == "stream-abort":
                yield {"type": "chunk", "delta": "aborting..."}
                await asyncio.Event().wait()
            else:
                await asyncio.sleep(0.06)
                yield {"type": "chunk", "delta": "Completed cleanly"}
                yield {"type": "done", "provider": "groq", "masked_key": f"...{sid}"}
        finally:
            closed_streams.append(sid)

    monkeypatch.setattr(assistant_service, "stream_assistant", mock_stream_assistant)

    res_abort, res_ok = await asyncio.gather(
        _run_raw_asgi_stream_request(
            {"query": "Stream A", "session_id": "stream-abort"},
            disconnect_after_body_chunks=2,
            disconnect_delay=0.03,
        ),
        _run_raw_asgi_stream_request({"query": "Stream B", "session_id": "stream-ok"}),
    )

    assert "stream-abort" in closed_streams
    assert "stream-ok" in closed_streams

    parsed_ok = _parse_sse_lines(res_ok["raw"])
    assert [e["type"] for e in parsed_ok] == ["start", "chunk", "done"]
    assert parsed_ok[1]["delta"] == "Completed cleanly"
    assert ": heartbeat\n\n" in res_ok["chunks"]


@pytest.mark.anyio
async def test_c06_provider_failover_heartbeat_and_disconnect_stops_attempts(monkeypatch):
    """C-06: Heartbeats emit during failover backoff; client disconnect stops backup attempts."""
    monkeypatch.setenv("SSE_HEARTBEAT_INTERVAL_SECONDS", "0.015")
    monkeypatch.setenv("PRIMARY_AI_PROVIDER", "groq")
    monkeypatch.setattr("app.assistant.failover_manager.random.uniform", lambda a, b: 0.04)

    class SlowFailGroq(BaseAIProvider):
        @property
        def provider_name(self) -> str:
            return "groq"

        async def generate_complete(self, *args, **kwargs):
            return ""

        async def generate_stream(self, key, prompt, system_instruction, history=None, temperature=0.2):
            yield "Partial "
            await asyncio.sleep(0.045)
            raise ServerTemporaryError("503 backend stall")

    class BackupGemini(BaseAIProvider):
        def __init__(self):
            self.calls = 0

        @property
        def provider_name(self) -> str:
            return "gemini"

        async def generate_complete(self, *args, **kwargs):
            return ""

        async def generate_stream(self, key, prompt, system_instruction, history=None, temperature=0.2):
            self.calls += 1
            yield "Backup done"

    # Part 1: Full failover succeeds with heartbeats emitted during slow primary + backoff
    km1 = _make_empty_key_manager()
    km1.add_key_runtime("groq", "gsk_C06Primary1234567890ABCDEFGH")
    km1.add_key_runtime("gemini", "AIzaC06Backup1234567890ABCDEFGHIJ")
    fm1 = FailoverManager(km1)
    backup1 = BackupGemini()
    fm1.providers = {"groq": SlowFailGroq(), "gemini": backup1}

    monkeypatch.setattr(assistant_service, "failover_mgr", fm1)
    res1 = await _run_raw_asgi_stream_request({"query": "Test failover continuity", "session_id": "c06-ok"})
    parsed1 = _parse_sse_lines(res1["raw"])
    assert ": heartbeat\n\n" in res1["chunks"]
    assert backup1.calls == 1
    assert any(e["type"] == "recovered" and e["provider"] == "gemini" for e in parsed1)
    assert any(e["type"] == "done" and e["provider"] == "gemini" for e in parsed1)

    # Part 2: Client disconnects while primary fails / sleeps -> backup provider never invoked
    km2 = _make_empty_key_manager()
    km2.add_key_runtime("groq", "gsk_C06Primary2345678901ABCDEFGH")
    km2.add_key_runtime("gemini", "AIzaC06Backup2345678901ABCDEFGHIJ")
    fm2 = FailoverManager(km2)
    backup2 = BackupGemini()
    fm2.providers = {"groq": SlowFailGroq(), "gemini": backup2}

    monkeypatch.setattr(assistant_service, "failover_mgr", fm2)
    await _run_raw_asgi_stream_request(
        {"query": "Test disconnect aborts failover", "session_id": "c06-abort"},
        disconnect_after_body_chunks=2,
        disconnect_delay=0.01,
    )
    assert backup2.calls == 0


def test_c07_fast_path_greeting_streams_immediately_with_done_and_no_heartbeat(monkeypatch):
    """C-07: Fast-path greeting emits canonical `done`, zero heartbeats, and no timer wait."""
    monkeypatch.setenv("SSE_HEARTBEAT_INTERVAL_SECONDS", "15.0")

    client = TestClient(app)
    with client.stream("POST", "/api/v1/assistant/stream", json={"query": "hi", "session_id": "c07"}) as resp:
        assert resp.status_code == 200
        body = resp.read().decode("utf-8")

    assert ": heartbeat" not in body
    parsed = _parse_sse_lines(body)
    assert [e["type"] for e in parsed] == ["start", "chunk", "done"]
    assert parsed[0]["provider"] == "system"
    assert parsed[2]["provider"] == "system"


@pytest.mark.anyio
async def test_c08_upstream_exception_sanitizes_secret_and_runs_cleanup(monkeypatch):
    """C-08: Upstream exceptions yield sanitized SSE error payload and still close upstream iterator."""
    monkeypatch.setenv("SSE_HEARTBEAT_INTERVAL_SECONDS", "10.0")
    cleaned_up = False

    async def crashing_stream(**kwargs):
        nonlocal cleaned_up
        try:
            yield {"type": "start", "provider": "groq", "masked_key": "...c08"}
            raise RuntimeError("Upstream failed with secret gsk_ExposedSecretToken12345")
        finally:
            cleaned_up = True

    monkeypatch.setattr(assistant_service, "stream_assistant", crashing_stream)

    result = await _run_raw_asgi_stream_request({"query": "Crash cleanly", "session_id": "c08"})
    assert cleaned_up
    parsed = _parse_sse_lines(result["raw"])
    error_events = [e for e in parsed if e["type"] == "error"]
    assert len(error_events) == 1
    assert "gsk_ExposedSecretToken12345" not in error_events[0]["message"]
    assert "[REDACTED]" in error_events[0]["message"]
