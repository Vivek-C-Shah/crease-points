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

## Share links

The Share button in the CricHeroes app gives short links such as `https://chshare.link/scorecard/qsz2FA`. That page is not behind Cloudflare. It carries the full address (`https://cricheroes.in/scorecard/<id>/...`) in its `__NEXT_DATA__` (`link_data.url`) and in `og:url`, then moves the browser on with a script. When a match is saved, the app fetches the short page on the phone and stores the full address (`app/src/lib/links.ts`). If that lookup fails it keeps the short link, and Refresh still works because the WebView follows the redirect. Match pages are `/scorecard/<id>/<series>/<match>/<tab>`. Only the `scorecard` tab has the full tables; the `summary` tab has a top performers card with the same R/B/4s headers that the extractor would misread. So the app stores links pointing at the `scorecard` tab, and on any other tab the extractor reads nothing and returns a `redirect` to it, which the injected script follows (at most twice). Refresh also refuses non-web navigations (`intent:`, `market:`), so a banner can't pull the user out to the CricHeroes app.

## What a real scorecard page looks like (calibrated December 2026)

From a page captured on a phone (`mobile/fixtures/28608786-*`):

- The batting **R** and **R(B)** cells and the bowling **R** cell are drawn as `<canvas>` images, so the runs are not in the page text.
- The full scorecard is embedded as Next.js data in `self.__next_f.push([1, "..."])` scripts. Each innings is an object `{team_id, inning: {...}, batting: [...], bowling: [...], to_be_bat: [...], teamName}`, with exact `runs`, `balls`, `4s`, `6s`, `how_to_out` and `player_id` for batters, and `overs`, `balls`, `runs`, `wickets`, `wide`, `noball` for bowlers. The extractor reads this first.
- If that data is missing it reads the tables, working out runs as strike rate x balls / 100 and runs conceded as economy x balls / 6. Both are shown to 2 decimals, so rounding gives the exact number. The fixture test checks that both routes agree.
- Names carry captain and keeper tags (`Gaurav Pandey (c & wk)`), and some fielders arrive with a broken marker character (`c \uFFFDChirag Kapadiya`). The extractor strips both.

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

The extractor matches table headers loosely (`R B 4s 6s`, `O M R W Wd Nb`). It passes on a mock page but has not seen a real CricHeroes page yet. A headless browser, even from a home connection, gets the Cloudflare block page, so real pages have to come from a real browser.

How to collect them (either works):

- **From the app (preferred, same WebView the app uses).** Run the API with `CAPTURE_DIR=../mobile/fixtures`, open Refresh on a match with a real link and turn on "Save page for calibration". The rendered page and the extractor's output land in `mobile/fixtures/`. See app/README.md.
- **From desktop Chrome.** Open a scorecard, Save as "Webpage, Complete" into `mobile/fixtures/`, and add `<name>.json` with `{"url": "<the scorecard URL>"}`.

Then:

1. `cd mobile && npm test` runs the extractor on every page in `fixtures/` under jsdom and prints what it found.
2. If the capture JSON says `hasNextData: true`, the page embeds `__NEXT_DATA__`; parse that instead of the DOM tables.
3. Adjust `HEADERS`, the row selector, the name/dismissal split or `findTeamFor` until every innings is right.
4. Check each page's output by hand, then save it as `<name>.expected.json` so it is locked in.
5. Ingest it into a draft match and check the points by hand.

Pick pages with run outs (single and joint), stumpings, caught and bowled and substitute fielders.

The app retries the extractor once a second for up to 25 seconds while the page renders, and the page stays loaded (hidden) so a Cloudflare check can finish. "Show page" lets the admin see it.
