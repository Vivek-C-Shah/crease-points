"""Team dashboard: top 3, points split, highlights and match trend for any period."""
import uuid
from calendar import monthrange
from collections import defaultdict
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Match, Player, PlayerMatchStats, PointsLedger, User
from ..security import current_user, require_member

router = APIRouter(tags=["dashboard"])
CATS = ("batting", "bowling", "fielding", "other")


def match_date(m: Match) -> date:
    return m.played_at or m.created_at.date()


def resolve_period(month: str | None, from_date: date | None, to_date: date | None):
    if month:
        try:
            y, mo = map(int, month.split("-"))
            return date(y, mo, 1), date(y, mo, monthrange(y, mo)[1])
        except ValueError:
            raise HTTPException(422, "month must look like 2026-12")
    if from_date and to_date and from_date > to_date:
        raise HTTPException(422, "from_date is after to_date")
    return from_date, to_date


def ranked(rows: list[dict], key: str = "points") -> list[dict]:
    """Competition ranking: 1, 1, 3."""
    rows.sort(key=lambda r: (-r[key], r["display_name"].lower()))
    for i, r in enumerate(rows):
        r["rank"] = rows[i - 1]["rank"] if i and rows[i - 1][key] == r[key] else i + 1
    return rows


def leader(values: dict, names: dict, label: str):
    vals = {k: v for k, v in values.items() if v > 0}
    if not vals:
        return None
    top = max(vals.values())
    ids = sorted((k for k, v in vals.items() if v == top), key=lambda k: names[k].lower())
    return {"label": label, "value": top, "players": [{"player_id": i, "display_name": names[i]} for i in ids]}


