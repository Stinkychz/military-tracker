#!/usr/bin/env node
// Reads official US military sources about once an hour. Nobody reviews the result, so it is kept apart from the hand-checked files.
// Writes <out>/us/{reports,units,deployments,troops,installations}.json. Usage: node recorder/us/collect.mjs --state <file> --out <dir> [--force]
import path from 'node:path';
import fs from 'node:fs';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { rss } from '../official/parse.mjs';
import * as P from './parse.mjs';
import * as S from './sources.mjs';
import { countries, lookupName, namedCountry, placed, portMove, seaOf, baseOf, undisclosed } from './places.mjs';
import { sheets } from './xlsx.mjs';
import { deployments } from './deployments.mjs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const stateFile = arg('state'), out = path.join(arg('out'), 'us'), force = process.argv.includes('--force');
const now = Date.now(), DAY = 86400e3, iso = (t) => new Date(t).toISOString(), stop = now + 45e3;
const st = { last: 0, sources: {}, feeds: {}, items: {}, places: {}, ...readJson(stateFile, {}) };
if (now - st.last < 55 * 60e3 && !force) process.exit(0);
st.last = now;

async function get(url, as = 'text') {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return as === 'buffer' ? Buffer.from(await r.arrayBuffer()) : r[as]();
}
async function source(name, read) {
  const s = (st.sources[name] ||= { lastOk: null, error: null });
  try { await read(); Object.assign(s, { lastOk: iso(now), error: null }); }
  catch (e) { s.error = String(e.message || e).slice(0, 200); console.log(`::warning::US source "${name}" failed: ${s.error}`); }
}
let slowDown = false; // DVIDS answers 429 when asked too often: then leave it alone until the next hour
const busy = (e) => { if (/^HTTP (429|403)/.test(e.message)) slowDown = true; };
/** Two at a time, and none started in the last seconds of the run: the rest wait for the next hour. */
async function each(list, f) { const q = [...list]; await Promise.all([1, 2].map(async () => { while (q.length && Date.now() < stop && !slowDown) await f(q.shift()); })); }

const dataDir = new URL('../../data/', import.meta.url).pathname;
const bases = ['bases-us.json', 'bases.json'].flatMap((f) => readJson(dataDir + f, []))
  .concat(readJson(path.join(out, 'installations.json'), { sites: [] }).sites.map((s) => ({ ...s, country: 'US' })));

async function wikipedia(names) {
  for (let i = 0; i < names.length; i += 50) {
    const batch = names.slice(i, i + 50);
    const j = await get('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, redirects: 1, prop: 'coordinates', coprop: 'country|type', colimit: 500, titles: batch.join('|') }), 'json');
    const to = Object.fromEntries([...(j.query?.normalized || []), ...(j.query?.redirects || [])].map((x) => [x.from, x.to]));
    const at = Object.fromEntries((j.query?.pages || []).map((p) => [p.title, p.coordinates?.[0]]));
    for (const n of batch) { let k = n; for (let h = 0; h < 4 && to[k]; h++) k = to[k]; const c = at[k]; st.places[n] = c ? { lat: +c.lat.toFixed(3), lon: +c.lon.toFixed(3), country: c.country || null } : null; }
  }
}

// 1. DVIDS: each page states the day, the place and the unit.
const fresh = new Map();
const addFeed = (items) => { for (const i of items) if (now - Date.parse(i.date) < 21 * DAY && /^https:\/\/www\.dvidshub\.net\/(news|image|video)\/\d+/.test(i.link)) fresh.set(i.link, i); };
await source('dvids news', async () => addFeed(rss(await get(`${S.DVIDS}/rss/news`))));
const turn = S.UNITS.filter((_, n) => n % 5 === (st.turn || 0) % 5); // a fifth of the units each hour
st.turn = ((st.turn || 0) + 1) % 5;
let unitOk = 0, unitErr = '';
await each(turn, async (u) => {
  try { st.feeds[u] ||= P.dvidsUnitFeed(await get(`${S.DVIDS}/unit/${u}`)); addFeed(rss(await get(st.feeds[u]))); unitOk++; }
  catch (e) { unitErr = `${u}: ${e.message}`; busy(e); }
});
await source('dvids units', async () => { if (unitOk < turn.length) throw new Error(`${unitOk} of ${turn.length} feeds read; ${unitErr}`); });

const clean = (t) => t.replace(/\s*\[Image \d+ of \d+\]\s*$/i, '').trim();
const seenSet = new Set(Object.values(st.items).map((i) => i.rawTitle));
const todo = [];
for (const i of [...fresh.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))) {
  const rawTitle = clean(i.title);
  if (st.items[i.link] || seenSet.has(rawTitle)) continue; // one photo of a set is enough
  seenSet.add(rawTitle); todo.push({ ...i, rawTitle });
}
let pagesOk = 0, pagesBad = '';
await each(todo.slice(0, 40), async (i) => {
  try { st.items[i.link] = { ...P.dvidsPage(await get(i.link)), rawTitle: i.rawTitle, text: i.text.slice(0, 400), posted: iso(Date.parse(i.date)), source: 'DVIDS' }; pagesOk++; }
  catch (e) { pagesBad = e.message; busy(e); }
});
await source('dvids pages', async () => { if (pagesBad) throw new Error(pagesBad); });

