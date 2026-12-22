import copy

from tests.conftest import login
from tests.test_adapter import PAYLOAD


def make_match(client, h, tid, played_at, payload=PAYLOAD, opponent=None):
    m = client.post(f"/teams/{tid}/matches", json={"played_at": played_at, "season": "2026-27",
                                                  "opponent": opponent}, headers=h).json()
    r = client.post(f"/matches/{m['id']}/ingest", json={"payload": payload}, headers=h)
    assert r.status_code == 200, r.text
    return m


def test_field_sheet(client):
    h = login(client, "9876543210", "Vivek Shah")
    tid = client.post("/teams", json={"name": "Spartans", "cricheroes_team_name": "Spartans XI"}, headers=h).json()["id"]
    m = make_match(client, h, tid, "2026-12-05")
    sheet = client.get(f"/matches/{m['id']}/field-sheet", headers=h).json()
    rule_ids = {r["id"] for r in sheet["rules"]}
    assert {"manual_dropped_catch", "manual_misfield_boundary", "manual_brilliant_catch"} <= rule_ids
    # players who played come first
    assert [p["played"] for p in sheet["players"]][:3] == [True, True, True]
    by = {p["display_name"]: p["player_id"] for p in sheet["players"]}
    rohit, kunal = by["Rohit Sharma"], by["Kunal Patel"]

    out = client.put(f"/matches/{m['id']}/field-sheet", json={"counts": {
        rohit: {"manual_dropped_catch": 2, "manual_misfield_boundary": 1},
        kunal: {"manual_brilliant_catch": 1}}}, headers=h).json()
    got = {p["display_name"]: p["counts"] for p in out["players"]}
    assert got["Rohit Sharma"]["manual_dropped_catch"] == 2

    # Saving again with new numbers replaces, not adds
    client.put(f"/matches/{m['id']}/field-sheet", json={"counts": {rohit: {"manual_dropped_catch": 1}}}, headers=h)
    pts = {p["display_name"]: p for p in client.get(f"/matches/{m['id']}", headers=h).json()["players"]}
    # Rohit: 10 runs no slab, catch +5, dropped -10, misfield -5
    assert pts["Rohit Sharma"]["total"] == -10
    # Kunal: brilliant catch replaces his c&b catch: 16 - 5 + 10
    assert pts["Kunal Patel"]["total"] == 21
    cats = {r["rule_id"]: r["category"] for r in pts["Rohit Sharma"]["rows"]}
    assert cats["manual_dropped_catch"] == "fielding"

    bad = client.put(f"/matches/{m['id']}/field-sheet", json={"counts": {rohit: {"bowl_wicket": 1}}}, headers=h)
    assert bad.status_code == 422
    client.post(f"/matches/{m['id']}/publish", headers=h)
    assert client.put(f"/matches/{m['id']}/field-sheet", json={"counts": {}}, headers=h).status_code == 409


def test_dashboard_month_and_range(client):
    h = login(client, "9876543210", "Vivek Shah")
    tid = client.post("/teams", json={"name": "Spartans", "cricheroes_team_name": "Spartans XI"}, headers=h).json()["id"]

    dec = make_match(client, h, tid, "2026-12-05", opponent="Rivals")
    p2 = copy.deepcopy(PAYLOAD)
    p2["innings"][0]["batting"][1]["runs"] = 75      # Rohit 75 runs in January
    p2["innings"][0]["batting"][1]["balls"] = 40
    jan = make_match(client, h, tid, "2027-01-10", payload=p2)
    draft = make_match(client, h, tid, "2026-12-20")  # stays draft
    rohit = next(p["player_id"] for p in client.get(f"/matches/{dec['id']}", headers=h).json()["players"]
                 if p["display_name"] == "Rohit Sharma")
    client.put(f"/matches/{dec['id']}/field-sheet", json={"counts": {rohit: {"manual_dropped_catch": 1}}}, headers=h)
    for m in (dec, jan):
        client.post(f"/matches/{m['id']}/publish", headers=h)

    d = client.get(f"/teams/{tid}/dashboard?month=2026-12", headers=h).json()
    assert d["summary"]["matches"] == 1              # draft excluded
    assert d["months"] == ["2027-01", "2026-12"]
    assert [r["display_name"] for r in d["top3"]] == ["Vivek Shah", "Kunal Patel", "Rohit Sharma"]
    assert d["top3"][0]["points"] == 36
    v = d["leaderboard"][0]["by_category"]
    assert v["batting"] == 20 and v["bowling"] == 10 and v["fielding"] == 6
    assert d["highlights"]["dropped"]["players"][0]["display_name"] == "Rohit Sharma"
    assert d["highlights"]["runs"]["value"] == 52
    assert d["summary"]["penalty_points"] == -15     # Kunal extras -5, Rohit dropped -10
    assert d["matches"][0]["mvp"]["display_name"] == "Vivek Shah"
    assert sum(d["by_category"].values()) == d["summary"]["total_points"]

    jan_d = client.get(f"/teams/{tid}/dashboard?from_date=2027-01-01&to_date=2027-01-31", headers=h).json()
    rohit_row = next(r for r in jan_d["leaderboard"] if r["display_name"] == "Rohit Sharma")
    assert rohit_row["by_category"]["batting"] == 25  # 75 runs slab 20 + SR 187 bonus 5

    allt = client.get(f"/teams/{tid}/dashboard", headers=h).json()
    assert allt["summary"]["matches"] == 2
    assert client.get(f"/teams/{tid}/dashboard?include_drafts=true", headers=h).json()["summary"]["matches"] == 3
    assert client.get(f"/teams/{tid}/dashboard?month=2025-01", headers=h).json()["top3"] == []
    assert client.get(f"/teams/{tid}/dashboard?month=bad", headers=h).status_code == 422
    assert client.get(f"/teams/{tid}/dashboard?from_date=2027-02-01&to_date=2027-01-01",
                      headers=h).status_code == 422


def test_ties_share_rank(client):
    from app.routers.dashboard import ranked
    rows = ranked([{"display_name": "A", "points": 10}, {"display_name": "B", "points": 10},
                   {"display_name": "C", "points": 5}])
    assert [r["rank"] for r in rows] == [1, 1, 3]


def test_custom_category_validation():
    import pytest
    from scoring.engine import RuleError, validate_ruleset
    with pytest.raises(RuleError):
        validate_ruleset({"rules": [{"id": "x", "label": "x", "kind": "manual", "points": 1, "category": "vibes"}]})
    validate_ruleset({"rules": [{"id": "x", "label": "x", "kind": "manual", "points": 1, "category": "other"}]})
