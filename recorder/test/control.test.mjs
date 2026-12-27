import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { reader, withEarlier } from '../europe/control.mjs';
import { areas, bearing, covers, km2, ringKm2, simplify, topology } from '../control/shapes.mjs';
import { build, chooseDates, pack, timeline, write } from '../control/ukraine.mjs';

const cell = (x, y) => [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]];
const geo = { features: [0, 1, 2, 3].map((x) => ({ properties: { geonameid: x + 1, latitude: 48.5, longitude: x + 30.5 }, geometry: { type: 'Polygon', coordinates: cell(x + 30, 48) } })) };
/** Rows for four places; `f(day, id)` gives the status. */
const places = (days, f) => {
  const r = reader();
  r.line('"geonameid","date","status"');
  for (const d of days) for (let id = 1; id <= 4; id++) r.line(`${id},${d},"${f(d, id)}"`);
  for (let i = 0; i < 1000; i++) r.line(`${i % 4 + 1},${days[0]},"${f(days[0], i % 4 + 1)}"`);
  return r.done();
};
const years = () => ({
  2022: pack(places(['20220224', '20220301', '20220401', '20221231'], (d, id) => (id === 1 ? 'RU' : id === 2 && d >= '20220301' ? 'RU' : id === 3 && d === '20220301' ? 'RU' : 'UA'))),
  2023: pack(places(['20230101', '20230110', '20230120'], (d, id) => (id <= 2 ? 'RU' : id === 4 && d >= '20230110' ? 'CONTESTED' : 'UA'))),
});

test('control shapes: size on the globe, holes, and shared borders removed', () => {
  assert.ok(Math.abs(ringKm2(cell(30, 0)[0]) - 12364) < 5); // one degree square at the equator
  const ring = [];
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) if (x !== 1 || y !== 1) ring.push([x * 3 + y, [cell(30 + x, 48 + y)]]);
  const draw = (list) => areas(topology(new Map(list)), () => 'RU').areas.RU, s = draw(ring);
  assert.equal(s.length, 1); assert.equal(s[0].length, 2);
  assert.ok(Math.abs(km2(s) / km2(ring.flatMap((r) => r[1])) - 1) < 0.001);
  assert.ok(covers(s, [30.5, 48.5]) && !covers(s, [31.5, 49.5]));
  // Two cells that touch only at a corner are two areas, not a figure of eight.
  assert.equal(draw([[1, [cell(30, 48)]], [2, [cell(31, 49)]]]).length, 2);
  assert.equal(simplify([[0, 0], [1, 0.0001], [2, 0], [2, 2], [0, 0]], 0.01).length, 4);
});
test('control shapes: the front is only where the sides meet, with the attacker on its left', () => {
  const grid = new Map(); // a 3 by 3 block, Russian in the east; one cell given with its points the other way round
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) grid.set(x * 3 + y, [cell(30 + x, 48 + y).map((r) => (x === 1 ? [...r].reverse() : r))]);
  const d = areas(topology(grid), (id) => (id >= 6 ? 'RU' : 'UA'), { attacker: 'RU' });
  assert.deepEqual(d.front, [[[32, 51], [32, 48]]]); // going south, the east is on the left
  for (const p of d.front[0]) for (const side of ['RU', 'UA']) assert.ok(d.areas[side][0][0].some((q) => q.join() === p.join()));
  assert.equal(bearing([30, 48], [31, 48]), 90); assert.equal(bearing([30, 48], [30, 47]), 180);
});
test('control history: a year is kept as its first day and its changes', () => {
  const y = years()[2022];
  assert.deepEqual(y, { first: '20220224', last: '20221231', held: { R: [1], C: [] }, changes: [[20220301, 2, 'R'], [20220301, 3, 'R'], [20220401, 3, 'U']] });
});
test('control history: the state on any day, across years, and before the war', () => {
  const l = timeline(years(), [1, 4]);
  assert.deepEqual([l.from, l.to], ['2022-02-23', '2023-01-20']);
  assert.deepEqual([...l.on('2022-02-23')], [[1, 'R']]); // place 4 was listed, but not Russian-held on the first day
  assert.deepEqual([...l.on('2022-03-15').keys()], [1, 2, 3]);
  assert.deepEqual([...l.on('2022-12-31').keys()], [1, 2]);
  assert.deepEqual([...l.on('2023-01-15')], [[1, 'R'], [2, 'R'], [4, 'C']]);
});
test('control history: dates are the turning points, months, recent Mondays and the latest day', () => {
  const d = chooseDates('2022-02-23', '2023-01-20');
  assert.equal(d[0], '2022-02-23'); assert.equal(d.at(-1), '2023-01-20');
  for (const x of ['2022-03-01', '2022-03-25', '2023-01-01', '2023-01-16', '2023-01-13', '2022-12-21']) assert.ok(d.includes(x), x);
  assert.ok(!d.includes('2022-02-01') && !d.includes('2022-07-04'));
});
test('control files: shares add up, gains name the winner, old dated files are cleared', () => {
  const m = build(timeline(years(), [1]), geo), last = m.files['2023-01-20'];
  assert.deepEqual(last.share, { RU: 50, UA: 25, contested: 25 });
  assert.ok(Math.abs(last.km2.RU + last.km2.UA + last.km2.contested - m.km2) <= 2);
  assert.equal(m.files['2022-02-23'].label, 'Before the full invasion');
  const back = m.moves.find((x) => x.side === 'UA' && !x.days);
  assert.deepEqual([back.from, back.to, back.places], ['2022-03-25', '2022-04-01', 1]);
  assert.ok(!m.moves.some((x) => x.days === 7)); // nothing moved that week
  assert.ok(m.moves.every((x) => x.patches.every((p) => p.polygons.length && p.km2 > 0)));
  const east = m.moves.find((x) => x.side === 'RU' && x.from === '2022-02-23');
  assert.deepEqual([east.places, east.patches.length, east.patches[0].toward], [2, 1, 89]); // from cell 1 toward cell 4
  assert.ok(m.files['2022-02-23'].areas.UA.length && m.files['2022-02-23'].front.length);
  assert.equal(m.steps[0].date, '2022-02-23'); assert.equal(m.steps.at(-1).date, '2023-01-20');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'control-'));
  fs.mkdirSync(path.join(dir, 'ukraine')); for (const n of ['2022-07-04', '2023-01-12']) fs.writeFileSync(path.join(dir, 'ukraine', n + '.json'), '{}');
  write(dir, m); write(dir, m);
  const names = fs.readdirSync(path.join(dir, 'ukraine'));
  assert.ok(!names.includes('2022-07-04.json') && names.includes('2023-01-12.json') && names.includes('moves.json'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'))).wars.length, 1);
  fs.rmSync(dir, { recursive: true });
});
test('control: on 1 January the changes of the year before are still known', () => {
  const p = places(['20230101'], (d, id) => (id <= 2 ? 'RU' : 'UA'));
  withEarlier(p, { 2022: years()[2022] });
  assert.deepEqual(p.get('1').days, ['20220224R']);
  assert.deepEqual(p.get('2').days, ['20220224U', '20220301R']);
  assert.deepEqual(p.get('3').days, ['20220224U', '20220301R', '20220401U']);
});
