import test from 'node:test';
import assert from 'node:assert/strict';
import { gone, readFleet, shipsIn, clean, skipped } from '../roster/ships/wiki.mjs';
import { readArticle } from '../roster/ships/article.mjs';
import { parseBlock } from '../roster/ships/dump.mjs';
import { byRadio } from '../lib/ship-radio.mjs';
import { assemble, classKey, coverage, filled, kindOf, lone, parsePages } from '../roster/ships/build.mjs';
import { place } from '../roster/ships/place.mjs';

const TODAY = '2026-12-01';
const table = (head, rows) => `{| class="wikitable"\n! ${head}\n|-\n${rows}\n|}`;
const row = (country, operator, found, more = {}) => ({ country, operator, page: 'List', checked: false, found, ...more });
const names = (r) => r.units.map((u) => [u.name, u.hull]);

test('ship tables: names, hull numbers, spans and hidden sort text', () => {
  const r = readFleet(`== Current ships ==\n${table('Class !! Ship !! Hull no. !! Home port', `| rowspan="2" | {{sclass|Burke|destroyer|4}} || <span style="display:none">Doe</span>{{USS|Doe|DDG-1}} || DDG-1 || [[Naval Station Norfolk|Norfolk]]\n|-\n| ''[[USS Roe (DDG-2)|Roe]]'' || DDG-2 || Norfolk`)}`);
  assert.deepEqual(names(r), [['USS Doe', 'DDG-1'], ['Roe', 'DDG-2']]);
  assert.equal(r.units[1].cls, 'Burke-class destroyer', 'a class cell covers the rows below it');
  assert.equal(r.units[0].portLink, 'Naval Station Norfolk');
});
test('ships not built yet, former ships and submarines are left out', () => {
  const t = table('Ship !! Hull !! Class', '| [[HMS Later]] || F10 || Later class');
  for (const h of ['Future ships', 'Under construction', 'Former ships', 'Decommissioned']) assert.equal(readFleet(`== ${h} ==\n${t}`).units.length, 0, h);
  assert.equal(readFleet(`== Future ships ==\n=== On order ===\n${t}`).units.length, 0, 'every heading above a table counts');
  assert.equal(readFleet(`== Submarines ==\n${t}`).units.length, 0);
  assert.ok(!skipped('Fleet since 1980') && !skipped('Current ships') && skipped('Aircraft'));
});
test('notes say whether a ship is gone', () => {
  assert.ok(gone('Decommissioned in 2024') && gone('Under construction') && gone('Sunk 2026'));
  assert.ok(!gone('To be decommissioned in 2030') && !gone('Replaced the sunk ship') && !gone('Sister ship sold'));
});
test('one cell can name several ships', () => {
  assert.deepEqual(shipsIn(clean("''Alpha'' (P11)<br />''Bravo'' (P12)")).map((s) => [s.name, s.hull]), [['Alpha', 'P11'], ['Bravo', 'P12']]);
  assert.equal(shipsIn(clean('{{USCGC|Elm|WLB-204}}'))[0].hull, 'WLB-204', 'the hull number can sit only in the article title');
  assert.deepEqual(shipsIn('3 units'), []);
});
test('counts by class: tables and bullets', () => {
  const r = readFleet(`== Vessels ==\n${table('Class !! Number !! Notes', '| Swift class || 4 in active service || \n|-\n| Slow class || At least 6 || \n|-\n| Later class || 2 ordered || ')}`);
  assert.deepEqual(r.counts.map((c) => [c.cls, c.count]), [['Swift class', 4], ['Slow class', 6]]);
  const b = readFleet("== Vessels in service ==\n* '''Corvettes:''' 2 – Project 1241 corvette (Pacific – ''Sokol'')\n* {{circa|30}} – Project 10410 patrol boat\n* 500 t class: fast", { bullets: true });
  assert.deepEqual(b.counts.map((c) => c.count), [2, 30], 'tonnes are not a number of ships');
});
test("a ship's own article says whether it serves", () => {
  const box = (c) => readArticle(`{{Infobox ship begin}}\n${c.map((x) => `{{Infobox ship career\n${Object.entries(x).map(([k, v]) => `|${k}=${v}`).join('\n')}\n}}`).join('\n')}\n|}`, TODAY);
  assert.deepEqual((({ state, sure, mmsi, imo }) => [state, sure, mmsi, imo])(box([{ 'Ship commissioned': '1 May 1999', 'Ship status': 'in active service', 'Ship identification': '* {{MMSI|338123456}}\n* IMO number: 9123456' }])), ['active', true, '338123456', '9123456']);
  assert.equal(box([{ 'Ship commissioned': '1990', 'Ship decommissioned': '2020' }]).state, 'retired');
  assert.equal(box([{ 'Ship launched': '2026', 'Ship status': 'Under construction' }]).state, 'building');
  assert.equal(box([{ 'Ship name': 'USCGC Chase', 'Ship commissioned': '1968', 'Ship decommissioned': '2011' }, { 'Ship name': 'NNS Thunder', 'Ship commissioned': '2012', 'Ship status': 'Active' }]).as, 'NNS Thunder');
});
test('assembling: one row per ship, and no class counted twice', () => {
  const u = (name, hull, cls, more = {}) => ({ name, hull, cls, type: 'Patrol boat', group: '', port: '', portLink: '', article: '', comm: '', note: '', ...more });
  const r = assemble([
    row('XX', 'Navy', { units: [u('HMS Alpha', 'P11', 'Swift class'), u('Bravo', 'P12', 'Swift class'), u('Antonov An-26', '', '')], counts: [] }),
    row('XX', 'Navy', { units: [u('Alpha', 'P-11', 'Swift class')], counts: [{ cls: 'Swift-class patrol boat', type: 'Patrol boat', group: '', count: 5 }, { cls: 'USCGC Mackinaw', type: 'Icebreaker', group: '', count: 1 }] }),
  ], () => null, TODAY);
  assert.deepEqual(r.units.map((x) => x.id), ['sh-xx-p11', 'sh-xx-p12', 'sh-xx-uscgc-mackinaw']);
  assert.deepEqual(r.fleets.map((f) => [f.class, f.count]), [['Swift-class patrol boat', 3]]);
  assert.equal(new Set(r.units.map((x) => x.id)).size, r.units.length);
  const c = coverage(r.units, r.fleets)[0];
  assert.deepEqual([c.listed, c.counted, c.located], [3, 3, 0]);
});
test('a list of old and new ships keeps only those shown to serve', () => {
  const u = (name, cls) => ({ name, hull: '', cls, type: '', group: '', port: '', portLink: '', article: name, comm: '', note: '' });
  const art = (t) => ({ Old: { state: 'retired', ended: 1970 }, New: { state: 'active', sure: true, as: '' }, Sold: { state: 'active', sure: true, as: 'NNS Thunder' } })[t] || null;
  const r = assemble([row('XX', 'Guard', { units: ['Old', 'New', 'Sold'].map((n) => u(n, 'Big class')).concat(u('Elm', 'Tree class'), u('Lost', 'Gone class')), counts: [{ cls: 'Tree-class', type: 'Tender', group: '', count: 1 }] }, { checked: true })], art, TODAY);
  assert.deepEqual(r.units.map((x) => x.name), ['New', 'Elm'], 'Elm has no article, but its whole class is counted as serving');
  assert.equal(r.fleets.length, 0);
});
test('small helpers', () => {
  assert.equal(classKey("110' Island-class patrol boat"), classKey('Island class (B)'));
  assert.equal(kindOf('Guided-missile destroyer', '', '', ''), 'surface');
  assert.deepEqual([lone('Kara (P 761)'), lone('Swift class'), lone('USCGC Eagle')], [{ name: 'Kara', hull: 'P 761' }, null, { name: 'USCGC Eagle', hull: '' }]);
  assert.deepEqual(parsePages('# note\nNL | Navy | ~A list [only: navy] [not: KNRM] + ?B')[0].pages, [{ title: 'A list', checked: false, bullets: true, only: 'navy', not: 'KNRM' }, { title: 'B', checked: true, bullets: false, only: '', not: '' }]);
  const w = (sLabel, tLabel, s = sLabel) => ({ s, sLabel, tLabel, iso: 'JP', opLabel: 'Japan Coast Guard', mmsi: '431000001' });
  assert.deepEqual(filled([{ country: 'JP', operator: 'Japan Coast Guard' }], [w('JCG Akitsushima', 'patrol vessel'), w('Hida-class', 'ship class'), w('MQ-9', 'aircraft model'), w('Q123', 'ship')]).map((x) => [x.name, x.status]), [['JCG Akitsushima', 'unknown']]);
  assert.equal(parseBlock('<page><title>A &amp; B</title><revision><id>7</id><timestamp>2026-11-01T00:00:00Z</timestamp><text x="1">&lt;b&gt;</text></revision></page>')['A & B'].text, '<b>');
});

