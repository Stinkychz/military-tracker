import {fc, pt, poly, lineF, circle, nation, DAY} from './util.js';
import {drawIcon, isHeli, COLOR} from './icons.js';
import {freshness} from './data.js';
const SEA = '#0e2831', LAND = '#28474f', FONT = ['Saira Semi Condensed'];
const SEAS = [['North Atlantic Ocean', -40, 34, 1], ['South Atlantic Ocean', -15, -28, 1], ['North Pacific Ocean', -160, 32, 1], ['South Pacific Ocean', -125, -28, 1], ['Indian Ocean', 78, -22, 1], ['Arctic Ocean', 0, 84, 1], ['Mediterranean Sea', 18, 35, 3], ['Black Sea', 34.5, 43.2, 3], ['Red Sea', 38, 20, 3], ['Arabian Sea', 65, 14, 2.5], ['Persian Gulf', 51.5, 27, 4], ['Gulf of Oman', 59, 24.6, 4.5], ['Gulf of Aden', 48, 12.2, 4], ['Bay of Bengal', 88, 14, 3], ['South China Sea', 113.5, 12, 2.5], ['East China Sea', 125.5, 29, 3.5], ['Yellow Sea', 123, 35.8, 4], ['Sea of Japan', 135, 40, 3.2], ['Philippine Sea', 132, 19, 2.5], ['Sea of Okhotsk', 149, 54, 3], ['Bering Sea', -178, 58, 3], ['Baltic Sea', 19.5, 57, 4], ['North Sea', 3, 56.5, 3.5], ['Norwegian Sea', 2, 67.5, 3], ['Barents Sea', 40, 74.5, 3], ['Caribbean Sea', -75, 15, 2.8], ['Gulf of Mexico', -90, 25, 3], ['Coral Sea', 154, -17, 3]];
// Whole-world views drop these, or they bury the ships and each other. Looking back, events are the story and always show.
export const CLOSER = {est: 2.6, estair: 4, nuke: 2.2, missile: 3, sight: 2.2, event: 2.2, sub: 1.9, signal: 1.9, 'social-dot': 2.2, radar: 4.4};
// Nothing on the map may overlap: where markers or names meet, the one listed first here stays and the rest wait until there is room, closer in.
export const PRIORITY = ['buildup-names', 'carrier', 'aircraft', 'sub', 'ship', 'event', 'zone-names', 'nuke', 'sight', 'missile', 'unit', 'troops-n', 'social-dot', 'est', 'base', 'home', 'army', 'parked', 'estair', 'signal', 'sat', 'site', 'area-name', 'names', 'seas'];
const CLUSTERED = ['aircraft', 'home', 'army', 'estair', 'est', 'missile', 'nuke', 'sight', 'parked', 'social-dot', 'signal', 'ship', 'sub', 'unit', 'event', 'carrier'];

