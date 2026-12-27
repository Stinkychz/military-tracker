// Loads every data file, keeps the last good copy, and answers "what was known at time t".
import {dayMs, dayOf, ageDays, DAY} from './util.js';
import {withSignal} from './live-air.js';
export const KIND = {carrier: 'Aircraft carriers', ship: 'Warships and support ships', sub: 'Submarines', aircraft: 'Aircraft', parked: 'Aircraft last seen', unit: 'Air and ground units'};
const layerOf = k => k === 'carrier' ? 'carrier' : k === 'sub' ? 'sub' : k === 'air' || k === 'ground' ? 'unit' : 'ship';
export const db = {assets: [], bases: [], events: [], conflicts: [], buildups: [], assessments: [], outlook: [], record: null, past: {}, live: null, index: null, byId: new Map(), missing: new Set(), newer: new Set(), lastSeen: [], radar: [], photos: [], ships: new Map(), air: new Map(), shipRadio: {}, shipFound: {}, coverage: new Map(), more: [], extra: [], sites: [], hold: new Set()};

async function get(path, fresh, save) {
  const r = await fetch('data/' + path, {cache: fresh ? 'no-cache' : 'default', signal: AbortSignal.timeout(20000)});
  if (!r.ok) throw new Error(path + ' ' + r.status);
  const copy = save && r.clone(), v = await r.json();
  if (v && !Array.isArray(v) && v.v > 1) { db.newer.add(path); throw new Error(path + ' is in a newer format'); }
  if (save) keep(path, copy);
  return v;
}
// The browser keeps the last good copy of each file as it arrived, so the map still opens when a file or the network fails.
const store = 'caches' in globalThis ? caches.open('military-tracker-1').catch(() => null) : Promise.resolve(null);
const keep = async (path, r) => { try { await (await store)?.put('/kept/' + path, r); } catch {} };
const kept = async path => { try { return await (await (await store)?.match('/kept/' + path))?.json() ?? null; } catch { return null; } };
export const opt = async (path, fresh, save) => { try { const v = await get(path, fresh, save); db.missing.delete(path); return v; } catch { db.missing.add(path); return save ? kept(path) : null; } };
export const good = a => Array.isArray(a) ? a.filter(x => x && x.id) : [];

