#!/usr/bin/env node
// Adds each ship's last publicly known place to the ship list: hand-checked reports, US Navy and Japanese releases, and radio signals.
// Never a guess: a ship nobody has publicly placed keeps last: null, and a home port is not a sighting.
// Usage: node recorder/roster/ships/place.mjs --roster _roster --live _live --static data --state _live/state/ship-places.json [--visits <file>] [--news <file>]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { km, validPos } from '../../lib/geo.mjs';
import { listDays, readJson, writeJson } from '../../lib/store.mjs';
import { bare, slug } from './names.mjs';
import { coverage } from './build.mjs';
import { SEAS, latOf, lonOf } from '../../estimates/sea.mjs';
import { C5F, seaCells } from '../../estimates/sightings.mjs';

const DAY = 86400e3;
const hullKey = (h) => slug(h || '').replace(/-/g, '').replace(/^([a-z]*)0+(?=\d)/, '$1');
const ms = (t) => (typeof t === 'number' ? t * 1000 : Date.parse(t));
const SHIP_KINDS = ['carrier', 'amphib', 'surface', 'support', 'ship', 'mine', 'patrol'];
/** Class words two lists share: "Luyang III-class (Type 052D) destroyer" and "Type 052D destroyer". */
const sameClass = (a, b) => {
  const words = (s) => new Set([...(s || '').matchAll(/type \d+\w*|project \d+\w*|\b\p{Lu}[\p{L}]{3,}\b/giu)].map((m) => slug(m[0])).filter((w) => !/^(class|type|project|destroyer|frigate|corvette|ship|vessel|modernised|guided|missile|carrier|aircraft|landing|patrol|with|dock|tank|transport|support|intelligence|replenishment|cruiser)$/.test(w)));
  const x = words(a); return [...words(b)].some((w) => x.has(w));
};

export function finder(units) {
  const add = (m, k, u) => (m.get(k) || m.set(k, new Set()).get(k)).add(u), hull = new Map(), name = new Map(), mmsi = new Map();
  for (const u of units) {
    if (u.status === 'building') continue;
    if (/\d/.test(u.hull)) add(hull, `${u.country}|${hullKey(u.hull)}`, u);
    if (/\p{L}{3}/u.test(bare(u.name))) add(name, `${u.country}|${bare(u.name)}`, u);
    if (u.mmsi) mmsi.set(u.mmsi, u);
  }
  const all = (m, k) => [...(m.get(k) || [])];
  return {
    /** The one ship a report means, or null when more than one fits. */
    report(country, h, n) {
      const byName = n ? all(name, `${country}|${bare(n)}`) : [], byHull = /\d/.test(h || '') ? all(hull, `${country}|${hullKey(h)}`) : [];
      const both = byHull.filter((u) => byName.includes(u));
      if (both.length === 1) return both[0];
      if (byHull.length === 1 && /[a-z]/i.test(h)) return byHull[0]; // US hull numbers carry the type, so they are unique
      return !byHull.length && byName.length === 1 ? byName[0] : null;
    },
    hull(country, h, cls, strict) { const c = all(hull, `${country}|${hullKey(h)}`), k = c.filter((u) => sameClass(`${u.class} ${u.type} ${u.name}`, cls)); return k.length === 1 ? k[0] : c.length === 1 && !strict ? c[0] : null; },
    /** By radio number first. Failing that the broadcast name must be exactly one ship's name, or end in its lettered hull number. */
    signal(id, a) {
      if (mmsi.has(id)) return mmsi.get(id);
      if (!a.country || !a.name) return null;
      const n = all(name, `${a.country}|${bare(a.name)}`); if (n.length === 1 && !n[0].mmsi) return n[0];
      const h = a.name.match(/(?:^|WARSHIP |NAVY )([A-Z]{1,3}-?\d{2,4})$/)?.[1], c = h ? all(hull, `${a.country}|${hullKey(h)}`) : [];
      return c.length === 1 && !c[0].mmsi ? c[0] : null;
    },
  };
}

