import pytest

from app.adapters.scorecard import (ScorecardPayload, extract, overs_to_balls, parse_dismissal,
                                    pick_our_team)


@pytest.mark.parametrize("text,kind,fielders", [
    ("c Rohit Sharma b Vivek Shah", "caught", ["Rohit Sharma"]),
    ("c & b Vivek Shah", "caught_and_bowled", ["Vivek Shah"]),
    ("c and b Patel", "caught_and_bowled", ["Patel"]),
    ("c †Dhoni b Patel", "caught", ["Dhoni"]),
    ("c sub (Kunal) b Patel", "caught", ["Kunal"]),
    ("st Dhoni b Patel", "stumped", ["Dhoni"]),
    ("run out (Jadeja)", "run_out", ["Jadeja"]),
    ("run out (Jadeja/Dhoni)", "run_out", ["Jadeja", "Dhoni"]),
    ("run out Jadeja", "run_out", ["Jadeja"]),
    ("b Bumrah", "bowled", []),
    ("lbw b Bumrah", "lbw", []),
    ("not out", "not_out", []),
    ("", "not_out", []),
])
def test_parse_dismissal(text, kind, fielders):
    d = parse_dismissal(text)
    assert d.kind == kind and d.fielders == fielders


def test_overs_to_balls():
    assert overs_to_balls("3.2") == 20
    assert overs_to_balls("4") == 24
    assert overs_to_balls("0.5") == 5
    with pytest.raises(ValueError):
        overs_to_balls("2.7")


PAYLOAD = {
    "source": "cricheroes", "match_ref": "9001",
    "innings": [
        {"batting_team": "Spartans XI", "bowling_team": "Rivals",
         "batting": [
             {"name": "Vivek Shah", "player_ref": "p1", "dismissal": "c X b Y", "runs": 52, "balls": 30, "fours": 6, "sixes": 2},
             {"name": "Rohit Sharma (c)", "dismissal": "not out", "runs": 10, "balls": 8},
         ],
         "did_not_bat": ["Kunal Patel"]},
        {"batting_team": "Rivals", "bowling_team": "Spartans XI",
         "batting": [
             {"name": "A", "dismissal": "c Sharma b Vivek Shah", "runs": 5, "balls": 6},
             {"name": "B", "dismissal": "run out (K Patel/Vivek Shah)", "runs": 1, "balls": 2},
             {"name": "C", "dismissal": "c Unknown Guy b Kunal Patel", "runs": 0, "balls": 1},
             {"name": "D", "dismissal": "c & b Kunal Patel", "runs": 3, "balls": 3},
         ],
         "bowling": [
             {"name": "Vivek Shah", "player_ref": "p1", "overs": "4", "runs": 27, "wickets": 1, "wides": 3},
             {"name": "Kunal Patel", "overs": "2.3", "runs": 20, "wickets": 2, "wides": 2, "no_balls": 1},
         ]},
    ],
}


def test_pick_team_loose():
    p = ScorecardPayload.model_validate(PAYLOAD)
    assert pick_our_team(p, ["spartans"]) == "Spartans XI"
    with pytest.raises(ValueError):
        pick_our_team(p, ["Nobody"])


def test_extract_our_side_only():
    ex = extract(ScorecardPayload.model_validate(PAYLOAD), "Spartans XI")
    by = {p.name: p for p in ex.players}
    assert set(by) == {"Vivek Shah", "Rohit Sharma", "Kunal Patel"}
    v, r, k = by["Vivek Shah"].stats, by["Rohit Sharma"].stats, by["Kunal Patel"].stats
    assert v["runs"] == 52 and v["balls_bowled"] == 24 and v["wides"] == 3 and v["joint_run_outs"] == 1
    assert r["catches"] == 1                                    # "Sharma" resolves to Rohit Sharma
    assert k["catches"] == 1 and k["joint_run_outs"] == 1       # c&b + "K Patel"
    assert k["balls_bowled"] == 15 and k["batted"] is False
    assert ex.opponent == "Rivals"
    assert any("Unknown Guy" in w for w in ex.warnings)
