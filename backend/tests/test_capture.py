import json

import pytest

from tests.conftest import REMOTE, login
from tests.test_api import setup_team


def test_capture_off_by_default(client, monkeypatch):
    monkeypatch.delenv("CAPTURE_DIR", raising=False)
    admin, team = setup_team(client)
    m = client.post(f"/teams/{team['id']}/matches", json={}, headers=admin).json()
    r = client.post(f"/matches/{m['id']}/capture", json={"html": "<html></html>"}, headers=admin)
    assert r.status_code == 404


@pytest.mark.skipif(bool(REMOTE), reason="the Worker has no disk; capture is local-only")
def test_capture_saves_page_for_admins_only(client, monkeypatch, tmp_path):
    monkeypatch.setenv("CAPTURE_DIR", str(tmp_path))
    admin, team = setup_team(client)
    m = client.post(f"/teams/{team['id']}/matches", json={"cricheroes_match_id": "9001"}, headers=admin).json()
    body = {"url": "https://cricheroes.com/scorecard/9001/x", "title": "A vs B",
            "html": "<html><body>card</body></html>", "extracted": {"ok": False}}

    outsider = login(client, "9000000001", "Outsider")
    assert client.post(f"/matches/{m['id']}/capture", json=body, headers=outsider).status_code in (403, 404)

    r = client.post(f"/matches/{m['id']}/capture", json=body, headers=admin)
    assert r.status_code == 201, r.text
    stem = r.json()["saved"]
    assert stem.startswith("9001-")
    assert (tmp_path / f"{stem}.html").read_text(encoding="utf-8") == body["html"]
    meta = json.loads((tmp_path / f"{stem}.json").read_text(encoding="utf-8"))
    assert meta["title"] == "A vs B" and meta["extracted"] == {"ok": False}
