import hashlib
import hmac
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import Player, Team, User

bearer = HTTPBearer(auto_error=False)
PHONE_RE = re.compile(r"^\+[1-9]\d{7,14}$")


def normalize_phone(raw: str) -> str:
    """E.164. Bare 10-digit numbers are treated as Indian (+91)."""
    p = re.sub(r"[\s\-()]", "", raw or "")
    if re.fullmatch(r"\d{10}", p):
        p = "+91" + p
    elif re.fullmatch(r"0\d{10}", p):
        p = "+91" + p[1:]
    elif re.fullmatch(r"91\d{10}", p):
        p = "+" + p
    if not PHONE_RE.match(p):
        raise HTTPException(422, "Invalid phone number")
    return p


def hash_code(phone: str, code: str) -> str:
    return hmac.new(settings.jwt_secret.encode(), f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()


def new_token(nbytes: int = 16) -> str:
    return secrets.token_urlsafe(nbytes)


def create_access_token(user_id: uuid.UUID) -> str:
    exp = datetime.now(timezone.utc) + timedelta(hours=settings.jwt_ttl_hours)
    return jwt.encode({"sub": str(user_id), "exp": exp}, settings.jwt_secret, algorithm="HS256")


def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> User:
    if not creds:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in")
    try:
        data = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=["HS256"])
        user = db.get(User, uuid.UUID(data["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        user = None
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
    return user


def membership(db: Session, team_id: uuid.UUID, user: User) -> Player:
    p = db.scalar(select(Player).where(Player.team_id == team_id, Player.user_id == user.id))
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Team not found")
    return p


def require_member(db: Session, team_id: uuid.UUID, user: User) -> tuple[Team, Player]:
    team = db.get(Team, team_id)
    if not team:
        raise HTTPException(404, "Team not found")
    return team, membership(db, team_id, user)


def require_admin(db: Session, team_id: uuid.UUID, user: User) -> tuple[Team, Player]:
    team, me = require_member(db, team_id, user)
    if me.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admins only")
    return team, me
