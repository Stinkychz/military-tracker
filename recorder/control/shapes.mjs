// Geometry for areas of control: size on the globe, borders of a group of cells, and simplified shapes small enough for a phone.
const R = 6371.0072, rad = Math.PI / 180; // radius of the sphere with the Earth's surface area, km
const round = (v) => Math.round(v * 1000) / 1000;

/** Signed area of a ring of [lon, lat] on the globe, in square km. */
const signed = (ring) => {
  let s = 0;
  for (let i = 1; i < ring.length; i++) s += (ring[i][0] - ring[i - 1][0]) * rad * (Math.sin(ring[i - 1][1] * rad) + Math.sin(ring[i][1] * rad));
  return s * R * R / 2;
};
export const ringKm2 = (ring) => Math.abs(signed(ring));
export const polygonsOf = (g) => (!g ? [] : g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : []);
export const km2 = (polygons) => polygons.reduce((n, [outer, ...holes]) => n + ringKm2(outer) - holes.reduce((m, h) => m + ringKm2(h), 0), 0);

export function inside([x, y], ring) {
  let c = false;
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1], [x2, y2] = ring[i];
    if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) c = !c;
  }
  return c;
}
export const covers = (polygons, at) => polygons.some(([outer, ...holes]) => inside(at, outer) && !holes.some((h) => inside(at, h)));

/** Outline of a group of cells: an edge shared by two cells of the group is inside it, and all others are its border. */
export function outline(polygons) {
  const edges = new Map();
  for (const rings of polygons) for (const ring of rings) {
    const r = ring.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).filter((p, i, a) => i === 0 || p !== a[i - 1]);
    for (let i = 1; i < r.length; i++) {
      const k = r[i - 1] < r[i] ? `${r[i - 1]} ${r[i]}` : `${r[i]} ${r[i - 1]}`;
      if (!edges.delete(k)) edges.set(k, 1);
    }
  }
  const next = new Map();
  const link = (a, b) => (next.get(a) || next.set(a, []).get(a)).push(b);
  for (const k of edges.keys()) { const [a, b] = k.split(' '); link(a, b); link(b, a); }
  const out = [];
  for (const start of next.keys()) while (next.get(start).length) {
    const ring = [start];
    for (let at = start; ;) {
      const to = next.get(at).pop();
      if (!to) break;
      const back = next.get(to); back.splice(back.indexOf(at), 1);
      ring.push(to); at = to;
      if (at === start) break;
    }
    if (ring.length > 3) out.push(ring.map((p) => p.split(',').map(Number)));
  }
  return out;
}

/** Cuts a ring wherever it touches itself, so that each piece has one inside. */
function untangle(ring) {
  const out = [], at = new Map(), path = [];
  for (const p of ring) {
    const k = p.join();
    if (at.has(k)) {
      const loop = path.splice(at.get(k));
      for (const q of loop) at.delete(q.join());
      if (loop.length > 2) out.push([...loop, p]);
    }
    at.set(k, path.length); path.push(p);
  }
  return out;
}

/** Drops points that lie within `tol` degrees of latitude of the line between their neighbours (Douglas and Peucker). */
export function simplify(ring, tol) {
  const kx = Math.cos(ring[0][1] * rad), n = ring.length - 1, keep = new Uint8Array(n + 1);
  const off = (p, a, b) => {
    const dx = (b[0] - a[0]) * kx, dy = b[1] - a[1], px = (p[0] - a[0]) * kx, py = p[1] - a[1], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, (px * dx + py * dy) / l)) : 0;
    return Math.hypot(px - t * dx, py - t * dy);
  };
  let far = 0, best = -1;
  for (let i = 1; i < n; i++) { const d = off(ring[i], ring[0], ring[0]); if (d > best) { best = d; far = i; } }
  keep[0] = keep[far] = keep[n] = 1;
  const todo = [[0, far], [far, n]];
  while (todo.length) {
    const [a, b] = todo.pop();
    let m = 0, d = tol;
    for (let i = a + 1; i < b; i++) { const v = off(ring[i], ring[a], ring[b]); if (v > d) { d = v; m = i; } }
    if (m) { keep[m] = 1; todo.push([a, m], [m, b]); }
  }
  return ring.filter((_, i) => keep[i]);
}

/** Sorts rings into polygons of [outer ring, ...holes]. */
function nest(rings) {
  const all = rings.map((ring) => ({ ring, size: ringKm2(ring), holes: [] })).sort((a, b) => b.size - a.size), outers = [];
  all.forEach((r, i) => {
    const probe = [(r.ring[0][0] + r.ring[1][0]) / 2, (r.ring[0][1] + r.ring[1][1]) / 2];
    const around = all.slice(0, i).filter((o) => inside(probe, o.ring));
    r.depth = around.length;
    if (r.depth % 2) around.filter((o) => o.depth === r.depth - 1).at(-1)?.holes.push(r.ring); else outers.push(r);
  });
  return outers.map((o) => [o.ring, ...o.holes]);
}

/** The area covered by a group of touching cells, as simplified polygons. Specks smaller than `least` square km are left out of the drawing. */
export function shape(cells, { tol = 0.005, least = 1 } = {}) {
  return nest(outline(cells).flatMap(untangle).filter((r) => ringKm2(r) >= least).map((r) => simplify(r, tol)).filter((r) => r.length > 3))
    .map((p) => p.map((r) => r.map(([x, y]) => [round(x), round(y)])));
}
