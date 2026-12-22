# CreasePoints

Player points for cricket teams. Every run, wicket, catch and misfield counts toward each player's own score.

- Auto points from CricHeroes scorecards (extracted on the admin's phone)
- Manual on-field events tagged by admins: dropped catches, misfields for 4/6, brilliant catches, or any custom event
- Team-editable rules and point weights, versioned
- Phone OTP login, team codes and WhatsApp invite links
- Field sheet on each match for misfields, dropped and brilliant catches
- Monthly / date-range dashboard: top 3, points split, highlights, match trend
- Match breakdowns, player history and season leaderboard

## Get the app

Android: download `CreasePoints.apk` from the [latest release](https://github.com/Vivek-C-Shah/crease-points/releases/latest). Step by step: [docs/INSTALL_ANDROID.md](docs/INSTALL_ANDROID.md).

The API runs free on Cloudflare Workers + D1 at `https://creasepoints-api.fintrack-money.workers.dev`. How it is deployed: [worker/README.md](worker/README.md).

## Repo layout

```
app/                Expo app (admins and members), see app/README.md
worker/             Cloudflare Worker + D1: the deployed API (TypeScript port of backend/)
backend/app/        FastAPI app (auth, teams, invites, matches, rules, leaderboard); reference + local dev
backend/scoring/    rules engine + default rules
backend/tests/      engine, adapter and API tests (the API tests also run against the worker)
mobile/             CricHeroes scorecard extractor for the app's WebView, with page fixtures
db/schema.sql       PostgreSQL DDL (generated from models)
docs/               PRD, architecture, API, rules engine, CricHeroes notes
```

## Run locally

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest -q                       # 60 tests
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

App on your phone (Expo Go):

```bash
cd app && npm install
cp .env.example .env.local                # EXPO_PUBLIC_API_URL=http://<laptop LAN IP>:8000
npm start
```

Extractor fixture tests: `cd mobile && npm install && npm test`.

In dev, `POST /auth/otp/start` returns the code as `dev_code`. Set `OTP_PROVIDER=msg91` and `OTP_DEV_ECHO=false` for real SMS.

## Docs

- [PRD](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API reference](docs/API.md)
- [Rules engine](docs/RULES_ENGINE.md)
- [CricHeroes data](docs/CRICHEROES.md)
- [Deploying the API](worker/README.md)
- [Installing on Android](docs/INSTALL_ANDROID.md)

## Status

| Milestone | State |
|---|---|
| M1 Scoring engine, rules, schema | Done |
| M2 Backend API | Done |
| M3 Scorecard adapter + phone extractor | Done. Calibrated on a real CricHeroes page captured on a phone (reads the page's embedded scorecard data) |
| M4 Expo app | Built and running on a phone via Expo Go. Includes the Ranking tab (current month by default), the WhatsApp match summary, and the cricket themed redesign (floating tab bar, colour, animations) |
| Free deploy | Done. API on Cloudflare Workers + D1 (TypeScript port, same contract tests pass), team code sign-in, Android APK on GitHub Releases |
| M5 Beta with a real team | Next |