function eventClass(e) {
  if (e.signal) return 'signal';
  const t = `${e.type} ${e.title || e.name}`.toLowerCase();
  if (/diplom|declar|talk|statement/.test(t)) return 'talk';
  if (/drill|exercise|deploy|patrol|count|activity|flight|visit|scrambl/.test(t)) return 'move';
  return 'fight';
}
/** A ship from the navy lists with a dated last place. Live signals already have their own marker, so only reports count here. */
export function rosterShip(u) {
  const l = u.last; if (l?.how !== 'report' || !Number.isFinite(l.lat) || !Number.isFinite(l.lon) || !/^\d{4}-\d\d-\d\d/.test(l.t)) return null;
  const precision = !(l.radiusKm <= 50) ? 'area' : l.radiusKm <= 10 ? 'port' : 'reported';
  return {id: u.id, roster: true, reportId: u.reportId, name: u.name, hull: u.hull, type: (u.class || '').replace(/^\|+/, ''), kind: u.kind === 'ship' ? 'surface' : u.kind, country: u.country, lat: l.lat, lon: l.lon, radiusKm: l.radiusKm || 300, precision, place: l.place || 'Place not named', status: precision === 'port' && l.status === 'underway' ? null : l.status, asOf: l.t.slice(0, 10), source: l.source, url: l.url};
}
/** A hand-checked report is written once. When the ship lists carry a later report of the same ship, that one becomes the newest and the old one a step in its track. */
export function withNewer(reports, seen) {
  const at = new Map(seen.filter(s => s.reportId).map(s => [s.reportId, s]));
  return [...reports.map(a => { const s = at.get(a.id); if (!s || !(s.asOf > a.asOf)) return a;
    return {...a, track: [...(a.track || []), {lat: a.lat, lon: a.lon, place: a.place, date: a.asOf, url: a.url, precision: a.precision, radiusKm: a.radiusKm}], lat: s.lat, lon: s.lon, radiusKm: s.radiusKm, precision: s.precision, place: s.place, status: s.status, asOf: s.asOf, source: s.source, url: s.url, note: null, regionOnly: false, showUntil: null}; }),
  ...seen.filter(s => !s.reportId)];
}
/** Ships in dock stay put, so their old report still holds. For the rest a report ages out: after two weeks a tested estimate says more, and after a month it says nothing about now. */
export const outdated = (a, estimated) => !['maintenance', 'building'].includes(a.status) && (a.fix.age > 30 || (a.fix.age > 14 && estimated));
/** After four months a ship from the lists leaves the map. Search and the country pages still have it. */
export const tooOld = a => !!a.roster && a.fix.age > 120;
export async function loadStatic() {
  const [rep, ev, conf, cev, bu, as, repMea, repEu, un, checks, attacks, usUnits, look, track, rosterSeen, past] = await Promise.all(['reported.json', 'events.json', 'conflicts.json', 'conflict-events.json', 'buildups.json', 'assessments.json', 'reported-mea.json', 'reported-europe.json', 'un-missions.json', 'checks.json', 'ship-attacks.json', 'us/deployments.json', 'outlook.json', 'track-record.json', 'roster/ships-placed.json', 'odds-history.json'].map(f => opt(f, true, true)));
  const today = dayOf(Date.now()), list = f => good(Array.isArray(f) ? f : f?.units || f?.records || f?.deployments);
  db.assets = [...new Map([...withNewer([...good(rep), ...good(repMea), ...good(repEu)], list(rosterSeen).map(rosterShip).filter(Boolean)), ...good(un), ...list(usUnits)].map(a => [a.id, a])).values()].filter(a => a.asOf && !(a.showUntil && a.showUntil < today)).map(a => a.kind === 'ground' && Number.isFinite(a.lat) && a.group !== 'United Nations' ? {...a, lat: Math.round(a.lat * 2) / 2, lon: Math.round(a.lon * 2) / 2, radiusKm: Math.max(60, a.radiusKm || 0), precision: 'area', widened: true} : a).map(a => ({...a, layer: layerOf(a.kind), fixes: [...(a.track || []), {lat: a.lat, lon: a.lon, place: a.place, date: a.asOf, url: a.url, precision: a.precision, radiusKm: a.radiusKm}]}));
  const gone = new Set([...good(cev), ...good(attacks)].flatMap(e => e.replaces || []));
  db.events = [
    ...good(ev).filter(e => !gone.has(e.id)).map(e => ({...e, isEvent: true, title: e.name, t: dayMs(e.asOf) + DAY / 2, day: e.asOf})),
    ...[...good(cev), ...good(attacks)].filter(e => !gone.has(e.id)).map(e => ({...e, isEvent: true, name: e.title, asOf: e.date, day: e.date, hasTime: !!e.time, t: e.time ? Date.parse(`${e.date}T${e.time.slice(0, 5)}:00Z`) || dayMs(e.date) + DAY / 2 : dayMs(e.date) + DAY / 2})),
  ];
  db.events.forEach(e => e.cls = eventClass(e));
  db.hold = new Set((checks?.hold || []).map(h => h?.id || h));
  db.conflicts = good(conf); db.buildups = good(bu); db.assessments = good(as); db.outlook = good(look?.items); db.record = track; db.past = past?.items && !past.broken && !track?.broken ? past.items : {};
  reindex();
}
/** Bases are off at first, so their files wait until the map is up. Nuclear sites are joined to them, so load these first. */
export async function loadBases() {
  const [bases, subBases, bUs, bMea, bEu, bAs, bRu, bCn] = await Promise.all(['bases.json', 'sub-bases.json', 'bases-us.json', 'bases-mea.json', 'bases-europe.json', 'bases-asia.json', 'bases-russia.json', 'bases-china-navy.json'].map(f => opt(f, true, true)));
  const sb = good(subBases), b = [...good(bases), ...good(bUs), ...good(bMea), ...good(bEu), ...good(bAs), ...good(bRu), ...good(bCn)].map(x => ({...x})), SAME = {'us-kitsap-bangor': 'us-kitsap', 'us-guam': 'us-naval-base-guam'};
  // One marker per place: a submarine port within about 6 km of a listed naval base adds its note to that base.
  for (const s of sb) {
    const hit = b.find(x => x.id === s.id || x.id === SAME[s.id]) || b.find(x => Math.hypot(x.lat - s.lat, (x.lon - s.lon) * Math.cos(s.lat * Math.PI / 180)) < 0.055 && x.type !== 'air');
    if (hit) hit.boats = s.boats; else b.push({...s, operator: s.country, type: 'naval', note: ''});
  }
  // The airport list repeats some bases already described by hand.
  const close = (p, q) => Math.hypot(p.lat - q.lat, (p.lon - q.lon) * Math.cos(p.lat * Math.PI / 180)) < 0.018;
  db.bases = b.filter(x => !x.id.startsWith('oa-') || !b.some(y => !y.id.startsWith('oa-') && close(x, y))).map(x => ({...x, isBase: true, nat: x.operator}));
  reindex();
}
let signalEvents = [];
export function reindex() {
  db.allEvents = [...db.events, ...db.more, ...signalEvents].sort((a, b) => b.t - a.t);
  db.byId = new Map([...db.extra, ...db.sites, ...db.bases, ...db.allEvents, ...db.buildups.map(b => ({...b, isBuildup: true})), ...db.conflicts.map(c => ({...c, isConflict: true})), ...db.assets].map(x => [x.id, x]));
}
// Aircraft positions go to a small file on GitHub as soon as they are read, a minute or more before the page's own data is published, and once more between two recordings.
// GitHub allows 60 of these requests an hour without an account, so the file is asked for every 75 seconds at most.
const BETWEEN = 'https://api.github.com/repos/Stinkychz/military-tracker/contents/aircraft.json?ref=live';
let published = null, between = null, askAt = 0;
/** The published recording with its aircraft replaced by a newer reading, if there is one. Ships stay as they are. */
export function freshest(live, b) {
  if (!live || !(b?.generated > live.generated) || !b.assets) return live;
  return {...live, generated: b.generated, assets: {...Object.fromEntries(Object.entries(live.assets || {}).filter(([id]) => !id.startsWith('ac-'))), ...b.assets}};
}
export async function loadBetween(now = Date.now()) {
  if (now < askAt) return; askAt = now + 75e3;
  try {
    const r = await fetch(BETWEEN, {headers: {accept: 'application/vnd.github.raw+json'}, signal: AbortSignal.timeout(15000)});
    if (!r.ok) { const reset = +r.headers.get('x-ratelimit-reset') * 1000; askAt = Math.max(now + 5 * 6e4, r.headers.get('x-ratelimit-remaining') === '0' ? reset : 0); return; }
    const b = await r.json(); if (b?.v === 1) { between = b; db.live = freshest(published, between); }
  } catch { askAt = now + 5 * 6e4; }
}
// Signal changes run to thousands a day, so they load only when that layer is on.
export async function loadLive(signals = false) {
  const [live, index] = await Promise.all([opt('live.json', true, true), opt('index.json', true, true)]);
  if (live) { published = live; db.live = freshest(published, between); }
  if (index) {
    db.index = index;
    const days = (index.days || []).slice(-30), ev = signals ? await Promise.all(days.slice(-7).map(d => opt(`events/${d}.json`, d === days.at(-1)))) : [];
    const WORD = {signal_lost: 'Signal lost', signal_returned: 'Signal returned', group_lost: 'Several signals lost together'};
    const WHY = {likely_landed: 'It was low and slowing, so it most likely landed.', likely_coverage: 'It was probably out of range of receivers.', cannot_tell: 'There is not enough to say why.', unexplained: 'No landing or coverage explanation fits. That does not show it was deliberate.'};
    signalEvents = ev.flatMap(x => good(x)).map(e => ({...e, signal: true, isEvent: true, hasTime: true, cls: 'signal', t: e.t * 1000, day: dayOf(e.t * 1000), asOf: dayOf(e.t * 1000), name: `${WORD[e.type] || 'Signal change'}: ${e.name || e.asset}`, title: `${WORD[e.type] || 'Signal change'}: ${e.name || e.asset}`, note: [WHY[e.reading], ...(e.evidence || [])].filter(Boolean).join(' '), quiet: e.reading !== 'unexplained'}));
    reindex();
  }
}
/** When positions were being recorded, for the strip under the timeline. One small file per day, so it waits until the map is up. */
export async function loadCoverage() {
  const kept = db.index?.coverage, days = (db.index?.days || []).slice(-30).filter(d => !kept || kept.includes(d));
  await Promise.all(days.map(async d => { if (d === days.at(-1) || !db.coverage.has(d)) { const c = await opt(`coverage/${d}.json`, true); db.coverage.set(d, c || []); db.missing.delete(`coverage/${d}.json`); } }));
}
const liveTime = () => { const g = db.live?.generated ?? db.live?.t ?? db.live?.start ?? db.index?.generated; return g ? (g > 1e12 ? g : g * 1000) : null; };
export function liveStatus(now) {
  const t = liveTime(), a = Object.values(db.live?.assets || {}).filter(x => x.kind !== 'ship');
  return {t, ok: !!t && now - t < 20 * 6e4, heard: a.length, placed: a.filter(x => last(x.p)).length};
}
// live.json holds one position; track files hold a list of them.
const last = p => !Array.isArray(p) || !p.length ? null : Array.isArray(p[0]) ? p.at(-1) : p;
const clean = n => /[A-Z1-9]/i.test(n || '') ? n.trim() : '';
const toMoving = (id, a, p, now) => ({id, live: true, name: clean(a.name) || a.reg || id.replace(/^ac-/, '').toUpperCase(), type: a.type || '', reg: a.reg, op: a.op, country: a.country, layer: a.kind === 'ship' ? 'ship' : 'aircraft', kind: a.kind === 'ship' ? 'surface' : 'aircraft', lat: p[1], lon: p[2], alt: p[3], kt: p[4], hdg: p[5], seen: p[0] * 1000, path: Array.isArray(a.p?.[0]) ? a.p : [], feed: a.feed, ref: a.ref, old: now - p[0] * 1000 > 30 * 6e4});

