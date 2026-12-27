import assert from 'node:assert/strict';
import test from 'node:test';
import { SEAS, W, around, sailing, seaAt } from '../estimates/sea.mjs';
import { captionDay, fromCaption, fromJapan, fromRecords, keyOf } from '../estimates/sightings.mjs';
import { basinAhead, mix, parts, smallest } from '../estimates/model.mjs';
import { airItems, build, circle as around1, fromRoster, guessedAway, isAway, onlyNew, sameShip, tally, unitsByKey } from '../estimates/estimate.mjs';
import { Fields, silences, stops } from '../estimates/air.mjs';
import { collect } from '../estimates/ships.mjs';
import { outline, view } from '../../site/estimates/estimates-layer.mjs';

const DAY = 86400e3, now = Date.parse('2026-12-26T12:00Z'), sea = (la, lo) => SEAS[seaAt[around(la, lo, 1)[0]]];
test('seas and sailing distances', () => {
  assert.equal(sea(18, 130), 'Philippine Sea'); assert.equal(sea(15, 114), 'South China Sea');
  const d = sailing(around(36.95, -76.33, 1), 20000), to = (la, lo) => d[around(la, lo, 1)[0]];
  assert.ok(to(36.6, -6.4) > 5800 && to(36.6, -6.4) < 6600, 'Norfolk to Rota');
  assert.ok(to(32.7, -117.2) > 7000 && to(32.7, -117.2) < 9500, 'Norfolk to San Diego goes through Panama');
  assert.equal(to(42, 50.5), Infinity, 'the Caspian can not be reached');
});
test('captions give a ship, a day and a place', () => {
  const s = fromCaption({ title: 'Flight ops', text: 'A Sailor aboard USS George H.W. Bush (CVN 77), Nov. 30, 2026.', place: 'PHILIPPINE SEA', date: '2026-11-29', url: 'https://x' });
  assert.deepEqual([s.length, s[0].id, s[0].place, s[0].kind, new Date(s[0].t).toISOString().slice(0, 10)], [1, 'us-cvn-77', 'Philippine Sea', 'carrier', '2026-11-30']);
  assert.equal(captionDay('on Sept. 5, 2026'), '2026-09-05');
  assert.deepEqual(fromCaption({ title: '', text: 'USS Portland (LPD 27), Sept. 12, 2026', place: 'SAN DIEGO, CALIFORNIA, US', date: '2026-12-17', url: '' }), [], 'dates that disagree are left out');
  assert.equal(fromCaption({ title: '', text: 'USS Portland (LPD 27), Dec. 17, 2026', place: 'SAN DIEGO, CALIFORNIA, US', date: '2026-12-17', url: '' })[0].port, true);
  assert.deepEqual(fromCaption({ title: '', text: 'USS Portland (LPD 27)', place: 'OHIO, US', date: '2026-12-17', url: '' }), []);
});
test('one name for a ship across lists', () => {
  assert.equal(keyOf({ country: 'CN', hull: '103', kind: 'surface', id: 'cn-103-anshan' }), 'cn-103');
  assert.equal(keyOf({ country: 'GB', name: 'HMS Agamemnon', id: 'a' }), keyOf({ country: 'GB', name: 'Agamemnon', id: 'b', class: 'Astute-class submarine' }));
  const jp = fromJapan([{ country: 'CN', url: 'u', sightings: [{ at: '2026-12-20T03:00Z', lat: 25.5, lon: 126.4, radiusKm: 30, heading: 'southeast', from: 'near Miyako', ships: [{ class: 'Renhai-class (Type 055) destroyer', hull: '103' }] }] }]);
  assert.equal(jp[0].id, 'cn-103'); assert.equal(basinAhead(jp[0]), 'outside'); assert.equal(basinAhead(jp[0], true), 'inside');
});
test('sightings from the ship list: once each, on the right ship', () => {
  const units = [{ id: 'sh-ru-055', name: 'Marshal Ustinov', hull: '055', kind: 'surface', country: 'RU' }, { id: 'sh-ru-k', name: 'Kasimov', hull: '055', kind: 'surface', country: 'RU' }, { id: 'sh-ru-tug', name: 'Tug', hull: '055', kind: 'support', country: 'RU' }];
  const said = [{ id: 'sh-ru-k', t: '2026-12-10', lat: 57.8, lon: 11.5, radiusKm: null, place: 'Baltic Sea', status: 'underway', source: 's', url: 'https://s' }, { id: 'sh-ru-k', t: '2026-12-01', lat: 60, lon: 29.8, radiusKm: 5, place: 'Kronstadt', status: 'port', source: 's', url: 'https://s' }];
  const by = unitsByKey(units, said); assert.equal(by.get('ru-055').name, 'Kasimov');
  const got = fromRoster(units, now, said); assert.equal(got.length, 2); assert.deepEqual(got[0].seas, ['Baltic Sea']); assert.equal(got[0].port, false); assert.equal(got[1].port, true);
  assert.deepEqual(onlyNew(got, [{ id: 'ru-055', t: got[0].t }]).map((s) => s.place), ['Kronstadt']);
  assert.equal(sameShip([{ id: 'ru:kasimov', name: 'Kasimov', navy: 'RU' }], by)[0].id, 'ru-055');
});
test('ships on a visit and ships at home are not treated alike', () => {
  const s = { navy: 'GB', kind: 'surface', port: true, radiusKm: 5, bases: [[50.8, -1.1]] };
  assert.equal(isAway({ ...s, lat: 35.29, lon: 139.66 }), true); assert.equal(isAway({ ...s, lat: 50.8, lon: -1.11 }), false);
  assert.equal(guessedAway({ ...s, lat: 50.8, lon: -1.11 }, 20), true); assert.equal(guessedAway({ ...s, lat: 50.8, lon: -1.11, repair: true }, 20), false);
  assert.equal(isAway({ navy: 'US', kind: 'surface', lat: 35, lon: 139, radiusKm: 5 }), false);
});
test('chances add up, stay on the sea and stay within reach', () => {
  const s = { id: 'x', navy: 'CN', kind: 'surface', t: now - 2 * DAY, lat: 25.5, lon: 126.4, radiusKm: 30, heading: 'southeast' }, P = parts([s], null, now);
  for (const [k, p] of Object.entries(P.out)) if (p) assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-3, k);
  const p = mix(P, { near: 1, any: 1, ports: 5 }); assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-3, 'a silent part gives its weight away');
  assert.ok(P.cells.every((c) => seaAt[c] >= 0 && P.d[c] <= P.max));
  const [a, b] = smallest(P.cells, p, [0.5, 0.8]); assert.ok(a.length < b.length && a.every((c) => b.includes(c)));
  const c = around1(P.cells, p); assert.ok(c.p > 0 && c.p <= 1.001);
});
test('counts keep within what is known', () => {
  assert.deepEqual(tally([1, 1, 0], 0, 2), { estimate: 2, low: 2, high: 2 });
  const t = tally(Array(10).fill(0.3), 10, 1); assert.equal(t.estimate, 6); assert.ok(t.low >= 1 && t.low < 6 && t.high > 6 && t.high <= 20);
});
test('a full run: fresh ships get no estimate, old ones do, and list ids are used', async () => {
  const rec = (o) => ({ kind: 'surface', type: 'destroyer', country: 'US', precision: 'port', radiusKm: 5, status: 'port', source: 's', url: 'https://s', track: [], ...o });
  const files = { 'reported.json': [rec({ id: 'a', name: 'USS Test', hull: 'DDG-901', lat: 36.95, lon: -76.33, asOf: '2026-12-26', place: 'Norfolk' }), rec({ id: 'b', name: 'USS Older', hull: 'DDG-902', lat: 36.95, lon: -76.33, asOf: '2026-12-10', place: 'Norfolk' })],
    'roster/submarines.json': { units: [{ id: 'sh-us-ssn-903', name: 'USS Deep', hull: 'SSN-903', type: 'Attack submarine', class: 'Virginia-class', country: 'US', status: 'active', homePort: { name: 'Groton', lat: 41.39, lon: -72.09 }, last: null, source: 's', url: 'https://s' }] },
    'asia/latest.json': { japan: [], taiwan: [9, 8, 7, 7, 10, 6].map((ships, i) => ({ date: `2026-12-${25 - i}`, ships })) }, 'buildup-watch.json': { situations: [{ id: 'taiwan', attackers: ['CN'], target: [23.8, 120.5], nearKm: 600 }] } };
  const r = await build({ read: (f) => files[f] || null, now, threads: 1, limit: (id) => /90\d$/.test(id) });
  const ids = r.items.map((i) => i.id);
  assert.ok(!ids.includes('us-ddg-901')); assert.ok(ids.includes('us-ddg-902')); assert.ok(ids.includes('sh-us-ssn-903'));
  const sub = r.items.find((i) => i.id === 'sh-us-ssn-903'); assert.equal(sub.basis, 'home port'); assert.equal(sub.tested, null); assert.ok(sub.still <= 0.71);
  const tw = r.situations.find((s) => s.situation === 'taiwan'); assert.equal(tw.confirmed, 9); assert.ok(tw.low <= tw.estimate && tw.estimate <= tw.high);
  for (const i of r.items) { assert.ok(i.p > 0 && i.p < 1 && i.radiusKm > 0 && i.from.url.startsWith('https://')); assert.ok(view(r).area(i.id).features.length === 2); }
});
test('aircraft: landings, silences and recording gaps', () => {
  const t = now / 1000 - 5 * 3600, up = [[t - 600, 30, 40, 20000, 400, 90], [t, 30, 41, 20000, 400, 90]], land = [[t - 9e4, 30, 42.5, 1000, 130, 90], [t - 8.9e4, 30, 42.5, 500, 100, 90]];
  assert.equal(silences(up, now / 1000).length, 1); assert.equal(silences([[t - 60, 30, 40, 2500, 180, 90], [t, 30, 40, 2000, 160, 90]], now / 1000).length, 0, 'last heard landing');
  assert.equal(stops(land).length, 2);
  const f = new Fields([{ type: 'air', name: 'A', lat: 30, lon: 42.5 }]); assert.equal(f.at(30.01, 42.5).name, 'A'); assert.equal(f.list.length, 1);
  const all = new Map([['ac-1', { country: 'US', type: 'C17', p: [...land, ...up] }], ['ac-2', { p: [[now / 1000 - 60, 0, 0, 30000, 400, 0]] }]]);
  const out = airItems(all, [{ type: 'air', name: 'A', lat: 30, lon: 42.5 }, { type: 'air', name: 'B', lat: 30, lon: 35 }], now);
  assert.equal(out.length, 1); assert.equal(out[0].fields[0].name, 'A'); assert.ok(out[0].p > 0.5);
  all.hours = new Set([Math.floor(t / 3600)]); assert.equal(airItems(all, [{ type: 'air', name: 'A', lat: 30, lon: 42.5 }], now).length, 0, 'nobody was recording');
});
test('the photo reader stops when asked to slow down', async () => {
  let n = 0; const st = {}; const ok = await collect(st, now, async () => { n++; return null; }, async () => {});
  assert.equal(ok, 0); assert.equal(n, 1); assert.match(st.error, /pause/);
});
test('areas become outlines with holes, without inner lines', () => {
  const grid = { step: 1, columns: 360, west: -180, south: -90 }, g = outline([10, 10, 3, 11, 10, 1, 11, 12, 1, 12, 10, 3], grid);
  assert.equal(g.coordinates.length, 1); assert.equal(g.coordinates[0].length, 2); assert.equal(g.coordinates[0][0].length, 5);
  assert.equal(outline([10, 10, 1, 11, 11, 1], grid).coordinates.length, 2, 'corners only touch'); assert.equal(W, 720);
});
