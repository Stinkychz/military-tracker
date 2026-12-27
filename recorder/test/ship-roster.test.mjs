import test from 'node:test';
import assert from 'node:assert/strict';
import { gone, laidUp, readFleet, shipsIn, clean, skipped } from '../roster/ships/wiki.mjs';
import { readArticle } from '../roster/ships/article.mjs';
import { parseBlock } from '../roster/ships/dump.mjs';
import { byRadio, nameRows } from '../lib/ship-radio.mjs';
import { assemble, classKey, coverage, filled, kindOf, lone, parsePages } from '../roster/ships/build.mjs';
import { place, placedOnly, seaArea, sharper } from '../roster/ships/place.mjs';
import { addListed, dropExports, finder } from '../roster/ships/build.mjs';
import { visits } from '../roster/ships/visits.mjs';
import { chinaShips, fromChinese, zhDay } from '../roster/ships/chinese.mjs';
import { fromRussianPost, russianShips } from '../roster/ships/russian.mjs';
import { chineseFlotillas, russianList } from '../roster/ships/bases.mjs';
import { setHomes } from '../roster/ships/homes.mjs';
import { chinaPage, collect, daysIn, feedItems, fromBlog, fromChina, fromRussia, placeIn } from '../roster/ships/reports.mjs';
import { portArticle } from '../roster/ships/homeports.mjs';
import { ported } from '../roster/ships/ported.mjs';
import fs from 'node:fs';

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
test('a ship back from a refit, or laid up but still in commission, is on the list', () => {
  assert.ok(!gone('Post-refit sea trials as of 2025; expected to return to service in 2026') && gone('Sea trials'));
  assert.equal(laidUp("The aircraft carrier Admiral Kuznetsov formally remains in commission as of 2026; however, she has not sailed since 2017").name, 'Admiral Kuznetsov');
  assert.equal(laidUp('The navy formally remains in charge'), null); assert.ok(!skipped('Artillery corvettes') && skipped('Artillery'));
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
const here = (f) => JSON.parse(fs.readFileSync(new URL(`../roster/ships/${f}`, import.meta.url)));
test('visits: a full date, a verb and a place in the ship\'s own article', () => {
  const t = 'INS Rana arrived at [[Port of Colombo]] on 14 August 2026. She will visit [[Chennai]] on 3 September 2026. The navy held talks in Delhi on 1 July 2026.';
  assert.deepEqual(visits(t, 'INS Rana', TODAY).map((v) => [v.t, v.title, v.status]), [['2026-08-14', 'Port of Colombo', 'port']]);
});
test('news: places and days', () => {
  assert.equal(placeIn('berthed at the Port of Safaga, Egypt').place, 'Safaga');
  assert.equal(placeIn('left Qingdao for Sanya'), null, 'two ports are no answer');
  assert.equal(placeIn('north of Algeria, off Jijel').place, 'off Jijel');
  assert.equal(placeIn('Portsmouthville'), null);
  assert.deepEqual(daysIn('on December 30 and 2 January', '2026-01-05'), ['2025-12-30', '2026-01-02']);
  assert.deepEqual(daysIn('on May 3, 2019', '2026-01-05'), [null]);
});
const vessel = (country, name, hull, fleet = '') => ({ id: `${country}-${name}`, country, name, hull, fleet, status: 'active', operator: 'Navy', homePort: '' });
const CHINA = [vessel('CN', 'Yueyang', '575', 'South Sea Fleet'), vessel('CN', 'Luohe', '545', 'East Sea Fleet'), vessel('CN', 'Dingzhou', '603', 'North Sea Fleet')];
test('news: China names ships with hull numbers', () => {
  const find = chinaShips(CHINA), at = (text) => fromChina({ text, published: '2026-12-03', url: 'u' }, find).map((s) => [s.name, s.hull, s.t, s.place, s.status]);
  assert.deepEqual(at('The guided-missile frigate Yueyang (Hull 575) arrives at the Port of Safaga, Egypt, on the morning of November 29, 2026.'), [['Yueyang', '575', '2026-11-29', 'Safaga', 'port']]);
  assert.deepEqual(at('The frigate Yueyang (Hull 575) steams during an escort mission in the Gulf of Aden.'), [['Yueyang', '575', '2026-12-03', 'Gulf of Aden, on escort duty (day of the report)', 'underway']]);
  assert.deepEqual(at('The frigate Yueyang (Hull 575) fires its main gun.'), []);
  assert.deepEqual(at('The Malaysian vessel KM Tun Fatimah (Hull 9001) arrives at Penang on November 13.'), []);
  assert.equal(chinaPage('<p>2026-12-23 18:02:05</p><p>Text</p>').published, '2026-12-23');
});
test('news: Russian ships, only names on the list, history left out', () => {
  const units = ['Admiral Golovko', 'Sovershennyy', 'Rezkiy', 'Pechenga'].map((name) => ({ country: 'RU', operator: 'Russian Navy', name, hull: '' }));
  const blog = (html) => fromBlog({ title: 'x', html, published: '2026-11-26', url: 'u' }, 'S', units).map((s) => [s.name, s.t, s.place]);
  assert.deepEqual(blog('<p>Images of 24 November show the Russian frigate Admiral Golovko north of Algeria.</p>'), [['Admiral Golovko', '2026-11-24', 'north of Algeria']]);
  assert.deepEqual(blog('<p>The frigate Admiral Golovko had visited Tartus earlier.</p>'), []);
  assert.deepEqual(blog('<p>November 25</p><p>Steregushchy class corvettes Sovershenny and Rezky, together with the fleet oiler Pechenga, are crossing the Strait of Malacca link.</p>').map((s) => s[0]), ['Sovershennyy', 'Rezkiy', 'Pechenga']);
  assert.deepEqual(fromRussia({ text: 'The frigate Unknown arrived at Da Nang on December 10.', published: '2026-12-11', url: 'u' }, units), []);
});
test('news: a source that fails does not stop the others, and nothing is read twice', async () => {
  let reads = 0; const get = async (u) => { if (/tass/.test(u)) throw new Error('HTTP 503'); if (/16502950/.test(u)) { reads++; return '<p>2026-11-30 10:00:00</p><p>The frigate Yueyang (Hull 575) arrives at Safaga on November 29.</p>'; } return u.includes('chinamil') ? '<a href="16502950.html">x</a>' : '<rss></rss>'; };
  const st = await collect({}, CHINA, Date.parse('2026-12-01'), get);
  assert.equal(st.sightings.length, 1); assert.match(st.errors.join(), /TASS/);
  const n = reads; await collect(st, CHINA, Date.parse('2026-12-01'), get); assert.equal(reads, n); assert.equal(st.sightings.length, 1);
  assert.equal(feedItems('<item><title>A</title><link>l</link><pubDate>Sat, 05 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;B&lt;/p&gt;</description></item>')[0].html, '<p>B</p>');
});
test('news: Chinese text gives a named port, or only the fleet the ship trained with', () => {
  const at = (text) => fromChinese({ text, published: '2026-12-14', url: 'u' }, chinaShips(CHINA)).map((s) => [s.name, s.t, s.place, !!s.vague]);
  assert.deepEqual(at('12月3日，岳阳舰靠泊塞得港。'), [['Yueyang', '2026-12-03', 'Port Said', false]]);
  assert.deepEqual(at('近日，北部战区海军定州舰在某海域开展训练。'), [['Dingzhou', '2026-12-14', 'Training with the Northern fleet, no place named', true]]);
  assert.deepEqual(at('去年，岳阳舰抵达塞得港。'), [], 'old news is not a sighting');
  assert.equal(zhDay('12月30日', '2026-01-04'), '2025-12-30');
});
test('news: Russian defence ministry posts', () => {
  const names = russianShips([vessel('RU', 'Kondopoga', '027'), vessel('RU', 'Marshal Shaposhnikov', '543'), vessel('RU', 'Pyotr Morgunov', '117')]);
  const at = (text) => fromRussianPost({ text, published: '2026-10-12', url: 'u' }, names).map((s) => [s.name, s.place, s.status]);
  assert.deepEqual(at('Большой десантный корабль «Кондопога» прибыл в порт Дудинка.'), [['Kondopoga', 'Dudinka (day of the report)', 'port']]);
  assert.deepEqual(at('Большой десантный корабль «Пётр Моргунов» провёл стрельбы в Баренцевом море.').map((x) => x[0]), ['Pyotr Morgunov']);
  assert.deepEqual(at('Фрегат «Маршал Шапошников» вышел из Владивостока в сентябре.\nОтряд прибыл в Индонезию.'), [], 'the port left weeks ago is not where it is');
  assert.deepEqual(at('Корабль «Неизвестный» прибыл в порт Дудинка.'), []);
});
test('a vague report never hides a real place from the month before', () => {
  const at = (t, more) => ({ last: { t, lat: 25, lon: 125, radiusKm: 20, how: 'report', ...more } }), dim = (t) => at(t, { radiusKm: 900, vague: true });
  assert.equal(sharper(dim('2026-12-10'), [at('2026-11-20')]).last.t, '2026-11-20');
  assert.equal(sharper(dim('2026-12-10'), [at('2026-09-20'), dim('2026-12-01')]), null);
});
test('home ports: a port when one is named, else only the fleet', () => {
  const u = (country, homePort, ownPort, hull = '1') => setHomes([{ country, homePort, ownPort, hull, home: null }])[0];
  assert.deepEqual([u('RU', 'Northern Fleet', '').fleet, u('RU', 'Northern Fleet', '').home, u('RU', 'Northern Fleet', '').homePort], ['Northern Fleet', null, '']);
  const s = u('RU', 'Pacific Fleet', 'Vladivostok'); assert.deepEqual([s.fleet, s.homePort, s.home.lat, 'ownPort' in s], ['Pacific Fleet', 'Vladivostok', 43.11, false]);
  assert.equal(u('US', 'Norfolk', 'x').homePort, 'Norfolk');
});
test('bases: merged cells are filled in, and a flotilla gives its base only to its own ships', () => {
  const ru = russianList(`\n{| class=wide style="x"\n!Класс!!Имя!!б/н!!Проект!!Год!!ВМБ (пункт базирования)!!Часть\n\n|-\n|rowspan=2|СКР\n|style=background:#E0FFFF|'''«[[Бойкий (корвет)|Бойкий]]»\n|532\n|20380\n|2013\n|rowspan=2|Балтийская ВМБ (г. Балтийск)\n|rowspan=2|128-я бригада\n\n|-\n|style=background:#D0F0C0|'''«Новый»\n|545\n|20380\n|2014\n\n|}`);
  assert.deepEqual(ru.map((r) => [r.names, r.hull, /Балтийск/.test(r.base), r.building]), [['«Бойкий»', '532', true, false], ['«Новый»', '545', true, true]]);
  const zh = chineseFlotillas("=== 作战序列 ===\n* '''驱逐舰第2支队''' 驻[[湛江]]麻斜\n** [[052B型驱逐舰]]2艘：169[[武汉舰|武汉]]（2004）、168广州（2004）\n* '''登陆舰第1大队'''\n** 072A型2艘：922大青山（2004）\n* '''第9支队''' 驻[[三亚]][[亚龙湾]]\n** 055型1艘：108咸阳（2023）");
  assert.deepEqual(zh.map((s) => [s.hull, s.zh, s.town[0]]), [['169', '武汉', 'Zhanjiang'], ['168', '广州', 'Zhanjiang'], ['108', '咸阳', 'Yalong Bay, Sanya']]);
  for (const b of here('bases.json')) assert.ok(b.port && b.url && Math.abs(b.lat) < 80 && b.lon > 15, b.name);
});
test('earlier sightings: well formed, and every one from a public page', () => {
  for (const x of here('earlier.json')) { assert.ok(['CN', 'RU'].includes(x.country) && /^20\d\d-\d\d-\d\d$/.test(x.t) && x.t <= '2026-12-27' && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180 && x.radiusKm > 0, x.name); assert.match(x.url, /^https?:/); }
});
test('hand-read lists: used only where nothing else lists the navy, and well formed', () => {
  const l = [{ country: 'GT', operator: 'N', source: 's', url: 'u', asOf: '2026-01-01', ships: [['Kukulkán', 'GC-1051', 'x', 'Patrol vessel']], counts: [[2, 'y', 'Patrol boat']] }], u = [], f = [];
  assert.equal(addListed(u, f, l).length, 1); assert.equal(u[0].id, 'sh-gt-gc-1051'); assert.equal(f[0].count, 2);
  assert.equal(addListed(u, f, l).length, 0);
  for (const x of here('listed.json')) { assert.match(x.asOf, /^20\d\d-\d\d-\d\d$/); assert.match(x.url, /^https:/); assert.ok(x.ships || x.counts || x.note); }
  for (const x of here('seen.json')) { assert.ok(x.t <= '2026-12-27' && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180 && x.radiusKm > 0, x.name); assert.match(x.url, /^https?:/); }
});
test('a builder\'s class article does not give it the ships it sold', () => {
  const rows = [row('BD', 'N', { units: [{ name: 'BNS Prottoy' }], counts: [] }), row('CN', 'N', { units: [{ name: 'Prottoy' }, { name: 'Ezhou' }], counts: [] }, { linked: true })];
  dropExports(rows); assert.deepEqual(rows[1].found.units.map((u) => u.name), ['Ezhou']);
});
test('places: captions, seas, old reports and the small file', () => {
  const units = [{ id: 'a', country: 'US', name: 'USS Mason', hull: 'DDG-87', class: '', type: '', kind: 'surface', status: 'active', operator: 'United States Navy' }, { id: 'b', country: 'CN', name: 'Tai Lake', hull: '889', class: '', type: '', kind: 'support', status: 'active', operator: 'N', seen: [{ t: '2026-11-01', lat: 1, lon: 2, radiusKm: 8, place: 'P', status: 'port', how: 'report', source: 'W', url: 'u' }] }];
  const r = { units, fleets: [] }, cap = (t, more) => ({ id: 'us-ddg-87', name: 'USS Mason', t: `${t}T12:00:00.000Z`, source: 'DVIDS', url: 'u', ...more });
  place(r, { captions: [cap('2026-12-01', { seas: ['Red Sea'], place: 'Red Sea' }), cap('2026-12-20', { wide: true, seas: ['Red Sea'] })], seen: [{ country: 'CN', hull: '889', name: 'Taihu', t: '2026-10-23', lat: 36, lon: 120, radiusKm: 8, place: 'Qingdao', status: 'port', source: 'C', url: 'u' }] }, {}, Date.parse('2026-12-27'));
  assert.equal(units[0].last.t, '2026-12-01'); assert.ok(units[0].last.radiusKm > 500);
  assert.equal(units[1].last.place, 'P'); assert.equal(units[1].seen, undefined);
  assert.deepEqual(r.sightings.map((s) => s.t), ['2026-12-01', '2026-11-01', '2026-10-23']);
  units[0].reportId = 'x'; assert.deepEqual(placedOnly(r).units.map((u) => u.id), ['b']);
  units[0].newer = true; assert.deepEqual(placedOnly(r).units.map((u) => [u.id, u.reportId]), [['a', 'x'], ['b', undefined]]);
  const sea = seaArea(['Red Sea']); assert.ok(sea.lat > 12 && sea.lat < 28 && sea.lon > 33 && sea.lon < 43); assert.equal(seaArea(['No Sea']), null);
});
test('places: a caption naming the city confirms a ship in the yard there, and moves a ship that is not', () => {
  const run = (status, kept = {}) => { const r = { units: [{ id: 'a', country: 'US', name: 'USS John C. Stennis', hull: 'CVN-74', class: '', type: '', kind: 'carrier', status: 'active', operator: 'United States Navy' }], fleets: [] };
    place(r, { checked: [{ id: 'x', kind: 'carrier', country: 'US', hull: 'CVN-74', name: 'USS John C. Stennis', asOf: '2026-12-03', lat: 36.99, lon: -76.445, place: 'The yard', status, source: 's', url: 'u' }], captions: [{ id: 'us-cvn-74', name: '', t: '2026-12-15T12:00:00.000Z', port: true, place: 'Norfolk', lat: 36.95, lon: -76.33, source: 'DVIDS', url: 'u' }] }, kept, Date.parse('2026-12-27')); return r.units[0].last; };
  assert.deepEqual([run('maintenance').place, run('maintenance').t, run('maintenance').status], ['The yard', '2026-12-15', 'maintenance']);
  assert.equal(run('port').place, 'Norfolk');
  assert.equal(run('maintenance', { a: { t: '2026-12-15', lat: 36.95, lon: -76.33, place: 'Norfolk', how: 'report' } }).place, 'The yard', 'a kept wrong place is corrected');
});
test('a Wikidata number goes to the right ship, and a name two ships share settles nothing', () => {
  const find = finder([{ c: 'US', n: 'USS Example', h: 'DDG-1', m: 'NAAB', a: 'USS Example (DDG-1)' }, { c: 'US', n: 'USS Twin', h: '', m: 'NAAC', a: '' }, { c: 'US', n: 'USS Twin', h: '', m: 'NAAD', a: '' }]);
  assert.equal(find({ country: 'US', name: 'USS Example', hull: 'DDG-1', article: '' }).m, 'NAAB');
  assert.equal(find({ country: 'US', name: 'Other', hull: '', article: 'USS Example (DDG-1)' }).m, 'NAAB');
  assert.equal(find({ country: 'US', name: 'USS Twin', hull: '', article: '' }), null);
});
test('the name list for hidden ships leaves out ships being built and holds no positions', () => {
  const u = { id: 'a', name: 'USS Example', hull: 'DDG-1', class: 'C', country: 'US', status: 'active', call: 'NAAB', last: { lat: 1, lon: 2 } };
  assert.deepEqual(nameRows([u, { ...u, status: 'building' }, { ...u, name: '12' }]), [['US', 'USS Example', 'DDG-1', 'C', 'a', '', 'NAAB', '', '']]);
});

test('home ports named in words lead to one article, and ports a ship has left do not', () => {
  assert.equal(portArticle('US', 'Galveston'), 'Galveston, Texas');
  assert.equal(portArticle('US', 'Sitka, Alaska, U.S.'), 'Sitka, Alaska');
  assert.equal(portArticle('US', 'Beaumont, TX'), 'Beaumont, Texas');
  assert.equal(portArticle('GB', 'Portsmouth'), 'HMNB Portsmouth');
  assert.equal(portArticle('US', 'Portsmouth, Virginia'), 'Portsmouth, Virginia');
  assert.equal(portArticle('CA', 'CCG Base Quebec'), 'Quebec City');
  assert.equal(portArticle('US', 'Montauk, New York (until 2024)'), '');
  assert.equal(portArticle('PH', 'Everett'), null, 'the port of the navy that sold the ship');
  assert.equal(portArticle('CN', 'East Sea Fleet'), null);
});
test('every counted ship is at one home port or in its country number', () => {
  const at = { lat: 50.8, lon: -1.1 }, u = (id, more) => ({ id, name: id, hull: '', kind: 'surface', country: 'GB', status: 'active', homePort: '', home: null, asOf: '2026-12-01', ...more });
  const r = ported({ generated: 1, units: [u('a', { homePort: 'Portsmouth', home: at }), u('b', { homePort: 'HMNB Portsmouth', home: { lat: 50.81, lon: -1.11 } }), u('c'), u('d', { status: 'building', home: at }), u('e', { country: 'RU', homePort: 'Northern Fleet' }), u('f', { country: 'RU', homePort: 'Baltic Fleet, Black Sea Fleet' })], fleets: [{ country: 'GB', kind: 'patrol', count: 5, homes: [{ homePort: 'Clyde', lat: 56.07, lon: -4.8, count: 2 }] }] },
    { units: [{ id: 's', name: 's', country: 'GB', status: 'active', homePort: { name: 'HMNB Clyde', lat: 56.066, lon: -4.817 } }], fleets: [{ country: 'RU', count: 3 }] }, { GB: [54, -2] });
  const [gb, ru] = ['GB', 'RU'].map((c) => r.countries.find((x) => x.country === c));
  assert.deepEqual([gb.total, gb.based, gb.noBase, gb.lat], [9, 5, 4, 54]);
  assert.deepEqual([ru.total, ru.based, ru.noBase, ru.lat], [5, 0, 5, null]);
  assert.deepEqual(ru.fleets, { 'Northern Fleet': 1 }, 'a list of several fleets names none');
  assert.deepEqual(r.bases.map((b) => b.count).sort(), [2, 3], 'one marker for one port');
  assert.equal(r.bases.reduce((n, b) => n + b.count, 0), gb.based);
});
