import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chanceText, wordFor, stepOf, areaList, kindOf, staleDays, aside} from './risk.js';
const places = JSON.parse(readFileSync(new URL('../../data/warnings/places.json', import.meta.url)));
test('a chance is never written as certain or as nothing', () => {
  assert.equal(chanceText(0), 'Under 5%'); assert.equal(chanceText(1), 'Over 95%'); assert.equal(chanceText(0.34), 'About 35%');
  assert.equal(wordFor(0.34), 'Possible'); assert.equal(wordFor(1), 'Almost certain');
});
test('shading: no estimate and US areas stay unshaded, Cuba uses its level', () => {
  assert.deepEqual([{p: null}, {p: 0.01}, {p: 0.1}, {p: 0.4}, {p: 0.8}, {p: 0.99}, {level: 3}, {say: 'x'}].map(stepOf), [0, 0, 1, 2, 3, 4, 3, 0]);
});
test('Cuba and the US are still listed when the regional estimates are missing', () => {
  const l = areaList(null, places); assert.equal(l.filter(a => a.country === 'CU').length, 16); assert.equal(l.filter(a => a.country === 'US')[0].id, 'US-GTMO');
});
test('places near the front get their own kinds of attack, the rest the general text', () => {
  assert.match(kindOf({id: 'UA-65', country: 'UA'}, places.kinds), /glide bombs/); assert.match(kindOf({id: 'UA-46', country: 'UA'}, places.kinds), /^Long-range/); assert.match(kindOf({id: 'RU-TOM', country: 'RU'}, places.kinds), /debris/);
});
test('data that stopped arriving is called old', () => { const now = Date.parse('2026-12-27T00:00:00Z'); assert.equal(staleDays('2026-12-26T00:00:00Z', now), 0); assert.equal(staleDays('2026-12-20T00:00:00Z', now), 7); });

test('areas that step aside come back, and empty ones stay off', () => {
  const seen = {'war-ground': 'visible', 'zone-fill': undefined, 'area-fill': 'none'};
  const map = {getLayer: l => l in seen, getLayoutProperty: l => seen[l], setLayoutProperty: (l, _, v) => { seen[l] = v; }};
  aside(map, false); assert.deepEqual(seen, {'war-ground': 'visible', 'zone-fill': undefined, 'area-fill': 'none'});
  aside(map, true); aside(map, true); assert.deepEqual(Object.values(seen), ['none', 'none', 'none']);
  aside(map, false); assert.deepEqual(seen, {'war-ground': 'visible', 'zone-fill': 'visible', 'area-fill': 'none'});
});
