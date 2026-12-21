# API reference

Base URL: `http://localhost:8000`. Interactive docs at `/docs` (Swagger) when the server runs.
All endpoints except `/auth/otp/*`, `GET /invites/{token}` and `/health` need `Authorization: Bearer <token>`.

## Auth

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/auth/otp/start` | `{phone}` | 10-digit numbers become +91. Max 5 codes per hour per phone. Dev mode returns `dev_code`. |
| POST | `/auth/otp/verify` | `{phone, code, name?}` | Returns `{access_token, user}`. Creates the user on first login. |
| GET / PATCH | `/auth/me` | `{name}` | |

## Teams and players

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/teams` | any user | `{name, cricheroes_team_name?, cricheroes_team_id?}`. Creator becomes admin; default rules are v1. |
| GET | `/teams` | user | Teams I belong to, with `my_role`, `my_player_id` |
| GET / PATCH | `/teams/{id}` | member / admin | |
| POST | `/teams/{id}/leave` | member | Last admin cannot leave |
| GET | `/teams/{id}/players` | member | |
| POST | `/teams/{id}/players` | admin | Add a squad player who isn't on the app |
| PATCH | `/players/{id}` | admin | Rename, set CricHeroes id, aliases, `role` (admin/member) |
| POST | `/teams/{id}/players/merge` | admin | `{from_player_id, into_player_id}` for duplicate scorecard names |
| POST | `/players/{id}/claim` | member | "This scorecard player is me" |
| GET | `/players/{id}/history` | member | Published matches and total |

## Invites

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/teams/{id}/invites` | admin | `{phone?, player_id?, max_uses=1, expires_in_hours=72}` → `{link, whatsapp_url, message}` |
| GET | `/invites/{token}` | public | Preview: team name, validity |
| POST | `/invites/{token}/accept` | user | Phone-locked invites only work for that number |
| DELETE | `/teams/{id}/invites/{token}` | admin | Revoke |

`whatsapp_url` is `https://wa.me/?text=...` (or `wa.me/<number>` when phone-locked). Open it with `Linking.openURL`.

## Matches

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/teams/{id}/matches` | admin | `{opponent?, played_at?, season?, source_url?, cricheroes_match_id?}` |
| GET | `/teams/{id}/matches?season=` | member | |
| GET | `/matches/{id}` | member | Players with total, rule-by-rule rows, stats (scorecard + corrections) and `overrides` (just the admin corrections); manual events; available manual rules |
| PATCH / DELETE | `/matches/{id}` | admin | Delete only drafts |
| POST | `/matches/{id}/ingest` | admin | `{payload: ScorecardPayload, our_team?}` = **Refresh**. Returns warnings (unmatched fielders etc.) |
| PUT | `/matches/{id}/stats/{player_id}` | admin | `{overrides: {runs: 31}}` admin corrections, kept across refreshes. `{}` clears |
| POST | `/matches/{id}/events` | admin | `{player_id, rule_id, count=1, note?}`; `rule_id` must be an enabled manual rule |
| DELETE | `/matches/{id}/events/{event_id}` | admin | |
| POST | `/matches/{id}/publish` | admin | Locks the match and freezes its rules version |
| POST | `/matches/{id}/reopen` | admin | Back to draft (rescored with current rules) |
| POST | `/matches/{id}/rescore?use_active_rules=` | admin | Re-apply rules to a published match |
| GET | `/matches/{id}/field-sheet` | member | Grid for the match page: squad (players in the match first) x manual rules, with current counts |
| PUT | `/matches/{id}/field-sheet` | admin | `{counts: {player_id: {rule_id: n}}}` saves the whole grid at once. Counts are absolute (0 clears). Drafts only |
| POST | `/matches/{id}/capture` | admin | Dev only, 404 unless the server has `CAPTURE_DIR`. `{html, url?, title?, extracted?}` saves the rendered scorecard page as `<match>-<time>.html` + `.json` for extractor fixtures |

### Field sheet

After Refresh, the match page shows the field sheet: one row per player, one +/- stepper per manual rule (dropped catch, misfield for 4/6, brilliant catch, plus any custom manual rules). Saving sends only the changed cells; the match rescores right away.

## Rules

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/teams/{id}/rules` | member | Active ruleset |
| GET | `/teams/{id}/rules/versions` | member | History |
| PUT | `/teams/{id}/rules` | admin | `{rules: {...}}` → new version; all drafts rescored. 422 with reason if invalid |
| POST | `/teams/{id}/rules/reset` | admin | Back to defaults as a new version |

Rule format: [RULES_ENGINE.md](RULES_ENGINE.md).

## Dashboard

`GET /teams/{id}/dashboard`

| Param | Meaning |
|---|---|
| `month` | `YYYY-MM`; overrides from/to |
| `from_date`, `to_date` | Inclusive date range (match date = `played_at`, else created date) |
| `season` | Season label |
| `include_drafts` | Default false: published matches only |

Response:

| Field | Contents |
|---|---|
| `months` | Months that have matches, newest first (for the month picker) |
| `summary` | matches, players, total / bonus / penalty points, average team points per match |
| `top3` | Ranked players (ties share a rank, so this can hold more than 3) |
| `leaderboard` | Every player: points, matches, average, bonus, penalties, points by category, best match |
| `by_category` | Team points split into batting / bowling / fielding / other |
| `by_rule` | Points and counts per rule (e.g. total wides penalties, dropped catches) |
| `highlights` | Most runs, wickets, catches, maidens, sixes, brilliant catches, dropped catches, misfields, penalty points, best single match |
| `matches` | Per-match trend: date, opponent, team points, MVP |

Categories come from each rule's optional `category` field, else inferred from its metric. Manual rules default to fielding.

## Leaderboard

`GET /teams/{id}/leaderboard?season=` → `[{player_id, display_name, points, matches}]`, published matches only.
