"""Team-code login gate (worker only, LOGIN_MODE=team_code). Run against a worker started with:
    npx wrangler dev --port 8788 --var LOGIN_MODE:team_code --var BOOTSTRAP_CODE:LETMEIN
    CREASE_API_URL=http://127.0.0.1:8788 CREASE_LOGIN_MODE=team_code pytest tests/test_login_gate.py
"""
import os

import pytest

pytestmark = pytest.mark.skipif(os.environ.get("CREASE_LOGIN_MODE") != "team_code",
                                reason="needs a worker running with LOGIN_MODE=team_code")


def sign_in(client, phone, name=None, **codes):
    r = client.post("/auth/otp/start", json={"phone": phone, **codes})
    if r.status_code != 200:
        return r
    code = r.json()["dev_code"]
    return client.post("/auth/otp/verify", json={"phone": phone, "code": code, "name": name})


def auth(r):
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_gate(client):
    assert client.get("/auth/config").json()["login_mode"] == "team_code"
    # Strangers get nothing: no code, a wrong team code
    assert client.post("/auth/otp/start", json={"phone": "9000000001"}).status_code == 403
    assert client.post("/auth/otp/start", json={"phone": "9000000001", "team_code": "NOPE42"}).status_code == 403

    # First admin uses the bootstrap secret, creates a team and sees its code
    admin = auth(sign_in(client, "9876543210", "Vivek", team_code="letmein"))
    team = client.post("/teams", json={"name": "Spartans"}, headers=admin).json()
    code = team["join_code"]
    assert code and len(code) == 6

    # A player with the team code signs in and is already in the team as a member
    member = auth(sign_in(client, "9111111111", "Rohit", team_code=code.lower()))
    teams = client.get("/teams", headers=member).json()
    assert [(t["name"], t["my_role"], t["join_code"]) for t in teams] == [("Spartans", "member", None)]

    # Existing users still need a code of one of their teams: knowing a phone is not enough
    assert client.post("/auth/otp/start", json={"phone": "9111111111"}).status_code == 403
    auth(sign_in(client, "9111111111", team_code=code))

    # Invite links also work as the code, and a phone-locked invite only for that phone
    inv = client.post(f"/teams/{team['id']}/invites", json={"phone": "9222222222"}, headers=admin).json()
    assert client.post("/auth/otp/start", json={"phone": "9333333333", "invite_token": inv["token"]}).status_code == 403
    invited = auth(sign_in(client, "9222222222", "Kunal", invite_token=inv["token"]))
    assert client.post(f"/invites/{inv['token']}/accept", headers=invited).json()["my_role"] == "member"

    # Rotating the code locks out the old one; only admins can rotate
    assert client.post(f"/teams/{team['id']}/join-code", headers=member).status_code == 403
    new = client.post(f"/teams/{team['id']}/join-code", headers=admin).json()["join_code"]
    assert new != code
    assert client.post("/auth/otp/start", json={"phone": "9444444444", "team_code": code}).status_code == 403
    assert client.post("/auth/otp/start", json={"phone": "9444444444", "team_code": new}).status_code == 200
