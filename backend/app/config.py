from datetime import date
import json
from pathlib import Path
from typing import Optional

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent
DEFAULT_SQLITE_PATH = BACKEND_DIR / "whyme.db"
DEFAULT_SEED_PATH = PROJECT_ROOT / "data" / "indian_startups_seed.json"
DEFAULT_CV_UPLOAD_DIR = BACKEND_DIR / "uploads" / "private_cvs"
REQUIRED_CORS_ORIGINS = (
    "https://whyme-now-web.vercel.app",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
)


class Settings(BaseSettings):
    """Application settings supporting SQLite locally and PostgreSQL in deployment."""

    model_config = SettingsConfigDict(
        env_file=(str(PROJECT_ROOT / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "WHYME.NOW"
    database_url: str = f"sqlite:///{DEFAULT_SQLITE_PATH.as_posix()}"
    seed_data_path: str = str(DEFAULT_SEED_PATH)
    cv_upload_dir: str = str(DEFAULT_CV_UPLOAD_DIR)
    max_cv_upload_bytes: int = 5 * 1024 * 1024  # 5 MB hard limit
    max_cv_pages: int = 10
    max_cv_extracted_chars: int = 100_000
    allowed_cv_extensions: tuple[str, ...] = (".pdf",)

    # Fixed reference date for reproducible deterministic scoring (ISO YYYY-MM-DD)
    fixed_reference_date: Optional[date] = date(2026, 12, 5)

    # Deployment / public demo safety controls
    # When synthetic_demo_only=True, personal CV uploads, destructive reset/delete endpoints,
    # non-synthetic candidate profiles, and outbound SMTP test sends are disabled.
    synthetic_demo_only: bool = False
    cors_origins: list[str] = list(REQUIRED_CORS_ORIGINS)

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: object) -> list[str]:
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                parsed = json.loads(raw)
                return [str(x).strip() for x in parsed if str(x).strip()]
            return [part.strip() for part in raw.split(",") if part.strip()]
        if isinstance(value, list):
            return [str(x).strip() for x in value if str(x).strip()]
        return ["http://localhost:5173", "http://127.0.0.1:5173"]

    @model_validator(mode="after")
    def _include_required_cors_origins(self) -> "Settings":
        self.cors_origins = list(dict.fromkeys([*self.cors_origins, *REQUIRED_CORS_ORIGINS]))
        return self

    # Candidate test-email OTP security controls
    otp_expiry_seconds: int = 900  # 15 minutes
    otp_max_requests_per_window: int = 3
    otp_rate_limit_window_seconds: int = 900  # 15 minutes
    otp_max_verify_attempts: int = 5

    # Candidate-only test email transport (never sends to founders)
    smtp_host: Optional[str] = None
    smtp_port: int = 587
    smtp_username: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_use_tls: bool = True
    smtp_from_email: Optional[str] = None

    # Optional Truzelo verification API key (server-side only; never exposed to clients)
    truzelo_api_key: Optional[str] = None
    truzelo_base_url: str = "https://truzelo.com"

    # Optional Apollo discovery API (disabled by default; enable only on a paid/API-enabled plan)
    apollo_api_enabled: bool = False
    apollo_api_key: Optional[str] = None
    apollo_base_url: str = "https://api.apollo.io"

    # Candidate-based live startup discovery (Gemini + Tavily; server-side only)
    gemini_api_key: Optional[str] = None
    gemini_base_url: str = "https://generativelanguage.googleapis.com"
    gemini_model: str = "gemini-3.5-flash-lite"
    tavily_api_key: Optional[str] = None
    tavily_base_url: str = "https://api.tavily.com"

    # Cost / rate-limit guardrails for free-tier APIs
    discovery_max_queries: int = 3
    discovery_tavily_max_results_per_query: int = 5
    discovery_max_extract_urls: int = 0
    discovery_max_candidates_to_structure: int = 8
    discovery_cache_ttl_hours: int = 24


settings = Settings()
