import test from 'node:test'; import assert from 'node:assert/strict';
import {project, placed, ageText, LIMIT} from './motion.js';
const plane = {live: true, layer: 'aircraft', lat: 0, lon: 0, kt: 600, hdg: 90, alt: 30000, seen: 0}, ship = {live: true, layer: 'ship', lat: 10, lon: 20, kt: 12, hdg: 0, cog: 180, seen: 0};
test('a plane moves on at its last speed and heading', () => {
  const p = project(plane, 6 * 6e4); assert.ok(Math.abs(p.lon - 1) < 0.01 && Math.abs(p.lat) < 1e-9); // 600 knots for 6 minutes is one degree at the equator
  assert.equal(project({...plane, lon: 179.9}, 6 * 6e4).lon < -179, true);
});
test('a ship moves along its course, not where its bow points', () => assert.ok(project(ship, 10 * 6e4).lat < 10));
test('nothing moves without speed, course or a fresh enough signal, on the ground, or when only last seen', () => {
  for (const x of [{...plane, kt: null}, {...plane, hdg: null}, {...plane, alt: 0}, {...plane, lastSeen: true}, {...ship, kt: 0.4}, {...plane, seen: 9e9}]) assert.equal(project(x, 6e4), null);
  assert.equal(project(plane, LIMIT.aircraft + 1), null); assert.equal(project(ship, LIMIT.ship + 1), null);
});
test('the real position is kept, and a followed asset that goes silent returns to it', () => {
  assert.deepEqual(placed(plane, 6e4).signal, {lat: 0, lon: 0});
  const late = placed(plane, LIMIT.aircraft + 1); assert.equal(late.ended, true); assert.equal(late.lat, 0); assert.equal(late.projected, undefined);
  assert.equal(placed({...ship, kt: 0}, 9e9).ended, undefined);
});
test('ages read to the second', () => assert.deepEqual([5e3, 185e3, 37e5, 9e7].map(ageText), ['5 s', '3 min 5 s', '1 h 1 min', '1 d 1 h']));
