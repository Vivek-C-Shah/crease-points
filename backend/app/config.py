import os
from dataclasses import dataclass


def _bool(name: str, default: bool) -> bool:
    v = os.getenv(name)
    return default if v is None else v.lower() in ("1", "true", "yes")


@dataclass(frozen=True)
class Settings:
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./crease.db")
    jwt_secret: str = os.getenv("JWT_SECRET", "dev-only-change-me-to-a-long-random-secret")
    jwt_ttl_hours: int = int(os.getenv("JWT_TTL_HOURS", "720"))
    # "dev" logs the code (and returns it when OTP_DEV_ECHO is on); "msg91" sends SMS.
    otp_provider: str = os.getenv("OTP_PROVIDER", "dev")
    otp_dev_echo: bool = _bool("OTP_DEV_ECHO", True)
    otp_ttl_minutes: int = int(os.getenv("OTP_TTL_MINUTES", "10"))
    otp_max_attempts: int = int(os.getenv("OTP_MAX_ATTEMPTS", "5"))
    msg91_auth_key: str = os.getenv("MSG91_AUTH_KEY", "")
    msg91_template_id: str = os.getenv("MSG91_TEMPLATE_ID", "")
    invite_base_url: str = os.getenv("INVITE_BASE_URL", "https://creasepoints.app/invite/")


settings = Settings()
