"""Configurable cricket player-points engine.

Admins edit rules as JSON (no code). The engine only understands a fixed
set of metrics, operators and rule kinds, so custom rules are safe to run.

Rule kinds:
  threshold  metric <op> value -> points once (value may be dynamic)
  per_unit   metric x points (wickets, catches, ...)
  slab       slabs on a metric, mode "highest" (only top slab) or "cumulative"
  manual     admin-tagged on-field events (dropped catch, misfield, ...)
             optional "replaces": a per_unit rule id whose units are
             swapped out (brilliant catch +10 instead of catch +5)
"""
from __future__ import annotations

import math
import operator
from dataclasses import dataclass, field

OPS = {
    ">": operator.gt, ">=": operator.ge, "<": operator.lt,
    "<=": operator.le, "==": operator.eq, "!=": operator.ne,
}
KINDS = {"threshold", "per_unit", "slab", "manual"}
CATEGORIES = {"batting", "bowling", "fielding", "other"}
_BAT = {"runs", "balls_faced", "fours", "sixes", "strike_rate", "did_bat"}
_BOWL = {"balls_bowled", "runs_conceded", "wickets", "maidens", "wides", "no_balls", "economy",
         "did_bowl", "overs_bowled", "overs_bowled_ceil", "extras_bowled"}
_FIELD = {"catches", "stumpings", "run_outs", "joint_run_outs", "runouts_stumpings"}


def category_of(rule: dict) -> str:
    """Dashboard bucket. Explicit "category" wins; else inferred from metric.
    Manual rules default to fielding (dropped catch, misfield, brilliant catch)."""
    if rule.get("category"):
        return rule["category"]
    if rule["kind"] == "manual":
        return "fielding"
    m = rule.get("metric")
    return "batting" if m in _BAT else "bowling" if m in _BOWL else "fielding" if m in _FIELD else "other"

# Raw stats the scorecard adapter must provide for each player in a match.
RAW_FIELDS = [
    "runs", "balls_faced", "fours", "sixes",
    "balls_bowled", "runs_conceded", "wickets", "maidens", "wides", "no_balls",
    "catches", "stumpings", "run_outs", "joint_run_outs",
]
DERIVED_FIELDS = [
    "strike_rate", "economy", "did_bowl", "did_bat", "overs_bowled",
    "overs_bowled_ceil", "extras_bowled", "runouts_stumpings",
]
METRICS = set(RAW_FIELDS) | set(DERIVED_FIELDS)


class RuleError(ValueError):
    pass


def derive(raw: dict) -> dict:
    s = {k: raw.get(k, 0) or 0 for k in RAW_FIELDS}
    bf, bb = s["balls_faced"], s["balls_bowled"]
    s["did_bat"] = 1 if raw.get("batted", bf > 0) else 0
    s["did_bowl"] = 1 if bb > 0 else 0
    s["strike_rate"] = (s["runs"] * 100 / bf) if bf else 0.0
    s["economy"] = (s["runs_conceded"] * 6 / bb) if bb else 0.0
    s["overs_bowled"] = bb / 6
    s["overs_bowled_ceil"] = math.ceil(bb / 6)
    s["extras_bowled"] = s["wides"] + s["no_balls"]
    s["runouts_stumpings"] = s["run_outs"] + s["stumpings"]
    return s


def _resolve_value(value, stats: dict) -> float:
    """Numbers pass through; dicts are dynamic thresholds:
    {"from": metric, "times": k, "min": m}  ->  max(m, stats[metric] * k)
    """
    if isinstance(value, (int, float)):
        return value
    base = stats[value["from"]] * value.get("times", 1)
    return max(value.get("min", base), base)


def _check(cond: dict, stats: dict) -> bool:
    return OPS[cond["op"]](stats[cond["metric"]], _resolve_value(cond["value"], stats))


