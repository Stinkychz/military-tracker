import test from 'node:test'; import assert from 'node:assert/strict'; import {plan} from './plan.js';
test('the plan keeps layers in the order a real map would', () => {
  const p = plan({sources: {}, layers: [{id: 'bg'}]});
  p.addSource('s', {type: 'geojson'}); p.addLayer({id: 'a', source: 's'}); p.addLayer({id: 'b', source: 't'}); p.addLayer({id: 'c', source: 's'}, 'a'); assert.deepEqual(p.style.layers.map(l => l.id), ['bg', 'c', 'a', 'b']);
  p.moveLayer('c', 'b'); assert.deepEqual(p.style.layers.map(l => l.id), ['bg', 'a', 'c', 'b']);
  p.setLayoutProperty('a', 'text-size', 3); p.setPaintProperty('a', 'text-color', 'red'); p.setLayerZoomRange('a', 5, 24); p.hide('s');
  assert.deepEqual(p.getLayer('a'), {id: 'a', source: 's', layout: {'text-size': 3, visibility: 'none'}, paint: {'text-color': 'red'}, minzoom: 5, maxzoom: 24}); assert.equal(p.getLayer('b').layout, undefined);
  assert.throws(() => p.addLayer({id: 'a'}));
});
