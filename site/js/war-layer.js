// The ground each side holds in a war, the front line between them, where it moved, and where it used to be.
import {fc, poly, pt, lineF} from './util.js';
import {COLOR, TONE} from './icons.js';

/** The newest of the sorted dates that is not after `day`, or null when the war had no map yet. */
export const dateAt = (dates, day) => { let a = null; for (const d of dates) if (d <= day) a = d; return a; };
/** The middle of an area, for its arrow: the centre of its outer ring by area, or a corner when the ring is flat. */
export function middle(ring) {
  let a = 0, x = 0, y = 0; const [ox, oy] = ring[0];
  for (let i = 0; i < ring.length - 1; i++) { const [p, q, r, s] = [ring[i][0] - ox, ring[i][1] - oy, ring[i + 1][0] - ox, ring[i + 1][1] - oy], k = p * s - r * q; a += k; x += (p + r) * k; y += (q + s) * k; }
  return Math.abs(a) < 1e-12 ? [ox, oy] : [ox + x / (3 * a), oy + y / (3 * a)];
}
/** The two sides that face each other: the attacker, on the left of the line as it is stored, then the defender. */
export const facing = war => { const s = Object.keys(war.sides), d = war.defender || s[1]; return [war.attacker || s.find(k => k !== d), d]; };
// Armed groups have no color of their own on this map, so inside one war each side after the defender gets the next of these.
const LOCAL = ['#a26bff', '#e6ecf4', '#b9744c', '#a8b04e'];
/** One color for each side of a war, never the same twice. Its page and the map both use these. */
export function tints(war) {
  const [a, d] = facing(war), own = k => ['us', 'cn', 'ru'].includes(war.sides[k]?.tone), out = {contested: COLOR.tension}; let n = 0;
  for (const k of [d, a, ...Object.keys(war.sides).filter(k => k !== a && k !== d)]) out[k] = own(k) ? COLOR[war.sides[k].tone] : k === d ? COLOR.other : LOCAL[n++ % LOCAL.length]; return out;
}
const many = (rings, properties) => ({type: 'Feature', properties, geometry: {type: 'Polygon', coordinates: rings}});
// Files hold a polygon as [outer ring, hole, ...]. The first Ukraine file held bare rings, so both shapes are read.
const shape = q => typeof q[0]?.[0] === 'number' ? [q] : q;

/** A map older than this is no longer a picture of today: it is drawn fainter, and the war's page and strip say how old it is. */
export const OLD = 30 * 864e5;
/** What to hand the map for one war at one date. `war` is its line in control/index.json, `day` that date's file, `moves` the gains to point out, `past` older lines as [{front}]. */
export function drawWar(war, day, {moves = [], past = []} = {}) {
  const stale = Date.now() - Date.parse(war.latest || war.dates?.at(-1)) > OLD, tint = tints(war), color = s => tint[s] || COLOR.other, soft = war.precision === 'approx', ground = [], lines = [], gains = [], arrows = [], old = [];
  for (const [side, list] of Object.entries(day.areas)) for (const q of list) ground.push(many(shape(q), {id: war.id, color: color(side), contested: side === 'contested', soft, old: stale}));
  const [left, right] = facing(war);
  if (!soft) for (const l of day.front || []) lines.push(lineF(l, {id: war.id, left: color(left), right: color(right)}));
  for (const m of moves) for (const p of m.patches || []) {
    if (p.maybeRedrawn) continue; // the mapmakers most likely recolored empty land; nobody took it
    const all = p.polygons.map(shape); for (const q of all) gains.push(many(q, {color: color(m.side)}));
    if (Number.isFinite(p.toward) && p.km2 >= 15 && all.length) arrows.push(pt(...middle(all[0][0]), {icon: `arrow|${color(m.side)}`, turn: p.toward, size: Math.min(1, 0.45 + Math.sqrt(p.km2) / 40), rank: p.km2}));
  }
  for (const {front} of past) for (const l of front) old.push(lineF(l));
  return {ground, lines, gains, arrows, old};
}

