"""Teams, players, invites, rules, leaderboard."""
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..models import Invite, Match, Player, PointsLedger, Ruleset, Team, User
from ..schemas import (InviteCreate, InviteOut, InvitePreview, LeaderRow, MergeIn, MyTeamOut,
                       PlayerCreate, PlayerOut, PlayerUpdate, RulesetOut, RulesIn, TeamCreate,
                       TeamOut, TeamUpdate)
from ..security import current_user, new_token, normalize_phone, require_admin, require_member
from ..services import core

router = APIRouter(tags=["teams"])


def _utc(dt):
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# ---------- teams ----------

@router.post("/teams", response_model=MyTeamOut, status_code=201)
def create_team(body: TeamCreate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    team = core.create_team(db, user, body.name, body.cricheroes_team_name, body.cricheroes_team_id)
    db.commit()
    me = db.scalar(select(Player).where(Player.team_id == team.id, Player.user_id == user.id))
    return MyTeamOut(**TeamOut.model_validate(team).model_dump(), my_role=me.role, my_player_id=me.id)


@router.get("/teams", response_model=list[MyTeamOut])
def my_teams(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(Team, Player).join(Player, Player.team_id == Team.id)
                      .where(Player.user_id == user.id).order_by(Team.name)).all()
    return [MyTeamOut(**TeamOut.model_validate(t).model_dump(), my_role=p.role, my_player_id=p.id)
            for t, p in rows]


@router.get("/teams/{team_id}", response_model=MyTeamOut)
def get_team(team_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    team, me = require_member(db, team_id, user)
    return MyTeamOut(**TeamOut.model_validate(team).model_dump(), my_role=me.role, my_player_id=me.id)


@router.patch("/teams/{team_id}", response_model=TeamOut)
def update_team(team_id: uuid.UUID, body: TeamUpdate, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    team, _ = require_admin(db, team_id, user)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(team, k, v)
    core.audit(db, team.id, user, "team.updated", body.model_dump(exclude_unset=True))
    db.commit()
    return team


@router.post("/teams/{team_id}/leave", status_code=204)
def leave_team(team_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    _, me = require_member(db, team_id, user)
    if me.role == "admin" and core.admin_count(db, team_id) <= 1:
        raise HTTPException(409, "Make someone else admin before leaving")
    me.user_id, me.role, me.joined_at = None, "member", None  # keep player history
    core.audit(db, team_id, user, "member.left", {"player": me.id})
    db.commit()


# ---------- players ----------

@router.get("/teams/{team_id}/players", response_model=list[PlayerOut])
def list_players(team_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    require_member(db, team_id, user)
    return list(db.scalars(select(Player).where(Player.team_id == team_id).order_by(Player.display_name)))


@router.post("/teams/{team_id}/players", response_model=PlayerOut, status_code=201)
def add_player(team_id: uuid.UUID, body: PlayerCreate, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    require_admin(db, team_id, user)
    p = Player(team_id=team_id, display_name=body.display_name,
               cricheroes_player_id=body.cricheroes_player_id, aliases=[])
    db.add(p)
    core.audit(db, team_id, user, "player.added", body.model_dump())
    db.commit()
    return p


def _player(db: Session, player_id: uuid.UUID) -> Player:
    p = db.get(Player, player_id)
    if not p:
        raise HTTPException(404, "Player not found")
    return p


@router.patch("/players/{player_id}", response_model=PlayerOut)
def update_player(player_id: uuid.UUID, body: PlayerUpdate, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    p = _player(db, player_id)
    require_admin(db, p.team_id, user)
    data = body.model_dump(exclude_unset=True)
    if "role" in data:
        if not p.user_id:
            raise HTTPException(422, "Only players who joined the app can be admins")
        if data["role"] == "member" and p.role == "admin" and core.admin_count(db, p.team_id) <= 1:
            raise HTTPException(409, "A team needs at least one admin")
    for k, v in data.items():
        setattr(p, k, v)
    core.audit(db, p.team_id, user, "player.updated", {"player": p.id, **data})
    db.commit()
    return p


@router.post("/teams/{team_id}/players/merge", response_model=PlayerOut)
def merge(team_id: uuid.UUID, body: MergeIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    require_admin(db, team_id, user)
    src, dst = _player(db, body.from_player_id), _player(db, body.into_player_id)
    if src.team_id != team_id or dst.team_id != team_id:
        raise HTTPException(404, "Player not found")
    if src.user_id and dst.user_id:
        raise HTTPException(409, "Both players are app users; cannot merge")
    core.merge_players(db, src, dst)
    core.audit(db, team_id, user, "player.merged", body.model_dump())
    db.commit()
    return dst


@router.post("/players/{player_id}/claim", response_model=PlayerOut)
def claim(player_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """A member says 'this scorecard player is me'. Their own row is merged into it."""
    target = _player(db, player_id)
    _, me = require_member(db, target.team_id, user)
    if target.id == me.id:
        return target
    if target.user_id:
        raise HTTPException(409, "Already claimed by another member")
    core.merge_players(db, me, target)
    core.audit(db, target.team_id, user, "player.claimed", {"player": target.id})
    db.commit()
    return target


@router.get("/players/{player_id}/history")
def player_history(player_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _player(db, player_id)
    require_member(db, p.team_id, user)
    rows = db.execute(select(Match, func.sum(PointsLedger.points))
                      .join(PointsLedger, PointsLedger.match_id == Match.id)
                      .where(PointsLedger.player_id == p.id, Match.status == "published")
                      .group_by(Match.id).order_by(Match.played_at.desc())).all()
    return {"player": PlayerOut.model_validate(p),
            "matches": [{"match_id": m.id, "opponent": m.opponent, "played_at": m.played_at,
                         "season": m.season, "points": pts} for m, pts in rows],
            "total": sum(pts for _, pts in rows)}


# ---------- invites ----------

@router.post("/teams/{team_id}/invites", response_model=InviteOut, status_code=201)
def create_invite(team_id: uuid.UUID, body: InviteCreate, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    team, _ = require_admin(db, team_id, user)
    phone = normalize_phone(body.phone) if body.phone else None
    if body.player_id:
        p = _player(db, body.player_id)
        if p.team_id != team_id or p.user_id:
            raise HTTPException(422, "Invite can only point at an unclaimed player of this team")
    inv = Invite(team_id=team_id, token=new_token(), phone=phone, player_id=body.player_id,
                 created_by=user.id, max_uses=body.max_uses,
                 expires_at=datetime.now(timezone.utc) + timedelta(hours=body.expires_in_hours))
    db.add(inv)
    core.audit(db, team_id, user, "invite.created", {"phone": phone, "max_uses": body.max_uses})
    db.commit()
    link = settings.invite_base_url + inv.token
    msg = f"Join {team.name} on CreasePoints to track your match points: {link}"
    wa = f"https://wa.me/{phone.lstrip('+')}?text={quote(msg)}" if phone else f"https://wa.me/?text={quote(msg)}"
    return InviteOut(token=inv.token, link=link, whatsapp_url=wa, message=msg,
                     expires_at=inv.expires_at, max_uses=inv.max_uses)


def _valid(inv: Invite | None) -> bool:
    return bool(inv and not inv.revoked and inv.uses < inv.max_uses
                and _utc(inv.expires_at) > datetime.now(timezone.utc))


@router.get("/invites/{token}", response_model=InvitePreview)
def preview_invite(token: str, db: Session = Depends(get_db)):
    inv = db.scalar(select(Invite).where(Invite.token == token))
    if not inv:
        raise HTTPException(404, "Invite not found")
    team = db.get(Team, inv.team_id)
    pl = db.get(Player, inv.player_id) if inv.player_id else None
    return InvitePreview(team_id=team.id, team_name=team.name,
                         player_name=pl.display_name if pl else None, valid=_valid(inv))


@router.post("/invites/{token}/accept", response_model=MyTeamOut)
def accept_invite(token: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    inv = db.scalar(select(Invite).where(Invite.token == token).with_for_update())
    if not _valid(inv):
        raise HTTPException(410, "Invite is expired or used up")
    if inv.phone and inv.phone != user.phone:
        raise HTTPException(403, "This invite is for a different phone number")
    team = db.get(Team, inv.team_id)
    me = db.scalar(select(Player).where(Player.team_id == team.id, Player.user_id == user.id))
    if not me:
        target = db.get(Player, inv.player_id) if inv.player_id else None
        if target and not target.user_id:
            target.user_id, target.joined_at = user.id, datetime.now(timezone.utc)
            me = target
        else:
            me = Player(team_id=team.id, display_name=user.name or user.phone, user_id=user.id,
                        aliases=[], joined_at=datetime.now(timezone.utc))
            db.add(me)
        inv.uses += 1
        core.audit(db, team.id, user, "invite.accepted", {"invite": inv.id})
    db.commit()
    return MyTeamOut(**TeamOut.model_validate(team).model_dump(), my_role=me.role, my_player_id=me.id)


@router.delete("/teams/{team_id}/invites/{token}", status_code=204)
def revoke_invite(team_id: uuid.UUID, token: str, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    require_admin(db, team_id, user)
    inv = db.scalar(select(Invite).where(Invite.token == token, Invite.team_id == team_id))
    if not inv:
        raise HTTPException(404, "Invite not found")
    inv.revoked = True
    db.commit()


# ---------- rules ----------

@router.get("/teams/{team_id}/rules", response_model=RulesetOut)
def get_rules(team_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    require_member(db, team_id, user)
    return core.active_ruleset(db, team_id)


@router.get("/teams/{team_id}/rules/versions", response_model=list[RulesetOut])
def rule_versions(team_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    require_member(db, team_id, user)
    return list(db.scalars(select(Ruleset).where(Ruleset.team_id == team_id).order_by(Ruleset.version.desc())))


@router.put("/teams/{team_id}/rules", response_model=RulesetOut)
def put_rules(team_id: uuid.UUID, body: RulesIn, user: User = Depends(current_user),
              db: Session = Depends(get_db)):
    require_admin(db, team_id, user)
    rs = core.save_ruleset(db, team_id, body.rules, user)
    n = core.rescore_drafts(db, team_id)
    core.audit(db, team_id, user, "rules.updated", {"version": rs.version, "drafts_rescored": n})
    db.commit()
    return rs


@router.post("/teams/{team_id}/rules/reset", response_model=RulesetOut)
def reset_rules(team_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    require_admin(db, team_id, user)
    rs = core.save_ruleset(db, team_id, core.default_rules(), user)
    core.rescore_drafts(db, team_id)
    core.audit(db, team_id, user, "rules.reset", {"version": rs.version})
    db.commit()
    return rs


# ---------- leaderboard ----------

@router.get("/teams/{team_id}/leaderboard", response_model=list[LeaderRow])
def leaderboard(team_id: uuid.UUID, season: str | None = None, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    require_member(db, team_id, user)
    q = (select(Player.id, Player.display_name, func.sum(PointsLedger.points),
                func.count(func.distinct(PointsLedger.match_id)))
         .join(PointsLedger, PointsLedger.player_id == Player.id)
         .join(Match, Match.id == PointsLedger.match_id)
         .where(Match.team_id == team_id, Match.status == "published"))
    if season:
        q = q.where(Match.season == season)
    rows = db.execute(q.group_by(Player.id, Player.display_name)).all()
    out = [LeaderRow(player_id=i, display_name=n, points=p or 0, matches=m) for i, n, p, m in rows]
    return sorted(out, key=lambda r: (-r.points, r.display_name.lower()))
