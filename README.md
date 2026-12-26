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

## Reports from the public (social layer)

`site/social/social-layer.js` reads Bluesky's public stream, which needs no account. An open map sees posts within seconds; on touch screens it checks about once a minute to save data. `recorder/social/collect.mjs` fills in what happened while nobody watched.

- Everything is **unverified**. Places come from the words in a post, so a report covers a town or wider, never an exact point.
- `authors` counts independent accounts. Copies of the same wording, link or picture count once.
- `old-footage` means a date, wording or reused picture points to older material. A re-saved copy of an old video is not caught.
- The time shown is when it was posted, not when it happened.
- Posts that give away where soldiers are right now are shown as a wider area (`widened`).
- Recorded files hold post addresses only, no text or usernames. Text is fetched when shown, so deleted posts disappear.
- X charges for reading posts, so X can't be watched automatically here. A post on X is included when a Bluesky post links to it, or when someone sends it in: open an issue titled `Report:` with the link. The owner's count at once; others wait for the label `accepted`. X's own embed shows the post.
- Bluesky has far fewer eyewitnesses than X or Telegram, whose terms or prices rule them out. No report does not mean nothing happened.

## Adding a feed

Add `recorder/feeds/<name>.mjs` exporting `kind`, `attribution`, `url` and `read()`. See `recorder/feeds/digitraffic.mjs`.

Run the tests with `node --test recorder/test/*.mjs` (Node 22, no packages).

## Licences

Code: MIT. Aircraft data: [adsb.lol](https://www.adsb.lol/), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), and the recorded aircraft data here is offered under the same licence. Place names: [GeoNames](https://www.geonames.org/), CC BY 4.0. Ship data: Fintraffic / [digitraffic.fi](https://www.digitraffic.fi/en/), CC BY 4.0.
