#!/usr/bin/env node
// Checks once a day for the UN's monthly peacekeeping headcount and writes un-missions.json.
// Usage: node recorder/peacekeepers/collect.mjs --state _live/state/peacekeepers.json --out _live
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { parse } from './missions.mjs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const now = Date.now(), st = readJson(arg('state'), { lastOk: 0, lastTry: 0 });
if (!process.argv.includes('--force') && (now - st.lastOk < 23 * 3600e3 || now - st.lastTry < 55 * 60e3)) process.exit(0);
st.lastTry = now;
try {
  // The UN's own site refuses scripted downloads; this open copy of its HDX file is rebuilt every month.
  const r = await fetch('https://raw.githubusercontent.com/datasets/un-peacekeepers/main/data/by-mission.csv', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const { records, unplaced } = parse(await r.text(), now);
  if (unplaced.length) console.log(`::warning::UN missions with no place on the map yet: ${unplaced.join(', ')}`);
  writeJson(path.join(arg('out'), 'un-missions.json'), records);
  st.lastOk = now;
  console.log(`UN missions: ${records.length}`);
} catch (e) { console.log(`::warning::UN missions failed: ${String(e.message || e).slice(0, 200)}`); process.exitCode = 1; }
writeJson(arg('state'), st);
