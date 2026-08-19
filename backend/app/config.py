"""Runtime configuration, read once from the environment."""

from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "postgresql://paise:paise@localhost:5433/paise"

    # Comma-separated so a single env var works on every host we might deploy to.
    cors_origins: str = "http://localhost:3000"

    # Single-user app (see ASSUMPTIONS.md). The demo user is seeded with id 1;
    # every query is still scoped by user_id so multi-user is a login away.
    demo_user_email: str = "demo@paise.app"

    # Guardrail: the table endpoint must never be talked into returning 10k rows.
    max_page_size: int = 200

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
