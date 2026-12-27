import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { cut, openCog, stretch, toUtm, washedOut } from '../../site/sensors/cog.mjs';
import * as airports from '../sensors/airports.mjs';
import { collect, loadBases } from '../sensors/collect.mjs';
import * as gps from '../sensors/gps.mjs';
import * as heat from '../sensors/heat.mjs';
import { parse } from '../sensors/launches.mjs';
import { hidden } from '../sensors/photos.mjs';
import * as tremors from '../sensors/tremors.mjs';

const now = Date.parse('2026-12-26T20:00:00Z') / 1000;
const HEAD = 'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight';
const row = (lat, lon, ago, conf = 'nominal') => {
  const d = new Date((now - ago * 3600) * 1000).toISOString();
  return `${lat},${lon},330,0.4,0.4,${d.slice(0, 10)},${d.slice(11, 13)}${d.slice(14, 16)},N20,${conf},2.0NRT,290,5,N`;
};
const run = (areas, rows) => heat.signalsFrom(areas, heat.countRows([HEAD, ...rows], heat.indexAreas(areas), now).counts);

test('heat: a base is reported only when it was dark for six days', () => {
  const areas = heat.areasOf([{ id: 'a', name: 'A', lat: 27.849, lon: -82.521 }, { id: 'b', name: 'B', lat: 10, lon: 10 }], []);
  const s = run(areas, [row(27.85, -82.52, 2), row(10, 10, 2), row(10, 10, 50), row(27.95, -82.52, 1)]);
  assert.deepEqual(s.map((x) => [x.id, x.supports, x.value]), [['heat-a', true, '1 in 24 hours']]);
  assert.equal(run(areas, [row(27.85, -82.52, 2, 'low')]).length, 0, 'low confidence is ignored');
});
test('heat: early-morning times without leading zeros, and areas across a latitude band', () => {
  const areas = [{ id: 'z', type: 'base', name: 'Z', lat: 9.99, lon: 5, r: 3 }];
  const { counts } = heat.countRows([HEAD, '10.005,5,1,1,1,2026-12-26,7,N20,h,v,1,1,N'], heat.indexAreas(areas), now);
  assert.equal(counts.get('z').latest, Date.parse('2026-12-26T00:07:00Z') / 1000);
});
test('heat: a fighting zone needs a clear rise; calm and tense zones are left out', () => {
  const areas = heat.areasOf([], [{ id: 'c', status: 'war', zones: [{ name: 'N', lat: 48, lon: 37, radiusKm: 30 }, { name: 'Sea', lat: 0, lon: 0, radiusKm: 600 }] }, { id: 't', status: 'tension', zones: [{ name: 'T', lat: 1, lon: 1, radiusKm: 30 }] }]);
  assert.deepEqual(areas.map((a) => a.id), ['c-0']);
  const days = (counts) => counts.flatMap((n, k) => Array.from({ length: n }, () => row(48, 37, k * 24 + 5)));
  assert.equal(run(areas, days([30, 10, 10, 10, 10, 10, 10]))[0].supports, true);
  assert.equal(run(areas, days([30, 10, 40, 10, 10, 10, 10]))[0].supports, false);
  assert.equal(run(areas, days([8, 0, 0, 0, 0, 0, 0]))[0].supports, false);
});
test('heat: changed columns are an error, not a quiet zero', () => assert.throws(() => heat.countRows(['<html>'], new Map(), now), /columns/));

const plane = (nac_p, extra) => ({ type: 'adsb_icao', version: 2, alt_baro: 30000, nac_p, seen: 1, ...extra });
test('gps: one faulty aircraft is not interference; ground, old and unheard ones do not count', () => {
  assert.deepEqual(gps.measure({ ac: [plane(0), ...Array(19).fill(plane(9)), plane(0, { alt_baro: 'ground' }), plane(0, { version: 0 }), plane(0, { seen: 90 }), plane(undefined)] }), { n: 20, bad: 1, pct: 0 });
  assert.equal(gps.measure({ ac: [...Array(5).fill(plane(0)), ...Array(15).fill(plane(9))] }).pct, 20);
});
test('gps: unknown normal, usual jamming and solar storms never count as unusual', () => {
  const r = gps.REGIONS[0], m = { n: 50, bad: 21, pct: 40 }, calm = Array(40).fill(1);
  assert.equal(gps.judge(r, m, [1, 1], now, 1).supports, false); assert.match(gps.judge(r, m, [1, 1], now, 1).normal, /not known yet/);
  assert.equal(gps.judge(r, m, calm, now, 1).supports, true);
  assert.equal(gps.judge(r, m, Array(40).fill(45), now, 1).supports, false);
  assert.equal(gps.judge(r, m, calm, now, 7).supports, false);
});
test('tremors: first in a year stands out, a regular place does not, deep and old ones are ignored', () => {
  const q = (days, mag, depth = 0, type = 'earthquake') => ({ properties: { time: (now - days * 86400) * 1000, mag, type, url: 'https://earthquake.usgs.gov/x' }, geometry: { coordinates: [0, 0, depth] } });
  const j = (...f) => tremors.judge(tremors.SITES[0], f, now);
  assert.equal(j(q(1, 4.1)).supports, true); assert.equal(j(q(1, 4.1), q(90, 3.5)).supports, false);
  assert.equal(j(q(1, 5, 5, 'nuclear explosion'), q(90, 3.5)).supports, true);
  assert.equal(j(q(1, 4, 60)), null); assert.equal(j(q(30, 5)), null);
});
test('launches: only government ones, and a missing pad position stays missing', () => {
  const l = (type, pad) => ({ id: type, name: 'X', net: '2026-12-30T01:20:00Z', mission: { type }, pad });
  const s = parse({ results: [l('Communications'), l('Government/Top Secret', { latitude: null, longitude: null }), l('Government/Top Secret', { latitude: '62.9', longitude: '40.4' })] });
  assert.deepEqual(s.map((x) => [x.lat, x.supports]), [[null, false], [62.9, false]]);
});
test('photos: cloud, shadow and missing pixels count as hidden', () => assert.equal(hidden(new Uint8Array([4, 5, 9, 0])), 0.5));

