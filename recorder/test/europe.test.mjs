import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as P from '../europe/parse.mjs';
import { run } from '../europe/collect.mjs';
import { steadyFetch } from '../lib/http.mjs';
import { pointer, reader, summarise } from '../europe/control.mjs';
import { outline } from '../control/shapes.mjs';
import { pageUrl, run as runUnits, unitReports } from '../europe/units.mjs';
import { airForceReport, interceptReport } from '../europe/strikes.mjs';

const NOW = Date.UTC(2026, 11, 26, 12);
const REPORT = `<p>Загалом протягом минулої доби зафіксовано 101 бойове зіткнення.</p>
<p>На Північно-Слобожанському напрямку ворог здійснив 27 обстрілів, відбулося три атаки.</p>
<p>На Південно-Слобожанському напрямку ворог один раз атакував позиції наших підрозділів.</p>
<p>На Куп’янському напрямку відбулося дві атаки загарбників.</p>
<p>На Лиманському напрямку ворог атакував десять разів. Намагався вклинитися у бік 5 населених пунктів.</p>
<p>На Краматорському напрямку ворог наступальних дій не проводив.</p>
<p>На Покровському напрямку наші захисники зупинили 12 штурмових дій агресора.</p>
<p>На Гуляйпільському напрямку відбулося двадцять дві атаки.</p>
<p>На Волинському та Поліському напрямках ознак формування наступальних угруповань не виявлено.</p>`;
const post = (n, time, body) => `<div class="tgme_widget_message" data-post="GeneralStaffZSU/${n}"><div class="tgme_widget_message_text js-message_text" dir="auto">${body.replace(/<p>/g, '').replace(/<\/p>/g, '<br/>')}</div><time datetime="${time}" class="time">06:00</time></div>`;
const half = REPORT.indexOf('<p>На Краматор');
const CHANNEL = post(1, '2026-12-25T06:00:00+00:00', '<b>Оперативна інформація станом на 08:00 25.12.2026</b><br/>' + REPORT.slice(0, half)) + post(2, '2026-12-25T06:01:00+00:00', REPORT.slice(half)) + post(3, '2026-12-25T14:00:00+00:00', 'Від початку доби: На Оріхівському напрямку 40 атак.');

test('attack counts in words and digits, and shelling is not an attack', () => {
  assert.equal(P.attackCount('ворог п’ятнадцять разів штурмував'), 15);
  assert.equal(P.attackCount('ворог двічі атакував'), 2);
  assert.equal(P.attackCount('здійснив 27 обстрілів'), null);
});
test('front report: numbers go to their sector, unread sectors stay unknown and not zero', () => {
  const r = P.frontReport(REPORT), n = Object.fromEntries(r.sectors.map((s) => [s.id, s.attacks]));
  assert.equal(r.total, 101);
  assert.deepEqual([n['northern-slobozhansky'], n['southern-slobozhansky'], n.kupiansk, n.lyman, n.kramatorsk, n.pokrovsk, n.huliaipole], [3, 1, 2, 10, 0, 12, 22]);
  assert.equal(n.orikhiv, null);
  assert.throws(() => P.frontReport('<p>На Покровському напрямку 12 атак.</p>'));
});
test('only whole-day morning reports are used', () => {
  assert.equal(P.isMorningReport('Оперативна інформація станом на 08:00 25.12.2026'), true);
  assert.equal(P.isMorningReport('Від початку доби відбулося 99 боїв'), false);
});

