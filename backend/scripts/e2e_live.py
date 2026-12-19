"""Live end-to-end check against a running API (default http://127.0.0.1:8000).

Needs OTP_PROVIDER=dev and OTP_DEV_ECHO=true on the server.
Run: python scripts/e2e_live.py [base_url]
"""
import copy
import sys
from urllib.parse import unquote

import httpx

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
c = httpx.Client(base_url=BASE, timeout=20)
results = []


def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))


def login(phone, name):
    code = c.post("/auth/otp/start", json={"phone": phone}).json()["dev_code"]
    r = c.post("/auth/otp/verify", json={"phone": phone, "code": code, "name": name})
    return {"Authorization": "Bearer " + r.json()["access_token"]}


def inn(bat_team, bowl_team, batting, bowling, dnb=()):
    return {"batting_team": bat_team, "bowling_team": bowl_team,
            "batting": [dict(zip(("name", "dismissal", "runs", "balls", "fours", "sixes"), b)) for b in batting],
            "bowling": [dict(zip(("name", "overs", "maidens", "runs", "wickets", "wides", "no_balls"), b)) for b in bowling],
            "did_not_bat": list(dnb)}


# Realistic 10-over game with messy names
US, THEM = "Gandhinagar Gladiators", "Ahmedabad Avengers"
M1 = {"source": "cricheroes", "match_ref": "CH-1001", "url": "https://cricheroes.com/scorecard/1001/x/y", "innings": [
    inn(US, THEM, [
        ("Vivek Shah", "c Mehta b Desai", 46, 28, 5, 2),
        ("Rohit Sharma (c)", "b Desai", 18, 15, 2, 0),
        ("Arjun Patel (wk)", "run out (Desai/Joshi)", 7, 9, 0, 0),
        ("Kunal Rana", "not out", 22, 10, 1, 2),
        ("Harsh Vora", "not out", 3, 2, 0, 0),
    ], [("Desai", "2", 0, 18, 2, 1, 0), ("Joshi", "2", 0, 22, 0, 0, 1)], dnb=["Dev Trivedi", "Neel Shah"]),
    inn(THEM, US, [
        ("Mehta", "c Patel b Vivek Shah", 30, 20, 3, 1),
        ("Desai", "st †Patel b Dev Trivedi", 12, 10, 1, 0),
        ("Joshi", "c & b Kunal Rana", 5, 6, 0, 0),
        ("Iyer", "run out (K Rana)", 2, 3, 0, 0),
        ("Bhatt", "c sub (Mihir) b Vivek Shah", 9, 7, 1, 0),
        ("Chopra", "c Shah b Harsh Vora", 0, 1, 0, 0),
        ("Rao", "not out", 15, 12, 1, 1),
    ], [
        ("Vivek Shah", "2", 1, 9, 2, 1, 0),
        ("Dev Trivedi", "2", 0, 21, 1, 3, 0),
        ("Kunal Rana", "2", 0, 15, 1, 0, 0),
        ("Harsh Vora", "1.4", 0, 14, 1, 2, 1),
        ("Neel Shah", "2", 0, 17, 0, 1, 0),
    ]),
]}

print(f"Live E2E against {BASE}\n")
check("health", c.get("/health").json() == {"ok": True})

# ---- auth ----
r = c.post("/auth/otp/start", json={"phone": "98250 11111"})
check("OTP start normalises phone", r.json()["phone"] == "+919825011111")
code = r.json()["dev_code"]
bad = c.post("/auth/otp/verify", json={"phone": "9825011111", "code": "000001" if code != "000001" else "000002"})
check("wrong OTP rejected", bad.status_code == 400)
admin = {"Authorization": "Bearer " + c.post("/auth/otp/verify", json={
    "phone": "9825011111", "code": code, "name": "Vivek Shah"}).json()["access_token"]}
check("OTP reuse rejected", c.post("/auth/otp/verify", json={"phone": "9825011111", "code": code}).status_code == 400)
check("/auth/me", c.get("/auth/me", headers=admin).json()["name"] == "Vivek Shah")
check("no token -> 401", c.get("/teams").status_code == 401)
check("garbage token -> 401", c.get("/teams", headers={"Authorization": "Bearer x.y.z"}).status_code == 401)

