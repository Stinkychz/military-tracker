import {readdirSync, readFileSync} from 'node:fs'; import test from 'node:test'; import {execFileSync} from 'node:child_process'; import assert from 'node:assert/strict';
import {freshest, heardNear, fixAt, freshness, db, liveStatus, movingAt, setShips, shipNamed, rosterShip, tooOld, withNewer, outdated} from './data.js'; import {search, patterns} from './find.js'; import {fmtLocal, ageDays, dayMs, circle} from './util.js';
const ship = {fixes: [{date: '2026-12-01', lat: 1, lon: 1}, {date: '2026-12-10', lat: 2, lon: 2, precision: 'port'}]};
test('shows only what had been reported by the chosen time', () => {
  assert.equal(fixAt(ship, dayMs('2026-11-30')), null);
  assert.equal(fixAt(ship, dayMs('2026-12-05')).lat, 1); assert.equal(fixAt(ship, dayMs('2026-12-20')).lat, 2); assert.equal(fixAt(ship, dayMs('2026-12-20')).age, 10);
});
test('older reports are fainter', () => assert.ok(freshness(1) > freshness(10) && freshness(10) > freshness(60)));
test('an age is never negative', () => assert.equal(ageDays('2026-12-27', dayMs('2026-12-26')), 0));
test('an uncertainty circle has the right size', () => { const [, lat] = circle(0, 0, 111.2)[0]; assert.ok(Math.abs(lat - 1) < 0.01); });
test('a live aircraft without a position is counted but not placed', async () => {
  db.live = {generated: 1000, assets: {a: {kind: 'air', p: [990, 5, 6, 100, 200, 90]}, b: {kind: 'air', p: null}}};
  const s = liveStatus(1000e3); assert.equal(s.heard, 2); assert.equal(s.placed, 1);
  const m = await movingAt(1000e3, true); assert.equal(m.length, 1); assert.deepEqual([m[0].lat, m[0].lon, m[0].seen], [5, 6, 990e3]);
});
test('page files are stamped, so browsers never mix versions', () => { execFileSync(process.execPath, [new URL('../../tools/stamp.mjs', import.meta.url).pathname, '--check']); });
test('searching for a kind of ship gives those ships, before events that mention the word, and a repeated notice once', () => {
  const was = {...db}, clue = id => ({id, x: 'clue', title: 'Advice for carrier crews'});
  Object.assign(db, {assets: [{id: 'n', name: 'USS Nimitz', type: 'Nimitz-class aircraft carrier'}, {id: 'm', name: 'Carrier Bay', type: 'Base ship'}], extra: [clue('c1'), clue('c2')], sites: [], buildups: [], conflicts: [], bases: [], lastSeen: [], allEvents: [{id: 'e', isEvent: true, name: 'Bulk carrier struck', title: 'Bulk carrier struck'}]});
  for (const q of ['carrier', 'Carriers']) assert.deepEqual(search(q, []).map(x => x.id), ['n', 'm', 'c1', 'e'], q); assert.deepEqual(search('(', []), []); Object.assign(db, was);
});
test('search puts situations first, then names, then other mentions', () => {
  const was = {...db}; Object.assign(db, {assets: [{id: 'k', name: 'Future USS John F. Kennedy', type: 'Ford-class'}, {id: 'g', name: 'USS Gerald R. Ford'}], buildups: [{id: 'b'}], conflicts: [], bases: [], allEvents: [], lastSeen: [], byId: new Map([['b', {id: 'b', isBuildup: true, title: 'Forces near Ford Island'}]])});
  assert.deepEqual(search('ford', []).map(x => x.id), ['b', 'g', 'k']); Object.assign(db, was);
});
test('search knows everyday words, spellings and codes, and does not match the middle of a word', () => {
  const hits = (q, s) => patterns(q).every(re => re.test(s));
  for (const [q, s] of [['bomber', 'B-52H Stratofortress'], ['F35', 'F-35A Lightning II'], ['f-35', 'F35'], ['tanker', 'Boeing KC-135 Stratotanker'], ['refueling tanker', '11 refueling tankers arrived'], ['Kiev', 'Kyiv'], ['USA', 'United States'], ['uk', 'United Kingdom'], ['russian navy', 'Yelnya | Russian Navy'], ['spy plane', 'Boeing RC-135'], ['ICBM', 'intercontinental missiles'], ['carriers', 'aircraft carrier']]) assert.ok(hits(q, s), `${q} finds ${s}`);
  for (const [q, s] of [['uk', 'JS Suzutsuki'], ['usa', 'JMSDF Shimofusa'], ['ford', 'RAF Fairford'], ['F-35', 'F-350'], ['bomber', 'MH-60R Seahawk']]) assert.ok(!hits(q, s), `${q} does not find ${s}`);
  const was = {...db}; Object.assign(db, {assets: [], extra: [], sites: [], buildups: [], conflicts: [], bases: [], allEvents: [], lastSeen: []});
  assert.equal(search('tanker', [{id: 'a', live: true, name: 'RCH101', type: 'K35R', country: 'US'}]).length, 1); Object.assign(db, was);
});
test('local time shows the day only when it differs', () => {
  const t = Date.parse('2026-12-26T20:21:00Z');
  assert.equal(fmtLocal(t, 'America/Phoenix'), '13:21 your time'); assert.equal(fmtLocal(Date.parse('2026-12-26T02:00:00Z'), 'America/Phoenix'), '25 Dec, 19:00 your time'); assert.equal(fmtLocal(t, 'UTC'), '');
});
test('no page file holds a leftover merge conflict', () => {
  const root = new URL('../', import.meta.url), text = readdirSync(root, {recursive: true}).filter(f => /\.(html|css|js|mjs|json)$/.test(f));
  for (const f of text) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /^(<{7}|>{7}) /m, f);
});
test('a live ship gets its real name from its radio number, unless the countries disagree', async () => {
  const s = {id: 'ms-1', mmsi: 1, name: 'US GOV VESSEL', country: 'US', category: 'government', basis: 'b', lat: 1, lon: 2, t: 990}, r = {id: 'sh-1', name: 'USS Example', hull: 'DDG-1', type: 'Example-class destroyer', country: 'US', report: 'us-example'};
  assert.equal(shipNamed({...s, country: 'CN'}, r), null); assert.equal(shipNamed(s, undefined), null);
  db.shipRadio = {1: r}; setShips([s], 1000e3); const m = db.ships.get('ms-1');
  assert.deepEqual([m.name, m.broadcast, m.type, m.ref, m.lat], ['USS Example', 'US GOV VESSEL', 'Example-class destroyer', 'us-example', 1]);
  assert.equal(search('gov vessel', [m]).length, 1); db.shipRadio = {}; setShips([], 0);
});
test('a ship from the navy lists is drawn only from a dated report, as an area when the place is wide', () => {
  const u = last => rosterShip({id: 'sh-x', name: 'X', class: '|Type 1', kind: 'ship', country: 'CN', home: {lat: 1, lon: 1}, last});
  const port = u({t: '2026-11-05', lat: 5, lon: 6, radiusKm: 8, place: 'Port', how: 'report', status: 'underway'});
  assert.deepEqual([port.precision, port.type, port.kind, port.status, port.asOf], ['port', 'Type 1', 'surface', null, '2026-11-05']);
  assert.equal(u({t: '2026-11-05', lat: 5, lon: 6, radiusKm: 700, how: 'report'}).precision, 'area'); assert.equal(u({t: '2026-11-05', lat: 5, lon: 6, how: 'report'}).precision, 'area');
  assert.equal(u({t: 1798332783, lat: 5, lon: 6, how: 'signal'}), null); assert.equal(u(null), null);
  assert.ok(tooOld({roster: true, fix: {age: 121}}) && !tooOld({roster: true, fix: {age: 120}}) && !tooOld({fix: {age: 400}}));
});
test('an aircraft heard without a position is shown only as near its receiver, and junk signals are left out', () => {
  const a = {name: 'RCH8001', type: 'C17', country: 'US', kind: 'air', rough: [32, 34.2], p: null, asOf: 100};
  const n = heardNear('ac-ae0001', a, 160e3); assert.deepEqual([n.near, n.lat, n.lon, n.kt, n.seen, n.radiusKm], [true, 32, 34.2, null, 100e3, 450]);
  for (const bad of [{rough: null}, {country: ''}, {name: '00000000', type: '', reg: ''}]) assert.equal(heardNear('ac-ae0001', {...a, ...bad}, 160e3), null);
});
test('a later automatic report replaces an old hand-checked one and keeps it as a step', () => {
  const old = {id: 'r', name: 'R', asOf: '2026-12-01', lat: 1, lon: 1, place: 'A', note: 'n', regionOnly: true}, seen = {id: 'sh-r', reportId: 'r', roster: true, asOf: '2026-12-09', lat: 2, lon: 2, place: 'B', precision: 'port', radiusKm: 8};
  const [a, b] = withNewer([old], [seen, {id: 'sh-q'}]); assert.deepEqual([a.id, a.place, a.asOf, a.track[0].place, a.note, a.regionOnly, a.roster], ['r', 'B', '2026-12-09', 'A', null, false, undefined]); assert.equal(b.id, 'sh-q');
  assert.equal(withNewer([old], [{...seen, asOf: '2026-11-30'}])[0], old);
});
test('an old report leaves the live map, sooner when an estimate can take its place, but a ship in dock stays', () => {
  const at = (age, status) => ({status, fix: {age}}); assert.ok(outdated(at(31), false) && outdated(at(15), true)); assert.ok(!outdated(at(15), false) && !outdated(at(14), true) && !outdated(at(200, 'maintenance'), true));
});