// 2. The services' own news feeds: no place field, so a place is given only when the text names a known base or sea.
await Promise.all(Object.entries(S.NEWS).map(([name, [label, url]]) => source(name, async () => {
  for (const i of rss(await get(url))) {
    if (now - Date.parse(i.date) > 21 * DAY || st.items[i.link] || !i.link.startsWith('https://')) continue;
    st.items[i.link] = { date: iso(Date.parse(i.date)).slice(0, 10), units: [], rawTitle: clean(i.title), text: i.text.slice(0, 400), posted: iso(Date.parse(i.date)), source: label, news: true };
  }
})));

// 3. Slow-moving tables.
const daily = (k, days) => force || now - Date.parse(st.sources[k]?.lastOk || 0) > days * DAY || !fs.existsSync(path.join(out, k + '.json'));
if (daily('troops', 1)) await source('troops', async () => {
  const d = new Date(now), found = []; let err;
  for (let n = 0; n < 6 && found.length < 2; n++) {
    const q = new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3 + 2 - 3 * n, 1));
    const url = S.troopFile(`${String(q.getUTCFullYear()).slice(2)}${String(q.getUTCMonth() + 1).padStart(2, '0')}`);
    try { found.push({ url, ...P.troops(sheets(await get(url, 'buffer'))[0], countries) }); } catch (e) { err = e; if (!/^HTTP/.test(e.message)) break; }
  }
  const [cur, old] = found;
  if (!cur) throw err;
  const before = old && new Map(old.countries.map((c) => [c.name, c.activeDuty]));
  if (cur.unmatched.length) console.log('troops, no map position for:', cur.unmatched.join('; '));
  writeJson(path.join(out, 'troops.json'), { generated: iso(now), asOf: cur.asOf, previousAsOf: old?.asOf || null, total: cur.total, previousTotal: old?.total ?? null,
    note: 'People permanently assigned to each country. Temporary deployments are left out, so countries such as Kuwait and Jordan hold more US troops than this shows.',
    source: 'Defense Manpower Data Center', url: S.TROOP_PAGE, file: cur.url,
    countries: cur.countries.map((c) => ({ ...c, change: before ? c.activeDuty - (before.get(c.name) ?? 0) : null })) });
});
if (daily('installations', 7)) await source('installations', async () => {
  writeJson(path.join(out, 'installations.json'), { generated: iso(now), source: 'US Defense Department (MIRTA), public domain', url: S.MIRTA_PAGE,
    note: 'Sites in the United States and its territories. The list starts from the 2015 Base Structure Report, so a newer site can be missing.', sites: P.installations(await get(S.MIRTA, 'json')) });
});