# ---- team + invites ----
team = c.post("/teams", json={"name": "Gladiators", "cricheroes_team_name": US}, headers=admin).json()
tid = team["id"]
check("team created, creator is admin", team["my_role"] == "admin")
inv = c.post(f"/teams/{tid}/invites", json={"max_uses": 10, "expires_in_hours": 48}, headers=admin).json()
check("WhatsApp share link contains invite link", inv["link"] in unquote(inv["whatsapp_url"]))
rohit_h = login("9825022222", "Rohit")
kunal_h = login("+91 98250 33333", "Kunal")
outsider = login("9825099999", "Outsider")
check("invite preview public", c.get(f"/invites/{inv['token']}").json()["team_name"] == "Gladiators")
check("Rohit joins", c.post(f"/invites/{inv['token']}/accept", headers=rohit_h).status_code == 200)
check("Kunal joins", c.post(f"/invites/{inv['token']}/accept", headers=kunal_h).status_code == 200)
check("joining twice does not use invite again",
      c.post(f"/invites/{inv['token']}/accept", headers=rohit_h).status_code == 200)
check("outsider cannot see team", c.get(f"/teams/{tid}", headers=outsider).status_code == 404)
check("member cannot create match", c.post(f"/teams/{tid}/matches", json={}, headers=rohit_h).status_code == 403)

# ---- match 1 ----
m1 = c.post(f"/teams/{tid}/matches", json={"played_at": "2026-12-06", "season": "Winter 26",
                                           "cricheroes_match_id": "CH-1001"}, headers=admin).json()
check("duplicate CricHeroes match blocked", c.post(f"/teams/{tid}/matches", json={"cricheroes_match_id": "CH-1001"},
                                                  headers=admin).status_code == 409)
ing = c.post(f"/matches/{m1['id']}/ingest", json={"payload": M1}, headers=admin).json()
check("ingest picks our side", ing["our_team"] == US and ing["opponent"] == THEM, ing)
check("ingest found 7 of our players", ing["players"] == 7, ing)
print("     warnings:", ing["warnings"])
check("sub fielder flagged as warning", any("Mihir" in w for w in ing["warnings"]))
check("ambiguous 'Shah' flagged (Vivek Shah vs Neel Shah)", any("'Shah'" in w for w in ing["warnings"]))

d = c.get(f"/matches/{m1['id']}", headers=rohit_h).json()
P = {p["display_name"]: p for p in d["players"]}
s = {n: p["stats"] for n, p in P.items()}
check("Patel: catch + stumping", s["Arjun Patel"]["catches"] == 1 and s["Arjun Patel"]["stumpings"] == 1, s["Arjun Patel"])
check("Kunal: c&b catch + solo run out", s["Kunal Rana"]["catches"] == 1 and s["Kunal Rana"]["run_outs"] == 1)
check("Harsh: 1.4 overs = 10 balls", s["Harsh Vora"]["balls_bowled"] == 10)
check("DNB players created", "Neel Shah" in P and "Dev Trivedi" in P)
# Vivek: 46 runs allrounder slab (35) = 10, SR 164 = 5, 2 wkts = 10, econ 4.5 = 5, maiden 5, 1 extra (limit 2) ok
check("Vivek total 35", P["Vivek Shah"]["total"] == 35, P["Vivek Shah"]["rows"])
# Dev: 1 wkt 5, econ 10.5 -5, 3 extras >= 2 -> -5, did not bat
check("Dev total -5", P["Dev Trivedi"]["total"] == -5, P["Dev Trivedi"]["rows"])
# Harsh: 3 runs, 1 wkt 5, econ 8.4 -5, 3 extras in 2 (ceil 1.4) overs -> -5
check("Harsh total -5", P["Harsh Vora"]["total"] == -5, P["Harsh Vora"]["rows"])

