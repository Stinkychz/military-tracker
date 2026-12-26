// Where a ship probably is now, given where it was last seen. A mix of simple guesses ("still there", "back at a port it uses",
// "where its navy usually sails", "within so many km") whose weights were learned from past sightings in fit.mjs.
import { H, W, SEAS, STEP, around, areaOf, km, latOf, lonOf, sailing, seaAt } from './sea.mjs';
import { cellsOf, seaCells } from './sightings.mjs';

export const DAY = 86400e3;
export const PARTS = ['stay', 'own', 'home', 'ports', 'waters', 'near', 'mid', 'far', 'ahead', 'basin', 'any'];
/** How long since the last sighting, in days. */
export const SPANS = [2, 6, 15, 40, 120, Infinity];
export const spanOf = (days) => SPANS.findIndex((s) => days <= s);
/** Furthest a warship is likely to have sailed: 30 knots for the first day, 14 knots on average after that. */
export const reach = (days) => 60 + 1330 * Math.min(1, days) + 620 * Math.max(0, days - 1);

// Seas between Japan's islands and the mainland, and outside them: a ship seen going through a strait is on one side or the other.
export const BASINS = {
  inside: ['East China Sea', 'Yellow Sea', 'Bo Hai', 'Taiwan Strait', 'South China Sea', 'Gulf of Tonkin'],
  japan: ['Sea of Japan'], okhotsk: ['Sea of Okhotsk', 'Shelikhova Gulf'],
  outside: ['Philippine Sea', 'Northwest Pacific', 'Central Pacific', 'Bering Sea'],
};
const basinOfSea = new Map(Object.entries(BASINS).flatMap(([b, seas]) => seas.map((s) => [SEAS.indexOf(s), b])));
const DEG = { north: 0, northeast: 45, east: 90, southeast: 135, south: 180, southwest: 225, west: 270, northwest: 315 };
export function travel(lat, lon, bearing, d) {
  const r = Math.PI / 180, k = d / 6371, a = lat * r, b = bearing * r;
  const la = Math.asin(Math.sin(a) * Math.cos(k) + Math.cos(a) * Math.sin(k) * Math.cos(b));
  return [la / r, lon + Math.atan2(Math.sin(b) * Math.sin(k) * Math.cos(a), Math.cos(k) - Math.sin(a) * Math.sin(la)) / r];
}
/** Which side a ship was heading to, or coming from (back = true). */
export function basinAhead(s, back = false) {
  if (!(s.heading in DEG)) return null;
  for (const d of [250, 400]) {
    const [c] = around(...travel(s.lat, s.lon, DEG[s.heading] + (back ? 180 : 0), d), 1), b = c === undefined ? null : basinOfSea.get(seaAt[c]);
    if (b) return b;
  }
  return null;
}

// Main home ports of the navies whose ships the tracker follows by sightings far from home.
export const HOMES = {
  CN: [[36.08, 120.31], [35.73, 120.03], [29.9, 121.95], [30.05, 122.1], [21.2, 110.42], [18.22, 109.55]],
  RU: [[43.1, 131.89], [43.03, 131.9], [52.93, 158.45], [69.08, 33.42], [59.99, 29.77], [54.65, 19.9]],
};
/** Which part of a navy a ship belongs to, for "where its navy sails": sightings of a submarine say little about a destroyer. */
export const groupOf = (s) => `${s.navy}:${s.kind === 'sub' ? 'sub' : 'ship'}`;

const spread = (p, cells, w) => { const k = w / cells.length; for (const c of cells) p[c] += k; };
/** Weighted counts of sightings by cell; vague ones count for less. */
export function history(sightings, now, halfDays, skip) {
  const p = new Float32Array(W * H);
  for (const s of sightings) if (s !== skip && s.t < now && !s.wide) spread(p, cellsOf(s), 0.5 ** ((now - s.t) / DAY / halfDays));
  return p;
}
/** Spreads each count over about `r` cells either side, on the sea only. */
export function blur(p, r) {
  const a = new Float32Array(W * H), b = new Float32Array(W * H);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? b : p;
    for (let y = 0; y < H; y++) { const rx = Math.min(60, Math.round(r / Math.max(0.2, Math.cos(latOf(y * W) * Math.PI / 180)))); let s = 0; for (let x = -rx; x <= rx; x++) s += src[y * W + (x + W) % W]; for (let x = 0; x < W; x++) { a[y * W + x] = s / (2 * rx + 1); s += src[y * W + (x + rx + 1) % W] - src[y * W + (x - rx + W) % W]; } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = 0; y <= r; y++) s += a[y * W + x]; for (let y = 0; y < H; y++) { b[y * W + x] = s / (2 * r + 1); if (y + r + 1 < H) s += a[(y + r + 1) * W + x]; if (y - r >= 0) s -= a[(y - r) * W + x]; } }
  }
  for (let c = 0; c < b.length; c++) if (seaAt[c] < 0) b[c] = 0;
  return b;
}

const routes = new Map();
function routesFrom(cells, limit) {
  const key = cells.length > 1 ? `${cells[0]}-${cells.at(-1)}-${cells.length}` : String(cells[0]);
  let r = routes.get(key);
  if (!r || r.limit < limit) { r = { limit: Math.max(limit, 6000), d: null }; r.d = sailing(cells, r.limit); if (routes.size > 150) routes.delete(routes.keys().next().value); routes.set(key, r); }
  return r.d;
}

