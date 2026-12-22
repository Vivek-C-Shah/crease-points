import os

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["JWT_SECRET"] = "test-secret-that-is-at-least-32-bytes-long"
os.environ["OTP_PROVIDER"] = "dev"
os.environ["OTP_DEV_ECHO"] = "true"

import pytest
from fastapi.testclient import TestClient

from app.db import Base, engine
from app.main import create_app

# Set CREASE_API_URL (e.g. http://127.0.0.1:8787) to run the same HTTP tests against the
# Cloudflare Worker in worker/ (`npx wrangler dev`, with DEV_RESET=true in worker/.dev.vars).
REMOTE = os.environ.get("CREASE_API_URL")


@pytest.fixture()
def client():
    if REMOTE:
        import httpx
        with httpx.Client(base_url=REMOTE, timeout=30) as c:
            assert c.post("/dev/reset").status_code == 200, "start the worker with DEV_RESET=true"
            yield c
        return
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with TestClient(create_app(create_tables=False)) as c:
        yield c


def login(client, phone: str, name: str) -> dict:
    code = client.post("/auth/otp/start", json={"phone": phone}).json()["dev_code"]
    r = client.post("/auth/otp/verify", json={"phone": phone, "code": code, "name": name})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
