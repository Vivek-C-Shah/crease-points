# CreasePoints API on Cloudflare Workers + D1

The deployed API. A TypeScript port of `backend/` with the same routes, JSON and error
messages, so the app works with either. Scoring rules stay data: the engine reads
`backend/scoring/rules_default.json` and keeps the same metric, operator and rule-kind allow-lists.

Live: `https://creasepoints-api.fintrack-money.workers.dev` (`/health` returns `{"ok":true}`).

## Why a TypeScript port

A Python Worker was tried first. Every request worked, but each used 14 to 161 ms of CPU against
the free plan's 10 ms. The TypeScript Worker uses 5 to 12 ms for normal reads. Admin writes are
heavier (scorecard ingest 26 to 36 ms, publish about 16 ms) but rare, and all of them succeeded in
testing. If Cloudflare ever answers with error 1102 (CPU limit), Workers Paid ($5/month) lifts the limit.

## Free plan limits that matter

| Limit | Free | CreasePoints use |
|---|---|---|
| Worker requests | 100,000 / day | a team of 20 uses a few hundred |
| D1 reads | 5 million rows / day | dashboard reads a few hundred rows |
| D1 writes | 100,000 rows / day | one scorecard ingest writes about 50 |
| D1 storage | 5 GB | a season is well under 10 MB |

## Sign-in without SMS

`OTP_PROVIDER=dev` with `OTP_DEV_ECHO=true` shows the code in the app instead of sending an SMS (SMS
costs money). Because of that, `LOGIN_MODE=team_code` asks for a code on every sign-in:

- the team's 6-character **team code** (admins see it on the Invite screen and can share or rotate it)
- or a WhatsApp **invite link**
- or the **bootstrap code** (a secret, for the very first admin before any team exists)

Strangers cannot get in. Someone who has your team code and knows a teammate's number could still
sign in as that teammate, so treat the code like a group password and rotate it if it leaks.
For real phone verification set `OTP_PROVIDER=msg91`, `OTP_DEV_ECHO=false` and the `MSG91_AUTH_KEY` /
`MSG91_TEMPLATE_ID` secrets.

## Deploy from scratch

```bash
cd worker
npm install
npx wrangler login                                   # once
npx wrangler d1 create creasepoints                  # copy database_id into wrangler.jsonc
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))" | npx wrangler secret put JWT_SECRET
echo "PICK-A-LONG-SECRET" | npx wrangler secret put BOOTSTRAP_CODE
```

Then set `PUBLIC_URL` (the workers.dev URL, used in invite links) and `APK_URL` in `wrangler.jsonc`
and deploy again. The app gets the URL at build time from `EXPO_PUBLIC_API_URL` in `app/eas.json`.

Never set `DEV_RESET` in production: it enables `POST /dev/reset`, which wipes every table.
Changing `JWT_SECRET` signs everyone out.

## Schema changes

Add `migrations/000N_name.sql`, run it locally (`npm run db:migrate:local`), then
`npm run db:migrate:remote` before deploying code that needs it.

## Test

```bash
npm run typecheck
npm test                                             # vitest: engine + scorecard adapter (51)

# Contract tests: the Python API tests against the worker
printf 'JWT_SECRET=local-test-secret-0123456789abcdef\nLOGIN_MODE=open\nDEV_RESET=true\n' > .dev.vars
npm run db:migrate:local && npx wrangler dev --port 8787
cd ../backend && CREASE_API_URL=http://127.0.0.1:8787 python -m pytest -q      # 59 passed, 1 skipped

# Team code gate
npx wrangler dev --port 8788 --var LOGIN_MODE:team_code --var BOOTSTRAP_CODE:LETMEIN --persist-to .wrangler/gate
npx wrangler d1 migrations apply DB --local --persist-to .wrangler/gate
cd ../backend && CREASE_API_URL=http://127.0.0.1:8788 CREASE_LOGIN_MODE=team_code python -m pytest -q tests/test_login_gate.py
```

## Not on the worker

`POST /matches/{id}/capture` (saving raw CricHeroes pages to disk for extractor calibration)
always answers 404 here. Use the Python backend with `CAPTURE_DIR` for that.
