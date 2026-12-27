// The layers beyond ships, aircraft and conflicts: nuclear sites, the front in Ukraine, announced areas, clues, sightings, patrols, exercises.
// Each file loads on its own, so one that is missing or broken only empties its own layer.
import {view as estimates} from '../estimates/estimates-layer.mjs';
import {db, opt, good, reindex} from './data.js';
import {circle, country, dayMs, dayOf, DAY} from './util.js';
/** The US and the UK can both give advice on one place, so a taken id gets a number. Two items with one id would open as the same item. */
export function clueId(c, i, used) { const id = 'clue-' + (c.id || `${c.kind}-${c.situation || ''}-${c.place || i}`); let own = id; for (let n = 2; used.has(own); n++) own = `${id}-${n}`; used.add(own); return own; }
export const X = {abroad: [], homes: [], natl: [], based: null, homeFile: null, armies: [], armyFile: null, est: [], estView: null, nuke: [], missile: [], gaps: [], forces: [], front: null, control: null, units: [], firing: [], clue: [], other: [], planned: [], sight: [], senkaku: [], taiwan: [], patrol: [], exercise: [], anomaly: null, accounted: null, troops: null, sites: [], losses: null, confirmed: null, credits: {}, photos: null};

export const num = n => Math.round(n).toLocaleString('en');
/** "100–150", "about 200" or "at least 480", as the file's own rules ask. A range nobody published says "roughly", so it can't pass for one. */
export function warheadText(w) {
  if (!w || !Number.isFinite(w.low)) return null;
  if (w.high === 0) return '0';
  if (w.basis === 'modelled') return w.high == null ? `at least roughly ${num(w.low)}` : `roughly ${num(w.low)}${w.high === w.low ? '' : `–${num(w.high)}`}`;
  return w.high == null ? `at least ${num(w.low)}` : w.low === w.high ? `about ${num(w.low)}` : `${num(w.low)}–${num(w.high)}`;
}
const near = (a, b, km) => Math.hypot(a.lat - b.lat, ((a.lon - b.lon + 540) % 360 - 180) * Math.cos(a.lat * Math.PI / 180)) * 111.2 < km;
const placed = x => Number.isFinite(x.lat) && Number.isFinite(x.lon);
const join = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
const FLEET = {CN: 'Chinese', RU: 'Russian', KP: 'North Korean'};

function joinNuclear(sites, forces) {
  X.forces = good(forces).sort((a, b) => b.total - a.total);
  X.nuke = good(sites).filter(placed).map(s => ({...s, x: 'nuke', plain: s.kind === 'missile-base' && !s.warheads, count: warheadText(s.warheads)}));
}
/** Launchers that move, and bases known only by area, get a circle. Only a fixed site gets a marker. */
function readMissiles(sites) { X.missile = good(sites).filter(placed).map(s => ({...s, x: 'missile', ring: s.mobile || s.precision !== 'site'})); }
/** Nuclear sites that are also listed as bases share one marker, so each needs to know the other. Runs again whenever either file loads. */
export function linkBases() {
  for (const s of X.nuke) s.base = null;
  for (const b of db.bases) {
    b.nuke = X.nuke.filter(s => s.operator === b.operator && s.precision === 'site' && near(s, b, 6)).map(s => s.id);
    for (const id of b.nuke) { const s = X.nuke.find(n => n.id === id); s.base ||= b.id; }
  }
}
/** A circle or outline for one announced shape, as [lon, lat] rings. */
export function rings(shape) {
  if (shape.polygon?.length > 2) { const r = shape.polygon.map(([a, o]) => [o, a]); return [unwrap([...r, r[0]])]; }
  if (shape.centre) return [circle(shape.centre[1], shape.centre[0], shape.radiusKm || 10)];
  return [];
}
// A ring that crosses the date line must keep counting past 180, or it is drawn right around the globe.
const unwrap = r => r.map((p, i, a) => { if (i) { while (p[0] - a[i - 1][0] > 180) p[0] -= 360; while (p[0] - a[i - 1][0] < -180) p[0] += 360; } return p; });
const middle = list => { const p = list.flat(); return {lon: p.reduce((s, q) => s + q[0], 0) / p.length, lat: p.reduce((s, q) => s + q[1], 0) / p.length}; };
const WHAT = {military: 'Announced military firing', space: 'Announced rocket launch or debris area', hazard: 'Announced hazard at sea', mine: 'Sea mine reported', airspace: 'Airspace booked for the military'};

