#!/usr/bin/env node
// Reads the ship warnings in force worldwide about once an hour and writes the announced firing, missile and rocket areas,
// plus US offshore airspace booked for the military (FAA) and naval sea areas (Coast Guard).
// Usage: node recorder/firing/collect.mjs --state _live/state/firing.json --out _live
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { shipWarnings } from '../official/parse.mjs';
import * as US from '../lib/us-airspace.mjs';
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
// These two add to the world list. If one fails, the rest still go out and `errors` names it.
const us = { booked: [], notices: [] };
const extra = async (name, read) => { try { await read(); } catch (e) { errors.push(`${name}: ${String(e.message || e).slice(0, 150)}`); } };
const page = async (url, as = 'utf8') => {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer()).toString(as);
};
await Promise.all([
  // The FAA list isn't UTF-8; the parts used here are plain ASCII.
  extra('FAA military airspace', async () => { us.booked = US.warningAreas(await page(US.SCHEDULE, 'latin1'), now); }),
  extra('Coast Guard sea areas', async () => { us.notices = (await Promise.all(Object.values(US.COAST_GUARD).map(async (u) => US.seaNotices(await page(u), now)))).flat(); }),
]);
st.last = now;
writeJson(stateFile, st);
for (const e of errors) console.log(`::warning::firing areas: ${e}`);
// A missing list is named in `errors`, so an empty sea can be told from an unread one. With none read, the last good file stays.
if (!lists.length) process.exit(1);
const areas = [...firingAreas(lists, now, URLS), ...US.asAreas(us.booked, us.notices, now)];
writeJson(file, { v: 1, generated: new Date(now).toISOString(), errors, attribution: 'US National Geospatial-Intelligence Agency, Federal Aviation Administration and Coast Guard, public domain', areas });
console.log(`firing areas: ${areas.length}`);