/** Everything that places a ship: [{ id, checked, last }]. */
export function sightings(units, { checked = [], us = [], japan = [], signals = [], seen = [], captions = [] }) {
  const find = finder(units), out = [], docked = new Map();
  const put = (u, last, hand = false) => { if (u && validPos(last.lat, last.lon) && Number.isFinite(ms(last.t))) out.push({ id: u.id, checked: hand, last }); };
  for (const r of checked) {
    if (!SHIP_KINDS.includes(r.kind)) continue;
    const u = find.report(r.country, r.hull, r.name) || (r.hull && find.hull(r.country, r.hull, r.type)); if (!u) continue;
    u.reportId = r.id;
    for (const p of r.track || []) put(u, { t: p.date, lat: p.lat, lon: p.lon, radiusKm: p.radiusKm ?? null, place: p.place || '', status: null, how: 'report', source: r.source, url: p.url || r.url }, true);
    put(u, { t: r.asOf, lat: r.lat, lon: r.lon, radiusKm: r.radiusKm ?? null, place: r.place || '', status: r.status || null, how: 'report', source: r.source, url: r.url }, true);
    if (r.status === 'maintenance' && validPos(r.lat, r.lon)) docked.set(u.id, r);
  }
  for (const r of us) if (r.lat != null && r.precision !== 'none' && ['arrived', 'departed'].includes(r.move)) for (const s of r.ships || []) {
    if (/^SS/.test(s.hull || '')) continue;
    const u = find.report('US', s.hull, s.name); if (!u) continue;
    // A release often carries the day it came out. A checked record of the same visit has the better date.
    if (out.some((o) => o.checked && o.id === u.id && km(o.last.lat, o.last.lon, r.lat, r.lon) < 50 && ms(r.date) >= ms(o.last.t) && ms(r.date) - ms(o.last.t) <= 7 * DAY)) continue;
    put(u, { t: r.date, lat: r.lat, lon: r.lon, radiusKm: r.radiusKm ?? null, place: r.place || '', status: r.move === 'arrived' ? 'port' : 'underway', how: 'report', source: r.source, url: r.url });
  }
  for (const r of japan) for (const p of r.sightings || []) for (const s of p.ships || []) {
    if (!s.hull) continue;
    const u = r.joint ? ['CN', 'RU'].map((c) => find.hull(c, s.hull, s.class, true)).filter(Boolean) : [find.hull(r.country, s.hull, s.class)];
    if (u.length === 1) put(u[0], { t: (p.at || r.published).slice(0, 10), lat: p.lat, lon: p.lon, radiusKm: p.radiusKm ?? null, place: p.from || '', status: 'underway', how: 'report', source: 'Japan Joint Staff', url: r.url });
  }
  for (const u of units) for (const s of u.seen || []) put(u, s);
  // China's numbers are given out once, and lists write the names in several ways (Taihu, Tai Lake).
  for (const { country, hull, name, ...s } of seen) put(find.report(country, hull, name) || (country === 'CN' && hull && find.hull(country, hull, name)), { ...s, how: s.how || 'report' });
  // US Navy photo captions: a port, or a whole sea. An area too vague to draw says nothing about where the ship was.
  for (const c of captions) {
    const u = c.wide ? null : find.report('US', c.id.replace(/^us-/, ''), c.name); if (!u) continue;
    const at = c.lat != null ? { lat: c.lat, lon: c.lon, radiusKm: c.port ? 8 : 100 } : seaArea(c.seas || []); if (!at) continue;
    // A caption names the nearest city. For a ship in a yard, that confirms the yard rather than moving the ship across the bay.
    const yard = c.port && docked.get(u.id);
    if (yard && c.t.slice(0, 10) >= yard.asOf && km(yard.lat, yard.lon, at.lat, at.lon) < 30) { put(u, { t: c.t.slice(0, 10), lat: yard.lat, lon: yard.lon, radiusKm: yard.radiusKm ?? null, place: yard.place || '', status: 'maintenance', how: 'report', source: `${c.source}, public domain`, url: c.url }); continue; }
    put(u, { t: c.t.slice(0, 10), ...at, place: c.place || '', status: c.port ? 'port' : 'underway', how: 'report', source: `${c.source}, public domain`, url: c.url });
  }
  for (const a of signals) {
    const u = find.signal(a.id.slice(3), a); if (!u) continue;
    if (!u.mmsi) { u.mmsi = a.id.slice(3); u.mmsiFrom = 'signal'; }
    put(u, { t: a.p[0], lat: a.p[1], lon: a.p[2], radiusKm: null, place: '', status: a.p[4] == null ? null : a.p[4] < 0.5 ? 'stopped' : 'underway', how: 'signal', source: FEEDS[a.feed]?.[0] || a.feed || 'AIS', url: FEEDS[a.feed]?.[1] || '' });
  }
  return out;
}
/** Middle of a named sea and the distance to its far edge. Several seas together only when they lie close. */
const areas = new Map();
export function seaArea(names) {
  const key = names.join('|'); if (areas.has(key)) return areas.get(key);
  // Captions from the Middle East name only the fleet's area. The circle takes in the Arabian Sea, both gulfs and most of the Red Sea.
  if (key === C5F.join('|')) { const at = { lat: 19, lon: 58.5, radiusKm: 2000 }; areas.set(key, at); return at; }
  const cells = names.every((n) => SEAS.includes(n)) ? seaCells(names) : []; let at = null;
  if (cells.length) {
    const pts = cells.map((c) => [latOf(c), lonOf(c)]), rad = Math.PI / 180, v = [0, 0, 0];
    for (const [la, lo] of pts) { const w = Math.cos(la * rad); v[0] += w * w * Math.cos(lo * rad); v[1] += w * w * Math.sin(lo * rad); v[2] += w * Math.sin(la * rad); }
    const lat = Math.atan2(v[2], Math.hypot(v[0], v[1])) / rad, lon = Math.atan2(v[1], v[0]) / rad;
    // The middle of a bent sea can fall on land, so the nearest sea point stands for it.
    const mid = pts.reduce((b, p) => { const d = km(lat, lon, ...p); return d < b[0] ? [d, p] : b; }, [Infinity, pts[0]])[1], r = Math.max(...pts.map((p) => km(...mid, ...p)));
    if (r <= 2500) at = { lat: +mid[0].toFixed(2), lon: +mid[1].toFixed(2), radiusKm: Math.round(r / 10) * 10 };
  }
  areas.set(key, at); return at;
}
const FEEDS = { digitraffic: ['Fintraffic / digitraffic.fi, CC BY 4.0', 'https://www.digitraffic.fi/en/'], openwaters: ['Open Waters AIS volunteer receivers and Norwegian Coastal Administration', 'https://openwaters.io/ais/'] };

