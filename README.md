# CreasePoints

Player points for cricket teams. Every run, wicket, catch and misfield counts toward each player's own score.

- Auto points from CricHeroes scorecards
- Manual on-field events tagged by admins (dropped catches, misfields for 4/6, brilliant catches)
- Team-editable rules and point weights
- Phone login and WhatsApp invite links
- Match breakdowns and season leaderboard

## Repo layout

```
backend/scoring/   scoring engine + default rules
backend/tests/     engine tests
db/schema.sql      PostgreSQL schema
docs/PRD.md        product requirements
docs/ARCHITECTURE.md
docs/RULES_ENGINE.md
```

## Run the tests

```bash
cd backend
pip install pytest
python -m pytest -q
```

## Quick example

```python
import json
from scoring.engine import score_player

rules = json.load(open("scoring/rules_default.json"))
res = score_player(
    "virat",
    {"runs": 52, "balls_faced": 30, "catches": 1},
    [{"rule_id": "manual_dropped_catch", "count": 1}],
    rules,
)
for row in res.rows:
    print(row.label, row.points)
print("Total:", res.total)
```

## Status

M1 (engine, schema, rules) done. Next: FastAPI backend, CricHeroes adapter, Expo app. See `docs/PRD.md`.
