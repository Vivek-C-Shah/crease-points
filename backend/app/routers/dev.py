"""Scorecard page capture, for calibrating the extractor on real CricHeroes pages.

Off unless CAPTURE_DIR is set. The app's Refresh screen can send the rendered page
HTML (plus what the extractor made of it) here; files land in CAPTURE_DIR so they
can become fixtures in mobile/fixtures/. Admins only. Never enable in production.
"""
import json
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Match, User
from ..security import current_user, require_admin

router = APIRouter(tags=["dev"])
MAX_HTML = 15 * 1024 * 1024


class CaptureIn(BaseModel):
    url: str | None = Field(default=None, max_length=2000)
    title: str | None = Field(default=None, max_length=500)
    html: str = Field(max_length=MAX_HTML)
    extracted: dict | None = None


def capture_dir() -> Path | None:
    d = os.getenv("CAPTURE_DIR")
    return Path(d) if d else None


@router.post("/matches/{match_id}/capture", status_code=201)
def capture(match_id: uuid.UUID, body: CaptureIn, user: User = Depends(current_user),
            db: Session = Depends(get_db)):
    root = capture_dir()
    if root is None:
        raise HTTPException(404, "Capture is off (set CAPTURE_DIR on the server)")
    m = db.get(Match, match_id)
    if m is None:
        raise HTTPException(404, "Match not found")
    require_admin(db, m.team_id, user)
    root.mkdir(parents=True, exist_ok=True)
    ref = re.sub(r"[^\w-]", "", m.cricheroes_match_id or "") or str(m.id)[:8]
    stem = f"{ref}-{datetime.now(timezone.utc):%Y%m%dT%H%M%S}"
    (root / f"{stem}.html").write_text(body.html, encoding="utf-8")
    (root / f"{stem}.json").write_text(json.dumps(
        {"url": body.url, "title": body.title, "extracted": body.extracted}, indent=1), encoding="utf-8")
    return {"saved": stem}
