from urllib.parse import unquote

from tests.conftest import login
from tests.test_adapter import PAYLOAD


def setup_team(client):
    admin = login(client, "9876543210", "Vivek Shah")
    team = client.post("/teams", json={"name": "Spartans", "cricheroes_team_name": "Spartans XI"},
                       headers=admin).json()
    return admin, team


def test_otp_flow_and_errors(client):
    r = client.post("/auth/otp/start", json={"phone": "98765 43210"})
    assert r.json()["phone"] == "+919876543210"
    assert client.post("/auth/otp/verify", json={"phone": "9876543210", "code": "000000"}).status_code in (200, 400)
    assert client.post("/auth/otp/start", json={"phone": "12"}).status_code == 422
    assert client.get("/auth/me").status_code == 401


def test_full_match_flow(client):
    admin, team = setup_team(client)
    tid = team["id"]
    assert team["my_role"] == "admin"

    # Invite via WhatsApp, member joins
    inv = client.post(f"/teams/{tid}/invites", json={"max_uses": 5}, headers=admin).json()
    assert inv["whatsapp_url"].startswith("https://wa.me/?text=")
    assert inv["link"] in unquote(inv["whatsapp_url"])
    member = login(client, "+919999999999", "Rohit")
    assert client.get(f"/invites/{inv['token']}").json()["team_name"] == "Spartans"
    joined = client.post(f"/invites/{inv['token']}/accept", json={}, headers=member).json()
    assert joined["my_role"] == "member"

    # Members can't do admin things
    assert client.post(f"/teams/{tid}/matches", json={}, headers=member).status_code == 403

    # Create match and ingest scorecard
    m = client.post(f"/teams/{tid}/matches", json={"season": "2026-27"}, headers=admin).json()
    res = client.post(f"/matches/{m['id']}/ingest", json={"payload": PAYLOAD}, headers=admin).json()
    assert res["our_team"] == "Spartans XI" and res["players"] == 3
    assert any("Unknown Guy" in w for w in res["warnings"])

    detail = client.get(f"/matches/{m['id']}", headers=member).json()
    pts = {p["display_name"]: p for p in detail["players"]}
    # Vivek Shah (also bowled -> all-rounder slab): 52 runs = 10, SR 173 = 5, 1 wkt = 5,
    # econ 6.75 = 5, joint run out = 6, 6 fours = 5. 3 wides in 4 overs is under the 4+ limit.
    assert pts["Vivek Shah"]["total"] == 36
    # Kunal: 2 wkts = 10, econ 8.0 = 0, 3 extras in 2.3 (-> 3) overs = -5, catch 5, joint RO 6
    assert pts["Kunal Patel"]["total"] == 16
    assert {r["id"] for r in detail["manual_rules"]} >= {"manual_dropped_catch", "manual_brilliant_catch"}

    # Claim: member's own empty row merges into scorecard player "Rohit Sharma"
    rohit = pts["Rohit Sharma"]["player_id"]
    claimed = client.post(f"/players/{rohit}/claim", headers=member).json()
    assert claimed["user_id"] is not None
    assert client.get(f"/teams/{tid}", headers=member).json()["my_player_id"] == rohit

    # Manual events
    e = client.post(f"/matches/{m['id']}/events", json={"player_id": rohit, "rule_id": "manual_dropped_catch"},
                    headers=admin)
    assert e.status_code == 201
    client.post(f"/matches/{m['id']}/events",
                json={"player_id": rohit, "rule_id": "manual_brilliant_catch"}, headers=admin)
    assert client.post(f"/matches/{m['id']}/events", json={"player_id": rohit, "rule_id": "field_catch"},
                       headers=admin).status_code == 422
    pts = {p["display_name"]: p for p in client.get(f"/matches/{m['id']}", headers=admin).json()["players"]}
    # Rohit: no slab (10 runs), catch replaced by brilliant (+10), dropped -10
    assert pts["Rohit Sharma"]["total"] == 0

    # Admin stat correction
    r = client.put(f"/matches/{m['id']}/stats/{rohit}", json={"overrides": {"runs": 31}}, headers=admin)
    assert r.json()["stats"]["runs"] == 31
    assert client.put(f"/matches/{m['id']}/stats/{rohit}", json={"overrides": {"hacks": 1}},
                      headers=admin).status_code == 422

    # Re-ingest keeps manual events and overrides
    client.post(f"/matches/{m['id']}/ingest", json={"payload": PAYLOAD}, headers=admin)
    pts = {p["display_name"]: p for p in client.get(f"/matches/{m['id']}", headers=admin).json()["players"]}
    assert pts["Rohit Sharma"]["total"] == 10  # 31 runs slab 10, +10 brilliant, -10 dropped
    assert pts["Rohit Sharma"]["overrides"] == {"runs": 31}
    assert pts["Vivek Shah"]["overrides"] == {}

    # Publish -> leaderboard; edits blocked
    assert client.post(f"/matches/{m['id']}/publish", headers=admin).json()["status"] == "published"
    assert client.post(f"/matches/{m['id']}/events", json={"player_id": rohit, "rule_id": "manual_dropped_catch"},
                       headers=admin).status_code == 409
    board = client.get(f"/teams/{tid}/leaderboard?season=2026-27", headers=member).json()
    assert board[0]["display_name"] == "Vivek Shah" and board[0]["points"] == 36

    # Rule change: published match keeps old rules until rescored with active rules
    rules = client.get(f"/teams/{tid}/rules", headers=admin).json()["rules"]
    for r in rules["rules"]:
        if r["id"] == "bowl_wicket":
            r["points"] = 10
    rs = client.put(f"/teams/{tid}/rules", json={"rules": rules}, headers=admin).json()
    assert rs["version"] == 2
    assert client.get(f"/teams/{tid}/leaderboard", headers=admin).json()[0]["points"] == 36
    client.post(f"/matches/{m['id']}/rescore?use_active_rules=true", headers=admin)
    assert client.get(f"/teams/{tid}/leaderboard", headers=admin).json()[0]["points"] == 41

    # Members can't edit rules; bad rules rejected
    assert client.put(f"/teams/{tid}/rules", json={"rules": rules}, headers=member).status_code == 403
    bad = {"rules": [{"id": "x", "label": "x", "kind": "threshold", "metric": "__class__", "op": ">", "value": 1, "points": 1}]}
    assert client.put(f"/teams/{tid}/rules", json={"rules": bad}, headers=admin).status_code == 422

    hist = client.get(f"/players/{rohit}/history", headers=member).json()
    assert hist["total"] == 10


