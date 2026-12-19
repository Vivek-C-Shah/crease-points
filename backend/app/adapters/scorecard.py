"""Scorecard payload -> per-player stats for OUR team.

Why a payload instead of server-side fetching: CricHeroes sits behind Cloudflare
and blocks non-browser / datacenter traffic. The app loads the scorecard page in a
WebView on the admin's phone, runs mobile/scorecard-extractor.js, and POSTs the
result here. Admins can also type the same payload by hand (manual entry).

Payload (see ScorecardPayload):
{
  "source": "cricheroes", "match_ref": "123", "url": "...",
  "innings": [{
    "batting_team": "Team A", "bowling_team": "Team B",
    "batting": [{"name", "player_ref"?, "dismissal", "runs", "balls", "fours", "sixes"}],
    "bowling": [{"name", "player_ref"?, "overs": "3.2", "maidens", "runs", "wickets", "wides", "no_balls"}],
    "did_not_bat": ["name", ...]
  }]
}
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from pydantic import BaseModel, Field, field_validator


# ---------- payload ----------

class BatRow(BaseModel):
    name: str
    player_ref: str | None = None
    dismissal: str = ""
    runs: int = 0
    balls: int = 0
    fours: int = 0
    sixes: int = 0


class BowlRow(BaseModel):
    name: str
    player_ref: str | None = None
    overs: str = "0"          # cricket notation, "3.2" = 3 overs 2 balls
    maidens: int = 0
    runs: int = 0
    wickets: int = 0
    wides: int = 0
    no_balls: int = 0

    @field_validator("overs", mode="before")
    @classmethod
    def _str(cls, v):
        return str(v)


class Innings(BaseModel):
    batting_team: str
    bowling_team: str
    batting: list[BatRow] = Field(default_factory=list)
    bowling: list[BowlRow] = Field(default_factory=list)
    did_not_bat: list[str] = Field(default_factory=list)


class ScorecardPayload(BaseModel):
    source: str = "manual"
    match_ref: str | None = None
    url: str | None = None
    innings: list[Innings]


# ---------- helpers ----------

def overs_to_balls(overs: str) -> int:
    s = str(overs).strip() or "0"
    if "." in s:
        o, b = s.split(".", 1)
        b = int(b or 0)
        if b > 5:
            raise ValueError(f"bad overs value {overs!r}")
        return int(o or 0) * 6 + b
    return int(float(s)) * 6


def clean_name(n: str) -> str:
    n = re.sub(r"[†*]|\(c\)|\(wk\)|\(c & wk\)", "", n, flags=re.I)
    n = re.sub(r"^\s*sub\s*\(?|\)\s*$", "", n.strip(), flags=re.I)
    return re.sub(r"\s+", " ", n).strip(" ()")


def norm(n: str) -> str:
    return clean_name(n).lower()


@dataclass
class Dismissal:
    kind: str                     # caught, caught_and_bowled, stumped, run_out, bowled, lbw, other, not_out
    fielders: list[str] = field(default_factory=list)


_SPLIT = re.compile(r"\s*(?:/|,|&(?!\s*b\b)|\band\b(?!\s*b\b))\s*", re.I)


def parse_dismissal(text: str, bowler_hint: str | None = None) -> Dismissal:
    t = re.sub(r"\s+", " ", (text or "").strip())
    low = t.lower()
    if not t or low in ("not out", "batting", "dnb", "did not bat", "retired hurt", "retired out", "absent"):
        return Dismissal("not_out")
    m = re.match(r"^c\s*(?:&|and)\s*b\s+(.+)$", t, re.I)
    if m:
        return Dismissal("caught_and_bowled", [clean_name(m.group(1))])
    m = re.match(r"^c\s+(.+?)\s+b\s+.+$", t, re.I)
    if m:
        return Dismissal("caught", [clean_name(m.group(1))])
    m = re.match(r"^st\s+(.+?)\s+b\s+.+$", t, re.I)
    if m:
        return Dismissal("stumped", [clean_name(m.group(1))])
    m = re.match(r"^run\s*out\s*\(?(.*?)\)?$", t, re.I)
    if m:
        names = [clean_name(x) for x in _SPLIT.split(m.group(1)) if clean_name(x)]
        return Dismissal("run_out", names)
    if re.match(r"^lbw\b", t, re.I):
        return Dismissal("lbw")
    if re.match(r"^b\s+", t, re.I):
        return Dismissal("bowled")
    return Dismissal("other")


# ---------- result ----------

@dataclass
class ExtractedPlayer:
    name: str
    player_ref: str | None
    stats: dict


@dataclass
class Extracted:
    our_team: str
    opponent: str
    players: list[ExtractedPlayer]
    warnings: list[str]


def _zero() -> dict:
    return {k: 0 for k in ("runs", "balls_faced", "fours", "sixes", "balls_bowled", "runs_conceded",
                           "wickets", "maidens", "wides", "no_balls", "catches", "stumpings",
                           "run_outs", "joint_run_outs")} | {"batted": False}


def _team_names(p: ScorecardPayload) -> list[str]:
    names = []
    for inn in p.innings:
        for n in (inn.batting_team, inn.bowling_team):
            if n and n not in names:
                names.append(n)
    return names


def pick_our_team(p: ScorecardPayload, candidates: list[str]) -> str:
    teams = _team_names(p)
    want = [c.strip().lower() for c in candidates if c]
    for t in teams:
        if t.strip().lower() in want:
            return t
    for t in teams:  # loose contains match, e.g. "Spartans XI" vs "Spartans"
        if any(w and (w in t.lower() or t.lower() in w) for w in want):
            return t
    raise ValueError(f"Could not find our team in scorecard. Teams found: {teams}")


def extract(p: ScorecardPayload, our_team: str) -> Extracted:
    warnings: list[str] = []
    teams = _team_names(p)
    opponent = next((t for t in teams if t != our_team), "")
    players: dict[str, ExtractedPlayer] = {}

    def get(name: str, ref: str | None = None) -> ExtractedPlayer:
        key = norm(name)
        if key not in players:
            players[key] = ExtractedPlayer(clean_name(name), ref, _zero())
        elif ref and not players[key].player_ref:
            players[key].player_ref = ref
        return players[key]

    # Pass 1: our batting and bowling rows (full names live here).
    for inn in p.innings:
        if inn.batting_team == our_team:
            for r in inn.batting:
                pl = get(r.name, r.player_ref)
                pl.stats.update(runs=pl.stats["runs"] + r.runs, balls_faced=pl.stats["balls_faced"] + r.balls,
                                fours=pl.stats["fours"] + r.fours, sixes=pl.stats["sixes"] + r.sixes)
                pl.stats["batted"] = True
            for n in inn.did_not_bat:
                get(n)
        elif inn.bowling_team == our_team:
            for r in inn.bowling:
                pl = get(r.name, r.player_ref)
                try:
                    balls = overs_to_balls(r.overs)
                except ValueError as e:
                    warnings.append(str(e))
                    balls = 0
                s = pl.stats
                s.update(balls_bowled=s["balls_bowled"] + balls, runs_conceded=s["runs_conceded"] + r.runs,
                         wickets=s["wickets"] + r.wickets, maidens=s["maidens"] + r.maidens,
                         wides=s["wides"] + r.wides, no_balls=s["no_balls"] + r.no_balls)

    # Pass 2: fielding credits from opponent dismissals.
    for inn in p.innings:
        if inn.bowling_team != our_team:
            continue
        for r in inn.batting:
            d = parse_dismissal(r.dismissal)
            if d.kind in ("caught", "caught_and_bowled", "stumped"):
                f = resolve_name(d.fielders[0], players)
                if not f:
                    warnings.append(f"Catch/stumping by '{d.fielders[0]}' ({r.dismissal}): "
                                    f"{unmatched_reason(d.fielders[0], players)}. Add it by hand.")
                    continue
                f.stats["stumpings" if d.kind == "stumped" else "catches"] += 1
            elif d.kind == "run_out":
                if not d.fielders:
                    warnings.append(f"Run out of {r.name} has no fielder named")
                    continue
                matched = [resolve_name(n, players) for n in d.fielders]
                for n, f in zip(d.fielders, matched):
                    if not f:
                        warnings.append(f"Run out by '{n}': {unmatched_reason(n, players)}. Add it by hand.")
                        continue
                    f.stats["joint_run_outs" if len(d.fielders) > 1 else "run_outs"] += 1
    return Extracted(our_team, opponent, list(players.values()), warnings)


def resolve_name(short: str, players: dict[str, ExtractedPlayer]) -> ExtractedPlayer | None:
    """Scorecards often abbreviate fielders ('Sharma', 'V Shah'). Unique match only."""
    c = name_candidates(short, players)
    return c[0] if len(c) == 1 else None


def unmatched_reason(short: str, players: dict[str, ExtractedPlayer]) -> str:
    c = name_candidates(short, players)
    return f"could be {' or '.join(p.name for p in c)}" if len(c) > 1 else "not in our squad on this scorecard"


def name_candidates(short: str, players: dict[str, ExtractedPlayer]) -> list[ExtractedPlayer]:
    key = norm(short)
    if key in players:
        return [players[key]]
    toks = key.split()
    if not toks:
        return []
    cands = []
    for k, p in players.items():
        kt = k.split()
        if toks[-1] in kt and (len(toks) == 1 or any(t[0] == x[0] for t in toks[:-1] for x in kt)):
            cands.append(p)
        elif k.startswith(key) or key.startswith(k):
            cands.append(p)
    return list({id(c): c for c in cands}.values())
