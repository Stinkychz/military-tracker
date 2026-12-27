#!/usr/bin/env node
// Writes accounted.json (how much of everything has a place) and anomalies.json (what is missing against its own past).
// Reads only the published data folder, so it needs no memory of its own. Usage: node recorder/accounted/build.mjs --data _site/data
import fs from 'node:fs';
import path from 'node:path';
import { listDays, readJson, writeJson } from '../lib/store.mjs';
import { aircraft, FRESH, ground, named } from './ledger.mjs';
import { baseNear, findMissing, overdueShips, RULES } from './missing.mjs';

const DAY = 86400e3, KEEP = 45;
/** The unbroken run of finished days at the end. One missing day is allowed; a longer hole starts a new history. */
export function lastRun(days) {
  let from = days.length - 1;
  while (from > 0 && Date.parse(days[from]) - Date.parse(days[from - 1]) <= 2 * DAY) from--;
  return days.slice(Math.max(0, from));
}
function seenOn(dir, day, keep) {
  const seen = new Map();
  for (let h = 0; h < 24; h++) for (const [id, a] of Object.entries(readJson(path.join(dir, 'tracks', day, String(h).padStart(2, '0') + '.json'), null)?.assets || {})) {
    const p = a.p?.[0]; if (!keep(id) || !p) continue;
    const had = seen.get(id); // the first place of the day is nearest to where it is based
    if (!had) seen.set(id, { country: a.country, type: a.type, name: a.reg || a.name, lat: p[1], lon: p[2] });
  }
  return seen;
}
const isAir = (id) => id.startsWith('ac-');

export function build(dir, now) {
  const read = (f) => { try { return readJson(path.join(dir, f), null); } catch (e) { console.log(`::warning::${f} could not be read: ${e.message}`); return null; } };
  const est = read('estimates.json'), estimates = new Map((Array.isArray(est) ? est : est?.items || []).map((e) => [e.id, e]));
  const categories = [], waiting = [];
  const add = (label, make) => { try { const c = make(); c ? categories.push(...[c].flat()) : waiting.push(label); } catch (e) { waiting.push(label); console.log(`::warning::${label} not counted: ${e.message}`); } };

  const ships = read('roster/ships.json'), subs = read('roster/submarines.json'), air = read('roster/aircraft.json');
  add('Ships', () => ships && named('ships', 'Navy and coast guard ships', ships, estimates, now));
  add('Submarines', () => subs && named('submarines', 'Submarines', subs, estimates, now));
  add('Aircraft', () => air?.coverage && aircraft(air.coverage, (c) => read(`roster/aircraft/${c}.json`)?.units || [], estimates, now, air.generated));
  add('Nuclear warheads', () => {
    const f = read('nuclear-forces.json'), sites = read('nuclear-sites.json'); if (!f?.length || !sites) return null;
    const basis = (s) => (!s.warheads ? 'none' : s.warheads.basis === 'modelled' ? 'modelled' : 'published');
    const tally = { published: 0, modelled: 0, none: 0 }; for (const s of sites) tally[basis(s)]++;
    // Nobody confirms where a warhead is, and site numbers can't be added up, so this one has no confirmed or missing share.
    return { id: 'warheads', label: 'Nuclear warheads', known: f.reduce((n, x) => n + (x.total || 0), 0), sites: { count: sites.length, ...tally }, asOf: f.map((x) => x.asOf).sort()[0] ?? null, countries: f.map((x) => ({ country: x.country, known: x.total })), note: 'All are estimates by outside researchers. Governments do not confirm where warheads are.' };
  });

  add('Ground forces', () => { const c = read('ground/coverage.json'); return c?.countries && ground(c, read('ground/units.json')); });

  const index = read('index.json') || {}, archived = lastRun([...(index.archived || [])].sort()).slice(-KEEP);
  const days = archived.map((day) => ({ day, seen: seenOn(dir, day, isAir) }));
  const since = new Set();
  for (const d of listDays(dir)) if (d > (archived.at(-1) || '')) for (const id of seenOn(dir, d, isAir).keys()) since.add(id);
  for (const d of listDays(dir, 'heard')) if (d > (archived.at(-1) || '')) for (const id of Object.keys(read(`heard/${d}.json`) || {})) since.add(id); // heard without a position still counts
  const flights = findMissing(days, since);

  const reported = new Map();
  for (const f of ['reported.json', 'reported-mea.json']) for (const r of [read(f)].flat()) if (r?.id && ['carrier', 'amphib', 'surface', 'support', 'ship'].includes(r.kind)) reported.set(r.id, { id: r.id, name: r.name, country: r.country, type: r.type, home: r.homePort || '', lat: r.lat, lon: r.lon, dates: [...(r.track || []).map((t) => t.date), r.asOf] });
  // The lists hold only the newest place, so the dated reports supply the history.
  const items = [...flights.items, ...overdueShips([...reported.values()], now)];
  const bases = fs.readdirSync(dir).filter((f) => /^bases.*\.json$/.test(f)).flatMap((f) => read(f) || []);
  for (const i of items) if (i.lat !== null) { const b = baseNear(bases, i.lat, i.lon); if (b) { i.place = b.name; if (i.kind === 'group_missing') i.title += `, usually seen near ${b.name}`; } }
  const iso = new Date(now).toISOString();
  return {
    accounted: { v: 1, generated: iso, freshDays: FRESH, categories, waiting },
    anomalies: { v: 1, generated: iso, aircraft: { state: flights.state, days: flights.days, need: flights.need, through: archived.at(-1) || null, holiday: flights.holiday }, ships: { withHistory: [...reported.values()].filter((r) => new Set(r.dates).size >= 5).length, listed: reported.size }, note: 'Something here is unusual against its own past. That does not show it was hidden or moved on purpose.', items },
  };
}

if (import.meta.url === 'file://' + path.resolve(process.argv[1] || '')) {
  const dir = process.argv[process.argv.indexOf('--data') + 1], r = build(dir, Date.now());
  writeJson(path.join(dir, 'accounted.json'), r.accounted); writeJson(path.join(dir, 'anomalies.json'), r.anomalies);
  for (const c of r.accounted.categories) console.log(`${c.label}: ${c.known}${c.high > c.known ? ` to ${c.high}` : ''} known${'confirmed' in c ? `, ${c.confirmed} confirmed, ${c.estimated} estimated, ${c.stale} placed too long ago, ${c.never} never placed` : ''}`);
  if (r.accounted.waiting.length) console.log(`No list yet: ${r.accounted.waiting.join(', ')}`);
  console.log(`Aircraft history: ${r.anomalies.aircraft.state}, ${r.anomalies.aircraft.days} of ${RULES.minDays} days. ${r.anomalies.items.length} anomalies`);
}
