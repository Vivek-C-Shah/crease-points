# Rules engine

Code: `backend/scoring/engine.py`. Default rules: `backend/scoring/rules_default.json`.

Admins edit rules as JSON through the app's rules editor. The engine validates them and turns a player's match stats plus manual events into ledger rows.

## Rule fields

| Field | Used by | Meaning |
|---|---|---|
| `id` | all | Unique, stable id |
| `label` | all | Shown to players |
| `kind` | all | `threshold`, `per_unit`, `slab`, `manual` |
| `points` | threshold, per_unit, manual | Points awarded (negative for penalties) |
| `metric` | threshold, per_unit, slab | Stat to read |
| `op`, `value` | threshold | Comparison; `value` can be dynamic |
| `slabs`, `mode` | slab | `[{min, points}]`; `highest` or `cumulative` |
| `when` | all except manual | Extra conditions, all must be true |
| `replaces` | manual | A per_unit rule id; each manual event removes one unit of it |
| `enabled` | all | Default `true` |
| `category` | all | Optional dashboard bucket: `batting`, `bowling`, `fielding`, `other`. Inferred from `metric` when missing; manual rules default to `fielding` |

## Metrics

Raw: `runs, balls_faced, fours, sixes, balls_bowled, runs_conceded, wickets, maidens, wides, no_balls, catches, stumpings, run_outs, joint_run_outs`

Derived: `strike_rate, economy, did_bat, did_bowl, overs_bowled, overs_bowled_ceil, extras_bowled, runouts_stumpings`

Operators: `> >= < <= == !=`

## Dynamic values

```json
"value": { "from": "overs_bowled_ceil", "times": 1, "min": 2 }
```
means `max(2, overs_bowled_ceil × 1)`. Used by the wides + no-balls rule.

## Examples

Add a bonus per six (the defaults instead give +5 once for 3+ sixes, `bat_sixes_bonus`, and +5 for 5+ fours, `bat_fours_bonus`):
```json
{ "id": "six_bonus", "label": "Six bonus", "kind": "per_unit", "metric": "sixes", "points": 2 }
```

Duck penalty for batters who faced a ball:
```json
{ "id": "duck", "label": "Duck", "kind": "threshold", "metric": "runs", "op": "==", "value": 0,
  "points": -5, "when": [{ "metric": "balls_faced", "op": ">", "value": 0 }] }
```

Custom manual event:
```json
{ "id": "manual_direct_hit", "label": "Direct hit", "kind": "manual", "points": 3 }
```

## Versioning

Every save creates a new row in `rulesets`. Draft matches always use the active version. Published matches keep the version they were published with until an admin explicitly rescores.