# claim
rohit_pid = P["Rohit Sharma"]["player_id"]
check("Rohit claims scorecard player", c.post(f"/players/{rohit_pid}/claim", headers=rohit_h).status_code == 200)
check("someone else can't claim it", c.post(f"/players/{rohit_pid}/claim", headers=kunal_h).status_code == 409)
kunal_pid = P["Kunal Rana"]["player_id"]
c.post(f"/players/{kunal_pid}/claim", headers=kunal_h)

# fix the ambiguous catch by override, field sheet for things CricHeroes doesn't show
vivek_pid = P["Vivek Shah"]["player_id"]
r = c.put(f"/matches/{m1['id']}/stats/{vivek_pid}", json={"overrides": {"catches": 1}}, headers=admin)
check("admin override catch", r.status_code == 200 and r.json()["stats"]["catches"] == 1)
check("member can't override", c.put(f"/matches/{m1['id']}/stats/{vivek_pid}", json={"overrides": {"runs": 99}},
                                     headers=rohit_h).status_code == 403)
sheet = c.get(f"/matches/{m1['id']}/field-sheet", headers=admin).json()
check("field sheet lists played players first", all(p["played"] for p in sheet["players"][:7]))
fs = c.put(f"/matches/{m1['id']}/field-sheet", json={"counts": {
    rohit_pid: {"manual_dropped_catch": 1, "manual_misfield_boundary": 2},
    P["Arjun Patel"]["player_id"]: {"manual_brilliant_catch": 1}}}, headers=admin)
check("field sheet saved", fs.status_code == 200)
P = {p["display_name"]: p for p in c.get(f"/matches/{m1['id']}", headers=admin).json()["players"]}
# Rohit: 18 runs slab 5, -10 dropped, -10 misfields
check("Rohit -15 after field sheet", P["Rohit Sharma"]["total"] == -15, P["Rohit Sharma"]["rows"])
# Arjun: 7 runs none, catch replaced by brilliant (+10), stumping 5
check("Arjun 15 (brilliant replaces catch)", P["Arjun Patel"]["total"] == 15, P["Arjun Patel"]["rows"])
check("Vivek 40 after catch override", P["Vivek Shah"]["total"] == 40)

# refresh again keeps everything
c.post(f"/matches/{m1['id']}/ingest", json={"payload": M1}, headers=admin)
P2 = {p["display_name"]: p["total"] for p in c.get(f"/matches/{m1['id']}", headers=admin).json()["players"]}
check("re-refresh keeps overrides + field sheet", P2 == {k: v["total"] for k, v in P.items()})

check("publish", c.post(f"/matches/{m1['id']}/publish", headers=admin).json()["status"] == "published")
check("refresh blocked after publish", c.post(f"/matches/{m1['id']}/ingest", json={"payload": M1},
                                             headers=admin).status_code == 409)
check("field sheet blocked after publish", c.put(f"/matches/{m1['id']}/field-sheet", json={"counts": {}},
                                                headers=admin).status_code == 409)

# ---- match 2 (January) with different numbers, then rule change ----
M2 = copy.deepcopy(M1)
M2["match_ref"] = "CH-1002"
M2["innings"][0]["batting"][1].update(runs=78, balls=41)   # Rohit 78
M2["innings"][1]["bowling"][1].update(wides=0, runs=12)    # Dev tidy
m2 = c.post(f"/teams/{tid}/matches", json={"played_at": "2027-01-09", "season": "Winter 26"}, headers=admin).json()
c.post(f"/matches/{m2['id']}/ingest", json={"payload": M2}, headers=admin)
c.post(f"/matches/{m2['id']}/publish", headers=admin)
m3 = c.post(f"/teams/{tid}/matches", json={"played_at": "2027-01-20"}, headers=admin).json()
c.post(f"/matches/{m3['id']}/ingest", json={"payload": M2}, headers=admin)  # left as draft

# promote Rohit to admin, he edits rules
check("promote Rohit to admin", c.patch(f"/players/{rohit_pid}", json={"role": "admin"},
                                       headers=admin).json()["role"] == "admin")
rules = c.get(f"/teams/{tid}/rules", headers=rohit_h).json()["rules"]
for r in rules["rules"]:
    if r["id"] == "manual_dropped_catch":
        r["points"] = -15
