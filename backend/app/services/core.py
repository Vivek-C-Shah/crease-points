"""Domain services: rules, scoring, ingest, players, audit."""
from __future__ import annotations

import copy
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from scoring.engine import RuleError, score_match, validate_ruleset

from ..adapters.scorecard import ScorecardPayload, extract, norm, pick_our_team
from ..models import (AuditLog, Invite, ManualEvent, Match, Player, PlayerMatchStats,
                      PointsLedger, Ruleset, Team, User)

DEFAULT_RULES_PATH = Path(__file__).resolve().parents[2] / "scoring" / "rules_default.json"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def audit(db: Session, team_id, actor: User | None, action: str, payload: dict | None = None):
    db.add(AuditLog(team_id=team_id, actor=actor.id if actor else None, action=action,
                    payload=json.loads(json.dumps(payload, default=str)) if payload else None))


# ---------- rules ----------

def default_rules() -> dict:
    return json.loads(DEFAULT_RULES_PATH.read_text())


def active_ruleset(db: Session, team_id) -> Ruleset:
    rs = db.scalar(select(Ruleset).where(Ruleset.team_id == team_id, Ruleset.is_active.is_(True)))
    if not rs:
        raise HTTPException(500, "Team has no active ruleset")
    return rs


def save_ruleset(db: Session, team_id, rules: dict, user: User) -> Ruleset:
    rules = copy.deepcopy(rules)
    try:
        validate_ruleset(rules)
    except RuleError as e:
        raise HTTPException(422, f"Invalid rules: {e}")
    last = db.scalar(select(func.max(Ruleset.version)).where(Ruleset.team_id == team_id)) or 0
    db.execute(update(Ruleset).where(Ruleset.team_id == team_id).values(is_active=False))
    rules["version"] = last + 1
    rs = Ruleset(team_id=team_id, version=last + 1, rules=rules, is_active=True, created_by=user.id)
    db.add(rs)
    db.flush()
    return rs


def manual_rule_ids(rules: dict) -> set[str]:
    return {r["id"] for r in rules["rules"] if r["kind"] == "manual" and r.get("enabled", True)}


# ---------- teams ----------

def create_team(db: Session, user: User, name: str, ch_name: str | None, ch_id: str | None) -> Team:
    team = Team(name=name, cricheroes_team_name=ch_name, cricheroes_team_id=ch_id, created_by=user.id)
    db.add(team)
    db.flush()
    db.add(Player(team_id=team.id, display_name=user.name or user.phone, user_id=user.id,
                  role="admin", joined_at=utcnow()))
    save_ruleset(db, team.id, default_rules(), user)
    audit(db, team.id, user, "team.created", {"name": name})
    return team


# ---------- scoring ----------

def rescore(db: Session, match: Match, use_active: bool = False) -> None:
    if match.status == "published" and match.ruleset_id and not use_active:
        rs = db.get(Ruleset, match.ruleset_id)
    else:
        rs = active_ruleset(db, match.team_id)
        if match.status == "published":
            match.ruleset_id = rs.id
    stats = {str(s.player_id): s.effective for s in
             db.scalars(select(PlayerMatchStats).where(PlayerMatchStats.match_id == match.id))}
    events = [{"player_id": str(e.player_id), "rule_id": e.rule_id, "count": e.count}
              for e in db.scalars(select(ManualEvent).where(ManualEvent.match_id == match.id))]
    for e in events:  # players with only manual events still get scored
        stats.setdefault(e["player_id"], {})
    results = score_match(stats, events, rs.rules)
    db.execute(delete(PointsLedger).where(PointsLedger.match_id == match.id))
    for pid, res in results.items():
        for row in res.rows:
            db.add(PointsLedger(match_id=match.id, player_id=uuid.UUID(pid), ruleset_id=rs.id,
                                rule_id=row.rule_id, label=row.label, units=row.units,
                                points=row.points, source=row.source, category=row.category))
    db.flush()


def rescore_drafts(db: Session, team_id) -> int:
    ms = list(db.scalars(select(Match).where(Match.team_id == team_id, Match.status == "draft")))
    for m in ms:
        rescore(db, m)
    return len(ms)


# ---------- ingest ----------

