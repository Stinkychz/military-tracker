#!/usr/bin/env node
// Writes warnings/areas.json: how exposed each region of Ukraine and Russia has been, and what changed. Needs no key and no AI.
// Usage: node recorder/warnings/collect.mjs --state _live/state/warnings.json --out _live [--force]
import fs from 'node:fs';
import path from 'node:path';
import { UA, steadyFetch } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { parseCsv, span } from '../../buildup/outlook/deaths.mjs';
import { attacks, merge, redDays } from './read.mjs';
import { build } from './build.mjs';

const HOUR = 3600e3, UCDP = 'https://ucdp.uu.se/downloads/', TAIL = 6e6; // about six weeks of alerts
const SIRENS = 'https://raw.githubusercontent.com/Vadimkin/ukrainian-air-raid-sirens-dataset/main/datasets/official_data_en.csv';
const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1], now = Date.now(), force = process.argv.includes('--force');
const get = async (url, headers = {}, timeout = 30000) => { const r = await steadyFetch(url, { headers: { 'User-Agent': UA, ...headers } }, { timeout }); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r; };

const seed = JSON.parse(fs.readFileSync(new URL('./history.json', import.meta.url), 'utf8'));
const st = readJson(arg('state'), null) || { triedRecord: 0, triedSirens: 0, sirens: null, history: seed };
if (seed.dataTo > st.history.dataTo) st.history = seed;

if (force || now - st.triedRecord > 23 * HOUR) {
  st.triedRecord = now;
  try {
    const names = [...new Set([...(await (await get(UCDP)).text()).matchAll(/GEDEvent_v[\d_]+\.csv/g)].map((m) => m[0]))];
    const todo = names.map((n) => ({ n, s: span(n) })).filter((x) => x.s && !st.history.files.includes(x.n) && x.s.to.slice(0, 7) > st.history.checkedTo).sort((a, b) => a.s.from.localeCompare(b.s.from));
    for (const { n, s } of todo) {
      const rows = parseCsv(await (await get(`${UCDP}candidateged/${n}`, {}, 40000)).text());
      if (rows.length < 500 || !('deaths_civilians' in rows[0]) || !('adm_1' in rows[0])) throw new Error(`${n}: only ${rows.length} usable rows`);
      merge(st.history, attacks(rows), s.from.slice(0, 7), s.to.slice(0, 7)); st.history.files.push(n);
      console.log(`warnings: ${n} read, deaths known to ${st.history.dataTo}`);
    }
  } catch (e) { st.triedRecord = now - 20 * HOUR; console.log(`::warning::Regional deaths not updated: ${String(e.message || e).slice(0, 200)}`); }
}
if (force || now - st.triedSirens > 3 * HOUR) {
  st.triedSirens = now;
  try {
    const r = await get(SIRENS, { Range: `bytes=-${TAIL}` }), s = redDays(await r.text());
    if (!s.enough || Object.keys(s.regions).length < 10) throw new Error('the siren list is too short or has another shape');
    st.sirens = s;
  } catch (e) { console.log(`::warning::Sirens not updated: ${String(e.message || e).slice(0, 200)}`); }
}
writeJson(arg('state'), st);
// Sirens older than two days say nothing about tomorrow.
const sirens = st.sirens && now - st.sirens.newest < 48 * HOUR ? st.sirens : null;
const reports = readJson(path.join(arg('out'), 'europe', 'strikes-on-russia.json'), null)?.reports;
const areas = build({ history: st.history, sirens, reports, now });
areas.tested = JSON.parse(fs.readFileSync(new URL('./tested.json', import.meta.url), 'utf8'));
areas.sources = [
  { name: 'Uppsala Conflict Data Program, candidate events', url: UCDP, for: 'attacks that killed civilians' },
  { name: 'Air Raid Datasets by Vadym Klymenko, MIT', url: 'https://github.com/Vadimkin/ukrainian-air-raid-sirens-dataset', for: 'official alerts in Ukraine', only: 'UA' },
  { name: 'Ministry of Defence of the Russian Federation', url: 'https://t.me/mod_russia', for: 'regions over which Russia says it shot down drones', only: 'RU' }];
writeJson(path.join(arg('out'), 'warnings', 'areas.json'), areas);
console.log(`warnings: ${areas.regions.length} regions, deaths to ${areas.record.UA.dataTo} in Ukraine and ${areas.record.RU.dataTo} in Russia, sirens to ${areas.sirensTo}`);
