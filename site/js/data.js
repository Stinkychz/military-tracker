// Loads every data file, keeps the last good copy, and answers "what was known at time t".
import {dayMs, dayOf, ageDays, DAY} from './util.js';
export const KIND = {carrier: 'Aircraft carriers', ship: 'Warships and support ships', sub: 'Submarines', aircraft: 'Aircraft now', unit: 'Air and ground units'};
const layerOf = k => k === 'carrier' ? 'carrier' : k === 'sub' ? 'sub' : k === 'air' || k === 'ground' ? 'unit' : 'ship';
export const db = {assets: [], bases: [], events: [], conflicts: [], buildups: [], assessments: [], live: null, index: null, byId: new Map(), missing: new Set(), coverage: new Map()};

async function get(path, fresh) {
  const r = await fetch('data/' + path, {cache: fresh ? 'no-cache' : 'default'});
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}
const opt = async (path, fresh) => { try { const v = await get(path, fresh); db.missing.delete(path); return v; } catch { db.missing.add(path); return null; } };
const good = a => Array.isArray(a) ? a.filter(x => x && x.id) : [];

function eventClass(e) {
  if (e.signal) return 'signal';
  const t = `${e.type} ${e.title || e.name}`.toLowerCase();
  if (/diplom|declar|talk|statement/.test(t)) return 'talk';
  if (/drill|exercise|deploy|patrol|count|activity|flight|visit|scrambl/.test(t)) return 'move';
  return 'fight';
}
export async function loadStatic() {
  const [rep, bases, subBases, ev, conf, cev, bu, as] = await Promise.all(['reported.json', 'bases.json', 'sub-bases.json', 'events.json', 'conflicts.json', 'conflict-events.json', 'buildups.json', 'assessments.json'].map(f => opt(f, true)));
  db.assets = good(rep).map(a => ({...a, layer: layerOf(a.kind), fixes: [...(a.track || []), {lat: a.lat, lon: a.lon, place: a.place, date: a.asOf, url: a.url, precision: a.precision, radiusKm: a.radiusKm}]}));
  const sb = good(subBases), b = good(bases);
  // One marker per place: a submarine port within about 6 km of a listed naval base adds its note to that base.
  for (const s of sb) {
    const hit = b.find(x => Math.hypot(x.lat - s.lat, (x.lon - s.lon) * Math.cos(s.lat * Math.PI / 180)) < 0.055 && x.type !== 'air');
    if (hit) hit.boats = s.boats; else b.push({...s, operator: s.country, type: 'naval', note: ''});
  }
  db.bases = b.map(x => ({...x, isBase: true, nat: x.operator}));
  const gone = new Set(good(cev).flatMap(e => e.replaces || []));
  db.events = [
    ...good(ev).filter(e => !gone.has(e.id)).map(e => ({...e, isEvent: true, title: e.name, t: dayMs(e.asOf) + DAY / 2, day: e.asOf})),
    ...good(cev).map(e => ({...e, isEvent: true, name: e.title, asOf: e.date, day: e.date, hasTime: !!e.time, t: e.time ? Date.parse(`${e.date}T${e.time.slice(0, 5)}:00Z`) || dayMs(e.date) + DAY / 2 : dayMs(e.date) + DAY / 2})),
  ];
  db.events.forEach(e => e.cls = eventClass(e));
  db.conflicts = good(conf); db.buildups = good(bu); db.assessments = good(as);
  reindex();
}
let signalEvents = [];
function reindex() {
  db.allEvents = [...db.events, ...signalEvents].sort((a, b) => b.t - a.t);
  db.byId = new Map([...db.bases, ...db.allEvents, ...db.buildups.map(b => ({...b, isBuildup: true})), ...db.conflicts.map(c => ({...c, isConflict: true})), ...db.assets].map(x => [x.id, x]));
}
export async function loadLive() {
  const [live, index] = await Promise.all([opt('live.json', true), opt('index.json', true)]);
  if (live) db.live = live;
  if (index) {
    db.index = index;
    const days = (index.days || []).slice(-30), ev = await Promise.all(days.map(d => opt(`events/${d}.json`, d === days.at(-1))));
    const WORD = {signal_lost: 'Signal lost', signal_returned: 'Signal returned', group_lost: 'Several signals lost together'};
    const WHY = {likely_landed: 'It was low and slowing, so it most likely landed.', likely_coverage: 'It was probably out of range of receivers.', unexplained: 'No landing or coverage explanation fits. That does not show it was deliberate.'};
    signalEvents = ev.flatMap(x => good(x)).map(e => ({...e, signal: true, isEvent: true, hasTime: true, cls: 'signal', t: e.t * 1000, day: dayOf(e.t * 1000), asOf: dayOf(e.t * 1000), name: `${WORD[e.type] || 'Signal change'}: ${e.name || e.asset}`, title: `${WORD[e.type] || 'Signal change'}: ${e.name || e.asset}`, note: [WHY[e.reading], ...(e.evidence || [])].filter(Boolean).join(' '), quiet: e.reading !== 'unexplained'}));
    await Promise.all(days.map(async d => { if (d === days.at(-1) || !db.coverage.has(d)) { const c = await opt(`coverage/${d}.json`, true); if (c) db.coverage.set(d, c); } }));
    reindex();
  }
}
const liveTime = () => { const g = db.live?.generated ?? db.live?.t ?? db.live?.start ?? db.index?.generated; return g ? (g > 1e12 ? g : g * 1000) : null; };
export function liveStatus(now) {
  const t = liveTime(), a = Object.values(db.live?.assets || {}).filter(x => x.kind !== 'ship');
  return {t, ok: !!t && now - t < 20 * 6e4, heard: a.length, placed: a.filter(x => x.p?.length).length};
}
const toMoving = (id, a, p, now) => ({id, live: true, name: a.name || a.reg || id.replace(/^ac-/, '').toUpperCase(), type: a.type || '', reg: a.reg, op: a.op, country: a.country, layer: a.kind === 'ship' ? 'ship' : 'aircraft', kind: a.kind === 'ship' ? 'surface' : 'aircraft', lat: p[1], lon: p[2], alt: p[3], kt: p[4], hdg: p[5], seen: p[0] * 1000, path: a.p, feed: a.feed, ref: a.ref, old: now - p[0] * 1000 > 30 * 6e4});