// Shortened from the Air Force's report of 23 December 2026 and the ministry's of 21 December 2026.
const AIR = `<b>ЗБИТО/ПОДАВЛЕНО 238 ВОРОЖИХ ЦІЛЕЙ</b><br/>У період з 18:00 22 грудня по 14:00 23 грудня противник завдав комбінованого удару по території України із застосуванням:<br/>– балістичних (протикорабельних, зенітних) ракет Іскандер-М/С-400 із Брянської та Ростовської областей;<br/>– 36 крилатих ракет Х-101 з повітряного простору Вологодської області;<br/>– 243 ударних БпЛА типу Shahed (180 із них – реактивні) з напрямків: Орел, Брянськ – рф, Гвардійське – ТОТ АР Крим.<br/>Основний напрямок удару – Київщина.<br/>Повітряний напад відбивали авіація.<br/>За попередніми даними, станом на 14:00 збито/подавлено 33 крилаті ракети Х-101, 201 ворожий БпЛА типу Shahed (152 із них – реактивні). Зафіксовано влучання засобів повітряного нападу противника на дев’яти локаціях, а також падіння збитих на 5 локаціях.`;
const PVO = 'В течение прошедшей ночи дежурными силами ПВО перехвачены и уничтожены 164 украинских беспилотных летательных аппарата самолетного типа над территориями Белгородской, Курской областей, Краснодарского края, Республики Северная Осетия-Алания, Республики Крым и над акваторией Азовского моря.';
test('air force report: missiles, drones and areas are kept apart, unknown numbers stay unknown', () => {
  const r = airForceReport(P.text(AIR));
  assert.deepEqual([r.drones, r.jetDrones, r.dronesStopped, r.placesHit], [243, 180, 201, 9]);
  assert.deepEqual(r.missiles, [{ types: ['Iskander-M', 'S-400'], count: null }, { types: ['Kh-101'], count: 36 }]);
  assert.deepEqual(r.from.map((f) => [f.name, f.launched]), [['Oryol', 'drones'], ['Bryansk', 'drones'], ['Hvardiiske, Crimea', 'drones'], ['Bryansk', 'missiles'], ['Rostov', 'missiles'], ['Vologda', 'missiles']]);
  assert.deepEqual(airForceReport('ЗБИТО/ПОДАВЛЕНО 1 противник атакував трьома балістичними ракетами із Воронезької області, а також 155 ударними БпЛА').missiles, [{ types: ['Ballistic, type not named'], count: 3 }]);
  assert.equal(airForceReport('БпЛА на Черкаси.'), null);
  assert.throws(() => airForceReport('Збито/подавлено все. Противник атакував.'), /no number/);
});
test('russian report: every region is placed, and a name nobody knows is listed', () => {
  const r = interceptReport(PVO);
  assert.equal(r.dronesClaimedShotDown, 164);
  assert.deepEqual(r.over.map((o) => o.name).sort(), ['Autonomous Republic of Crimea', 'Belgorod', 'Krasnodar Krai', 'Kursk', 'Republic of North Ossetia-Alania']);
  assert.deepEqual([r.seas, r.unread], [['Sea of Azov'], []]);
  assert.deepEqual(interceptReport(PVO.replace('Курской', 'Неведомской')).unread, ['Неведомской']);
  assert.equal(interceptReport('Расчеты ПВО отметили праздник'), null);
});
test('a pointer to a large file is told apart from the file', () => {
  const oid = 'a'.repeat(64);
  assert.deepEqual(pointer(Buffer.from(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize 42\n`)), { oid, size: 42 });
  assert.equal(pointer(Buffer.from('PK\u0003\u0004')), null);
});
test('losses: change needs the exact earlier day, and old data is an error', () => {
  const l = P.losses([{ date: '2026-12-18', tank: 100 }, { date: '2026-12-25', tank: 130 }], NOW);
  assert.deepEqual(l.items, [{ label: 'Tanks', total: 130, last7Days: 30, last30Days: null }]);
  assert.throws(() => P.losses([{ date: '2026-10-01', tank: 1 }], NOW), /newest/);
});
const TYPES = ['Tanks', 'Armoured Fighting Vehicles', 'Infantry Fighting Vehicles', 'Towed Artillery', 'Aircraft', 'Surface-To-Air Missile Systems\n'];
const ORYX = '"","country","equipment_type","destroyed","abandoned","captured","damaged","type_total","row_id","Date"\n'
  + ['Russia', 'Ukraine'].flatMap((c) => TYPES.map((t, i) => `"${i}","${c}","${t}",10,2,3,1,16,1,"2026-12-25"`)).join('\n');
test('photo-confirmed losses: both sides, also when a name holds a line break', () => {
  const r = P.photoLosses(ORYX, '2026-12-25'), sam = r.items.find((x) => x.label === 'Air defence missile systems');
  assert.deepEqual(sam.UA, { total: 16, destroyed: 10, damaged: 1, abandoned: 2, captured: 3 });
  assert.equal(P.photoLosses(ORYX, '2026-12-26'), null);
});

const sq = (x, y) => [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]];
test('outline drops the edge two cells share, and keeps separate groups apart', () => {
  const o = outline([sq(30, 47), sq(31, 47), sq(35, 47)]);
  assert.equal(o.length, 2);
  assert.deepEqual(o.map((r) => r.length).sort(), [5, 7]);
  assert.ok(o.every((r) => String(r[0]) === String(r.at(-1))));
});
test('control: newest status, date it changed, nearby places only, stale data refused', () => {
  const day = (d) => new Date(Date.UTC(2026, 11, d)).toISOString().slice(0, 10).replaceAll('-', '');
  const feed = () => {
    const r = reader();
    r.line('geonameid,date,status_wiki,status_boost,status_dsm,status_isw,status_ucm,distfront_ucm,status');
    for (let id = 1; id <= 60; id++) for (let d = 25; d >= 5; d--) { // newest first, as the real order is not promised
      const st = id === 1 && d >= 20 ? 'RU' : id === 2 ? 'CONTESTED' : 'UA';
      r.line(`${id},${day(d)},${st},${st},UA,${st},,${id === 1 ? 2 : 90},${st}`);
    }
    return r.done();
  };
  const geo = { features: [...Array(60)].map((_, i) => ({ properties: { geonameid: i + 1, asciiname: 'P' + (i + 1), latitude: 48, longitude: 37 }, geometry: { type: 'Polygon', coordinates: sq(i, 47) } })) };
  const s = summarise(feed(), geo, NOW);
  assert.equal(s.asOf, '2026-12-25');
  assert.deepEqual(s.counts, { UA: 58, RU: 1, contested: 1 });
  assert.deepEqual(s.changes, [{ name: 'P1', lat: 48, lon: 37, from: 'UA', to: 'RU', date: '2026-12-20' }]);
  assert.deepEqual(s.places.map((p) => [p.name, p.holder, p.agree, p.votes]), [['P1', 'RU', 3, 4], ['P2', 'contested', 3, 4]]);
  assert.equal(s.areas.RU.length, 1);
  assert.throws(() => summarise(feed(), geo, NOW + 30 * 864e5), /newest control data/);
  assert.throws(() => reader().line('a,b'), /no "geonameid" column/);
});
test('a failed source keeps its last good file and is reported', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'eu-')), stateFile = path.join(out, 'state.json');
  let down = false;
  const fetchImpl = async (u) => {
    u = String(u);
    if (down) return { ok: false, status: 503 };
    if (u.includes('kpszsu')) return { ok: true, text: async () => post(5, '2026-12-23T12:58:00+00:00', AIR) + post(6, '2026-12-23T13:00:00+00:00', 'БпЛА на Черкаси.') };
    if (u.includes('mod_russia')) return { ok: true, text: async () => post(7, '2026-12-25T05:24:00+00:00', PVO) };
    if (u.includes('t.me')) return { ok: true, text: async () => CHANNEL };
    if (u.includes('byType')) return u.includes('2026-12-25') ? { ok: true, text: async () => ORYX } : { ok: false, status: 404 };
    const j = [{ date: '2026-12-25', tank: 130 }];
    return { ok: true, json: async () => j };
  };
  await run({ stateFile, out, now: NOW, fetchImpl });
  const read = (n) => JSON.parse(fs.readFileSync(path.join(out, n + '.json')));
  assert.deepEqual([read('strikes-on-ukraine').reports.length, read('strikes-on-russia').reports.length], [1, 1]);
  assert.equal(read('confirmed').asOf, '2026-12-25'); // today's file was not there yet
  const [r] = read('front').reports, n = Object.fromEntries(r.sectors.map((s) => [s.id, s.attacks]));
  assert.deepEqual([r.total, n.pokrovsk, n.orikhiv], [101, 12, null]); // both halves, and not the later post
  down = true;
  await run({ stateFile, out, now: NOW + 7 * 3600e3, fetchImpl, retry: { waits: [] } });
  assert.equal(read('front').generated, new Date(NOW).toISOString());
  assert.match(read('status').sources.front.error, /503/);
});

const ISW = '<p>Russian forces attacked but did not advance.</p>'.repeat(12)
  + "<p>Order of Battle: Mashovets reported on December 9 that elements of the Russian 24th, 26th, and 28th motorized rifle regiments and the 81st Artillery Regiment (all part of the 70th Motorized Rifle Division, 18th Combined Arms Army [CAA]) are operating in the Slovyansk direction. ISW has previously observed elements of the Russian 24th Motorized Rifle Regiment operating in the Kupyansk direction. It is possible that elements of these units are split.</p>"
  + '<p>Order of Battle: A Russian milblogger claimed on December 10 that elements of the Russian 25th Separate Unmanned Systems Brigade (Russian Unmanned Systems Forces) are operating in the Lyman direction.</p>';
test('russian units: only units reported now, never their parent formation, a guess or an older sighting', () => {
  const r = unitReports(ISW, '2026-12-10');
  assert.deepEqual(r.map((x) => [x.unit, x.area, x.reported]), [['24th Motorized Rifle Regiment', 'Sloviansk', '2026-12-09'], ['26th Motorized Rifle Regiment', 'Sloviansk', '2026-12-09'], ['28th Motorized Rifle Regiment', 'Sloviansk', '2026-12-09'],
    ['81st Artillery Regiment', 'Sloviansk', '2026-12-09'], ['25th Separate Unmanned Systems Brigade', 'Lyman', '2026-12-10']]);
  assert.ok(r.every((x) => x.radiusKm >= 15));
  assert.throws(() => unitReports('<p>Sign in</p>', '2026-12-10'), /does not read like/);
});
test('russian units: a missing page is not an error, and each day is read once', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'units-')), stateFile = path.join(out, 'state.json'), asked = [];
  const fetchImpl = async (u) => { asked.push(u); return u === pageUrl('2026-12-24') ? { ok: true, status: 200, text: async () => ISW } : { ok: true, status: 200, text: async () => "We can't find any record of that here." }; };
  await runUnits({ stateFile, out, now: NOW, fetchImpl });
  assert.equal(asked[0], 'https://www.criticalthreats.org/analysis/russian-offensive-campaign-assessment-december-26-2026');
  const f = JSON.parse(fs.readFileSync(path.join(out, 'russian-units.json')));
  assert.deepEqual(f.reports.map((r) => r.unit), ['25th Separate Unmanned Systems Brigade']); // the other report was 15 days old on that page
  assert.equal(f.asOf, '2026-12-24');
  asked.length = 0;
  await runUnits({ stateFile, out, now: NOW + 36e5, fetchImpl });
  assert.ok(!asked.includes(pageUrl('2026-12-24')) && asked.includes(pageUrl('2026-12-26')));
});
test('a server error is tried again, a refusal is not', async () => {
  let n = 0;
  const answers = (list) => async () => { const s = list[n++]; if (!s) throw new Error('dropped'); return { ok: s === 200, status: s }; };
  assert.equal((await steadyFetch('https://x.test', {}, { waits: [1, 1], fetchImpl: answers([503, 0, 200]) })).status, 200);
  n = 0;
  assert.equal((await steadyFetch('https://x.test', {}, { waits: [1, 1], fetchImpl: answers([429, 200]) })).status, 429);
  assert.equal(n, 1);
});
