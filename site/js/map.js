import {fc, pt, poly, lineF, circle, nation, agoMin, DAY} from './util.js';
import {drawIcon, showAbove, isHeli, codeNumber, COLOR, TONE, ICON_RATIO} from './icons.js';
import {hasFlag, loadFlags} from './flags.js';
import {freshness} from './data.js';
import {tilting, dressEarth} from './basemap.js';
import {START, light as firstOutline} from './first-globe.js'; import {sharpness, watch, steady, quiet, atRest, whenSlow} from './pace.js'; import {plan} from './plan.js';
const SEA = TONE.sea, LAND = TONE.land, FONT = ['Archivo Map'];
const SEAS = [['North Atlantic Ocean', -40, 34, 1], ['South Atlantic Ocean', -15, -28, 1], ['North Pacific Ocean', -160, 32, 1], ['South Pacific Ocean', -125, -28, 1], ['Indian Ocean', 78, -22, 1], ['Arctic Ocean', 0, 84, 1], ['Mediterranean Sea', 18, 35, 3], ['Black Sea', 34.5, 43.2, 3], ['Red Sea', 38, 20, 3], ['Arabian Sea', 65, 14, 2.5], ['Persian Gulf', 51.5, 27, 4], ['Gulf of Oman', 59, 24.6, 4.5], ['Gulf of Aden', 48, 12.2, 4], ['Bay of Bengal', 88, 14, 3], ['South China Sea', 113.5, 12, 2.5], ['East China Sea', 125.5, 29, 3.5], ['Yellow Sea', 123, 35.8, 4], ['Sea of Japan', 135, 40, 3.2], ['Philippine Sea', 132, 19, 2.5], ['Sea of Okhotsk', 149, 54, 3], ['Bering Sea', -178, 58, 3], ['Baltic Sea', 19.5, 57, 4], ['North Sea', 3, 56.5, 3.5], ['Norwegian Sea', 2, 67.5, 3], ['Barents Sea', 40, 74.5, 3], ['Caribbean Sea', -75, 15, 2.8], ['Gulf of Mexico', -90, 25, 3], ['Coral Sea', 154, -17, 3]];
// Whole-world views drop these, or they bury the ships and each other. Looking back, events are the story and always show.
export const CLOSER = {est: 4.4, estair: 4.4, home: 4.4, natl: 4.4, nuke: 2.2, missile: 4, event: 3, signal: 1.9, 'social-dot': 3, radar: 4.4};
// Few shapes to learn: every ship that is not a carrier or a submarine is one shape, and so is everything that flies. The real kind stays in the feature's `kind`.
export const SHAPE = {amphib: 'surface', support: 'surface', heli: 'aircraft', air: 'aircraft'};
const shape = k => SHAPE[k] || k;
// Everything afloat shares one source, so a port shows one group and not one for each layer. Carriers out at sea keep their own marker.
const AFLOAT = ['carrier', 'ship', 'sub', 'sight'], atSea = x => x.fix?.precision !== 'port';
// Nothing on the map may overlap: where markers or names meet, the one listed first here stays and the rest wait until there is room, closer in.
export const PRIORITY = ['stake', 'stake-name', 'buildup-names', 'zone-names', 'carrier', 'aircraft', 'sea', 'event', 'nuke', 'missile', 'unit', 'troops-n', 'social-dot', 'est', 'base', 'army', 'parked', 'estair', 'signal', 'sat', 'site', 'home', 'natl', 'area-name', 'names', 'seas'];
// A group is drawn in a side's color only when everything in it is on that side. Any fighting makes it a fighting group.
const TONES = ['us', 'cn', 'ru', 'other', 'fight', 'tension'], has = t => ['==', ['get', t], 1];
const GROUP_TONE = ['case', has('fight'), 'fight', ['==', ['+', ...TONES.slice(0, 4).map(t => ['get', t])], 1], ['case', has('us'), 'us', has('cn'), 'cn', has('ru'), 'ru', 'other'], has('tension'), 'tension', 'ink'];
/** 5,214 as 5.2k, the same on a single marker and on a group that adds several up. */
export const shortNum = n => n < 1000 ? String(n) : n < 9950 ? `${Math.round(n / 100) / 10}k` : `${Math.round(n / 1000)}k`;
const SHORT = ['case', ['<', ['get', 'n'], 1000], ['to-string', ['get', 'n']], ['<', ['get', 'n'], 9950], ['concat', ['to-string', ['/', ['round', ['/', ['get', 'n'], 100]], 10]], 'k'], ['concat', ['to-string', ['round', ['/', ['get', 'n'], 1000]]], 'k']];
const CLUSTERED = ['aircraft', 'home', 'army', 'estair', 'est', 'missile', 'nuke', 'parked', 'social-dot', 'signal', 'sea', 'unit', 'event', 'carrier'];

