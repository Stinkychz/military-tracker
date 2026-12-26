import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLive, checkStatic, inland } from './check.mjs';

const NOW = Date.parse('2026-12-26T12:00:00Z');
const ship = (o) => ({ id: 'us-a', name: 'USS Alpha', hull: 'DDG-1', kind: 'surface', country: 'US', lat: 35, lon: 19, precision: 'area', radiusKm: 100,
  place: 'Mediterranean Sea', status: 'deployed', asOf: '2026-12-20', source: 'X', url: 'https://example.com/2026/12/21/a', track: [], ...o });
const event = (o) => ({ id: 'e1', conflictId: 'c', date: '2026-12-16', title: 'North Korean missile launch', lat: 39.8, lon: 125, radiusKm: 100, source: 'X', url: 'https://example.com/a', ...o });
const rules = (files) => checkStatic(files, NOW).map((x) => x.rule);

test('a sound record passes', () => assert.deepEqual(rules({ 'a.json': [ship()] }), []));
test('land map: open sea, coast and inland', () => {
  assert.equal(inland(35, 19), false);
  assert.equal(inland(36.95, -76.33), false); // Norfolk piers
  assert.equal(inland(39.7, -105), true); // Denver
});
test('catches impossible places, dates and sources', () => {
  assert.deepEqual(rules({ 'a.json': [ship({ lat: 39.7, lon: -105 })] }), ['ship-on-land']);
  assert.deepEqual(rules({ 'a.json': [ship({ lat: 135, lon: 19 })] }), ['position']);
  assert.deepEqual(rules({ 'a.json': [ship({ asOf: '2026-12-31', url: 'https://example.com/a' })] }), ['future']);
  assert.deepEqual(rules({ 'a.json': [ship({ asOf: '2026-02-30' })] }), ['date']);
  assert.deepEqual(rules({ 'a.json': [ship({ asOf: '2026-12-24' })] }), ['after-source']);
  assert.deepEqual(rules({ 'a.json': [ship({ url: 'http://example.com/a' })] }), ['source']);
  assert.deepEqual(rules({ 'a.json': [ship({ url: undefined })] }), ['source']);
});
test('a river port is not called land', () => assert.deepEqual(rules({ 'a.json': [ship({ lat: 22.545, lon: 88.305, precision: 'port', radiusKm: 5, status: 'port' })] }), []));
test('catches a ship moving too fast, and a scrambled history', () => {
  const at = (date, lat, lon) => ({ date, lat, lon, url: 'https://example.com/a' });
  assert.deepEqual(rules({ 'a.json': [ship({ track: [at('2026-12-19', 35, 139)] })] }), ['too-fast']);
  assert.deepEqual(rules({ 'a.json': [ship({ track: [at('2026-12-10', 36, 14), at('2026-12-05', 35, 19)] })] }), ['track-order']);
});
test('catches the same ship in two files, by hull or by name', () => {
  assert.deepEqual(rules({ 'a.json': [ship()], 'b.json': [ship({ id: 'us-b', name: 'Alpha', lat: 34 })] }), ['ship-twice']);
  assert.deepEqual(rules({ 'a.json': [ship()], 'b.json': [ship({ id: 'us-b', hull: '' })] }), ['ship-twice']);
  assert.deepEqual(rules({ 'a.json': [ship()], 'b.json': [ship({ id: 'gb-b', country: 'GB' })] }), []);
});
test('catches the same event twice unless one replaces the other', () => {
  assert.deepEqual(rules({ 'a.json': [event()], 'b.json': [event({ id: 'e2', lat: 39.1 })] }), ['event-twice']);
  assert.deepEqual(rules({ 'a.json': [event()], 'b.json': [event({ id: 'e2', replaces: 'e1' })] }), []);
  assert.deepEqual(rules({ 'a.json': [event(), event({ id: 'e2', title: 'Power station hit by drones' })] }), []);
});
test('chances must add up to 100%', () => assert.deepEqual(rules({ 'a.json': [{ id: 'x', asOf: '2026-12-26', url: 'https://example.com/a', outcomes: [{ p: 0.3 }, { p: 0.6 }] }] }), ['odds']));
test('old sightings shown as moving are only a warning, so tests do not start failing with time', () => {
  const [w] = checkStatic({ 'a.json': [ship({ asOf: '2026-10-01', url: 'https://example.com/a' })] }, NOW);
  assert.equal(w.level + w.rule, 'warningstale');
});
test('live: holds back impossible positions only', () => {
  const t = NOW / 1000, a = (p, o) => ({ kind: 'air', name: 'X', p, ...o });
  const r = checkLive({ assets: {
    fine: a([t, 35, 19, 30000, 450, 90]), jump: a([t, 35, 19, 30000, 450, 90]), late: a([t + 7200, 35, 19, 0, 0, 0]),
    boat: a([t, 60, 22, null, 300, 0], { kind: 'ship' }), river: a([t, 39.7, -105, null, 5, 0], { kind: 'ship' }), silent: a(null, { name: '@@@@@@@@' }),
  } }, [{ assets: { fine: { p: [[t - 300, 34.6, 19, 0, 450, 0]] }, jump: { p: [[t - 300, 20, 60, 0, 450, 0]] } } }], NOW);
  assert.deepEqual(r.hold.sort(), ['boat', 'jump', 'late']);
  assert.deepEqual(r.found.filter((x) => x.level === 'warning').map((x) => x.rule).sort(), ['no-name', 'ship-on-land']);
});