/**
 * Each part as chances over sea cells that add up to 1, or null where it has nothing to say.
 * past: this ship's sightings up to its last one, oldest first. fleet: {ports, waters} counts for its navy.
 */
export function parts(past, fleet, now) {
  const last = past.at(-1), days = (now - last.t) / DAY, max = Math.min(reach(days), 25000), from = cellsOf(last), d = routesFrom(from, max), n = W * H;
  const cells = []; for (let c = 0; c < n; c++) if (d[c] <= max) cells.push(c);
  const make = (f) => { const p = new Float32Array(cells.length); let s = 0; for (let i = 0; i < cells.length; i++) s += p[i] = f(cells[i]); if (!(s > 1e-9)) return null; for (let i = 0; i < p.length; i++) p[i] /= s; return p; };
  const here = new Set(from), out = {};
  out.stay = make((c) => (here.has(c) ? 1 : 0));
  const own = new Float32Array(n); let any = false;
  for (const s of past.slice(0, -1)) if (!s.wide) { spread(own, cellsOf(s), 0.5 ** ((now - s.t) / DAY / 200)); any = true; }
  out.own = any ? make((c) => own[c]) : null;
  const ports = [...past.filter((s) => s.port).map((s) => [s.lat, s.lon])], used = ports.length ? null : HOMES[last.navy];
  out.home = null;
  if (last.home) { const h = new Set(around(...last.home, 5)); out.home = make((c) => (h.has(c) ? 1 : 0)); }
  else if (used) { const h = new Set(used.map(([a, b]) => around(a, b, 5)[0])); out.home = make((c) => (h.has(c) ? Math.exp(-d[c] / 1500) : 0)); }
  const L = 400 + 350 * days;
  out.ports = fleet ? make((c) => fleet.ports[c] * Math.exp(-d[c] / L)) : null;
  out.waters = fleet ? make((c) => fleet.waters[c] * Math.exp(-d[c] / L)) : null;
  for (const [k, s] of [['near', 120], ['mid', 500], ['far', 1800]]) out[k] = make((c) => areaOf(c) * Math.exp(-((d[c] / s) ** 2) / 2));
  out.ahead = null; out.basin = null;
  if (last.heading in DEG) {
    const go = 28 * 24 * days, b = DEG[last.heading] * Math.PI / 180;
    if (days <= 6) out.ahead = make((c) => {
      if (d[c] > go * 1.3 + 80) return 0;
      const dy = latOf(c) - last.lat, dx = (lonOf(c) - last.lon) * Math.cos(last.lat * Math.PI / 180), a = Math.abs(((Math.atan2(dx, dy) - b) * 180 / Math.PI + 540) % 360 - 180);
      return a > 60 ? 0 : areaOf(c) * Math.exp(-(((d[c] - go * 0.55) / (go * 0.35 + 60)) ** 2) / 2);
    });
    const side = basinAhead(last);
    if (side) { const seas = new Set(BASINS[side].map((x) => SEAS.indexOf(x))); out.basin = make((c) => (seas.has(seaAt[c]) ? areaOf(c) * Math.exp(-d[c] / 1200) : 0)); }
  }
  out.any = make((c) => areaOf(c));
  return { cells, d, days, out, max };
}
/** Mix the parts; the weight of a part with nothing to say goes to the others. */
export function mix(P, weights) {
  const p = new Float32Array(P.cells.length); let s = 0;
  for (const k of PARTS) if (P.out[k]) s += weights[k] || 0;
  for (const k of PARTS) { const q = P.out[k], w = (weights[k] || 0) / s; if (q && w) for (let i = 0; i < p.length; i++) p[i] += w * q[i]; }
  return p;
}
/** The smallest sets of cells holding each share of the chance (shares rising). */
export function smallest(cells, p, shares) {
  const dense = new Float32Array(p.length), top = Math.max(...shares), out = [];
  for (let i = 0; i < p.length; i++) dense[i] = p[i] / areaOf(cells[i]);
  // Only the densest cells matter, so find a cut that keeps enough of the chance before sorting.
  let cut = 0, max = 0; for (const x of dense) if (x > max) max = x;
  for (cut = max; ; cut /= 4) { let s = 0; for (let i = 0; i < p.length; i++) if (dense[i] >= cut) s += p[i]; if (s >= top || cut < max * 1e-12) break; }
  const order = []; for (let i = 0; i < p.length; i++) if (dense[i] >= cut) order.push(i);
  order.sort((a, b) => dense[b] - dense[a]);
  for (const share of shares) { const got = []; let s = 0; for (const i of order) { if (s >= share) break; s += p[i]; got.push(cells[i]); } out.push(got); }
  return out;
}
export const weightsFor = (model, s, days) => { const key = `${groupOf(s)}:${s.port ? 'port' : 'sea'}`, i = spanOf(days); return (model.weights[key] || model.weights[`other:${s.kind === 'sub' ? 'sub' : 'ship'}:${s.port ? 'port' : 'sea'}`] || model.weights[`other:ship:${s.port ? 'port' : 'sea'}`])[i]; };
