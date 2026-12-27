// Takes civilian aircraft out of what was already recorded, and marks government, police and coast guard ones, by the rules in role.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { describe } from './airframes.mjs';
import { listDays, readJson, writeJson } from './store.mjs';

export const RULES = 2; // raise when role.mjs changes what is kept, and everything recorded is cleaned once more

/** Splits { id: asset } into what stays, described again, and the ids that go. Ships pass through. */
export function sift(assets, list) {
  const keep = {}, gone = [];
  for (const [id, a] of Object.entries(assets)) {
    const d = id.startsWith('ac-') ? describe(a, id.slice(3), list) : a;
    if (d) keep[id] = d; else gone.push(id);
  }
  return { keep, gone };
}

/** Cleans every recorded day in a folder. Returns { days, aircraft, civilian: [ids], positions } of what it took out. */
export function cleanDays(dir, list) {
  const seen = new Set(), civil = new Set(); let positions = 0;
  const days = listDays(dir);
  for (const day of days) {
    const went = new Set(), stayed = new Set();
    for (const f of fs.readdirSync(path.join(dir, 'tracks', day))) {
      const file = path.join(dir, 'tracks', day, f), j = readJson(file, null);
      if (!j?.assets) continue;
      const { keep, gone } = sift(j.assets, list);
      for (const id of gone) { went.add(id); positions += j.assets[id].p?.length || 0; }
      for (const id of Object.keys(keep)) { stayed.add(id); seen.add(id); }
      writeJson(file, { ...j, assets: keep });
    }
    const out = new Set([...went].filter((id) => !stayed.has(id))); // a plane that also flew under a military call sign that day stays in the notices
    for (const id of out) civil.add(id);
    const ef = path.join(dir, 'events', day + '.json'), events = readJson(ef, null);
    if (Array.isArray(events)) writeJson(ef, events.filter((e) => !out.has(e.asset)));
    const hf = path.join(dir, 'heard', day + '.json'), heard = readJson(hf, null);
    if (heard) writeJson(hf, sift(heard, list).keep);
    const of = path.join(dir, 'state', 'open', day + '.json'), open = readJson(of, null);
    if (open) writeJson(of, Object.fromEntries(Object.entries(open).filter(([hex]) => !out.has('ac-' + hex))));
  }
  return { days: days.length, aircraft: seen.size, civilian: [...civil], positions };
}
/** The recorder's own memory, so a plane taken out isn't reported as having gone silent. */
export function cleanState(state, list) {
  state.assets = Object.fromEntries(Object.entries(state.assets).filter(([id, a]) => !id.startsWith('ac-') || describe(a.meta || {}, id.slice(3), list)));
  for (const s of Object.values(state.lastSnapshot || {})) s.assets = sift(s.assets, list).keep;
  state.losses = (state.losses || []).filter((l) => !l.asset.startsWith('ac-') || state.assets[l.asset]);
}

if (import.meta.url === 'file://' + path.resolve(process.argv[1] || '')) {
  // Usage: node recorder/lib/clean.mjs <dir>   cleans once per rules version; the archive's job runs it before it adds days.
  const { loadAirframes } = await import('./airframes.mjs');
  const dir = process.argv[2], mark = path.join(dir, 'state', 'cleaned.json');
  if (readJson(mark, null)?.rules === RULES) console.log('Already cleaned.');
  else {
    const list = await loadAirframes(path.join(dir, 'state', 'airframes.json'));
    if (!Object.keys(list).length) throw new Error('No airframe list available');
    const r = cleanDays(dir, list);
    writeJson(mark, { rules: RULES, ...r });
    console.log(`${r.days} days cleaned: ${r.civilian.length} civilian aircraft and ${r.positions} positions taken out, ${r.aircraft} aircraft kept`);
  }
}
