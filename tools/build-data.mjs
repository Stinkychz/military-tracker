// Merges the research files into the data the map reads, and checks them.
// Usage: node tools/build-data.mjs <dir with research json> <dir with node_modules>
import fs from 'node:fs'; import path from 'node:path'; import {createRequire} from 'node:module';
const [src, mods] = process.argv.slice(2); const req = createRequire(path.resolve(mods, 'x.js'));
const topo = req('topojson-client');
const polysOf = g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : g.geometries.flatMap(polysOf);
const inRing = (r, [x, y]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [d, e] = r[j]; if (b > y !== e > y && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };
const geoContains = (fc, pt) => fc.features.some(f => polysOf(f.geometry).some(p => inRing(p[0], pt) && !p.slice(1).some(h => inRing(h, pt))));
const ring = r => { let A = 0, X = 0, Y = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const k = r[j][0] * r[i][1] - r[i][0] * r[j][1]; A += k; X += (r[i][0] + r[j][0]) * k; Y += (r[i][1] + r[j][1]) * k; } return {a: Math.abs(A / 2), c: [X / (3 * A), Y / (3 * A)]}; };
const geoArea = g => { const {a, c} = ring(g.coordinates[0]); return a * Math.cos(c[1] * Math.PI / 180) / 3283; };
const geoCentroid = g => ring(g.coordinates[0]).c;
const atlas = n => JSON.parse(fs.readFileSync(path.join(mods, 'world-atlas', n)));
const read = f => fs.existsSync(path.join(src, f)) ? JSON.parse(fs.readFileSync(path.join(src, f))) : [];
const land = topo.feature(atlas('land-50m.json'), atlas('land-50m.json').objects.land);
const today = new Date().toISOString().slice(0, 10), bad = [], out = [], events = [], seen = new Set();
const check = (r, f) => {
  const e = [];
  if (!r.id || seen.has(r.id)) e.push('id missing or repeated'); seen.add(r.id);
  for (const p of [r, ...(r.track || [])]) if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)) e.push('coordinates');
  if (!/^\d{4}-\d\d-\d\d$/.test(r.asOf) || r.asOf > today) e.push('asOf');
  if (!/^https:\/\//.test(r.url)) e.push('url');
  if (r.precision !== 'port' && !['air', 'ground', 'event'].includes(r.kind) && geoContains(land, [r.lon, r.lat])) e.push('sea point on land');
  let last = ''; for (const p of r.track || []) { if (p.date < last || p.date > r.asOf) e.push('track order ' + p.date); last = p.date; }
  if (e.length) bad.push(`${f} ${r.id}: ${e.join(', ')}`);
};
// Troops on the ground are shown as a wide area on purpose, and the record says so.
const widen = r => { r.lat = Math.round(r.lat * 2) / 2; r.lon = Math.round(r.lon * 2) / 2; r.radiusKm = Math.max(60, r.radiusKm || 0); r.precision = 'area'; r.widened = true; };
for (const f of ['us-surface.json', 'submarines.json', 'asia-pacific.json', 'europe-mideast.json', 'air-ground.json'])
  for (const r of read(f)) { if (r.kind === 'ground') widen(r); check(r, f); (r.kind === 'event' ? events : out).push(r); }
const line = a => '[\n' + a.map(x => JSON.stringify(x)).join(',\n') + '\n]\n';
fs.writeFileSync('data/reported.json', line(out)); fs.writeFileSync('data/events.json', line(events));
for (const f of ['bases.json', 'sub-bases.json', 'buildups.json', 'assessments.json'])
  if (fs.existsSync(path.join(src, f))) fs.writeFileSync('data/' + f, line(read(f)));
if (process.argv[4] === 'geo') {
  for (const n of ['50m', '10m']) { const t = atlas(`countries-${n}.json`); delete t.objects.land; for (const g of t.objects.countries.geometries) delete g.id; fs.writeFileSync(`site/geo/countries-${n}.json`, JSON.stringify(t)); }
  const t = atlas('countries-50m.json');
  const names = topo.feature(t, t.objects.countries).features.map(f => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const big = polys.map(c => ({type: 'Polygon', coordinates: c})).sort((a, b) => geoArea(b) - geoArea(a))[0];
    return {n: f.properties.name, a: +geoArea(big).toFixed(5), p: geoCentroid(big).map(x => +x.toFixed(2))};
  }).filter(x => x.a > 0.0004).sort((a, b) => b.a - a.a);
  fs.writeFileSync('site/geo/names.json', line(names));
}
console.log(out.length, 'assets', events.length, 'events'); console.log(bad.length ? 'PROBLEMS\n' + bad.join('\n') : 'all checks passed');
