#!/usr/bin/env node
// Newest headlines about each conflict, from the files the GDELT Project publishes every 15 minutes (open data, no key).
// Only the headline, the site and the link are kept. Nobody checks them, so the file says reviewed: false and the map says so too.
// Usage: node recorder/news/collect.mjs --state <file> --out <dir>
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { readJson, writeJson } from '../lib/store.mjs';
import { steadyFetch } from '../lib/http.mjs';
import { about, fightDays, group, headline, isNews } from './sort.mjs';

const FILES = 'https://data.gdeltproject.org/gdeltv2/', STEP = 15 * 60e3, KEEP = 48 * 3600e3, AT_ONCE = 6;
const PER_RUN = 24; // the first runs also fill in the past day, newest first
const LIMIT = 80 * 1024 * 1024; // unpacked; a normal file is about 6 MB
const stamp = (ms) => new Date(ms).toISOString().replace(/\D/g, '').slice(0, 14);
export const timeOf = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14));

/** The text of the one file in a zip. */
export function unzip(buf) {
  if (buf.length < 30 || buf.readUInt32LE(0) !== 0x04034b50) throw new Error('not a zip file');
  const from = 30 + buf.readUInt16LE(26) + buf.readUInt16LE(28), how = buf.readUInt16LE(8);
  // The size in the first header can be left empty, but the inflater stops by itself where the file ends.
  const body = how === 8 ? zlib.inflateRawSync(buf.subarray(from), { maxOutputLength: LIMIT }) : buf.subarray(from, from + buf.readUInt32LE(18));
  return body.toString('utf8');
}
/** Every headline of one file that is about a conflict or a military force. */
export function readFile(text) {
  return text.split('\n').flatMap((line) => {
    const c = line.split('\t'); if (c.length < 27) return [];
    const title = /<PAGE_TITLE>([\s\S]*?)<\/PAGE_TITLE>/.exec(c[26])?.[1]; if (!title) return [];
    const at = /<PAGE_PRECISEPUBTIMESTAMP>(\d{14})<\/PAGE_PRECISEPUBTIMESTAMP>/.exec(c[26])?.[1];
    const h = headline({ title, site: c[3], url: c[4], seen: timeOf(c[1]), published: at ? timeOf(at) : null });
    return h ? [h] : [];
  });
}

export async function run({ state, now = Date.now(), fetchImpl = fetch }) {
  const get = async (name) => { const r = await steadyFetch(FILES + name, {}, { timeout: 25000, waits: [2000], fetchImpl }); if (!r.ok) throw new Error(`GDELT answered ${r.status}`); return r; };
  state.done ||= []; state.items ||= [];
  const errors = [];
  try {
    const newest = /\/(\d{14})\.gkg\.csv\.zip/.exec(await (await get('lastupdate.txt')).text())?.[1];
    if (!newest) throw new Error('GDELT named no newest file');
    const top = timeOf(newest); state.newest = top;
    const want = Array.from({ length: 96 }, (_, i) => stamp(top - i * STEP)).filter((s) => !state.done.includes(s)).slice(0, PER_RUN);
    for (let i = 0; i < want.length; i += AT_ONCE) await Promise.all(want.slice(i, i + AT_ONCE).map(async (s) => {
      try { state.items.push(...readFile(unzip(Buffer.from(await (await get(s + '.gkg.csv.zip')).arrayBuffer())))); state.done.push(s); state.lastOk = now; }
      // A quarter of an hour that GDELT skipped never appears, so it is given up after two hours.
      catch (e) { if (top - timeOf(s) > 2 * 3600e3) state.done.push(s); else errors.push(`${s}: ${e.message}`); }
    }));
    if (!want.length) state.lastOk = now;
  } catch (e) { errors.push(e.message); }
  state.done = state.done.sort().slice(-200);
  const urls = new Set();
  state.items = state.items.filter((i) => now - i.t < KEEP && isNews(i.title) && !urls.has(i.url) && urls.add(i.url)).map((i) => ({ ...i, c: about(i.title) }));
  const items = group(state.items); state.days = fightDays(state.days, items, now); state.daysSince ||= new Date(now).toISOString().slice(0, 10);
  return { v: 1, generated: now, lastOk: state.lastOk || null, newest: state.newest || null, errors, reviewed: false,
    source: 'The GDELT Project', url: 'https://www.gdeltproject.org/', note: 'Headlines as each site wrote them, sorted by fixed rules. Nobody has checked them. sites is how many sites carried the story, often the same agency copy, so it is not a count of independent sources.',
    daysSince: state.daysSince, days: state.days, items };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
  if (!arg('state') || !arg('out')) { console.error('Usage: collect.mjs --state <file> --out <dir>'); process.exit(2); }
  const state = readJson(arg('state'), {}), news = await run({ state });
  writeJson(arg('state'), state); writeJson(arg('out') + '/news.json', news);
  console.log(`news: ${news.items.length} stories from ${state.items.length} headlines${news.errors.length ? '; ' + news.errors.join('; ') : ''}`);
  if (!news.lastOk) process.exit(1);
}