def find_or_create_player(db: Session, team_id, name: str, ref: str | None, created: list) -> Player:
    q = select(Player).where(Player.team_id == team_id)
    if ref:
        p = db.scalar(q.where(Player.cricheroes_player_id == ref))
        if p:
            return p
    key = norm(name)
    for p in db.scalars(q):
        if norm(p.display_name) == key or key in [norm(a) for a in (p.aliases or [])]:
            if ref and not p.cricheroes_player_id:
                p.cricheroes_player_id = ref
            return p
    p = Player(team_id=team_id, display_name=name, cricheroes_player_id=ref, aliases=[])
    db.add(p)
    db.flush()
    created.append(name)
    return p


def ingest(db: Session, match: Match, team: Team, payload: ScorecardPayload,
           our_team: str | None, user: User) -> dict:
    if match.status == "published":
        raise HTTPException(409, "Match is published. Reopen it to refresh.")
    try:
        ours = pick_our_team(payload, [our_team or "", team.cricheroes_team_name or "", team.name])
    except ValueError as e:
        raise HTTPException(422, str(e))
    ex = extract(payload, ours)
    created: list[str] = []
    seen = set()
    for ep in ex.players:
        p = find_or_create_player(db, team.id, ep.name, ep.player_ref, created)
        seen.add(p.id)
        row = db.get(PlayerMatchStats, (match.id, p.id))
        if row:
            row.stats = ep.stats       # admin overrides are kept
        else:
            db.add(PlayerMatchStats(match_id=match.id, player_id=p.id, stats=ep.stats, overrides={}))
    # Players no longer on the scorecard lose auto stats (keep rows that have overrides).
    for row in db.scalars(select(PlayerMatchStats).where(PlayerMatchStats.match_id == match.id)):
        if row.player_id not in seen:
            if row.overrides:
                row.stats = {}
            else:
                db.delete(row)
    match.raw_scorecard = payload.model_dump()
    match.ingest_warnings = ex.warnings
    match.fetched_at = utcnow()
    match.opponent = match.opponent or ex.opponent
    if payload.match_ref:
        match.cricheroes_match_id = payload.match_ref
    if payload.url:
        match.source_url = payload.url
    db.flush()
    rescore(db, match)
    audit(db, team.id, user, "match.ingested", {"match": match.id, "players": len(ex.players),
                                                 "created": created, "warnings": ex.warnings})
    return {"our_team": ours, "opponent": ex.opponent, "players": len(ex.players),
            "new_players": created, "warnings": ex.warnings}


# ---------- players ----------

def merge_players(db: Session, src: Player, dst: Player) -> None:
    """Move everything from src into dst, then delete src."""
    if src.team_id != dst.team_id or src.id == dst.id:
        raise HTTPException(422, "Can only merge two different players of the same team")
    for row in list(db.scalars(select(PlayerMatchStats).where(PlayerMatchStats.player_id == src.id))):
        existing = db.get(PlayerMatchStats, (row.match_id, dst.id))
        if existing:
            raise HTTPException(409, "Both players have stats in the same match; fix that match first")
        db.add(PlayerMatchStats(match_id=row.match_id, player_id=dst.id, stats=row.stats,
                                overrides=row.overrides, edited_by=row.edited_by))
        db.delete(row)
    db.flush()
    db.execute(update(ManualEvent).where(ManualEvent.player_id == src.id).values(player_id=dst.id))
    db.execute(update(PointsLedger).where(PointsLedger.player_id == src.id).values(player_id=dst.id))
    db.execute(update(Invite).where(Invite.player_id == src.id).values(player_id=dst.id))
    dst.aliases = sorted(set((dst.aliases or []) + [src.display_name] + (src.aliases or [])) - {dst.display_name})
    dst.cricheroes_player_id = dst.cricheroes_player_id or src.cricheroes_player_id
    if src.user_id and not dst.user_id:
        user_id, joined, role = src.user_id, src.joined_at, src.role
        src.user_id = None
        db.flush()  # free the (team_id, user_id) unique slot first
        dst.user_id, dst.joined_at = user_id, joined
        dst.role = "admin" if "admin" in (role, dst.role) else dst.role
    db.delete(src)
    db.flush()


def admin_count(db: Session, team_id) -> int:
    return db.scalar(select(func.count()).select_from(Player)
                     .where(Player.team_id == team_id, Player.role == "admin", Player.user_id.is_not(None)))