test('collect: a failing source keeps its last clues for a day and does not stop the others', async () => {
  let fail = false;
  const mod = (id) => ({ source: 's', url: 'u', read: async () => { if (fail && id === 'a') throw new Error('down'); return { signals: [{ id }], dataTime: now }; } });
  const sources = { a: { mod: mod('a'), every: 3600 }, b: { mod: mod('b'), every: 3600 } }, state = {};
  const go = (t) => collect({ bases: [], conflicts: [], state, now: t, sources });
  assert.equal((await go(now)).signals.length, 2);
  fail = true;
  const r = await go(now + 7200);
  assert.deepEqual(r.signals.map((s) => s.id), ['a', 'b']); assert.equal(r.status.a.error, 'down'); assert.equal(r.status.b.error, null);
  assert.deepEqual((await go(now + 90000)).signals.map((s) => s.id), ['b']);
});

test('utm: matches known corners of Sentinel-2 tiles', () => {
  const near = (g, e, n) => { assert.ok(Math.abs(g.east - e) < 2 && Math.abs(g.north - n) < 2, JSON.stringify(g)); };
  near(toUtm(28.01037180629726, -83.03406602155749, 32617), 300000, 3100020);
  near(toUtm(-33.8568, 151.2153, 32756), 334901, 6252289);
});
test('image reader: cuts across tiles, undoes the predictor, leaves the outside empty', async (t) => {
  const W = 8, T = 4, B = 3, val = (x, y, b) => (x * 20 + y * 7 + b * 50) & 255;
  const tiles = [];
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    const px = Buffer.alloc(T * T * B);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) for (let b = 0; b < B; b++) px[(y * T + x) * B + b] = val(tx * T + x, ty * T + y, b) - (x ? val(tx * T + x - 1, ty * T + y, b) : 0);
    tiles.push(deflateSync(px));
  }
  const file = Buffer.alloc(70000 + 400), ext = 400;
  let at = 69000; const off = tiles.map((z) => { z.copy(file, at); at += z.length; return at - z.length; });
  file.write('II'); file.writeUInt16LE(42, 2); file.writeUInt32LE(8, 4);
  off.forEach((o, i) => { file.writeUInt32LE(o, ext + i * 4); file.writeUInt32LE(tiles[i].length, ext + 16 + i * 4); });
  [8, 8, 8].forEach((v, i) => file.writeUInt16LE(v, ext + 32 + i * 2));
  [10, 10, 0].forEach((v, i) => file.writeDoubleLE(v, ext + 40 + i * 8)); [0, 0, 0, 1000, 2000, 0].forEach((v, i) => file.writeDoubleLE(v, ext + 64 + i * 8));
  const tags = [[256, 3, 1, W], [257, 3, 1, W], [258, 3, 3, ext + 32], [259, 3, 1, 8], [277, 3, 1, B], [284, 3, 1, 1], [317, 3, 1, 2], [322, 3, 1, T], [323, 3, 1, T], [324, 4, 4, ext], [325, 4, 4, ext + 16], [33550, 12, 3, ext + 40], [33922, 12, 6, ext + 64]];
  file.writeUInt16LE(tags.length, 8);
  tags.forEach(([id, ty, n, v], i) => { const p = 10 + i * 12; file.writeUInt16LE(id, p); file.writeUInt16LE(ty, p + 2); file.writeUInt32LE(n, p + 4); file.writeUInt32LE(v, p + 8); });
  t.mock.method(globalThis, 'fetch', async (_u, o) => { const [a, b] = o.headers.Range.slice(6).split('-').map(Number); return new Response(file.subarray(a, b + 1), { status: 206 }); });
  const g = await openCog('https://x/'), mid = await cut(g, 1040, 1960, 4), edge = await cut(g, 1000, 2000, 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) for (let b = 0; b < 3; b++) assert.equal(mid.data[(y * 4 + x) * 3 + b], val(x + 2, y + 2, b));
  assert.equal(edge.data[0], 0); assert.equal(edge.data[(2 * 4 + 2) * 3 + 1], val(0, 0, 1));
});

