# Full analysis of each conflict

`data/analysis/<conflict id>.json` holds one written analysis per entry in `data/conflicts.json`. The judgment is written by Claude, an AI, and dated. Everything that changes by itself (counts, warning signs, whether the text is stale) is filled in by `build.mjs` with fixed rules, after each recording. Nothing here needs a person or an AI to keep running. A new conflict shows only the part that writes itself until someone writes a judgment.

## The part that writes itself

`now.mjs` adds `now` to every published file, from recorded data only. Its limits are in `RULES` at the top.

| Field | What it says |
|---|---|
| `lead` | The first thing on the page: newest event, forces counted nearby, days with reported force in the last 7 (beside the 7 before, once both were collected), warning signs seen or unreadable, likeliest outcome |
| `changes` | Events, warning signs that switched and status changes of the last 14 days, each with its date |
| `near` | Counts for watched situations (with last week's figure if it moved by a quarter or more), military aircraft heard within 300 km compared with the last 28 days, warships placed within 500 km in 14 days |
| `strength` | Published totals of the countries involved, for scale only |

It repeats what was recorded and never says what a side intends. No reports is never called calm, and a source that stopped is named as stopped.

`--book FILE` remembers when each sign switched, daily force counts and daily aircraft counts. The recording job keeps it on the branch `analysis`, always one commit. Without the book the pages still work, but show no switched signs.

Once a judgment is stale (too old, status changed, or a `major` sign seen) the page shows it only inside its own closed, dated section, and the share page leaves it out.

`node analysis/build.mjs --data _site/data` fills the published copies. Tests: `node --test analysis/test/*.mjs`.

## The file

`cuba.json` is the model for depth and tone.

| Field | What goes in it |
|---|---|
| `written`, `goodForDays` | Date written, and how long it can be trusted: about 5 to 7 days for fast wars, 14 to 21 for slow ones |
| `bottomLine` | Two or three sentences, 80 to 520 characters: what is going on, what it adds up to, what most likely comes next |
| `confidence`, `confidenceWhy` | low, medium or high, and the reason |
| `forces` | At least two sides. Each item: `name`, `text` (the sourced fact), `means` (what that force can do), `asOf`, `source`, `url`, optional `count` rule |
| `can`, `cannot` | What this mix of forces makes possible, and what it doesn't, with the reason |
| `missing` | What you would expect to see before a bigger move and is not there |
| `reactions` | Each side and the outside powers that matter: `who`, `text`, `asOf`, `source`, `url` |
| `steps` | Likely sequence, 3 to 6. Exactly one has `"now": true`. Later steps are conditional |
| `signs` | 4 to 9 warning signs: `id`, `label`, `means`, and a `rule`. `major: true` if it would make this text wrong. `seen: true` if it had already happened when written. A sign no rule can read has no `rule` but its own `text`, `source`, `url`, `asOf`, and is labelled as checked by hand |
| `other` | Other honest ways to read the same facts |
| `unknown` | What nobody outside knows |

Extra sources for one item go in `more: [{source, url}]`.

## Rules for counts and signs

| `kind` | Reads | Settings |
|---|---|---|
| `report` | Collected news about this conflict (one sentence per report, in English) | `match` (regular expression), `not`, `days` (default 7), `atLeast` (default 1), `any: true` to search all conflicts |
| `raised` | The status in the conflict list, for tensions and ceasefires only | |
| `force` | Aircraft and ship counts, for the situations cuba, iran, taiwan and baltic only | `of` (tanker, airlift, bomber, fighter, carrier, amphib, warship, sub), `situation`, `place`, `atLeast` |
| `notice` | Official notices, for cuba, iran, taiwan and baltic only | `of` (travel_advice, ship_warning, flight_restriction, airspace_warning), `situation`, `label`, `match` |
| `gps` | Aircraft reporting poor GPS | `label` (Persian Gulf, Taiwan, southern Baltic, Gulf of Finland, Israel, Lebanon and Cyprus, western Black Sea, Korean border area, Florida Strait and Cuba), `atLeast` in percent |
| `taiwan` | Daily count around Taiwan | `of` (aircraft or ships), `atLeast`, `days` |
| `senkaku` | Chinese ships in waters Japan claims | `atLeast`, `days` |
| `groundAttacks`, `drones` | Ukraine's daily counts of Russian ground attacks and drones | `atLeast` |
| `shipAttacks` | Attacks on ships from the Gulf to the Gulf of Aden | `atLeast`, `days` |
| `sign` | A ready-made sign from `buildup/signs.mjs` (`warning-signs.json`), shown with its limits | `id`, `days` (oldest reading accepted, 3 if left out) |

"Can't tell" is a real answer: a source that is down, or that can't see the thing, is never read as "not seen".

## Writing rules

- Every fact has a source that was opened or found in a search, and the date it describes. Never fill a gap from memory.
- Say whose claim it is. Don't repeat a side's losses or victories as fact.
- Troops on the ground: name areas and formations as published. Never give a precise current position.
- Don't put odds here. Tested odds come from `buildup/outlook`.
- Plain words, short sentences, no dashes, no jargon. Explain what a weapon does the first time.
