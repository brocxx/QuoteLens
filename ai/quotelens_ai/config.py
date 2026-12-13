"""Environment settings for the AI layer (pydantic-settings)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

AI_DIR = Path(__file__).resolve().parent.parent

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"


class Settings(BaseSettings):
    """All configuration comes from environment variables (or ai/.env)."""

    model_config = SettingsConfigDict(
        env_file=(".env", str(AI_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    ai_mode: Literal["live", "mock"] = "mock"
    gemini_api_key: SecretStr | None = None
    gemini_model: str = DEFAULT_GEMINI_MODEL
    draft_provider: Literal["lyzr", "gemini", "mock"] = "mock"
    lyzr_api_key: SecretStr | None = None
    lyzr_agent_id_draft: str | None = None
    lyzr_agent_id_explain: str | None = None
    lyzr_base_url: str | None = None
    ai_timeout_s: float = 20.0  # drafts, explanations, reply parsing (then fall back)
    ai_extract_timeout_s: float = 60.0  # multimodal extraction reads whole files: give it longer

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.get_secret_value().strip())

    @property
    def lyzr_configured(self) -> bool:
        return bool(
            self.lyzr_api_key
            and self.lyzr_api_key.get_secret_value().strip()
            and self.lyzr_base_url
            and (self.lyzr_agent_id_draft or self.lyzr_agent_id_explain)
        )

    @property
    def live(self) -> bool:
        return self.ai_mode == "live"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Cached settings. Tests call `get_settings.cache_clear()` after changing env vars."""
    return Settings()
