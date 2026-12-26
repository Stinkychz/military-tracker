import test from 'node:test';
import assert from 'node:assert/strict';
import { shipWarnings } from '../official/parse.mjs';
import { expires, firingAreas, near, shapes } from '../firing/areas.mjs';
const NOW = Date.UTC(2026, 11, 26, 20), URLS = { HYDROPAC: 'https://msi.nga.mil/x' };
const list = (...w) => shipWarnings('HYDROPAC IN FORCE AS OF 261450Z DEC 26.\n\n' + w.join('\n\n') + '\n', NOW);
const BENGAL = '251200Z DEC 26\nHYDROPAC 4001/26(63).\nBAY OF BENGAL.\n1. HAZARDOUS OPERATIONS, ROCKET LAUNCHING\n   280300Z TO 280900Z DEC IN AREAS BOUND BY:\n   A. 20-00.00N 087-00.00E, 20-00.00N 088-00.00E,\n   19-00.00N 088-00.00E.\n   B. 10-00.00N 089-00.00E, 10-00.00N 090-00.00E,\n   09-00.00N 090-00.00E, 09-00.00N 089-00.00E.\n2. CANCEL THIS MSG 281000Z DEC 26.';
const CIRCLE = '241200Z DEC 26\nHYDROPAC 4000/26(62).\nARABIAN SEA.\n1. GUNNERY EXERCISES WITHIN 10 MILES OF\n   24-30.00N 066-00.00E.';
const OVER = '201200Z DEC 26\nHYDROPAC 3990/26(62).\n1. GUNNERY IN AREA BOUND BY\n   24-00.00N 066-00.00E, 24-00.00N 067-00.00E,\n   23-00.00N 067-00.00E.\n2. CANCEL THIS MSG 251000Z DEC 26.';
const LIGHT = '201200Z DEC 26\nHYDROPAC 3991/26(62).\n1. LIGHT UNLIT IN 24-00.00N 066-00.00E.';

test('lettered areas stay separate shapes', () => {
  const [a] = firingAreas([list(BENGAL)], NOW, URLS);
  assert.deepEqual(a.shapes.map((s) => s.polygon.length), [3, 4]);
  assert.deepEqual(a.shapes[0].polygon[0], [20, 87]);
  assert.equal(a.kind, 'space'); assert.equal(a.expires, '2026-12-28T10:00:00.000Z'); assert.equal(a.url, URLS.HYDROPAC);
});
test('a radius in nautical miles becomes a circle in km', () => {
  const [a] = firingAreas([list(CIRCLE)], NOW, URLS);
  assert.deepEqual(a.shapes, [{ centre: [24.5, 66], radiusKm: 18.5 }]); assert.equal(a.expires, null);
});
test('cancelled warnings and ordinary hazards are left out', () => {
  assert.deepEqual(firingAreas([list(OVER, LIGHT)], NOW, URLS), []);
});
test('points without a stated boundary are not joined into an area', () => {
  assert.ok(shapes('GUNNERY AT 24-00.00N 066-00.00E 25-00.00N 066-00.00E 25-00.00N 067-00.00E').every((s) => s.centre && s.radiusKm === null));
});
test('the last cancel time wins when paragraphs end separately', () => {
  assert.equal(expires('CANCEL PARAGRAPH 1 261000Z DEC 26. CANCEL THIS MSG 281000Z DEC 26.'), Date.UTC(2026, 11, 28, 10));
});
test('radii written as words, listed after the letters, are read', () => {
  const s = shapes('HAZARDOUS OPERATIONS IN AREAS WITHIN: A. THREE MILES OF 12-48.00S 045-23.00E. B. ONE MILE OF 13-04.75S 045-15.22E.');
  assert.deepEqual(s, [{ centre: [-12.8, 45.3833], radiusKm: 5.6 }, { centre: [-13.0792, 45.2537], radiusKm: 1.9 }]);
});
test('a bounded area followed by a small circle keeps both', () => {
  const s = shapes('MISSILE OPERATIONS IN AREAS: A. BOUND BY 35-36.00N 024-07.00E, 36-18.00N 024-07.00E, 36-18.00N 025-59.00E. B. WITHIN ONE MILE OF 35-32.00N 024-13.00E.');
  assert.equal(s[0].polygon.length, 3); assert.equal(s[1].radiusKm, 1.9);
});
test('a trackline is a line, not an area', () => {
  assert.equal(shapes('ALONG TRACKLINE JOINING 21-03.82S 054-57.81E, 20-54.03S 055-16.23E, 20-53.39S 055-20.83E.')[0].line.length, 3);
});
test('areas off a known test range say so', () => {
  assert.match(near([{ polygon: [[20.95, 86.9], [21.2, 87.4], [21.5, 87.7]] }]), /Chandipur/);
  assert.equal(near([{ centre: [15, 73], radiusKm: 5 }]), null);
});
