# Military Tracker

An open source map of military ships, aircraft and submarines, built only from public sources. Every position carries its source and age.

## How it records while nobody is watching

| Job | When | What it does |
|---|---|---|
| Record positions | About every 5 minutes, each run lining up the next one; GitHub's own timer (`timer.yml`) is the second starter | Reads the live feeds, saves positions, notices lost and returned signals, publishes the site |
| Fill gaps from the daily archive | Once a day | Rebuilds each finished day of military flights from adsb.lol's full archive, so the 5-minute samples and early signal alerts are replaced by complete ones |

`next.yml` does the lining up: it waits 5 minutes on the `recording-timer` environment's wait timer (Settings > Environments), which uses no machine, then starts the recording and any hourly or daily job that is overdue. Without that wait timer it starts nothing, and only GitHub's own timer runs, which can be late or skip. GitHub switches timers off after 60 days without changes to the code. Only `timer.yml` has one, so nothing else stops when that happens. Nothing here needs a paid service or an AI assistant to keep running.

Recorded data is kept off `main`: branch `data` (live recording), branch `archive` (completed days), branch `live` (only the newest aircraft reading) and branch `alerts` (what the last check for big changes saw). Each is one commit that is replaced, so the repository stays small. Positions are kept for 60 days, events and the recording log for a year.

## The map and its data are separate

The map in `site/` is plain files that read `data/` when opened. A recording run copies `site/` unchanged and only replaces data. Before saving, `recorder/guard.mjs` compares every data file with the last saved one and puts the old copy back if the new one is missing, unreadable, emptied or in another shape. If a whole run fails, the previous site stays up.

## How markers move

`site/js/motion.js` moves ships and aircraft every second between real signals, straight on at the last speed and course. The panel says so and counts the age of the last signal, and a dashed line shows the projected part. It stops after 8 minutes for aircraft and 30 for ships, and the marker goes back to the last real position. On recorded military flights, half the projected aircraft positions were within 2 km after 5 minutes and 6 km after 7 minutes; after 10 minutes they were no better than the last known place. The 30 minutes for ships is a judgement, not measured.

Real aircraft positions are read with each recording, about every 5 minutes, and usually once more in between (`between.yml`). Both go straight to branch `live`, which the browser checks every 75 seconds, so they don't wait for the page's data to be published. All readings of a day together stay under adsb.lol's limit of 500, so some of the extra ones are skipped. `site/js/live-air.js` also lets the viewer's browser read AvioADSB, which hears fewer aircraft: every 11 seconds while one of them is open, every 20 while one is in view and rarely otherwise, slowing down as its 100 requests a day per network run out. Those positions are shown with credit and never saved. adsb.lol doesn't let other web pages read its feed, so "Watch it live" opens adsb.lol's own map in a window, at the place the map is showing. An aircraft that is heard without giving a position is drawn as an outline at the receiver that hears it, with a 450 km circle.

## Signal lost and returned

An asset counts as lost only after three readings in a row without it, over at least 15 minutes for aircraft or 60 for ships, while the feed itself was working. A failed or half-empty reading counts against nobody. Each event has a `reading`:

- `likely_landed`: last heard on the ground, low and slow, or descending
- `likely_coverage`: no other aircraft was heard there either, so receivers probably could not reach it
- `unexplained`: other traffic was still heard there
- `cannot_tell`: not enough evidence, for example a position that ground stations worked out, which often drops out by itself

None of these means somebody switched a transmitter off on purpose. The data can't show that.

## Parked aircraft and missing positions

- A parked aircraft sends nothing, so it is absent from every live feed. `last-known.json` keeps each military aircraft at the last place it was heard in the past 14 days: `p` is that position with its time, `landed` and `why` say whether it looked like a landing, and `from` is the newest earlier point more than 300 km away. It may have moved since without being heard.
- A position with flag `o` is the feed's last fix, up to its stated time; the aircraft was heard later without one.
- `cat` is the airframe list's category. `milSource` says who called the aircraft military: the `feed`, or only the `list`, which can be wrong.
- Whose aircraft is it: `recorder/lib/role.mjs` checks every aircraft against published evidence, because the feed's military mark also covers flying clubs and royal jets. Civilian ones are not kept. `role` is `government`, `police` or `coast guard`; without it the aircraft is military. `maybe` gives the reason when it is only probably military. `model` is the military type name of airliners and business jets. No aircraft is called military because of where or how it flies.
- The feed `registered` asks every 15 minutes for up to 300 military aircraft that the feed's own list leaves out: ones the FAA Aircraft Registry says belong to US armed forces, contractors that work for them, and listed ones heard before. The list is `roster/registry.json`, made daily.
- In `live.json`, `rough` is where the receiver that heard an aircraft roughly is, not where the aircraft is. It is never saved to tracks.

## Roster of aircraft

`recorder/roster/` runs once a day on GitHub and keeps three separate lists, because no public source names every aircraft one by one:

| File | What it holds |
|---|---|
| `roster/fleets.json` | How many of each type every country is reported to have, by service, from Wikipedia's inventory tables. `basis` is the year of the reference behind a count; `null` means the article gives none. `text` is the original wording when it says more than the number |
| `roster/aircraft/<country>.json` | Every airframe that Mictronics or plane-alert-db lists as military, plus any heard flying. `last` is where it was last heard, or `null` for unknown |
| `roster/aircraft.json` | Totals and, for each country, `published` (crewed aircraft counted), `drones`, `listed` (airframes known one by one) and `located` (heard at least once since recording began) |
| `roster/squadrons.json` | Squadrons and similar units in about 40 countries: what they fly, what kind of unit they are, and `homeBase`, where they belong. From unit lists in Wikipedia articles |
| `roster/based.json` | Every counted aircraft, once: `bases` holds those shared out over the home bases of the units that fly each type, `countries` the full number and what is left with no known base (`total` = `based` + `noBase`). The shares are worked out by `recorder/roster/based.mjs`, not published, and say nothing about where an aircraft is now |

- **A home base is not a sighting.** It says where a unit belongs, not where its aircraft are today, and units deploy. Draw it apart from live and last heard places. `lat` is `null` when the list names only a town or the base has no article. A source with `asOf` describes that year: Iran's list is a 2019 assessment, so it says nothing about losses since.
- `listed` can be higher than `published`: the airframe lists keep retired aircraft and include some police and government ones. Never subtract one from the other.
- Most fighters never broadcast to volunteer receivers, so they are in the fleet counts but rarely have a place.
- A count can be years old, and published counts disagree. For 17 countries `other` gives a second published total beside ours, with its date and source, so both can be shown as a range. Compared on 26 December 2026 with FlightGlobal's World Air Forces 2026 (52,231 worldwide), this roster came out 9% higher overall and within 5% for the United States, Russia and France. The largest gaps:
  - China, 70% higher. The Wikipedia tables follow The Military Balance 2026 and newer estimates of fighter production (500 J-20s against about 250) and include about 1,000 trainers. Neither figure is known to be right.
  - North Korea, 39% higher, probably because of 270 An-2 biplanes from a 2014 estimate and 48 old helicopters. 34 Su-25s that the article lists twice are counted once.
  - Egypt, 20% lower.
