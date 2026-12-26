import test from 'node:test';
import assert from 'node:assert/strict';
import { findPatrols, flights, lowWork, offshore } from '../subs/patrols.mjs';

// A reading a minute, flying circles 8 km wide around a point.
const circles = (lat, lon, minutes, alt = 1500, t0 = 1798000000) => Array.from({ length: minutes }, (_, i) => {
  const a = i * 36 * Math.PI / 180;
  return [t0 + i * 60, lat + 0.04 * Math.cos(a), lon + 0.04 * Math.sin(a) / Math.cos(lat * Math.PI / 180), alt, 220, (i * 36 + 90) % 360];
});

test('open ocean is offshore; coasts, islands and land are not', () => {
  assert.equal(offshore(45, -40), true);
  assert.equal(offshore(28, -79.3), true);
  assert.equal(offshore(38, -98), false);
  assert.equal(offshore(26.36, 127.77), false); // beside Kadena, Okinawa
  assert.equal(offshore(48.35, -122.66), false); // Whidbey Island
});

test('low circling at sea is found, with where, when and how long', () => {
  const [p, ...rest] = findPatrols({ 'ac-1': { type: 'P8', country: 'US', p: circles(45, -40, 60) } });
  assert.equal(rest.length, 0);
  assert.ok(Math.abs(p.lat - 45) < 0.05 && Math.abs(p.lon + 40) < 0.05);
  assert.equal(p.lowMinutes, 59);
  assert.equal(p.start, new Date(1798000000e3).toISOString());
});

test('not counted: high, short, straight, over land, near an airfield on an island, or another kind of aircraft', () => {
  assert.equal(lowWork(circles(45, -40, 60, 24000)), null);
  assert.equal(lowWork(circles(45, -40, 15)), null);
  assert.equal(lowWork(circles(38, -98, 60)), null);
  assert.equal(lowWork(circles(26.36, 127.77, 60)), null);
  assert.equal(lowWork(circles(45, -40, 60).map((p, i) => [p[0], 45, -40 + i * 0.08, 1500, 220, 90])), null);
  assert.deepEqual(findPatrols({ x: { type: 'C17', p: circles(45, -40, 60) } }), []);
});

test('silence is not counted as time on station, and a long one starts a new flight', () => {
  const p = circles(45, -40, 60);
  const gap = [...p.slice(0, 30), ...p.slice(30).map((q) => [q[0] + 3600, ...q.slice(1)])];
  assert.equal(lowWork(gap).lowMinutes, 29 + 5 + 29);
  assert.equal(flights([...p, ...circles(45, -40, 5, 1500, p.at(-1)[0] + 6000)]).length, 2);
});

test('readings without a height or heading do not count or crash', () => {
  assert.equal(lowWork(circles(45, -40, 60).map((p) => [...p.slice(0, 3), null, null, null])), null);
});

test('an area across the 180th meridian keeps its centre there', () => {
  assert.ok(Math.abs(Math.abs(lowWork(circles(45, 180, 60).map((p) => [p[0], p[1], ((p[2] + 540) % 360) - 180, ...p.slice(3)])).lon) - 180) < 0.1);
});