// The dark side of the Earth, in three steps so that dusk fades: sunset, then the sun 6 and 12 degrees below the horizon. A phone gets one step, since each paints half the globe again.
function nightShade(t, dusk = [0, -6, -12]) {
  // Solar position good to about half a degree, which is finer than the shading.
  const rad = Math.PI / 180, d = t / DAY + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * d) * rad;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 0.40909;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const sun = ((ra / rad - (280.46062 + 360.98564737 * d)) % 360 + 540) % 360 - 180, lats = Array.from({length: 121}, (_, i) => -90 + i * 1.5);
  return fc(dusk.map(alt => {
    const low = Math.sin(alt * rad), cols = [];
    for (let x = -180; x <= 180; x += 3) {
      const h = lats.map(y => Math.sin(dec) * Math.sin(y * rad) + Math.cos(dec) * Math.cos(y * rad) * Math.cos((x - sun) * rad) - low);
      const i = h.findIndex(v => v < 0), j = h.findLastIndex(v => v < 0), cut = (a, b) => lats[a] + (lats[b] - lats[a]) * h[a] / (h[a] - h[b]);
      cols.push(i < 0 ? null : [x, i ? cut(i - 1, i) : -90, j < 120 ? cut(j, j + 1) : 90]);
    }
    const strips = []; for (let k = 1; k < cols.length; k++) { const [a, b] = [cols[k - 1], cols[k]]; if (a && b) strips.push([[[a[0], a[1]], [b[0], b[1]], [b[0], b[2]], [a[0], a[2]], [a[0], a[1]]]]); }
    return {type: 'Feature', properties: {}, geometry: {type: 'MultiPolygon', coordinates: strips}};
  }));
}
function hatch() {
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.strokeStyle = COLOR.ink; g.globalAlpha = 0.5; g.lineWidth = 1.4;
  for (const o of [-16, 0, 16]) { g.beginPath(); g.moveTo(o, 16); g.lineTo(o + 16, 0); g.stroke(); } return g.getImageData(0, 0, 16, 16);
}
// The two libraries load beside this script instead of ahead of it, so the lists don't wait for them.
const library = id => new Promise((done, fail) => { const s = document.getElementById(id); if (globalThis[{maplibre: 'maplibregl', topojson: 'topojson'}[id]]) return done(); if (s.failed) return fail(new Error(id)); s.addEventListener('load', done); s.addEventListener('error', () => fail(new Error(id))); });
// Lets a tap, a drag or a frame go first. Building the map in one go holds a slow phone for half a second.
export const breathe = () => new Promise(r => setTimeout(r));
export async function createMap(node, {onPick, onList, onArea, onZoneless, pad = () => ({})}) {
  const countries = async n => { const t = await (n === 'light' ? firstOutline : fetch(`geo/countries-${n}.json`).then(r => r.json())); await library('topojson'); return {land: topojson.feature(t, t.objects.countries), lines: topojson.mesh(t, t.objects.countries, (a, b) => a !== b)}; };
  const light = countries('light'); light.catch(() => {});
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, small = matchMedia('(max-width:760px)').matches;
  // Every layer is written into a style first, while the library is still on its way. The map then starts with all of them at once.
  const lean = tilting(), draft = plan({version: 8, projection: {type: 'globe'}, sources: {}, sky: {'sky-color': TONE.space, 'horizon-color': '#4d8fd6', 'fog-color': TONE.space, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.6, 5, 0.3, 7, 0]}, layers: [{id: 'bg', type: 'background', paint: {'background-color': SEA}}]}); let map = draft;
  // Flags are drawn blank until their picture has come, which waits for the first map (dress() below).
  const drawnIds = new Set();
  // Handing the map data it already has makes it sort and place everything again, so only real changes go in, and a layer with nothing to draw is switched off.
  let fresh = 0; const have = {}, put = (id, data) => {
    const key = JSON.stringify(data); if (have[id] === key) return; const some = data.features ? data.features.length > 0 : true, was = have[id + '?'] ?? true; have[id] = key; have[id + '?'] = some;
    map.getSource(id)?.setData(data); fresh = performance.now() + 3000;
    if (some !== was && id !== 'sat') for (const l of of(id)) map.setLayoutProperty(l, 'visibility', some ? 'visible' : 'none');
  };
  const of = id => map.getLayersOrder().filter(l => map.getLayer(l).source === id); // getStyle() would copy the whole map to answer this
  const src = (id, data = fc([]), more = {}) => map.addSource(id, {type: 'geojson', data, ...more});
  const lay = (id, type, source, paint = {}, layout = {}, more = {}) => map.addLayer({id, type, source, paint, layout, ...more});
  map.addImage('hatch', hatch(), {pixelRatio: 2});

  src('land'); lay('land', 'fill', 'land', {'fill-color': LAND, 'fill-antialias': false}); src('borders'); lay('border', 'line', 'borders', {'line-color': TONE.edge, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 6, 1.2]});
  // A light outline comes first, a quarter of the size, so there is land to look at while the rest is added.
  // Only borders between countries are drawn as lines: a drawn coast never quite fits the one in the satellite picture.
  src('night'); lay('night', 'fill', 'night', {'fill-color': TONE.space, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 1, small ? 0.42 : 0.26, 7, small ? 0.14 : 0.08], 'fill-antialias': false});
  await breathe();
  // Zones go under everything that can be tapped.
  // An area is a soft patch without an outline: red where there is fighting, a fainter orange where there is tension. Only a chosen area gets a line around it.
  const patch = (id, from, color, op, glow) => { lay(id + '-fill', 'fill', from, {'fill-color': color, 'fill-opacity': op, 'fill-antialias': false}); lay(id + '-glow', 'line', from, {'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 5, 6, 22], 'line-blur': ['interpolate', ['linear'], ['zoom'], 1, 5, 6, 22], 'line-opacity': glow}); };
  const HOT = ['get', 'fighting']; src('buildup'); patch('buildup', 'buildup', COLOR.tension, 0.08, 0.12);
  src('zones'); patch('zone', 'zones', ['case', HOT, COLOR.fight, COLOR.tension], ['case', HOT, 0.2, 0.08], ['case', HOT, 0.22, 0.12]);
  // Announced, searched, watched and held areas share one source. Solid line = reported there, dashed = announced or approximate.
  src('area'); lay('area-fill', 'fill', 'area', {'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'op'], 'fill-antialias': false}, {}, {filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['>=', ['zoom'], ['get', 'z']]]});
  lay('area-line', 'line', 'area', {'line-color': ['get', 'color'], 'line-width': 1.4, 'line-opacity': 0.9}, {}, {filter: ['all', ['==', ['get', 'line'], 'solid'], ['>=', ['zoom'], ['get', 'z']]]});
  lay('area-dash', 'line', 'area', {'line-color': ['get', 'color'], 'line-width': 1.6, 'line-dasharray': [4, 3]}, {}, {filter: ['all', ['==', ['get', 'line'], 'dash'], ['>=', ['zoom'], ['get', 'z']]]});
  src('social'); lay('social', 'fill', 'social', {'fill-pattern': 'hatch', 'fill-opacity': ['case', ['>', ['get', 'r'], 100], 0.2, 0.55]}, {}, {filter: ['any', ['>', ['get', 'r'], 100], ['>=', ['zoom'], 5]]}); lay('social-line', 'line', 'social', {'line-color': COLOR.ink, 'line-width': 1, 'line-opacity': ['case', ['>', ['get', 'r'], 100], 0.25, 0.7]}, {}, {filter: ['any', ['>', ['get', 'r'], 100], ['>=', ['zoom'], 5]]});
  src('names'); lay('names', 'symbol', 'names', {'text-color': '#a9b8ca', 'text-halo-color': LAND, 'text-halo-width': 1.2, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 5.5, 1, 7, 0]}, {'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 1.5, 11, 5, 15], 'text-max-width': 7}, {minzoom: 2});
  src('seas', fc(SEAS.map(([n, x, y, z]) => pt(x, y, {n, z})))); lay('seas', 'symbol', 'seas', {'text-color': '#6f8db0', 'text-halo-color': SEA, 'text-halo-width': 1}, {'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 1.5, 11, 5, 16], 'text-letter-spacing': 0.06, 'text-max-width': 8}, {filter: ['>=', ['zoom'], ['get', 'z']]});
  src('zone-names', fc([]), {generateId: true}); lay('zone-names', 'symbol', 'zone-names', {'text-color': ['case', ['get', 'fighting'], '#ffb0a6', '#ffcf9c'], 'text-halo-color': SEA, 'text-halo-width': 1.6}, {'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 14, 'text-max-width': 9, 'text-variable-anchor': ['bottom', 'top', 'left', 'right'], 'text-radial-offset': ['case', ['==', ['get', 'mapped'], true], 1.8, 0.4]});

  // The name stands at the circle's left edge, clear of the markers inside, and is never dropped for a lesser name.
  src('buildup-names', fc([]), {generateId: true}); lay('buildup-names', 'symbol', 'buildup-names', {'text-color': COLOR.ink, 'text-halo-color': SEA, 'text-halo-width': 1.6}, {'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 14, 'text-max-width': 9, 'text-anchor': 'right', 'text-justify': 'right', 'text-offset': [-0.5, 0], 'text-allow-overlap': true});

  src('area-name'); lay('area-name', 'symbol', 'area-name', {'text-color': COLOR.ink, 'text-halo-color': SEA, 'text-halo-width': 1.6, 'text-opacity': 1}, {'text-field': ['step', ['zoom'], '', 4, ['get', 'name'], 5.5, ['get', 'long']], 'text-font': FONT, 'text-size': 13, 'text-max-width': 11});

  await breathe();
  // Radar finds are plain rings with no flag colour, because radar can't tell whose ship it is. The dashed box is the sea that was searched.
  src('radar-box'); lay('radar-box', 'line', 'radar-box', {'line-color': COLOR.dim, 'line-width': 1, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 2, 0.35, 5, 0.8], 'line-dasharray': [3, 3]});
  src('radar-name'); lay('radar-name', 'symbol', 'radar-name', {'text-color': COLOR.ink, 'text-halo-color': SEA, 'text-halo-width': 1.6}, {'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 13, 'text-anchor': 'bottom-left', 'text-offset': [0, -0.2], 'text-max-width': 20}, {minzoom: CLOSER.radar});
  src('radar'); lay('radar', 'circle', 'radar', {'circle-radius': ['interpolate', ['linear'], ['zoom'], 4.4, ['case', ['get', 'big'], 1.8, 1.1], 9, ['case', ['get', 'big'], 6, 4]], 'circle-color': TONE.space, 'circle-opacity': 0.7, 'circle-stroke-color': COLOR.ink, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 4.4, 0.8, 9, 1.8], 'circle-stroke-opacity': ['get', 'op']}, {}, {minzoom: CLOSER.radar});

  src('sel-area'); lay('sel-area', 'fill', 'sel-area', {'fill-color': COLOR.ink, 'fill-opacity': 0.08}); lay('sel-area-line', 'line', 'sel-area', {'line-color': COLOR.ink, 'line-width': 1.5, 'line-dasharray': [3, 2]}, {}, {filter: ['!=', ['get', 'share'], 0.8]});
  src('sel-line'); lay('sel-line', 'line', 'sel-line', {'line-color': COLOR.ink, 'line-width': 1.6, 'line-opacity': 0.85, 'line-dasharray': [2, 2]}, {}, {filter: ['!', ['get', 'real']]}); lay('sel-line-real', 'line', 'sel-line', {'line-color': COLOR.ink, 'line-width': 2}, {}, {filter: ['get', 'real']});

  // A name that is not shown yet must be empty, not see-through, or it would still push other markers away.
  // Beside every marker stands its country's flag, so that sides can be told apart without colour. Closer in, the name follows it.
  const flag = ['case', ['!=', ['get', 'flag'], ''], ['image', ['get', 'flag']], ''], named = at => { const mark = ['format', flag, {'vertical-align': 'center'}], full = ['format', flag, {'vertical-align': 'center'}, ['case', ['!=', ['get', 'flag'], ''], ' ', ''], {}, ['get', 'name'], {}]; return at ? ['step', ['zoom'], mark, at, full] : full; };
  const icon = (id, source, size, more = {}, opacity = ['get', 'op'], filter) => lay(id, 'symbol', source, {'icon-opacity': opacity, 'text-color': COLOR.ink, 'text-halo-color': TONE.space, 'text-halo-width': 1.6, 'text-opacity': 1}, {'icon-image': ['get', 'icon'], 'icon-size': size, 'icon-allow-overlap': id === 'sel', 'icon-ignore-placement': id === 'sel', 'icon-padding': 1, 'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'rank'], ['get', 'point_count'], 0]], 'icon-rotate': ['coalesce', ['get', 'rot'], 0], 'icon-rotation-alignment': id === 'aircraft' ? 'map' : 'viewport', 'icon-pitch-alignment': 'viewport', 'text-field': named(more.at), 'text-font': FONT, 'text-size': 13, 'text-optional': true, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.1, 'text-max-width': 10}, filter ? {filter} : {});
  // From zoom 4 (a whole number, since MapLibre works such a value out once for each), an item with a `shape` is drawn as a 3D model instead. Set once here: changing it later while new data arrives can make MapLibre mix up two versions of a tile.
  const flatOnly = op => ['step', ['zoom'], op, 4, ['case', ['has', 'shape'], 0, op]];
  const grow = (a, b) => ['interpolate', ['linear'], ['zoom'], 1, a, 7, b];
  src('troops'); lay('troops', 'circle', 'troops', {'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'n']], 10, 5, 235, 34], 'circle-color': ['get', 'color'], 'circle-opacity': 0.28, 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 1.4});
  lay('troops-n', 'symbol', 'troops', {'text-color': COLOR.ink, 'text-halo-color': TONE.space, 'text-halo-width': 1.6}, {'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 13, 'symbol-sort-key': ['-', 0, ['get', 'n']]});
  // Every key place gets its square first, and then the names take what room is left. The square is cut to its edges, so that only squares that would touch give way.
  const whole = drawIcon('base|ink|solid'), side = Math.round(whole.width * 0.5), cut = Math.round((whole.width - side) / 2), square = new ImageData(side, side);
  for (let y = 0; y < side; y++) square.data.set(whole.data.subarray(((y + cut) * whole.width + cut) * 4, ((y + cut) * whole.width + cut + side) * 4), y * side * 4);
  map.addImage('key-place', square, {pixelRatio: ICON_RATIO});
  src('stake'); icon('stake-name', 'stake', 1); icon('stake', 'stake', 0.7);
  for (const [l, k, v] of [['stake-name', 'icon-image', ''], ['stake-name', 'text-optional', false], ['stake', 'icon-image', 'key-place'], ['stake', 'text-field', '']]) map.setLayoutProperty(l, k, v);
  src('site'); icon('site', 'site', 0.42, {at: 7.5}, 0.8); map.setLayerZoomRange('site', 5, 24);
  src('base'); icon('base', 'base', grow(0.35, 0.7), {at: 5.5}, 0.95);
  src('sat'); icon('sat', 'sat', grow(0.4, 0.6), {at: 4}, 0.9);
  // What a country has whose base or port nobody names: one dotted house for each country, never grouped with a place.
  src('natl'); icon('natl', 'natl', 1, {}, 1);
  const aside = (id, field) => { for (const [k, v] of Object.entries({'icon-image': '', 'text-field': field, 'text-size': 14, 'text-optional': false, 'text-variable-anchor': ['center', 'left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'], 'text-radial-offset': 1})) map.setLayoutProperty(id, k, v); };
  aside('natl', ['format', ['image', ['get', 'icon']], {'vertical-align': 'center'}]);
  for (const s of CLUSTERED) {
    src(s, fc([]), {generateId: true, cluster: true, clusterRadius: s === 'carrier' ? 26 : s === 'home' ? 110 : s === 'aircraft' || s === 'sea' ? 72 : 60, clusterMaxZoom: s === 'aircraft' ? 5 : 12, clusterProperties: {...Object.fromEntries(TONES.map(t => [t, ['max', ['case', ['==', ['get', 'tone'], t], 1, 0]]])), low: ['min', ['case', ['all', ['==', ['get', 'tone'], 'other'], ['>', ['get', 'nat'], 0]], ['get', 'nat'], 999]], high: ['max', ['case', ['==', ['get', 'tone'], 'other'], ['get', 'nat'], 0]], ...(s === 'home' ? {n: ['+', ['coalesce', ['get', 'n'], 1]]} : {})}});
    icon(s, s, s === 'carrier' ? grow(0.78, 1) : s === 'nuke' ? grow(0.42, 0.9) : s === 'home' ? 1 : grow(0.6, 0.85), {at: s === 'carrier' ? 3 : s === 'home' ? 6 : 4.2}, flatOnly(['get', 'op']), ['!', ['has', 'point_count']]);
    icon(s + '-many', s, 1, {}, 1, ['has', 'point_count']);
    const kind = {carrier: 'carrier', sea: 'surface', unit: 'ground', event: 'event', signal: 'event', parked: 'aircraft', aircraft: 'aircraft', nuke: 'nuke', missile: 'missile', home: 'home', army: 'ground', est: 'surface', estair: 'aircraft', 'social-dot': 'report'}[s];
    // A group's marker and number are one drawn pill inside a piece of text, because only text can step aside to a free spot beside the group's middle.
    const pic = ['concat', `grp|${kind}|`, GROUP_TONE, `|${s.startsWith('est') ? 'dots' : 'solid'}|`, s === 'home' ? SHORT : ['to-string', ['get', 'point_count_abbreviated']], '|', ['case', has('us'), `${codeNumber('US')}.`, ''], ['case', has('cn'), `${codeNumber('CN')}.`, ''], ['case', has('ru'), `${codeNumber('RU')}.`, ''], ['case', ['>', ['get', 'high'], 0], ['concat', ['to-string', ['get', 'low']], '.'], ''], ['case', ['>', ['get', 'high'], ['get', 'low']], ['concat', ['to-string', ['get', 'high']], '.'], '']];
    aside(s + '-many', ['format', ['image', pic], {'vertical-align': 'center'}]);
    // Zoomed out, a group stays hidden until trim() has found it on the near side of the globe, so new data can't flash beside it.
    // The change comes at a whole zoom level, because MapLibre works this out once for each level of map tiles.
    const show = unseen => ['case', ['boolean', ['feature-state', 'edge'], unseen], 0, 1];
    map.setPaintProperty(s + '-many', 'text-opacity', ['step', ['zoom'], show(true), 5, show(false)]);
  }
  await breathe();
  // The warhead range is what people look for, so it shows before the name does.
  map.setLayoutProperty('nuke', 'text-field', ['step', ['zoom'], ['format', flag, {'vertical-align': 'center'}], 3.5, ['format', flag, {'vertical-align': 'center'}, ' ', {}, ['case', ['==', ['get', 'count'], ''], '', ['concat', ['get', 'count'], ' warheads']], {}], 6, ['format', flag, {'vertical-align': 'center'}, ' ', {}, ['case', ['==', ['get', 'count'], ''], ['get', 'name'], ['concat', ['get', 'name'], '\n', ['get', 'count'], ' warheads']], {}]]);
  map.setLayoutProperty('home', 'text-radial-offset', 2.6);
  const from = (s, z) => { for (const l of [s, s + '-many']) if (map.getLayer(l)) map.setLayerZoomRange(l, z, 24); }; for (const s in CLOSER) if (s !== 'radar') from(s, CLOSER[s]);
  src('sel'); lay('sel-ring', 'circle', 'sel', {'circle-radius': 21, 'circle-radius-transition': {duration: calm ? 0 : 260}, 'circle-color': 'rgba(241,245,250,.1)', 'circle-stroke-color': COLOR.ink, 'circle-stroke-width': 1.6}); icon('sel', 'sel', 0.85, {}, flatOnly(1)); map.setLayoutProperty('sel', 'text-field', '');

  // The top layer gets its place first, so the order of the layers is the order of importance.
  for (const id of [...PRIORITY].reverse()) for (const l of [id + '-many', id]) if (map.getLayer(l)) map.moveLayer(l, 'sel-ring');

  map.setPaintProperty('zone-names', 'text-opacity', ['case', ['boolean', ['feature-state', 'edge'], false], 0, 1]);
  for (const s of CLUSTERED) map.setPaintProperty(s, 'text-opacity', ['step', ['zoom'], ['case', ['boolean', ['feature-state', 'edge'], false], 0, 1], 5, 1]); // a flag beside a marker at the rim would hang over space
  map.setPaintProperty('buildup-names', 'text-opacity', ['case', ['boolean', ['feature-state', 'edge'], false], 0, 1]);
  // Layers that start without data are off until put() has some for them.
  const none = JSON.stringify(fc([])); for (const id of [...CLUSTERED, 'area', 'area-name', 'base', 'buildup', 'buildup-names', 'natl', 'radar', 'radar-box', 'radar-name', 'site', 'social', 'stake', 'troops', 'zones', 'zone-names']) { draft.hide(id); have[id] = none; have[id + '?'] = false; }

  await Promise.all([library('maplibre'), light.then(d => { draft.style.sources.land.data = d.land; draft.style.sources.borders.data = d.lines; }).catch(() => {}), document.fonts.load('400 16px "Archivo Map"').catch(() => {})]); await breathe();
  map = new maplibregl.Map({
    // Not 150: MapLibre re-measures the globe every 10 frames, and a fade that also takes 10 frames (150 ms at 60 a second) keeps the two waking each other forever, so the map never stops redrawing.
    container: node, pixelRatio: sharpness(), ...START, minZoom: 0.6, maxZoom: 13, attributionControl: false, dragRotate: false, pitchWithRotate: false, fadeDuration: 120, maxPitch: 60, touchPitch: false, transformCameraUpdate: lean.camera,
    style: draft.style, validateStyle: false, // it is checked by the tests, not on every phone
  });
  watch(map); let slow = small; whenSlow(() => { slow = true; }); steady(map, () => slow); const settled = quiet(map); map.setPadding(pad()); map.touchZoomRotate.disableRotation(); map.keyboard.enable();
  map.on('styleimagemissing', e => { if (e.id.includes('|') && !map.hasImage(e.id)) { map.addImage(e.id, drawIcon(e.id), {pixelRatio: ICON_RATIO}); drawnIds.add(e.id); } });
  await new Promise(r => map.style?._loaded ? r() : map.once('style.load', r)); for (const i of draft.images) map.addImage(...i);
  const land = n => countries(n).then(d => { map.getSource('land').setData(d.land); map.getSource('borders').setData(d.lines); });
  const outline = new Promise(r => { const end = performance.now() + 4000, look = () => map.isSourceLoaded('land') || performance.now() > end ? r() : setTimeout(look, 40); look(); });
  let paint; const earth = dressEarth(map, {small, after: new Promise(r => { paint = r; })});

  // The Earth's pictures, the 3D models, the ground held in wars and the trails come after the first map, so they don't hold it up. What they are asked to draw meanwhile waits here.
  const late = {wars: null, trails: null}, asked = {}, ask = k => (...a) => { asked[k] = a; late[k]?.(...a); };
  let models = null; const dress = async () => {
    paint();
    // A few flags at a time, so a slow phone still answers to touch in between.
    loadFlags().then(async ok => { let n = 0; if (ok) for (const id of [...drawnIds]) if (/^flag\||^grp\|.*\.$/.test(id)) { map.updateImage(id, drawIcon(id)); if (++n % 12 === 0) await breathe(); } });
    const [later, {addModels}, {addWars}, {addTrails}] = await Promise.all([import('./models.js'), import('./models-layer.js'), import('./war-layer.js'), import('./trails.js')]); await breathe();
    late.wars = addWars(map, {before: 'sel-area'}); await breathe(); late.trails = addTrails(map, {before: 'sel-area', calm}); for (const k in late) if (asked[k]) late[k](...asked[k]); await breathe();
    addModels(map, {layers: [...CLUSTERED, 'sel'], before: map.getStyle().layers.find(l => l.type === 'symbol' && CLUSTERED.some(c => l.id.startsWith(c)))?.id});
    // The small markers were drawn as plain shapes so far. Now they get the models seen from above.
    models = later; showAbove(later.fromAbove); for (const id of map.listImages()) if (/^(carrier|amphib|surface|patrol|support|sub|aircraft|heli)\|\w+\|solid/.test(id)) { map.updateImage(id, drawIcon(id)); await breathe(); }
  };

  // A phone gets the full outline only when it is moved closer, where the difference can be seen.
  // Fires 'rested' once the map has been still for a moment, so a second swipe or pinch doesn't meet files being read.
  let still = 0; map.on('movestart', () => clearTimeout(still)); map.on('moveend', () => { clearTimeout(still); still = setTimeout(() => map.fire('rested'), 400); });
  const full = () => { if (map.getZoom() < 3) return; map.off('rested', full); outline.then(() => land('50m')).catch(() => map.on('rested', full)); };
  if (small) map.on('rested', full); else outline.then(() => land('50m')).catch(() => {});
  fetch('geo/names.json').then(r => r.json()).then(a => map.getSource('names').setData(fc(a.filter(x => x.n !== 'Fiji').map(x => pt(...(x.n === 'Russia' ? [98, 62] : x.p), {n: x.n === 'United States of America' ? 'United States' : x.n}))))).catch(() => {});

  // Close in, swap to the fine coastline and add streets, runways and place names from OpenFreeMap. The map still works if that host is down.
  let fine = false;
  const closeUp = () => {
    if (fine || map.getZoom() < 5) return; fine = true;
    if (!small) land('10m').catch(() => {});
    map.addSource('ofm', {type: 'vector', url: 'https://tiles.openfreemap.org/planet'});
    const v = (id, type, layer, paint, more = {}, layout = {}) => map.addLayer({id, type, source: 'ofm', 'source-layer': layer, minzoom: 7, paint, layout, ...more}, 'zone-fill');
    v('o-water', 'fill', 'water', {'fill-color': '#0b2038', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 8.5, 0.5]});
    v('o-road', 'line', 'transportation', {'line-color': '#34455a', 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 13, 2.5]}, {filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]]});
    v('o-runway', 'line', 'aeroway', {'line-color': '#8fa5bf', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 10, 1.2, 14, 12]}, {filter: ['==', ['get', 'class'], 'runway']});
    v('o-place', 'symbol', 'place', {'text-color': COLOR.dim, 'text-halo-color': LAND, 'text-halo-width': 1.4}, {filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]]}, {'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': FONT, 'text-size': 13});
    map.on('sourcedata', function ok(e) { if (e.sourceId === 'ofm' && e.tile) { map.off('sourcedata', ok); map.setPaintProperty('bg', 'background-color', ['step', ['zoom'], SEA, 7, LAND]); } });
  };
  map.on(small ? 'rested' : 'zoom', closeUp); // on a phone nothing new is added in the middle of a zoom
  map.on('error', () => {}); // a failed tile or image must never stop the page

  const TAP = ['stake', 'aircraft', 'aircraft-many', 'carrier', 'carrier-many', 'sea', 'sea-many', 'event', 'event-many', 'signal', 'signal-many', 'nuke', 'nuke-many', 'missile', 'missile-many', 'est', 'est-many', 'home', 'home-many', 'natl', 'army', 'army-many', 'estair', 'estair-many', 'unit', 'unit-many', 'parked', 'parked-many', 'social-dot', 'social-dot-many', 'sat', 'base', 'site', 'troops', 'radar', 'radar-name'];
  const AREA = ['social', 'area-fill', 'area-line', 'area-dash', 'zone-fill', 'zone-names', 'buildup-names', 'buildup-fill'];
  // A group at the globe's rim can step aside into empty space, so groups too close to the rim are hidden until the globe turns.
  // Conflict names go by the same rule, and by the screen's sides, where they would be cut in half, and by the timeline, which would cover them.
  const MANY = [...CLUSTERED, ...CLUSTERED.map(s => s + '-many'), 'zone-names', 'buildup-names'], rim = () => {
    const c = map.getCenter(), z = map.getZoom(), R = 512 * 2 ** z / (2 * Math.PI * Math.cos(c.lat * Math.PI / 180)), D = map.transform.cameraToCenterDistance;
    return map.getProjection()?.type === 'mercator' ? Infinity : D * R / Math.sqrt((D + R) ** 2 - R ** 2);
  };
  // Drawing the glow of the atmosphere costs a phone about a fifth of every frame, so there a plain ring of light behind the map stands in for it.
  if (small) {
    map.setSky({'sky-color': TONE.space, 'atmosphere-blend': 0});
    const halo = document.createElement('i'); halo.id = 'halo'; node.before(halo);
    const place = () => { const r = rim(), on = r < 2000; halo.hidden = !on; if (!on) return; const o = map.project(map.getCenter()); halo.style.transform = `translate(${o.x}px,${o.y}px) scale(${r / 100})`; };
    map.on('move', place); map.on('resize', place); map.on('projectiontransition', place); place();
  }
  // The name of a buildup runs about 130 px to the left of its point, so both ends must be on the globe.
  const atRim = (f, o = map.project(map.getCenter()), r = rim()) => { const q = map.project(f.geometry.coordinates), y = q.y - o.y; return Math.hypot(q.x - o.x, y) > r - 44 || (f.source === 'buildup-names' && Math.hypot(q.x - 130 - o.x, y) > r); };
  let trimmed = false;
  const trim = () => {
    const {clientWidth: wide, clientHeight: high} = map.getContainer(), floor = high - (map.getPadding().bottom || 0) - 12, cutOff = q => Math.abs(q.x - wide / 2) > wide / 2 - 45 || q.y > floor;
    const low = map.getZoom() < 5; if (!low && !trimmed) return; trimmed = low;
    const o = map.project(map.getCenter()), r = rim();
    for (const f of map.queryRenderedFeatures({layers: MANY})) { const edge = low && (atRim(f, o, r) || (f.source === 'zone-names' && cutOff(map.project(f.geometry.coordinates))) || (f.properties.cluster && Math.abs(map.project(f.geometry.coordinates).x - wide / 2) > wide / 2 - 26)), at = {source: f.source, id: f.id}; if (f.id != null && map.getFeatureState(at).edge !== edge) map.setFeatureState(at, {edge}); }
  };
  let last = 0; const soon = () => { if (performance.now() - last > (small ? 300 : 80)) { last = performance.now(); trim(); } };
  map.on('move', soon); map.on('render', () => { if (performance.now() < fresh) soon(); }); map.on('idle', trim);
  const near = (p, layers, r) => map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], {layers});
  const best = (p, r) => {
    const d = f => { const q = map.project(f.geometry.coordinates); return Math.hypot(q.x - p.x, q.y - p.y); };
    return near(p, TAP, r).filter(f => !f.properties.cluster || map.getZoom() >= 5 || !atRim(f)).sort((a, b) => d(a) - d(b) || TAP.indexOf(a.layer.id) - TAP.indexOf(b.layer.id))[0];
  };
  map.on('click', async e => {
    const f = best(e.point, matchMedia('(pointer:coarse)').matches ? 20 : 11);
    if (f?.properties.cluster) {
      const s = map.getSource(f.source), id = f.properties.cluster_id, [kids, z] = await Promise.all([s.getClusterLeaves(id, 300, 0), s.getClusterExpansionZoom(id)]);
      onList(kids.map(k => k.properties.id)); map.easeTo({center: f.geometry.coordinates, zoom: z <= 11 ? Math.min(z + 0.3, 11) : Math.max(map.getZoom(), 7), padding: pad(), duration: calm ? 0 : 500}); return;
    }
    if (f) return onPick(f.properties.id);
    if (onArea?.(e)) return;
    // Areas overlap, so a tap that lands in several offers all of them, smallest first.
    const a = [...new Set(near(e.point, AREA, 3).sort((p, q) => (p.properties.size || 0) - (q.properties.size || 0)).map(q => q.properties.id))]; if (a.length > 1) return onList(a); if (a.length) return onPick(a[0]);
    onZoneless();
  });
  map.on('mousemove', e => { map.getCanvas().style.cursor = best(e.point, 9) || near(e.point, AREA, 1)[0] ? 'pointer' : ''; });

  /** What a chosen item covers: the circle or areas it is somewhere inside of, or where the fighting is. Null for a known spot. */
  function areaOf(x) {
    if (!x || !Number.isFinite(x.lat)) return null; const disc = (q, r) => poly(circle(q.lon, q.lat, r));
    if (x.isConflict) return fc((x.zones?.length ? x.zones : [{...x, radiusKm: 150}]).map(z => disc(z, z.radiusKm || 100)));
    const r = x.live && !x.near || x.isBase ? 0 : x.fix?.radiusKm ?? x.radiusKm ?? 0; return r >= 8 ? fc([disc(x, r)]) : null;
  }
  // The corners of an area (for an estimate, the inner part where it is as likely as not), as one stretch of longitude around the item. An estimate can name seas on both sides of the world, and then only the part around its marker is meant.
  function around(x, area) {
    const all = area?.features || [], core = all.filter(f => f.properties.share === 0.5), near = o => x.lon + ((o - x.lon + 540) % 360 + 360) % 360 - 180, parts = (core.length ? core : all).flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map(c => c[0])).map(r => r.map(([o, a]) => [near(o), a]));
    const gap = r => Math.min(...r.map(([o, a]) => Math.hypot(o - x.lon, a - x.lat))), close = parts.filter(r => r.every(([o]) => Math.abs(o - x.lon) < 60)).sort((a, b) => gap(a) - gap(b)); return (x.x === 'est' && !x.air ? close.filter((r, i) => !i || gap(r) < 12) : close).flat();
  }
  // A house with the number of aircraft and ships that belong there. Dotted: they exist, but nobody names their base or port.
  const houseOf = x => ({icon: `grp|home|${nation(x.country)}|${x.x === 'natl' ? 'dots' : 'solid'}|${shortNum(x.n)}|${codeNumber(x.country) ? codeNumber(x.country) + '.' : ''}`, op: 1, n: x.n, rank: x.n, tone: nation(x.country), country: x.country});
  const markerOf = x => {
    if (x.isSocial) return {icon: 'report|ink|open', op: 1};
    if (x.x === 'nuke') return {icon: `${x.plain ? 'base' : 'nuke'}|${nation(x.operator)}|${x.precision === 'area' ? 'open' : 'solid'}`, op: 1, count: x.count || ''};
    if (x.n && (x.x === 'natl' || x.x === 'home')) return houseOf(x);
    if (x.x === 'home') return {icon: `${x.army ? 'ground' : 'home'}|${nation(x.country)}|solid`, op: 1};
    if (x.x === 'est') return {icon: `${x.air ? 'aircraft' : shape(x.kind)}|${nation(x.country)}|dots`, op: 0.4 + 0.6 * x.p, name: `Estimated: ${x.name}`};
    if (x.x === 'stake') return {icon: 'base|ink|solid', op: 1};
    if (x.x === 'missile') return {icon: `missile|${nation(x.operator)}|solid`, op: 1};
    if (x.x === 'sight') return {icon: `surface|${nation(x.country)}|open`, op: freshness(x.age ?? 0)};
    if (x.x) return {icon: 'event|ink|open', op: 1};
    if (x.isRadar) return {icon: 'contact|ink|open', op: 1};
    if (x.isBase) return {icon: `base|${nation(x.nat)}|solid`, op: 1};
    if (x.isEvent) return {icon: `event|${x.cls === 'fight' ? 'fight' : x.cls === 'signal' ? 'tension' : 'ink'}|${x.precision === 'area' || x.quiet ? 'open' : 'solid'}`, op: 1};
    if (x.lastSeen) return {icon: `aircraft|${nation(x.country)}|open`, op: 0.6};
    if (x.live) return {icon: `${x.layer === 'ship' ? 'surface' : 'aircraft'}|${nation(x.country)}|${x.near ? 'open' : 'solid'}`, op: x.old || x.ended ? 0.55 : 1, rot: x.hdg ?? 0};
    return {icon: `${shape(x.kind)}|${nation(x.country)}|${x.fix?.precision === 'area' ? 'open' : 'solid'}`, op: freshness(x.fix?.age ?? 0)};
  };
  const feat = x => {
    const of = x.isEvent || x.isSocial || x.isRadar ? '' : x.operator || x.nat || x.country, m = markerOf(x), [kind, tone, fill] = m.icon.split('|'), heli = isHeli(x.type) && x.layer !== 'ship';
    const model = models && !['home', 'natl', 'est'].includes(x.x) && !x.isBase && !x.isEvent && (fill === 'solid' || x.lastSeen) ? models.shapeOf(kind === 'aircraft' ? heli ? 'heli' : kind : x.kind || kind, x.type, x.country) : null;
    return pt(x.lon, x.lat, {id: x.id, name: x.short || x.name, tone, nat: codeNumber(of), flag: hasFlag(of) && !m.icon.startsWith('grp|') ? `flag|${of}` : '', kind: heli ? 'heli' : x.kind || '', ...m, ...(model ? {shape: model, wake: !!x.live && x.layer === 'ship' && x.kt >= 3} : {})});
  };
  const parts = {}; let joining = false;
  return {
    map, calm, outline, settled, rest: () => atRest(map), wars: ask('wars'), trails: ask('trails'),
    /** Adds the parts that can wait. Once is enough. */
    dress: () => { asked.done ??= dress().catch(() => {}); return asked.done; },
    set(id, list) {
      list = list.filter(x => Number.isFinite(x.lat) && Number.isFinite(x.lon)); if (!AFLOAT.includes(id)) return put(id, fc(list.map(feat)));
      if (id === 'carrier') { put('carrier', fc(list.filter(atSea).map(feat))); list = list.filter(x => !atSea(x)); }
      // The layers are handed over one after the other, so they are joined once, after the last.
      parts[id] = list.map(feat); if (!joining) { joining = true; queueMicrotask(() => { joining = false; put('sea', fc(Object.values(parts).flat())); }); }
    },
    sats(list) { put('sat', fc(list.map(s => pt(s.lon, s.lat, {id: s.id, name: s.name, icon: 'sat|ink|open', op: 1})))); },
    zones(conflicts, named = () => true) {
      const z = conflicts.flatMap(c => (c.mapped ? [] : c.zones?.length ? c.zones : [{lat: c.lat, lon: c.lon, radiusKm: 150}]).map(q => ({c, q, fighting: ['war', 'active'].includes(q.status || c.status)})));
      put('zones', fc(z.map(({c, q, fighting}) => poly(circle(q.lon, q.lat, q.radiusKm || 100), {id: c.id, fighting}))));
      put('zone-names', fc(conflicts.filter(c => !c.unnamed && named(c)).map(c => pt(c.lon, c.lat, {id: c.id, name: c.name, mapped: !!c.mapped, fighting: ['war', 'active'].includes(c.status)}))));
    },
    past(on) { from('event', on ? 0 : CLOSER.event); },
    /** Areas: {id, name, long, rings, lines, color, op, line, size}. Names sit at lat and lon. */
    areas(list) {
      put('area', fc(list.flatMap(a => { const p = {id: a.id, color: a.color, op: a.op ?? 0, line: a.line || '', size: a.size || 0, z: a.z || 0}; return [...(a.rings || []).map(r => poly(r, p)), ...(a.lines || []).map(l => lineF(l, p))]; })));
      put('area-name', fc(list.filter(a => a.name).map(a => pt(a.lon, a.lat, {id: a.id, name: a.name, long: a.long || a.name}))));
    },
    troops(list) { put('troops', fc(list.map(c => pt(c.lon, c.lat, {id: c.id, n: c.activeDuty, color: COLOR[nation(c.nat)], label: c.activeDuty.toLocaleString('en')})))); },
    buildups(list) { put('buildup', fc(list.map(b => poly(circle(b.lon, b.lat, b.radiusKm || 200), {id: b.id, size: b.radiusKm || 200})))); put('buildup-names', fc(list.map(b => pt(b.lon - (b.radiusKm || 200) / 111.2 / Math.cos(b.lat * Math.PI / 180), b.lat, {id: b.id, name: b.title || b.name})))); },
    social(list) { put('social', fc(list.map(s => poly(circle(s.lon, s.lat, Math.max(15, s.radiusKm || 15), 36), {id: s.id, r: s.radiusKm || 15})))); this.set('social-dot', list); },
    radar(areas) {
      const box = ([x0, y0, x1, y1]) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]);
      put('radar-box', fc(areas.map(a => box(a.box))));
      put('radar-name', fc(areas.map(a => pt(a.box[0], a.box[3], {id: a.id, n: `${a.found.length} ships by radar, ${agoMin(a.seen, Date.now())}`}))));
      put('radar', fc(areas.flatMap(a => a.found.map(s => pt(s.lon, s.lat, {id: s.id, big: s.lengthM >= 150, op: s.seenBefore >= 2 ? 0.5 : 1})))));
    },
    night(t) { if (Math.abs(t - (have.nightAt || 0)) > 3e5) { have.nightAt = t; put('night', nightShade(t, small ? [-4] : undefined)); } },
    select(x, fixes, area = areaOf(x)) {
      const g = id => map.getSource(id), none = fc([]);
      if (!x || !Number.isFinite(x.lat)) { for (const i of ['sel', 'sel-line', 'sel-area']) g(i).setData(none); return; }
      if (g('sel').shown !== x.id) { g('sel').shown = x.id; map.setPaintProperty('sel-ring', 'circle-radius', 44, {validate: false}); requestAnimationFrame(() => map.setPaintProperty('sel-ring', 'circle-radius', 21)); }
      g('sel').setData(x.isConflict || x.isBuildup || x.isRadarArea || (x.x && (x.ring || x.n || !['nuke', 'stake', 'sight', 'missile', 'est', 'home', 'natl'].includes(x.x))) ? none : fc([feat(x)]));
      g('sel-area').setData(area || none);
      const line = (fixes || []).map(f => [f.lon, f.lat]);
      for (let i = 1; i < line.length; i++) { while (line[i][0] - line[i - 1][0] > 180) line[i][0] -= 360; while (line[i][0] - line[i - 1][0] < -180) line[i][0] += 360; }
      // Solid up to the last signal, dashed from there to where it probably is now.
      const guess = x.signal && [[x.signal.lon, x.signal.lat], [x.lon + 360 * Math.round((x.signal.lon - x.lon) / 360), x.lat]];
      g('sel-line').setData(fc([line.length > 1 && lineF(line, {real: !!x.live}), guess && lineF(guess, {real: false})].filter(Boolean)));
    },
    /** Whether a marker drawn at a would move on screen, by about a pixel, if drawn at b. Markers out of view don't count. */
    shifts(a, b) {
      const z = map.getZoom(), km = Math.hypot(a.lat - b.lat, ((a.lon - b.lon + 540) % 360 - 180) * Math.cos(b.lat * Math.PI / 180)) * 111.2;
      return km * 2 ** z > 78.3 * Math.cos(b.lat * Math.PI / 180) && (z < 3 || map.getBounds().contains([b.lon, b.lat]));
    },
    /** Brings a chosen item and its whole area into the part of the map the panels leave free. After a tap on the map it moves only if something would be hidden, and never zooms in. */
    fit(x, area = areaOf(x), tapped, also = []) {
      const p = pad(), c = map.getContainer(), box = {l: (p.left || 0) + 16, t: (p.top || 0) + 16, r: c.clientWidth - (p.right || 0) - 16, b: c.clientHeight - (p.bottom || 0) - 16}, w = Math.max(80, box.r - box.l - (also.length ? 96 : 0)), h = Math.max(80, box.b - box.t), now = map.getZoom(); // named places need room beside them for the name
      const pts = [...around(x, area), ...also], rad = Math.PI / 180, own = !pts.length, all = own ? [[x.lon, x.lat]] : pts;
      const lons = all.map(q => q[0]), lats = all.map(q => q[1]), mid = [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2];
      // How far the area reaches from its middle as seen from above, in Earth radii. Then the zoom at which that fits.
      let ex = 1e-4, ey = 1e-4; for (const [o, a] of all) { const d = (o - mid[0]) * rad, f = a * rad, g = mid[1] * rad; ex = Math.max(ex, Math.abs(Math.cos(f) * Math.sin(d))); ey = Math.max(ey, Math.abs(Math.cos(g) * Math.sin(f) - Math.sin(g) * Math.cos(f) * Math.cos(d))); }
      const fits = Math.log2(Math.min(w / ex, h / ey) / 2 * 2 * Math.PI * Math.cos(mid[1] * rad) / 512), at = map.getCenter(), seen = ([o, a]) => { const q = map.project([o, a]), away = Math.sin(a * rad) * Math.sin(at.lat * rad) + Math.cos(a * rad) * Math.cos(at.lat * rad) * Math.cos((o - at.lng) * rad); return away > 0.35 && q.x > box.l && q.x < box.r && q.y > box.t && q.y < box.b; };
      // A place behind the globe still projects to a spot on the screen, so how far it is from the middle counts too.
      if (tapped && all.every(seen) && (own || fits > now - 0.05)) return;
      const zoom = tapped ? Math.min(now, fits) : own ? Math.max(Math.min(now, 9), x.isRadar ? 8 : x.live ? 5.5 : 5.2) : Math.min(fits, x.isRadarArea ? 6.6 : 6.5);
      map.easeTo({center: mid, zoom: Math.max(1, zoom), padding: p, duration: calm ? 0 : tapped ? 450 : 900});
    },
    region(center, zoom, pad) { map.easeTo({center, zoom, padding: pad, duration: calm ? 0 : 900}); },
    /** Puts the middle of the view back in the middle of what the panels leave free. */
    settle() { map.easeTo({padding: pad(), duration: calm ? 0 : 250}); },
    flat(on) { lean.flat = earth.flat = on; map.setProjection({type: on ? 'mercator' : 'globe'}); map.jumpTo({zoom: map.getZoom(), pitch: on ? 0 : 1}); earth.rise(); },
    show(id, on) { for (const l of of(id)) map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none'); },
  };
}
