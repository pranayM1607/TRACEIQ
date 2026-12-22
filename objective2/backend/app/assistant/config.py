import os
from pathlib import Path
from typing import List, Optional

def _load_dotenv_file(filepath: Path, override: bool = False) -> None:
    """Reads key=value pairs from a .env file and sets them in os.environ."""
    if not filepath.is_file():
        return
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip("'\"")
                if k and (override or k not in os.environ):
                    os.environ[k] = v
    except Exception:
        pass

def load_environment() -> None:
    """Searches and loads .env from common locations in order of priority."""
    current_file = Path(__file__).resolve()
    # 1. objective2/backend/.env (Highest priority for backend service)
    backend_env = current_file.parents[2] / ".env"
    _load_dotenv_file(backend_env, override=True)
    
    # 2. Workspace root .env
    root_env = current_file.parents[4] / ".env"
    _load_dotenv_file(root_env, override=False)
    
    # 3. Current working directory .env
    cwd_env = Path.cwd() / ".env"
    _load_dotenv_file(cwd_env, override=False)

# Initial load
load_environment()

class AssistantConfig:
    @staticmethod
    def get_provider() -> str:
        # Default priority: Groq Cloud as Primary AI provider
        return os.getenv("PRIMARY_AI_PROVIDER", os.getenv("AI_PROVIDER", "groq")).strip().lower()

    @staticmethod
    def get_groq_keys() -> List[str]:
        raw = os.getenv("GROQ_API_KEYS", "") or os.getenv("GROQ_API_KEY", "")
        if not raw:
            # Fallback for keys configured with gsk_ under XAI_API_KEY
            xai_raw = os.getenv("XAI_API_KEY", "")
            if xai_raw.startswith("gsk_"):
                raw = xai_raw
        if not raw:
            return []
        keys = [k.strip() for k in raw.split(",") if k.strip()]
        return keys

    @staticmethod
    def get_groq_model() -> str:
        return os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()

    @staticmethod
    def get_xai_keys() -> List[str]:
        raw = os.getenv("XAI_API_KEYS", "") or os.getenv("XAI_API_KEY", "")
        if not raw:
            return []
        keys = [k.strip() for k in raw.split(",") if k.strip()]
        return keys

    @staticmethod
    def get_gemini_keys() -> List[str]:
        raw = os.getenv("GEMINI_API_KEYS", "") or os.getenv("GEMINI_API_KEY", "")
        if not raw:
            return []
        keys = [k.strip() for k in raw.split(",") if k.strip()]
        return keys

    @staticmethod
    def get_openai_keys() -> List[str]:
        raw = os.getenv("OPENAI_API_KEYS", "") or os.getenv("OPENAI_API_KEY", "")
        if not raw:
            return []
        keys = [k.strip() for k in raw.split(",") if k.strip()]
        return keys

    @staticmethod
    def get_xai_model() -> str:
        return os.getenv("XAI_MODEL", os.getenv("GROK_MODEL", "grok-2-latest")).strip()

    @staticmethod
    def get_gemini_model() -> str:
        return os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()

    @staticmethod
    def get_openai_model() -> str:
        return os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()

    @staticmethod
    def get_cooldown_seconds() -> float:
        try:
            return float(os.getenv("COOLDOWN_SECONDS", "60.0"))
        except ValueError:
            return 60.0

    @staticmethod
    def get_max_retries_per_key() -> int:
        try:
            return int(os.getenv("MAX_RETRIES_PER_KEY", "2"))
        except ValueError:
            return 2

    @staticmethod
    def get_timeout_seconds() -> float:
        try:
            return float(os.getenv("REQUEST_TIMEOUT_SECONDS", "35.0"))
        except ValueError:
            return 35.0

    @staticmethod
    def get_admin_token() -> Optional[str]:
        raw = os.getenv("TRACEIQ_ADMIN_TOKEN", "").strip()
        return raw if raw else None

    @staticmethod
    def get_max_pool_per_provider() -> int:
        try:
            return int(os.getenv("MAX_POOL_PER_PROVIDER", "20"))
        except ValueError:
            return 20