@router.get("/teams/{team_id}/dashboard")
def dashboard(
    team_id: uuid.UUID,
    month: str | None = Query(None, description="YYYY-MM, overrides from/to"),
    from_date: date | None = None,
    to_date: date | None = None,
    season: str | None = None,
    include_drafts: bool = False,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    require_member(db, team_id, user)
    start, end = resolve_period(month, from_date, to_date)

    all_matches = list(db.scalars(select(Match).where(Match.team_id == team_id)))
    counted = [m for m in all_matches if include_drafts or m.status == "published"]
    months = sorted({match_date(m).strftime("%Y-%m") for m in counted}, reverse=True)
    matches = [m for m in counted
               if (not season or m.season == season)
               and (not start or match_date(m) >= start) and (not end or match_date(m) <= end)]
    matches.sort(key=match_date)
    ids = [m.id for m in matches]
    period = {"from": start, "to": end, "month": month, "season": season, "include_drafts": include_drafts}
    if not ids:
        return {"period": period, "months": months, "summary": {"matches": 0}, "top3": [],
                "leaderboard": [], "by_category": {c: 0 for c in CATS}, "by_rule": [],
                "highlights": {}, "matches": []}

    ledger = list(db.scalars(select(PointsLedger).where(PointsLedger.match_id.in_(ids))))
    stats = list(db.scalars(select(PlayerMatchStats).where(PlayerMatchStats.match_id.in_(ids))))
    pids = {r.player_id for r in ledger} | {s.player_id for s in stats}
    names = {p.id: p.display_name for p in db.scalars(select(Player).where(Player.id.in_(pids)))}

    # Per player
    P = defaultdict(lambda: {"points": 0.0, "bonus": 0.0, "penalties": 0.0, "matches": set(),
                             "by_category": {c: 0.0 for c in CATS}, "per_match": defaultdict(float)})
    by_cat = {c: 0.0 for c in CATS}
    by_rule = {}
    per_match_total = defaultdict(float)
    for r in ledger:
        p = P[r.player_id]
        p["points"] += r.points
        p["bonus" if r.points >= 0 else "penalties"] += r.points
        p["by_category"][r.category] = p["by_category"].get(r.category, 0) + r.points
        p["matches"].add(r.match_id)
        p["per_match"][r.match_id] += r.points
        by_cat[r.category] = by_cat.get(r.category, 0) + r.points
        per_match_total[r.match_id] += r.points
        br = by_rule.setdefault(r.rule_id, {"rule_id": r.rule_id, "label": r.label, "category": r.category,
                                            "points": 0.0, "units": 0.0, "players": set()})
        br["points"] += r.points
        br["units"] += r.units
        br["players"].add(r.player_id)
    for s in stats:  # appeared but scored nothing still counts as a match played
        P[s.player_id]["matches"].add(s.match_id)

    mobj = {m.id: m for m in matches}
    board = []
    for pid, p in P.items():
        best = max(p["per_match"].items(), key=lambda kv: kv[1], default=None)
        n = len(p["matches"])
        board.append({
            "player_id": pid, "display_name": names.get(pid, "?"),
            "points": p["points"], "matches": n, "avg": round(p["points"] / n, 2) if n else 0,
            "bonus": p["bonus"], "penalties": p["penalties"], "by_category": p["by_category"],
            "best_match": {"match_id": best[0], "opponent": mobj[best[0]].opponent,
                           "date": match_date(mobj[best[0]]), "points": best[1]} if best else None,
        })
    ranked(board)

    # Highlights from stats and ledger
    tot = defaultdict(lambda: defaultdict(float))
    for s in stats:
        e = s.effective
        for k in ("runs", "wickets", "catches", "maidens", "sixes"):
            tot[k][s.player_id] += e.get(k, 0) or 0
    for r in ledger:
        if r.rule_id == "manual_dropped_catch":
            tot["dropped"][r.player_id] += r.units
        elif r.rule_id == "manual_misfield_boundary":
            tot["misfields"][r.player_id] += r.units
        elif r.rule_id == "manual_brilliant_catch":
            tot["brilliant"][r.player_id] += r.units
        if r.points < 0:
            tot["penalty_points"][r.player_id] += -r.points
    best_single = max(((pid, mid, v) for pid, p in P.items() for mid, v in p["per_match"].items()),
                      key=lambda x: x[2], default=None)
    highlights = {k: leader(tot[k], names, label) for k, label in [
        ("runs", "Most runs"), ("wickets", "Most wickets"), ("catches", "Most catches"),
        ("maidens", "Most maidens"), ("sixes", "Most sixes"), ("brilliant", "Most brilliant catches"),
        ("dropped", "Most dropped catches"), ("misfields", "Most misfields"),
        ("penalty_points", "Most penalty points")]}
    highlights = {k: v for k, v in highlights.items() if v}
    if best_single:
        pid, mid, v = best_single
        highlights["best_single_match"] = {"label": "Best single match", "value": v,
                                           "players": [{"player_id": pid, "display_name": names[pid]}],
                                           "match_id": mid, "opponent": mobj[mid].opponent}

    match_rows = []
    for m in matches:
        scores = [(pid, p["per_match"][m.id]) for pid, p in P.items() if m.id in p["per_match"]]
        mvp = max(scores, key=lambda x: x[1], default=None)
        match_rows.append({"match_id": m.id, "date": match_date(m), "opponent": m.opponent, "status": m.status,
                           "team_points": per_match_total[m.id],
                           "mvp": {"player_id": mvp[0], "display_name": names[mvp[0]], "points": mvp[1]} if mvp else None})

    total = sum(r.points for r in ledger)
    return {
        "period": period,
        "months": months,
        "summary": {"matches": len(matches), "players": len(board), "total_points": total,
                    "bonus_points": sum(r.points for r in ledger if r.points > 0),
                    "penalty_points": sum(r.points for r in ledger if r.points < 0),
                    "avg_team_points_per_match": round(total / len(matches), 2)},
        "top3": [r for r in board if r["rank"] <= 3],
        "leaderboard": board,
        "by_category": by_cat,
        "by_rule": sorted(({**v, "players": len(v["players"])} for v in by_rule.values()),
                          key=lambda v: -abs(v["points"])),
        "highlights": highlights,
        "matches": match_rows,
    }