- Counts written as a range use the low end. Nigeria's air force comes from the German Wikipedia, as of the end of 2020. Yemen has no count, because the only table found describes the fleet before its war.
- Drone counts leave out most small drones, which nobody publishes.
- Anyone can edit Wikipedia. If a country's total moves by more than 20%, or its table disappears, the last good figures stay (`held: true`) until the new ones have stood for 7 days.
- Which articles are read is in `recorder/roster/articles.json` and `squadron-articles.json`. Units those lists miss are kept by hand with their sources and dates: `army-units.json` (US Army helicopters), `china-units.json` and `russia-units.json`. They don't refresh themselves. Rows left out because the article is wrong are listed there with the reason.

## Latest headlines

`recorder/news/` reads the files the [GDELT Project](https://www.gdeltproject.org/) publishes every 15 minutes and writes `news.json`: headline, site, link, time, and the conflict it is about (`null` for military news outside the listed conflicts). Open data, no account and no AI. The first runs also fill in the past day.

- A headline counts when it names a conflict's parties or places together with a word about force. The word lists, and the sites that count as well known, are in `sort.mjs`. Sport, opinion and pages more than two days old are left out.
- Headlines that tell the same story become one entry. It is shown when a well-known newsroom or at least three sites carry it. `sites` says how many did; they often print the same agency copy, so it is not a count of independent sources.
- `state: true` marks an outlet run by a government. `act: true` means the headline is about something done, not said.
- Nobody checks them. They never change a conflict's status, its events or the odds.

## What is accounted for, and what is missing

`recorder/accounted/` runs with every recording. It invents no positions; it compares the lists of what exists with what has a place.

`accounted.json` gives, for each kind of force and each country, `known` (the full number) and four states that add up to it:

| State | Meaning |
|---|---|
| `confirmed` | a dated place, at most 14 days old for aircraft and ships in port, 30 days for ships at sea |
| `estimated` | no recent place, but `estimates.json` has a likely area |
| `stale` | placed before, too long ago |
| `never` | no public source used here has ever placed it. This is a gap in the sources, not an anomaly |

- `minimum: true` means the full number is a lower limit, because a source gives no count for some of it. `waiting` names lists that don't exist yet.
- Aircraft use the published fleet count, since the airframe lists keep retired aircraft. `onNoList` holds aircraft heard flying that no list names.
- Nuclear warheads, troops, tanks and named ground units have a full number but no states, because nobody publishes where they are today. `high` is the top of the published range, `withoutFigure` is how many countries with armed forces have no figure, and `homeKnown` counts units with a known home base.

`anomalies.json` holds only what is unusual against its own past. Until 21 unbroken days are recorded, `aircraft.state` is `learning` and no aircraft is listed.

| Kind | When |
|---|---|
| `group_missing`, aircraft | aircraft of one type, or of one type around one place, show at most 40% of what was expected over 3 ordinary recorded days, less than in any earlier 3 days, with a chance below 1 in 10,000. "Expected" allows for days off and for how busy other aircraft were |
| `unit_missing`, aircraft | one aircraft that flew on at least 60% of ordinary days, silent for 15 ordinary days and 3 times longer than ever before |
| ships | at least 5 dated reports before, now silent for 30 days or more and twice the longest gap. Three or more from one place within 14 days become one `group_missing` |

Days off and holidays are learned from the counts, for each country, or from everybody where few aircraft are heard. Holidays are left out. After more than 4 in a row, that country is listed in `aircraft.holiday` and nothing about it is judged until flying is back to normal, so a disappearance during a long holiday is missed.

Replayed on real flights for each day from 21 November to 25 December 2026: 42 groups were flagged, 16 of them strongly, a little over one a day. In 30 of the 42, at least half the aircraft were flying again within 10 days, so most flags are weather, leave or a receiver, not a disappearance. When a whole group of 10 or more aircraft was erased from 3 days of real recordings as a test, the check caught 23 of 54 on working days and 11 of 36 when the days included a weekend. An empty list is therefore no proof that nothing is missing.

Submarines are never listed for silence alone. An anomaly does not show that anything was hidden or moved on purpose; each lists ordinary explanations.

## Sensor clues

`recorder/sensors/` looks for physical signs of military activity and compares each with what is normal at that place. A clue is marked `supports: true` only when it is above normal. No clue proves anything alone.

| Clue | Source | Delay | Main false alarms |
|---|---|---|---|
| Heat at bases and fighting zones | NASA FIRMS satellites | a few hours | farm burning, planned burns, gas flares; cloud hides fires |
| GPS interference | accuracy reported by airliners, via adsb.lol | read every 2 hours | faulty equipment, solar storms (checked against NOAA) |
| Tremors at nuclear test sites | USGS | minutes to hours | natural earthquakes, mining |
| Government and secret satellite launches | Launch Library 2 | read every 3 hours | launches are planned months ahead |
| A country's main airports stop sending weather reports | NOAA Aviation Weather Center | 12 hours of silence | broken data links, Yom Kippur in Israel; it follows an attack, it does not foretell one |
| Satellite photos of bases, latest and previous | Copernicus Sentinel-2 | days, longer under cloud | shows only things about 10 m or larger |

GPS "normal" is learned from the tracker's own readings, so it reads "not known yet" for the first few days. Left out: IODA and RIPEstat internet outage data (no permission to republish), radio message logs (gaps, and no proven link to events), radar image jamming traces (need an account), orbit changes (mostly routine), city lights at night (Havana showed no change in the October 2024 blackout, because cloudy nights are filled with older data), volunteer radiation sensors (about one per city, none found near some key places).

## Conflict zones and events

- `data/conflicts.json` and `data/conflict-events.json` were compiled by Claude, an AI, from dated news reports. `asOf` is when each was last checked. `war` and `active` mean force is being used; `tension` means threats or force movements without fighting. Zones are rough circles, not front lines. `claimedBy` names the party when a report rests on its word.
- `conflicts/latest.json` is collected about once an hour from Wikipedia's daily current events pages, with the news source linked on each entry. Nobody reviews it. An entry with no mapped place has no position.
- The published `conflicts.json` and `conflict-events.json` are those two files with the collected reports laid over them by the fixed rules in `recorder/conflicts/update.mjs`. No person or AI takes part. Anything a rule added carries `auto`, and `reviewed` is the date the rest was last checked.

| Rule | When |
|---|---|
| Tension or ceasefire becomes active | force reported on 2 days by 2 outlets within a week, after the last review; it goes back 30 days after the last such report |
| A zone is added | 2 reports of force within 40 km of each other in 14 days, outside every known zone |
| A conflict is added | 3 reports of military force in 14 days, on 2 days and from 2 outlets, on a topic not listed |
| An event is added to the timeline | a report of force with a mapped place, unless a reviewed event is nearby on the same or next day |
| A Taiwan event is added | the daily count of Chinese aircraft is higher than on 90% of the 90 days before |
| `quiet` | no report and no review for 7 days. It means nothing was collected, not that fighting stopped |

A rule never declares a ceasefire or an end to a war, because missing reports do not show that. Rules match words, so they can misread a report.

## Attacks on ships

- `data/ship-attacks.json` lists attacks and boardings from the Gulf to the Gulf of Aden, compiled by Claude, an AI, from news that quotes the UK's shipping security desk (UKMTO). It has the shape of `conflict-events.json`, plus `warning` (UKMTO's number). `replaces` names an older record of the same event: draw only the newer one. `conflictId` is `null` where nobody knows who was behind it.
- `ship-reports.json` is collected once an hour from shipping and regional news feeds, with no person or AI checking it. Only reports that give a distance and direction from a known port are kept. `dateExact: false` means the story gave no day, so its publication date is used. Incidents already in the first file are left out.
- Points are worked out from wording such as "22 nautical miles north of Sohar", so `radiusKm` grows with the distance. A radius of 2 km means UKMTO published the coordinates.
- Not every attack is here: many warnings only say "Strait of Hormuz". UKMTO's site refuses automated reading, and the EU's shipping security centre forbids republishing.

