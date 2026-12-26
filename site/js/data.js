// Loads every data file, keeps the last good copy, and answers "what was known at time t".
import {dayMs, dayOf, ageDays, DAY} from './util.js';
export const KIND = {carrier: 'Aircraft carriers', ship: 'Warships and support ships', sub: 'Submarines', aircraft: 'Aircraft', parked: 'Aircraft last seen', unit: 'Air and ground units'};
const layerOf = k => k === 'carrier' ? 'carrier' : k === 'sub' ? 'sub' : k === 'air' || k === 'ground' ? 'unit' : 'ship';
export const db = {assets: [], bases: [], events: [], conflicts: [], buildups: [], assessments: [], live: null, index: null, byId: new Map(), missing: new Set(), newer: new Set(), lastSeen: [], radar: [], photos: [], ships: new Map(), coverage: new Map()};

async function get(path, fresh) {
  const r = await fetch('data/' + path, {cache: fresh ? 'no-cache' : 'default', signal: AbortSignal.timeout(20000)});
  if (!r.ok) throw new Error(path + ' ' + r.status);
  const v = await r.json();
  if (v && !Array.isArray(v) && v.v > 1) { db.newer.add(path); throw new Error(path + ' is in a newer format'); }
  return v;
}
// The browser keeps the last good copy of each main file, so the map still opens when a file or the network fails.
const store = 'caches' in globalThis ? caches.open('military-tracker-1').catch(() => null) : Promise.resolve(null);
const keep = async (path, v) => { try { await (await store)?.put('/kept/' + path, new Response(JSON.stringify(v))); } catch {} };
const kept = async path => { try { return await (await (await store)?.match('/kept/' + path))?.json() ?? null; } catch { return null; } };
const opt = async (path, fresh, save) => { try { const v = await get(path, fresh); db.missing.delete(path); if (save) keep(path, v); return v; } catch { db.missing.add(path); return save ? kept(path) : null; } };
const good = a => Array.isArray(a) ? a.filter(x => x && x.id) : [];