def validate_ruleset(ruleset: dict) -> None:
    """Call this when an admin saves rules. Raises RuleError on bad input."""
    ids = set()
    rules = ruleset.get("rules", [])
    for r in rules:
        rid = r.get("id")
        if not rid or rid in ids:
            raise RuleError(f"missing or duplicate rule id: {rid!r}")
        ids.add(rid)
        kind = r.get("kind")
        if r.get("category") is not None and r["category"] not in CATEGORIES:
            raise RuleError(f"{rid}: category must be one of {sorted(CATEGORIES)}")
        if kind not in KINDS:
            raise RuleError(f"{rid}: unknown kind {kind!r}")
        if not isinstance(r.get("points", 0), (int, float)):
            raise RuleError(f"{rid}: points must be a number")
        for c in r.get("when", []):
            if c.get("metric") not in METRICS or c.get("op") not in OPS:
                raise RuleError(f"{rid}: bad condition {c}")
        if kind == "manual":
            continue
        if r.get("metric") not in METRICS:
            raise RuleError(f"{rid}: unknown metric {r.get('metric')!r}")
        if kind == "threshold":
            if r.get("op") not in OPS:
                raise RuleError(f"{rid}: bad op")
            v = r.get("value")
            if isinstance(v, dict) and v.get("from") not in METRICS:
                raise RuleError(f"{rid}: bad dynamic value")
        if kind == "slab":
            if r.get("mode", "highest") not in ("highest", "cumulative"):
                raise RuleError(f"{rid}: mode must be highest or cumulative")
            if not r.get("slabs"):
                raise RuleError(f"{rid}: slabs required")
    by_id = {r["id"]: r for r in rules}
    for r in rules:
        rep = r.get("replaces")
        if rep and (rep not in by_id or by_id[rep]["kind"] != "per_unit"):
            raise RuleError(f"{r['id']}: replaces must point at a per_unit rule")


@dataclass
class LedgerRow:
    player_id: str
    rule_id: str
    label: str
    units: float
    points: float
    source: str  # "auto" | "manual"
    category: str = "other"


@dataclass
class PlayerResult:
    player_id: str
    rows: list[LedgerRow] = field(default_factory=list)

    @property
    def total(self) -> float:
        return sum(r.points for r in self.rows)


def score_player(player_id: str, raw: dict, manual: list[dict], ruleset: dict) -> PlayerResult:
    """manual: [{"rule_id": ..., "count": n}] tagged by the admin for this player."""
    stats = derive(raw)
    rules = [r for r in ruleset["rules"] if r.get("enabled", True)]
    by_id = {r["id"]: r for r in rules}
    out = PlayerResult(player_id)

    # Manual events first, so "replaces" can reduce auto units.
    replaced: dict[str, int] = {}
    for ev in manual:
        r = by_id.get(ev["rule_id"])
        if not r or r["kind"] != "manual":
            continue
        n = ev.get("count", 1)
        out.rows.append(LedgerRow(player_id, r["id"], r["label"], n, n * r["points"], "manual", category_of(r)))
        if r.get("replaces"):
            replaced[r["replaces"]] = replaced.get(r["replaces"], 0) + n

    for r in rules:
        if r["kind"] == "manual":
            continue
        if not all(_check(c, stats) for c in r.get("when", [])):
            continue
        v = stats[r["metric"]]
        if r["kind"] == "threshold":
            if OPS[r["op"]](v, _resolve_value(r["value"], stats)):
                out.rows.append(LedgerRow(player_id, r["id"], r["label"], 1, r["points"], "auto", category_of(r)))
        elif r["kind"] == "per_unit":
            units = max(0, v - replaced.get(r["id"], 0))
            if units:
                out.rows.append(LedgerRow(player_id, r["id"], r["label"], units, units * r["points"], "auto", category_of(r)))
        elif r["kind"] == "slab":
            hit = [s for s in sorted(r["slabs"], key=lambda s: s["min"]) if v >= s["min"]]
            if not hit:
                continue
            pts = hit[-1]["points"] if r.get("mode", "highest") == "highest" else sum(s["points"] for s in hit)
            out.rows.append(LedgerRow(player_id, r["id"], r["label"], 1, pts, "auto", category_of(r)))
    return out


def score_match(stats_by_player: dict, manual_events: list[dict], ruleset: dict) -> dict[str, PlayerResult]:
    """manual_events: [{"player_id", "rule_id", "count"}]"""
    validate_ruleset(ruleset)
    res = {}
    for pid, raw in stats_by_player.items():
        mine = [e for e in manual_events if e["player_id"] == pid]
        res[pid] = score_player(pid, raw, mine, ruleset)
    return res
