#!/usr/bin/env node
// Keeps ship reports current without anyone writing them: reads a carrier log and naval news on a timer and writes dated places of named ships.
// No account and no AI. China and Russia are read by recorder/roster/ships/reports.mjs.
// Usage: node recorder/shipnews/collect.mjs --roster _roster --state _live/state/ship-news.json [--news _live/state/news.json] [--force]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { UA, steadyFetch } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { feedItems } from '../roster/ships/reports.mjs';
import { PAGE, fromGonavy } from './carriers.mjs';
import { readText, shipIndex } from './read.mjs';

const HOUR = 3600e3, DAY = 24 * HOUR, KEEP = 400 * DAY;
/** Full-text feeds that let automatic readers in (robots files checked 27 December 2026). */
export const FEEDS = [
  ['TWZ', 'https://www.twz.com/category/sea/feed'], ['Seapower Magazine', 'https://seapowermagazine.org/feed/'], ['UK Defence Journal', 'https://ukdefencejournal.org.uk/feed/'],
  ['Combined Maritime Forces', 'https://combinedmaritimeforces.com/feed/'], ['Operation Irini', 'https://www.operationirini.eu/feed/'],
  ['Navy Times', 'https://www.navytimes.com/arc/outboundfeeds/rss/?outputType=xml'], ['marineforum', 'https://marineforum.online/feed/'], ['Zona Militar', 'https://www.zona-militar.com/en/feed/'],
];
const strip = (h) => h.replace(/<(script|style|figure)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(?:p|div|h\d|li)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&#x([\da-f]{1,5});/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&(?:rsquo|lsquo|apos);/g, "'");
const same = (a, b) => a.country === b.country && a.hull === b.hull && a.name === b.name && a.t === b.t;

export async function collect(st, { units, headlines = [], now, get }) {
  st.sightings ||= []; st.next ||= {}; st.sources ||= {}; st.seen ||= {};
  const nameOf = new Map(units.filter((u) => u.country === 'US' && /^CVN/.test(u.hull)).map((u) => [u.hull, u.name])), index = shipIndex(units);
  const add = (list, whole) => {
    // The log is read whole each time, so what it no longer says goes.
    if (whole) st.sightings = st.sightings.filter((x) => !whole(x));
    for (const x of list) { const i = st.sightings.findIndex((y) => same(x, y) && y.url === x.url); if (i >= 0) st.sightings[i] = x; else st.sightings.push(x); }
  };
  const read = async (key, every, job) => {
    if (now < (st.next[key] || 0)) return;
    const s = (st.sources[key] ||= {});
    try { s.found = await job(); s.lastOk = new Date(now).toISOString(); delete s.error; st.next[key] = now + every; } catch (e) { s.error = e.message; st.next[key] = now + Math.min(every, HOUR); }
  };
  await read('GONAVY', 6 * HOUR, async () => {
    const { updated, sightings } = fromGonavy(await get(PAGE), now), carriers = new Set(sightings.map((x) => x.hull)); if (carriers.size < 8) throw new Error(`only ${carriers.size} carriers found on the page`);
    st.sources.GONAVY.updated = updated; add(sightings.map((x) => ({ ...x, name: nameOf.get(x.hull) || x.hull })), (x) => x.url === PAGE); return sightings.length;
  });
  for (const [name, url] of FEEDS) await read(name, 2 * HOUR, async () => {
    const items = feedItems(await get(url)).filter((x) => x.url && x.published); if (!items.length) throw new Error('the feed was empty');
    let n = 0; for (const x of items) { const s = readText({ title: strip(x.title), text: strip(x.html), published: x.published, url: x.url, source: name }, index); n += s.length; add(s); } return n;
  });
  // Headlines the news step has already fetched. Only the headline is known, so it must name ship, place and move by itself.
  for (const h of headlines) { if (st.seen[h.url] || !h.t) continue; st.seen[h.url] = h.t; add(readText({ title: h.title, text: '', published: new Date(h.t).toISOString().slice(0, 10), url: h.url, source: h.site }, index)); }
  for (const [u, t] of Object.entries(st.seen)) if (now - t > 5 * DAY) delete st.seen[u];
  st.sightings = st.sightings.filter((x) => now - Date.parse(x.t) < KEEP && Date.parse(x.t) <= now + DAY).sort((a, b) => b.t.localeCompare(a.t));
  return st;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; }, now = Date.now(), st = readJson(arg('state'), {}), end = now + 70e3;
  if (process.argv.includes('--force')) st.next = {};
  const { units } = readJson(path.join(arg('roster'), 'ships.json'), { units: [] });
  if (!units.length) { console.log('No ship list yet'); process.exit(0); }
  const get = async (url) => { if (Date.now() > end) throw new Error('out of time, tried again next time'); const r = await steadyFetch(url, { headers: { 'User-Agent': UA } }, { timeout: 15000, waits: [2000] }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); };
  await collect(st, { units, headlines: arg('news') ? readJson(arg('news'), {}).items || [] : [], now, get });
  writeJson(arg('state'), st);
  const bad = Object.entries(st.sources).filter(([, s]) => s.error);
  if (bad.length) console.log(`::warning::Ship news: ${bad.map(([k, s]) => `${k}: ${s.error}`).join('; ')}`);
  console.log(`${st.sightings.length} dated places from ship news, newest ${st.sightings[0]?.t || 'none'}`);
}
