import time
import threading
from enum import Enum
from typing import Dict, List, Optional, Any
from .config import AssistantConfig

class KeyStatus(str, Enum):
    ACTIVE = "active"
    COOLDOWN = "cooldown"
    INVALID = "invalid"

class KeyHealth:
    def __init__(self, key: str, provider: str):
        self.key: str = key.strip()
        self.provider: str = provider.lower()
        self.status: KeyStatus = KeyStatus.ACTIVE
        self.failure_count: int = 0
        self.success_count: int = 0
        self.cooldown_until: Optional[float] = None
        self.last_error: Optional[str] = None
        self.last_used: Optional[float] = None

    @property
    def masked_key(self) -> str:
        """Returns a sanitized masked representation, showing only the last 4 characters."""
        if len(self.key) <= 6:
            return "***"
        return f"...{self.key[-4:]}"

    def is_available(self) -> bool:
        if self.status == KeyStatus.INVALID:
            return False
        if self.status == KeyStatus.COOLDOWN:
            if self.cooldown_until and time.time() >= self.cooldown_until:
                # Cooldown expired, restore to ACTIVE
                self.status = KeyStatus.ACTIVE
                self.cooldown_until = None
                return True
            return False
        return self.status == KeyStatus.ACTIVE

    def to_dict(self) -> Dict[str, Any]:
        cooldown_remaining = 0.0
        if self.status == KeyStatus.COOLDOWN and self.cooldown_until:
            cooldown_remaining = max(0.0, round(self.cooldown_until - time.time(), 1))
        return {
            "masked_key": self.masked_key,
            "provider": self.provider,
            "status": self.status.value,
            "cooldown_remaining_sec": cooldown_remaining,
            "success_count": self.success_count,
            "failure_count": self.failure_count,
            "last_error": self.last_error,
        }