def test_custom_manual_rule_and_admin_rules(client):
    admin, team = setup_team(client)
    tid = team["id"]
    rules = client.get(f"/teams/{tid}/rules", headers=admin).json()["rules"]
    rules["rules"].append({"id": "manual_direct_hit", "label": "Direct hit", "kind": "manual", "points": 3})
    client.put(f"/teams/{tid}/rules", json={"rules": rules}, headers=admin)
    m = client.post(f"/teams/{tid}/matches", json={}, headers=admin).json()
    me = team["my_player_id"]
    r = client.post(f"/matches/{m['id']}/events", json={"player_id": me, "rule_id": "manual_direct_hit", "count": 2},
                    headers=admin)
    assert r.status_code == 201
    assert client.get(f"/matches/{m['id']}", headers=admin).json()["players"][0]["total"] == 6


def test_admin_safety(client):
    admin, team = setup_team(client)
    tid, me = team["id"], team["my_player_id"]
    assert client.patch(f"/players/{me}", json={"role": "member"}, headers=admin).status_code == 409
    assert client.post(f"/teams/{tid}/leave", headers=admin).status_code == 409
    outsider = login(client, "+918888888888", "X")
    assert client.get(f"/teams/{tid}", headers=outsider).status_code == 404


def test_phone_locked_invite(client):
    admin, team = setup_team(client)
    inv = client.post(f"/teams/{team['id']}/invites", json={"phone": "9111111111"}, headers=admin).json()
    assert inv["whatsapp_url"].startswith("https://wa.me/919111111111?text=")
    wrong = login(client, "+919222222222", "W")
    assert client.post(f"/invites/{inv['token']}/accept", headers=wrong).status_code == 403
    right = login(client, "9111111111", "R")
    assert client.post(f"/invites/{inv['token']}/accept", headers=right).status_code == 200
    assert client.post(f"/invites/{inv['token']}/accept", headers=wrong).status_code == 410


def test_otp_send_rate_limit(client):
    for _ in range(5):
        assert client.post("/auth/otp/start", json={"phone": "9000000000"}).status_code == 200
    assert client.post("/auth/otp/start", json={"phone": "9000000000"}).status_code == 429
