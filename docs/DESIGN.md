# Design system

**What it is:** a live operations map of the world's militaries, for anyone curious, that says what is moving and what it may mean.
**How it should feel:** calm, precise, alive.

If something new doesn't fit a piece below, change the piece here first, then use it everywhere.

## Layout

| Screen | Where things go |
|---|---|
| Phone, up to 760 px | The map fills the screen. Search on top, one headline card under it, a one-line timeline and three tabs in one dock at the bottom. Something tapped on the map opens as a strip (below). Lists open in a sheet over the map. |
| Tablet, laptop, 761 to 1499 px | One floating panel on the left holds search, tabs, lists and details. Timeline along the bottom. |
| Wide, from 1500 px | The list stays on the left and the chosen item opens on the right. |
| Low windows, under 560 px high | The timeline shrinks to one line. |

- The map runs under every panel. `pad()` in `app.js` says how much they cover, so a chosen place lands in the free part. Check it when a panel's size changes.
- One main thing per screen. New content goes inside a situation, an event or a layer's page. It doesn't get its own floating box, and there is no fourth tab.

### The strip

A tap on the map must not hide the map. On a phone the item opens as `stripView()`: its name, `sub()`, and one line on what the outline means. Pulling it up, or a tap, opens the rest. Moving the map brings the strip back. Any new kind of item needs a `sub()` that says it all in one line.

`fit()` in `map.js` brings the item's whole area into the free part of the screen. After a tap it moves the map only when something would be hidden, and never zooms in. Pulling up a conflict's strip zooms to the conflict and its key places.

## Keeping the map calm

The map opens in the **simple view**. It answers two questions: where is the fighting, and what is moving.

1. A new layer starts off. It goes in `DETAILED` in `app.js` if it belongs with nuclear sites, posts and warning signs, and otherwise only in Layers. To start on, it has to replace something.
2. There are five shapes to learn: ship, carrier at sea, submarine, aircraft, event. `SHAPE` in `map.js` folds other kinds into these. The exact type is in the item's page.
3. One place shows one group. Everything afloat shares the source `sea`. A new list of ships joins it through `AFLOAT` and doesn't get its own pills.
4. No outlines until something is chosen. Fighting and tension are soft patches. Only the chosen item draws a line around its area.
5. What is estimated, or is a home and not a sighting, starts at zoom 4.4 or closer (`CLOSER`), below everything that was seen.
6. Key places (`stake`) are on the map only while their conflict, or one of them, is chosen. They are plain white squares with a name, and they come first in `PRIORITY` because they are the answer to the tap.
7. No new buttons over the map. A setting goes in Layers, and an action goes on the item's page.

## Adding a lot of content without clutter

1. Open with the answer: a `p.lead` of two or three sentences.
2. Give each topic one `h3`, followed by its content. From three topics on, `folded()` in `js/ui.js` turns them into sections that open on a tap. The first starts open.
3. A closed section must still say something. It shows how many items it holds, or the `data-note` on its `h3`, such as "2 of 7 seen".
   Add `data-open` to an `h3` whose section should start open too. Use it at most once on a page.
4. Before adding a caption, badge or card, take one away.

## Pieces

| Piece | Use it for |
|---|---|
| `.sit` | A situation in the list: name, state, the odds that matter most |
| `followButton()` | Follow a conflict. Followed ones come first in the list with "3 new". Remembered in the browser only |
| `.row` | Any item that opens something |
| `photo(x)` | A photo of the ship or aircraft, under its name. Always with photographer and license. Says so when it shows only the same type or class. Its space is held while it loads, and closes when there is none |
| `shareButton(x, say)` | Beside Follow on a conflict or buildup. Opens the phone's share menu, or copies the link to its page in `conflict/`. Those pages use the same colors and type, need no scripts, and hold only what the map shows |
| `newsList()` | Headlines from other sites. They are links that open the article, and always say they are unchecked |
| `lastDayList()` | What changed in the 24 hours before the chosen moment, five lines at most, at the top of Events |
| `oddsPast()` | How a situation's odds moved. One stepped line, shown only once they have moved |
| `riskPage()` | "Is my area at risk?", for people who live there. Regions only, never single sites. The amber shading is on the map only while the page is open, and the level is always in words too |
| `straitFor()` | Ships through a strait on its conflict's page, against an ordinary year |
| `stakesSection()` | What a conflict is fought over: key places, what each side wants, and what isn't a place. Text in `data/stakes/` |
| `.fresh` | The one fact people came for, with its age |
| `.odds` with `.bar` | Chances. A percentage is always written beside the bar. `.bar s` is the range |
| `meter()` | A level on a fixed scale, such as seriousness. Never a chance |
| `ol.steps` | Things that happen in order |
| `ul.watch` | Warning signs. `li.on` has happened. Also say so in words |
| `.tally`, `.cmp`, `dl` | Counts, comparisons, facts |
| `.warn` | A limit people must know before trusting what is above it |
| `.btn`, `.seg`, `.switch`, `.chips` | An action, one of a few choices, on or off, filters |

