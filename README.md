# Military Tracker

An open source map of military ships, aircraft and submarines, built only from public sources. Every position carries its source and age.

## How it records while nobody is watching

| Job | When | What it does |
|---|---|---|
| Record positions | Every 5 minutes at best; GitHub can start it late or skip it | Reads the live feeds, saves positions, notices lost and returned signals, publishes the site |
| Fill gaps from the daily archive | Once a day | Rebuilds each finished day of military flights from adsb.lol's full archive, so the 5-minute samples and early signal alerts are replaced by complete ones |

Recorded data is kept off `main`: branch `data` (live recording) and branch `archive` (completed days). Each is one commit that is replaced, so the repository stays small. Positions are kept for 30 days, events and the recording log for a year.

## Signal lost and returned

An asset counts as lost only after three readings in a row without it, over at least 15 minutes for aircraft or 60 for ships, while the feed itself was working. A failed or half-empty reading counts against nobody. Each event has a `reading`:

- `likely_landed`: last heard on the ground, low and slow, or descending
- `likely_coverage`: no other aircraft was heard there either, so receivers probably could not reach it
- `unexplained`: other traffic was still heard there
- `cannot_tell`: not enough evidence

None of these means somebody switched a transmitter off on purpose. The data can't show that.

## Known limits

- Aircraft that don't broadcast, or that no volunteer receiver can hear, are missing.
- Free live ship data covers few areas, and many warships don't broadcast. Most ship positions come from dated reports.
- Submarine positions are only what was publicly reported.

## Official notices

About once an hour `recorder/official/` reads US and UK travel advice, US ship warnings, US flight restrictions, US warnings about foreign airspace, and White House actions. It writes `data/official-signals.json` (the clues) and `data/official-status.json` (which sources answered).

- A clue counts as unusual only against an earlier reading. Counts need 14 recorded days before anything can be called above normal.
- A source that fails or changes shape is reported as failed, never as "nothing happening".
- Records a person checked by hand are in `recorder/official/checked.json`. Everything expires after 7 days.

Left out on purpose: prediction markets (Kalshi forbids public display, and Polymarket bars market data distributors), ship insurance areas (revised a few times a year, after events), oil prices (moved by too many other things to point at a place) and Pentagon contract awards (mostly routine support).

## Adding a feed

Add `recorder/feeds/<name>.mjs` exporting `kind`, `attribution`, `url` and `read()`. See `recorder/feeds/digitraffic.mjs`.

Run the tests with `node --test recorder/test/*.mjs` (Node 22, no packages).

## Licences

Code: MIT. Aircraft data: [adsb.lol](https://www.adsb.lol/), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), and the recorded aircraft data here is offered under the same licence. Ship data: Fintraffic / [digitraffic.fi](https://www.digitraffic.fi/en/), CC BY 4.0.
