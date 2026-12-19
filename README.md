# CreasePoints

Player points for cricket teams. Every run, wicket, catch and misfield counts toward each player's own score.

- Auto points from CricHeroes scorecards (extracted on the admin's phone)
- Manual on-field events tagged by admins: dropped catches, misfields for 4/6, brilliant catches, or any custom event
- Team-editable rules and point weights, versioned
- Phone OTP login and WhatsApp invite links
- Field sheet on each match for misfields, dropped and brilliant catches
- Monthly / date-range dashboard: top 3, points split, highlights, match trend
- Match breakdowns, player history and season leaderboard

## Repo layout

```
backend/app/        FastAPI app (auth, teams, invites, matches, rules, leaderboard)
backend/scoring/    rules engine + default rules
backend/tests/      engine, adapter and API tests
mobile/             CricHeroes scorecard extractor for the app's WebView
db/schema.sql       PostgreSQL DDL (generated from models)
docs/               PRD, architecture, API, rules engine, CricHeroes notes
```

## Run locally

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest -q                       # 53 tests
uvicorn app.main:app --reload             # SQLite by default; docs at http://localhost:8000/docs
```

With Postgres:

```bash
cp backend/.env.example backend/.env      # set JWT_SECRET
docker compose up --build
```

Live end-to-end check (62 checks over real HTTP; server must run with `OTP_PROVIDER=dev`):

```bash
python backend/scripts/e2e_live.py http://localhost:8000
```

In dev, `POST /auth/otp/start` returns the code as `dev_code`. Set `OTP_PROVIDER=msg91` and `OTP_DEV_ECHO=false` for real SMS.

## Docs

- [PRD](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API reference](docs/API.md)
- [Rules engine](docs/RULES_ENGINE.md)
- [CricHeroes data](docs/CRICHEROES.md)

## Status

| Milestone | State |
|---|---|
| M1 Scoring engine, rules, schema | Done |
| M2 Backend API | Done |
| M3 Scorecard adapter + phone extractor | Done (extractor needs calibration on real pages) |
| M4 Expo app | Next |
| M5 Beta with a real team | Later |