## Colour

Values are in `:root` in `app.css` and repeated for the map in `COLOR` and `TONE` in `js/icons.js`. Change both.

- Surfaces are blue-black and get lighter as they come closer: space, sea, panel, up, hover.
- Sides: United States blue, China yellow, Russia pink, everyone else green. Red is fighting only. Orange is tension and warning signs only.
- These were picked by comparing every pair in full color vision and in three kinds of color blindness. Green and red stay close for some people, so a side is never shown by color alone: its flag goes with it.
- Buttons and switches are off-white, so colour always means something. Never let colour carry the meaning alone.

## Type

Archivo, one family. Headings and big numbers use its wider cut, map labels a narrower one. Sizes: 22 title, 19 to 20 key fact, 16 to 17 heading and lead, 15 body, 14 small, 13 the smallest anywhere. Sentence case.

## Shape

Spacing in steps of 4 px. Corners: 16 floating panels, 14 cards, 10 controls, full round for pills and switches. No card inside a card.

## Markers

- Filled: the place is known. Outline: only the region is. Dotted: estimated. Fainter: older.
- Several of one kind close together become one pill with the shape and the number. It takes a side's colour only when all of them are on that side, and is white when sides are mixed.
- The live map is about now. Radar finds are off at first and older than 2 days are not drawn. A ship's report leaves the map after 30 days, or after 14 when an estimate can take its place, unless the ship is in dock. Each ship is drawn once. What leaves the map stays in the layer's list, in search and on past dates.
- A house with a number is the aircraft and ships that belong at that base or port, never where they are. A dotted house, one for each country, holds those whose base or port nobody names, so the numbers always add up to the full count. Houses start at zoom 4.4 and give way to everything that was seen. What is heard live is part of the count and is not added.
- Nothing overlaps. `PRIORITY` in `map.js` decides who keeps the space, and a new layer needs a place in it.

## Flags

Every ship, aircraft, base and group carries its country's flag, on the map, in lists and beside the title of its page.

- On the map: `feat()` sets `flag`, and the group pill shows up to three countries, the United States, China and Russia first. A new layer needs only a `country`, `operator` or `nat` on its items.
- In lists: `marked(x)`. Anywhere else: `flag(code)` in `app.js`.
- The picture is `vendor/flags.webp` (flag-icons, MIT). It loads after the first map, and marks drawn before then are filled in.

## The Earth

- First view: 21 small pictures in `site/earth/` cover the whole world, from our own page, and only after the plain map is up. NASA's sharper ones start at zoom 2.5 on a phone. Don't let the first view need another server. The screen check counts them in "downloaded in all", which it could not do while they came from NASA.

It should look like the board of a strategy game: the real world, seen from above, with armies on it.

- `js/basemap.js` lays NASA's satellite picture over the plain land and sea, and a sharper one from zoom 7. Both are toned down, so markers stay the brightest things. Without internet, or when a picture server is down, the plain map shows through.
- Seen from afar the globe is upright. From zoom 4 it leans back by itself, 48 degrees at most, and mountains rise from zoom 5.5. Nobody has to learn a gesture for it. Never set a pitch in `easeTo`: the lean follows the zoom.
- A device that can't draw the mountains smoothly while moving loses them by itself and keeps the rest.
- Only borders between countries are drawn as lines. A drawn coast never quite fits the one in the picture.
- Pictures must be free, without an account, and licensed for an open project. EOX's mosaic is free only in its 2016 version.

## Models

- `js/models.js` builds each ship, aircraft and vehicle from plain shapes. They are drawn for this project, so nobody else owns them. Keep each under 1,600 triangles.
- A model takes the place of a marker from zoom 4.5 on. It never adds a marker, a name or a tap target: the map decides what fits, and `js/models-layer.js` draws what it chose. Far out, the small markers are pictures of the same models from above.
- Only a known place gets a model. An outline or dotted marker stays flat at every zoom, so that a guess never looks as solid as a sighting.
- A model stands for a type, not one exact ship: `shapeOf()` picks it from the item's kind and type. An unknown aircraft type gets the ordinary jet.
- Models are far larger than life. Without a reported heading, all stand at the same angle. White water behind a ship means it reports a speed of 3 knots or more.

## Ground held in a war

- `js/war-layer.js` shades each side's ground in its own colour, with the front as one dark line that carries both colours. Bright patches are ground won, arrows show which way the line moved, dashed lines are older fronts.
- An approximate map (`precision: "approx"`) is paler and never gets a front line.
- A map more than 30 days old is fainter still, and the strip and page give its month.
- A war with mapped ground has no patch or circle for the same fighting.
- The slider, the gains and the comparison are on the war's own page (`js/war-view.js`), not on the map.

## Motion

150 to 300 ms, only to show where something came from or that a tap worked. Only the dot beside "Updated" and the lights on trails move by themselves. All of it stops when the visitor's device asks for less motion.

