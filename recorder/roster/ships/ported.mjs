// Puts every counted ship and submarine in one place each: at its home port, or in its country's number with no known port.
// A home port is where a ship belongs. It is never a sighting.

import { portArticle } from './homeports.mjs';

const NEAR_KM = 6;
const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111.2;
const add = (o, k, n) => { o[k] = (o[k] || 0) + n; };
const isPoint = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon);
const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] || '';
/** "Naval Station Newport in Newport, Rhode Island" and "Sitka, Alaska, U.S." without what repeats or dates them. */
const portName = (s, country) => (/^(?:Atlantic|Pacific)$/.test(s) && portArticle(country, s)) || s.replace(/\s*\(.*?\)/g, '').replace(/,?\s*U\.S\.$/, '').replace(/ in .*$/, '').trim();
/** One fleet or command, not a list of several. */
const oneFleet = (s) => /\b(?:fleet|flotilla)$/i.test(s) && !/,|\b(?:all|and|or)\b/i.test(s);
const fleetName = (s) => s.replace(/^presumably\s+/i, '').replace(/\bfleet$/, 'Fleet');

/** Submarines keep their port in one field; ships have the name and the position apart. */
const rows = (ships, subs) => [
  ...ships.units.map((u) => ({ id: u.id, name: u.name, hull: u.hull, kind: u.kind, country: u.country, status: u.status, port: u.homePort, at: u.home, fleet: u.fleet, asOf: u.asOf })),
  ...(subs?.units || []).map((u) => ({ id: u.id, name: u.name, hull: u.hull, kind: 'sub', country: u.country, status: u.status, port: u.homePort?.name, at: u.homePort, fleet: u.fleet, asOf: u.asOf })),
].filter((u) => u.country && u.status !== 'building');

/** { bases, countries } in the shape of roster/based.json. `centre` gives a point per country for the number that has no port. For each country, total = based + noBase. */
export function ported(ships, subs = null, centre = {}) {
  const bases = [], by = {};
  const land = (c) => (by[c] ||= { country: c, lat: centre[c]?.[0] ?? null, lon: centre[c]?.[1] ?? null, total: 0, based: 0, noBase: 0, kinds: {}, fleets: {} });
  const count = (c, kind, n, based) => { const r = land(c), k = (r.kinds[kind] ||= { total: 0, based: 0 }); r.total += n; k.total += n; if (based) { r.based += n; k.based += n; } else r.noBase += n; };
  const moor = (c, at, name, kind, n, asOf, unit) => {
    let b = bases.find((x) => x.country === c && km(x, at) <= NEAR_KM);
    if (!b) bases.push(b = { country: c, lat: at.lat, lon: at.lon, asOf: null, count: 0, kinds: {}, names: {}, units: [] });
    b.count += n; add(b.kinds, kind, n); if (name) add(b.names, portName(name, c), n);
    if (asOf && (!b.asOf || asOf < b.asOf)) b.asOf = asOf;
    if (unit) b.units.push(unit);
    count(c, kind, n, true);
  };
  for (const u of rows(ships, subs)) {
    if (isPoint(u.at)) { moor(u.country, u.at, u.port, u.kind, 1, u.asOf, { id: u.id, name: u.name, hull: u.hull || '', kind: u.kind }); continue; }
    count(u.country, u.kind, 1, false);
    const fleet = u.fleet || (oneFleet(u.port || '') ? u.port : ''); if (fleet) add(land(u.country).fleets, fleetName(fleet), 1);
  }
  for (const f of [...ships.fleets, ...(subs?.fleets || []).map((x) => ({ ...x, kind: 'sub' }))]) {
    if (!f.country || !(f.count > 0)) continue;
    let left = f.count;
    for (const h of f.homes || []) { const n = Math.min(left, h.count || 0); if (n > 0 && isPoint(h)) { moor(f.country, h, h.homePort, f.kind, n, f.asOf); left -= n; } }
    if (left) count(f.country, f.kind, left, false);
  }
  return {
    v: 1, generated: ships.generated,
    note: 'Where ships and submarines belong, not where they are. For each country, total = based + noBase.',
    bases: bases.map(({ names, ...b }) => ({ id: `port-${b.country}-${b.lat.toFixed(2)}-${b.lon.toFixed(2)}`, name: top(names) || 'Home port', ...b })).sort((a, b) => b.count - a.count),
    countries: Object.values(by).sort((a, b) => b.total - a.total),
  };
}
