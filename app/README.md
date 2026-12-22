# CreasePoints app

Expo (SDK 58) app for admins and members. TypeScript, Expo Router, TanStack Query, Zod.

## Run it on your phone

1. Start the API on your laptop so the phone can reach it (same Wi-Fi):

   ```bash
   cd backend
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```

2. Point the app at your laptop's LAN IP (`ipconfig` on Windows, look for IPv4):

   ```bash
   cd app
   cp .env.example .env.local      # set EXPO_PUBLIC_API_URL=http://192.168.x.x:8000
   npm install
   npm start                       # scan the QR code with Expo Go
   ```

   Everything the app uses (secure store, WebView, clipboard, sharing) is in Expo Go.
   The `creasepoints://` scheme for invite links needs a development build (`npx expo run:android`
   or an EAS build); in Expo Go open invites from inside the app instead.

3. Sign in with any number. With the dev OTP provider the code is shown on screen.

On Windows, allow Python through the firewall for private networks if the phone can't connect.

## Capturing real CricHeroes pages (extractor calibration)

The extractor (`mobile/scorecard-extractor.js`) has only been tested on a mock page. To collect real ones:

1. Run the API with a capture folder:

   ```bash
   cd backend
   CAPTURE_DIR=../mobile/fixtures uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```

   (PowerShell: `$env:CAPTURE_DIR="../mobile/fixtures"; uvicorn app.main:app --host 0.0.0.0 --port 8000`)

2. In the app: create a match with a real CricHeroes scorecard link, open **Refresh scorecard**,
   turn on **Save page for calibration**.
3. Each load saves `<match>-<time>.html` and `.json` into `mobile/fixtures/`, even when extraction fails.
4. `cd mobile && npm test` runs the extractor on every saved page.

Never set `CAPTURE_DIR` in production.

## Layout

```
src/app/                    routes (Expo Router)
  sign-in.tsx               phone OTP
  index.tsx                 your teams
  invite/[token].tsx        invite preview and accept (deep link target)
  team/[teamId]/(tabs)/     home, ranking, matches, squad, more
  team/[teamId]/match/      new, detail, refresh (WebView), manual entry, field sheet, stat corrections
  team/[teamId]/rules/      rules list and editor
  team/[teamId]/player/     player profile, claim, merge, roles
src/lib/                    API client, Zod schemas, auth, query hooks, Refresh script builder
src/components/             UI kit, charts, theme, icons, tab bar, cricket animations
scripts/sync-extractor.js   embeds mobile/scorecard-extractor.js (runs before npm start)
```

## Look and feel

Cricket palette (pitch green, ball red, scoreboard navy, trophy gold on cream), Barlow Condensed
for headings and numbers, and one icon set (SF Symbols on iOS, Material Symbols on Android and web).
The tokens live in `src/components/theme.ts`; the full style lock, with contrast checks, is in
`.tastemaker/style-lock.md` at the repo root. Change colours there, not inline in screens.

Motion uses Reanimated and runs in Expo Go: a bouncing ball while loading, a ball knocking the
stumps on empty screens, a podium that grows, rows that fade up, and a tab bar highlight that
springs between tabs. All of it respects the phone's reduce motion setting.

Members get read-only screens; admin actions are hidden unless `my_role` is `admin`.
The server still enforces every permission.

## Checks

```bash
npm run typecheck
npm run lint
npm test                    # unit tests + the injected Refresh script against the mock page
# Contract test: every API response through the app's Zod schemas, against a live server
#   (in backend/) OTP_PROVIDER=dev uvicorn app.main:app --port 8010
CONTRACT_API_URL=http://localhost:8010 npx jest contract
```

## Android APK (free, EAS cloud build)

`eas.json` has a `preview` profile that builds an installable APK pointed at the live API
(`EXPO_PUBLIC_API_URL` is set there, so `.env.local` does not leak into builds). The
`expo-build-properties` plugin in `app.json` limits native code to `arm64-v8a`, which every current
phone uses; that roughly halves the download. Remove `buildArchs` to support 32-bit phones or x86
emulators.

```bash
npx eas-cli login                                    # once
npx eas-cli build -p android --profile preview       # about 15 minutes on the free queue
```

Download the `.apk` from the build page, rename it `CreasePoints.apk` and attach it to a GitHub
release (`gh release create vX.Y.Z CreasePoints.apk`). The install link in the docs and in the app's
team code message always points at the latest release. The signing key lives on Expo's servers
(`eas credentials`), so every build can update the previous one in place.

Icons are drawn by `scripts/make_icons.py` (Pillow): `python scripts/make_icons.py assets/images`.
