import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as P from '../europe/parse.mjs';
import { run } from '../europe/collect.mjs';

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

const row = (name, held, date) => `<tr><td><a href="/wiki/x" title="${name}">${name}</a></td><td>1</td><td>R</td><td>${held}</td><td>${date}</td><td>x</td></tr>`;
const PAGE = `<table class="wikitable sortable"><tr><th>Name</th><th>Pop.</th><th>Raion</th><th>Held by</th><th>As of</th><th>More information</th></tr>`
  + row('Pokrovsk', 'Russia<sup>[1]</sup>', '25 Feb 2026') + row('Nova Sich', 'Contested', '24 Jun 2026') + row('Nowhere', 'Ukraine?', '1 May 2026')
  + '<tr><td colspan="3">merged</td></tr>' + [...Array(100)].map((_, i) => row('Town' + i, 'Ukraine', '24 Feb 2022')).join('') + '</table>';
test('town table: holder, date and uncertainty; a broken page is an error', () => {
  const t = P.townRows(PAGE);
  assert.deepEqual(t[0], { name: 'Pokrovsk', title: 'Pokrovsk', holder: 'RU', uncertain: false, asOf: '2026-02-25' });
  assert.equal(t[1].holder, 'contested'); assert.equal(t[2].uncertain, true);
  assert.equal(t.length, 103);
  assert.throws(() => P.townRows('<html></html>'));
});
test('losses: change needs the exact earlier day, and old data is an error', () => {
  const l = P.losses([{ date: '2026-12-18', tank: 100 }, { date: '2026-12-25', tank: 130 }], NOW);
  assert.deepEqual(l.items, [{ label: 'Tanks', total: 130, last7Days: 30, last30Days: null }]);
  assert.throws(() => P.losses([{ date: '2026-10-01', tank: 1 }], NOW), /newest/);
});
test('a failed source keeps its last good file and is reported', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'eu-')), stateFile = path.join(out, 'state.json');
  let down = false;
  const fetchImpl = async (u) => {
    u = String(u);
    if (down) return { ok: false, status: 503 };
    if (u.includes('t.me')) return { ok: true, text: async () => CHANNEL };
    const j = u.includes('action=parse') ? { parse: { text: PAGE, revid: 7 } }
      : u.includes('coordinates') ? { query: { pages: [{ title: 'Pokrovsk', coordinates: [{ lat: 48.28, lon: 37.18 }] }, { title: 'Nova Sich', coordinates: [{ lat: 10, lon: 10 }] }] } }
      : [{ date: '2026-12-25', tank: 130 }];
    return { ok: true, json: async () => j };
  };
  await run({ stateFile, out, now: NOW, fetchImpl });
  const read = (n) => JSON.parse(fs.readFileSync(path.join(out, n + '.json')));
  assert.deepEqual(read('towns').towns.map((t) => t.name), ['Pokrovsk']); // a place outside the region is a wrong match
  const [r] = read('front').reports, n = Object.fromEntries(r.sectors.map((s) => [s.id, s.attacks]));
  assert.deepEqual([r.total, n.pokrovsk, n.orikhiv], [101, 12, null]); // both halves, and not the later post
  down = true;
  await run({ stateFile, out, now: NOW + 7 * 3600e3, fetchImpl });
  assert.equal(read('front').generated, new Date(NOW).toISOString());
  assert.match(read('status').sources.front.error, /503/);
});
