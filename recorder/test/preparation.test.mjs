import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sky, nights } from '../preparation/sky.mjs';
import { readGrid } from '../preparation/grib.mjs';
import * as N from '../preparation/nights.mjs';
import * as I from '../preparation/internet.mjs';
import * as B from '../preparation/purchases.mjs';
import * as C from '../preparation/charters.mjs';
const DAY = 86400e3, H = 3600e3;

test('the moon matches known full and new moons', () => {
  assert.ok(sky(Date.UTC(2025, 5, 11, 7, 44), 0, 0).lit > 0.99);
  assert.ok(sky(Date.UTC(2025, 5, 25, 10, 31), 0, 0).lit < 0.01);
});
test('the sun is overhead at noon on the equator at the equinox', () => assert.ok(sky(Date.UTC(2026, 2, 20, 12, 7), 0, 0).sun > 89));
test('nights are whole, in order and split into dark and moonlit hours', () => {
  const at = Date.UTC(2026, 11, 27, 6), l = nights(at, 5, 23.1, -82.4); // the middle of a night in Havana
  assert.equal(l.length, 5); assert.ok(l[0].from > at + 12 * H);
  for (const n of l) { assert.ok(n.hours > 11 && n.hours < 13); assert.ok(n.dark >= 0 && n.dark <= n.hours); }
  assert.ok(l[4].dark > l[0].dark, 'the moon rises later each night after full moon');
  assert.equal(nights(Date.UTC(2026, 5, 20), 3, 70, 20).length, 0, 'no night in the Arctic summer');
});
test('a forecast grid is only read when it is packed as expected', () => {
  assert.throws(() => readGrid(Buffer.from('<html>busy</html>'.padEnd(200))), /not a GRIB2/);
});
test('the forecast grid matches the values eccodes reads from the same file', () => {
  const g = readGrid(readFileSync(new URL('./fixtures/cloud.grib2', import.meta.url)));
  assert.deepEqual([g.ni, g.nj], [360, 181]);
  for (const [lat, lon, v] of JSON.parse(readFileSync(new URL('./fixtures/cloud.json', import.meta.url)))) assert.ok(Math.abs(g.at(lat, lon) - v) < 0.06, `${lat}, ${lon}`);
});
test('cloud is taken from the moment, not from an average', () => {
  const idx = '1:0:d=1:PRMSL:mean sea level:24 hour fcst:\n2:50:d=1:TCDC:500 mb:24 hour fcst:\n3:90:d=1:TCDC:entire atmosphere:18-24 hour ave fcst:\n4:120:d=1:TCDC:entire atmosphere:24 hour fcst:\n5:200:d=1:X:y:24 hour fcst:\n';
  assert.deepEqual(N.cloudRange(idx), [120, 199]); assert.throws(() => N.cloudRange('1:0:d=1:X:y:z:\n'));
});
test('a night the forecast does not reach has no cloud or wave value', () => {
  const now = Date.UTC(2026, 11, 26, 20), o = N.outlook({ _note: 'x', a: { place: 'A', sky: [23, -82] } }, [], {}, now);
  assert.equal(o._note, undefined); assert.equal(o.a.nights.length, 5); assert.ok(o.a.nights.every((n) => n.cloud === null && n.waveMax === null));
});
test('every place in the night list belongs to a conflict on the map', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url))), ids = new Set(read('../../data/conflicts.json').map((c) => c.id));
  for (const id of [...Object.keys(read('../preparation/nights.json')).filter((k) => k[0] !== '_'), ...Object.keys(B.NEAR)]) assert.ok(ids.has(id), id);
});

const world = (over = {}, scale = () => 1) => Object.fromEntries(Array.from({ length: 100 }, (_, i) => ['c' + i, 1000]).concat([['cu', 700], ['ir', 30000]]).map(([c, u]) => [c, Object.fromEntries(Array.from({ length: 70 }, (_, d) => [20600 + d, u * scale(d) * (over[c]?.(d) ?? 1)]))]));
const NOW = 20671 * DAY;
test('a fall in one country is a drop; a fall everywhere is not', () => {
  assert.deepEqual(I.records(world(), NOW).records, []);
  const one = I.records(world({ cu: (d) => (d >= 68 ? 0.3 : 1) }), NOW).records;
  assert.equal(one.length, 1); assert.equal(one[0].place, 'Cuba'); assert.equal(one[0].situation, null, 'must never raise the odds of a situation');
  const all = I.records(world({}, (d) => (d >= 68 ? 0.3 : 1)), NOW);
  assert.deepEqual(all.records, []); assert.equal(all.states.Cuba, 'unknown');
});
test('one bad day, or a stale or short file, is not reported', () => {
  assert.deepEqual(I.records(world({ cu: (d) => (d === 69 ? 0.3 : 1) }), NOW).records, []);
  assert.throws(() => I.records(world(), NOW + 9 * DAY), /newest/);
  assert.throws(() => I.parse('<html>')); assert.throws(() => I.parse('date,country,users,lower,upper,frac\n2026-01-01,cu,5,,,\n'), /fewer/);
});

