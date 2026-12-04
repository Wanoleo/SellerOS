import os
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="", extra="ignore")

    app_env: Literal["local", "test", "staging", "production"] = "local"
    allowed_origins: list[str] = ["http://localhost:5173"]
    firebase_project_id: str = "demo-selleros-local"
    firestore_emulator_host: str | None = None
    firebase_auth_emulator_host: str | None = None
    firebase_storage_emulator_host: str | None = None
    llm_mode: Literal["fake", "recorded", "live"] = "fake"
    demo_enabled: bool = False
    chat_simulator_enabled: bool = False
    workflow_simulator_seller_id: str | None = Field(
        default=None, pattern=r"^[A-Za-z0-9_-]{1,128}$"
    )
    chat_simulator_seller_id: str | None = Field(
        default=None, pattern=r"^[A-Za-z0-9_-]{1,128}$"
    )
    privacy_erasure_enabled: bool = False
    ai_enabled: bool = False
    ai_model: Literal["gemini-3.5-flash-lite", "gemini-3.8-flash"] = (
        "gemini-3.5-flash-lite"
    )
    ai_location: Literal["global", "asia-south1"] = "global"
    ai_daily_calls: int = Field(default=30, ge=1, le=100)

    @model_validator(mode="after")
    def validate_environment(self) -> Settings:
        if (
            self.app_env == "production"
            and self.chat_simulator_enabled
            and not self.chat_simulator_seller_id
        ):
            raise ValueError(
                "Production chat simulation requires an explicit demo seller"
            )
        if self.ai_enabled and self.llm_mode != "live":
            raise ValueError("Live AI must be explicitly selected")
        if "*" in self.allowed_origins:
            raise ValueError("Explicit CORS origins are required")
        if self.app_env == "production" and (
            self.firestore_emulator_host
            or self.firebase_auth_emulator_host
            or self.firebase_storage_emulator_host
            or any(
                name in os.environ
                for name in (
                    "FIRESTORE_EMULATOR_HOST",
                    "FIREBASE_AUTH_EMULATOR_HOST",
                    "FIREBASE_STORAGE_EMULATOR_HOST",
                    "STORAGE_EMULATOR_HOST",
                )
            )
            or self.llm_mode != "live"
            or self.demo_enabled
            or self.firebase_project_id.startswith("demo-")
        ):
            raise ValueError("Production cannot use demo, fake, or emulator settings")
        return self