## Forces in the Middle East, South Asia and Africa

`data/reported-mea.json` lists ships, aircraft, ground forces and exercises at the place and date a source gave, compiled by Claude, an AI. Hide a record after its `showUntil` date, so nothing old looks current if nobody updates the file: 14 days for a ship in port, 30 for a ship at sea or an exercise, 60 for aircraft, 120 for ground forces. When a source names only a country, the circle covers the country.

## Buildups and assessments

`buildup/` looks for unusual tanker and cargo flights, warships converging and signals going dark together, and writes `data/buildups.json` and `data/assessments.json`. These are assessments, not confirmed events: each lists its evidence, the ordinary explanations and what could not be confirmed. See `buildup/README.md`.

## Written analyses

Every conflict has a written analysis in `data/analysis/`: the bottom line, forces in place, what they can and can't do, what is missing, how each side reacts, likely steps and warning signs. Each page has two parts that never mix. Where things stand now, what changed, warning signs and forces counted are rewritten after every recording by fixed rules (`analysis/now.mjs`), with no AI running. The judgment is written by Claude, an AI, and dated; once it is out of date it folds away under a heading that says so. When each sign changed is kept on the branch `analysis`. The format and rules are in [analysis/README.md](analysis/README.md).

## Nuclear sites and warheads

- `data/nuclear-sites.json` lists places known or thought to hold, make or be assigned nuclear weapons, compiled by Claude, an AI, from published estimates, mostly by the Federation of American Scientists (FAS). Each record has its source and date; some location lists are from 2014 because nothing newer is public.
- `warheads` is a range, never a count of what is there today. `basis` is `published` when the source gives the number for that site, and `derived` when it was worked out from published launchers and warheads per missile; `how` says which. `high: null` means "at least". `meaning` is `present`, or `assigned` for warheads that may be at sea or in storage elsewhere.
- Where nobody publishes a number, `recorder/strategic/estimate.mjs` works out a range on every recording and marks it `basis: modelled`. It splits a national number over the listed sites and gives each a third to three times its share. On 13 sites with a published count the count fell inside that range every time. Those are bases of similar size; central stores can be far less even, as Kirtland in the US shows, so treat those ranges as rough. `likely`, where present, is the even share, not a best guess from evidence at the site.
- If there is no basis for a range either, `warheads` stays null and `warheadsNote` says why. Don't add the sites up: they leave out most stored warheads. National totals are in `nuclear-forces.json`, which the recording job rereads from FAS once a day.
- Missile brigades are shown at their home bases. Where launchers are at any moment is not shown.
- `positionFrom` says where the map position comes from; `precision: area` means only the surroundings are known.

## Missiles and air defense by country

- `data/missile-systems.json` lists missile and air defense systems and the countries that have them: `operators` holds a country code and the wording of the source about numbers and units, empty when it gives none. `kind` runs from `missile-defense` to `rocket-artillery`; `country` is the maker; `others` names operators that are not countries.
- `recorder/airdefense/collect.mjs` rereads it once a week from the "Operators" sections of the systems' Wikipedia pages (CC BY-SA 4.0, credited and linked in each record; text shortened). `asOf` is the day the page was last edited, not the day the number was counted, and many counts are older. Former and possible operators are left out where the page says so.
- Pages without such a section have their operators written by hand in `systems.mjs`; those don't update on their own.
- A system missing for a country means the page doesn't list it, not that the country has none. Some systems are also carried by ships or aircraft, and some pages mix those in.

## Missile bases, air defense sites and warning radars

- `data/missile-sites.json` lists places outside the nuclear list, compiled by Claude, an AI, from the source linked on each record. `kind` is `missile-defense`, `air-defense`, `warning-radar`, `missile-base` or `missile-production`; `system` is the weapon or radar. It is a hand-made list and does not update on its own: `asOf` is the date of the source, or for Wikipedia the day its page was last edited.
- `mobile: true` marks units whose launchers drive. They are drawn as a circle of at least 25 km around their home town or base; a check enforces it. Where the launchers are now is not shown.
- It is far from complete, and `data/missile-gaps.json` says where and why: `withheld` is left out on purpose, `not-published` means no open source was found, `not-collected` means it still has to be done. Ukraine's unit locations are withheld because of the war; its systems and numbers are still in `missile-systems.json`.
- China's prepared launch sites are groups of four or more launch pads drawn on [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). They show that a site was built, not what is there. The test range at Jiuquan and sites in Xinjiang that may be for testing are left out. China's missile brigades and Moscow's missile defense are in `nuclear-sites.json`.
- North Korean bases are from CSIS Beyond Parallel, which had located 15 of an estimated 20 and gives coordinates for nine.

## Accuracy checks

`checks/check.mjs` looks for records that contradict themselves, each other or the physical world: ships inland, impossible speeds, dates after their own source, the same ship or event listed twice, broken links, chances that don't add up to 100%.

- On every pull request, an error in `data/` fails the tests. A warning, such as an old sighting still shown as under way, does not.
- After every recording it writes `data/checks.json`: `items` lists what it found, and `hold` lists live assets whose latest position is impossible and should not be drawn.
- It can't tell whether a source is right. Records still need comparing with outside sources by sample.

The land map (`checks/land.bin.gz`) is made from Natural Earth, public domain. It counts lakes and rivers as land, so a live ship there is only a warning.

## Known limits

