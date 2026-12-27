// A still picture of the globe, drawn the moment the outline of the land arrives. The map library is five times larger, and on a phone it needs seconds more.
// It uses the same view, size and colors as the real map (map.js), so the real one takes its place without a jump.
import {TONE} from './icons.js';
const phone = matchMedia('(max-width:760px)').matches;
/** Where the map starts. map.js uses this too. */
export const START = {center: phone ? [36, 34] : [34, 34], zoom: phone ? Math.max(0.7, Math.min(1.55, 1.55 + Math.log2(Math.max(1, innerHeight - 254) / 450))) : Math.min(3.2, Math.max(1.6, 2.25 + Math.log2(Math.min(innerWidth - 400, innerHeight - 130) / 670)))};
/** The light outline of every country, fetched once for this picture and for the map. */
export const light = fetch(new URL('../geo/countries-light.json', import.meta.url)).then(r => r.ok ? r.json() : Promise.reject(new Error('countries-light ' + r.status)));
light.catch(() => {});

/** The globe as MapLibre shows it from straight above: a sphere seen from a camera 1.5 screen heights over its nearest point. Points past the edge come back with `far` set, on the edge itself. */
export function view({center: [lon, lat], zoom}, high) {
  const rad = Math.PI / 180, R = 512 * 2 ** zoom / (2 * Math.PI) / Math.cos(lat * rad), up = 1.5 * high, D = R + up, sin = Math.sin(lat * rad), cos = Math.cos(lat * rad), rim = R / D, wide = Math.sqrt(1 - rim * rim), at = (x, y, z) => { const s = R * up / (D - z * R); return [x * s, -y * s]; };
  return {rim: at(wide, 0, rim)[0], point(x, y) {
    const l = (x - lon) * rad, p = y * rad, c = Math.cos(p), a = c * Math.sin(l), b = cos * Math.sin(p) - sin * c * Math.cos(l), z = sin * Math.sin(p) + cos * c * Math.cos(l);
    if (z >= rim) return at(a, b, z);
    const n = wide / (Math.hypot(a, b) || 1), q = at(a * n, b * n, rim); q.far = true; return q;
  }};
}

let canvas = null, gone = false;
function draw(t) {
  if (gone) return;
  const wide = innerWidth, high = innerHeight, ratio = Math.min(devicePixelRatio || 1, 2), box = id => document.getElementById(id).getBoundingClientRect(), {rim, point} = view(START, high);
  canvas = document.createElement('canvas'); canvas.id = 'first-globe'; canvas.width = wide * ratio; canvas.height = high * ratio; canvas.setAttribute('aria-hidden', 'true');
  // The free part of the screen, as pad() in app.js counts it when nothing is open.
  const left = phone ? 0 : box('panel').right, top = phone ? 130 : 0, c = canvas.getContext('2d'); c.setTransform(ratio, 0, 0, ratio, (left + wide) / 2 * ratio, (top + box('timeline').top) / 2 * ratio);
  c.fillStyle = TONE.sea; c.beginPath(); c.arc(0, 0, rim, 0, 7); c.fill();
  const [sx, sy] = t.transform.scale, [tx, ty] = t.transform.translate, arcs = t.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => point((x += dx) * sx + tx, (y += dy) * sy + ty)); });
  const land = new Path2D(), lines = new Path2D(), uses = new Uint8Array(arcs.length);
  for (const g of t.objects.countries.geometries) for (const ring of (g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : []).flat()) {
    const all = ring.flatMap(i => { uses[i < 0 ? ~i : i]++; return i < 0 ? [...arcs[~i]].reverse() : arcs[i]; });
    if (all.every(p => p.far)) continue; all.forEach((p, i) => i ? land.lineTo(p[0], p[1]) : land.moveTo(p[0], p[1])); land.closePath();
  }
  // A border is an outline that two countries share.
  arcs.forEach((a, k) => { if (uses[k] > 1) a.forEach((p, i) => p.far || !i || a[i - 1].far ? lines.moveTo(p[0], p[1]) : lines.lineTo(p[0], p[1])); });
  c.fillStyle = TONE.land; c.fill(land); c.strokeStyle = '#c9d8ea'; c.globalAlpha = 0.3; c.lineWidth = 0.6; c.stroke(lines);
  document.getElementById('map').after(canvas); globalThis.firstGlobe = Math.round(performance.now());
}
light.then(draw).catch(() => {});
/** The real map is up. */
export function leave() { gone = true; if (!canvas) return; const c = canvas; canvas = null; c.style.opacity = 0; setTimeout(() => c.remove(), 260); }
