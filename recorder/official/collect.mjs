#!/usr/bin/env node
// Reads official notices about once an hour and writes official-signals.json, the clues the buildup detector uses.
// Usage: node recorder/official/collect.mjs --state _live/state/official.json --out _live
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import * as P from './parse.mjs';
import * as S from './signals.mjs';
import * as N from './notices.mjs';
import * as US from '../lib/us-airspace.mjs';
import { allCountries } from './places.mjs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const stateFile = arg('state'), outDir = arg('out');
const now = Date.now();
const st = readJson(stateFile, { last: 0, history: {}, sources: {} });
if (now - st.last < 55 * 60e3 && !process.argv.includes('--force')) process.exit(0);

// Until 26 Dec 2026 a slip marked every old US airspace warning as new on the second run. Forgetting them once makes them old news again.
if (!st.airspaceReset) { if (st.sources.airspace) st.sources.airspace.memory = null; st.airspaceReset = true; }

async function get(url, as = 'text', charset = null) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return charset ? Buffer.from(await r.arrayBuffer()).toString(charset) : r[as]();
}
const NGA = Object.fromEntries([['NAVAREA IV', 'IV'], ['NAVAREA XII', 'XII'], ['HYDROLANT', 'LAN'], ['HYDROPAC', 'PAC'], ['HYDROARC', 'ARC']]
  .map(([n, f]) => [n, `https://msi.nga.mil/apology_objects/DailyMem${f}.txt`]));
const FAA = 'https://www.faa.gov/air_traffic/publications/us_restrictions';

const restrictions = get('https://tfr.faa.gov/tfrapi/getTfrList', 'json').then(P.flightRestrictions);
restrictions.catch(() => {}); // both sources that use it report the failure themselves
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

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
  restrictions: async () => ({ out: S.fromRestrictions(st.history, await restrictions, now) }),
  airspace: async (prev) => S.fromForeignAirspace(prev, P.foreignAirspace(await get(FAA), FAA), now),
  president: async () => ({ out: S.fromPresident(P.rss(await get('https://www.whitehouse.gov/presidential-actions/feed/')), now) }),
  advisories: async (prev) => {
    const lists = [];
    for (const day of [now - 86400e3, now]) lists.push(...N.advisoryList(await get(N.dayList(day))));
    // Each advisory is opened once. Only those over a watched area, at most 25 a run, one at a time.
    const near = lists.filter((r) => N.inForce(r, now) && N.situationsOf(r.area).length).sort((a, b) => b.sent - a.sent), next = {}, known = prev?.seen || {};
    let opened = 0;
    for (const r of near) {
      if (known[r.id]) { next[r.id] = { ...known[r.id], ...r }; continue; }
      if (opened++ >= 25) break;
      next[r.id] = { ...r, reason: N.advisoryReason(await get(r.url)).reason };
      await pause(300);
    }
    // The reroutes can outlast the restriction by a day, so a visit explains them for 36 hours after it was last listed.
    const vipAt = N.vipIn(await restrictions, 'FL') ? now : prev?.vipAt ?? 0;
    return { out: N.fromAdvisories(Object.values(next), now - vipAt < 36 * 3600e3, now), next: { seen: next, vipAt } };
  },
  bookings: async () => ({ out: N.fromMilitaryAirspace(st.history, US.warningAreas(await get(US.SCHEDULE, 'text', 'latin1'), now), now, US.SCHEDULE_PAGE) }),
  closures: async () => ({ out: N.fromClosures(N.airportClosures(await get('https://nasstatus.faa.gov/api/airport-status-information')), now) }),
  coastguard: async (prev) => N.fromSeaNotices(prev, (await Promise.all(Object.values(US.COAST_GUARD).map(async (u) => US.seaNotices(await get(u), now)))).flat(), now, US.COAST_GUARD_PAGE),
  europe: async (prev) => N.fromEuBulletins(prev, N.euBulletins(await get('https://www.easa.europa.eu/en/domains/air-operations/czibs/export-json?page&_format=json', 'json')), now),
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
