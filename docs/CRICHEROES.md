# Getting scorecards from CricHeroes

## Why the phone does the fetching

CricHeroes has no public developer API, and cricheroes.com is behind Cloudflare. A test from a cloud browser on 2026-12-19 got "Sorry, you have been blocked" on the first page load. A backend scraper running on a server would hit the same wall.

So **Refresh** works like this:

1. The admin opens the match in the app and taps Refresh.
2. The app opens the CricHeroes scorecard URL in a hidden `react-native-webview`. This is a normal page view from the admin's own phone and network.
3. `mobile/scorecard-extractor.js` is injected. It reads the rendered batting and bowling tables and posts a `ScorecardPayload` to the app.
4. The app sends it to `POST /matches/{id}/ingest`.
5. The backend picks our side, builds each player's stats, gives fielding credit from dismissal text, scores, and returns warnings.

If extraction fails, the admin can enter the same payload by hand (manual entry screen), so a CricHeroes layout change never blocks a match.

> Check CricHeroes' terms of use before launch, and consider asking them for partner / API access. The adapter boundary (`ScorecardPayload`) means swapping in an official feed later changes nothing else.

## Payload

```json
{
  "source": "cricheroes",
  "match_ref": "9001",
  "url": "https://cricheroes.com/scorecard/9001/...",
  "innings": [{
    "batting_team": "Spartans XI",
    "bowling_team": "Rivals",
    "batting": [{"name": "Vivek Shah", "player_ref": "111", "dismissal": "c X b Y",
                 "runs": 52, "balls": 30, "fours": 6, "sixes": 2}],
    "bowling": [{"name": "Z Bowler", "overs": "4", "maidens": 0, "runs": 30,
                 "wickets": 1, "wides": 2, "no_balls": 0}],
    "did_not_bat": ["Kunal Patel"]
  }]
}
```

## How the backend reads it (`backend/app/adapters/scorecard.py`)

- **Our side**: matched against the `our_team` field, then the team's `cricheroes_team_name`, then its app name (exact, then loose contains).
- **Batting** comes from innings where we batted; **bowling** from innings where we bowled.
- **Fielding** comes from the opponent's dismissal text:

| Dismissal | Credit |
|---|---|
| `c Fielder b Bowler` | catch to Fielder |
| `c & b Bowler` | catch to Bowler |
| `st Keeper b Bowler` | stumping to Keeper |
| `run out (A)` | run out to A |
| `run out (A/B)` | joint run out to A and B each |

- Short fielder names (`Sharma`, `K Patel`) are matched to a unique squad player by last name and initial. Anything ambiguous or unknown becomes a **warning**, so the admin can add the catch by hand.
- Players are matched to the squad by CricHeroes player id first, then by name or alias. New names create unclaimed players that members can later **claim**.
- Re-ingesting replaces scorecard stats but keeps admin overrides and manual events.

## Calibrating the extractor

The extractor matches table headers loosely (`R B 4s 6s`, `O M R W Wd Nb`) and works on a mock page (`node mobile/extractor.check.js`). Before launch:

1. Open 3 to 4 real CricHeroes scorecards in Chrome on desktop.
2. Paste `mobile/scorecard-extractor.js` into DevTools console and check the JSON.
3. Adjust `HEADERS`, the row selector or `findTeamFor` until all innings come out right.
4. Save one real page as a fixture and add it to the check script.