/** "In the Atlantic" a day after "50 km off Miami" says less, not more. The exact place stays while the vague one surrounds it, for five days. A port gives way: a ship seen at sea has left it. */
export function sharper({ last }, reports) {
  // "Trained with the Southern fleet" says the ship is in use, not where. Any real place from the 30 days before says more.
  if (last.vague) return reports.filter(({ last: p }) => { const gap = ms(last.t) - ms(p.t); return !p.vague && gap >= 0 && gap <= 30 * DAY; }).sort((a, b) => ms(b.last.t) - ms(a.last.t))[0] || null;
  if (!(last.radiusKm > 300) || last.how === 'signal') return null;
  return reports.filter(({ last: p }) => { const gap = ms(last.t) - ms(p.t); return gap > 0 && gap <= 5 * DAY && p.how === 'report' && p.radiusKm > 0 && p.radiusKm <= last.radiusKm * 0.8 && !['port', 'maintenance'].includes(p.status) && km(p.lat, p.lon, last.lat, last.lon) <= last.radiusKm; })
    .sort((a, b) => ms(b.last.t) - ms(a.last.t) || a.last.radiusKm - b.last.radiusKm)[0] || null;
}
/** Sets `last` on every unit from new sightings and what earlier runs kept, and returns what to keep for next time. */
const HISTORY = 400 * DAY;
export function place(roster, sources, kept = {}, now = Date.now()) {
  const best = new Map(), keep = {}, known = new Set(roster.units.map((u) => u.id));
  const old = new Set(Object.values(kept)), offer = (id, last, hand) => { const t = ms(last.t); if (!known.has(id) || !(t <= now + DAY)) return; const b = best.get(id); if (!b || t > ms(b.last.t) || (t === ms(b.last.t) && (hand || old.has(b.last)))) best.set(id, { last, hand }); };
  // What an earlier run kept gives way to the same day read again, so a corrected place sticks.
  for (const [id, last] of Object.entries(kept)) offer(id, last, false);
  const all = sightings(roster.units, sources), byId = new Map(roster.units.map((u) => [u.id, u]));
  for (const s of all) offer(s.id, s.last, s.checked);
  for (const [id, b] of best) { const p = sharper(b, [...all.filter((s) => s.id === id), ...(kept[id] ? [{ last: kept[id], checked: false }] : [])]); if (p) best.set(id, { last: p.last, hand: p.checked }); }
  // Every dated written report, one a day for each ship, so others can see how ships move. Radio signals have their own tracks.
  const rows = new Map(); for (const [id, last] of Object.entries(kept)) all.push({ id, last, checked: false });
  for (const { id, last, checked } of all) {
    const u = byId.get(id), t = ms(last.t); if (!u || last.how === 'signal' || !(t <= now + DAY) || now - t > HISTORY) continue;
    const k = `${id}|${new Date(t).toISOString().slice(0, 10)}`, o = rows.get(k); if (o && (o.checked || !checked) && !((o.radiusKm ?? 50) > (last.radiusKm ?? 50) && o.checked === checked)) continue;
    rows.set(k, { country: u.country, hull: u.hull, name: u.name, class: u.class, id, ...last, checked });
  }
  roster.sightings = [...rows.values()].map(({ checked, ...s }) => s).sort((a, b) => ms(b.t) - ms(a.t) || (a.id < b.id ? -1 : 1));
  for (const u of roster.units) { const b = best.get(u.id); u.last = b?.last || null; if (b && !b.hand) keep[u.id] = b.last; } // a checked report is reread each time, so a correction sticks
  // A checked report is written once. When a later report comes in by itself, the map has to know, or it keeps showing the old one.
  for (const u of roster.units) { const b = best.get(u.id); delete u.newer; if (b && !b.hand && u.reportId && b.last.how === 'report') u.newer = true; }
  for (const u of roster.units) delete u.seen;
  roster.coverage = coverage(roster.units, roster.fleets, now); roster.placed = new Date(now).toISOString();
  return keep;
}

