import asyncio
import logging
import random
from typing import List, Dict, Any, AsyncIterator, Optional, Tuple

from .config import AssistantConfig
from .key_manager import key_manager, MultiKeyManager, KeyHealth
from .providers.base import (
    BaseAIProvider,
    ProviderError,
    RateLimitError,
    AuthError,
    ServerTemporaryError,
    ProviderTimeoutError,
)
from .providers.groq_provider import GroqProvider
from .providers.gemini_provider import GeminiProvider
from .providers.grok_provider import GrokProvider
from .providers.openai_provider import OpenAIProvider

logger = logging.getLogger(__name__)

class AllProvidersExhaustedError(Exception):
    pass

class FailoverManager:
    def __init__(
        self,
        km: Optional[MultiKeyManager] = None,
        providers: Optional[Dict[str, BaseAIProvider]] = None,
    ):
        self.key_manager = km or key_manager
        if providers:
            self.providers = providers
        else:
            self.providers = {
                "groq": GroqProvider(),
                "gemini": GeminiProvider(),
                "grok": GrokProvider(),
                "openai": OpenAIProvider(),
            }

    def _get_provider_order(self) -> List[str]:
        # Required active failover sequence: strictly Groq first, Gemini second.
        # xAI Grok and OpenAI implementations are preserved in the codebase,
        # but strictly excluded from the active failover sequence.
        primary = AssistantConfig.get_provider()
        active_sequence = ["gemini", "groq"] if primary == "gemini" else ["groq", "gemini"]
        return [p for p in active_sequence if p in self.providers]

    async def execute_with_failover(
        self,
        prompt: str,
        system_instruction: str,
        history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.2,
    ) -> Tuple[str, str, str]:
        """
        Executes non-streaming completion with automatic key failover and cross-provider fallback.
        Returns tuple: (completion_text, used_provider, used_masked_key)
        """
        provider_order = self._get_provider_order()
        last_exception: Optional[Exception] = None
        attempted_keys = 0

        for provider_name in provider_order:
            provider = self.providers.get(provider_name)
            if not provider:
                continue

            # Try available keys for this provider
            while True:
                key_health = self.key_manager.get_next_key(provider_name)
                if not key_health:
                    # No more available keys for this provider
                    break

                attempted_keys += 1
                try:
                    logger.info(
                        "Attempting AI request with provider '%s' (key: %s)",
                        provider_name,
                        key_health.masked_key,
                    )
                    text = await provider.generate_complete(
                        key=key_health.key,
                        prompt=prompt,
                        system_instruction=system_instruction,
                        history=history,
                        temperature=temperature,
                    )
                    self.key_manager.mark_key_success(key_health.key)
                    return text, provider_name, key_health.masked_key

                except RateLimitError as exc:
                    cooldown = exc.retry_after if exc.retry_after is not None else AssistantConfig.get_cooldown_seconds()
                    cooldown = max(5.0, min(float(cooldown), 300.0))
                    logger.warning(
                        "Rate limit on provider '%s' key %s: %s. Placing on cooldown for %ss.",
                        provider_name,
                        key_health.masked_key,
                        exc.message,
                        cooldown,
                    )
                    self.key_manager.mark_key_cooldown(key_health.key, cooldown_seconds=cooldown, error=str(exc))
                    last_exception = exc
                    continue

                except AuthError as exc:
                    logger.error(
                        "Auth failure on provider '%s' key %s: %s. Disqualifying key.",
                        provider_name,
                        key_health.masked_key,
                        exc.message,
                    )
                    self.key_manager.mark_key_invalid(key_health.key, error=str(exc))
                    last_exception = exc
                    continue

                except (ServerTemporaryError, ProviderTimeoutError) as exc:
                    jitter = random.uniform(0.3, 0.8)
                    logger.warning(
                        "Temporary failure on provider '%s' key %s: %s. Backing off %ss.",
                        provider_name,
                        key_health.masked_key,
                        exc.message,
                        round(jitter, 2),
                    )
                    await asyncio.sleep(jitter)
                    self.key_manager.mark_key_cooldown(key_health.key, cooldown_seconds=15.0, error=str(exc))
                    last_exception = exc
                    continue

                except Exception as exc:
                    logger.error(
                        "Unexpected error with provider '%s' key %s: %s",
                        provider_name,
                        key_health.masked_key,
                        exc,
                    )
                    self.key_manager.mark_key_cooldown(key_health.key, cooldown_seconds=20.0, error=str(exc))
                    last_exception = exc
                    continue

        # If loop finishes without returning, all keys across all providers failed
        status = self.key_manager.get_sanitized_status()
        err_msg = (
            f"All AI API keys and providers are currently exhausted or unavailable. "
            f"Attempted {attempted_keys} keys across {provider_order}. "
            f"Status: {status}. Last error: {last_exception}"
        )
        logger.error(err_msg)
        raise AllProvidersExhaustedError(err_msg)

    async def stream_with_failover(
        self,
        prompt: str,
        system_instruction: str,
        history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.2,
    ) -> AsyncIterator[Dict[str, Any]]:
        """
        Streams completion text chunks. Emits metadata events (provider, masked_key,
        interrupted, recovered) and chunk events. Automatically handles key failover
        both pre-flight and mid-stream without duplicating text.
        """
        provider_order = self._get_provider_order()
        last_exception: Optional[Exception] = None
        attempted_keys = 0
        total_yielded_text = ""
        current_prompt = prompt
        was_interrupted = False

        for provider_name in provider_order:
            provider = self.providers.get(provider_name)
            if not provider:
                continue

            while True:
                key_health = self.key_manager.get_next_key(provider_name)
                if not key_health:
                    break

                attempted_keys += 1
                streamed_in_turn = False
                turn_text = ""

                try:
                    logger.info(
                        "Starting AI stream with provider '%s' (key: %s, interrupted=%s)",
                        provider_name,
                        key_health.masked_key,
                        was_interrupted,
                    )

                    if was_interrupted:
                        yield {
                            "type": "recovered",
                            "provider": provider_name,
                            "masked_key": key_health.masked_key,
                            "resumed_from_length": len(total_yielded_text),
                            "message": f"Successfully recovered connection via {provider_name} ({key_health.masked_key}).",
                        }
                        was_interrupted = False
                    else:
                        yield {
                            "type": "start",
                            "provider": provider_name,
                            "masked_key": key_health.masked_key,
                        }

                    async for chunk in provider.generate_stream(
                        key=key_health.key,
                        prompt=current_prompt,
                        system_instruction=system_instruction,
                        history=history,
                        temperature=temperature,
                    ):
                        streamed_in_turn = True
                        turn_text += chunk
                        total_yielded_text += chunk
                        yield {
                            "type": "chunk",
                            "delta": chunk,
                        }

                    # Stream finished successfully
                    self.key_manager.mark_key_success(key_health.key)
                    yield {
                        "type": "done",
                        "provider": provider_name,
                        "masked_key": key_health.masked_key,
                    }
                    return

                except RateLimitError as exc:
                    cooldown = exc.retry_after if exc.retry_after is not None else AssistantConfig.get_cooldown_seconds()
                    cooldown = max(5.0, min(float(cooldown), 300.0))
                    logger.warning(
                        "Rate limit during stream on '%s' key %s: %s (cooldown=%ss)",
                        provider_name,
                        key_health.masked_key,
                        exc.message,
                        cooldown,
                    )
                    self.key_manager.mark_key_cooldown(key_health.key, cooldown_seconds=cooldown, error=str(exc))
                    last_exception = exc
                    if streamed_in_turn:
                        was_interrupted = True
                        yield {
                            "type": "interrupted",
                            "partial_length": len(total_yielded_text),
                            "provider": provider_name,
                            "masked_key": key_health.masked_key,
                            "message": f"Stream interrupted due to rate limit on {provider_name}. Reconnecting via alternate key...",
                        }
                        tail = total_yielded_text[-300:].strip()
                        current_prompt = (
                            f"{prompt}\n\n"
                            f"[SYSTEM INSTRUCTION: Prior output generation was cut off mid-stream. "
                            f"Continue immediately and seamlessly from this exact trailing context without repeating: \"...{tail}\"]"
                        )
                    continue

                except AuthError as exc:
                    logger.error(
                        "Auth failure during stream on '%s' key %s: %s",
                        provider_name,
                        key_health.masked_key,
                        exc.message,
                    )
                    self.key_manager.mark_key_invalid(key_health.key, error=str(exc))
                    last_exception = exc
                    if streamed_in_turn:
                        was_interrupted = True
                        yield {
                            "type": "interrupted",
                            "partial_length": len(total_yielded_text),
                            "provider": provider_name,
                            "masked_key": key_health.masked_key,
                            "message": f"Stream interrupted due to auth error on {provider_name}. Reconnecting via alternate key...",
                        }
                        tail = total_yielded_text[-300:].strip()
                        current_prompt = (
                            f"{prompt}\n\n"
                            f"[SYSTEM INSTRUCTION: Prior output generation was cut off mid-stream. "
                            f"Continue immediately and seamlessly from this exact trailing context without repeating: \"...{tail}\"]"
                        )
                    continue

                except (ServerTemporaryError, ProviderTimeoutError) as exc:
                    jitter = random.uniform(0.3, 0.8)
                    logger.warning("Temporary stream error on '%s': %s", provider_name, exc.message)
                    await asyncio.sleep(jitter)
                    self.key_manager.mark_key_cooldown(key_health.key, cooldown_seconds=15.0, error=str(exc))
                    last_exception = exc
                    if streamed_in_turn:
                        was_interrupted = True
                        yield {
                            "type": "interrupted",
                            "partial_length": len(total_yielded_text),
                            "provider": provider_name,
                            "masked_key": key_health.masked_key,
                            "message": f"Stream interrupted due to server error on {provider_name}. Reconnecting via alternate key...",
                        }
                        tail = total_yielded_text[-300:].strip()
                        current_prompt = (
                            f"{prompt}\n\n"
                            f"[SYSTEM INSTRUCTION: Prior output generation was cut off mid-stream. "
                            f"Continue immediately and seamlessly from this exact trailing context without repeating: \"...{tail}\"]"
                        )
                    continue

                except Exception as exc:
                    logger.error("Unexpected stream error on '%s': %s", provider_name, exc)
                    self.key_manager.mark_key_cooldown(key_health.key, cooldown_seconds=20.0, error=str(exc))
                    last_exception = exc
                    if streamed_in_turn:
                        was_interrupted = True
                        yield {
                            "type": "interrupted",
                            "partial_length": len(total_yielded_text),
                            "provider": provider_name,
                            "masked_key": key_health.masked_key,
                            "message": f"Stream interrupted unexpectedly on {provider_name}. Reconnecting via alternate key...",
                        }
                        tail = total_yielded_text[-300:].strip()
                        current_prompt = (
                            f"{prompt}\n\n"
                            f"[SYSTEM INSTRUCTION: Prior output generation was cut off mid-stream. "
                            f"Continue immediately and seamlessly from this exact trailing context without repeating: \"...{tail}\"]"
                        )
                    continue

        # If all keys failed
        yield {
            "type": "error",
            "message": (
                "All configured AI API keys are currently rate-limited, cooling down, or unavailable. "
                "Please verify your API keys or wait for rate limits to reset."
            ),
            "details": str(last_exception),
            "partial_text": total_yielded_text if total_yielded_text else None,
        }

# Global singleton
failover_manager = FailoverManager()
