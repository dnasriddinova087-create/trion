from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    trion_env: str = Field(default="development", alias="TRION_ENV")
    trion_app_name: str = Field(default="TRION API", alias="TRION_APP_NAME")
    trion_secret_key: str = Field(
        default="dev-only-insecure-secret-change-in-production-32chars",
        alias="TRION_SECRET_KEY",
    )
    access_token_expire_minutes: int = Field(
        default=60, alias="TRION_ACCESS_TOKEN_EXPIRE_MINUTES"
    )
    refresh_token_expire_days: int = Field(
        default=14, alias="TRION_REFRESH_TOKEN_EXPIRE_DAYS"
    )
    cors_origins_raw: str = Field(
        default="http://localhost:3000,http://127.0.0.1:3000",
        alias="TRION_CORS_ORIGINS",
    )

    database_url: str = Field(
        default="sqlite+aiosqlite:///./trion_dev.db",
        alias="DATABASE_URL",
    )
    redis_url: str = Field(default="redis://localhost:6379/0", alias="REDIS_URL")

    ai_provider: str = Field(default="mock", alias="AI_PROVIDER")
    openai_api_key: str = Field(default="", alias="OPENAI_API_KEY")
    openai_model: str = Field(default="gpt-4o-mini", alias="OPENAI_MODEL")
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-2.5-flash", alias="GEMINI_MODEL")

    voice_provider: str = Field(default="mock", alias="VOICE_PROVIDER")
    elevenlabs_api_key: str = Field(default="", alias="ELEVENLABS_API_KEY")
    elevenlabs_voice_male: str = Field(default="", alias="ELEVENLABS_VOICE_MALE")
    elevenlabs_voice_female: str = Field(default="", alias="ELEVENLABS_VOICE_FEMALE")

    admin_bootstrap_email: str = Field(default="", alias="ADMIN_BOOTSTRAP_EMAIL")
    admin_bootstrap_password: str = Field(default="", alias="ADMIN_BOOTSTRAP_PASSWORD")

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.cors_origins_raw.split(",") if o.strip()]

    @property
    def effective_ai_mode(self) -> str:
        """Report whether live AI credentials are active or Demo/Mock mode is used."""
        provider = self.ai_provider.lower()
        if provider == "openai" and self.openai_api_key:
            return "openai"
        if provider == "gemini" and self.gemini_api_key:
            return "gemini"
        return "mock"

    @property
    def effective_voice_mode(self) -> str:
        provider = self.voice_provider.lower()
        if provider == "openai" and self.openai_api_key:
            return "openai"
        if provider == "elevenlabs" and self.elevenlabs_api_key:
            return "elevenlabs"
        return "mock"


@lru_cache
def get_settings() -> Settings:
    return Settings()