/** US ships with a checked report that no fleet list has yet, such as a carrier on trials. Their hull numbers are unique, so later reports of them can still be followed. */
export function unlisted(units, checked) {
  const have = new Set(units.filter((u) => u.country === 'US').map((u) => hullKey(u.hull)));
  return checked.filter((r) => r.country === 'US' && SHIP_KINDS.includes(r.kind) && /^[A-Z-]+\d+$/.test(r.hull || '') && !have.has(hullKey(r.hull))).map((r) => ({ id: `rep-${r.id}`, name: r.name, hull: r.hull, class: r.type, type: r.type, kind: r.kind, country: 'US', operator: '', status: 'active', homePort: '', mmsi: '', last: null }));
}
/** What the map draws: ships with a dated place that no checked report already shows, or that is newer than the checked report `reportId`. */
export const placedOnly = (roster) => ({ v: 1, generated: roster.placed, note: 'Last publicly known place of ships. Old places are not where a ship is now.', units: roster.units.filter((u) => u.last && (!u.reportId || u.newer) && u.status !== 'building').map(({ id, name, hull, class: c, kind, country, last, reportId }) => ({ id, name, hull, class: c, kind, country, last, ...(reportId ? { reportId } : {}) })) });
/** Which Wikipedia article is about which ship on the map, so the page can show its photo. */
export const articles = (roster) => ({ v: 1, generated: roster.placed, articles: Object.fromEntries(roster.units.filter((u) => u.article && (u.last || u.reportId)).flatMap((u) => [u.id, u.reportId].filter(Boolean).map((id) => [id, u.article]))) });
/** Newest storable signal of every ship recorded in the last days, from the hour files and the live file. */
export function newestSignals(live) {
  const seen = new Map(), take = (assets) => { for (const [id, a] of Object.entries(assets || {})) if (id.startsWith('ms-')) { const p = Array.isArray(a.p?.[0]) ? a.p.at(-1) : a.p; if (p && !(seen.get(id)?.p[0] >= p[0])) seen.set(id, { ...a, id, p }); } };
  for (const d of listDays(live)) for (let h = 0; h < 24; h++) take(readJson(path.join(live, 'tracks', d, String(h).padStart(2, '0') + '.json'), null)?.assets);
  take(readJson(path.join(live, 'live.json'), null)?.assets);
  return [...seen.values()];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
  const file = path.join(arg('roster'), 'ships.json'), roster = readJson(file, null), live = arg('live'), fixed = arg('static');
  if (!roster) console.log('No ship list yet');
  else {
    const list = (f) => [readJson(path.join(fixed, f), [])].flat();
    const checked = ['reported.json', 'reported-europe.json', 'reported-mea.json'].flatMap(list), listed = roster.units, more = unlisted(listed, checked);
    roster.units = [...listed, ...more];
    const keep = place(roster, {
      checked,
      us: readJson(path.join(live, 'us/reports.json'), {}).reports, japan: readJson(path.join(live, 'asia/latest.json'), {}).japan, signals: newestSignals(live),
      captions: readJson(path.join(live, 'us/ship-sightings.json'), {}).sightings, seen: [...readJson(new URL('./seen.json', import.meta.url).pathname, []), ...readJson(new URL('./earlier.json', import.meta.url).pathname, []), ...(readJson(arg('visits'), {}).sightings || []), ...(readJson(arg('news'), {}).sightings || []), ...(readJson(path.join(live, 'port-calls.json'), {}).sightings || []).filter((s) => !/^SS/.test(s.hull))],
    }, readJson(arg('state'), {}));
    writeJson(path.join(arg('roster'), 'ships-placed.json'), placedOnly(roster));
    // The ship list itself keeps to what the fleet lists hold.
    roster.units = listed; roster.coverage = coverage(listed, roster.fleets); writeJson(file, roster); writeJson(path.join(arg('roster'), 'ship-articles.json'), articles(roster)); if (arg('state')) writeJson(arg('state'), keep);
    console.log(`${roster.units.filter((u) => u.last).length} of ${roster.units.length} ships have a last known place`);
  }
}
