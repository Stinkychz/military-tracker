# Military Tracker

An open source map of military ships, aircraft and submarines, built only from public sources. Every position carries its source and age.

## How it records while nobody is watching

| Job | When | What it does |
|---|---|---|
| Record positions | Every 5 minutes at best; GitHub can start it late or skip it | Reads the live feeds, saves positions, notices lost and returned signals, publishes the site |
| Fill gaps from the daily archive | Once a day | Rebuilds each finished day of military flights from adsb.lol's full archive, so the 5-minute samples and early signal alerts are replaced by complete ones |

Recorded data is kept off `main`: branch `data` (live recording) and branch `archive` (completed days). Each is one commit that is replaced, so the repository stays small. Positions are kept for 60 days, events and the recording log for a year.

## Signal lost and returned

An asset counts as lost only after three readings in a row without it, over at least 15 minutes for aircraft or 60 for ships, while the feed itself was working. A failed or half-empty reading counts against nobody. Each event has a `reading`:

- `likely_landed`: last heard on the ground, low and slow, or descending
- `likely_coverage`: no other aircraft was heard there either, so receivers probably could not reach it
- `unexplained`: other traffic was still heard there
- `cannot_tell`: not enough evidence, for example a position that ground stations worked out, which often drops out by itself

None of these means somebody switched a transmitter off on purpose. The data can't show that.

## Sensor clues

`recorder/sensors/` looks for physical signs of military activity and compares each with what is normal at that place. A clue is marked `supports: true` only when it is above normal. No clue proves anything alone.

| Clue | Source | Delay | Main false alarms |
|---|---|---|---|
| Heat at bases and fighting zones | NASA FIRMS satellites | a few hours | farm burning, planned burns, gas flares; cloud hides fires |
| GPS interference | accuracy reported by airliners, via adsb.lol | read every 2 hours | faulty equipment, solar storms (checked against NOAA) |
| Tremors at nuclear test sites | USGS | minutes to hours | natural earthquakes, mining |
| Government and secret satellite launches | Launch Library 2 | read every 3 hours | launches are planned months ahead |
| Satellite photos of bases, latest and previous | Copernicus Sentinel-2 | days, longer under cloud | shows only things about 10 m or larger |

GPS "normal" is learned from the tracker's own readings, so it reads "not known yet" for the first few days. Left out: IODA and RIPEstat internet outage data (no permission to republish), radio message logs (gaps, and no proven link to events), radar image jamming traces (need an account), orbit changes (mostly routine).

## Conflict zones and events

- `data/conflicts.json` and `data/conflict-events.json` are compiled by Claude, an AI, from dated news reports, and are only as current as each `asOf` date. `war` and `active` mean force is being used; `tension` means threats or force movements without fighting. Zones are rough circles, not front lines. `claimedBy` names the party when a report rests on its word.
- `conflicts/latest.json` is collected about once an hour from Wikipedia's daily current events pages, with the news source linked on each entry. Nobody reviews it, so it never changes the status in `conflicts.json`. An entry with no mapped place has no position.

## Known limits

- Aircraft that don't broadcast, or that no volunteer receiver can hear, are missing.
- Free live ship data covers few areas, and many warships don't broadcast. Most ship positions come from dated reports.
- Submarine positions are only what was publicly reported.

## Reports from the public (social layer)

`site/social/social-layer.js` reads Bluesky's public stream, which needs no account. An open map sees posts within seconds; on touch screens it checks about once a minute to save data. `recorder/social/collect.mjs` fills in what happened while nobody watched.

- Everything is **unverified**. Places come from the words in a post, so a report covers a town or wider unless the post gives coordinates.
- `authors` counts independent accounts. Copies of the same wording, link or picture count once.
- `old-footage` means a date, wording or reused picture points to older material. A re-saved copy of an old video is not caught.
- The time shown is when it was posted, not when it happened.
- Posts that give away where soldiers are right now are shown as a wider area (`widened`).
- Recorded files hold post addresses only, no text or usernames. Text is fetched when shown, so deleted posts disappear.
- X charges for reading posts, so X can't be watched automatically here. A post on X is included when a Bluesky post links to it, or when someone sends it in: open an issue titled `Report:` with the link. The owner's count at once; others wait for the label `accepted`. X's own embed shows the post.
- Bluesky has far fewer eyewitnesses than X or Telegram, whose terms or prices rule them out. No report does not mean nothing happened.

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

Code: MIT. Aircraft data: [adsb.lol](https://www.adsb.lol/), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), and the recorded aircraft data here is offered under the same licence. Ship data: Fintraffic / [digitraffic.fi](https://www.digitraffic.fi/en/), CC BY 4.0. Heat: NASA FIRMS. Tremors: USGS. Solar storms: NOAA SWPC. Launches: The Space Devs. Satellite photos: contains modified Copernicus Sentinel data. Collected conflict reports: Wikipedia contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

Place names: [GeoNames](https://www.geonames.org/), CC BY 4.0.
