import copy
import json
from pathlib import Path

import pytest

from scoring.engine import RuleError, score_player, validate_ruleset

RULES = json.loads((Path(__file__).parents[1] / "scoring" / "rules_default.json").read_text())


def pts(raw, manual=(), rules=RULES):
    r = score_player("p1", raw, list(manual), rules)
    return r.total, {row.rule_id: row.points for row in r.rows}


def test_default_rules_valid():
    validate_ruleset(RULES)


def test_batter_slab_highest_only():
    total, rows = pts({"runs": 52, "balls_faced": 45})
    assert rows == {"bat_slab_batter": 15}


def test_allrounder_slab_when_also_bowled():
    # 52 runs: batter slab would be 15, all-rounder slab (50 < 60) is 10
    _, rows = pts({"runs": 52, "balls_faced": 45, "balls_bowled": 12, "runs_conceded": 15})
    assert rows["bat_slab_allrounder"] == 10
    assert "bat_slab_batter" not in rows


def test_strike_rate_needs_12_balls():
    _, rows = pts({"runs": 20, "balls_faced": 11})
    assert "bat_strike_rate" not in rows
    _, rows = pts({"runs": 20, "balls_faced": 12})
    assert rows["bat_strike_rate"] == 5


def test_wickets_and_bonus():
    _, rows = pts({"wickets": 3, "balls_bowled": 24, "runs_conceded": 30})
    assert rows["bowl_wicket"] == 15 and rows["bowl_wicket_bonus"] == 5
    _, rows = pts({"wickets": 5, "balls_bowled": 24, "runs_conceded": 30})
    assert rows["bowl_wicket_bonus"] == 10


@pytest.mark.parametrize("conceded,expected", [(27, 5), (28, 0), (32, 0), (33, -5)])
def test_economy_bands(conceded, expected):
    # 4 overs: 27 -> 6.75, 28 -> 7.0, 32 -> 8.0, 33 -> 8.25
    _, rows = pts({"balls_bowled": 24, "runs_conceded": conceded})
    got = rows.get("bowl_economy_good", 0) + rows.get("bowl_economy_bad", 0)
    assert got == expected


def test_economy_no_min_overs():
    _, rows = pts({"balls_bowled": 6, "runs_conceded": 4})
    assert rows["bowl_economy_good"] == 5


@pytest.mark.parametrize("balls,extras,penalised", [
    (6, 1, False), (6, 2, True),      # 1 over: 2+
    (12, 2, True),                    # 2 overs: 2+
    (18, 2, False), (18, 3, True),    # 3 overs: 3+
    (15, 3, True),                    # 2.3 overs rounds up to 3
    (24, 3, False), (24, 4, True),    # 4 overs: 4+
])
def test_extras_scaled_threshold(balls, extras, penalised):
    _, rows = pts({"balls_bowled": balls, "runs_conceded": balls, "wides": extras})
    assert ("bowl_extras" in rows) == penalised


def test_no_bowling_rules_if_did_not_bowl():
    _, rows = pts({"runs": 5, "balls_faced": 10})
    assert not any(k.startswith("bowl_") for k in rows)


def test_brilliant_catch_replaces_normal_catch():
    total, rows = pts({"catches": 2}, [{"rule_id": "manual_brilliant_catch", "count": 1}])
    assert rows["field_catch"] == 5           # only 1 normal catch left
    assert rows["manual_brilliant_catch"] == 10
    assert total == 15


def test_manual_deductions():
    total, _ = pts({}, [
        {"rule_id": "manual_dropped_catch", "count": 2},
        {"rule_id": "manual_misfield_boundary", "count": 1},
    ])
    assert total == -25


def test_admin_can_reweight_and_add_rules():
    rules = copy.deepcopy(RULES)
    for r in rules["rules"]:
        if r["id"] == "bowl_wicket":
            r["points"] = 8
    rules["rules"].append({"id": "six_bonus", "label": "Six bonus", "kind": "per_unit",
                           "metric": "sixes", "points": 2})
    validate_ruleset(rules)
    _, rows = pts({"wickets": 1, "sixes": 3, "balls_bowled": 24, "runs_conceded": 30}, rules=rules)
    assert rows["bowl_wicket"] == 8 and rows["six_bonus"] == 6


def test_disabled_rule_skipped():
    rules = copy.deepcopy(RULES)
    for r in rules["rules"]:
        if r["id"] == "bowl_economy_bad":
            r["enabled"] = False
    _, rows = pts({"balls_bowled": 24, "runs_conceded": 40}, rules=rules)
    assert "bowl_economy_bad" not in rows


@pytest.mark.parametrize("bad", [
    {"id": "x", "label": "x", "kind": "threshold", "metric": "__import__", "op": ">", "value": 1, "points": 1},
    {"id": "x", "label": "x", "kind": "threshold", "metric": "runs", "op": "eval", "value": 1, "points": 1},
    {"id": "x", "label": "x", "kind": "magic", "metric": "runs", "points": 1},
])
def test_rejects_unsafe_custom_rules(bad):
    with pytest.raises(RuleError):
        validate_ruleset({"rules": [bad]})


def test_maiden_over_bonus():
    _, rows = pts({"balls_bowled": 24, "runs_conceded": 30, "maidens": 2})
    assert rows["bowl_maiden"] == 10
    _, rows = pts({"balls_bowled": 24, "runs_conceded": 30})
    assert "bowl_maiden" not in rows


@pytest.mark.parametrize("fours,sixes,expected", [
    (4, 2, {}),
    (5, 2, {"bat_fours_bonus": 5}),
    (4, 3, {"bat_sixes_bonus": 5}),
    (6, 4, {"bat_fours_bonus": 5, "bat_sixes_bonus": 5}),
])
def test_boundary_bonuses(fours, sixes, expected):
    _, rows = pts({"runs": 10, "balls_faced": 10, "fours": fours, "sixes": sixes})
    got = {k: v for k, v in rows.items() if k in ("bat_fours_bonus", "bat_sixes_bonus")}
    assert got == expected