## Speed on phones

- The map is drawn at no more than 2 pixels per screen pixel.
- Data that hasn't changed is not handed to the map again, and empty layers are switched off (`put()` in `map.js`).
- The fine coastline (3.6 MB) and the drawn atmosphere are left out on phones.
- `first-globe.js` draws a still globe as soon as the light outline arrives, in the map's own view, size and colors. The map library, the page's scripts and the dated reports load side by side. The headline and lists show before the map is up.
- Before the first map, load only what it shows. Everything else goes in `more()` in `app.js`. Estimates and live posts wait for `lookCloser()`: a zoom or an open list on a phone.
- After a file arrives, call `soon()`, not `refresh()`: files that arrive together then share one redraw, and it waits until the map is at rest.
- `createMap()` writes every source and layer into a style (`plan.js`) before the library is there, and the map starts with all of them at once. Add new first-view layers above that point, and late ones in `dress()`.
- While fingers move the map, no layer loads or sorts anything: what is on screen stretches until they stop (`steady()` in `pace.js`). Don't ask the map what it shows (`queryRenderedFeatures`) while it moves; with mountains on that stops the graphics chip.
- `pace.js` notices a device that can't keep up and draws the map with fewer pixels, and it remembers that for two weeks. Use its `whenSlow()` to switch off anything heavy.
- Until everything has loaded, the map draws about 8 times a second unless someone touches it (`quiet()`).
- A light outline (`geo/countries-light.json`, simplified from the 50m file) draws first. A phone gets the 50m one past zoom 2.2.
- No single piece of work should hold the page long. `breathe()` lets a tap go first.

### Without internet

`sw.js` keeps the page's own files, and `opt(file, true, true)` in `data.js` keeps each data file as it arrived. After one visit the page opens offline and says how old its data is. A file loaded without that last `true` is not kept. A new script with a stamp is picked up by itself; add any other new page file to `ALSO` in `sw.js`.

## Check before merging

Look at 320, 360, 412, 820, 1280, 1920 and 3440 px wide, and a phone on its side. Tap targets are at least 44 px on touch screens. Then run `node tools/stamp.mjs` and the tests.

### The screen check

`node checks/screens/check.mjs` reads the page and the map themselves, without pictures, at 14 sizes from a 320 px phone to 3440 px, plus a phone with everything enlarged to 200%. It runs on GitHub for every pull request. It needs `npm install --no-save playwright-core@1.63.0` and Chrome.

- It looks for: text cut off or off the screen, controls covered or under 44 px on touch, marks that overlap, sit off the globe, are too small or lie under a panel, a chosen place hidden behind its sheet, a map that never stops redrawing, and a page that won't open offline after one visit. It lists how many marks show at each zoom.
- It also times loading, movement, and a pinch from the whole world to a city and back, with a processor slowed four times and slow mobile data. Pictures from other servers count, each as one 17 KB picture. Painting is skipped, so a real phone's graphics chip adds to those numbers. Times are given as on one fixed machine, by timing a set piece of work first, and a run that is too slow gets two more tries.
- `--size 390x844` checks one size. `--json <file>` writes every number.
- It fails only when a size is worse than `checks/screens/limits.json`. After an improvement, run it with `--accept` to lower the limits. Raise a limit only for a reason you can write in the pull request.
- It uses saved data, so new data never fails it. After changing the shape of a data file or adding one, run `node checks/screens/snapshot.mjs`, then `--accept`.

## Trails

Real speed can't be seen from a whole-world view: an aircraft there moves less than a pixel a minute. `trails.js` shows movement honestly instead.

- A line is the path an aircraft was recorded flying in the last 6 hours, in its side's color, fainter with age. It is dashed across a gap of more than 40 minutes in the record. Trips under 60 km are left out.
- A carrier gets a dashed line between its dated reports of the last 30 days. That is not its route.
- A light runs along each line in the direction flown. It shows direction only. It lives on its own canvas (`#lights`) so the map can rest, it stops while the page is hidden, and it is off for people who asked for reduced motion.
- Never draw a trail ahead of the last signal.

## What loads late

`models-layer.js`, `war-layer.js`, `war-view.js` and `trails.js` load after the first map, through `M.dress()` and `LATER` in `tools/stamp.mjs`. Keep them out of the first download.

## Drawing cost

Every layer is painted again in every frame, and a phone feels it. Before adding one, start it at the zoom where it can be seen, never paint under something opaque (the plain land is switched off once the pictures are there), and keep see-through shapes from lying on each other: a phone gets night in one step, not three.

**Zooming on a phone.** Nothing is fetched, added or sorted in the middle of a zoom that can wait for its end. `rest()` in `basemap.js` pauses the sharp pictures and streets while the soft world picture stretches; streets, outlines and big data files start on `rested`, 400 ms after the last movement; phones have no mountains, because asking what is under a finger then stops the graphics chip. `queryRenderedFeatures` is the expensive call: keep it out of anything that runs per frame.
