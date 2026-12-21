# Architecture

## Overview

```
Expo app (admin + member)
  │   └─ WebView + scorecard-extractor.js ──► CricHeroes page (on the phone)
  │  HTTPS / JSON
  ▼
FastAPI backend ── PostgreSQL
  ├── adapters/scorecard.py   payload → per-player stats, fielding credits
  ├── services/core.py        rules versions, ingest, rescoring, player merge, audit
  └── scoring/engine.py       pure rules engine
```

| Part | Choice |
|---|---|
| Mobile | Expo (React Native, TypeScript), `react-native-webview` for Refresh |
| API | FastAPI, SQLAlchemy 2 |
| DB | PostgreSQL in prod, SQLite for tests. DDL in `db/schema.sql` (generated) |
| Auth | Phone OTP (dev provider or MSG91) → JWT (HS256) |
| Deploy | Docker / docker-compose |

Scoring is fast and deterministic, so it runs inline on each change. A job queue is only needed if a server-side scorecard feed is added later.

## App layout

```
app/
  src/app/           Expo Router routes: sign-in, teams, invite/[token], team/[teamId]/(tabs) and stacks
  src/lib/api.ts     typed client; every response is parsed with a Zod schema (src/lib/schemas.ts)
  src/lib/auth.tsx   JWT in expo-secure-store, Stack.Protected guard, invite opened before sign-in
  src/lib/refresh.ts builds the script injected into the CricHeroes WebView
```

Refresh in the app: the match's CricHeroes URL loads in a `react-native-webview` that stays mounted (hidden unless the admin taps Show page). The injected script runs `mobile/scorecard-extractor.js` once a second until it finds the tables (25 s limit), then posts one message. The admin reviews the innings, confirms which side is theirs, and the app calls `/ingest`. Typing the scorecard as JSON is the fallback.

## Backend layout

```
backend/
  app/
    main.py            app factory, routers, CORS
    config.py          env settings
    db.py              engine, session
    models.py          tables
    schemas.py         request / response models
    security.py        phone normalise, JWT, team role checks
    routers/           auth.py, teams.py, matches.py
    services/          otp.py, core.py
    adapters/          scorecard.py
  scoring/             engine.py, rules_default.json
  scripts/dump_schema.py
  tests/
```

## Data model

| Table | Purpose |
|---|---|
| users | Phone-verified accounts |
| otp_codes | Hashed codes, expiry, attempts |
| teams | Team and its CricHeroes name / id |
| players | Squad members. Exist before sign-up; `user_id` set when joined/claimed. `role` admin/member. `aliases` for other scorecard spellings |
| invites | Tokens for WhatsApp links; optional phone lock and pre-mapped player |
| rulesets | Versioned rules JSON, one active per team |
| matches | Draft / published, frozen `ruleset_id`, raw payload, ingest warnings |
| player_match_stats | `stats` from scorecard + `overrides` from admins |
| manual_events | Admin-tagged field events |
| points_ledger | Engine output, one row per player per rule; rebuilt on rescore |
| audit_log | Every change with actor and time |

## Key behaviours

- **Refresh** (`/ingest`) rewrites scorecard stats only. Overrides and manual events stay.
- **Rescore** runs after any ingest, override, event change or rules change (drafts).
- **Publish** freezes the rules version. Published matches change only through explicit rescore or reopen.
- **Claim / merge** move stats, events and ledger rows to one player and keep the old name as an alias.
- **Admin safety**: a team always keeps at least one admin.

## Security

- Rules are data. The engine allow-lists metrics, operators and rule kinds.
- OTPs are HMAC-hashed, expire, cap attempts and cap sends per hour.
- Invite tokens are 128-bit random with expiry, use limits, revoke and optional phone lock.
- The app refuses to start with a real OTP provider and the default JWT secret.
- Team data is only visible to members; outsiders get 404.