test('a newer aircraft reading replaces the published aircraft and leaves the ships', () => {
  const live = {generated: 100, feeds: {}, assets: {'ac-1': {name: 'old'}, 'ac-2': {name: 'gone'}, 'ms-3': {name: 'ship'}}}, b = {v: 1, generated: 160, assets: {'ac-1': {name: 'new'}}};
  assert.deepEqual(freshest(live, b), {...live, generated: 160, assets: {'ms-3': {name: 'ship'}, 'ac-1': {name: 'new'}}});
  assert.equal(freshest(live, {...b, generated: 90}), live); assert.equal(freshest(live, null), live); assert.equal(freshest(null, b), null);
});

test('aircraft that are not plainly military say so, and are not counted as military', async () => {
  const p = [100, 1, 2, 3000, 200, 90];
  db.live = {generated: 160, assets: {'ac-a': {name: 'A', type: 'B737', model: 'Boeing C-40A Clipper', country: 'US', p}, 'ac-b': {name: 'B', type: 'B350', role: 'police', country: 'US', p}, 'ac-c': {name: 'C', type: 'C130', maybe: 'Only a list says so.', country: 'US', p}}};
  assert.deepEqual([liveStatus(160e3).heard, liveStatus(160e3).placed], [2, 2]);
  const {airType, whose} = await import('./photo.js'), all = await movingAt(160e3, true), [a, b, c] = ['ac-a', 'ac-b', 'ac-c'].map(id => all.find(x => x.id === id));
  assert.deepEqual([a, b, c].map(whose), ['', 'Police aircraft', 'Probably military']); assert.equal(airType(a), 'Boeing C-40A Clipper'); assert.equal(airType(c).includes('C-130'), true);
});
