# CreasePoints: Product Requirements Document

| | |
|---|---|
| Status | v1.2 (backend and app built) |
| Owner | Vivek Shah |
| Last updated | 2026-12-21 |

## 1. Summary

CreasePoints is a mobile app for amateur and club cricket teams. It turns each match into individual player points. Scorecard stats (runs, wickets, economy, catches) come automatically from CricHeroes. Things only teammates see on the field (dropped catches, misfields that go for 4 or 6, brilliant catches) are added by team admins. Every player builds a points total across matches and the season, using a points system the team controls.

## 2. Problem

Teams already score matches on CricHeroes but have no easy way to reward or penalise individual effort using their own house rules. Today this is done by hand in spreadsheets or WhatsApp polls. It is slow, error-prone, and doesn't capture fielding effort that never shows on a scorecard.

## 3. Goals

1. Score a match in under 2 minutes after it ends: refresh, review, tag field events, publish.
2. Points are transparent: every player can see exactly which rule gave or took each point.
3. Each team controls its own rules and point weights without needing a developer.
4. Joining a team is one tap from a WhatsApp link.

### Non-goals (v1)

- Live ball-by-ball scoring (CricHeroes already does this).
- Fantasy leagues or money of any kind.
- Supporting score sources other than CricHeroes and manual entry.

## 4. Users and roles

| Role | Can do |
|---|---|
| Team admin | Create team, invite members, link CricHeroes team, refresh matches, edit stats, add/remove manual events, publish matches, edit rules and weights, promote other admins |
| Member | View own and team points, match breakdowns, leaderboard; claim own player profile |

A team can have several admins. Any admin can edit rules.

## 5. User stories

1. As an admin, I sign in with my phone number (OTP) and create a team.
2. As an admin, I share an invite link to WhatsApp; a teammate taps it, verifies their phone and joins.
3. As a member, I claim my CricHeroes player name so auto points go to me.
4. As an admin, I tap Refresh on a match; the app fetches the scorecard and calculates auto points.
5. As an admin, I tag on-field events per player (dropped catch, misfield for 4/6, brilliant catch, custom events).
6. As an admin, I correct a wrong stat if the scorecard is off.
7. As an admin, I publish the match, which locks points and the rules version used.
8. As a member, I open a match and see my points line by line.
9. As anyone, I see the season leaderboard.
9a. As anyone, I open the dashboard for a month or date range and see the top 3, everyone's points split, and highlights.
9b. As an admin, right after the scorecard is in, I fill the field sheet with dropped catches, misfields and brilliant catches for each player.
10. As an admin, I change point values, switch rules off, or add new rules; draft matches rescore automatically, published matches keep their original rules unless an admin chooses to rescore.

## 6. Points system (default rules)

All values are editable per team.

### Batting

Only the highest slab reached counts. If the player also bowled in that match, the all-rounder slab applies.

| Runs (batter) | Points | Runs (all-rounder) | Points |
|---|---|---|---|
| 15 | 5 | 15 | 5 |
| 30 | 10 | 35 | 10 |
| 50 | 15 | 60 | 15 |
| 70 | 20 | 75 | 20 |
| 100 | 30 | 100 | 30 |

- Strike rate 150 or more, with at least 12 balls faced: **+5**
- 5 or more fours in an innings: **+5** (added 22 Dec 2026, owner approved)
- 3 or more sixes in an innings: **+5** (added 22 Dec 2026, owner approved)

### Bowling

- Per wicket: **+5**
- 3-wicket bonus: **+5**; 5-wicket bonus: another **+5** (cumulative)
- Economy below 7.00: **+5**
- Economy above 8.00: **-5**
- Economy 7.00 to 8.00: 0. No minimum overs.
- Per maiden over: **+5**
- Wides + no-balls at or above the limit: **-5**. Limit = overs bowled rounded up, minimum 2:

| Overs bowled | Penalty at |
|---|---|
| 1 or 2 | 2+ |
| 3 | 3+ |
| 4 | 4+ |
| n | n+ |

### Fielding (auto, from scorecard)

- Per catch: **+5**
- Per run out / stumping: **+5**
- Joint run out: **+6** to each fielder involved (to confirm)

### Fielding (manual, tagged by admin)

- Dropped catch: **-10**
- Misfield that goes for 4 or 6: **-5**
- Brilliant catch: **+10**, replacing the normal +5 for that catch

