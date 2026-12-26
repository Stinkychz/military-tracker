#!/usr/bin/env node
// Once a day, reads the published national warhead totals and writes nuclear-forces.json. Needs no key and no AI.
// Usage: node recorder/strategic/collect.mjs --state _live/state/strategic.json --out _live [--force]
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { checkForces } from './check.mjs';
import { parse, URL_FAS } from './totals.mjs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const now = Date.now(), st = readJson(arg('state'), { lastOk: 0, lastTry: 0 });
if (!process.argv.includes('--force') && (now - st.lastOk < 23 * 3600e3 || now - st.lastTry < 55 * 60e3)) process.exit(0);
st.lastTry = now;
try {
  const r = await fetch(URL_FAS, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const records = parse(await r.text(), new Date(now).toISOString().slice(0, 10));
  const bad = checkForces(records);
  if (bad.length) throw new Error(bad.join('; '));
  writeJson(path.join(arg('out'), 'nuclear-forces.json'), records);
  st.lastOk = now;
  console.log(`Nuclear forces: ${records.length} countries, ${records.reduce((a, x) => a + x.total, 0)} warheads`);
} catch (e) { console.log(`::warning::Nuclear forces failed: ${String(e.message || e).slice(0, 200)}`); process.exitCode = 1; }
writeJson(arg('state'), st);