const hours = new Map();
function hourFile(ms) {
  const d = dayOf(ms), h = String(new Date(ms).getUTCHours()).padStart(2, '0'), k = `tracks/${d}/${h}.json`;
  if (!db.index?.days?.includes(d)) return Promise.resolve(null);
  if (!hours.has(k) || Date.now() - hours.get(k).at > 3e5) hours.set(k, {at: Date.now(), p: opt(k)});
  if (hours.size > 40) hours.delete(hours.keys().next().value);
  return hours.get(k).p;
}
/** A military aircraft that is heard but gives no position. The feed says which receiver hears it, and radio from a high aircraft carries about 450 km. */
export const NEAR_KM = 450;
export function heardNear(id, a, now) {
  if (a.kind === 'ship' || db.hold.has(id) || !Array.isArray(a.rough) || !a.country || !(a.type || clean(a.name) || a.reg)) return null;
  return {...toMoving(id, a, [a.asOf, ...a.rough, null, null, null], now), near: true, radiusKm: NEAR_KM};
}
/** Everything that had a recorded signal in the 20 minutes before t. These are the signals themselves; motion.js moves the markers on from them. */
export async function movingAt(t, isNow) {
  if (isNow) {
    const all = new Map(db.ships);
    for (const [id, a] of Object.entries(db.live?.assets || {})) { const p = last(a.p); if (p && !db.hold.has(id) && !(all.get(id)?.seen > p[0] * 1000)) all.set(id, toMoving(id, a, p, t)); else if (!p) { const n = heardNear(id, a, t); if (n) all.set(id, n); } }
    return db.air.size ? [...all.values()].map(x => withSignal(x, db.air.get(x.id))) : [...all.values()];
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
  shipList = list;
  db.ships = new Map(list.map(s => [s.id, shipMarker(s, now)]));
}
/** Newer aircraft signals read straight from AvioADSB. Kept in memory only, like the ships. */
export function setAir(list) { for (const s of list) db.air.set(s.id, s); }
/** One ship whose signal just came in over the live stream. */
export function moveShip(s, now) { if (!db.ships.has(s.id)) return; db.ships.set(s.id, shipMarker(s, now)); shipList = shipList.map(x => x.id === s.id ? s : x); }
const shipMarker = (s, now) => ({id: s.id, live: true, direct: true, name: s.name, type: {navy: 'Navy ship', support: 'Naval support ship', coastguard: 'Coast guard ship', government: 'Government ship', military: 'Ship that says it is military', doubtful: 'Ship with a doubtful identity'}[s.category] || 'Ship', basis: s.basis, country: s.country, layer: 'ship', kind: 'surface', lat: s.lat, lon: s.lon, kt: s.kt, hdg: s.hdg, cog: s.cog, lengthM: s.lengthM, seen: s.t * 1000, path: [], old: now - s.t * 1000 > 2 * 36e5, ...(shipNamed(s, db.shipRadio[s.mmsi]) || shipNamed(s, db.shipFound[s.mmsi]))});
let shipList = [];
/** The ship list names a live ship by its radio number. When the two disagree on the country, the number can't be trusted. */
export function shipNamed(s, r) {
  if (!r || (s.country && r.country && s.country !== r.country)) return null;
  return {name: r.sure === false ? `Probably ${r.name}` : r.name, broadcast: s.name, facts: r.facts, unsure: r.sure === false, hull: r.hull, type: r.type || 'Ship', op: r.op, country: r.country || s.country, homePort: r.homePort, article: r.article, ref: r.report, unit: r.id};
}
export async function loadShipNames() { const f = await opt('roster/ship-radio.json', true, true); if (f?.ships) { db.shipRadio = f.ships; if (shipList.length) setShips(shipList, Date.now()); } }
/** Names for ships that broadcast only "US GOV VESSEL" or the like. find comes from ships/names.mjs; the answer stays in memory. */
export async function nameHiddenShips(find) {
  const found = await find(shipList.filter(s => !shipNamed(s, db.shipRadio[s.mmsi])));
  db.shipFound = found; setShips(shipList, Date.now());
}
export const shipNameRows = async () => (await get('roster/ship-names.json', false, true)).ships;
export async function loadLastSeen() {
  const f = await opt('last-known.json', true, true); if (!f) return;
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
export const freshness = age => age <= 3 ? 1 : age <= 14 ? 0.85 : age <= 45 ? 0.62 : 0.42;
export function search(q, moving) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (s, y) => s.includes(y) || y.length > 4 && y.endsWith('s') && s.includes(y.slice(0, -1)); // "carriers" finds "carrier"
  const hit = x => { const s = `${x.name} ${x.title || ''} ${x.hull || ''} ${x.type || ''} ${x.place || ''} ${x.group || ''} ${x.reg || ''} ${x.broadcast || ''}`.toLowerCase(); return w.every(y => has(s, y)); };
  // Situations named by the search come first, then every ship or aircraft of the kind searched for ("carrier"), then anything with the
  // words in its own name, then events whose headline has them (so a struck bulk carrier comes after the carriers), then the rest.
  const kind = new RegExp(`(^|[^\\p{L}])${w.join(' ').replace(/s$/, '').replace(/[^\p{L}\p{N} ]/gu, '.')}s?$`, 'u');
  const rank = x => {
    if (w.length && !x.isEvent && !x.isBase && kind.test((x.type || '').toLowerCase())) return 1;
    const n = `${x.title || x.name} ${x.name || ''}`.toLowerCase(); return !w.every(y => has(n, y)) ? 4 : x.isBuildup || x.isConflict ? 0 : x.isEvent ? 3 : 2;
  };
  // One notice can be kept once for every place it bears on. In a list it reads as the same line again and again.
  const told = new Set(), again = x => { if (x.x !== 'clue') return false; const k = `${x.title || x.name}`; return told.has(k) || !told.add(k); };
  return [...db.assets, ...moving, ...db.lastSeen, ...[...db.buildups, ...db.conflicts].map(c => db.byId.get(c.id)), ...db.bases, ...db.extra, ...db.sites, ...db.allEvents].filter(hit).filter(x => !again(x)).map((x, i) => ({x, i, r: rank(x)})).sort((a, b) => a.r - b.r || a.i - b.i).map(o => o.x);
}
