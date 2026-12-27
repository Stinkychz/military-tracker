// Where things have been. From a whole-world view nothing seems to move: an aircraft's speed is less than a pixel a minute there. So the map draws the way each aircraft was recorded flying, and a light runs along it in the direction flown.
// The lines are recorded signals joined up, never a guess at what comes next. The light shows direction only, not where the aircraft is.
import {fc, lineF, nation} from './util.js';
import {hourFile} from './data.js';
import {COLOR} from './icons.js';
export const HOURS = 6;
const GAP = 40 * 60, KM = 111.2, RAD = Math.PI / 180;
const apart = (a, b) => Math.hypot(b[1] - a[1], (((b[0] - a[0] + 540) % 360) - 180) * Math.cos(a[1] * RAD)) * KM;

/** Splits one recorded path [[lon, lat, seconds]] into stretches. A stretch across a gap in the record is marked, because nobody knows the way taken there. */
export function stretches(path) {
  const out = []; let run = null;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], gap = b[2] - a[2] > GAP; if (gap || !run || run.gap) { run = {gap, points: [a]}; out.push(run); } run.points.push(b);
  }
  return out;
}
/** Every aircraft's recorded path in the hours before t: [{id, tone, path}]. `latest` are the markers on the map now, so that each line ends at its marker. */
export async function flown(t, latest = [], ok = () => true) {
  const files = await Promise.all(Array.from({length: HOURS + 1}, (_, h) => hourFile(t - (HOURS - h) * 36e5))), all = new Map(), from = t / 1000 - HOURS * 3600;
  for (const f of files) for (const [id, a] of Object.entries(f?.assets || {})) {
    if (a.kind === 'ship' || !ok(a)) continue; const x = all.get(id) || {id, tone: nation(a.country), path: []}; all.set(id, x);
    for (const p of a.p || []) if (p[0] >= from && p[0] * 1000 <= t && p[0] > (x.path.at(-1)?.[2] ?? 0)) x.path.push([p[2], p[1], p[0]]);
  }
  for (const m of latest) { const x = all.get(m.id), s = m.seen / 1000; if (x && !m.near && Number.isFinite(m.lat) && s > (x.path.at(-1)?.[2] ?? 0)) x.path.push([m.signal?.lon ?? m.lon, m.signal?.lat ?? m.lat, s]); }
  // Circling over one field is not going anywhere, and a jump faster than any aircraft is a wrong signal.
  return [...all.values()].map(x => ({...x, path: x.path.filter((p, i, a) => !i || apart(a[i - 1], p) / Math.max(1, p[2] - a[i - 1][2]) < 0.9)})).filter(x => x.path.length > 1 && Math.max(...x.path.map(p => apart(x.path[0], p))) > 60);
}
/** A carrier's dated reports of the last 30 days, joined in order. Straight lines between places it was reported, not its route. */
export const sailed = (list, t) => list.map(x => ({id: x.id, tone: nation(x.country), reports: true, path: (x.fixes || []).map(f => [f.lon, f.lat, Date.parse(f.date) / 1000]).filter(p => p[2] * 1000 <= t && t - p[2] * 1000 < 30 * 864e5).filter((p, i, a) => !i || apart(a[i - 1], p) > 60)})).filter(x => x.path.length > 1);

/** Adds the lines and the lights. Returns a function that takes the paths to show. */
export function addTrails(map, {before, calm}) {
  const tone = ['match', ['get', 'tone'], 'us', COLOR.us, 'cn', COLOR.cn, 'ru', COLOR.ru, COLOR.other];
  map.addSource('trail', {type: 'geojson', data: fc([]), tolerance: 0.6});
  const wide = (a, b) => ['interpolate', ['linear'], ['zoom'], 1, a, 7, b], paint = (color, width, op) => ({'line-color': color, 'line-width': width, 'line-opacity': op});
  map.addLayer({id: 'trail-under', type: 'line', source: 'trail', minzoom: 3.5, filter: ['!', ['get', 'gap']], paint: paint('#050a12', wide(2.6, 5), ['*', 0.5, ['get', 'op']])}, before);
  map.addLayer({id: 'trail', type: 'line', source: 'trail', filter: ['!', ['get', 'gap']], paint: paint(tone, wide(1.3, 2.6), ['get', 'op'])}, before);
  map.addLayer({id: 'trail-gap', type: 'line', source: 'trail', filter: ['get', 'gap'], paint: {...paint(tone, wide(1.1, 2), ['*', 0.8, ['get', 'op']]), 'line-dasharray': [2, 2.5]}}, before);
  const light = calm ? null : lights(map);
  return (list, t) => {
    const lines = list.flatMap(x => stretches(unwrap(x.path)).map(s => { const old = (t / 1000 - s.points.at(-1)[2]) / 3600; return lineF(s.points.map(p => p.slice(0, 2)), {tone: x.tone, gap: s.gap || !!x.reports, op: x.reports ? 0.75 : Math.max(0.28, 0.9 - old * 0.11)}); }));
    map.getSource('trail').setData(fc(lines)); light?.(list);
  };
}
/** Longitudes that run on past 180, so a path over the Pacific doesn't cross the whole map. */
export const unwrap = path => { let last = path[0][0]; return path.map(([o, a, t]) => { last += ((o - last + 540) % 360 + 360) % 360 - 180; return [last, a, t]; }); };

