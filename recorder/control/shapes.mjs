// Geometry for areas of control: size on the globe, borders of a group of cells, and simplified shapes small enough for a phone.
const R = 6371.0072, rad = Math.PI / 180; // radius of the sphere with the Earth's surface area, km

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
  // A closed ring needs a second fixed point; an open line has its two ends.
  const closed = ring[0].join() === ring[n].join();
  keep[0] = keep[n] = 1; if (closed) keep[far] = 1;
  const todo = closed ? [[0, far], [far, n]] : [[0, n]];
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

const key = ([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`;
/** Every border between two neighbouring cells, once, with the cell on its left and on its right. `cells` is a map of id to polygons. */
export function topology(cells) {
  const edges = new Map();
  for (const [id, polygons] of cells) for (const rings of polygons) for (const [i, ring] of rings.entries()) {
    const flip = (signed(ring) > 0) !== (i > 0), r = ring.map(key).filter((p, n, a) => n === 0 || p !== a[n - 1]); // inside of the cell on the left
    if (flip) r.reverse();
    for (let n = 1; n < r.length; n++) {
      const same = r[n - 1] < r[n], k = same ? `${r[n - 1]} ${r[n]}` : `${r[n]} ${r[n - 1]}`;
      const e = edges.get(k) || edges.set(k, { a: same ? r[n - 1] : r[n], b: same ? r[n] : r[n - 1], l: [], r: [] }).get(k), [mine, back] = same ? [e.l, e.r] : [e.r, e.l];
      // Rounding can fold a cell flat, so that it runs along an edge both ways. Then it has no ground on either side of it.
      if (back.at(-1) === id) back.pop(); else mine.push(id);
    }
  }
  return [...edges.values()].map(({ a, b, l, r }) => ({ a, b, left: l[0] ?? null, right: r[0] ?? null })).filter((e) => e.left !== e.right);
}

/** Runs of border with the same holder on each side, simplified once, so that neighbours share exactly the same points. */
function chains(topo, holder, tol) {
  const next = new Map(), add = (p, e) => (next.get(p) || next.set(p, []).get(p)).push(e);
  for (const e of topo) {
    const left = e.left === null ? null : holder(e.left), right = e.right === null ? null : holder(e.right);
    if (left === right) continue;
    const x = { a: e.a, b: e.b, left, right }; add(e.a, x); add(e.b, x);
  }
  // Direction along an edge from point p, and who is then on the left.
  const from = (e, p) => (e.a === p ? { to: e.b, left: e.left, right: e.right } : { to: e.a, left: e.right, right: e.left });
  const passes = (p) => { const l = next.get(p); if (l.length !== 2) return false; const [m, n] = l.map((e) => from(e, p)); return m.left === n.right && m.right === n.left; };
  const out = [], used = new Set();
  const walk = (p, e) => {
    const { left, right } = from(e, p), points = [p];
    for (let at = p, cur = e; ;) {
      used.add(cur); at = from(cur, at).to; points.push(at);
      if (at === p || !passes(at)) break;
      cur = next.get(at).find((x) => x !== cur);
      if (!cur || used.has(cur)) break;
    }
    out.push({ left, right, points: thin(points.map((q) => q.split(',').map(Number)), tol) });
  };
  for (const p of next.keys()) if (!passes(p)) for (const e of next.get(p)) if (!used.has(e)) walk(p, e);
  for (const p of next.keys()) for (const e of next.get(p)) if (!used.has(e)) walk(p, e);
  return out;
}
function thin(points, tol) {
  const n = points.length - 1, closed = points[0].join() === points[n].join();
  const r = simplify(points, tol);
  return closed && r.length < 4 && n > 2 ? points : r;
}
/** Joins runs end to start. */
function join(list) {
  const by = new Map(), out = [], ends = new Set(list.map((l) => l.at(-1).join())), used = new Set();
  for (const l of list) (by.get(l[0].join()) || by.set(l[0].join(), []).get(l[0].join())).push(l);
  for (const l of [...list.filter((l) => !ends.has(l[0].join())), ...list]) {
    if (used.has(l)) continue;
    let line = [];
    for (let c = l; c;) { used.add(c); line = line.concat(line.length ? c.slice(1) : c); c = by.get(line.at(-1).join())?.find((x) => !used.has(x)); }
    out.push(line);
  }
  return out;
}

/** The area of each holder as polygons, and the front: the line where `attacker` meets anyone else, with the attacker on its left. Coasts and state borders are not front. */
export function areas(topo, holder, { tol = 0.005, attacker = null } = {}) {
  const runs = chains(topo, holder, tol), who = new Set(runs.flatMap((r) => [r.left, r.right]).filter((h) => h !== null)), out = {};
  const facing = (r, h) => (r.left === h ? r.points : [...r.points].reverse());
  for (const h of who) out[h] = nest(join(runs.filter((r) => r.left === h || r.right === h).map((r) => facing(r, h))).flatMap(untangle).filter((r) => r.length > 3));
  const front = join(runs.filter((r) => r.left !== null && r.right !== null && (r.left === attacker) !== (r.right === attacker)).map((r) => facing(r, attacker)));
  return { areas: out, front };
}

/** Bearing in degrees from one point to another. */
export function bearing([x1, y1], [x2, y2]) {
  const f1 = y1 * rad, f2 = y2 * rad, d = (x2 - x1) * rad;
  return Math.round((Math.atan2(Math.sin(d) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(d)) / rad + 360) % 360);
}
export const distanceKm = ([x1, y1], [x2, y2]) => Math.hypot((x2 - x1) * Math.cos((y1 + y2) / 2 * rad), y2 - y1) * 111.2;