const csv = (rows) => rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n';
test('CSV: quotes, commas and line breaks survive being cut anywhere', () => {
  const rows = [['a', 'say "hi", all', 'two\nlines'], ['', 'x', '']], text = csv(rows);
  for (let cut = 1; cut < text.length; cut++) { const got = [], r = B.csvReader((x) => got.push(x)); r.push(text.slice(0, cut)); r.push(text.slice(cut)); r.end(); assert.deepEqual(got, rows, `cut at ${cut}`); }
  const r = B.csvReader(() => {}); r.push('"open'); assert.throws(() => r.end());
});
test('purchase requests: what is kept, where, and never a contact', () => {
  const now = Date.UTC(2026, 11, 26), head = ['Title', 'Sol#', 'Department/Ind.Agency', 'Office', 'PostedDate', 'Type', 'PopCity', 'PopState', 'PopCountry', 'ResponseDeadLine', 'Link', 'PrimaryContactEmail'];
  const row = (title, o = {}) => [title, o.sol || title, o.dept || 'DEPT OF DEFENSE', o.office || 'X', o.posted || '2026-12-20 01:00:00', o.type || 'Solicitation', o.city || '', o.state || '', o.country || 'USA', '', 'https://sam.gov/x', 'person@example.mil'];
  const s = B.sorter(now); s.row(head);
  [row('Base Operations Support', { country: 'CUB' }), row('Tanker Voyage Charter', { office: 'MSCHQ NORFOLK', country: 'CUB' }), row('Hotels Misawa', { country: 'JPN' }), row('Hotels in Ohio'), row('Basic Life Support Class', { country: 'JPN' }), row('Port Services', { country: 'QAT', posted: '2026-10-01' }),
    row('Port Services 2', { country: 'QAT', type: 'Award Notice' }), row('Fuel', { country: 'QAT', dept: 'DEPT OF STATE' }), row('Lodging', { sol: 'S1', country: 'KOR', posted: '2026-12-01' }), row('Lodging again', { sol: 'S1', country: 'KOR', posted: '2026-12-10' })].forEach((r) => s.row(r));
  assert.throws(() => s.done(), /only 10/);
  for (let i = 0; i < 20000; i++) s.row(row('Pens'));
  const l = s.done();
  assert.deepEqual(l.map((x) => x.title).sort(), ['Base Operations Support', 'Hotels Misawa', 'Lodging again', 'Tanker Voyage Charter']);
  assert.deepEqual(l.find((x) => x.ship).near, ['cuba']); assert.equal(l.find((x) => x.title === 'Lodging again').first, '2026-12-01');
  assert.ok(!JSON.stringify(l).includes('@'));
  assert.throws(() => B.sorter(now).row(['Other']), /columns missing/);
});

const T0 = Date.UTC(2026, 11, 20) / 1000;
const trace = (pts) => ({ icao: 'a00001', t: 'B763', r: 'N1', timestamp: T0, trace: pts.map(([m, lat, lon, alt, call]) => [m * 60, lat, lon, alt, 0, 0, 0, 0, call ? { flight: call } : null]) });
test('only flights under the hired-airliner call sign are kept', () => {
  const f = C.flights(trace([[0, 39, -76, 'ground', 'OAE12'], [10, 40, -70, 30000, 'CMB123 '], [20, 41, -65, 31000], [40, 42, -60, 31000], [600, 25, 51, 9000, 'CMB123'], [610, 25, 51.5, 'ground'], [900, 25, 51, 'ground', 'OAE13']]));
  assert.equal(f.length, 2, 'a long silence starts a new flight'); assert.deepEqual(C.areasOf(f[0]), []); assert.deepEqual(C.areasOf(f[1]), ['iran']);
  assert.equal(C.flights(trace([[0, 1, 1, 100, 'CMBAT1']])).length, 0);
  assert.deepEqual(C.countDay(f), { all: 1, iran: 1, cuba: 0, 'nato-russia': 0, taiwan: 0 });
});
test('a usual level needs enough past days, and missing days are not zeros', () => {
  const d = (i) => new Date((T0 - i * 86400) * 1000).toISOString().slice(0, 10), day = (n) => ({ all: n, iran: n, cuba: 0, 'nato-russia': 0, taiwan: 0 });
  const few = C.compare(Object.fromEntries([...Array(30)].map((_, i) => [d(i), day(1)])));
  assert.equal(few.areas.iran.last7, 7); assert.equal(few.areas.iran.usual, null);
  const many = C.compare(Object.fromEntries([...Array(120)].map((_, i) => [d(i), day(i < 7 ? 4 : 1)])));
  assert.deepEqual([many.areas.iran.last7, many.areas.iran.usual], [28, 7]);
  assert.equal(C.compare({ [d(0)]: day(1), [d(1)]: day(1) }).areas.iran.last7, null);
  assert.throws(() => C.report({}, [], T0 * 1000));
});