rules["rules"].append({"id": "manual_direct_hit", "label": "Direct hit", "kind": "manual", "points": 3})
rv = c.put(f"/teams/{tid}/rules", json={"rules": rules}, headers=rohit_h)
check("co-admin edits rules -> v2", rv.status_code == 200 and rv.json()["version"] == 2)
check("member (Kunal) can't edit rules", c.put(f"/teams/{tid}/rules", json={"rules": rules},
                                              headers=kunal_h).status_code == 403)
bad = copy.deepcopy(rules)
bad["rules"].append({"id": "evil", "label": "x", "kind": "threshold", "metric": "__import__('os')", "op": ">",
                     "value": 0, "points": 1})
check("unsafe rule rejected", c.put(f"/teams/{tid}/rules", json={"rules": bad}, headers=admin).status_code == 422)
check("custom manual rule shows in field sheet",
      any(r["id"] == "manual_direct_hit" for r in c.get(f"/matches/{m3['id']}/field-sheet", headers=admin).json()["rules"]))

# ---- dashboard ----
dec = c.get(f"/teams/{tid}/dashboard?month=2026-12", headers=kunal_h).json()
check("Dec dashboard: 1 match", dec["summary"]["matches"] == 1)
check("Dec top 1 is Vivek (40)", dec["top3"][0]["display_name"] == "Vivek Shah" and dec["top3"][0]["points"] == 40)
check("published match kept old dropped-catch value",
      next(r for r in dec["by_rule"] if r["rule_id"] == "manual_dropped_catch")["points"] == -10)
check("category split adds up", abs(sum(dec["by_category"].values()) - dec["summary"]["total_points"]) < 1e-9)
check("highlights: misfields = Rohit", dec["highlights"]["misfields"]["players"][0]["display_name"] == "Rohit Sharma")
jan = c.get(f"/teams/{tid}/dashboard?from_date=2027-01-01&to_date=2027-01-31", headers=kunal_h).json()
check("Jan range excludes draft", jan["summary"]["matches"] == 1)
check("Jan most runs = Rohit 78", jan["highlights"]["runs"]["players"][0]["display_name"] == "Rohit Sharma"
      and jan["highlights"]["runs"]["value"] == 78)
alltime = c.get(f"/teams/{tid}/dashboard?season=Winter 26", headers=kunal_h).json()
check("season dashboard: 2 published", alltime["summary"]["matches"] == 2)
check("months list", alltime["months"] == ["2027-01", "2026-12"], alltime["months"])
check("drafts included on request",
      c.get(f"/teams/{tid}/dashboard?include_drafts=true", headers=kunal_h).json()["summary"]["matches"] == 3)
lb = c.get(f"/teams/{tid}/leaderboard", headers=kunal_h).json()
check("leaderboard matches dashboard", [(r["display_name"], r["points"]) for r in lb][:3] ==
      [(r["display_name"], r["points"]) for r in alltime["leaderboard"]][:3])
hist = c.get(f"/players/{rohit_pid}/history", headers=kunal_h).json()
check("Rohit history: 2 matches", len(hist["matches"]) == 2)

# ---- admin safety ----
check("last-admin guard on demote all", c.patch(f"/players/{rohit_pid}", json={"role": "member"},
                                                headers=admin).status_code == 200)
me_pid = c.get(f"/teams/{tid}", headers=admin).json()["my_player_id"]
check("can't demote last admin", c.patch(f"/players/{me_pid}", json={"role": "member"},
                                         headers=admin).status_code == 409)
check("reopen + rescore with new rules",
      c.post(f"/matches/{m1['id']}/reopen", headers=admin).json()["status"] == "draft")
P3 = {p["display_name"]: p["total"] for p in c.get(f"/matches/{m1['id']}", headers=admin).json()["players"]}
check("reopened match uses -15 dropped catch", P3["Rohit Sharma"] == -20, P3)

audit_ok = c.get("/docs").status_code == 200
check("Swagger docs up", audit_ok)

fails = [r for r in results if not r[1]]
print(f"\n{len(results) - len(fails)}/{len(results)} checks passed")
sys.exit(1 if fails else 0)
