// Airliners hired by the US military. Their flights use the call sign CMB and a number, which belongs to US Transportation Command.
// Read from adsb.lol's full daily archive (ODbL 1.0), because the live military feed leaves out aircraft with civil registrations.
const GAP = 3 * 3600, SPACING = 900;
export const CALL = /^CMB\d/;
/** Areas where arrivals are counted: [south, west, north, east]. */
export const AREAS = {
  iran: ['the Gulf and Middle East', [12, 34, 38, 62]], cuba: ['Florida and the Caribbean', [10, -88, 30.5, -60]],
  'nato-russia': ['eastern Europe', [42, 14, 61, 32]], taiwan: ['Japan, Korea, Guam and the Philippines', [5, 114, 46, 146]],
};
const inBox = ([s, w, n, e], p) => p[1] >= s && p[1] <= n && p[2] >= w && p[2] <= e;

/** The hired flights in one aircraft's day, from an adsb.lol trace: [{ call, hex, type, reg, op, p: [[t, lat, lon, feet or 'g']] }]. */
export function flights(j, start = -Infinity, end = Infinity) {
  const out = []; let call = '', cur = null, last = null;
  for (const r of j.trace || []) {
    const t = Math.round(j.timestamp + r[0]), [, lat, lon, alt] = r;
    if (r[8]?.flight) call = r[8].flight.trim();
    if (!CALL.test(call)) { cur = null; continue; }
    if (t < start || t >= end || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const p = [t, +lat.toFixed(2), +lon.toFixed(2), alt === 'ground' ? 'g' : Number.isFinite(alt) ? alt : null];
    if (!cur || cur.call !== call || t - last[0] > GAP) out.push(cur = { call, hex: j.icao, type: j.t || '', reg: j.r || '', op: j.ownOp || '', p: [p] });
    else if (p[0] - cur.p.at(-1)[0] >= SPACING || (p[3] === 'g') !== (cur.p.at(-1)[3] === 'g')) cur.p.push(p);
    else cur.tail = p;
    last = p;
  }
  return out.map(({ tail, ...f }) => (tail && tail[0] > f.p.at(-1)[0] ? { ...f, p: [...f.p, tail] } : f));
}
/** Which areas a flight was heard in. Receivers are few in the Middle East, so crossing into the area counts, not only landing. */
export const areasOf = (f) => Object.keys(AREAS).filter((a) => f.p.some((p) => inBox(AREAS[a][1], p)));
/** Aircraft per area for one day, each counted once. */
export function countDay(list) {
  const c = Object.fromEntries(Object.keys(AREAS).map((a) => [a, new Set()]));
  for (const f of list) for (const a of areasOf(f)) c[a].add(f.hex);
  return { all: new Set(list.map((f) => f.hex)).size, ...Object.fromEntries(Object.entries(c).map(([a, s]) => [a, s.size])) };
}

const DAY = 86400e3, WINDOW = 7;
/** Seven-day totals per area against the windows before them. days: { 'YYYY-MM-DD': counts }. */
export function compare(days) {
  const names = Object.keys(days).sort(); if (!names.length) return null;
  const until = names.at(-1), at = (d, i) => days[new Date(Date.parse(d) - i * DAY).toISOString().slice(0, 10)];
  const sum = (d, k) => { const got = Array.from({ length: WINDOW }, (_, i) => at(d, i)).filter(Boolean); return got.length >= 6 ? got.reduce((n, x) => n + x[k], 0) * WINDOW / got.length : null; };
  const areas = {};
  for (const k of ['all', ...Object.keys(AREAS)]) {
    const n = sum(until, k), cut = Date.parse(until) - WINDOW * DAY;
    const past = names.filter((d) => Date.parse(d) <= cut && Date.parse(d) > cut - 365 * DAY).map((d) => sum(d, k)).filter((x) => x != null).sort((a, b) => a - b);
    areas[k] = { last7: n == null ? null : Math.round(n), usual: past.length >= 60 ? Math.round(past[past.length >> 1]) : null, busy: past.length >= 60 ? Math.round(past[Math.ceil(past.length * 0.9) - 1]) : null, compared: past.length };
  }
  return { until, areas };
}
export function report(days, list, now) {
  const c = compare(days);
  if (!c) throw new Error('no archived days yet');
  return { v: 1, generated: new Date(now).toISOString(), ...c, areaNames: Object.fromEntries(Object.entries(AREAS).map(([k, [n]]) => [k, n])), source: 'adsb.lol daily archive, ODbL 1.0', url: 'https://www.adsb.lol/',
    about: 'Airliners flying under US Transportation Command call signs, which carry troops and cargo. Counted once per aircraft per day. Flights out of reach of volunteer receivers, which are few in the Middle East, are missed.',
    flights: list.filter((f) => Date.parse(c.until) + DAY - f.p[0][0] * 1000 < 14 * DAY).sort((a, b) => b.p[0][0] - a.p[0][0]) };
}
