from abc import ABC, abstractmethod
from typing import List, Dict, Any, AsyncIterator, Optional

class ProviderError(Exception):
    def __init__(self, message: str, status_code: Optional[int] = None, retry_after: Optional[float] = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.retry_after = retry_after

class RateLimitError(ProviderError):
    """Raised when HTTP 429 or quota exceeded is received."""
    pass

class AuthError(ProviderError):
    """Raised on HTTP 401/403 invalid key or unauthorized access."""
    pass

class ServerTemporaryError(ProviderError):
    """Raised on HTTP 500/502/503/504 temporary server failures."""
    pass

class ProviderTimeoutError(ProviderError):
    """Raised on connection timeout or read timeout."""
    pass

class BaseAIProvider(ABC):
    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Name of the provider, e.g. 'gemini', 'openai'."""
        pass

    @abstractmethod
    async def generate_complete(
        self,
        key: str,
        prompt: str,
        system_instruction: str,
        history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.2,
    ) -> str:
        """Generate a complete non-streaming completion."""
        pass

    @abstractmethod
    async def generate_stream(
        self,
        key: str,
        prompt: str,
        system_instruction: str,
        history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.2,
    ) -> AsyncIterator[str]:
        """Generate a streaming completion, yielding text chunks."""
        pass