// 4. Place everything and write it out.
for (const [k, i] of Object.entries(st.items)) if (now - Date.parse(i.posted) > 45 * DAY) delete st.items[k];
await source('wikipedia places', async () => wikipedia([...new Set(Object.values(st.items).filter((i) => !i.news && i.place && !undisclosed(i) && countries[i.country] && !baseOf(i, bases)).map(lookupName))].filter((n) => n && !(n in st.places))));
const reports = [], units = new Map();
for (const [url, i] of Object.entries(st.items)) {
  if (now - Date.parse(i.date) > 45 * DAY) continue; // posted late, about something old
  const text = `${i.rawTitle}. ${i.text}`, ships = P.shipsIn(text);
  let at;
  const move = ships.length ? portMove(i.rawTitle) : null;
  if (move) at = (({ move: _, ...p }) => p)(move);
  else if (i.news) {
    const b = bases.filter((x) => x.name.length > 9 && text.includes(x.name)).sort((x, y) => y.name.length - x.name.length)[0];
    at = b ? { place: b.name, country: b.country, lat: b.lat, lon: b.lon, radiusKm: 5, precision: 'port' } : seaOf({ place: text, country: '' }) || { place: '', country: null, ...namedCountry(i.rawTitle), lat: null, lon: null, radiusKm: null, precision: 'none' };
  } else at = placed(i, bases, st.places[lookupName(i)]);
  const inText = !i.news && P.kindOf(i.text) === 'exercise' ? 'exercise' : null;
  const kind = P.kindOf(i.rawTitle) || (ships.length && move ? 'port_visit' : inText), away = !i.news && at.country !== 'US';
  const forces = i.units.filter((u) => !P.isDesk(u));
  if (away && at.lat !== null) for (const u of forces) (units.get(u) || units.set(u, []).get(u)).push({ date: i.date, ...at, url });
  if (!kind || P.aboutPerson(i.rawTitle) || (!i.news && !forces.length && !ships.length) || (kind === 'port_visit' && !ships.length)) continue;
  if (!away && !i.news && !['deployment', 'strike', 'basing'].includes(kind)) continue;
  reports.push({ id: 'us-' + url.split('/').filter((s) => /^\d+$/.test(s)).at(-1), title: i.rawTitle, kind, date: i.date, dateMeans: i.news ? 'published' : 'event', posted: i.posted, ...at, units: [...new Set([...P.unitsIn(i.rawTitle), ...forces])], move: move?.move || null, ships, source: i.source, url });
}
reports.sort((a, b) => b.date.localeCompare(a.date) || b.posted.localeCompare(a.posted));
const unitList = [...units].map(([name, seen]) => {
  // One entry per place and day, newest first, the more exact place winning on the same day.
  const s = seen.sort((a, b) => b.date.localeCompare(a.date) || a.radiusKm - b.radiusKm).filter((x, n, all) => all.findIndex((y) => y.date === x.date && y.place === x.place) === n);
  return { name, latest: s[0], earlier: s.slice(1, 12), means: 'The unit is credited on official media from this place. It does not say the whole unit is there.' };
}).sort((a, b) => b.latest.date.localeCompare(a.latest.date));
const head = { generated: iso(now), reviewed: false, sources: st.sources };
if (Object.keys(st.items).length) {
  writeJson(path.join(out, 'reports.json'), { ...head, reports });
  writeJson(path.join(out, 'units.json'), { ...head, source: 'DVIDS', units: unitList });
}
const checked = readJson(dataDir + 'us-units.json', []);
if (checked.length) writeJson(path.join(out, 'deployments.json'), { generated: iso(now), note: 'Checked by hand on each record\'s own date, then aged automatically. "later" is a newer official sighting of part of the unit.', deployments: deployments(checked, unitList, (st.seen ||= {}), now) });
writeJson(stateFile, st);
console.log(`us: ${Object.keys(st.items).length} items, ${todo.length} new, ${pagesOk} pages read, ${reports.length} reports, ${unitList.length} units abroad`);
if (!Object.values(st.sources).some((s) => s.lastOk === iso(now))) process.exitCode = 1;