function arrow(col) {
  const R = 3, c = document.createElement('canvas'); c.width = c.height = 48 * R; const g = c.getContext('2d', {willReadFrequently: true}); g.scale(R, R); g.translate(24, 24);
  const p = new Path2D('M0-20 L12-5 L5.5-6 C5.5 5 7 13 9 20 C4 17-4 17-9 20 C-7 13-5.5 5-5.5-6 L-12-5Z'), f = g.createLinearGradient(0, -8, 0, 20);
  f.addColorStop(0, col); f.addColorStop(1, col + '30'); g.lineJoin = 'round'; g.strokeStyle = TONE.space; g.lineWidth = 3; g.stroke(p); g.fillStyle = f; g.fill(p); g.strokeStyle = COLOR.ink; g.lineWidth = 1.1; g.stroke(p); return g.getImageData(0, 0, 48 * R, 48 * R);
}

// Lines that can't be told apart from far away start closer in, because every layer costs a phone time in every frame.
/** Adds the layers. The returned function takes a list of drawWar() results. */
export function addWars(map, {before}) {
  const ramp = (...v) => ['interpolate', ['linear'], ['zoom'], ...v], src = id => map.addSource(id, {type: 'geojson', data: fc([]), tolerance: 0.6}), lay = (id, type, source, paint, more = {}, layout = {}) => map.addLayer({id, type, source, paint, layout, ...more}, before);
  ['war-ground', 'war-line', 'war-gain', 'war-arrow', 'war-past'].forEach(src);
  lay('war-edge', 'line', 'war-ground', {'line-color': ['get', 'color'], 'line-width': ramp(1, 0.8, 6, 2), 'line-opacity': ['case', ['get', 'old'], 0.3, ['get', 'soft'], 0.5, 0.75]}, {minzoom: 2.5, filter: ['!', ['get', 'contested']]}, {'line-join': 'round'});
  // Strong from far away, where the ground is small, and lighter close in, where towns and roads must show through.
  lay('war-ground', 'fill', 'war-ground', {'fill-color': ['get', 'color'], 'fill-antialias': false, 'fill-opacity': ramp(1, ['case', ['get', 'old'], 0.23, ['get', 'soft'], 0.42, 0.5], 5, ['case', ['get', 'old'], 0.13, ['get', 'soft'], 0.24, 0.28], 9, ['case', ['get', 'old'], 0.04, ['get', 'soft'], 0.08, 0.14])});
  lay('war-gain', 'fill', 'war-gain', {'fill-color': ['get', 'color'], 'fill-opacity': 0.75}); lay('war-gain-edge', 'line', 'war-gain', {'line-color': COLOR.ink, 'line-width': 1, 'line-opacity': 0.7}, {minzoom: 5});
  lay('war-past', 'line', 'war-past', {'line-color': COLOR.ink, 'line-width': 1.8, 'line-dasharray': [2.5, 2], 'line-opacity': 0.9});
  // One dark line with each side's colour along its own edge, so the front reads as two armies facing each other.
  lay('war-front-edge', 'line', 'war-line', {'line-color': TONE.space, 'line-width': ramp(1, 3, 5, 9, 9, 13)}, {minzoom: 2.5}, {'line-join': 'round'});
  for (const [id, side, k] of [['war-front-left', 'left', -1], ['war-front-right', 'right', 1]]) lay(id, 'line', 'war-line', {'line-color': ['get', side], 'line-width': ramp(1, 1, 5, 3, 9, 4.5), 'line-offset': ramp(1, 0.5 * k, 5, 2 * k, 9, 3 * k)}, {}, {'line-join': 'round'});
  lay('war-arrow', 'symbol', 'war-arrow', {}, {minzoom: 4}, {'icon-image': ['get', 'icon'], 'icon-rotate': ['get', 'turn'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-size': ramp(4, ['*', 0.5, ['get', 'size']], 8, ['*', 1.3, ['get', 'size']]), 'symbol-sort-key': ['-', 0, ['get', 'rank']], 'icon-padding': 0});
  const set = (id, list) => map.getSource(id).setData(fc(list));
  return wars => { const all = k => wars.flatMap(w => w[k]); for (const id of new Set(all('arrows').map(a => a.properties.icon))) if (!map.hasImage(id)) map.addImage(id, arrow(id.split('|')[1]), {pixelRatio: 3}); set('war-ground', all('ground')); set('war-line', all('lines')); set('war-gain', all('gains')); set('war-arrow', all('arrows')); set('war-past', all('old')); };
}
