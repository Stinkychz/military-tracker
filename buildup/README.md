# Buildup detector
`node detect.mjs --data <published data dir> [--out DIR] [--weights FILE]` (Node 22, no packages). Tests: `node --test`.

Reads the recorder's tracks/, events/ and coverage/, the dated ship files, and sensor-signals.json / official-signals.json when present.
Writes buildups.json and assessments.json (FORMATS.md), and buildup-checks.json, which records every check including quiet ones.

| Check | Alerts when |
|---|---|
| Tanker or cargo surge | Aircraft crossing into a staging area in 72 h beat the area's median by at least 6 (tankers) or 8 (cargo), by 3 spreads, and beat every earlier window. Needs 10 recorded days first. |
| Ships converging | 3 or more warships came at least 300 km closer to the target within 14 days. |
| Signals dark together | 4 or more losses the recorder calls "unexplained" within 2 h and 400 km while the feed was healthy, and more than on any earlier day in that area. Needs 10 recorded days first. |

The thresholds are starting choices, not tuned. The first run on three real days (19 to 21 December 2026) showed that signals dark together happens dozens of times a day in training areas, so it now compares each area with its own past.
Parked aircraft send nothing, so a snapshot undercounts them: `present` uses each aircraft's last recorded place for 14 days.
situations.json holds the yes/no codings behind each probability and buildups.curated.json the hand-checked evidence. Neither updates by itself.
method.json is a copy of backtest/method.json (weights, display rates, test note). Copy it again when that file changes.
When updating situations.json, check deadline, legal and recent first: in the history test they moved the odds more than hardware did.
