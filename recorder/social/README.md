# Reports from the public (social layer)

`site/social/social-layer.js` reads Bluesky's public stream, which needs no account. An open map sees posts within seconds; on touch screens it checks about once a minute to save data. `recorder/social/collect.mjs` fills in what happened while nobody watched.

- Everything is **unverified**. Places come from the words in a post, so a report covers a town or wider unless the post gives coordinates.
- `authors` counts independent accounts. Copies of the same wording, link or picture count once.
- `old-footage` means a date, wording or reused picture points to older material. A re-saved copy of an old video is not caught.
- Capitals count as a place only when the words put the event there. Ships, people and news sources named after a town, launch sites, scenarios and news about older events are left out.
- News of one event joins the same pin for 10 hours; a first-hand post joins only within 3.
- The time shown is when it was posted, not when it happened.
- Posts that give away where soldiers are right now are shown as a wider area (`widened`).
- `drill` means the posts describe an exercise.
- `site/social/social-panel.js` shows one report: `showReport(box, incident)`. It needs no map library.
- Nothing here uses Claude or any paid service while running: the open page reads Bluesky itself, and GitHub runs the recorder.
- Recorded files hold post addresses only, no text or usernames. Text is fetched when shown, so deleted posts disappear.
- X charges for reading posts, so X can't be watched automatically here. A post on X is included when a Bluesky post links to it, or when someone sends it in: open an issue titled `Report:` with the link. The owner's count at once; others wait for the label `accepted`. X's own embed shows the post.
- Bluesky has far fewer eyewitnesses than X or Telegram, whose terms or prices rule them out. No report does not mean nothing happened.

Place names: [GeoNames](https://www.geonames.org/), CC BY 4.0.
