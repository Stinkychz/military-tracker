// The world's seas as half-degree cells: which sea a cell is in, and how far a ship must sail between two places.
import fs from 'node:fs';
import zlib from 'node:zlib';

export const W = 720, H = 360, STEP = 0.5;
const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./seas.json.gz', import.meta.url))));
export const SEAS = raw.names;
/** Index into SEAS for each cell, -1 on land. Row 0 is 90 S, column 0 is 180 W. */
export const seaAt = new Int16Array(W * H).fill(-1);
raw.rows.forEach((row, y) => { let x = 0; for (let i = 0; i < row.length; i += 2) { seaAt.fill(row[i + 1], y * W + x, y * W + x + row[i]); x += row[i]; } });
export const latOf = (c) => -90 + (Math.floor(c / W) + 0.5) * STEP;
export const lonOf = (c) => -180 + ((c % W) + 0.5) * STEP;
const cellAt = (lat, lon) => Math.min(H - 1, Math.max(0, Math.floor((lat + 90) / STEP))) * W + Math.floor((((lon + 180) % 360 + 360) % 360) / STEP) % W;
const R = Math.PI / 180;
export function km(a, b, c, d) { const h = Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); }
/** Square kilometres in a cell. */
const rowArea = Array.from({ length: H }, (_, y) => (111.2 * STEP) ** 2 * Math.cos(latOf(y * W) * R));
export const areaOf = (c) => rowArea[Math.floor(c / W)];

/** Sea cells within a radius of a point, or the nearest sea cell (up to 150 km away) when there is none. */
export function around(lat, lon, radiusKm) {
  const out = [], far = Math.max(radiusKm, 150), c0 = cellAt(lat, lon), y0 = Math.floor(c0 / W), x0 = c0 % W;
  const dy = Math.ceil(far / 55) + 1, dx = Math.min(W / 2, Math.ceil(far / (55 * Math.max(0.05, Math.cos(Math.min(89, Math.abs(lat) + dy / 2) * R)))) + 1);
  let near = -1, best = Infinity;
  for (let y = Math.max(0, y0 - dy); y <= Math.min(H - 1, y0 + dy); y++) for (let i = -dx; i < dx; i++) {
    const c = y * W + ((x0 + i) % W + W) % W;
    if (seaAt[c] < 0) continue;
    const d = km(lat, lon, latOf(c), lonOf(c));
    if (d <= radiusKm) out.push(c);
    if (d < best) { best = d; near = c; }
  }
  return radiusKm > 40 && out.length ? out : best <= 150 ? [near] : [];
}

// Canals and straits narrower than a cell, as pairs of points on open water with the distance between them.
const LINKS = [
  [[31.75, 32.25], [28.75, 33.25], 350], // Suez Canal
  [[9.75, -79.75], [8.25, -79.25], 120], // Panama Canal
  [[40.25, 26.25], [41.75, 29.25], 330], // Turkish Straits
  [[54.75, 10.25], [54.25, 8.25], 150], // Kiel Canal
];
const links = new Map();
for (const [a, b, d] of LINKS) {
  const [p] = around(...a, 1), [q] = around(...b, 1);
  for (const [x, y] of [[p, q], [q, p]]) links.set(x, [...(links.get(x) || []), [y, d]]);
}
const MOVES = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const cost = Array.from({ length: H }, (_, y) => MOVES.map(([dy, dx]) => (y + dy < 0 || y + dy >= H ? Infinity : km(-90 + (y + 0.5) * STEP, 0, -90 + (y + dy + 0.5) * STEP, dx * STEP))));

/** Sailing distance in km from the nearest of `from` to every sea cell, up to `limit`. Infinity where it can't be reached. */
export function sailing(from, limit) {
  const dist = new Float32Array(W * H).fill(Infinity), key = [], val = [];
  const push = (d, c) => { let i = key.length; key.push(d); val.push(c); while (i) { const p = (i - 1) >> 1; if (key[p] <= d) break; key[i] = key[p]; val[i] = val[p]; i = p; } key[i] = d; val[i] = c; };
  const pop = () => {
    const c = val[0], d = key.pop(), v = val.pop(), n = key.length;
    if (n) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && key[k + 1] < key[k]) k++; if (key[k] >= d) break; key[i] = key[k]; val[i] = val[k]; i = k; } key[i] = d; val[i] = v; }
    return c;
  };
  for (const c of from) { dist[c] = 0; push(0, c); }
  const done = new Uint8Array(W * H);
  while (key.length) {
    const c = pop();
    if (done[c]) continue;
    done[c] = 1;
    const y = Math.floor(c / W), x = c % W;
    for (let m = 0; m < 16; m++) {
      const [dy, dx] = MOVES[m], yy = y + dy;
      if (yy < 0 || yy >= H) continue;
      const n = yy * W + (x + dx + W) % W;
      if (seaAt[n] < 0 || done[n]) continue;
      if (m > 7) { // a knight's step must not jump over land
        const a = (Math.abs(dy) === 2 ? y + dy / 2 : y) * W + (Math.abs(dx) === 2 ? (x + dx / 2 + W) % W : x);
        const b = (Math.abs(dy) === 2 ? y + dy / 2 : yy) * W + (Math.abs(dx) === 2 ? (x + dx / 2 + W) % W : (x + dx + W) % W);
        if (seaAt[a] < 0 || seaAt[b] < 0) continue;
      } else if (m > 3 && seaAt[y * W + (x + dx + W) % W] < 0 && seaAt[yy * W + x] < 0) continue;
      const d = dist[c] + cost[y][m];
      if (d < dist[n] && d <= limit) { dist[n] = d; push(d, n); }
    }
    for (const [n, k] of links.get(c) || []) { const d = dist[c] + k; if (d < dist[n] && d <= limit) { dist[n] = d; push(d, n); } }
  }
  return dist;
}
