// Country outlines from the map's own file (Natural Earth, public domain).
import fs from 'node:fs';
let topo;
/** A country's polygons as [lon, lat] rings, by its name there. A list of names gives them together. A list of polygons is used as it is. */
export function country(name, file = new URL('../../site/geo/countries-10m.json', import.meta.url)) {
  if (Array.isArray(name?.[0])) return name;
  if (Array.isArray(name)) return name.flatMap((n) => country(n, file));
  topo ||= JSON.parse(fs.readFileSync(file));
  const { scale: [kx, ky], translate: [tx, ty] } = topo.transform;
  const arc = (n) => { let x = 0, y = 0; const l = topo.arcs[n < 0 ? ~n : n].map(([a, b]) => [(x += a) * kx + tx, (y += b) * ky + ty]); return n < 0 ? l.reverse() : l; };
  const g = topo.objects.countries.geometries.find((c) => c.properties.name === name);
  if (!g) throw new Error(`no outline for ${name}`);
  return (g.type === 'Polygon' ? [g.arcs] : g.arcs).map((p) => p.map((r) => r.flatMap((n, i) => arc(n).slice(i ? 1 : 0))));
}