## 7. Functional requirements

### 7.1 Auth and teams
- Phone OTP login (Firebase Auth or MSG91).
- Free deploy (Dec 2026): API on Cloudflare Workers + D1 with no SMS provider. The code is shown in the app, so sign-in also needs a team code (or an invite link); admins share the code on WhatsApp and can rotate it. The Android APK is shared through GitHub Releases. Turning on MSG91 later makes the OTP real again.
- A user can belong to several teams.
- Invites: single-use or multi-use tokens with expiry, optionally locked to a phone number or pre-mapped to a player. Shared via `https://wa.me/?text=<message + link>`.
- Deep link opens the app, or the store page if not installed.

### 7.2 Player mapping
- Players can exist before they sign up (created from scorecard names).
- Members claim a player; admins can also map or merge duplicates.

### 7.3 Match ingest
- Admin links the CricHeroes team or pastes a match URL.
- Refresh loads the scorecard in a WebView on the admin's phone, extracts it, and sends it to the backend, which normalises per-player stats and stores the raw payload.
- Manual entry fallback for every stat.
- Refresh only rewrites auto points; manual events are kept.

### 7.4 Scoring
- Points are stored as a ledger: one row per player per rule with units and points.
- Scoring is deterministic and re-runnable.
- Publish freezes the ruleset version on the match.

### 7.5 Rules editor
- List of rules with toggle, label and points.
- Add rule from 4 types: threshold, per unit, slab, manual.
- Server validates every rule against an allow-list of metrics and operators.
- Every save creates a new ruleset version.

### 7.6 Match page and field sheet
- After the scorecard is in, the match page shows a field sheet: each player with +/- steppers for dropped catches, misfields for 4/6, brilliant catches and any custom manual rule.
- Players who played are listed first; anyone in the squad can be tagged.
- Saving rescores immediately. Allowed until the match is published (reopen to change later).

### 7.7 Dashboard
- Filters: month picker (months with matches), custom date range, season, optionally include drafts.
- Top 3 by points (ties share a rank).
- Full leaderboard with points split by batting / bowling / fielding / other, bonus vs penalties, average per match and best match.
- Team totals by category and by rule.
- Highlights: most runs, wickets, catches, maidens, sixes, brilliant catches, dropped catches, misfields, penalty points, best single match.
- Match trend: points per match with MVP.

### 7.8 Other views
- Leaderboard: season and all-time.
- Player profile: match history, totals by category.

### 7.9 Audit
- Every rules change, refresh, stat edit, manual event and publish is logged with actor and time.

## 8. Risks and open questions

| Risk / question | Notes |
|---|---|
| No public CricHeroes API; site blocks bots (Cloudflare) | Scorecard is extracted on the admin's phone in a WebView and posted to the backend. Manual entry fallback. Check CricHeroes terms; ask for partner access. See docs/CRICHEROES.md |
| Joint run out split | Default is +6 to each fielder; confirm. |
| Drafts visible to members | Members currently see draft matches (marked Draft) in the match list; the dashboard counts published matches only. Confirm. |
| Player name mismatches | Scorecard names vary; need claim + admin merge. |
| Disputes | Audit log and per-rule breakdown; later maybe a comment thread per match. |

## 9. Success metrics

- Median time from refresh to publish under 2 minutes.
- 80% of a team's players joined within the first week.
- Under 5% of matches needing manual stat edits.

## 10. Milestones

1. **M1 Core**: scoring engine, schema, rules config (done).
2. **M2 Backend**: FastAPI, auth, teams, invites, matches, manual events, publish, leaderboard (done).
3. **M3 Adapter**: scorecard payload parser, dismissal fielding credits, phone-side extractor (done; calibrated on a real page, more matches welcome).
4. **M4 App**: Expo app with admin and member flows (built; running on a real phone).
   - **Ranking tab**: every player ranked for a period, opening on the current month (1st to last day). Filters: this month, last month, earlier months, all time, custom dates. Rank by total, batting, bowling, fielding or points per match.
   - **WhatsApp match summary**: from a match, a ready-to-paste message with bowlers, catches, drops, batters, player of the match and team notes. Remarks are picked by simple rules (for example economy 10+ is "Full premium service", 3+ catches is "Safe hands"). Copy or share. Players can be renamed to nicknames for it.
5. **M5 Rules editor** and beta with one real team.