test('bases: every list is read, each base once, other files left alone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bases-')), put = (n, v) => fs.writeFileSync(path.join(dir, n), JSON.stringify(v));
  put('bases-us.json', [{ id: 'a', lat: 1, lon: 2 }, { id: 'c', lat: null, lon: 2 }]); put('bases-mea.json', [{ id: 'a', lat: 9, lon: 9 }, { id: 'b', lat: 3, lon: 4 }]); put('sub-bases.json', [{ id: 'd', lat: 1, lon: 1 }]);
  assert.deepEqual(loadBases(dir).map((b) => b.id), ['a', 'b']);
  assert.ok(loadBases('data').length > 400);
});

const H = 3600, iran = ['OIII', 'OIIE', 'OIFM'];
const said = (ids, t) => Object.fromEntries(ids.map((i) => [i, { t, lat: 35, lon: 51 }]));
const others = ['MUHA', 'MUVR', 'RCTP', 'RCSS', 'LLBG', 'LLER'];
test('airports: reads quoted reports and refuses a changed file', () => {
  const csv = 'No errors\nraw_text,station_id,observation_time,latitude,longitude,temp_c\n"METAR OIII 262030Z, X",OIII,2026-12-26T20:30:00.000Z,35.69,51.31,4\n"METAR KJFK",KJFK,2026-12-26T20:30:00.000Z,40,-73,4';
  assert.deepEqual(airports.parse(csv), { OIII: { t: Date.parse('2026-12-26T20:30:00Z') / 1000, lat: 35.69, lon: 51.31 } });
  assert.throws(() => airports.parse('<html>'), /columns/);
});
test('airports: a whole country quiet for 12 hours is reported, one airport still talking is not', () => {
  const mem = {}, m2 = {};
  airports.remember(mem, said([...iran, ...others], now), now); airports.remember(m2, said([...iran, ...others], now), now);
  for (let h = 1; h <= 13; h++) { airports.remember(mem, said(others, now + h * H), now + h * H); airports.remember(m2, said([...others, 'OIII'], now + h * H), now + h * H); }
  assert.deepEqual(airports.judge(mem, now + 13 * H).map((s) => [s.id, s.value, s.situation]), [['airports-iran', '3 airports silent for 13 hours', null]]);
  assert.deepEqual(airports.judge(mem, now + 11 * H), []);
  assert.deepEqual(airports.judge(m2, now + 13 * H), []);
});
test('airports: a pause in our own checks is not silence, and a dead feed is an error', () => {
  const mem = {};
  airports.remember(mem, said([...iran, ...others], now), now); airports.remember(mem, said(others, now + 20 * H), now + 20 * H);
  assert.deepEqual(airports.judge(mem, now + 20 * H), []);
  const all = {}; airports.remember(all, said([...iran, ...others, 'EPWA', 'EPKK', 'OJAI', 'OJAQ'], now), now);
  assert.throws(() => airports.judge(all, now + 14 * H), /feed/);
});
test('airports: Yom Kippur 2025 is expected, an ordinary day is not', () => {
  assert.equal(airports.yomKippur(Date.parse('2025-10-01T11:00:00Z') / 1000), true); assert.equal(airports.yomKippur(Date.parse('2025-06-13T11:00:00Z') / 1000), false);
});
test('photos: a white-out is noticed and the stretch keeps bright ground apart', () => {
  assert.equal(washedOut(new Uint8Array([255, 255, 255, 9, 9, 9]), 3), true); assert.equal(washedOut(new Uint8Array(30), 3), false);
  const band = { data: Uint16Array.from({ length: 700 }, (_, i) => 3000 + i) }, { data } = stretch([band, band, band]);
  assert.ok(data[0] < 5 && data[699 * 3] > 250 && Math.abs(data[350 * 3] - 128) < 6);
});
test('air traffic is compared with the same time of day, and never counts as a warning sign', () => {
  const r = gps.REGIONS[0], t = 1.8e9, past = Array.from({ length: 14 }, (_, i) => [t - (i + 1) * 86400, 1, 100]);
  assert.match(gps.traffic(r, 40, past, t).label, /Far fewer/); assert.equal(gps.traffic(r, 40, past, t).supports, false);
  assert.match(gps.traffic(r, 90, past, t).label, /^Aircraft heard/);
  assert.match(gps.traffic(r, 40, past.map(([x, p, n]) => [x - 6 * 3600, p, n]), t).normal, /0 of 14/); assert.match(gps.traffic(r, 40, [[t - 86400, 1]], t).normal, /not known yet/);
});
