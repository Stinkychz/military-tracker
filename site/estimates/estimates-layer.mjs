// Turns data/estimates.json into shapes for the map. Draws nothing itself.
//   const e = await loadEstimates();            // null when the file isn't there
//   e.points      GeoJSON points, one per estimate: {id, name, country, kind, p, radiusKm, basis}
//   e.area(id)    GeoJSON of where that ship probably is: features with share 0.8 (wider) and 0.5; a circle for aircraft
//   e.item(id)    the full record, for the detail panel
// Style: dotted outline, no solid marker, always with the word "Estimated".

const fc = (features) => ({ type: 'FeatureCollection', features });
const ring = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];

/** Outlines of a set of grid cells, given as runs [row, first column, length, ...]. Neighbouring cells share no inner lines. */
export function outline(runs, grid) {
  const cells = new Set(), W = grid.columns;
  for (let i = 0; i < runs.length; i += 3) for (let k = 0; k < runs[i + 2]; k++) cells.add(runs[i] * W + runs[i + 1] + k);
  // Every side that has no neighbour is an edge, walked with the area on its left.
  const next = new Map(), key = (x, y) => y * (W + 1) + x, add = (x1, y1, x2, y2) => { const a = key(x1, y1); (next.get(a) || next.set(a, []).get(a)).push([x2, y2]); };
  for (const c of cells) {
    const y = Math.floor(c / W), x = c % W;
    if (!cells.has(c - W)) add(x, y, x + 1, y);
    if (x === W - 1 || !cells.has(c + 1)) add(x + 1, y, x + 1, y + 1);
    if (!cells.has(c + W)) add(x + 1, y + 1, x, y + 1);
    if (x === 0 || !cells.has(c - 1)) add(x, y + 1, x, y);
  }
  const rings = [], at = ([x, y]) => [+(grid.west + x * grid.step).toFixed(3), +(grid.south + y * grid.step).toFixed(3)];
  for (const [start] of next) while (next.get(start)?.length) {
    const path = [[start % (W + 1), Math.floor(start / (W + 1))]];
    for (let p = path[0]; ;) {
      const out = next.get(key(...p)), prev = path.at(-2);
      // Where two cells touch only at a corner, turn left so that they stay two shapes.
      let i = 0; if (out.length > 1 && prev) { const dx = p[0] - prev[0], dy = p[1] - prev[1]; i = Math.max(0, out.findIndex(([x, y]) => dx * (y - p[1]) - dy * (x - p[0]) > 0)); }
      p = out.splice(i, 1)[0]; path.push(p);
      if (key(...p) === start) break;
    }
    rings.push(path.filter((p, i, a) => i === 0 || i === a.length - 1 || (a[i - 1][0] !== a[i + 1][0] && a[i - 1][1] !== a[i + 1][1])).map(at));
  }
  // Outer rings run anticlockwise. A hole goes with the smallest outer ring around it.
  const size = (r) => r.reduce((s, [x, y], i) => (i ? s + r[i - 1][0] * y - x * r[i - 1][1] : 0), 0) / 2;
  const outer = rings.filter((r) => size(r) > 0).sort((a, b) => size(a) - size(b)).map((r) => [r]);
  const holds = (r, [x, y]) => { let on = false; for (let i = 1; i < r.length; i++) { const [ax, ay] = r[i - 1], [bx, by] = r[i]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) on = !on; } return on; };
  for (const h of rings.filter((r) => size(r) < 0)) { // a point just inside the hole's first corner is sure to be off every line
    const [a, b, z] = [h[0], h[1], h.at(-2)], e = 0.01, q = [a[0] + e * (Math.sign(b[0] - a[0]) + Math.sign(z[0] - a[0])), a[1] + e * (Math.sign(b[1] - a[1]) + Math.sign(z[1] - a[1]))];
    outer.find((o) => holds(o[0], q))?.push(h);
  }
  return outer.length ? { type: 'MultiPolygon', coordinates: outer } : null;
}
export function circle(lat, lon, radiusKm, n = 48) {
  const pts = [], r = Math.PI / 180;
  for (let i = 0; i <= n; i++) { const a = 2 * Math.PI * (i % n) / n; pts.push([lon + radiusKm / 111.2 * Math.sin(a) / Math.max(0.05, Math.cos(lat * r)), lat + radiusKm / 111.2 * Math.cos(a)]); }
  return { type: 'Polygon', coordinates: [pts.reverse()] };
}
export function view(data) {
  const by = new Map(data.items.map((i) => [i.id, i])), made = new Map();
  return {
    data, item: (id) => by.get(id) || null,
    points: fc(data.items.map((i) => ({ type: 'Feature', id: i.id, geometry: { type: 'Point', coordinates: [i.lon, i.lat] }, properties: { id: i.id, name: i.name, country: i.country, kind: i.kind, p: i.p, radiusKm: i.radiusKm, basis: i.basis } }))),
    area(id) {
      const i = by.get(id); if (!i) return fc([]);
      if (!made.has(id)) made.set(id, fc((i.areas ? [[0.8, outline(i.areas.p80, data.grid)], [0.5, outline(i.areas.p50, data.grid)]] : [[i.p, circle(i.lat, i.lon, i.radiusKm)]]).filter(([, g]) => g).map(([share, geometry]) => ({ type: 'Feature', geometry, properties: { id, share } }))));
      return made.get(id);
    },
  };
}
export async function loadEstimates(url = 'data/estimates.json') {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) return null; const d = await r.json(); return Array.isArray(d.items) ? view(d) : null; } catch { return null; }
}
