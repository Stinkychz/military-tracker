# What each conflict is fought over

One file for each conflict in `data/conflicts.json`, named after its id. The page loads it when that conflict is opened, shows its places on the map, and lists them under "What they're fighting over".

Written by hand from the sources named. Nothing updates it by itself, so every holder carries the date it was true, and the page says "This may have changed" after 90 days.

| Field | What it holds |
|---|---|
| `lead` | Two or three sentences that answer the question |
| `sides` | `who`, `wants`, with a source and date |
| `places` | `id`, `name`, `lat`, `lon`, `holder` with `asOf`, `line` (one line for the strip, at most 74 characters), `why`, `changed`, and `radiusKm` where it is a region |
| `beyond` | What is at stake that isn't a place: `name`, `text`, with a source and date |
| `checked` | The day everything was last checked |

Rules:

- Only places that good news coverage or an encyclopedia treats as what the conflict is about. This is not a list of targets or infrastructure.
- No weak points, defences, troop positions or effects of an attack. No odds: those belong to the forecasts.
- At most eight places for each conflict.
- `asOf` is the date of the event or report, never a guess. If no recent report was found, `changed` says so.
- Plain words, and both sides' view where they differ.
