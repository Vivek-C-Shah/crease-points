"""Phone OTP. Providers: dev (log / echo the code) and msg91 (SMS)."""
import logging
import secrets
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..config import settings
from ..models import OtpCode
from ..security import hash_code

log = logging.getLogger("crease.otp")


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def send_sms(phone: str, code: str) -> None:
    if settings.otp_provider == "dev":
        log.warning("DEV OTP for %s: %s", phone, code)
        return
    if settings.otp_provider == "msg91":
        r = httpx.post(
            "https://control.msg91.com/api/v5/otp",
            params={"template_id": settings.msg91_template_id, "mobile": phone.lstrip("+"), "otp": code},
            headers={"authkey": settings.msg91_auth_key},
            timeout=10,
        )
        r.raise_for_status()
        return
    raise RuntimeError(f"Unknown OTP_PROVIDER {settings.otp_provider}")


MAX_SENDS_PER_HOUR = 5


def start(db: Session, phone: str) -> str:
    since = datetime.now(timezone.utc) - timedelta(hours=1) + timedelta(minutes=settings.otp_ttl_minutes)
    recent = db.scalar(select(func.count()).select_from(OtpCode)
                       .where(OtpCode.phone == phone, OtpCode.expires_at > since))
    if recent >= MAX_SENDS_PER_HOUR:
        raise HTTPException(429, "Too many codes requested, try again later")
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.execute(update(OtpCode).where(OtpCode.phone == phone, OtpCode.used.is_(False)).values(used=True))
    db.add(OtpCode(phone=phone, code_hash=hash_code(phone, code),
                   expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.otp_ttl_minutes)))
    db.commit()
    send_sms(phone, code)
    return code


def verify(db: Session, phone: str, code: str) -> None:
    otp = db.scalar(select(OtpCode).where(OtpCode.phone == phone, OtpCode.used.is_(False))
                    .order_by(OtpCode.id.desc()))
    if not otp or _as_utc(otp.expires_at) < datetime.now(timezone.utc):
        raise HTTPException(400, "Code expired, request a new one")
    if otp.attempts >= settings.otp_max_attempts:
        raise HTTPException(429, "Too many attempts, request a new code")
    otp.attempts += 1
    if otp.code_hash != hash_code(phone, code):
        db.commit()
        raise HTTPException(400, "Wrong code")
    otp.used = True
    db.commit()
