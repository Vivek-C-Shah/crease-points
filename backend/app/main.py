import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401  (register tables)
from .config import settings
from .db import Base, engine
from .routers import auth, dashboard, dev, matches, teams

logging.basicConfig(level=logging.INFO)


def create_app(create_tables: bool = True) -> FastAPI:
    if settings.otp_provider != "dev" and settings.jwt_secret.startswith("dev-only"):
        raise RuntimeError("Set JWT_SECRET before running with a real OTP provider")
    app = FastAPI(title="CreasePoints API", version="0.2.0")
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
    if create_tables:
        Base.metadata.create_all(engine)
    app.include_router(auth.router)
    app.include_router(teams.router)
    app.include_router(matches.router)
    app.include_router(dashboard.router)
    app.include_router(dev.router)

    @app.get("/health")
    def health():
        return {"ok": True}

    return app


app = create_app()
