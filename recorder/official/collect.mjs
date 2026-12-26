#!/usr/bin/env node
// Reads official notices about once an hour and writes official-signals.json, the clues the buildup detector uses.
// Usage: node recorder/official/collect.mjs --state _live/state/official.json --out _live
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import * as P from './parse.mjs';
import * as S from './signals.mjs';
import { allCountries } from './places.mjs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const stateFile = arg('state'), outDir = arg('out');
const now = Date.now();
const st = readJson(stateFile, { last: 0, history: {}, sources: {} });
if (now - st.last < 55 * 60e3 && !process.argv.includes('--force')) process.exit(0);

async function get(url, as = 'text') {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r[as]();
}
const NGA = Object.fromEntries([['NAVAREA IV', 'IV'], ['NAVAREA XII', 'XII'], ['HYDROLANT', 'LAN'], ['HYDROPAC', 'PAC'], ['HYDROARC', 'ARC']]
  .map(([n, f]) => [n, `https://msi.nga.mil/apology_objects/DailyMem${f}.txt`]));
const FAA = 'https://www.faa.gov/air_traffic/publications/us_restrictions';

// Each source returns its records, and what to remember for next time.
const SOURCES = {
  state: async (prev) => S.fromState(prev, P.stateAdvisories(await get('https://travel.state.gov/_res/rss/TAsTWs.xml')), now),
  uk: async (prev) => {
    const index = P.ukIndex(await get('https://www.gov.uk/api/content/foreign-travel-advice', 'json'));
    const cur = {};
    for (const c of allCountries) {
      const e = index[c];
      if (!e) continue;
      cur[c] = prev?.[c]?.updated === e.updated ? { slug: e.slug, updated: e.updated, rank: prev[c].rank, change: prev[c].change }
        : { slug: e.slug, ...P.ukCountry(await get(`https://www.gov.uk/api/content/foreign-travel-advice/${e.slug}`, 'json')), updated: e.updated };
    }
    return S.fromUk(prev, cur, now);
  },
  ships: async () => {
    const lists = await Promise.all(Object.values(NGA).map(async (u) => P.shipWarnings(await get(u), now))); // one missing list would look like calm seas
    return { out: S.fromShipWarnings(st.history, lists, now, NGA) };
  },
  restrictions: async () => ({ out: S.fromRestrictions(st.history, P.flightRestrictions(await get('https://tfr.faa.gov/tfrapi/getTfrList', 'json')), now) }),
  airspace: async (prev) => S.fromForeignAirspace(prev, P.foreignAirspace(await get(FAA), FAA), now),
  president: async () => ({ out: S.fromPresident(P.rss(await get('https://www.whitehouse.gov/presidential-actions/feed/')), now) }),
};
await Promise.all(Object.entries(SOURCES).map(async ([name, read]) => {
  const s = (st.sources[name] ||= { lastOk: null, error: null, memory: null, records: [] });
  try {
    const r = await read(s.memory);
    Object.assign(s, { lastOk: now, error: null, records: r.out, memory: r.next ?? s.memory });
  } catch (e) { s.error = String(e.message || e).slice(0, 200); console.log(`::warning::official source "${name}" failed: ${s.error}`); }
}));
st.last = now;

// Hand-checked records sit beside the machine's and expire the same way.
const checked = readJson(new URL('./checked.json', import.meta.url).pathname, []);
const fresh = [...checked, ...Object.values(st.sources).flatMap((s) => s.records.map((r) => ({ ...r, checkedBy: 'machine' })))]
  .filter((r) => now - Date.parse(r.time) < 7 * 86400e3).sort((a, b) => b.time.localeCompare(a.time));
writeJson(path.join(outDir, 'official-signals.json'), fresh);
writeJson(path.join(outDir, 'official-status.json'), { generated: new Date(now).toISOString(), sources: Object.fromEntries(Object.entries(st.sources).map(([k, s]) => [k, { lastOk: s.lastOk && new Date(s.lastOk).toISOString(), error: s.error }])) });
writeJson(stateFile, st);
if (!Object.values(st.sources).some((s) => s.lastOk === now)) process.exitCode = 1;
