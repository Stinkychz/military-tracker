#!/usr/bin/env node
// Adds each ship's last publicly known place to the ship list: hand-checked reports, US Navy and Japanese releases, and radio signals.
// Never a guess: a ship nobody has publicly placed keeps last: null, and a home port is not a sighting.
// Usage: node recorder/roster/ships/place.mjs --roster _roster --live _live --static data --state _live/state/ship-places.json
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { km, validPos } from '../../lib/geo.mjs';
import { listDays, readJson, writeJson } from '../../lib/store.mjs';
import { bare, coverage, slug } from './build.mjs';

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
export function sightings(units, { checked = [], us = [], japan = [], signals = [] }) {
  const find = finder(units), out = [];
  const put = (u, last, hand = false) => { if (u && validPos(last.lat, last.lon) && Number.isFinite(ms(last.t))) out.push({ id: u.id, checked: hand, last }); };
  for (const r of checked) {
    if (!SHIP_KINDS.includes(r.kind)) continue;
    const u = find.report(r.country, r.hull, r.name) || (r.hull && find.hull(r.country, r.hull, r.type)); if (!u) continue;
    u.reportId = r.id;
    for (const p of r.track || []) put(u, { t: p.date, lat: p.lat, lon: p.lon, radiusKm: p.radiusKm ?? null, place: p.place || '', status: null, how: 'report', source: r.source, url: p.url || r.url }, true);
    put(u, { t: r.asOf, lat: r.lat, lon: r.lon, radiusKm: r.radiusKm ?? null, place: r.place || '', status: r.status || null, how: 'report', source: r.source, url: r.url }, true);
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
  for (const a of signals) {
    const u = find.signal(a.id.slice(3), a); if (!u) continue;
    if (!u.mmsi) { u.mmsi = a.id.slice(3); u.mmsiFrom = 'signal'; }
    put(u, { t: a.p[0], lat: a.p[1], lon: a.p[2], radiusKm: null, place: '', status: a.p[4] == null ? null : a.p[4] < 0.5 ? 'stopped' : 'underway', how: 'signal', source: FEEDS[a.feed]?.[0] || a.feed || 'AIS', url: FEEDS[a.feed]?.[1] || '' });
  }
  return out;
}
const FEEDS = { digitraffic: ['Fintraffic / digitraffic.fi, CC BY 4.0', 'https://www.digitraffic.fi/en/'], openwaters: ['Open Waters AIS volunteer receivers and Norwegian Coastal Administration', 'https://openwaters.io/ais/'] };

/** Sets `last` on every unit from new sightings and what earlier runs kept, and returns what to keep for next time. */
export function place(roster, sources, kept = {}, now = Date.now()) {
  const best = new Map(), keep = {}, known = new Set(roster.units.map((u) => u.id));
  const offer = (id, last, hand) => { const t = ms(last.t); if (!known.has(id) || !(t <= now + DAY)) return; const b = best.get(id); if (!b || t > ms(b.last.t) || (t === ms(b.last.t) && hand)) best.set(id, { last, hand }); };
  for (const [id, last] of Object.entries(kept)) offer(id, last, false);
  for (const s of sightings(roster.units, sources)) offer(s.id, s.last, s.checked);
  for (const u of roster.units) { const b = best.get(u.id); u.last = b?.last || null; if (b && !b.hand) keep[u.id] = b.last; } // a checked report is reread each time, so a correction sticks
  roster.coverage = coverage(roster.units, roster.fleets, now); roster.placed = new Date(now).toISOString();
  return keep;
}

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
    const keep = place(roster, {
      checked: ['reported.json', 'reported-europe.json', 'reported-mea.json'].flatMap(list),
      us: readJson(path.join(live, 'us/reports.json'), {}).reports, japan: readJson(path.join(live, 'asia/latest.json'), {}).japan, signals: newestSignals(live),
    }, readJson(arg('state'), {}));
    writeJson(file, roster); if (arg('state')) writeJson(arg('state'), keep);
    console.log(`${roster.units.filter((u) => u.last).length} of ${roster.units.length} ships have a last known place`);
  }
}
