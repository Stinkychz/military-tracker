import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fromMictronics, merge, unzip } from '../roster/airframes.mjs';
import { coverage, heard, units } from '../roster/build.mjs';
import { HOLD_DAYS, kindOf, readCountry, settle, total } from '../roster/fleets.mjs';
import { armyUnits, based, keptUnits, sameType, typesIn } from '../roster/based.mjs';
import { fromBrackets, fromLists, fromTables, homeBases, readSquadrons } from '../roster/squadrons.mjs';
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

test('squadrons: tables give the unit, its aircraft and its base, and skip units without aircraft', () => {
  const text = `== Active ==\n${table('| 9 Sqn || [[Nellis Air Force Base|Nellis AFB]] || F-16C\n|-\n| 5th Intelligence Squadron || [[Nellis Air Force Base|Nellis AFB]] || Cyber\n|-\n| 7 Sqn || Hunan, [[Hunan]] || J-10C', 'Squadron !! Base !! Aircraft')}\n== Former squadrons ==\n${table('| 1 Sqn || [[X Air Base]] || F-4E', 'Squadron !! Base !! Aircraft')}`;
  assert.deepEqual(fromTables(text).map((u) => [u.name, u.kind, u.baseTitle]), [['9 Sqn', 'fighter', 'Nellis Air Force Base'], ['7 Sqn', 'fighter', null]], 'a province is not a base');
});
test('squadrons: bullet lists inherit the base of the wing above', () => {
  const text = '== Structure ==\n* 4th Wing, at [[Grosseto Air Base]]\n** 9th Flight Group with [[Eurofighter Typhoon]]\n** Air Police Squadron\n* 5th Wing\n** 8th Squadron with [[Eurofighter Typhoon]]\n';
  assert.deepEqual(fromLists(text, new Set(['Eurofighter Typhoon'])).map((u) => [u.name, u.base]), [['9th Flight Group', 'Grosseto Air Base']], 'and nothing leaks into the next wing');
});
test('squadrons: the bracket layouts', () => {
  const r = fromBrackets('* 11th Fighter Wing, based at [[Daegu International Airport|Daegu]] (F-15K)\n* [[Sunchon Airport|Sunchon]] - 55th Air Regiment {Attack} (Su-25K), 57th Air Regiment {Fighter} (MiG-29/UB)\n* [[2nd Air Wing]] ([[Chitose Air Base]]: [[201st Squadron|201SQ]], F-15J/DJ, T-4; [[203rd Squadron|203SQ]], F-15J/DJ)');
  assert.deepEqual(r.map((u) => [u.name, u.kind, u.baseTitle]), [['11th Fighter Wing', 'fighter', 'Daegu International Airport'], ['55th Air Regiment', 'attack', 'Sunchon Airport'], ['57th Air Regiment', 'fighter', 'Sunchon Airport'], ['201 Squadron, 2nd Air Wing', 'fighter', 'Chitose Air Base'], ['203 Squadron, 2nd Air Wing', 'fighter', 'Chitose Air Base']]);
});
test('squadrons: a list that shrinks suddenly is held for a week, and units are placed only at known bases', () => {
  const map = { XX: [['A Air Base', 'Air Force', 'base']] }, day = 86400;
  const page = (n) => ({ 'A Air Base': { title: 'A Air Base', rev: 1, edited: '2026-01-01', text: '== Based units ==\n' + Array.from({ length: n }, (_, i) => `* No. ${i + 1} Squadron – F-16C`).join('\n') } });
  const a = readSquadrons(map, page(9), new Set(), {}, 0);
  const b = readSquadrons(map, page(2), new Set(), a, day);
  assert.equal(Object.values(b)[0].units.length, 9);
  assert.equal(Object.values(readSquadrons(map, page(2), new Set(), b, 9 * day))[0].units.length, 2);
  assert.equal(Object.values(readSquadrons(map, {}, new Set(), b, 99 * day))[0].units.length, 9, 'a vanished article never empties the list');
  const { units: placed } = homeBases(a, { 'A Air Base': [1, 2] });
  assert.equal(new Set(placed.map((u) => u.id)).size, 9);
  assert.deepEqual(placed[0].homeBase, { name: 'A Air Base', lat: 1, lon: 2 });
  assert.equal(homeBases(a, {}).units[0].homeBase.lat, null);
  assert.ok(!('last' in placed[0]), 'a home base is never a sighting');
});
test('fleet options: rows still flying under "Previous", wrong rows, German tables, a second total', () => {
  const ref = (y) => `<ref>{{cite web|date=${y}}}</ref>`;
  const text = `== Previous inventory ==\n${table(`| MA60 || CN || Transport || || 2${ref(2024)} ||\n|-\n| MiG-21 || SU || Fighter || || 9${ref(2015)} ||`)}`;
  const pages = { A: { title: 'A', text, rev: 1 }, 'de:B': { title: 'B', lang: 'de', rev: 1, text: `== Aktuelle Ausrüstung ==\n${table('| [[Mil Mi-24]] || RU || [[Kampfhubschrauber]] || Mi-35 || 15 || 18', 'Luftfahrzeuge !! Herkunft !! Verwendung !! Version !! Aktiv !! Bestellt')}` } };
  assert.deepEqual(readCountry([['A', 'Air Force', null, { since: 2020 }]], pages, 2026).rows.map((r) => r.type), ['MA60']);
  assert.equal(readCountry([['A', 'Air Force', null, { since: 2020, drop: [{ type: 'MA60', variant: '', count: 2, why: 'x' }] }]], pages, 2026).rows.length, 0);
  const de = readCountry([['de:B', 'Air Force', 'equipment', { asOf: 2020 }]], pages, 2026);
  assert.deepEqual(de.rows.map((r) => [r.kind, r.count, r.basis]), [['helicopter', 15, 2020]]);
  assert.match(de.sources[0].url, /^https:\/\/de\.wikipedia/);
  const o = { asOf: '2025-10-01', sources: { s: { name: 'S', url: 'u' } }, totals: { CN: { count: 7, source: 's' } } };
  assert.deepEqual(coverage({ CN: { rows: [] } }, {}, o)[0].other, { count: 7, asOf: '2025-10-01', name: 'S', url: 'u' });
});
test('counted aircraft are shared over home bases, and every one is in the total exactly once', () => {
  assert.ok(sameType(typesIn('F-16C/D'), typesIn('F-16CJ')));
  assert.ok(!sameType(typesIn('C-130H'), typesIn('C-130J')));
  assert.ok(sameType(typesIn('Poseidon MRA1'), typesIn('P-8A')));
  const unit = (id, aircraft, kind = 'fighter', lat = 1, more = {}) => ({ id, name: id, country: 'XX', operator: 'Air Force', kind, aircraft, homeBase: { name: 'Base ' + lat, lat, lon: 2 }, source: 0, ...more });
  const row = (type, kind, count) => ({ operator: 'Air Force', type, variant: '', kind, count });
  const fleets = [{ country: 'XX', rows: [row('F-16', 'fighter', 90), row('MiG-29', 'fighter', 7), row('UH-60', 'helicopter', 100), row('An-2', 'transport', null)] }, { country: 'YY', rows: [row('Su-27', 'fighter', 5)] }];
  const squadrons = { sources: [{ asOf: '2026-01-01' }], units: [unit('1 Sqn', 'F-16C'), unit('2 Sqn', 'F-16D', 'fighter', null), unit('Brigade', 'UH-60', 'helicopter', 3, { holds: [['UH-60', 53]] })] };
  const { bases, countries } = based(fleets, squadrons, { XX: [5, 6] }), xx = countries[0];
  // A squadron takes at most 30, one whose base has no position counts as unplaced, and a brigade stops at what it is known to hold.
  assert.deepEqual(bases.map((b) => [b.name, b.count, b.kinds, b.asOf]), [['Base 1', 30, { fighter: 30 }, '2026-01-01'], ['Base 3', 53, { helicopter: 53 }, '2026-01-01']]);
  assert.deepEqual([xx.total, xx.based, xx.noBase, xx.lat], [197, 83, 114, 5]);
  assert.deepEqual(xx.kinds, { fighter: { total: 97, based: 30 }, helicopter: { total: 100, based: 53 } });
  assert.deepEqual([countries[1].based, countries[1].noBase], [0, 5], 'a country with no unit list keeps its whole number');
});
test('the kept lists are complete: every country has a middle point, every army unit a base and a source', () => {
  const json = (f) => JSON.parse(fs.readFileSync(new URL('../roster/' + f, import.meta.url), 'utf8')), centres = json('centres.json');
  for (const c of Object.keys(json('articles.json'))) assert.equal(centres[c]?.length, 2, c);
  const { units: army, sources } = homeBases(armyUnits(json('army-units.json')));
  assert.equal(army.length, sources.length);
  for (const u of army) assert.ok(u.homeBase.lat !== null && u.operator === 'Army' && sources[u.source].url, u.name);
});
test('Chinese and Russian units kept by hand: sources, services, places, and a unit in both lists counts once', () => {
  const json = (f) => JSON.parse(fs.readFileSync(new URL('../roster/' + f, import.meta.url), 'utf8'));
  for (const f of ['china-units.json', 'russia-units.json']) {
    const file = json(f), { units: kept, sources } = homeBases(keptUnits(file));
    assert.equal(kept.length, file.units.length, 'no two units share a name');
    for (const u of kept) assert.ok(/^https:/.test(sources[u.source].url) && sources[u.source].asOf && u.homeBase.name && u.kind !== 'other', u.name);
    for (const u of kept) assert.equal(u.homeBase.lat === null, /not published/.test(u.homeBase.name), u.name);
  }
  const ru = keptUnits(json('russia-units.json')), again = { country: 'RU', service: 'Air Force', link: {}, units: [{ name: '16th Guards Army Aviation Brigade', kind: 'helicopter', base: 'Elsewhere', aircraft: '' }] };
  const same = homeBases({ ...ru, again }).units.filter((u) => u.name.startsWith('16th Guards'));
  assert.deepEqual(same.map((u) => [u.homeBase.name, u.operator]), [['Zernograd Air Base', 'Air Force']], 'Russian army aviation belongs to the air force');
  const { bases } = based([{ country: 'RU', rows: [{ operator: 'Air Force', type: 'Mil Mi-26', variant: '', kind: 'helicopter', count: 999 }] }], homeBases(ru));
  assert.equal(Math.max(...bases.map((b) => b.count)), 100, 'never more than the published size of a unit');
});
