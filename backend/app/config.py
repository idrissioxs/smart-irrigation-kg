"""Application settings loaded from environment variables (.env supported)."""
from __future__ import annotations

import logging
import secrets
from pathlib import Path
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

log = logging.getLogger("sikg.config")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    env: str = "development"  # development | production | test
    app_name: str = "Smart Irrigation KG"

    # Database: SQLite for local/demo, PostgreSQL in production (docker-compose).
    database_url: str = "sqlite:///./sikg.db"

    # Auth
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 12
    cookie_name: str = "sikg_session"
    cookie_secure: bool = False

    cors_origins: str = "http://localhost:3000"

    # Weather: "live" uses Open-Meteo (free, no key). "demo" uses synthetic data.
    weather_timeout_s: float = 8.0
    weather_cache_minutes: int = 30

    # IoT simulator
    simulator_enabled: bool = True
    simulator_interval_s: int = 30
    # 1 real second = N simulated seconds (makes moisture changes visible in a demo)
    simulator_time_scale: float = 120.0

    # Optional LLM for the AI assistant. The assistant works without it.
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-opus-5-5"

    seed_demo: bool = True
    demo_email: str = "demo@smartirrigation.kg"
    demo_password: str = "Demo12345!"

    @field_validator("database_url")
    @classmethod
    def _normalize_pg(cls, v: str) -> str:
        # Accept postgres:// and postgresql:// URLs and use psycopg3 driver.
        if v.startswith("postgres://"):
            v = "postgresql://" + v[len("postgres://"):]
        if v.startswith("postgresql://"):
            v = "postgresql+psycopg://" + v[len("postgresql://"):]
        return v

    @property
    def is_production(self) -> bool:
        return self.env == "production"

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


def _dev_secret(env: str) -> str:
    """Dev/test only: a random secret kept in a local, git-ignored file so sessions survive restarts."""
    if env == "test":
        return secrets.token_urlsafe(48)
    path = Path(__file__).resolve().parent.parent / ".dev_jwt_secret"
    try:
        if path.exists() and len(path.read_text().strip()) >= 32:
            return path.read_text().strip()
        value = secrets.token_urlsafe(48)
        path.write_text(value)
        log.warning("JWT_SECRET not set: generated a dev secret in %s (never use in production)", path.name)
        return value
    except OSError:
        log.warning("JWT_SECRET not set: using a random per-process secret (dev only)")
        return secrets.token_urlsafe(48)


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if not s.jwt_secret:
        if s.is_production:
            raise RuntimeError("JWT_SECRET must be set in production")
        s.jwt_secret = _dev_secret(s.env)
    if s.is_production and s.jwt_secret and len(s.jwt_secret) < 32:
        raise RuntimeError("JWT_SECRET must be at least 32 characters")
    return s