function nightRing(t) {
  // Solar position good to about half a degree, which is finer than the shading.
  const d = t / DAY + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * d) * Math.PI / 180;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * Math.PI / 180, e = 0.40909;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const sun = ((ra * 180 / Math.PI - (280.46062 + 360.98564737 * d)) % 360 + 540) % 360 - 180, ring = [];
  for (let x = -180; x <= 180; x += 3) ring.push([x, Math.atan(-Math.cos((x - sun) * Math.PI / 180) / Math.tan(dec || 1e-6)) * 180 / Math.PI]);
  const pole = dec > 0 ? -90 : 90; return [...ring, [180, pole], [-180, pole], ring[0]];
}
function hatch() {
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.strokeStyle = COLOR.ink; g.globalAlpha = 0.75; g.lineWidth = 2;
  for (const o of [-16, 0, 16]) { g.beginPath(); g.moveTo(o, 16); g.lineTo(o + 16, 0); g.stroke(); } return g.getImageData(0, 0, 16, 16);
}
export async function createMap(node, {onPick, onList, onZoneless, pad = () => ({})}) {
  await document.fonts.load('500 16px "Saira Semi Condensed"').catch(() => {});
  const small = matchMedia('(max-width:760px)').matches;
  const map = new maplibregl.Map({
    container: node, center: small ? [-72, 25] : [-55, 30], zoom: small ? 1.6 : 2.4, minZoom: 0.6, maxZoom: 13, attributionControl: false, dragRotate: false, pitchWithRotate: false, fadeDuration: 150, maxPitch: 0,
    style: {version: 8, projection: {type: 'globe'}, sources: {}, sky: {'sky-color': '#0b1a1f', 'horizon-color': '#4f8d99', 'fog-color': '#0b1a1f', 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.45, 5, 0.3, 7, 0]}, layers: [{id: 'bg', type: 'background', paint: {'background-color': SEA}}]},
  });
  map.touchZoomRotate.disableRotation(); map.keyboard.enable();
  map.on('styleimagemissing', e => { if (e.id.includes('|') && !map.hasImage(e.id)) map.addImage(e.id, drawIcon(e.id), {pixelRatio: e.id.endsWith('|group') ? 3.1 : 2}); });
  await new Promise(r => map.isStyleLoaded() ? r() : map.once('load', r));
  const src = (id, data = fc([]), more = {}) => map.addSource(id, {type: 'geojson', data, ...more});
  const lay = (id, type, source, paint = {}, layout = {}, more = {}) => map.addLayer({id, type, source, paint, layout, ...more});
  map.addImage('hatch', hatch(), {pixelRatio: 2});
  const countries = async n => { const t = await (await fetch(`geo/countries-${n}.json`)).json(); return topojson.feature(t, t.objects.countries); };

  src('land'); lay('land', 'fill', 'land', {'fill-color': LAND, 'fill-antialias': false}); lay('border', 'line', 'land', {'line-color': '#5f8a93', 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 6, 1.2]});
  const grid = []; for (let x = -180; x < 180; x += 15) grid.push(lineF(Array.from({length: 33}, (_, i) => [x, -80 + i * 5]))); for (let y = -75; y <= 75; y += 15) grid.push(lineF(Array.from({length: 73}, (_, i) => [-180 + i * 5, y])));
  src('grid', fc(grid)); lay('grid', 'line', 'grid', {'line-color': '#7fb3bd', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.13, 6, 0.05], 'line-width': 0.6});
  src('night'); lay('night', 'fill', 'night', {'fill-color': '#02080a', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.42, 7, 0.12], 'fill-antialias': false});
  // Zones go under everything that can be tapped.
  src('zones'); lay('zone-fill', 'fill', 'zones', {'fill-color': COLOR.fight, 'fill-opacity': 0.26}, {}, {filter: ['==', ['get', 'fighting'], true]});
  lay('zone-line', 'line', 'zones', {'line-color': COLOR.fight, 'line-width': 1.6}, {}, {filter: ['==', ['get', 'fighting'], true]});
  lay('zone-tension', 'line', 'zones', {'line-color': COLOR.tension, 'line-width': 1.8, 'line-dasharray': [4, 3]}, {}, {filter: ['==', ['get', 'fighting'], false]});
  // Announced, searched, watched and held areas share one source. Solid line = reported there, dashed = announced or approximate.
  src('area'); lay('area-fill', 'fill', 'area', {'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'op'], 'fill-antialias': false}, {}, {filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['>=', ['zoom'], ['get', 'z']]]});
  lay('area-line', 'line', 'area', {'line-color': ['get', 'color'], 'line-width': 1.4, 'line-opacity': 0.9}, {}, {filter: ['==', ['get', 'line'], 'solid']});
  lay('area-dash', 'line', 'area', {'line-color': ['get', 'color'], 'line-width': 1.6, 'line-dasharray': [4, 3]}, {}, {filter: ['all', ['==', ['get', 'line'], 'dash'], ['>=', ['zoom'], ['get', 'z']]]});
  src('social'); lay('social', 'fill', 'social', {'fill-pattern': 'hatch', 'fill-opacity': ['case', ['>', ['get', 'r'], 100], 0.25, 0.7]}, {}, {filter: ['any', ['>', ['get', 'r'], 100], ['>=', ['zoom'], 5]]}); lay('social-line', 'line', 'social', {'line-color': COLOR.ink, 'line-width': 1, 'line-opacity': ['case', ['>', ['get', 'r'], 100], 0.45, 0.9]}, {}, {filter: ['any', ['>', ['get', 'r'], 100], ['>=', ['zoom'], 5]]});
  src('buildup'); lay('buildup-fill', 'fill', 'buildup', {'fill-color': COLOR.ink, 'fill-opacity': 0.07}); lay('buildup', 'line', 'buildup', {'line-color': COLOR.ink, 'line-width': 2, 'line-dasharray': [0.4, 2.2]}, {'line-cap': 'round'});
  src('names'); lay('names', 'symbol', 'names', {'text-color': '#b4cdd0', 'text-halo-color': LAND, 'text-halo-width': 1.2, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 5.5, 1, 7, 0]}, {'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 1.5, 11, 5, 15], 'text-max-width': 7});
  src('seas', fc(SEAS.map(([n, x, y, z]) => pt(x, y, {n, z})))); lay('seas', 'symbol', 'seas', {'text-color': '#7fb0ba', 'text-halo-color': SEA, 'text-halo-width': 1}, {'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 1.5, 11, 5, 16], 'text-letter-spacing': 0.06, 'text-max-width': 8}, {filter: ['>=', ['zoom'], ['get', 'z']]});
  src('zone-names'); lay('zone-names', 'symbol', 'zone-names', {'text-color': ['case', ['get', 'fighting'], '#ffb3a3', '#ffdc97'], 'text-halo-color': SEA, 'text-halo-width': 1.6}, {'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 14, 'text-max-width': 9, 'text-variable-anchor': ['bottom', 'top', 'left', 'right'], 'text-radial-offset': 0.4});

  // The name stands at the circle's left edge, clear of the markers inside, and is never dropped for a lesser name.
  src('buildup-names'); lay('buildup-names', 'symbol', 'buildup-names', {'text-color': COLOR.ink, 'text-halo-color': SEA, 'text-halo-width': 1.6}, {'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 14, 'text-max-width': 9, 'text-anchor': 'right', 'text-justify': 'right', 'text-offset': [-0.5, 0], 'text-allow-overlap': true});

  src('area-name'); lay('area-name', 'symbol', 'area-name', {'text-color': COLOR.ink, 'text-halo-color': SEA, 'text-halo-width': 1.6, 'text-opacity': 1}, {'text-field': ['step', ['zoom'], '', 4, ['get', 'name'], 5.5, ['get', 'long']], 'text-font': FONT, 'text-size': 13, 'text-max-width': 11});

  // Radar finds are plain rings with no flag colour, because radar can't tell whose ship it is. The dashed box is the sea that was searched.
  src('radar-box'); lay('radar-box', 'line', 'radar-box', {'line-color': COLOR.dim, 'line-width': 1, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 2, 0.35, 5, 0.8], 'line-dasharray': [3, 3]});
  src('radar-name'); lay('radar-name', 'symbol', 'radar-name', {'text-color': COLOR.ink, 'text-halo-color': SEA, 'text-halo-width': 1.6}, {'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 13, 'text-anchor': 'bottom-left', 'text-offset': [0, -0.2], 'text-max-width': 20}, {minzoom: CLOSER.radar});
  src('radar'); lay('radar', 'circle', 'radar', {'circle-radius': ['interpolate', ['linear'], ['zoom'], 4.4, ['case', ['get', 'big'], 1.8, 1.1], 9, ['case', ['get', 'big'], 6, 4]], 'circle-color': '#071317', 'circle-opacity': 0.7, 'circle-stroke-color': COLOR.ink, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 4.4, 0.8, 9, 1.8], 'circle-stroke-opacity': ['get', 'op']}, {}, {minzoom: CLOSER.radar});

  src('sel-area'); lay('sel-area', 'fill', 'sel-area', {'fill-color': COLOR.ink, 'fill-opacity': 0.08}); lay('sel-area-line', 'line', 'sel-area', {'line-color': COLOR.ink, 'line-width': 1.5, 'line-dasharray': [3, 2]});
  src('sel-line'); lay('sel-line', 'line', 'sel-line', {'line-color': COLOR.ink, 'line-width': 1.6, 'line-opacity': 0.85, 'line-dasharray': [2, 2]}, {}, {filter: ['!', ['get', 'real']]}); lay('sel-line-real', 'line', 'sel-line', {'line-color': COLOR.ink, 'line-width': 2}, {}, {filter: ['get', 'real']});

  // A name that is not shown yet must be empty, not see-through, or it would still push other markers away.
  const icon = (id, source, size, more = {}, opacity = ['get', 'op'], filter) => lay(id, 'symbol', source, {'icon-opacity': opacity, 'text-color': COLOR.ink, 'text-halo-color': '#071317', 'text-halo-width': 1.6, 'text-opacity': 1}, {'icon-image': ['get', 'icon'], 'icon-size': size, 'icon-allow-overlap': id === 'sel', 'icon-ignore-placement': id === 'sel', 'icon-padding': 1, 'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'rank'], ['get', 'point_count'], 0]], 'icon-rotate': ['coalesce', ['get', 'rot'], 0], 'icon-rotation-alignment': id === 'aircraft' ? 'map' : 'viewport', 'icon-pitch-alignment': 'viewport', 'text-field': more.at ? ['step', ['zoom'], '', more.at, ['get', 'name']] : ['get', 'name'], 'text-font': FONT, 'text-size': 13, 'text-optional': true, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.3, 'text-max-width': 10}, filter ? {filter} : {});
  const grow = (a, b) => ['interpolate', ['linear'], ['zoom'], 1, a, 7, b];
  src('troops'); lay('troops', 'circle', 'troops', {'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'n']], 10, 5, 235, 34], 'circle-color': ['get', 'color'], 'circle-opacity': 0.28, 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 1.4});
  lay('troops-n', 'symbol', 'troops', {'text-color': COLOR.ink, 'text-halo-color': '#071317', 'text-halo-width': 1.6}, {'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 13, 'symbol-sort-key': ['-', 0, ['get', 'n']]});
  src('site'); icon('site', 'site', 0.42, {at: 7.5}, 0.8); map.setLayerZoomRange('site', 5, 24);
  src('base'); icon('base', 'base', grow(0.35, 0.7), {at: 5.5}, 0.95);
  src('sat'); icon('sat', 'sat', grow(0.4, 0.6), {at: 4}, 0.9);
  for (const s of CLUSTERED) {
    src(s, fc([]), {cluster: true, clusterRadius: s === 'carrier' ? 26 : s === 'aircraft' ? 70 : s === 'nuke' || s === 'ship' ? 44 : 34, clusterMaxZoom: s === 'aircraft' ? 5 : 12, clusterProperties: {f: ['max', ['case', ['==', ['get', 'cls'], 'fight'], 1, 0]]}});
    icon(s, s, s === 'carrier' ? grow(0.78, 1) : s === 'nuke' ? grow(0.42, 0.9) : grow(0.6, 0.85), {at: s === 'carrier' ? 3 : 4.2}, ['get', 'op'], ['!', ['has', 'point_count']]);
    icon(s + '-many', s, 1, {}, 1, ['has', 'point_count']);
    const kind = {carrier: 'carrier', ship: 'surface', sub: 'sub', unit: 'ground', event: 'event', signal: 'event', parked: 'aircraft', aircraft: 'aircraft', nuke: 'nuke', missile: 'missile', home: 'home', army: 'ground', est: 'surface', estair: 'aircraft', sight: 'surface', 'social-dot': 'report'}[s];
    const pic = s === 'event' ? ['case', ['==', ['get', 'f'], 1], 'event|fight|open|group', 'event|ink|open|group'] : s === 'signal' ? 'event|tension|open|group' : `${kind}|ink|${s.startsWith('est') ? 'dots' : 'open'}|group`;
    // A group's marker and number are one piece of text, because only text can step aside to a free spot beside the group's middle. Images in text ignore scaling, hence the smaller 'group' ones.
    const many = {'icon-image': '', 'text-field': ['format', ['image', pic], {'vertical-align': 'center'}, ['to-string', ['get', 'point_count']], {'vertical-align': 'center'}], 'text-size': 14, 'text-optional': false, 'text-variable-anchor': ['center', 'left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'], 'text-radial-offset': 1};
    for (const k in many) map.setLayoutProperty(s + '-many', k, many[k]);
  }
  // The warhead range is what people look for, so it shows before the name does.
  map.setLayoutProperty('nuke', 'text-field', ['step', ['zoom'], '', 3, ['get', 'count'], 6, ['case', ['==', ['get', 'count'], ''], ['get', 'name'], ['concat', ['get', 'name'], '\n', ['get', 'count'], ' warheads']]]);
  const from = (s, z) => { for (const l of [s, s + '-many']) map.setLayerZoomRange(l, z, 24); }; for (const s in CLOSER) if (s !== 'radar') from(s, CLOSER[s]);
  src('sel'); lay('sel-ring', 'circle', 'sel', {'circle-radius': 19, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': COLOR.ink, 'circle-stroke-width': 2}); icon('sel', 'sel', 0.85, {}, 1); map.setLayoutProperty('sel', 'text-field', '');

  // The top layer gets its place first, so the order of the layers is the order of importance.
  for (const id of [...PRIORITY].reverse()) for (const l of [id + '-many', id]) if (map.getLayer(l)) map.moveLayer(l, 'sel-ring');

  countries('50m').then(d => map.getSource('land').setData(d)).catch(() => {});
  fetch('geo/names.json').then(r => r.json()).then(a => map.getSource('names').setData(fc(a.filter(x => x.n !== 'Fiji').map(x => pt(...(x.n === 'Russia' ? [98, 62] : x.p), {n: x.n === 'United States of America' ? 'United States' : x.n}))))).catch(() => {});

  // Close in, swap to the fine coastline and add streets, runways and place names from OpenFreeMap. The map still works if that host is down.
  let fine = false;
  const closeUp = () => {
    if (fine || map.getZoom() < 5) return; fine = true;
    countries('10m').then(d => map.getSource('land').setData(d)).catch(() => {});
    map.addSource('ofm', {type: 'vector', url: 'https://tiles.openfreemap.org/planet'});
    const v = (id, type, layer, paint, more = {}, layout = {}) => map.addLayer({id, type, source: 'ofm', 'source-layer': layer, minzoom: 7, paint, layout, ...more}, 'zone-fill');
    v('o-water', 'fill', 'water', {'fill-color': SEA});
    v('o-road', 'line', 'transportation', {'line-color': '#34515a', 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 13, 2.5]}, {filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]]});
    v('o-runway', 'line', 'aeroway', {'line-color': '#8fb0b5', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 10, 1.2, 14, 12]}, {filter: ['==', ['get', 'class'], 'runway']});
    v('o-place', 'symbol', 'place', {'text-color': '#a3bcbf', 'text-halo-color': LAND, 'text-halo-width': 1.4}, {filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]]}, {'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': FONT, 'text-size': 13});
    map.on('sourcedata', function ok(e) { if (e.sourceId === 'ofm' && e.tile) { map.off('sourcedata', ok); map.setPaintProperty('bg', 'background-color', ['step', ['zoom'], SEA, 7, LAND]); } });
  };
  map.on('zoom', closeUp);
  map.on('error', () => {}); // a failed tile or image must never stop the page

  const TAP = ['aircraft', 'aircraft-many', 'carrier', 'carrier-many', 'sub', 'sub-many', 'ship', 'ship-many', 'event', 'event-many', 'signal', 'signal-many', 'nuke', 'nuke-many', 'missile', 'missile-many', 'est', 'est-many', 'home', 'home-many', 'army', 'army-many', 'estair', 'estair-many', 'sight', 'sight-many', 'unit', 'unit-many', 'parked', 'parked-many', 'social-dot', 'social-dot-many', 'sat', 'base', 'site', 'troops', 'radar', 'radar-name'];
  const AREA = ['social', 'area-fill', 'area-line', 'area-dash', 'zone-fill', 'zone-names', 'buildup-names', 'buildup-fill'];
  const near = (p, layers, r) => map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], {layers});
  const best = (p, r) => {
    const d = f => { const q = map.project(f.geometry.coordinates); return Math.hypot(q.x - p.x, q.y - p.y); };
    return near(p, TAP, r).sort((a, b) => d(a) - d(b) || TAP.indexOf(a.layer.id) - TAP.indexOf(b.layer.id))[0];
  };
  map.on('click', async e => {
    const f = best(e.point, matchMedia('(pointer:coarse)').matches ? 20 : 11);
    if (f?.properties.cluster) {
      const s = map.getSource(f.source), id = f.properties.cluster_id, [kids, z] = await Promise.all([s.getClusterLeaves(id, 300, 0), s.getClusterExpansionZoom(id)]);
      onList(kids.map(k => k.properties.id)); if (z <= 11) map.easeTo({center: f.geometry.coordinates, zoom: Math.min(z + 0.3, 11), padding: pad(), duration: calm ? 0 : 500}); return;
    }
    if (f) return onPick(f.properties.id);
    // Areas overlap, so a tap that lands in several offers all of them, smallest first.
    const a = [...new Set(near(e.point, AREA, 3).sort((p, q) => (p.properties.size || 0) - (q.properties.size || 0)).map(q => q.properties.id))]; if (a.length > 1) return onList(a); if (a.length) return onPick(a[0]);
    onZoneless();
  });
  map.on('mousemove', e => { map.getCanvas().style.cursor = best(e.point, 9) || near(e.point, AREA, 1)[0] ? 'pointer' : ''; });
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

  const spread = new Map();
  const markerOf = x => {
    if (x.isSocial) return {icon: 'report|ink|open', op: 1};
    if (x.x === 'nuke') return {icon: `${x.plain ? 'base' : 'nuke'}|${nation(x.operator)}|${x.precision === 'area' ? 'open' : 'solid'}`, op: 1, count: x.count || ''};
    if (x.x === 'home') return {icon: `${x.army ? 'ground' : 'home'}|${nation(x.country)}|solid`, op: 1};
    if (x.x === 'est') return {icon: `${x.air ? 'aircraft' : x.kind}|${nation(x.country)}|dots`, op: 0.4 + 0.6 * x.p, name: `Estimated: ${x.name}`};
    if (x.x === 'missile') return {icon: `missile|${nation(x.operator)}|solid`, op: 1};
    if (x.x === 'sight') return {icon: `surface|${nation(x.country)}|open`, op: freshness(x.age ?? 0)};
    if (x.x) return {icon: 'event|ink|open', op: 1};
    if (x.isRadar) return {icon: 'contact|ink|open', op: 1};
    if (x.isBase) return {icon: `base|${nation(x.nat)}|solid`, op: 1};
    if (x.isEvent) return {icon: `event|${x.cls === 'fight' ? 'fight' : x.cls === 'signal' ? 'tension' : 'ink'}|${x.precision === 'area' || x.quiet ? 'open' : 'solid'}`, op: 1};
    if (x.lastSeen) return {icon: `${isHeli(x.type) ? 'heli' : 'aircraft'}|${nation(x.country)}|open`, op: 0.6};
    if (x.live) return {icon: `${x.layer === 'ship' ? 'surface' : isHeli(x.type) ? 'heli' : 'aircraft'}|${nation(x.country)}|solid`, op: x.old ? 0.55 : 1, rot: x.hdg ?? 0};
    return {icon: `${x.kind}|${nation(x.country)}|${x.fix?.precision === 'area' ? 'open' : 'solid'}`, op: freshness(x.fix?.age ?? 0)};
  };
  const feat = x => pt(x.lon, x.lat, {id: x.id, name: x.short || x.name, cls: x.cls || '', ...markerOf(x)});
  return {
    map, calm,
    set(id, list) { map.getSource(id)?.setData(fc(list.filter(x => Number.isFinite(x.lat) && Number.isFinite(x.lon)).map(feat))); },
    sats(list) { map.getSource('sat').setData(fc(list.map(s => pt(s.lon, s.lat, {id: s.id, name: s.name, icon: 'sat|ink|open', op: 1})))); },
    zones(conflicts) {
      const z = conflicts.flatMap(c => (c.zones?.length ? c.zones : [{lat: c.lat, lon: c.lon, radiusKm: 150}]).map(q => ({c, q, fighting: ['war', 'active'].includes(q.status || c.status)})));
      map.getSource('zones').setData(fc(z.map(({c, q, fighting}) => poly(circle(q.lon, q.lat, q.radiusKm || 100), {id: c.id, fighting}))));
      map.getSource('zone-names').setData(fc(conflicts.filter(c => !c.unnamed).map(c => pt(c.lon, c.lat, {id: c.id, name: c.name, fighting: ['war', 'active'].includes(c.status)}))));
    },
    past(on) { from('event', on ? 0 : CLOSER.event); },
    /** Areas: {id, name, long, rings, lines, color, op, line, size}. Names sit at lat and lon. */
    areas(list) {
      map.getSource('area').setData(fc(list.flatMap(a => { const p = {id: a.id, color: a.color, op: a.op ?? 0, line: a.line || '', size: a.size || 0, z: a.z || 0}; return [...(a.rings || []).map(r => poly(r, p)), ...(a.lines || []).map(l => lineF(l, p))]; })));
      map.getSource('area-name').setData(fc(list.filter(a => a.name).map(a => pt(a.lon, a.lat, {id: a.id, name: a.name, long: a.long || a.name}))));
    },
    troops(list) { map.getSource('troops').setData(fc(list.map(c => pt(c.lon, c.lat, {id: c.id, n: c.activeDuty, color: COLOR[nation(c.nat)], label: c.activeDuty.toLocaleString('en')})))); },
    buildups(list) { map.getSource('buildup').setData(fc(list.map(b => poly(circle(b.lon, b.lat, b.radiusKm || 200), {id: b.id, size: b.radiusKm || 200})))); map.getSource('buildup-names').setData(fc(list.map(b => pt(b.lon - (b.radiusKm || 200) / 111.2 / Math.cos(b.lat * Math.PI / 180), b.lat, {id: b.id, name: b.title || b.name})))); },
    social(list) { map.getSource('social').setData(fc(list.map(s => poly(circle(s.lon, s.lat, Math.max(15, s.radiusKm || 15), 36), {id: s.id, r: s.radiusKm || 15})))); this.set('social-dot', list); },
    radar(areas) {
      const box = ([x0, y0, x1, y1]) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]);
      map.getSource('radar-box').setData(fc(areas.map(a => box(a.box))));
      map.getSource('radar-name').setData(fc(areas.map(a => pt(a.box[0], a.box[3], {id: a.id, n: `${a.found.length} ships by radar`}))));
      map.getSource('radar').setData(fc(areas.flatMap(a => a.found.map(s => pt(s.lon, s.lat, {id: s.id, big: s.lengthM >= 150, op: s.seenBefore >= 2 ? 0.5 : 1})))));
    },
    night(t) { map.getSource('night').setData(poly(nightRing(t))); },
    select(x, fixes, area) {
      const g = id => map.getSource(id), none = fc([]);
      if (!x || !Number.isFinite(x.lat)) { for (const i of ['sel', 'sel-line', 'sel-area']) g(i).setData(none); return; }
      g('sel').setData(x.isConflict || x.isBuildup || x.isRadarArea || (x.x && (x.ring || !['nuke', 'sight', 'missile', 'est', 'home'].includes(x.x))) ? none : fc([feat(x)]));
      const r = x.live || x.isBase ? 0 : x.isBuildup || x.isConflict ? 0 : (x.fix?.radiusKm ?? x.radiusKm ?? 0);
      g('sel-area').setData(area || r >= 8 ? area || poly(circle(x.lon, x.lat, r)) : none);
      const line = (fixes || []).map(f => [f.lon, f.lat]);
      for (let i = 1; i < line.length; i++) { while (line[i][0] - line[i - 1][0] > 180) line[i][0] -= 360; while (line[i][0] - line[i - 1][0] < -180) line[i][0] += 360; }
      g('sel-line').setData(line.length > 1 ? lineF(line, {real: !!x.live}) : none);
    },
    fly(x, pad) {
      const r = x.fix?.radiusKm ?? x.radiusKm ?? 0, z = r > 400 ? 3.4 : r > 100 ? 4.4 : x.isRadar ? 8 : x.isRadarArea ? 6.6 : x.live ? 5.5 : 5.2;
      map.easeTo({center: [x.lon, x.lat], zoom: Math.max(Math.min(map.getZoom(), 9), z), padding: pad, duration: calm ? 0 : 900});
    },
    region(center, zoom, pad) { map.easeTo({center, zoom, padding: pad, duration: calm ? 0 : 900}); },
    flat(on) { map.setProjection({type: on ? 'mercator' : 'globe'}); },
    show(id, on) { for (const l of map.getStyle().layers) if (l.source === id) map.setLayoutProperty(l.id, 'visibility', on ? 'visible' : 'none'); },
  };
}