function readFiring(file, closures) {
  const nga = good(file?.areas).map(a => ({...a, x: 'firing', name: WHAT[a.kind] || WHAT.hazard, place: a.near || '', from: Date.parse(a.issued), until: Date.parse(a.expires), rings: (a.shapes || []).flatMap(rings), lines: (a.shapes || []).filter(s => s.line?.length > 1).map(s => unwrap(s.line.map(([p, q]) => [q, p])))}));
  const china = (closures || []).filter(c => c.status !== 'cancelled').map((c, i) => ({...c, id: `msa-${c.number || i}-${c.published}`, x: 'firing', name: c.kind === 'space' ? 'Announced rocket launch or debris area' : 'Announced Chinese military exercise area', place: `${c.office} waters, China`, title: undefined, text: c.title, from: dayMs(c.published), until: Math.max(...(c.windows || []).map(w => Date.parse(w.end)), c.to ? dayMs(c.to) + 16 * 36e5 : 0), rings: (c.areas || []).flatMap(a => a.points?.length > 2 ? rings({polygon: a.points}) : a.points?.length ? rings({centre: a.points[0], radiusKm: a.radiusKm}) : []), lines: [], source: 'China Maritime Safety Administration'}));
  return [...nga, ...china].filter(a => (a.rings.length || a.lines.length) && a.until > 0).map(a => ({...a, ...middle([...a.rings, ...a.lines])}));
}
function readSightings(a) {
  return (a?.japan || []).filter(r => r.kind === 'ships').flatMap(r => {
    const who = FLEET[r.country] || 'Foreign', spots = (r.sightings || []).filter(placed).length ? r.sightings.filter(placed) : r.strait ? [{...r.strait, at: null, strait: true, heading: r.heading, ships: null}] : [];
    return spots.map((s, i) => ({id: `${r.id}-${i}`, x: 'sight', name: `${who} ${(s.ships?.length || r.what?.length || 2) === 1 ? 'warship' : 'warships'}`, country: r.country, kind: 'surface', lat: s.lat, lon: s.lon, radiusKm: s.radiusKm, strait: !!s.strait, place: s.strait ? s.place : s.from, heading: s.heading, ships: s.ships || (r.what || []).map(w => ({class: w})), presumed: r.presumed, joint: r.joint, day: (s.at || r.published).slice(0, 10), t: s.at ? Date.parse(s.at.length > 10 ? s.at : s.at + 'T12:00Z') : dayMs(r.published), hasTime: s.at?.length > 10, published: r.published, source: 'Japan Ministry of Defense, Joint Staff', url: r.url}));
  });
}
const ev = e => ({isEvent: true, conflictId: null, ...e, title: e.name, day: dayOf(e.t), asOf: dayOf(e.t)});
function readEvents({onUa, onRu, asia, us, ships}) {
  const out = [];
  for (const r of onUa?.reports || []) {
    const kinds = r.missiles || [], some = kinds.length > 0, count = kinds.every(m => m.count != null) ? kinds.reduce((n, m) => n + m.count, 0) : null;
    const from = side => join([...new Set((r.from || []).filter(f => f.launched === side).map(f => f.name))]);
    out.push(ev({id: 'raid-ua-' + r.published, cls: 'fight', t: Date.parse(r.published), hasTime: true, conflictId: 'ukraine', place: 'Ukraine', name: `Air attack on Ukraine: ${r.drones ?? 'unknown number of'} drones${some ? count ? ` and ${count} missiles` : ' and missiles' : ''}`,
      note: [`${r.dronesStopped ?? 'An unknown number'} of the drones were shot down or jammed.`, some ? `Missiles: ${join(kinds.map(m => `${m.count ?? ''} ${(m.types || []).join(' or ')}`.trim()))}.` : '', r.placesHit != null ? `Hits were recorded at ${r.placesHit} places.` : '', from('drones') ? `Drones came from around ${from('drones')}.` : '', from('missiles') ? `Missiles came from around ${from('missiles')}.` : '', 'The time is when Ukraine published the figures.'].filter(Boolean).join(' '), claimedBy: 'Ukraine', source: onUa.source, url: r.url}));
  }
  for (const r of onRu?.reports || []) out.push(ev({id: 'raid-ru-' + r.published, cls: 'fight', t: Date.parse(r.published), hasTime: true, conflictId: 'ukraine', place: 'Russia', name: `Air attack on Russia: ${r.dronesClaimedShotDown ?? 'unknown number of'} drones shot down`,
    note: [`Over ${join([...(r.over || []).map(o => o.name), ...(r.seas || [])]) || 'places not named'}.`, 'Russia does not say how many got through.', 'The time is when Russia published the figures.'].join(' '), claimedBy: 'Russia', source: onRu.source, url: r.url}));
  const full = new Set((asia?.missiles || []).filter(m => m.stage === 'details').map(m => m.published));
  const told = new Set(db.events.filter(e => /north korea/i.test(`${e.title} ${e.place}`) && /missile|launch/i.test(e.title)).map(e => e.day));
  for (const m of asia?.missiles || []) {
    if (m.stage !== 'details' && full.has(m.published)) continue;
    const t = m.launches?.[0]?.at ? Date.parse(m.launches[0].at) : dayMs(m.published) + DAY / 2; if (told.has(dayOf(t)) || told.has(m.published)) continue;
    out.push(ev({id: m.id, cls: 'fight', t, hasTime: !!m.launches?.length, conflictId: 'korea', name: `North Korea launched ${m.count ? `${m.atLeast ? 'at least ' : ''}${m.count} ${m.count === 1 ? 'missile' : 'missiles'}` : 'a missile'}`, place: m.area?.place || 'North Korea', lat: m.area?.lat, lon: m.area?.lon, radiusKm: m.area?.radiusKm, precision: 'area', note: (m.launches || []).map(l => `Flew about ${num(l.rangeKm)} km, up to ${num(l.apogeeKm)} km high.`).join(' ') || 'First alert only. No details were published.', source: 'Japan Ministry of Defense', url: m.url}));
  }
  const KIND = {strike: 'fight'};
  for (const r of us?.reports || []) out.push(ev({...r, id: 'rep-' + r.id, name: r.title, cls: KIND[r.kind] || 'move', t: dayMs(r.date) + DAY / 2, auto: true, credit: r.source, creditUrl: r.url, radiusKm: r.radiusKm && Math.max(r.radiusKm, r.ships?.length ? 0 : 60), precision: 'area', note: [r.units?.length ? `Units named: ${r.units.join(', ')}.` : '', r.ships?.length ? `Ships named: ${r.ships.map(s => `${s.name} (${s.hull})`).join(', ')}.` : '', r.dateMeans === 'published' ? 'The date is when the story was published.' : ''].filter(Boolean).join(' ')}));
  for (const r of ships?.reports || []) if (r.id && r.date) out.push(ev({...r, id: 'rep-' + r.id, name: r.what || r.title, cls: 'fight', t: dayMs(r.date) + DAY / 2, auto: true, credit: r.source, creditUrl: r.url, precision: 'area', note: r.dateExact === false ? 'The story gave no day, so its publication date is used.' : ''}));
  return out;
}
export async function loadExtra() {
  const f = (...n) => Promise.all(n.map(p => opt(p, true, true)));
  const [[sites, forces, missiles, gaps], [front, control, units, onUa, onRu, losses, confirmed], [asia, firing, patrols, ex], [sens, off, sensStatus, prep], [us, ships], [acc, anom]] = await Promise.all([
    f('nuclear-sites.json', 'nuclear-forces.json', 'missile-sites.json', 'missile-gaps.json'), f('europe/front.json', 'europe/control.json', 'europe/russian-units.json', 'europe/strikes-on-ukraine.json', 'europe/strikes-on-russia.json', 'europe/losses.json', 'europe/confirmed.json'),
    f('asia/latest.json', 'firing-areas.json', 'patrols.json', 'exercises.json'), f('sensor-signals.json', 'official-signals.json', 'sensor-status.json', 'preparation-signals.json'), f('us/reports.json', 'ship-reports.json'), f('accounted.json', 'anomalies.json')]);
  // One malformed file must not stop the ones after it.
  const step = (name, fn) => { try { fn(); } catch (e) { console.error(name, e); db.missing.add(name); } };
  step('nuclear-sites.json', () => joinNuclear(sites, forces));
  step('missile-sites.json', () => { readMissiles(missiles); X.gaps = good(gaps); });
  step('europe/front.json', () => {
    X.front = front?.reports?.length ? front : null; X.losses = losses; X.confirmed = confirmed; X.control = control?.areas ? control : null;
    X.units = (units?.reports || []).filter(placed).map((u, i) => ({...u, id: `ru-unit-${i}`, x: 'runit', name: u.unit, radiusKm: Math.max(60, u.radiusKm || 0), source: units.source, note: units.note, t: dayMs(u.reported)}));
  });
  step('firing-areas.json', () => X.firing = readFiring(firing, asia?.closures));
  step('asia/latest.json', () => { X.sight = readSightings(asia); X.senkaku = asia?.senkaku || []; X.taiwan = asia?.taiwan || []; X.credits.asia = asia?.credits || []; });
  step('patrols.json', () => X.patrol = good(patrols?.patrols).filter(placed).map(p => ({...p, x: 'patrol', name: 'Patrol aircraft searched or trained here', note: patrols.note, t: Date.parse(p.start), source: p.source || patrols.source, url: p.url || patrols.url})));
  step('exercises.json', () => X.exercise = good(ex).map(e => ({...e, x: 'exercise'})));
  step('sensor-signals.json', () => {
    const used = new Set();
    const all = [...(Array.isArray(sens) ? sens : sens?.signals || []), ...(Array.isArray(off) ? off : off?.signals || []), ...(Array.isArray(prep) ? prep : [])].map((c, i) => ({...c, id: clueId(c, i, used), x: 'clue', name: c.label, t: Date.parse(c.time)}));
    X.clue = all.filter(c => c.supports === true); X.planned = all.filter(c => c.kind === 'launch').sort((a, b) => a.t - b.t); X.other = all.filter(c => c.supports !== true && c.kind !== 'launch'); X.sensStatus = sensStatus;
  });
  step('anomalies.json', () => { X.anomaly = anom ? {...anom, items: good(anom.items).map(a => ({...a, x: 'anomaly', name: a.title}))} : null; X.accounted = acc; });
  step('europe/strikes-on-ukraine.json', () => db.more = readEvents({onUa, onRu, asia, us, ships}));
  finish();
}
export function finish() { linkBases(); db.extra = [...X.homes, ...X.natl, ...X.armies, ...X.abroad, ...X.nuke, ...X.missile, ...X.units, ...X.firing, ...X.clue, ...X.other, ...X.planned, ...X.sight, ...X.patrol, ...X.exercise, ...(X.anomaly?.items || []), ...sectors()]; reindex(); }
const sectors = () => (X.front?.reports[0]?.sectors || []).map(s => ({...s, x: 'front', id: 'front-' + s.id, sector: true}));

