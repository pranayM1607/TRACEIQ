import json
import logging
from typing import List, Dict, Any, AsyncIterator, Optional
import httpx

from .base import (
    BaseAIProvider,
    ProviderError,
    RateLimitError,
    AuthError,
    ServerTemporaryError,
    ProviderTimeoutError,
)
from ..config import AssistantConfig

logger = logging.getLogger(__name__)

class GroqProvider(BaseAIProvider):
    """
    Adapter for Groq Cloud API (https://api.groq.com/openai/v1/chat/completions).
    Uses standard Bearer authentication and supports ultra-low latency LPU streaming completions.
    """
    GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"

    def __init__(self, model_name: Optional[str] = None):
        self.model_name = model_name or AssistantConfig.get_groq_model()
        self.timeout = AssistantConfig.get_timeout_seconds()

    @property
    def provider_name(self) -> str:
        return "groq"

    def _build_payload(
        self,
        prompt: str,
        system_instruction: str,
        history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.2,
        stream: bool = False,
    ) -> Dict[str, Any]:
        messages: List[Dict[str, str]] = []

        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})

        if history:
            for turn in history:
                role = "user" if turn.get("role") == "user" else "assistant"
                content = turn.get("content", "").strip()
                if content:
                    messages.append({"role": role, "content": content})

        messages.append({"role": "user", "content": prompt})

        return {
            "model": self.model_name,
            "messages": messages,
            "temperature": temperature,
            "stream": stream,
        }

    def _parse_retry_after(self, headers: httpx.Headers) -> Optional[float]:
        retry_hdr = headers.get("Retry-After") or headers.get("retry-after")
        if not retry_hdr:
            return None
        try:
            return float(retry_hdr)
        except ValueError:
            return None

    def _handle_error_response(
        self,
        status_code: int,
        response_text: str,
        retry_after: Optional[float] = None,
    ) -> None:
        error_msg = response_text
        try:
            data = json.loads(response_text)
            if "error" in data:
                error_msg = data["error"].get("message", response_text)
        except Exception:
            pass

        lower_msg = error_msg.lower()
        if status_code == 429 or "rate_limit" in lower_msg or "quota" in lower_msg or "rate limit" in lower_msg:
            raise RateLimitError(
                f"Groq rate limit / quota exceeded: {error_msg}",
                status_code=429,
                retry_after=retry_after,
            )
        elif (
            status_code in (401, 403)
            or "unauthorized" in lower_msg
            or "invalid_api_key" in lower_msg
            or "invalid api key" in lower_msg
            or "incorrect api key" in lower_msg
        ):
            raise AuthError(f"Groq API key authorization failure: {error_msg}", status_code=status_code)
        elif status_code in (500, 502, 503, 504):
            raise ServerTemporaryError(f"Groq server error ({status_code}): {error_msg}", status_code=status_code)
        else:
            raise ProviderError(f"Groq API error ({status_code}): {error_msg}", status_code=status_code)

    async def generate_complete(
        self,
        key: str,
        prompt: str,
        system_instruction: str,
        history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.2,
    ) -> str:
        payload = self._build_payload(prompt, system_instruction, history, temperature, stream=False)
        headers = {
            "Authorization": f"Bearer {key.strip()}",
            "Content-Type": "application/json",
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(
                    self.GROQ_API_URL,
                    json=payload,
                    headers=headers,
                )

                if response.status_code != 200:
                    retry_after = self._parse_retry_after(response.headers)
                    self._handle_error_response(response.status_code, response.text, retry_after)

                data = response.json()
                choices = data.get("choices", [])
                if not choices:
                    raise ProviderError("Groq returned response without choices")
                return choices[0].get("message", {}).get("content", "")

        except (RateLimitError, AuthError, ServerTemporaryError, ProviderError):
            raise
        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError(f"Groq request timed out after {self.timeout}s") from exc
        except httpx.RequestError as exc:
            raise ServerTemporaryError(f"Groq connection error: {exc}") from exc
        except Exception as exc:
            raise ProviderError(f"Unexpected Groq client failure: {exc}") from exc

    async def generate_stream(
        self,
        key: str,
        prompt: str,
        system_instruction: str,
        history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.2,
    ) -> AsyncIterator[str]:
        payload = self._build_payload(prompt, system_instruction, history, temperature, stream=True)
        headers = {
            "Authorization": f"Bearer {key.strip()}",
            "Content-Type": "application/json",
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                async with client.stream(
                    "POST",
                    self.GROQ_API_URL,
                    json=payload,
                    headers=headers,
                ) as response:
                    if response.status_code != 200:
                        content = await response.aread()
                        retry_after = self._parse_retry_after(response.headers)
                        self._handle_error_response(response.status_code, content.decode("utf-8", errors="replace"), retry_after)

                    async for line in response.aiter_lines():
                        line = line.strip()
                        if not line or not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if data_str == "[DONE]":
                            break
                        try:
                            chunk_data = json.loads(data_str)
                            choices = chunk_data.get("choices", [])
                            if choices:
                                delta = choices[0].get("delta", {})
                                text_piece = delta.get("content", "")
                                if text_piece:
                                    yield text_piece
                        except Exception:
                            continue

        except (RateLimitError, AuthError, ServerTemporaryError, ProviderError):
            raise
        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError(f"Groq streaming timed out after {self.timeout}s") from exc
        except httpx.RequestError as exc:
            raise ServerTemporaryError(f"Groq streaming connection error: {exc}") from exc
        except Exception as exc:
            raise ProviderError(f"Unexpected Groq streaming failure: {exc}") from exc
