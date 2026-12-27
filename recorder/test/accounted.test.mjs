import test from 'node:test';
import assert from 'node:assert/strict';
import { aircraft, ground, named, stateOf } from '../accounted/ledger.mjs';
import { findMissing, overdueShips } from '../accounted/missing.mjs';
import { lastRun } from '../accounted/build.mjs';

const now = Date.parse('2026-12-26T12:00:00Z'), ago = (d) => new Date(now - d * 86400e3).toISOString().slice(0, 10);
// A repeatable stand-in for chance.
const rng = (s) => () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
/** 300 aircraft of 10 kinds over n days. `quiet(day)` scales how busy everybody is; `gone(id, day)` silences some. */
function sky(n, { quiet = () => 1, gone = () => false, seed = 7 } = {}) {
  const r = rng(seed);
  return Array.from({ length: n }, (_, d) => {
    const seen = new Map();
    for (let i = 0; i < 300; i++) { const hit = r() < (0.3 + 0.05 * (i % 10)) * quiet(d); if (hit && !gone(i, d)) seen.set('ac-' + i, { country: 'US', type: 'T' + (i % 10), name: 'N' + i, lat: 10 * (i % 10), lon: 20 }); }
    return { day: ago(n - d), seen };
  });
}

test('each state is told apart, and a port call goes stale sooner than a sighting at sea', () => {
  assert.equal(stateOf({ last: { t: ago(20), status: 'underway' } }, null, now), 'confirmed');
  assert.equal(stateOf({ last: { t: ago(20), status: 'port' } }, null, now), 'stale');
  assert.equal(stateOf({ last: { t: ago(20), status: 'port' } }, { p: 0.7 }, now), 'estimated');
  assert.equal(stateOf({ last: { t: Math.floor(now / 1000) - 3600 } }, null, now, true), 'confirmed');
  assert.equal(stateOf({ last: null }, null, now), 'never');
});
test('the states add up to the full number, and ships being built or retired are left out', () => {
  const c = named('ships', 'Ships', { units: [{ id: 'a', country: 'US', status: 'active', last: { t: ago(1) } }, { id: 'b', country: 'US', status: 'reserve', last: null }, { id: 'c', country: 'US', status: 'building', last: null }, { id: 'd', country: 'FR', status: 'active', last: { t: ago(90) } }], fleets: [{ country: 'FR', count: 4, status: 'active' }] }, new Map([['b', { p: 0.5 }]]), now);
  assert.deepEqual([c.known, c.confirmed, c.estimated, c.stale, c.never], [7, 1, 1, 1, 4]);
});
test('aircraft use the published count, and a country with more seen than published is pointed out', () => {
  const units = { US: [{ id: 'x', last: { t: now / 1000 } }, { id: 'y', last: null }], AA: [{ id: 'z', source: 'heard', class: 'C17', last: { t: now / 1000 } }] };
  const c = aircraft([{ country: 'US', published: 100, drones: 10, uncounted: 0 }, { country: 'AA', published: 0, drones: 0, uncounted: 0 }], (k) => units[k], new Map(), now);
  assert.deepEqual([c.known, c.confirmed, c.never], [111, 2, 109]);
  assert.equal(c.moreSeenThanCounted[0].country, 'AA');
  assert.equal(c.onNoList[0].id, 'z');
});
test('ground forces keep their range, and a country without a figure makes the total a minimum', () => {
  const none = { forces: true, active: null, tanks: null };
  const [troops, tanks, units] = ground({ countries: { US: { forces: true, active: { lo: 10, hi: 12 }, tanks: { lo: 3, hi: 3, unknownTypes: 0 } }, CN: { forces: true, active: { lo: 20, hi: 20 }, tanks: { lo: 5, hi: 9, unknownTypes: 1 } }, AD: { ...none, forces: false } } }, { units: [{ country: 'US', lat: 1 }, { country: 'US', lat: null }] });
  assert.deepEqual([troops.known, troops.high, troops.minimum, tanks.known, tanks.high, tanks.minimum], [30, 32, false, 8, 12, true]);
  assert.deepEqual([units.known, units.homeKnown, units.withoutFigure], [2, 1, 1]);
  assert.equal(ground({ countries: { LY: none } }, null)[0].minimum, true);
});
test('says it is still learning until enough days are recorded', () => assert.equal(findMissing(sky(10)).state, 'learning'));
test('ordinary days and a holiday that empties the whole sky raise nothing', () => {
  for (let seed = 1; seed <= 20; seed++) {
    assert.deepEqual(findMissing(sky(40, { seed })).items, []);
    assert.deepEqual(findMissing(sky(40, { seed, quiet: (d) => (d >= 37 ? 0.2 : 1) })).items.filter((i) => i.kind === 'group_missing'), []);
  }
});
test('a long holiday stops the judging and says so, even for a group that rests more than others', () => {
  const r = findMissing(sky(40, { quiet: (d) => (d >= 34 ? 0.2 : 1), gone: (i, d) => i % 10 === 8 && d >= 34 }));
  assert.deepEqual([r.items, r.holiday], [[], ['US']]);
});
test('a group that never flies on weekends is not missing on Sunday', () => {
  const weekend = (d) => [0, 6].includes(new Date(ago(40 - d)).getUTCDay());
  for (let k = 0; k < 7; k++) assert.deepEqual(findMissing(sky(40, { quiet: (d) => (weekend(d) ? 0.4 : 1), gone: (i, d) => i % 10 === 8 && weekend(d) }).slice(0, 40 - k)).items, []);
});
test('one kind of aircraft going silent while the rest fly stands out, once', () => {
  const { items } = findMissing(sky(40, { gone: (i, d) => i % 10 === 8 && d >= 37 }));
  assert.equal(items.length, 1);
  assert.equal(items[0].type, 'T8'); assert.equal(items[0].strength, 'strong'); assert.equal(items[0].of, 30);
});
test('aircraft heard again after the last finished day are not called missing', () => {
  const back = new Set(Array.from({ length: 30 }, (_, k) => 'ac-' + (k * 10 + 8)));
  assert.deepEqual(findMissing(sky(40, { gone: (i, d) => i % 10 === 8 && d >= 37 }), back).items, []);
});
test('a single aircraft must be silent far longer than ever before', () => {
  const { items } = findMissing(sky(40, { gone: (i, d) => i === 9 && d >= 22 }));
  assert.deepEqual(items.map((i) => i.ids[0]), ['ac-9']);
  assert.equal(items[0].strength, 'weak');
});
test('a ship reported every week that stops is overdue, and one reported rarely is not', () => {
  const ship = (id, dates) => ({ id, name: id, country: 'US', type: 'destroyer', home: '', dates });
  const weekly = [80, 73, 66, 59, 52].map(ago);
  assert.deepEqual(overdueShips([ship('a', weekly), ship('b', [400, 300, 200, 100, 52].map(ago)), ship('c', weekly.slice(3))], now).map((i) => i.ids[0]), ['a']);
  const three = overdueShips(['a', 'b', 'c'].map((n) => ship(n, weekly)), now);
  assert.equal(three.length, 1); assert.equal(three[0].kind, 'group_missing');
});
test('a hole in the recorded days starts the history again', () => assert.deepEqual(lastRun(['2026-11-01', '2026-12-19', '2026-12-20', '2026-12-22']), ['2026-12-19', '2026-12-20', '2026-12-22']));
