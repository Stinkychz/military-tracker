// Where a military aircraft probably landed when its signal stopped in flight. Low aircraft drop out of receiver range long before touchdown,
// so the landing itself is often missed. Uses only positions already recorded: where it was heading, what is near, and where it and others like it land.
import { km } from '../lib/geo.mjs';
import { looksLanded } from '../lib/signals.mjs';

export const SILENT = 2 * 3600, SAME_KM = 25, AIR_PARTS = ['own', 'kin', 'near', 'ahead', 'far'];
const LOW_FT = 5000;
const isLow = (p) => (p[6] || '').includes('g') || (p[3] != null && p[3] < LOW_FT);
const usable = (p) => !/[or]/.test(p[6] || '');
const bearing = (a, b, c, d) => { const r = Math.PI / 180, y = Math.sin((d - b) * r) * Math.cos(c * r), x = Math.cos(a * r) * Math.sin(c * r) - Math.sin(a * r) * Math.cos(c * r) * Math.cos((d - b) * r); return Math.atan2(y, x) / r; };
const rate = (a, b) => (a && b[0] - a[0] <= 600 && a[3] != null && b[3] != null ? (b[3] - a[3]) / ((b[0] - a[0]) / 60) : null);

/** Times an aircraft was heard low at either end of a flight: it landed or took off about there. */
export function stops(pts) {
  const out = [], p = pts.filter(usable);
  p.forEach((q, i) => { if (isLow(q) && (!p[i - 1] || q[0] - p[i - 1][0] > 1800 || !p[i + 1] || p[i + 1][0] - q[0] > 1800)) out.push([q[0], q[1], q[2]]); });
  return out;
}
/** Silences that began in flight. next is the first position after it, null for one that is still going on. */
export function silences(pts, now) {
  const p = pts.filter(usable), out = [];
  p.forEach((u, i) => {
    const v = p[i + 1], t = v ? v[0] : now;
    if (t - u[0] < SILENT || looksLanded({ alt: u[3], kt: u[4], flag: u[6] || '' }, rate(p[i - 1], u))) return;
    out.push({ last: u, before: p[i - 1] || null, next: v || null });
  });
  return out;
}

/** Airfields to choose from: listed military ones, and places where recorded aircraft landed or took off. */
export class Fields {
  constructor(bases) { this.list = []; this.grid = new Map(); for (const b of bases) if (b.type === 'air' || /air (base|station)|airport|airfield|aerodrome|field\b/i.test(b.name)) this.at(b.lat, b.lon, b.name); }
  near(lat, lon, r = SAME_KM) {
    let best = null, d0 = r; const y = Math.floor(lat), x = Math.floor(lon);
    for (let i = -1; i <= 1; i++) for (let j = -2; j <= 2; j++) for (const f of this.grid.get(`${y + i},${x + j}`) || []) { const d = km(lat, lon, f.lat, f.lon); if (d < d0) { d0 = d; best = f; } }
    return best;
  }
  at(lat, lon, name = '') {
    const had = this.near(lat, lon, name ? 5 : 12);
    if (had) { had.name ||= name; return had; }
    const f = { lat, lon, name, n: 0, kin: new Map() }, k = `${Math.floor(lat)},${Math.floor(lon)}`;
    this.list.push(f); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(f);
    return f;
  }
}
export const kinOf = (a) => `${a.country || ''}|${a.type || ''}`;

/** Chances over the fields for one silence. own: Map field -> times used by this aircraft before. */
export function airParts(s, fields, own, kin, maxHours = 6) {
  const [, lat, lon, alt, kt, hdg] = s.last, speed = Math.max(150, kt || 300) * 1.852, max = Math.min(9000, speed * maxHours), out = Object.fromEntries(AIR_PARTS.map((k) => [k, new Map()]));
  const glide = 60 + (alt || 10000) / 1000 * 8; // a normal descent covers about this many km
  for (const f of fields.list) {
    if (Math.abs(f.lat - lat) * 111 > max) continue;
    const d = km(lat, lon, f.lat, f.lon); if (d > max) continue;
    const off = hdg == null || d < 25 ? 40 : Math.abs((bearing(lat, lon, f.lat, f.lon) - hdg + 540) % 360 - 180), aim = Math.exp(-((off / 45) ** 2) / 2), busy = 0.3 + f.n;
    if (own.has(f)) out.own.set(f, own.get(f) * (0.15 + aim) * Math.exp(-d / 2500));
    const k = f.kin.get(kin); if (k) out.kin.set(f, k * (0.05 + aim) * Math.exp(-d / 700));
    out.near.set(f, busy * Math.exp(-((d / 45) ** 2) / 2));
    out.ahead.set(f, busy * aim * Math.exp(-d / (2 * glide)));
    out.far.set(f, busy * (0.1 + aim) * Math.exp(-d / 1200));
  }
  for (const k of AIR_PARTS) { let sum = 0; for (const v of out[k].values()) sum += v; if (sum < 1e-9) out[k] = null; else for (const [f, v] of out[k]) out[k].set(f, v / sum); }
  return out;
}
export function airMix(P, w) {
  const out = new Map(); let s = 0; for (const k of AIR_PARTS) if (P[k]) s += w[k];
  for (const k of AIR_PARTS) if (P[k]) for (const [f, v] of P[k]) out.set(f, (out.get(f) || 0) + v * w[k] / s);
  return [...out].sort((a, b) => b[1] - a[1]);
}
/** Goes through recorded aircraft in time order, so every estimate uses only what was known by then. each(silence, aircraft, parts, fields). */
export function replay(aircraft, bases, now, each) {
  const fields = new Fields(bases), own = new Map(), todo = [];
  for (const [id, a] of aircraft) { for (const s of stops(a.p)) todo.push([s[0], 'stop', id, a, s]); for (const s of silences(a.p, now)) todo.push([(s.next ? s.next[0] - 1 : now), 'gap', id, a, s]); }
  todo.sort((x, y) => x[0] - y[0]);
  for (const [, what, id, a, s] of todo) {
    const mine = own.get(id) || own.set(id, new Map()).get(id), kin = kinOf(a);
    if (what === 'stop') { const f = fields.at(s[1], s[2]); f.n++; f.kin.set(kin, (f.kin.get(kin) || 0) + 1); mine.set(f, (mine.get(f) || 0) + 1); }
    else each(s, id, a, airParts(s, fields, mine, kin), fields);
  }
}
/** Weights for the parts, learned the same way as for ships. cases: [{q: {part: chance given to the truth, or null}}] */
export function airWeigh(cases) {
  let w = Object.fromEntries(AIR_PARTS.map((k) => [k, 1 / AIR_PARTS.length]));
  for (let r = 0; r < 80; r++) {
    const n = Object.fromEntries(AIR_PARTS.map((k) => [k, 1]));
    for (const { q } of cases) { let s = 0; for (const k of AIR_PARTS) s += w[k] * ((q[k] || 0) + 1e-6); for (const k of AIR_PARTS) n[k] += w[k] * ((q[k] || 0) + 1e-6) / s; }
    const t = Object.values(n).reduce((a, b) => a + b, 0); w = Object.fromEntries(AIR_PARTS.map((k) => [k, n[k] / t]));
  }
  return w;
}