class MultiKeyManager:
    """
    Manages API keys across multiple providers, tracking rate limits, 
    temporary cooldowns, authorization failures, and round-robin selection.
    """
    def __init__(self):
        self._lock = threading.Lock()
        self._keys_by_provider: Dict[str, List[KeyHealth]] = {}
        self._rr_index: Dict[str, int] = {}
        self.reload_from_config()

    def reload_from_config(self) -> None:
        with self._lock:
            # Groq Cloud keys (Primary)
            groq_keys = AssistantConfig.get_groq_keys()
            self._sync_provider_keys("groq", groq_keys)

            # Grok (xAI) keys (Preserved)
            grok_keys = AssistantConfig.get_xai_keys()
            # Only sync to xAI if not a gsk_ key (which belongs to Groq)
            grok_keys = [k for k in grok_keys if not k.startswith("gsk_")]
            self._sync_provider_keys("grok", grok_keys)

            # Gemini keys (Backup)
            gemini_keys = AssistantConfig.get_gemini_keys()
            self._sync_provider_keys("gemini", gemini_keys)

            # OpenAI keys (Fallback)
            openai_keys = AssistantConfig.get_openai_keys()
            self._sync_provider_keys("openai", openai_keys)

    def _sync_provider_keys(self, provider: str, raw_keys: List[str]) -> None:
        existing = {kh.key: kh for kh in self._keys_by_provider.get(provider, [])}
        updated: List[KeyHealth] = []
        for raw in raw_keys:
            raw = raw.strip()
            if not raw:
                continue
            if raw in existing:
                updated.append(existing[raw])
            else:
                updated.append(KeyHealth(key=raw, provider=provider))
        self._keys_by_provider[provider] = updated
        if provider not in self._rr_index:
            self._rr_index[provider] = 0

    @staticmethod
    def validate_key_format(provider: str, key: str) -> None:
        """
        Validates API key format against provider syntax to reject malformed credentials.
        """
        if not key or not isinstance(key, str):
            raise ValueError("API key must be a non-empty string.")
        key = key.strip()
        if any(c.isspace() for c in key):
            raise ValueError("API key must not contain whitespace characters.")

        prov = provider.lower()
        if prov == "groq":
            if not key.startswith("gsk_") or len(key) < 30:
                raise ValueError("Invalid Groq Cloud API key format: Expected key starting with 'gsk_' and length >= 30 characters.")
        elif prov in ("grok", "xai"):
            if len(key) < 20:
                raise ValueError("Invalid Grok (xAI) API key format: Expected key length >= 20 characters.")
        elif prov == "gemini":
            if len(key) < 30:
                raise ValueError("Invalid Gemini API key format: Expected key length >= 30 characters.")
        elif prov == "openai":
            if len(key) < 20 or not key.startswith("sk-"):
                raise ValueError("Invalid OpenAI API key format: Expected key starting with 'sk-' and length >= 20.")
        else:
            raise ValueError(f"Unsupported AI provider '{provider}'. Must be 'groq', 'gemini', 'grok', or 'openai'.")

    def add_key_runtime(self, provider: str, key: str) -> Dict[str, Any]:
        """
        Dynamically registers an API key into the runtime pool with format validation,
        duplicate prevention, and maximum capacity enforcement.
        """
        key = key.strip()
        provider = provider.lower()
        if provider == "xai":
            provider = "grok"
        self.validate_key_format(provider, key)

        with self._lock:
            if provider not in self._keys_by_provider:
                self._keys_by_provider[provider] = []
                self._rr_index[provider] = 0

            # 1. Duplicate check
            for kh in self._keys_by_provider[provider]:
                if kh.key == key:
                    # If previously disqualified, restore to active
                    kh.status = KeyStatus.ACTIVE
                    kh.cooldown_until = None
                    kh.failure_count = 0
                    return {
                        "status": "already_registered",
                        "provider": provider,
                        "masked_key": kh.masked_key,
                        "message": "Key is already present in pool. Health status reset to active.",
                    }

            # 2. Pool capacity limit check
            max_capacity = AssistantConfig.get_max_pool_per_provider()
            if len(self._keys_by_provider[provider]) >= max_capacity:
                raise ValueError(
                    f"Key pool capacity exceeded: Provider '{provider}' has reached its maximum limit of {max_capacity} keys."
                )

            # 3. Register new key
            new_kh = KeyHealth(key=key, provider=provider)
            self._keys_by_provider[provider].append(new_kh)
            return {
                "status": "registered",
                "provider": provider,
                "masked_key": new_kh.masked_key,
            }

    def get_next_key(self, provider: str) -> Optional[KeyHealth]:
        """
        Retrieves the next available key for the given provider using round-robin.
        Automatically checks and recovers keys whose cooldown period has passed.
        """
        with self._lock:
            provider = provider.lower()
            key_list = self._keys_by_provider.get(provider, [])
            if not key_list:
                return None

            # Check expired cooldowns
            now = time.time()
            for kh in key_list:
                if kh.status == KeyStatus.COOLDOWN and kh.cooldown_until and now >= kh.cooldown_until:
                    kh.status = KeyStatus.ACTIVE
                    kh.cooldown_until = None

            available = [kh for kh in key_list if kh.is_available()]
            if not available:
                return None

            # Round robin over available
            idx = self._rr_index.get(provider, 0) % len(available)
            selected = available[idx]
            self._rr_index[provider] = (idx + 1) % len(available)
            selected.last_used = now
            return selected

    def mark_key_success(self, key: str) -> None:
        with self._lock:
            kh = self._find_key_health(key)
            if kh:
                kh.status = KeyStatus.ACTIVE
                kh.cooldown_until = None
                kh.failure_count = 0
                kh.success_count += 1
                kh.last_error = None

    def mark_key_cooldown(self, key: str, cooldown_seconds: float = 60.0, error: str = "") -> None:
        with self._lock:
            kh = self._find_key_health(key)
            if kh:
                kh.status = KeyStatus.COOLDOWN
                kh.cooldown_until = time.time() + cooldown_seconds
                kh.failure_count += 1
                kh.last_error = error[:200]

    def mark_key_invalid(self, key: str, error: str = "") -> None:
        with self._lock:
            kh = self._find_key_health(key)
            if kh:
                kh.status = KeyStatus.INVALID
                kh.cooldown_until = None
                kh.failure_count += 1
                kh.last_error = error[:200]

    def _find_key_health(self, key: str) -> Optional[KeyHealth]:
        for provider, keys in self._keys_by_provider.items():
            for kh in keys:
                if kh.key == key:
                    return kh
        return None

    def get_sanitized_status(self) -> Dict[str, Any]:
        """
        Returns key health metrics without exposing actual keys.
        """
        with self._lock:
            now = time.time()
            result: Dict[str, Any] = {}
            for provider, key_list in self._keys_by_provider.items():
                active = 0
                cooldown = 0
                invalid = 0
                keys_data = []
                for kh in key_list:
                    # check if cooldown expired
                    if kh.status == KeyStatus.COOLDOWN and kh.cooldown_until and now >= kh.cooldown_until:
                        kh.status = KeyStatus.ACTIVE
                        kh.cooldown_until = None

                    if kh.status == KeyStatus.ACTIVE:
                        active += 1
                    elif kh.status == KeyStatus.COOLDOWN:
                        cooldown += 1
                    elif kh.status == KeyStatus.INVALID:
                        invalid += 1
                    keys_data.append(kh.to_dict())

                result[provider] = {
                    "total_keys": len(key_list),
                    "active_keys": active,
                    "cooldown_keys": cooldown,
                    "invalid_keys": invalid,
                    "keys": keys_data,
                }
            return result

# Global singleton key manager
key_manager = MultiKeyManager()
