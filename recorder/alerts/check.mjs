#!/usr/bin/env node
// Compares the current data with what was there before and writes alerts.json. It sends nothing; send.mjs does that.
// Usage: node recorder/alerts/check.mjs --live _live --static data --state _live/state/alerts.json [--now ISO]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson, writeJson } from '../lib/store.mjs';
import { findChanges, newState, release } from './rules.mjs';

/** A missing or broken file means "nothing known", never "nothing there". */
export function load(live, fixed) {
  const bad = [];
  const one = (f) => { for (const d of [live, fixed]) { try { const j = readJson(path.join(d, f), null); if (j) return j; } catch (e) { bad.push(`${f}: ${e.message}`); } } return null; };
  const list = (f) => { const j = one(f); return Array.isArray(j) ? j : null; };
  const ships = new Map();
  for (const s of ['reported', 'us-surface', 'asia-pacific', 'europe-mideast'].flatMap((n) => list(n + '.json') || [])) if (!ships.has(s.id) || ships.get(s.id).asOf < s.asOf) ships.set(s.id, s);
  const clues = [list('official-signals.json'), list('sensor-signals.json')].filter(Boolean).flat();
  return { bad, data: { assessments: list('assessments.json'), conflicts: list('conflicts.json'), buildups: list('buildups.json'), findings: one('buildup-checks.json')?.findings || null,
    reports: one('conflicts/latest.json')?.reports || null, ships: ships.size ? [...ships.values()] : null, clues: clues.length ? clues : null } };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
  const live = arg('live', '_live'), stateFile = arg('state', path.join(live, 'state', 'alerts.json'));
  const now = Math.floor((arg('now') ? Date.parse(arg('now')) : Date.now()) / 1000);
  const { data, bad } = load(live, arg('static', 'data'));
  for (const b of bad) console.log(`::warning::Alerts could not read ${b}`);
  const state = readJson(stateFile, null) || newState();
  const alerts = release(state, findChanges(state, data, now), now);
  const out = path.join(live, 'alerts.json');
  const old = readJson(out, { alerts: [] }).alerts.filter((a) => now - a.t < 30 * 86400);
  writeJson(out, { v: 1, generated: now, waiting: state.waiting.length, alerts: [...old, ...alerts] });
  writeJson(stateFile, state);
  console.log(`${alerts.length} new alerts, ${state.waiting.length} changes waiting`);
  for (const a of alerts) console.log(`- ${a.title}`);
}
