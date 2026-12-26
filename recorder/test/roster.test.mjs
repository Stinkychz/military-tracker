import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fromMictronics, merge, unzip } from '../roster/airframes.mjs';
import { coverage, heard, units } from '../roster/build.mjs';
import { HOLD_DAYS, kindOf, readCountry, settle, total } from '../roster/fleets.mjs';
import { count, fleetRows } from '../roster/wikitable.mjs';

test('counts: only plain present numbers', () => {
  assert.deepEqual(['1,204', '36 (+4)', '~20', '187', '| 17', '200+', '<422', '', 'unknown', '4 on order', 'F-16', '6/10', '2006', '2006–2014'].map(count), [1204, 36, 20, 187, 17, 200, 422, null, null, null, null, null, null, null]);
  assert.equal(count('440 - 450'), 440, 'a range counts at its low end');
  assert.equal(count('7 ¦ 4 ¦ 0 (+3)'), 11, 'one count per variant is added up');
});
const table = (rows, head = 'Aircraft !! Origin !! Type !! Variant !! In service !! Notes') => `{| class="wikitable"\n! ${head}\n|-\n${rows}\n|}`;
test('fleet table: groups, links, refs, attributes and shared counts', () => {
  const r = fleetRows(table(`! colspan="6" | Combat aircraft
|-
| [[F-16 Fighting Falcon|F-16]] || {{flag|US}} || [[Multirole combat aircraft|multirole]] || F-16C || 40<ref name="x">{{cite web|title=y | date=3 May 2024 | access-date=1 June 2026}}</ref> || 5 on order
|-
| rowspan="2" | [[C-130 Hercules]]
| US
| transport
| C-130H
| rowspan="2" style="text-align:center;" | 12<ref name="World Air Forces 2025" />
|
|-
| US || transport || C-130J ||`));
  assert.deepEqual(r.map((x) => [x.group, x.type, x.variant, x.count, x.year, x.shared]), [['Combat aircraft', 'F-16', 'F-16C', 40, 2024, false], ['Combat aircraft', 'C-130 Hercules', 'C-130H', 12, 2025, false], ['Combat aircraft', 'C-130 Hercules', 'C-130J', null, 2025, true]]);
});
test('retired aircraft, missiles and guns are not counted', () => {
  const row = '| X || US || a || b || 5 ||';
  const text = ['Current inventory', 'Retired aircraft', 'Anti-aircraft artillery', 'Air defence / Missiles', 'Former'].map((h) => `== ${h} ==\n${table(row)}`).join('\n');
  assert.deepEqual(fleetRows(text).map((r) => r.section), ['Current inventory']);
});
test('drones are told apart by heading or by a control column', () => {
  const r = fleetRows(table('| MQ-9 || USAF || Reaper || Unmanned || 30 || \n|-\n| F-15 || USAF || Fighter || Manned || 60 ||', 'Aircraft !! Maker !! Role !! Control !! Inventory !! Notes'));
  assert.deepEqual(r.map((x) => [x.type, x.uncrewed]), [['MQ-9', true], ['F-15', false]]);
});
test('kinds', () => {
  const k = (type, role = '', group = '') => kindOf({ type, role, group, variant: '', section: '', uncrewed: false });
  assert.deepEqual([k('F-15 Eagle', 'trainer'), k('Xian H-6', 'Strategic bomber'), k('UH-60 Black Hawk'), k('E-2 Hawkeye', 'AEW&C'), k('KC-135R', 'aerial refueling'), k('T-6 Texan II', 'trainer'), k('Mil Mi-17'), k('F-35A Lightning II'), k('MH-60R Seahawk', 'ASW')],
    ['fighter', 'bomber', 'helicopter', 'early warning', 'tanker', 'trainer', 'helicopter', 'fighter', 'helicopter']);
});
test('a sudden jump keeps the last good figures until it has stood for a week', () => {
  const c = (n, key = 'k') => ({ rows: [{ crewed: true, count: n }], missing: [], key }), day = 86400;
  assert.equal(total(settle(c(100), c(110), null, 0).use.rows), 110);
  const first = settle(c(100), c(900), null, 0);
  assert.equal(total(first.use.rows), 100);
  assert.equal(total(settle(c(100), c(900), first.pending, (HOLD_DAYS - 1) * day).use.rows), 100);
  assert.equal(total(settle(c(100), c(900), first.pending, HOLD_DAYS * day).use.rows), 900);
  assert.equal(total(settle(c(100), c(900, 'new rules'), null, 0).use.rows), 900, 'our own change is not vandalism');
  const gone = { rows: [], missing: ['Article'], key: 'k' };
  assert.equal(total(settle(c(100), gone, { total: 0, since: 0 }, 99 * day).use.rows), 100, 'a vanished article never empties a country');
});
test('every listed article pattern is valid and countries are two letters', () => {
  const map = JSON.parse(fs.readFileSync(new URL('../roster/articles.json', import.meta.url), 'utf8'));
  for (const [c, l] of Object.entries(map)) { assert.match(c, /^[A-Z]{2}$/); for (const [t, s, only] of l) { assert.ok(t && typeof s === 'string'); if (only) new RegExp(only, 'i'); } }
  const r = readCountry([['Gone', 'Air Force']], {}, 2026);
  assert.deepEqual([r.rows, r.missing], [[], ['Gone']]);
});
test('airframe lists: military flag, merging, zip', () => {
  const mic = fromMictronics({ ABCDEF: { r: '1', t: 'F16', f: '10', d: '' }, ABCDE0: { r: 'N1', t: 'C172', f: '00', d: '' } });
  assert.deepEqual(Object.keys(mic), ['abcdef']);
  assert.deepEqual(merge(mic, { abcdef: ['Tactical', 'USAF', 'F-16C', 'F16'] }).abcdef, { reg: '1', op: 'USAF', type: 'F-16C', code: 'F16', from: 'both' });
  const name = Buffer.from('a.json'), body = zlib.deflateRawSync('{"x":1}');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(name.length, 26);
  const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(body.length, 20); dir.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + name.length + body.length, 16);
  assert.equal(unzip(Buffer.concat([local, name, body, dir, name, end]), 'a.json').toString(), '{"x":1}');
});
test('last heard place: newest wins, survives after its day is deleted, never invented', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-'));
  const put = (d, h, p) => { const f = path.join(dir, 'tracks', d); fs.mkdirSync(f, { recursive: true }); fs.writeFileSync(path.join(f, h + '.json'), JSON.stringify({ assets: { 'ac-ae0001': { reg: '1', type: 'F16', p }, 'sh-1': { p: [[1, 1, 1]] } } })); };
  put('2026-01-01', '05', [[100, 10, 20, 30000, 400, 0]]);
  put('2026-01-02', '05', [[200, 11, 21, 500, 100, 0]]);
  const a = heard([dir], {});
  assert.deepEqual(a.last.ae0001.p, [200, 11, 21]);
  assert.equal(a.last.ae0001.landed, true);
  assert.equal(a.days.length, 1, 'the newest day is read again next time');
  fs.rmSync(path.join(dir, 'tracks'), { recursive: true });
  assert.deepEqual(heard([dir], a).last.ae0001.p, [200, 11, 21]);
  const by = units({ ae0001: { reg: '1', op: '', type: '', code: 'F16', from: 'both' }, ae0002: { reg: '2', op: '', type: '', code: 'F16', from: 'both' } }, a.last, 300);
  assert.deepEqual(by.US.map((u) => [u.id, u.status, u.last?.lat ?? null]), [['ac-ae0001', 'active', 11], ['ac-ae0002', 'unknown', null]]);
  assert.deepEqual(coverage({ US: { rows: [{ crewed: true, count: 5, basis: 2024 }, { crewed: true, count: null, basis: null }] }, YE: { rows: [] } }, by).map((c) => [c.country, c.published, c.listed, c.located, c.uncounted]), [['US', 5, 2, 1, 1], ['YE', null, 0, 0, 0]]);
});