// The lights are drawn on their own small canvas over the map. Moving something inside the map would make it redraw all of itself, and a phone could never rest.
const MOST = 70, SPEED = 34, TAIL = 20, REST = 1.6, EVERY = 45;
function lights(map) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.id = 'lights'; c.setAttribute('aria-hidden', 'true'); map.getCanvasContainer().append(c);
  let list = [], ways = [], stale = true, timer = 0, clean = true; const small = matchMedia('(max-width:760px)').matches, ratio = Math.min(devicePixelRatio || 1, small ? 1.5 : 2);
  const size = () => { const m = map.getCanvas(); c.width = m.clientWidth * ratio; c.height = m.clientHeight * ratio; c.style.width = m.clientWidth + 'px'; c.style.height = m.clientHeight + 'px'; stale = true; };
  const lay = () => {
    stale = false; const t = map.transform, globe = map.getProjection()?.type === 'globe', w = c.width / ratio, h = c.height / ratio;
    ways = list.map(x => {
      const pts = []; for (const p of x.path) { if (globe && t.isLocationOccluded?.({lng: p[0], lat: p[1]})) { if (pts.length) break; continue; } const q = map.project([p[0], p[1]]), z = pts.at(-1); if (!z || Math.hypot(q.x - z[0], q.y - z[1]) > 1) pts.push([q.x, q.y, (z?.[2] || 0) + (z ? Math.hypot(q.x - z[0], q.y - z[1]) : 0)]); }
      return {pts, long: pts.at(-1)?.[2] || 0, color: COLOR[x.tone] || COLOR.other, start: [...x.id].reduce((n, k) => (n * 31 + k.charCodeAt(0)) % 997, 7) / 997, seen: pts.some(([a, b]) => a > 0 && b > 0 && a < w && b < h)};
    }).filter(x => x.long > 9 && x.seen).sort((a, b) => b.long - a.long).slice(0, MOST);
  };
  const at = (pts, d) => { let i = 1; while (i < pts.length - 1 && pts[i][2] < d) i++; const a = pts[i - 1], b = pts[i], k = Math.max(0, Math.min(1, (d - a[2]) / (b[2] - a[2] || 1))); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
  const draw = now => {
    timer = setTimeout(() => requestAnimationFrame(draw), small ? EVERY * 1.4 : EVERY); if (document.hidden) return;
    if (map.isMoving() && (small || ways.length > 40)) { if (!clean) { g.clearRect(0, 0, c.width, c.height); clean = true; } return; } // while the map moves, the map comes first
    if (stale) lay(); if (!clean) g.clearRect(0, 0, c.width, c.height); clean = !ways.length; g.setTransform(ratio, 0, 0, ratio, 0, 0); g.lineCap = 'round';
    for (const w of ways) {
      const run = w.long / SPEED + 0.7, d = ((now / 1000 + w.start * (run + REST)) % (run + REST)) / run * (w.long + TAIL); if (d > w.long + TAIL) continue;
      for (let i = 0; i < 4; i++) { const a = Math.max(0, d - TAIL * (i + 1) / 4), b = Math.min(w.long, d - TAIL * i / 4); if (b <= a) continue; const p = at(w.pts, a), q = at(w.pts, b); g.globalAlpha = [1, 0.7, 0.42, 0.18][i]; g.strokeStyle = i ? w.color : '#ffffff'; g.lineWidth = [2.8, 2.6, 2.2, 1.6][i]; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
    }
    g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0);
  };
  size(); map.on('resize', size); map.on('move', () => { stale = true; });
  return next => { list = next; stale = true; if (list.length && !timer) requestAnimationFrame(draw); else if (!list.length) { clearTimeout(timer); timer = 0; g.clearRect(0, 0, c.width, c.height); } };
}
