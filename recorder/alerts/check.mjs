#!/usr/bin/env node
// Compares the current data with what was there before and writes alerts.json. It sends nothing; send.mjs does that.
// Usage: node recorder/alerts/check.mjs --data _site/data --state _alerts/state.json --out _alerts/alerts.json [--now ISO]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson, writeJson } from '../lib/store.mjs';
import { findChanges, newState, release } from './rules.mjs';

/** A missing or broken file means "nothing known", never "nothing there". */
export function load(dir) {
  const bad = [], seen = new Map();
  const read = (f) => { try { return readJson(path.join(dir, f), null); } catch (e) { bad.push(`${f}: ${e.message}`); return null; } };
  const one = (f) => (seen.has(f) ? seen.get(f) : seen.set(f, read(f)).get(f));
  const list = (f) => { const j = one(f); return Array.isArray(j) ? j : null; };
  // Carriers are looked for in every top-level list, so a renamed or added ship file cannot silently stop these alerts.
  const ships = new Map();
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort() : []) {
    for (const s of list(f) || []) if (s?.kind === 'carrier' && Number.isFinite(s.lat) && Number.isFinite(s.lon) && !(ships.get(s.id)?.asOf >= s.asOf)) ships.set(s.id, s);
  }
  const clues = [list('official-signals.json'), list('sensor-signals.json')].filter(Boolean).flat();
  return { bad, data: { assessments: list('assessments.json'), conflicts: list('conflicts.json'), buildups: list('buildups.json'), findings: one('buildup-checks.json')?.findings || null,
    reports: one('conflicts/latest.json')?.reports || null, signs: one('warning-signs.json')?.signs || null, usReports: one('us/reports.json')?.reports || null, ships: ships.size ? [...ships.values()] : null, clues: clues.length ? clues : null } };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
  const stateFile = arg('state'), out = arg('out');
  const now = Math.floor((arg('now') ? Date.parse(arg('now')) : Date.now()) / 1000);
  const { data, bad } = load(arg('data'));
  for (const b of bad) console.log(`::warning::Alerts could not read ${b}`);
  const state = readJson(stateFile, null) || newState();
  const alerts = release(state, findChanges(state, data, now), now);
  const old = readJson(out, { alerts: [] }).alerts.filter((a) => now - a.t < 30 * 86400);
  writeJson(out, { v: 1, generated: now, waiting: state.waiting.length, alerts: [...old, ...alerts] });
  writeJson(stateFile, state);
  console.log(`${alerts.length} new alerts, ${state.waiting.length} changes waiting`);
  for (const a of alerts) console.log(`- ${a.title}`);
}
