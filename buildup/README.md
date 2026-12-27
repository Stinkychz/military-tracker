# Buildup detector
`node detect.mjs --data <published data dir> [--out DIR] [--weights FILE]` (Node 22, no packages). Tests: `node --test`.

Reads the recorder's tracks/, events/ and coverage/, the dated ship files, and sensor-signals.json / official-signals.json when present.
Writes buildups.json and assessments.json (FORMATS.md), and buildup-checks.json, which records every check including quiet ones.

| Check | Alerts when |
|---|---|
| Tanker or cargo surge | Aircraft crossing into a staging area in 72 h beat the area's median by at least 6 (tankers) or 8 (cargo), by 3 spreads, and beat every earlier window. Needs 10 recorded days first. |
| Ships converging | 3 or more warships came at least 300 km closer to the target within 14 days. |
| Signals dark together | 4 or more losses the recorder calls "unexplained" within 2 h and 400 km while the feed was healthy, and more than on any earlier day in that area. Needs 10 recorded days first. |

The thresholds are starting choices. Tried on every day from 15 November to 26 December 2026: the tanker check fired on two days for Florida (Thanksgiving week, 9 and 11 arrivals against a normal 2) and on three for the Gulf states; the cargo check never fired; groups of lost signals fired on 7 days, two of them (29 and 39 at once) looking like feed faults, so only strong groups reach the map. The first run on three real days (19 to 21 December 2026) showed that signals dark together happens dozens of times a day in training areas, so it now compares each area with its own past.
Parked aircraft send nothing, so a snapshot undercounts them: `present` uses each aircraft's last recorded place for 14 days.

## How the odds are worked out
odds.mjs averages two methods, using method.json for every number. No person or AI is needed to keep it running.
1. **Record**: days since this attacker last used force on this target, public threats in 60 days, and kinds of force moved in 60 days. Fitted on 1,996 past moments coded by academics.
2. **Checklist**: the first method's yes/no list.

- situations.json holds dated evidence, each with its source. Evidence counts from its date and drops out after `keepDays`, so an estimate nobody has touched fades instead of going stale. `unsure` evidence is read both ways to give the range. `counts: false` means shown but not used.
- Tankers, bombers, fighters, carriers and amphibious groups are read live from `forces`, using the full number and its low and high ends.
- Statements by leaders still have to be added by hand. Machine-read news (GDELT) was tested as a replacement and made the odds worse, so it is not used. The page shows the date of each piece of evidence.
- To change the method, read backtest/PROTOCOL-v2.md first and rerun the tests there.

Evidence not checked for 21 days is marked "Not updated", and the range then keeps what the evidence gave when it was last checked, so fading evidence never makes the odds look more certain.

## Confirmed counts and full numbers
`forces` in buildup-checks.json has one row per situation and kind (tanker, airlift, bomber, fighter, carrier, amphib, warship, sub). `count` is what was seen, `estimate` the likely full number, `low` and `high` an 80% range, `how` the working in words. A null estimate means it can't be worked out, never zero.
- Arrivals: seen divided by the catch rate. The rate comes from known-landings.json (landings known from another list, checked against our signals) or from takeoffs whose landing was missed, whichever is lower; the range covers both. An aircraft counts as based in an area if it flew low there on at least as many days as around any other airfield.
- Based there: the middle between the number heard and the number the unit officially has (watch.json, `home`). A home aircraft missing from `regs` that returns from abroad can be mistaken for an arrival.
- Fighters and bombers seldom broadcast, so they get no estimate. Ships take theirs from data/estimates.json when it has a row for the situation.
- Hand-checked evidence shows its age after 14 days and drops out after 60. A hand count (`hand`) is used only until that day's full record is in the archive.

## Likely outcomes of every situation
`outlook/` writes outlook.json: for each entry in conflicts.json, all outcomes over 90 days, adding to 1. deaths.mjs checks UCDP once a day for new monthly death records; outlook.mjs turns them into odds. What was tested and what was not: outlook/RESULTS.md. A new situation needs an entry in outlook/config.json, and until then shows "No odds yet". For tensions, `lastForce` is entered by hand; a conflict raised by reports uses the date of those reports.

## How serious, beside how likely
`gravity`, `compare` and each outcome's `harm` in outlook.json come from outlook/gravity.mjs by fixed rules. They never feed the odds. Rules and past cases: outlook/SEVERITY.md.

## Warning signs
`warning-signs.json` has one row per sign listed under `signs` in watch.json: `id`, `situation`, `label`, `state` (seen, not_seen, no_data), `time`, `text`, `limits`, `source`, `url`. The rules are in signs.mjs; recorder/signs/collect.mjs takes the hourly internet and air traffic readings. A sign that is seen also joins the buildup's evidence. Signs never change the odds.

## Public scorecard
`scorecard/` saves each day's published odds on the `forecasts` branch, never edits them, and scores each forecast once its 90 days are over and UCDP covers them. It writes track-record.json for the page. `history.mjs` only reads the saved days and writes odds-history.json, the line that shows how the odds moved. Rules, fixed before the first score: scorecard/RULES.md. A situation needs `dyads` in outlook/config.json to be scored.
