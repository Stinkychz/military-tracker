#!/usr/bin/env node
// Collects signs of preparation: the coming nights, internet use, military purchase requests and hired airliners.
// Usage: node recorder/preparation/collect.mjs --static data --archive _archive --state _live/state/preparation.json --out _live
import fs from 'node:fs';
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import * as nights from './nights.mjs';
import * as internet from './internet.mjs';
import * as purchases from './purchases.mjs';
import * as charters from './charters.mjs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const [fixed, archive, stateFile, out] = ['static', 'archive', 'state', 'out'].map(arg);
const H = 3600e3, now = Date.now(), st = readJson(stateFile, {});
const save = (name, v) => writeJson(path.join(out, name), v);
const get = async (url, as, headers = {}) => {
  const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (headers.Range && r.status !== 206) throw new Error('the server ignored the byte range');
  return as === 'bytes' ? Buffer.from(await r.arrayBuffer()) : r.text();
};
function hired() {
  const seed = readJson(path.join(fixed, 'charters-history.json'), { days: {}, flights: [] }), dir = path.join(archive, 'charters'), days = { ...seed.days };
  const list = new Map([[null, seed.flights]]);
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => /^\d{4}-\d\d-\d\d\.json$/.test(x)).sort() : []) {
    const day = f.slice(0, 10), j = readJson(path.join(dir, f), []);
    days[day] = charters.countDay(j); list.set(day, j);
  }
  const fresh = new Set(list.keys()); // a day in the archive replaces the same day in the starting list
  return charters.report(days, [...seed.flights.filter((f) => !fresh.has(new Date(f.p[0][0] * 1000).toISOString().slice(0, 10))), ...[...list].filter(([d]) => d).flatMap(([, l]) => l)], now);
}
// [name, hours between runs, hours to wait after a failure, what to do]
const JOBS = [
  ['nights', 6, 1, async () => save('nights.json', await nights.collect(readJson(new URL('./nights.json', import.meta.url).pathname, {}), now, get))],
  ['internet', 6, 1, async () => { const r = internet.records(internet.parse(await get(internet.fileUrl(now), 'text')), now); save('preparation-signals.json', r.records); save('internet.json', { v: 1, generated: new Date(now).toISOString(), day: r.day, states: r.states, source: 'Tor Metrics (CC0)', url: internet.url }); }],
  ['purchases', 20, 3, async () => save('purchases.json', await purchases.collect(now))],
  ['charters', 1, 1, async () => save('charters.json', hired())],
];
let failed = 0;
await Promise.all(JOBS.map(async ([name, every, wait, run]) => {
  const s = (st[name] ||= { lastOk: null, tried: null, error: null });
  if (!process.argv.includes('--force') && now - (s.error ? s.tried : s.lastOk ?? 0) < (s.error ? wait : every) * H - 5 * 60e3) return;
  s.tried = now;
  try { await run(); Object.assign(s, { lastOk: now, error: null }); }
  catch (e) { failed++; s.error = String(e.message || e).slice(0, 200); console.log(`::warning::preparation source "${name}" failed: ${s.error}`); }
}));
writeJson(stateFile, st);
save('preparation-status.json', { generated: new Date(now).toISOString(), sources: Object.fromEntries(Object.entries(st).map(([k, s]) => [k, { lastOk: s.lastOk && new Date(s.lastOk).toISOString(), error: s.error }])) });
if (failed === JOBS.length) process.exitCode = 1;
