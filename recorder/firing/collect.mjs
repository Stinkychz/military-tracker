#!/usr/bin/env node
// Reads the ship warnings in force worldwide about once an hour and writes the announced firing, missile and rocket areas.
// Usage: node recorder/firing/collect.mjs --state _live/state/firing.json --out _live
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { shipWarnings } from '../official/parse.mjs';
import { firingAreas } from './areas.mjs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const stateFile = arg('state'), file = path.join(arg('out'), 'firing-areas.json');
const now = Date.now();
const st = readJson(stateFile, { last: 0 });
if (now - st.last < 55 * 60e3 && !process.argv.includes('--force')) process.exit(0);
const URLS = Object.fromEntries([['NAVAREA IV', 'IV'], ['NAVAREA XII', 'XII'], ['HYDROLANT', 'LAN'], ['HYDROPAC', 'PAC'], ['HYDROARC', 'ARC']]
  .map(([n, f]) => [n, `https://msi.nga.mil/apology_objects/DailyMem${f}.txt`]));

const lists = [], errors = [];
await Promise.all(Object.entries(URLS).map(async ([name, url]) => {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    lists.push(shipWarnings(await r.text(), now));
  } catch (e) { errors.push(`${name}: ${String(e.message || e).slice(0, 150)}`); }
}));
st.last = now;
writeJson(stateFile, st);
for (const e of errors) console.log(`::warning::firing areas: ${e}`);
// A missing list is named in `errors`, so an empty sea can be told from an unread one. With none read, the last good file stays.
if (!lists.length) process.exit(1);
const areas = firingAreas(lists, now, URLS);
writeJson(file, { v: 1, generated: new Date(now).toISOString(), errors, attribution: 'US National Geospatial-Intelligence Agency, public domain', areas });
console.log(`firing areas: ${areas.length}`);
