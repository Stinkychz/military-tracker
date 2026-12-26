#!/usr/bin/env node
// Collects clues from physical sensors. Usage:
//   node recorder/sensors/collect.mjs --static data --state _live/state/sensors.json --out _live
// Writes sensor-signals.json (the clues), sensor-status.json (what worked) and sensor-photos.json. Stops within 80 seconds.
import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJson } from '../lib/store.mjs';
import * as airports from './airports.mjs';
import * as gps from './gps.mjs';
import * as heat from './heat.mjs';
import * as launches from './launches.mjs';
import * as photos from './photos.mjs';
import * as tremors from './tremors.mjs';

const H = 3600;
// `every` is a little under the round number, because runs start a few minutes early or late.
export const SOURCES = { heat: { mod: heat, every: 0.9 * H }, gps: { mod: gps, every: 1.9 * H }, tremor: { mod: tremors, every: 0.9 * H }, launch: { mod: launches, every: 2.9 * H }, airports: { mod: airports, every: 0.9 * H } };
const KEEP = 24 * H; // a failed source keeps its last clues this long, with their own times

/** Every base list in the folder (bases.json, bases-us.json, ...), each base once. */
export function loadBases(dir) {
  const byId = new Map();
  for (const f of fs.readdirSync(dir).filter((n) => /^bases(-\w+)*\.json$/.test(n)).sort())
    for (const b of readJson(path.join(dir, f), [])) if (b.id && !byId.has(b.id) && Number.isFinite(b.lat) && Number.isFinite(b.lon)) byId.set(b.id, b);
  return [...byId.values()];
}

export async function collect({ bases, conflicts, state, now, sources = SOURCES }) {
  const src = (state.sources ||= {});
  await Promise.all(Object.entries(sources).map(async ([name, { mod, every }]) => {
    const s = (src[name] ||= { ok: 0, tried: 0, signals: [] });
    if (now - s.ok < every || (s.error && now - s.tried < 0.4 * H)) return;
    s.tried = now;
    try {
      const r = await mod.read({ bases, conflicts, state, now });
      Object.assign(s, { ok: now, dataTime: r.dataTime, signals: r.signals, error: null });
    } catch (e) { s.error = String(e.message || e).slice(0, 200); }
  }));
  const signals = Object.keys(sources).flatMap((n) => (now - src[n].ok <= KEEP ? src[n].signals : []));
  const status = Object.fromEntries(Object.entries(sources).map(([n, { mod }]) => [n, { ok: src[n].ok, dataTime: src[n].dataTime ?? null, error: src[n].error ?? null, count: src[n].signals.length, source: mod.source, url: mod.url }]));
  return { signals, status };
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
  const [fixed, stateFile, out] = ['static', 'state', 'out'].map(arg), now = Math.floor(Date.now() / 1000);
  setTimeout(() => { console.error('sensors: out of time'); process.exit(1); }, 80000).unref();
  const state = readJson(stateFile, {}), bases = loadBases(fixed), conflicts = readJson(path.join(fixed, 'conflicts.json'), []);
  if (!bases.length) console.log('::warning::No base list found, so heat and photos at bases are off');
  const { signals, status } = await collect({ bases, conflicts, state, now });
  writeJson(stateFile, state);
  writeJson(path.join(out, 'sensor-signals.json'), signals);
  writeJson(path.join(out, 'sensor-status.json'), { v: 1, generated: now, sources: status });
  for (const [n, s] of Object.entries(status)) console.log(n, s.error ? `FAILED ${s.error}` : `${s.count} clues`);
  const file = path.join(out, 'sensor-photos.json');
  try { writeJson(file, await photos.update({ bases, old: readJson(file, { items: {} }), now, budgetMs: 20000 })); }
  catch (e) { console.log('photos FAILED', e.message); }
  process.exit(0);
}
