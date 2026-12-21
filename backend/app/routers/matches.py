import uuid
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from scoring.engine import RAW_FIELDS

from ..db import get_db
from ..models import ManualEvent, Match, Player, PlayerMatchStats, PointsLedger, Ruleset, User
from ..schemas import (EventCreate, EventOut, FieldSheetIn, IngestIn, LedgerRowOut, MatchCreate, MatchDetail,
                       MatchOut, MatchUpdate, PlayerPoints, StatsOverride)
from ..security import current_user, require_admin, require_member
from ..services import core

router = APIRouter(tags=["matches"])
OVERRIDABLE = set(RAW_FIELDS) | {"batted"}


def _match(db: Session, match_id: uuid.UUID) -> Match:
    m = db.get(Match, match_id)
    if not m:
        raise HTTPException(404, "Match not found")
    return m


def _draft(m: Match):
    if m.status != "draft":
        raise HTTPException(409, "Match is published. Reopen it first.")


@router.post("/teams/{team_id}/matches", response_model=MatchOut, status_code=201)
def create_match(team_id: uuid.UUID, body: MatchCreate, user: User = Depends(current_user),
                 db: Session = Depends(get_db)):
    require_admin(db, team_id, user)
    if body.cricheroes_match_id and db.scalar(select(Match).where(
            Match.team_id == team_id, Match.cricheroes_match_id == body.cricheroes_match_id)):
        raise HTTPException(409, "This CricHeroes match is already added")
    m = Match(team_id=team_id, ingest_warnings=[], **body.model_dump())
    db.add(m)
    core.audit(db, team_id, user, "match.created", body.model_dump())
    db.commit()
    return m


@router.get("/teams/{team_id}/matches", response_model=list[MatchOut])
def list_matches(team_id: uuid.UUID, season: str | None = None, user: User = Depends(current_user),
                 db: Session = Depends(get_db)):
    require_member(db, team_id, user)
    q = select(Match).where(Match.team_id == team_id)
    if season:
        q = q.where(Match.season == season)
    return list(db.scalars(q.order_by(Match.played_at.desc().nulls_last(), Match.created_at.desc())))


@router.patch("/matches/{match_id}", response_model=MatchOut)
def update_match(match_id: uuid.UUID, body: MatchUpdate, user: User = Depends(current_user),
                 db: Session = Depends(get_db)):
    m = _match(db, match_id)
    require_admin(db, m.team_id, user)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(m, k, v)
    db.commit()
    return m