function eventClass(e) {
  if (e.signal) return 'signal';
  const t = `${e.type} ${e.title || e.name}`.toLowerCase();
  if (/diplom|declar|talk|statement/.test(t)) return 'talk';
  if (/drill|exercise|deploy|patrol|count|activity|flight|visit|scrambl/.test(t)) return 'move';
  return 'fight';
}
export async function loadStatic() {
  const [rep, bases, subBases, ev, conf, cev, bu, as, bUs, bMea, bEu, bAs, repMea, attacks, usUnits] = await Promise.all(['reported.json', 'bases.json', 'sub-bases.json', 'events.json', 'conflicts.json', 'conflict-events.json', 'buildups.json', 'assessments.json', 'bases-us.json', 'bases-mea.json', 'bases-europe.json', 'bases-asia.json', 'reported-mea.json', 'ship-attacks.json', 'us/deployments.json'].map(f => opt(f, true, true)));
  const today = dayOf(Date.now()), list = f => good(Array.isArray(f) ? f : f?.units || f?.records || f?.deployments);
  db.assets = [...new Map([...good(rep), ...good(repMea), ...list(usUnits)].map(a => [a.id, a])).values()].filter(a => a.asOf && !(a.showUntil && a.showUntil < today)).map(a => a.kind === 'ground' && Number.isFinite(a.lat) ? {...a, lat: Math.round(a.lat * 2) / 2, lon: Math.round(a.lon * 2) / 2, radiusKm: Math.max(60, a.radiusKm || 0), precision: 'area', widened: true} : a).map(a => ({...a, layer: layerOf(a.kind), fixes: [...(a.track || []), {lat: a.lat, lon: a.lon, place: a.place, date: a.asOf, url: a.url, precision: a.precision, radiusKm: a.radiusKm}]}));
  const sb = good(subBases), b = [...good(bases), ...good(bUs), ...good(bMea), ...good(bEu), ...good(bAs)].map(x => ({...x})), SAME = {'us-kitsap-bangor': 'us-kitsap', 'us-guam': 'us-naval-base-guam'};
  // One marker per place: a submarine port within about 6 km of a listed naval base adds its note to that base.
  for (const s of sb) {
    const hit = b.find(x => x.id === s.id || x.id === SAME[s.id]) || b.find(x => Math.hypot(x.lat - s.lat, (x.lon - s.lon) * Math.cos(s.lat * Math.PI / 180)) < 0.055 && x.type !== 'air');
    if (hit) hit.boats = s.boats; else b.push({...s, operator: s.country, type: 'naval', note: ''});
  }
  db.bases = b.map(x => ({...x, isBase: true, nat: x.operator}));
  const gone = new Set([...good(cev), ...good(attacks)].flatMap(e => e.replaces || []));
  db.events = [
    ...good(ev).filter(e => !gone.has(e.id)).map(e => ({...e, isEvent: true, title: e.name, t: dayMs(e.asOf) + DAY / 2, day: e.asOf})),
    ...[...good(cev), ...good(attacks)].filter(e => !gone.has(e.id)).map(e => ({...e, isEvent: true, name: e.title, asOf: e.date, day: e.date, hasTime: !!e.time, t: e.time ? Date.parse(`${e.date}T${e.time.slice(0, 5)}:00Z`) || dayMs(e.date) + DAY / 2 : dayMs(e.date) + DAY / 2})),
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
  const [live, index] = await Promise.all([opt('live.json', true, true), opt('index.json', true, true)]);
  if (live) db.live = live;
  if (index) {
    db.index = index;
    const days = (index.days || []).slice(-30), ev = await Promise.all(days.map(d => opt(`events/${d}.json`, d === days.at(-1))));
    const WORD = {signal_lost: 'Signal lost', signal_returned: 'Signal returned', group_lost: 'Several signals lost together'};
    const WHY = {likely_landed: 'It was low and slowing, so it most likely landed.', likely_coverage: 'It was probably out of range of receivers.', cannot_tell: 'There is not enough to say why.', unexplained: 'No landing or coverage explanation fits. That does not show it was deliberate.'};
    signalEvents = ev.flatMap(x => good(x)).map(e => ({...e, signal: true, isEvent: true, hasTime: true, cls: 'signal', t: e.t * 1000, day: dayOf(e.t * 1000), asOf: dayOf(e.t * 1000), name: `${WORD[e.type] || 'Signal change'}: ${e.name || e.asset}`, title: `${WORD[e.type] || 'Signal change'}: ${e.name || e.asset}`, note: [WHY[e.reading], ...(e.evidence || [])].filter(Boolean).join(' '), quiet: e.reading !== 'unexplained'}));
    await Promise.all(days.map(async d => { if (d === days.at(-1) || !db.coverage.has(d)) { const c = await opt(`coverage/${d}.json`, true); if (c) db.coverage.set(d, c); } }));
    reindex();
  }
}
const liveTime = () => { const g = db.live?.generated ?? db.live?.t ?? db.live?.start ?? db.index?.generated; return g ? (g > 1e12 ? g : g * 1000) : null; };
export function liveStatus(now) {
  const t = liveTime(), a = Object.values(db.live?.assets || {}).filter(x => x.kind !== 'ship');
  return {t, ok: !!t && now - t < 20 * 6e4, heard: a.length, placed: a.filter(x => last(x.p)).length};
}
// live.json holds one position; track files hold a list of them.
const last = p => !Array.isArray(p) || !p.length ? null : Array.isArray(p[0]) ? p.at(-1) : p;
const clean = n => /[A-Z0-9]/i.test(n || '') ? n.trim() : '';
const toMoving = (id, a, p, now) => ({id, live: true, name: clean(a.name) || a.reg || id.replace(/^ac-/, '').toUpperCase(), type: a.type || '', reg: a.reg, op: a.op, country: a.country, layer: a.kind === 'ship' ? 'ship' : 'aircraft', kind: a.kind === 'ship' ? 'surface' : 'aircraft', lat: p[1], lon: p[2], alt: p[3], kt: p[4], hdg: p[5], seen: p[0] * 1000, path: Array.isArray(a.p?.[0]) ? a.p : [], feed: a.feed, ref: a.ref, old: now - p[0] * 1000 > 30 * 6e4});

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
  if (isNow) {
    const all = new Map(db.ships);
    for (const [id, a] of Object.entries(db.live?.assets || {})) { const p = last(a.p); if (p && !(all.get(id)?.seen > p[0] * 1000)) all.set(id, toMoving(id, a, p, t)); }
    return [...all.values()];
  }
  const files = await Promise.all([hourFile(t - 36e5), hourFile(t)]), found = new Map();
  for (const f of files) for (const [id, a] of Object.entries(f?.assets || {})) {
    const p = (a.p || []).filter(x => x[0] * 1000 <= t && t - x[0] * 1000 < 20 * 6e4).at(-1);
    if (p) found.set(id, toMoving(id, a, p, t));
  }
  return [...found.values()];
}
/** Live ships shown straight from Open Waters AIS. Their terms allow showing them, not saving them, so they stay in memory. */
export function setShips(list, now) {
  db.ships = new Map(list.map(s => [s.id, {id: s.id, live: true, direct: true, name: s.name, type: {navy: 'Navy ship', support: 'Naval support ship', coastguard: 'Coast guard ship', government: 'Government ship', military: 'Ship that says it is military'}[s.category] || 'Ship', basis: s.basis, country: s.country, layer: 'ship', kind: 'surface', lat: s.lat, lon: s.lon, kt: s.kt, hdg: s.hdg, lengthM: s.lengthM, seen: s.t * 1000, path: [], old: now - s.t * 1000 > 2 * 36e5}]));
}
export async function loadLastSeen() {
  const f = await opt('last-known.json', true); if (!f) return;
  db.lastSeen = Object.entries(f.assets || {}).flatMap(([id, a]) => { const p = last(a.p); return p ? [{...toMoving(id, a, p, Date.now()), lastSeen: true, landed: a.landed, why: a.why, layer: 'parked'}] : []; });
}
/** The recorded path of one asset over the few hours before t, for drawing behind it. */
export async function pathOf(id, t) {
  const files = await Promise.all([3, 2, 1, 0].map(h => hourFile(t - h * 36e5)));
  return files.flatMap(f => f?.assets?.[id]?.p || []).filter(p => p[0] * 1000 <= t).sort((a, b) => a[0] - b[0]).map(p => ({t: p[0] * 1000, lat: p[1], lon: p[2]}));
}
/** Newest report dated on or before t, or null when nothing had been reported yet. */
export function fixAt(a, t) {
  const day = dayOf(t); let f = null, i = -1;
  a.fixes.forEach((x, n) => { if (x.date <= day) { f = x; i = n; } });
  return f && {...f, index: i, latest: i === a.fixes.length - 1, precision: f.precision || 'area', age: ageDays(f.date, t)};
}
export function assetsAt(t) { return db.assets.flatMap(a => { const fix = fixAt(a, t); return fix ? [{...a, fix, lat: fix.lat, lon: fix.lon}] : []; }); }
/** Seas searched by radar satellite, with every ship found on the newest pass. Areas whose turbines, platforms and reefs are not mapped yet are left out. */
export async function loadRadar() {
  const [f, p] = await Promise.all([opt('satellite/latest.json', true, true), opt('satellite/photos.json', true, true)]);
  if (f) db.radar = good(f.areas).filter(a => a.shipsAt && a.fixedPasses && Array.isArray(a.box)).map(a => {
    const id = 'radar-' + a.id, seen = Date.parse(a.shipsAt), pass = (a.passes || []).find(q => q.id === a.shipsPass) || {}, [x0, y0, x1, y1] = a.box;
    return {...a, id, isRadarArea: true, seen, cover: pass.cover ?? null, lat: (y0 + y1) / 2, lon: (x0 + x1) / 2,
      found: (a.ships || []).map(([lat, lon, lengthM, strength, seenBefore], i) => ({id: `${id}-${i}`, isRadar: true, name: 'Unidentified ship', lat, lon, lengthM, seenBefore, seen, area: id}))};
  });
  if (p) db.photos = good(p.photos).filter(x => x.corners?.length === 4).map(x => ({...x, lat: (x.corners[0][1] + x.corners[2][1]) / 2, lon: (x.corners[0][0] + x.corners[2][0]) / 2}));
}
export const radarAt = t => db.radar.filter(a => t >= a.seen && t - a.seen < 14 * DAY);
/** The newest clear satellite photo that shows this base, if there is one. */
export const photoOf = b => db.photos.map(p => ({p, d: Math.hypot(p.lat - b.lat, (p.lon - b.lon) * Math.cos(b.lat * Math.PI / 180))})).filter(x => x.d < 0.035).sort((a, b) => a.d - b.d)[0]?.p || null;
export const freshness = age => age <= 3 ? 1 : age <= 14 ? 0.85 : age <= 45 ? 0.62 : 0.42;
export function search(q, moving) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = x => { const s = `${x.name} ${x.title || ''} ${x.hull || ''} ${x.type || ''} ${x.place || ''} ${x.group || ''} ${x.reg || ''}`.toLowerCase(); return w.every(y => s.includes(y)); };
  return [...db.assets, ...moving, ...db.lastSeen, ...db.conflicts.map(c => db.byId.get(c.id)), ...db.bases, ...db.allEvents].filter(hit);
}