const ship = (id, name, hull, country, cls = '', more = {}) => ({ id, name, hull, country, class: cls, type: '', status: 'active', mmsi: '', last: null, ...more });
const fleet = () => ({ units: [ship('sh-us-ddg-1', 'USS Doe', 'DDG-1', 'US'), ship('sh-cn-123', 'Huainan', '123', 'CN', 'Type 052D'), ship('sh-cn-123b', 'Tug', '123', 'CN', 'Type 837'), ship('sh-fi-1', 'Turva', '', 'FI', '', { mmsi: '230000001' }), ship('sh-fi-2', 'Uisko', '', 'FI')], fleets: [] });
const NOW = Date.parse('2026-12-26T12:00:00Z');
const report = (asOf, lat = 10, more = {}) => ({ id: 'us-ddg-1', kind: 'surface', name: 'USS Doe', hull: 'DDG-1', country: 'US', lat, lon: 20, asOf, place: 'Sea', source: 'S', url: 'u', track: [], ...more });
test('places: the newest dated report wins and nothing is guessed', () => {
  const r = fleet();
  const keep = place(r, { checked: [report('2026-12-20', 10, { track: [{ date: '2026-12-01', lat: 1, lon: 2 }] })], us: [{ lat: 30, lon: -80, move: 'arrived', precision: 'port', date: '2026-12-22', place: 'Mayport', ships: [{ hull: 'DDG-1', name: 'USS Doe' }], source: 'US Navy', url: 'v' }] }, {}, NOW);
  assert.deepEqual([r.units[0].last.t, r.units[0].last.place, r.units[0].last.status], ['2026-12-22', 'Mayport', 'port']);
  assert.ok(r.units.slice(1).every((u) => u.last === null));
  assert.deepEqual(Object.keys(keep), ['sh-us-ddg-1']);
  assert.equal(r.coverage.find((c) => c.country === 'US').locatedWeek, 1);
});
test('places: a kept place survives, a corrected report is not kept, and a future date is refused', () => {
  const r = fleet(), old = { t: '2026-12-10', lat: 5, lon: 5, how: 'signal' };
  assert.deepEqual(place(r, { checked: [report('2026-12-20'), report('2027-03-01', 50)] }, { 'sh-fi-1': old, 'sh-gone': old }, NOW), { 'sh-fi-1': old });
  assert.equal(r.units[0].last.lat, 10); assert.deepEqual(r.units[3].last, old);
});
test('places: Japanese releases need the class when two ships share a number', () => {
  const r = fleet(), sight = (cls, joint) => ({ country: joint ? 'RU' : 'CN', joint, published: '2026-12-21', url: 'j', sightings: [{ at: '2026-12-18T11:00Z', lat: 24, lon: 126, from: 'Miyako', ships: [{ class: cls, hull: '123' }] }] });
  place(r, { japan: [sight('mystery ship')] }, {}, NOW); assert.equal(r.units[1].last, null);
  place(r, { japan: [sight('Luyang III-class (Type 052D) destroyer', true)] }, {}, NOW); assert.equal(r.units[1].last.t, '2026-12-18'); assert.equal(r.units[2].last, null);
});
test('places: radio signals match by number, then by exact name', () => {
  const r = fleet(), t = NOW / 1000 - 60, sig = (id, name) => ({ id, name, country: 'FI', p: [t, 60, 22, null, 0, 0], feed: 'digitraffic' });
  place(r, { signals: [sig('ms-230000001', 'WHATEVER'), sig('ms-230000002', 'UISKO'), sig('ms-230000003', 'UISK')] }, {}, NOW);
  assert.deepEqual(r.units.slice(3).map((u) => [u.last?.t, u.mmsi]), [[t, '230000001'], [t, '230000002']]);
});

test('the radio number lookup leaves out shared numbers and ships still being built', () => {
  const u = (id, mmsi, status = 'active') => ({ id, name: id, mmsi, status, country: 'US' });
  assert.deepEqual(Object.keys(byRadio([u('a', '369970406'), u('b', '368926295'), u('c', '368926295'), u('d', '338000001', 'building'), u('e', '')])), ['369970406']);
});