@router.delete("/matches/{match_id}", status_code=204)
def delete_match(match_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    m = _match(db, match_id)
    require_admin(db, m.team_id, user)
    _draft(m)
    core.audit(db, m.team_id, user, "match.deleted", {"match": m.id, "opponent": m.opponent})
    for model in (PointsLedger, ManualEvent, PlayerMatchStats):
        for row in db.scalars(select(model).where(model.match_id == m.id)):
            db.delete(row)
    db.delete(m)
    db.commit()


@router.get("/matches/{match_id}", response_model=MatchDetail)
def match_detail(match_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    m = _match(db, match_id)
    require_member(db, m.team_id, user)
    rows = defaultdict(list)
    for r in db.scalars(select(PointsLedger).where(PointsLedger.match_id == m.id).order_by(PointsLedger.id)):
        rows[r.player_id].append(r)
    pms = {s.player_id: s for s in db.scalars(select(PlayerMatchStats).where(PlayerMatchStats.match_id == m.id))}
    stats = {pid: s.effective for pid, s in pms.items()}
    ids = set(rows) | set(stats)
    players = {p.id: p for p in db.scalars(select(Player).where(Player.id.in_(ids)))} if ids else {}
    out = [PlayerPoints(player_id=pid, display_name=players[pid].display_name,
                        total=sum(r.points for r in rows.get(pid, [])),
                        rows=[LedgerRowOut.model_validate(r) for r in rows.get(pid, [])],
                        stats=stats.get(pid, {}),
                        overrides=(pms[pid].overrides or {}) if pid in pms else {}) for pid in ids if pid in players]
    out.sort(key=lambda p: (-p.total, p.display_name.lower()))
    rs = db.get(Ruleset, m.ruleset_id) if m.status == "published" and m.ruleset_id \
        else core.active_ruleset(db, m.team_id)
    manual = [{"id": r["id"], "label": r["label"], "points": r["points"]}
              for r in rs.rules["rules"] if r["kind"] == "manual" and r.get("enabled", True)]
    events = list(db.scalars(select(ManualEvent).where(ManualEvent.match_id == m.id)
                             .order_by(ManualEvent.created_at)))
    return MatchDetail(match=MatchOut.model_validate(m), players=out,
                       events=[EventOut.model_validate(e) for e in events], manual_rules=manual)


@router.post("/matches/{match_id}/ingest")
def ingest(match_id: uuid.UUID, body: IngestIn, user: User = Depends(current_user),
           db: Session = Depends(get_db)):
    """Refresh: send the scorecard extracted on the phone (or typed manually)."""
    m = _match(db, match_id)
    team, _ = require_admin(db, m.team_id, user)
    res = core.ingest(db, m, team, body.payload, body.our_team, user)
    db.commit()
    return res


@router.put("/matches/{match_id}/stats/{player_id}")
def override_stats(match_id: uuid.UUID, player_id: uuid.UUID, body: StatsOverride,
                   user: User = Depends(current_user), db: Session = Depends(get_db)):
    m = _match(db, match_id)
    require_admin(db, m.team_id, user)
    _draft(m)
    p = db.get(Player, player_id)
    if not p or p.team_id != m.team_id:
        raise HTTPException(404, "Player not found")
    bad = set(body.overrides) - OVERRIDABLE
    if bad:
        raise HTTPException(422, f"Unknown stat fields: {sorted(bad)}")
    row = db.get(PlayerMatchStats, (m.id, p.id))
    if not row:
        row = PlayerMatchStats(match_id=m.id, player_id=p.id, stats={}, overrides={})
        db.add(row)
    row.overrides = dict(body.overrides)  # replaces previous overrides; send {} to clear
    row.edited_by = user.id
    db.flush()
    core.rescore(db, m)
    core.audit(db, m.team_id, user, "stats.overridden", {"match": m.id, "player": p.id, **body.overrides})
    db.commit()
    return {"player_id": p.id, "stats": row.effective}


@router.post("/matches/{match_id}/events", response_model=EventOut, status_code=201)
def add_event(match_id: uuid.UUID, body: EventCreate, user: User = Depends(current_user),
              db: Session = Depends(get_db)):
    m = _match(db, match_id)
    require_admin(db, m.team_id, user)
    _draft(m)
    p = db.get(Player, body.player_id)
    if not p or p.team_id != m.team_id:
        raise HTTPException(404, "Player not found")
    if body.rule_id not in core.manual_rule_ids(core.active_ruleset(db, m.team_id).rules):
        raise HTTPException(422, f"'{body.rule_id}' is not an enabled manual rule")
    e = ManualEvent(match_id=m.id, created_by=user.id, **body.model_dump())
    db.add(e)
    db.flush()
    core.rescore(db, m)
    core.audit(db, m.team_id, user, "event.added", {"match": m.id, **body.model_dump()})
    db.commit()
    return e


@router.delete("/matches/{match_id}/events/{event_id}", status_code=204)
def delete_event(match_id: uuid.UUID, event_id: uuid.UUID, user: User = Depends(current_user),
                 db: Session = Depends(get_db)):
    m = _match(db, match_id)
    require_admin(db, m.team_id, user)
    _draft(m)
    e = db.get(ManualEvent, event_id)
    if not e or e.match_id != m.id:
        raise HTTPException(404, "Event not found")
    db.delete(e)
    db.flush()
    core.rescore(db, m)
    core.audit(db, m.team_id, user, "event.deleted", {"match": m.id, "event": event_id, "rule": e.rule_id})
    db.commit()


@router.post("/matches/{match_id}/publish", response_model=MatchOut)
def publish(match_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    m = _match(db, match_id)
    require_admin(db, m.team_id, user)
    _draft(m)
    core.rescore(db, m)
    m.status, m.ruleset_id = "published", core.active_ruleset(db, m.team_id).id
    m.published_at, m.published_by = core.utcnow(), user.id
    core.audit(db, m.team_id, user, "match.published", {"match": m.id})
    db.commit()
    return m


@router.post("/matches/{match_id}/reopen", response_model=MatchOut)
def reopen(match_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    m = _match(db, match_id)
    require_admin(db, m.team_id, user)
    m.status, m.published_at, m.published_by = "draft", None, None
    core.rescore(db, m)  # drafts always use the active rules
    core.audit(db, m.team_id, user, "match.reopened", {"match": m.id})
    db.commit()
    return m


@router.post("/matches/{match_id}/rescore", response_model=MatchOut)
def rescore(match_id: uuid.UUID, use_active_rules: bool = False, user: User = Depends(current_user),
            db: Session = Depends(get_db)):
    m = _match(db, match_id)
    require_admin(db, m.team_id, user)
    core.rescore(db, m, use_active=use_active_rules)
    core.audit(db, m.team_id, user, "match.rescored", {"match": m.id, "use_active": use_active_rules})
    db.commit()
    return m


# ---------- field sheet: quick manual entry after the scorecard is in ----------

def _sheet(db: Session, m: Match) -> dict:
    rs = db.get(Ruleset, m.ruleset_id) if m.status == "published" and m.ruleset_id \
        else core.active_ruleset(db, m.team_id)
    rules = [{"id": r["id"], "label": r["label"], "points": r["points"]}
             for r in rs.rules["rules"] if r["kind"] == "manual" and r.get("enabled", True)]
    played = {s.player_id for s in db.scalars(select(PlayerMatchStats).where(PlayerMatchStats.match_id == m.id))}
    counts: dict = defaultdict(lambda: defaultdict(int))
    for e in db.scalars(select(ManualEvent).where(ManualEvent.match_id == m.id)):
        counts[e.player_id][e.rule_id] += e.count
    squad = list(db.scalars(select(Player).where(Player.team_id == m.team_id)))
    squad.sort(key=lambda p: (p.id not in played, p.display_name.lower()))
    return {"match_id": m.id, "status": m.status, "rules": rules,
            "players": [{"player_id": p.id, "display_name": p.display_name, "played": p.id in played,
                         "counts": {r["id"]: counts[p.id].get(r["id"], 0) for r in rules}} for p in squad]}


@router.get("/matches/{match_id}/field-sheet")
def get_field_sheet(match_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Grid for the match page: squad (players in the match first) x manual rules, with current counts."""
    m = _match(db, match_id)
    require_member(db, m.team_id, user)
    return _sheet(db, m)


@router.put("/matches/{match_id}/field-sheet")
def put_field_sheet(match_id: uuid.UUID, body: FieldSheetIn, user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    """Save the whole grid at once. Counts are absolute: 2 means 2, 0 clears."""
    m = _match(db, match_id)
    require_admin(db, m.team_id, user)
    _draft(m)
    allowed = core.manual_rule_ids(core.active_ruleset(db, m.team_id).rules)
    team_players = {p.id for p in db.scalars(select(Player).where(Player.team_id == m.team_id))}
    for pid, rules in body.counts.items():
        if pid not in team_players:
            raise HTTPException(404, f"Player {pid} not in this team")
        for rid, n in rules.items():
            if rid not in allowed:
                raise HTTPException(422, f"'{rid}' is not an enabled manual rule")
            if not 0 <= n <= 20:
                raise HTTPException(422, "Counts must be between 0 and 20")
    for pid, rules in body.counts.items():
        for rid, n in rules.items():
            for e in db.scalars(select(ManualEvent).where(ManualEvent.match_id == m.id,
                                                          ManualEvent.player_id == pid, ManualEvent.rule_id == rid)):
                db.delete(e)
            if n:
                db.add(ManualEvent(match_id=m.id, player_id=pid, rule_id=rid, count=n, created_by=user.id))
    db.flush()
    core.rescore(db, m)
    core.audit(db, m.team_id, user, "field_sheet.saved", {"match": m.id, "counts": {str(k): v for k, v in body.counts.items()}})
    db.commit()
    return _sheet(db, m)