export async function loadTroops() {
  const [t, a] = await Promise.all([opt('us/troops.json', true, true), opt('ground/abroad.json', true, true)]);
  if (t?.countries) X.troops = {...t, countries: t.countries.map(c => ({...c, id: 'troops-' + c.country, x: 'troops', nat: 'US', operator: 'US', place: c.name})).sort((a, b) => b.activeDuty - a.activeDuty)};
  X.abroad = othersAbroad(a); return X.troops;
}
/** Troops other countries have abroad. UN missions are on the map already, and the US has a fuller list of its own. */
export const othersAbroad = a => (a?.deployments || []).filter(d => d.country !== 'US' && !d.alsoIn && placed(d) && d.n > 0).map(d => ({...d, id: `troops-${d.country}-${d.where}-${d.mission}`, x: 'troops', nat: d.country, operator: d.country, name: `${country(d.country)} in ${country(d.where)}`, activeDuty: d.n})).sort((p, q) => q.n - p.n);
export async function loadSites() {
  if (X.sites.length) return; const f = await opt('us/installations.json', true, true);
  X.sites = good(f?.sites).filter(placed).filter(s => !db.bases.some(b => near(s, b, 5))).map(s => ({...s, x: 'site', isBase: true, nat: 'US', operator: 'US', country: 'US', type: {Army: 'army', Navy: 'naval', 'Marine Corps': 'army', 'Air Force': 'air'}[s.service], place: s.state, note: [`${s.service} site in ${s.state}.`, s.status && s.status !== 'active' ? `Listed as ${s.status}.` : '', f.note].filter(Boolean).join(' '), source: f.source, url: f.url}));
  db.sites = X.sites; reindex();
}
/** Where units that nobody has reported lately probably are. A big file, so it loads after everything else and only once it is wanted. */
export async function loadLikely() {
  const d = await opt('estimates.json', true, true); if (!Array.isArray(d?.items)) return; const v = X.estView = estimates(d);
  const same = sameUnit(db.assets);
  X.est = good(v.data.items).filter(placed).map(i => ({...i, x: 'est', id: 'est-' + same(i), unit: same(i), listId: i.id, air: i.kind === 'air', source: i.from?.source, url: i.from?.url}));
}
/** Estimates use the ship lists' ids and hand-checked reports have their own, so the two are matched by country and hull number. A number several ships share matches none. */
export function sameUnit(assets) {
  const key = (c, h) => /\d/.test(h || '') ? `${c}|${h.toUpperCase().replace(/[^A-Z0-9]/g, '')}` : '', by = new Map(), ids = new Set(assets.map(a => a.id));
  for (const a of assets) if (['carrier', 'sub', 'ship'].includes(a.layer)) { const k = key(a.country, a.hull); if (k) by.set(k, by.has(k) ? null : a.id); }
  return i => ids.has(i.id) || i.kind === 'air' ? i.id : by.get(key(i.country, i.hull)) || i.id;
}
/** Leaves out units that are heard live, and ones whose dated marker already stands inside the estimated area. */
export function likelyNow(list, moving, assets) {
  const live = new Set(moving.flatMap(m => [m.id, m.ref, m.unit]).filter(Boolean)), at = new Map(assets.map(a => [a.id, a]));
  return list.filter(e => { const a = at.get(e.unit); return !live.has(e.unit) && !live.has(e.listId) && !(a && placed(a) && a.fix?.precision !== 'area' && e.radiusKm <= 100 && near(a, e, e.radiusKm)); });
}
/** Every counted aircraft and ship where it belongs, and one number per country for those whose base or port nobody names. They deploy, so this never says where they are. Without those files, the squadron list still marks the bases. */
let homing = null;
export const loadHomes = () => homing ||= (async () => {
  const [air, sea] = await Promise.all(['based', 'ported'].map(f => opt(`roster/${f}.json`, true, true)));
  if (Array.isArray(air?.bases)) { X.based = {air, sea: Array.isArray(sea?.bases) ? sea : null}; Object.assign(X, readBased(X.based)); finish(); return; }
  const f = await opt('roster/squadrons.json', true, true); if (!Array.isArray(f?.units)) { homing = null; return; }
  X.homeFile = f; X.homes = groupHomes(f); finish();
})();
/** Both files have the same shape. `kind` says what a home holds; a country's number adds the two up. */
export function readBased(files) {
  const homes = [], by = new Map();
  for (const kind of ['air', 'sea']) {
    const f = files[kind]; if (!f) continue;
    for (const h of good(f.bases)) if (placed(h) && h.count > 0) homes.push({...h, id: `home-${h.id}`, x: 'home', holds: kind, operator: h.country, n: Math.round(h.count), units: h.units || []});
    for (const c of f.countries || []) if (c.country && c.total > 0) {
      const o = by.get(c.country) || {id: 'natl-' + c.country, x: 'natl', name: `${country(c.country)}, home not known`, country: c.country, operator: c.country, n: 0};
      if (!placed(o) && placed(c)) Object.assign(o, {lat: c.lat, lon: c.lon}); o[kind] = c; o.n += Math.round(c.noBase || 0); by.set(c.country, o);
    }
  }
  return {homes, natl: [...by.values()].filter(c => c.n && placed(c))};
}
export function groupHomes(f, kind = '') {
  const at = new Map();
  for (const u of f.units) {
    const h = u.homeBase || (u.home && {name: u.home, lat: u.lat, lon: u.lon, radiusKm: u.radiusKm}); if (!h || !placed(h)) continue;
    const key = `${kind}${u.country}-${h.lat.toFixed(2)}-${h.lon.toFixed(2)}`, src = f.sources?.[u.source];
    if (!at.has(key)) at.set(key, {id: 'home-' + key, x: 'home', name: h.name, country: u.country, operator: u.country, lat: h.lat, lon: h.lon, radiusKm: h.radiusKm, army: !!kind, units: [], source: src && `Wikipedia, ${src.title}`, url: src?.url, asOf: src?.asOf || null});
    at.get(key).units.push(u);
  }
  return [...at.values()];
}
/** Ground units by home base. Ukraine's are left off the map on purpose while its bases are under attack, as with its missile units. */
export const HELD = ['UA'];
/** Only a unit's own base or town counts as its home. For the rest just a region or the parent formation's home is known, so a marker would mislead. */
export const ownHome = u => ['base', 'town'].includes(u.precision) && Number.isFinite(u.lat);
export async function loadArmies() {
  if (X.armyFile) return X.armyFile; const f = await opt('ground/units.json', true, true); if (!Array.isArray(f?.units)) return null;
  X.armyFile = f; X.armies = groupHomes({units: f.units.filter(u => ownHome(u) && !HELD.includes(u.country))}, 'army-'); finish(); return f;
}
export async function loadPhotos() { X.photos ||= opt('sensor-photos.json', true).then(p => { if (!p?.items) X.photos = null; return p; }); return X.photos; }

/** Everything in these layers that applied at time t. Days old enough to mislead are left out, never carried forward. */
export function extraAt(t, now = Date.now()) {
  const recent = now - t < 7 * DAY, day = dayOf(t), report = X.front?.reports.find(r => Date.parse(r.published) <= t + 6e4);
  const fresh = report && t - Date.parse(report.published) < 4 * DAY;
  return {
    nuke: X.nuke, missile: X.missile, sight: X.sight.filter(s => s.t <= t && t - s.t < 7 * DAY), patrol: X.patrol.filter(p => p.t <= t && t - p.t < 7 * DAY),
    firing: X.firing.filter(a => a.from <= t && a.until > t), clue: recent ? X.clue.filter(c => placed(c) && t >= c.t - DAY && t - c.t < 2 * DAY) : [],
    exercise: X.exercise.filter(e => e.start && e.end && e.start <= day && e.end >= day), anomaly: recent ? X.anomaly?.items.filter(placed) || [] : [],
    sectors: fresh ? report.sectors.map(s => ({...s, x: 'front', id: 'front-' + s.id, sector: true, published: report.published})) : [], control: recent ? X.control : null, units: recent ? X.units.filter(u => t - u.t < 14 * DAY) : [],
  };
}
