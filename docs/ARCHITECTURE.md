# Architecture

## Overview

```
Expo app (admin + member)
        │  HTTPS / JSON
        ▼
FastAPI backend ── PostgreSQL
        │
        ├── Celery/Redis worker ── CricHeroes adapter
        └── scoring engine (pure Python)
```

| Part | Choice |
|---|---|
| Mobile | Expo (React Native, TypeScript), EAS builds |
| API | FastAPI |
| DB | PostgreSQL (`db/schema.sql`) |
| Jobs | Celery + Redis for scorecard fetches |
| Auth | Phone OTP (Firebase Auth or MSG91), backend issues JWT |
| Hosting | Any container host (Docker) |

## Match flow

1. Admin taps **Refresh** → `POST /matches/{id}/refresh` queues a fetch job.
2. Worker calls the adapter, stores `raw_scorecard`, upserts `player_match_stats`.
3. Worker rescores: loads stats + manual events + active ruleset, runs `score_match`, replaces the match's rows in `points_ledger`.
4. Admin adds manual events → rescore (sync; it is fast).
5. Admin publishes → `status = published`, `ruleset_id` frozen.

## Scorecard adapter

```python
class ScorecardAdapter(Protocol):
    def list_matches(self, team_ref: str) -> list[MatchSummary]: ...
    def fetch(self, match_ref: str) -> NormalizedScorecard: ...
```

`NormalizedScorecard` holds, per player, the fields in `engine.RAW_FIELDS`:
runs, balls_faced, fours, sixes, balls_bowled, runs_conceded, wickets, maidens, wides, no_balls, catches, stumpings, run_outs, joint_run_outs.

Implementations:
- `CricHeroesAdapter`: reads the public match scorecard. Parses dismissals (`c X b Y`, `run out (A/B)`, `st X`) into fielding credits. Must be defensive and versioned.
- `ManualAdapter`: admin enters the stats.

## API sketch

| Method | Path | Who |
|---|---|---|
| POST | `/auth/otp/start`, `/auth/otp/verify` | anyone |
| POST | `/teams` | user |
| POST | `/teams/{id}/invites` | admin |
| POST | `/invites/{token}/accept` | user |
| GET/PATCH | `/teams/{id}/players` | member / admin |
| POST | `/players/{id}/claim` | member |
| GET | `/teams/{id}/matches` | member |
| POST | `/teams/{id}/matches` (from URL) | admin |
| POST | `/matches/{id}/refresh` | admin |
| PATCH | `/matches/{id}/stats/{player_id}` | admin |
| POST/DELETE | `/matches/{id}/events` | admin |
| POST | `/matches/{id}/publish`, `/matches/{id}/rescore` | admin |
| GET | `/matches/{id}/points` | member |
| GET/PUT | `/teams/{id}/rules` | member / admin |
| GET | `/teams/{id}/leaderboard?season=` | member |

## Security notes

- Rules are data, never code. The engine accepts only allow-listed metrics, operators and rule kinds.
- Admin-only endpoints check `players.role = 'admin'` for that team.
- Invite tokens are random (128-bit), expiring, with use counts.
