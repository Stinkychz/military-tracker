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

## Known limits

- Aircraft that don't broadcast, or that no volunteer receiver can hear, are missing.
- Free live ship data covers few areas, and many warships don't broadcast. Most ship positions come from dated reports.
- Submarine positions are only what was publicly reported.

## Adding a feed

Add `recorder/feeds/<name>.mjs` exporting `kind`, `attribution`, `url` and `read()`. See `recorder/feeds/digitraffic.mjs`.

Run the tests with `node --test recorder/test/*.mjs` (Node 22, no packages).

## Licences

Code: MIT. Aircraft data: [adsb.lol](https://www.adsb.lol/), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), and the recorded aircraft data here is offered under the same licence. Ship data: Fintraffic / [digitraffic.fi](https://www.digitraffic.fi/en/), CC BY 4.0. Heat: NASA FIRMS. Tremors: USGS. Solar storms: NOAA SWPC. Launches: The Space Devs. Satellite photos: contains modified Copernicus Sentinel data.
