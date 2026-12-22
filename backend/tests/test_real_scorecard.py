"""A real CricHeroes scorecard (MCC XI vs Bajrang XI, Dec 2026), as the extractor reads it
from the page captured on a phone: mobile/fixtures/28608786-*.expected.json."""
import json
from pathlib import Path

from app.adapters.scorecard import ScorecardPayload, extract

FIXTURE = next((Path(__file__).parents[2] / "mobile" / "fixtures").glob("28608786-*.expected.json"))


def test_real_scorecard_reads_cleanly():
    p = ScorecardPayload(**json.loads(FIXTURE.read_text(encoding="utf-8")))
    ex = extract(p, "BAJRANG XI")
    assert ex.warnings == []
    assert ex.opponent == "MCC XI"
    s = {e.name: e.stats for e in ex.players}
    assert (s["Hiren Patel"]["runs"], s["Hiren Patel"]["balls_faced"], s["Hiren Patel"]["sixes"]) == (38, 18, 3)
    assert (s["Vivek Shah"]["wickets"], s["Vivek Shah"]["runs_conceded"], s["Vivek Shah"]["balls_bowled"]) == (3, 27, 24)
    assert s["Vivek Shah"]["catches"] == 1          # c&b Vivek Shah
    assert s["Chirag Kapadiya"]["catches"] == 4     # name arrives with a stray marker, stripped
    assert s["Karan Thakor .77"]["catches"] == 1
    # Team totals match the result on the page: MCC XI 129/9, Bajrang XI 131/4 (extras 23 and 1).
    totals = [sum(b.runs for b in i.batting) for i in p.innings]
    assert totals == [129 - 23, 131 - 1]
