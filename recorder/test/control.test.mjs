import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { reader, withEarlier } from '../europe/control.mjs';
import { areas, bearing, covers, km2, ringKm2, simplify, topology } from '../control/shapes.mjs';
import { build, chooseDates, pack, timeline, write } from '../control/ukraine.mjs';
import { build as build2, choose, read } from '../control/commons.mjs';
import { MAPS } from '../control/maps.mjs';
import { country } from '../control/outlines.mjs';
import { countryGrid } from '../control/raster.mjs';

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

/** A small PNG from a function giving the color of each point. */
const png = (w, h, f) => {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(f(x, y), y * (w * 3 + 1) + 1 + x * 3);
  const chunk = (k, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(k, 4, 'latin1'); d.copy(b, 8); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
// A square country from 30 to 40 east and 0 to 10 north, on a picture from 28 to 42 east and 12 north to 2 south, 20 points a degree.
const RED = [255, 0, 0], BLUE = [0, 0, 255], SEA = [200, 200, 200], INK = [10, 10, 10];
const demo = { id: 'demo', file: 'Demo.svg', outline: 'Demo', area: ['XXX'], step: 0.25, view: [28, 42, 12, -2], fits: 0.95, attacker: 'B', defender: 'A', sides: { A: { name: 'A' }, B: { name: 'B' } }, colors: [['A', ...RED], ['B', ...BLUE], [null, ...SEA]] };
const land = [[[[30, 0], [40, 0], [40, 10], [30, 10], [30, 0]]]], place = (x, y) => [28 + (x + 0.5) / 20, 12 - (y + 0.5) / 20];
const drawn = (edge, shift = 0) => png(280, 280, (x, y) => {
  const [lon, lat] = place(x - shift, y);
  if (lon < 30 || lon > 40 || lat < 0 || lat > 10) return SEA;
  if (Math.abs(lat - 5) < 0.1 || (Math.abs(lon - 33) < 0.3 && Math.abs(lat - 7) < 0.3)) return INK; // a road and a town
  return lon > edge ? BLUE : RED;
});
test('control map: sides are read by color, and roads and town names take the side around them', () => {
  const grid = countryGrid(land, demo.step), r = read(demo, drawn(36), grid, land), b = build2(demo, grid, { '2026-01-01': r.cells }), f = b.files['2026-01-01'];
  assert.deepEqual(f.share, { A: 60, B: 40, contested: 0 });
  assert.equal(f.areas.A.length, 1); assert.equal(f.areas.A[0].length, 1); // no hole left by the town
  assert.deepEqual(f.front, [[[36, 10], [36, 0]]]);
});
test('control map: a moved, cropped or recolored picture is refused, not misread', () => {
  const grid = countryGrid(land, demo.step);
  assert.throws(() => read(demo, drawn(36, 30), grid, land), /no longer lines up/);
  assert.throws(() => read(demo, png(280, 280, (x, y) => (place(x, y)[0] > 30 && place(x, y)[0] < 31 ? RED : INK)), grid, land), /known color|lines up/);
  assert.throws(() => read(demo, Buffer.from('<html>too many requests</html>'.repeat(9)), grid, land), /not a PNG/);
});
test('control map: gains between versions, with direction, and a redrawn edge is not a gain', () => {
  const grid = countryGrid(land, demo.step), at = (e) => read(demo, drawn(e), grid, land).cells;
  const b = build2(demo, grid, { '2026-01-01': at(36), '2026-02-01': at(36.25), '2026-03-20': at(34) });
  assert.deepEqual(b.moves.filter((m) => !m.days).map((m) => [m.from, m.side, m.patches.length, m.patches[0].toward]), [['2026-02-01', 'B', 1, 270]]);
  assert.deepEqual(b.moves.filter((m) => m.days).map((m) => [m.days, m.from, m.side]), [[7, '2026-02-01', 'B'], [30, '2026-02-01', 'B']]);
  assert.ok(Math.abs(b.moves[0].km2 - 2.25 * 10 * 12364) < 4000);
});
test('control map: which versions are read', () => {
  const v = (t) => ({ timestamp: t + 'T10:00:00Z', sha1: t }), now = Date.parse('2026-12-27');
  const list = ['2026-12-21', '2026-12-20', '2026-12-15', '2026-05-30', '2026-05-02', '2025-01-01'].map(v);
  assert.deepEqual(choose(list, now).map((x) => x.sha1), ['2026-12-21', '2026-12-20', '2026-12-15', '2026-05-30', '2025-01-01']);
  for (const m of MAPS) { assert.ok(m.colors.every((c) => c[0] === null || c[0] === 'contested' || m.sides[c[0]]), m.id); assert.ok(m.sides[m.attacker] && m.sides[m.defender] && country(m.outline).length, m.id); }
});