const hours = new Map();
function hourFile(ms) {
  const d = dayOf(ms), h = String(new Date(ms).getUTCHours()).padStart(2, '0'), k = `tracks/${d}/${h}.json`;
  if (!db.index?.days?.includes(d)) return Promise.resolve(null);
  if (!hours.has(k) || Date.now() - hours.get(k).at > 3e5) hours.set(k, {at: Date.now(), p: opt(k)});
  if (hours.size > 40) hours.delete(hours.keys().next().value);
  return hours.get(k).p;
}
/** Everything that had a recorded signal in the 20 minutes before t. Never interpolated. */
export async function movingAt(t, isNow) {
  if (isNow) return Object.entries(db.live?.assets || {}).filter(([, a]) => a.p?.length).map(([id, a]) => toMoving(id, a, a.p.at(-1), t));
  const files = await Promise.all([hourFile(t - 36e5), hourFile(t)]), found = new Map();
  for (const f of files) for (const [id, a] of Object.entries(f?.assets || {})) {
    const p = (a.p || []).filter(x => x[0] * 1000 <= t && t - x[0] * 1000 < 20 * 6e4).at(-1);
    if (p) found.set(id, toMoving(id, a, p, t));
  }
  return [...found.values()];
}
/** Newest report dated on or before t, or null when nothing had been reported yet. */
export function fixAt(a, t) {
  const day = dayOf(t); let f = null, i = -1;
  a.fixes.forEach((x, n) => { if (x.date <= day) { f = x; i = n; } });
  return f && {...f, index: i, latest: i === a.fixes.length - 1, precision: f.precision || 'area', age: ageDays(f.date, t)};
}
export function assetsAt(t) { return db.assets.flatMap(a => { const fix = fixAt(a, t); return fix ? [{...a, fix, lat: fix.lat, lon: fix.lon}] : []; }); }
export const freshness = age => age <= 3 ? 1 : age <= 14 ? 0.85 : age <= 45 ? 0.62 : 0.42;
export function search(q, moving) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = x => { const s = `${x.name} ${x.title || ''} ${x.hull || ''} ${x.type || ''} ${x.place || ''} ${x.group || ''} ${x.reg || ''}`.toLowerCase(); return w.every(y => s.includes(y)); };
  return [...db.assets, ...moving, ...db.conflicts.map(c => db.byId.get(c.id)), ...db.bases, ...db.allEvents].filter(hit);
}