- Aircraft that don't broadcast, or that no volunteer receiver can hear, are missing.
- Many warships don't broadcast while at sea, and Russian and Chinese warships almost never do. Their positions come from dated reports.
- Live ship signals are heard by receivers on shore, so the open ocean is mostly empty.
- A live ship whose radio number is in the ship list is shown under its real name, with the name it broadcasts beside it. The browser does the matching with `data/roster/ship-radio.json`, which holds no positions.
- A live ship that broadcasts only something like "US GOV VESSEL" or "NATO WARSHIP" is named right away, everywhere, by `site/ships/names.mjs`. It reads the names each radio number carried since 2016 from the [Norwegian Coastal Administration's register](https://kystdatahuset.kystverket.no/) ([NLOD 1.0](https://data.norge.no/nlod/en/1.0)), and compares them with the ship lists (`data/roster/ship-names.json`) and Wikidata call signs. A name is shown as certain only when two facts agree: radio number, call sign, IMO number, hull number, or the same name in several years. With one fact it reads "Probably". Numbers many ships share, such as 227000000, are never used. All of this happens in the viewer's browser and is not saved to our files.
- Submarine positions are only what was publicly reported.

## Ships

| Layer | Where it comes from | Saved? |
|---|---|---|
| Live ships | `site/ships/live-ships.mjs` reads Open Waters AIS worldwide in the viewer's browser: searches find the ships every 2 minutes, and a stream then brings signals of up to 10 moving ones as they are heard | No. Most of it is AISHub data, which may be shown but not passed on |
| Recorded ships | `recorder/feeds/openwaters.mjs` and `digitraffic.mjs`, openly licensed positions only | Yes |
| Satellite finds | `recorder/satellite/`, hourly | Yes |

`site/ships/classify.mjs` decides which ships count as military, from the name and type the crew typed in. It is what the ship says it is, not proof.

**Satellite finds.** `.github/workflows/satellite.yml` reads new Sentinel-1 radar passes over the seas in `recorder/satellite/watch.json` and keeps the newest clear Sentinel-2 photo of each naval base. Results are on the `satellite` branch and published as `data/satellite/latest.json`, `photos.json` and `photos/`.

- Wind turbines, oil platforms, rocks and buoys look like ships to radar. Once a month `.github/workflows/satellite-fixed.yml` reads about ten older passes over each sea, and spots where something always stood are left out. An area is shown on the map only once that is done. Results are on the `satellite-fixed` branch.
- How many ships it finds, and how many finds are not ships: [recorder/satellite/accuracy.md](recorder/satellite/accuracy.md).
- Radar shows that a ship is there and its rough length. It can't tell a warship from a tanker, so finds are always "unidentified".
- Water within 300 m of land is not checked. `seenBefore` counts passes in a row with something in the same spot.
- Each place is passed over every few days, not continuously. `cover` says how much of the area a pass saw, so compare counts only between passes with similar cover.

## Every navy's submarines

`recorder/subs/roster.mjs` reads Wikipedia's fleet lists once a day and writes `data/roster/submarines.json` after every recording: each named boat (`units`), classes known only by number (`fleets`), totals by country (`coverage`), and dated public sightings from the past year (`sightings`). `recorder/subs/navies.json` says which page and table each navy is read from.

`recorder/portcalls/collect.mjs` reads, every six hours, which US nuclear submarines and carriers are in Yokosuka and Sasebo, from the lists [Kanagawa Prefecture](https://www.pref.kanagawa.jp/docs/bz3/cnt/f417274/) and [Sasebo City](https://www.city.sasebo.lg.jp/kankyo/kanhoz/chosa.html) publish. It writes `port-calls.json`: `visits` with arrival and departure times (Yokosuka to the minute, Sasebo only the day) and `sightings`, which the ship and submarine lists read. Only facts are kept, with a link. Ships are matched through `ships.json`; a name that isn't in it is reported as a warning and left out. A ship that left is last known at the port on the day it left, not where it is now.

- `last` is the newest public report of where a boat was. It is not where the boat is now. `null` means no dated public sighting was found, which is the case for most boats.
- `homePort` is where a boat is based, not a sighting. Coordinates are in `recorder/subs/ports.json`.
- Sightings come from `data/reported.json` and `recorder/subs/older.json` (checked by hand), the US Navy reports, and Japan's Joint Staff releases. A Japanese release rarely names the boat, so those stay in `sightings` and are not given to a named one.
- Wikipedia is edited by volunteers. A page that suddenly loses a third of its boats is not believed: the older list stays and `errors` says so.
- North Korea is one outside estimate of about 70, and most Chinese boats are known only by class.

## Every navy's ships

`recorder/roster/ships/` lists the navies and coast guards of about 140 countries in `data/roster/ships.json`. Submarines have their own list, above. It runs on GitHub without an account and without AI:

- `build.mjs` runs daily with the aircraft roster. It reads the fleet articles named in `pages.txt`, and each ship's own article, from the bulk copy of Wikipedia that dumps.wikimedia.org publishes, and does nothing until a new copy is out. Radio (MMSI) numbers, IMO numbers and home port positions come from Wikidata. Dated port visits in a ship's own article are kept too. Small navies that no article lists ship by ship are in `listed.json`, read by hand, each with its source and date.
- `reports.mjs` looks every two hours for named ships with a day and a known place in China Military Online (English, and Chinese at 81.cn), the Russian defence ministry's public posts, TASS and Russian Fleet Analysis. `chinese.mjs` and `russian.mjs` read the original languages with fixed word lists. iTamilRadar refuses requests from GitHub, so only the older reports use it. Places come from `places.json`, a list of ports and seas. `seen.json` holds older reports found the same way and checked by hand.
- `earlier.json` holds older sightings of Chinese and Russian ships: Japan's reports since 2022, five to eight years of Russian Fleet Analysis, ministry posts since 2023 and older Chinese articles, the newest four for each ship. `earlier.mjs` makes it and is run by hand, only when the readers change. They are the ship's last public place, often a year or more old, and the map leaves old ones out.
- A Chinese report that says only which fleet a ship trained with has `vague: true` and that fleet's home waters as a wide circle. It gives way to any real place from the 30 days before.
- `homes.mjs` gives Chinese and Russian ships their home port when the list or the ship's own article names one, and otherwise their `fleet`. Most ports come from `bases.json`: the base column of the Russian Wikipedia's fleet list, and the flotilla lists of the Chinese Wikipedia. `bases.mjs` makes that file and is run by hand. Volunteers keep those lists, and they give a ship's official base: Black Sea ships are still listed at Sevastopol though many have moved to Novorossiysk. `added.json` holds ships too new for the lists.
- `recorder/shipnews/` does the same for every other navy, so ship reports stay current without anyone writing them. It reads the dated log [GONAVY](http://www.gonavy.jp/CVLocation.html) keeps of each US carrier (every six hours; the page changes about once a week), naval news feeds (every two hours) and the headlines already collected for the map. A report counts only when one sentence names a ship on the list, one known place and a day. Plans, history and unclear days are left out. "Day of the report" means the text gave no other day. "There since ..., no departure listed" means the log shows the carrier coming in and nothing after it.
- A vague newer report ("in the Atlantic") doesn't replace a precise one from the five days before that lies inside it, unless the precise one was a port.
- `place.mjs` runs with every recording and fills in `last` from all of these, the checked reports in `data/`, US Navy releases and photo captions, Japanese Joint Staff releases, and radio signals that may be stored. It also writes `data/roster/ships-placed.json`, a small file with only the ships that have a place no checked report already shows.
- `homeports.mjs` turns the home port a list names in words into the article of that port, so that its position can be looked up. `ported.mjs` then writes `data/roster/ported.json` with every page build: each counted ship and submarine once, at its home port or in its country's number (`total` = `based` + `noBase`). A list row in `fleets` may carry `homes: [{homePort, lat, lon, count}]`. A ship known only by its fleet is counted under `fleets`. A home port is where a ship belongs, never a sighting.

| Field | What it holds |
|---|---|
| `units` | One row per named ship: class, type, `operator`, `status`, home port, numbers, `source` (a place in `sources`) and `asOf`, the last edit of that article |
| `last` | The newest public report or signal of where the ship was, with its own date. It is not where the ship is now. `null` means unknown |
| `sightings` | Every dated written report of the last 400 days, newest first, one a day for each ship. `radiusKm` of 10 or less means in that port; a sea is a wide circle. "(day of the report)" in `place` means the source gives no other day |
| `estimate` | Left empty here for a separate, labeled estimate. It is never mixed into `last` |
| `fleets` | Ships known only as a number of a class, after taking away those named in `units` |
| `coverage` | For each country: `listed` (named), `counted` (known only by number), `building`, `located` and `locatedWeek` |
| `noList` | Navies for which no public list was found. Empty since December 2026 |

- `status: "unknown"` marks ships that only Wikidata names, where nothing says whether they still serve. That is how the coast guards of Japan and Sweden are listed.
- Small boats are listed only where the article lists them, so totals can't be compared between countries: Italy's coast guard counts every launch and others count none.
- Volunteers edit these lists and some are years out of date. If the world total drops by more than a fifth, the last list stays.

## Submarine-hunting patrols

After every recording `recorder/subs/patrols.mjs` goes through the recorded flights of P-8, P-1, P-3 and Atlantique 2 aircraft and writes `data/patrols.json`. A flight is listed when it spent at least 20 minutes below 10,000 ft, turned through at least two full circles, and did so more than about 45 km from any land.

- It is a clue that a crew was searching, training or watching ships there. It never means a submarine was found.
- Most patrols fly out of reach of volunteer receivers, so an empty list does not mean nobody was looking.
- The limits were set by hand against the first 6 archived days, where one flight qualified, out of 69 aircraft of these kinds: a P-8 off Florida on 21 December 2026.

## Estimates of what nobody has reported

`recorder/estimates/` works out where ships, submarines and aircraft probably are when their last report is old, and writes `data/estimates.json` about once an hour. Fixed rules and learned weights; no person or AI takes part. An estimate is never a sighting: draw it with a dotted outline and the word "Estimated". `site/estimates/estimates-layer.mjs` turns the file into shapes.

**Ships and submarines.** Starting from the last dated place, it works out how far the ship can have sailed by sea since, then mixes simple guesses: still there, back at a port it uses, where its navy usually sails, on the side of the strait it was heading for. How much each guess counts was learned from past sightings (`learn.mjs`): Japan's reports of Chinese and Russian ships since 2022, and a year of US Navy photo captions, which `ships.mjs` keeps reading.

- `lat`, `lon`, `radiusKm`: the likeliest circle, and `p` the chance the ship is in it. `areas` holds the real shapes, `seas` the chances by sea.
- Dated sightings also come from the ship list (`roster/ships.json`), except on days the source itself is read. Ships known by name in one place and by hull number in another are joined, so none is estimated twice.
- Ships the learning data doesn't cover (Chinese and Russian ships far from Japan, and every navy but the US) have their own weights, learned from 70 pairs of sightings (`learn-away.mjs`).
- Last seen in a home port, and not US, Chinese or Russian: a 30% chance of being away is assumed after five days.
- `basis: "home port"`: a submarine or warship with no dated sighting this year. Its chance of being away is assumed or published, not measured.
- Missile submarines keep the share at sea published by the Federation of American Scientists (`published-at-sea.json`). No estimate narrows a patrol to less than an ocean area.

**Aircraft.** When a signal stops in flight, it names the airfields where the aircraft probably landed, from its heading and height, nearby airfields, and where it and aircraft like it landed before.

**How often it is right**, on later cases kept out of the learning (`tests` in the file, by time since last seen):

| What | Result | Simple guess |
|---|---|---|
| US ships: the sea named first | 82% of 288 | 83%, same sea as last time |
| Chinese ships near Japan: the sea named first | 49% of 140 | 40% |
| Russian ships near Japan: the sea named first | 40% of 119 | 23% |
| Where the 80% area held the ship: US, Chinese, Russian | 92%, 91%, 88% | |
| Aircraft: the airfield named first | 62% of 109; 91% when it says 60% or more | 55%, nearest airfield |

- Ships elsewhere: 70 cases of 39 ships, each checked with weights learned from the others. The sea named first was right 29% of the time, against 36% for "same sea as last time", so trust the area, not the sea. The 80% area held the ship 82% of the time; before these weights it was about a quarter for ships unseen for over five days. Ships often sail in groups, so the cases are fewer than they look.
- For US ships the method names the sea no better than assuming the ship stayed. What it adds is how sure to be, and how far to look.
- The areas are large, often the size of a sea. That is what the public data supports.
- The tests use ships that were seen again. Ships that hide well are never in them, so real accuracy for those is unknown.
- Submarines: too few dated sightings to test.
- That a Chinese or Russian ship back on its home side is in port half the time is an assumption.

**Full counts.** `counts` gives, by navy and sea, the number confirmed in the last week, the estimated number and an 80% range. `situations` does the same around each place the buildup detector watches; around Taiwan it uses the ministry's own daily count. `notWorkedOut` lists numbers left out because most of that navy has never been sighted.

To learn again after changing the method: `node recorder/estimates/learn.mjs`, `learn-away.mjs --list <roster/ships.json>`, and `learn-air.mjs --tracks <recorded days>`.

## Official notices

About once an hour `recorder/official/` reads US and UK travel advice, US ship warnings, US flight restrictions, US warnings about foreign airspace, and White House actions. It writes `data/official-signals.json` (the clues) and `data/official-status.json` (which sources answered).

- A clue counts as unusual only against an earlier reading. Counts need 14 recorded days before anything can be called above normal.
- A source that fails or changes shape is reported as failed, never as "nothing happening".
- It also reads FAA reroutes put down to special or military operations, offshore airspace booked for the military near Florida and Guam, whole-airport closures there, new Coast Guard naval notices, and the EU's airspace warnings for every conflict. `recorder/official/NOTICES-TEST.md` says how each did against past operations. Only one can count as unusual: Miami reroutes for "special operations" while no protected visit is under way in Florida.
- Records a person checked by hand are in `recorder/official/checked.json`. Everything expires after 7 days.

Also left out: the FAA's NOTAM search, US ship alerts (MARAD) and US embassy pages (all refuse automated requests), Japan's sea warnings (robots.txt bars that folder) and Spain's Mediterranean warnings (reuse terms unclear, and few are military).

Left out on purpose: prediction markets (Kalshi forbids public display, and Polymarket bars market data distributors), ship insurance areas (revised a few times a year, after events), oil prices (moved by too many other things to point at a place) and Pentagon contract awards (mostly routine support).

## Signs of preparation

`recorder/preparation/` runs with each recording; each source has its own pace. Tests and dropped ideas: `recorder/preparation/RESULTS.md`. None of these feeds the odds.

| File | What it holds | Source |
|---|---|---|
| `roster/ship-articles.json` | The Wikipedia article about each ship on the map, used to look up its photo. Made with the ship roster. The photos are not stored: `site/js/photo.js` asks Wikipedia for one when an item is opened, and shows it only with its photographer and a free license |
| `../conflict/<id>.html` | One plain page per conflict, with how serious it is, the odds, events and headlines, so a link can be shared and previewed. Rewritten at every recording by `recorder/pages/build.mjs` from the files above, with a list at `conflict/` and a `sitemap.xml` |
| `straits.json` | Ships a day through four straits, as weekly averages for the past year, with the 2025 average as the usual level. From IMF PortWatch, about a week behind. Made by `recorder/straits/`, which asks only for these straits and the newest weeks, because the IMF's terms don't allow bulk downloads |
| `nights.json` | The next five nights at each conflict: hours without moonlight, cloud, highest waves. `null` means the forecast has no value. Places are set in `recorder/preparation/nights.json` | NOAA GFS; PacIOOS WaveWatch III |
| `purchases.json` | US military requests of the last 45 days to hire ships, or to buy fuel, lodging, food and port services near a conflict. Contact details are never kept | SAM.gov daily public file |
| `charters.json` | Airliners flying under US Transportation Command call signs, with weekly counts and what is usual | adsb.lol daily archive; `data/charters-history.json` is the starting record |
| `preparation-signals.json`, `internet.json` | Sudden drops in internet use by country, about two days late | Tor Metrics |

## Asia-Pacific official reports

About once an hour `recorder/asia/` reads reports on Japan, Taiwan and China and writes `data/asia/latest.json`. No one reviews it. Times are UTC unless noted.

- `japan`: the Joint Staff's releases on Chinese, Russian and North Korean ships and aircraft near Japan.
  - Each entry in `sightings` has a time (`at`, or only a date where no hour was given), a position with `radiusKm`, `heading`, and the `ships` seen there with class and hull number. The release gives a distance and direction from a named point, so the position is worked out from that.
  - Aircraft releases give no position. `passed` names the straits they flew through, if any.
  - `sightings: null` means the PDF has not been read yet. An empty list means it gave no position.
- `missiles`: Japan's defence ministry releases on North Korean launches. `stage` is `first alert` (a launch was detected, nothing more) or `details`. `launches` gives time, peak height and distance flown where stated. `area` is a wide circle over the part of the country named, never a launch site. One launch can have both an alert and a details entry.
- `senkaku`: Chinese coast guard ships each day in the zone next to the Senkaku Islands (`contiguousZone`) and, of those, in the waters Japan claims as territorial (`territorialWaters`). Each month is checked against the totals printed in the table. Source: Japan Coast Guard, [Public Data License 1.0](https://www.digital.go.jp/resources/open_data/public_data_license_v1.0), processed by this project.
- `taiwan`: Chinese aircraft and ships around Taiwan in the 24 hours to 6 a.m. Taiwan time each day. The defence ministry bars automated reading of its site, so this comes from an openly licensed table that copies its figures. `ships` counts navy and government ships together. `crossed` is null where the table is unclear about the median line. No position is given for any of them.
- `closures`: sea areas that China's coastal safety offices close for live fire, other military activity or rocket launches and debris, with their corner points. `windows` holds exact start and end times; `from` and `to` are days in Beijing time. `status` is worked out when the file is written, so a map should compare `windows` with the clock. A closure says where activity is announced, not that it took place.
- `sources` shows when each one last answered. One that fails keeps its older records and says so. `unread` lists notices that could not be read. Each site's robots.txt is followed.

### China's navy

- `data/bases-china-navy.json`: naval bases and outposts not listed elsewhere. Sites with `radiusKm` were measured from unnamed dots on a map in the US report, so they are somewhere inside the circle.
- `data/china-navy.json`: how many ships of each kind China has, and which flotillas have which home base, from the US [2025 report on China's military](https://media.defense.gov/2025/Dec/23/2003849070/-1/-1/1/annual-report-to-congress-military-and-security-developments-involving-the-peoples-republic-of-china-2025.pdf) (public domain). A null `baseId` is a unit the report counts without saying where it is. A home base is not where the ships are now. These two files are kept by hand and change only when a new report comes out.

## Announced firing areas

About once an hour `recorder/firing/` reads the ship warnings in force worldwide from the US National Geospatial-Intelligence Agency and writes `data/firing-areas.json`: every announced gunnery, missile, rocket and hazardous-operations area with its corners, the original wording and when it ends. `kind` is `military`, `space`, `hazard` or `mine` (a sea mine reported at that point; it may have been cleared since `issued`).

- The same file holds US offshore airspace booked for the military in the next 3 days (`kind` `airspace`, from the FAA, with `windows`) and naval sea areas from the Coast Guard (ids starting `uscg-`). Some of those are standing practice areas that are not in use every day.
- Countries often announce missile tests as rocket launches, so `space` areas can be either.
- An area is an announcement. It does not show that anything was fired.
- The US rewrites most foreign notices as plain "hazardous operations", so `hazard` can be a missile test, gunnery or civil work. `near` names a known test or launch site within 60 km; that is a hint about the purpose, not a statement by the notice.
- `errors` names any list that could not be read, so a missing area is not mistaken for a quiet sea.

## Military airfields

`data/bases-mea.json` (Middle East, South Asia and Africa) and `data/bases-asia.json` (East and Southeast Asia, Australia and New Zealand) list military airfields from [OurAirports](https://ourairports.com/data/) (public domain, edited by volunteers). It says where an airfield is, not who is there now. `recorder/bases/from-ourairports.mjs` rebuilds them, and the `skip-` files there list what was left out and why. `add-asia.json` adds airfields the filters would miss; where the list itself does not call one military, its note says so.

`data/bases-europe.json` does the same for Russia and Europe, with `skip-europe.json` for what was left out and `add-europe.json` for airfields the name rule misses and for occupied ones, where `operator` is Russia and `country` stays Ukraine.

## Russia and Ukraine

`recorder/europe/` writes these files. `europe/status.json` says when each source last answered; when one fails, its last good file stays with its own older time.

| File | Source | Read this first |
|---|---|---|
| `europe/front.json` | Ukraine's General Staff, from the public page of [its own channel](https://t.me/s/GeneralStaffZSU), hourly check, one report a day | Russian attacks per front sector, counted by a party to the war. `null` means no number was given, not zero. Circles are rough sector locations, not a front line |
| `europe/strikes-on-ukraine.json` | Ukraine's Air Force, from the public page of [its own channel](https://t.me/s/kpszsu), hourly check, one or two reports a day | Russian drones and missiles, how many drones were stopped, how many places were hit and the areas they came from. Counted by a party to the war |
| `europe/strikes-on-russia.json` | Russia's defence ministry, from the public page of [its own channel](https://t.me/s/mod_russia), hourly check, two reports a day | Ukrainian drones Russia says it shot down and the regions it names. Counted by a party to the war |
| `europe/control.json` | [VIINA](https://github.com/zhukovyuri/VIINA), Georgetown University, ODbL, every 12 hours | Who holds each settlement by majority vote of up to five control maps, what changed hands in 30 days, and outlines of held and contested areas. As fine as the distance between villages. `agree` of `votes` says how many maps agree |
| `europe/russian-units.json` | Daily assessments by the Institute for the Study of War, published by the [Critical Threats Project](https://www.criticalthreats.org/analysis), hourly check, about one page a day | Russian brigades, regiments and divisions reported in a front sector or region, with the date and a link. Facts only, no text is copied. Areas are whole sectors, not positions, and most units are never named |
| `europe/confirmed.json` | [Oryx, collected by Lee Drake](https://github.com/leedrake5/Russia-Ukraine), MIT, every 6 hours | Losses on both sides with a photo or video each. Real losses are higher |
| `europe/losses.json` | Ukraine's General Staff through [Petro Ivaniuk's dataset](https://github.com/PetroIvaniuk/2022-Ukraine-Russia-War-Dataset), MIT, every 6 hours | Russian equipment losses as Ukraine claims them, not confirmed |

## Areas of control and front lines

`control/index.json` lists the wars with a map of who holds what: the `sides`, every date there is a file for, the source and its licence, and `precision` (`line` for a line drawn from current settlement data, `approx` for a rough area from the best dated source).

- `control/<war>/<date>.json`: each side's area as polygons, its size in square km, its share of the country, and `front`, the lines where the sides meet with the attacker on the left. Neighbouring areas share exactly the same points.
- `control/<war>/moves.json`: ground that changed hands in the last 7, 30 and 90 days and between dates (`moves`), each patch with its size and the direction the line moved, and the size of each side's area week by week (`steps`). Patches under 5 square km count in the total but are not drawn.

Ukraine comes from [VIINA](https://github.com/zhukovyuri/VIINA) (ODbL), read twice a day by `recorder/europe/control.mjs`. It starts the day before the full invasion, with Crimea and the breakaway areas of 2014 as [Natural Earth](https://www.naturalearthdata.com/) (public domain) draws them, kept only where VIINA agrees. What to know when quoting it:

- Shares are of all Ukraine, Crimea included. A place counts with all the land nearer to it than to any other place, so the line is only as fine as the distance between villages, and gains over a week or a month are rough. Other counts of the same month differ by tens to hundreds of square km.
- The source is usually a few days behind. `latest` is the day it describes.
The other wars come from maps that volunteers keep up to date on Wikimedia Commons, read by `recorder/control/commons.mjs` every six hours. `recorder/control/maps.mjs` lists them, with the color of each side. The script reads the picture's colors, so town names and roads are filled in from what is around them. A picture that no longer lines up with the country's outline, or has colors it does not know, is refused: `control/status.json` says so, and the last good reading stays with its own date. Older versions of the same picture give the past. A patch over 2% of the country in one step carries `maybeRedrawn`, because it is more often volunteers changing how they color empty land than ground taken. These areas are marked `approx`, because a volunteer drew them by hand, and `checked` is when the script last looked for a newer version.

Not covered: Haiti, Ethiopia, the Lake Chad area, Mozambique, Colombia, Iran and the fighting in and around Pakistan. No free, openly licensed map of who holds what there was found that is recent enough or can be read by a script. Eastern Congo's is from May 2025.

- `node recorder/control/report.mjs <control folder>` prints all of it as numbers.

## Alerts

Each run, `recorder/alerts/` compares the data with the last run and writes big changes to `data/alerts.json`. `send.mjs` posts each one as an issue labelled `alert`, the public record, and sends it to the free [ntfy](https://ntfy.sh/) phone app. The app's channel name works like a password and is kept in the repository secret `NTFY_TOPIC`; without it, alerts are only posted here. An issue labelled `sent-to-phone` was handed to ntfy, and a failed send is tried again for 6 hours. Anyone can follow along by watching the repository's issues.

| Change | Alerts when |
|---|---|
| Odds | The shown probability moves 10 points or more since the last alert, or crosses 50% |
| Conflict | An area listed as tension or ceasefire turns to fighting, or back |
| Report of force | A collected report describes force already used in an area listed as tension. Marked as not confirmed |
| Buildup | A new hand-checked buildup, or the buildup detector raises an alert. A group of lost signals counts only when strong |
| Aircraft carrier | A newer dated report puts it at sea after a port, or at least 800 km away, or a US Navy headline says one arrived or left |
| Warning sign | One of the signs in `data/warning-signs.json` is newly seen. Two or more at once for the same area are sent right away |
| Travel advice | US or UK advice rises for a watched area |

Changes on one subject are combined. Ordinary alerts are at most 4 a day, 6 hours apart per subject, and wait from 10 PM to 7 AM Phoenix time. A conflict starting, a report of force and an odds jump of 20 points or past 50% are sent at once. A file seen for the first time only sets the starting point. The thresholds are starting choices and have not been tuned.

## US forces

About once an hour `recorder/us/` reads official US sources into `data/us/`. Nobody reviews the result.

- `reports.json`: headlines about deployments, port visits, exercises, strikes and new or closing units, from DVIDS, navy.mil, marines.mil, af.mil and war.gov. `date` is the day the event happened on DVIDS items, and the day of publication on the others (`dateMeans`).
- `units.json`: the last places abroad that DVIDS credited each unit from (about 50 units, each checked every five hours). That shows some of the unit was there, not all of it.
- `deployments.json`: recent deployments checked by hand in `data/us-units.json`, each with its source. It needs no upkeep: a later DVIDS sighting is added as `later`, a record unconfirmed for 45 days is marked `old`, and it is dropped after 120 days or when the tour ends. `confidence` is `official` or `reported` (named sources or a second-hand count). Records without a position have no released place, or are on the ship named in `aboard`. Draw this file, not `data/us-units.json`.
- `troops.json`: the Pentagon's quarterly count by country. It leaves out temporary deployments, so it is far too low for places such as Jordan and Kuwait.
- `installations.json`: official list of sites in the United States and its territories. `data/bases-us.json` adds sites abroad and in the territories, with positions from Wikipedia. Records whose source is the Congressional Research Service come from its July 2024 list of overseas bases (R48123, public domain); each says whether it is a long-term US base or a host country's site that US forces can use, and `positionSource` says where the point is from. The report's sites in Iraq, Syria and Chad are left out, because US forces have since left or closed bases there.

Headlines about a named person are left out. A place that isn't a known base is drawn at least 50 km wide, and an undisclosed location stays off the map. army.mil and southcom.mil refuse automated readers and are not read. USNI News is not copied, because its text is copyrighted.

## Ground forces of every country
`recorder/ground/` runs once a week on GitHub (`ground.yml`) and is published as `data/ground/`. It covers 197 countries. Nobody reviews the numbers, and every one keeps its source and year.
- `people.json`: active, reserve and paramilitary strength. Sources disagree, so each estimate is kept and `active` is the range between them.
- `equipment.json`, with a file per country in `equipment/`: tanks, armored vehicles, artillery and other weapons. Single vehicles are not tracked publicly one by one, so these are counts by type. A type with no published number has `n: null`, which makes its country's total a minimum. `said` is the source's own wording, and `caveat` is a warning to show with the list.
- `units.json`: units whose own article says they still exist, plus units named in the lists of 31 articles about China, Russia, North Korea, Syria, Libya and the Palestinian territories (`rosters.mjs`). The position is a home, not where the unit is now. `precision` says how well it is known: `base` or `town` is its own home, `parent` only the home of the formation above it, `area` only the region. `formations` compares the named units with published totals, so a gap can be seen.
- `abroad.json`: troops one country has in another, drawn over the whole host country or UN mission area, never a camp.
- `coverage.json`: how much is known, and which countries have nothing published.

Sources: Wikipedia (mostly repeating the IISS Military Balance), the last CIA World Factbook, the World Bank, the UN and the Pentagon. The Factbook closed in February 2026, so its figures will age. Wikipedia asks automated readers for a contact, so requests to it carry this repository's address.

## UN peacekeeping missions

`recorder/peacekeepers/` checks daily for the UN's monthly headcount and writes `data/un-missions.json`: troops, police and observers in each mission and the change over a year. The figures run one to three months behind. Each mission is drawn as the area it covers, never a camp. Source: United Nations Department of Peace Operations, via the Humanitarian Data Exchange, [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/).

## Adding a feed

Add `recorder/feeds/<name>.mjs` exporting `kind`, `attribution`, `url` and `read()`. See `recorder/feeds/digitraffic.mjs`.

Run the tests with `node --test recorder/test/*.mjs` (Node 22, no packages).

## Dated records for Russia and Europe

Written by hand from published reports, each with its date, source and link. They do not update by themselves, so show the date.

- `data/reported-europe.json`: ships and units, one record each, in the same shape as `reported-mea.json`. Hide a record after its `showUntil` date.
- `data/bases-russia.json`: Russian army sites being built or brought back into use. Positions are the nearest town, from GeoNames (CC BY 4.0).
- `data/exercises.json`: announced exercises. `start` and `end` are days, or null when no date is published. Show one as running only between those days, and hide it after `end`.

## Licences

Code: MIT. Aircraft data: [adsb.lol](https://www.adsb.lol/), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), and the recorded aircraft data here is offered under the same licence. Operators and extra military airframes: [plane-alert-db](https://github.com/sdr-enthusiasts/plane-alert-db), ODbL 1.0. Ship data: Fintraffic / [digitraffic.fi](https://www.digitraffic.fi/en/), CC BY 4.0; [Open Waters AIS](https://openwaters.io/ais/) volunteer receivers, CC0; Norwegian Coastal Administration and BarentsWatch, [NLOD 2.0](https://data.norge.no/nlod/en/2.0). Live ships shown on the map, not saved: [AISHub contributors](https://www.aishub.net). Ship finder land mask: ESA WorldCover 2021, CC BY 4.0. Heat: NASA FIRMS. Tremors: USGS. Solar storms: NOAA SWPC. Launches: The Space Devs. Satellite photos: contains modified Copernicus Sentinel data. Asia-Pacific reports: Japan Ministry of Defense, [Public Data License 1.0](https://www.digital.go.jp/resources/open_data/public_data_license_v1.0), processed by this project; Taiwan defence ministry counts compiled by Adam Pan, [PLA tracker](https://pla-tracker.skyfaring.net/en/), CC BY 4.0. Collected conflict reports, and missile and air defense systems by country: Wikipedia contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). US military reports, counts and sites: US government works in the public domain. Country positions: [world-countries](https://github.com/mledoze/countries), ODbL 1.0. Control of places in Ukraine: [VIINA](https://github.com/zhukovyuri/VIINA), ODbL 1.0; `europe/control.json` is offered under the same licence. Equipment losses: Petro Ivaniuk and Lee Drake, MIT. Region positions in Russia and Ukraine: Natural Earth, public domain. Positions of some Russian sites: [GeoNames](https://www.geonames.org), CC BY 4.0.

## The map

`site/` is plain HTML, CSS and JavaScript modules with no build step. `js/data.js` loads each file on its own, so one missing or broken file hides only its layer, and the browser keeps the last good copy. `js/map.js` draws with MapLibre GL, `js/timeline.js` is the scrubber, and `js/app.js` holds the panels. Libraries, fonts and country outlines are in the repository. Close-up streets and runways come from OpenFreeMap, and the map works without them. The satellite pictures are NASA's Blue Marble (public domain) and, close in, the 2016 [EOxCloudless](https://cloudless.eox.at) by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0. Later EOX years don't allow every use, so stay with 2016. Mountain heights come from [Mapterhorn](https://mapterhorn.com/attribution/). The pictures show what the ground looked like years ago, not today. The 3D models are built by `js/models.js`, made for this project and MIT like the rest of the code.

- `PRIORITY` in `js/map.js` is the order in which markers and names get their place. They never overlap: what doesn't fit waits until you zoom in. Give a new layer its place there.
- `js/extra.js` reads the files for nuclear sites, missile sites (a circle, never a marker, for launchers that move), estimated positions (dotted, drawn only for now, never for a unit that is heard live), the front in Ukraine, announced areas, clues, sightings, patrols, exercises, home bases and troops abroad, and decides what applied at a given time. `js/extra-views.js` holds their panels. To add a layer, give it a line in `GROUPS` in `js/app.js`; new layers use their own default even for returning visitors.
- `js/countries.js` shows one country at a time: the full known number first, then how much of it has a place. It reads the lists in `roster/`, `ground/`, `missile-systems.json` and `china-navy.json` only when a country is opened.
- A nuclear site and a base at the same place share one marker. Warhead numbers are never added up by site.
- Filled marker: a known port or a stated position. Outline: only a region is known. Fainter: an older report.
- Troops on the ground are always drawn as an area of 60 km or more, labelled as widened on purpose.
- After editing `site/js` or `site/app.css`, run `node tools/stamp.mjs`; a test fails otherwise. It stops browsers mixing old and new files.
- The timeline shows only what had been reported or recorded by the chosen time. Nothing is filled in between recordings.
- `data/reported.json` and `data/events.json` are compiled by hand from published reports; `tools/build-data.mjs` checks and merges them.
