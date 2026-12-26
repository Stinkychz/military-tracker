import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as P from '../asia/parse.mjs';
import { allowed, run } from '../asia/collect.mjs';

test('Japanese titles give country, classes, strait and heading', () => {
  const a = P.japanTitle('中国海軍艦艇の動向について（空母「遼寧」ほか３隻／沖縄本島－宮古島間北西進）');
  assert.deepEqual([a.country, a.kind, a.what, a.heading], ['CN', 'ships', ['aircraft carrier Liaoning'], 'northwest']);
  assert.match(a.strait.place, /Miyako/);
  const b = P.japanTitle('中国海軍艦艇の動向について（レンハイ、ルーヤンⅢ、ジャンカイⅡ／対馬海峡南西進）');
  assert.equal(b.what.length, 3); assert.equal(b.heading, 'southwest'); assert.match(b.strait.place, /Tsushima/);
  const c = P.japanTitle('ロシア海軍艦艇の動向について（キロ、アリゲーターⅣ、バクラザン／宗谷海峡西進）');
  assert.equal(c.country, 'RU'); assert.ok(c.what.includes('Kilo-class submarine')); assert.equal(c.heading, 'west');
  const d = P.japanTitle('中国海軍艦艇の動向について（ルーヤンⅢ、フユ／奄美大島－横当島間南西進）');
  assert.match(d.strait.place, /Amami/); assert.equal(d.what.length, 2);
  assert.equal(P.japanTitle('ロシア海軍艦艇の動向について（ウダロイⅢ、ウダロイⅠ／与那国島－西表島間北東進）').what.length, 2);
});
test('aircraft get no invented position, and two straits get no single point', () => {
  const a = P.japanTitle('中国軍機の動向について（Y-9、TB-001）');
  assert.deepEqual([a.kind, a.what, a.strait], ['aircraft', ['Y-9', 'TB-001'], null]);
  assert.deepEqual(P.japanTitle('中国軍機の動向について（H-6、Y-9）').what, ['H-6', 'Y-9']);
  assert.deepEqual(P.japanTitle('推定中国軍機の動向について（推定中国無人機）').what, ['suspected drone']);
  const two = P.japanTitle('中国海軍艦艇の動向について（ルーヤンⅢ／沖縄本島－宮古島間北西進）（ルーヤンⅢ、フチ／大隅海峡東進）');
  assert.equal(two.strait, null);
  assert.equal(P.japanTitle('砕氷艦「しらせ」昭和基地沖接岸について'), null);
});
const jp = (n = 25) => [...Array(n)].map((_, i) => `<li><span>2026年12月${i + 1}日</span><a href="/js/pdf/2026/p202612${String(i + 1).padStart(2, '0')}_01.pdf">中国軍機の動向について（Y-9）</a></li>`).join('');
test('Japanese list: a short page is a failure', () => {
  const l = P.japanReleases(jp(), 'https://www.mod.go.jp/js/press/index.html');
  assert.equal(l.length, 25); assert.equal(l[0].published, '2026-12-01'); assert.equal(l[0].url, 'https://www.mod.go.jp/js/pdf/2026/p20261201_01.pdf');
  assert.throws(() => P.japanReleases('<html>maintenance</html>', 'https://www.mod.go.jp/'));
});
test('sightings are placed from the distance and direction given', () => {
  const s = P.japanSightings('１２月１８日（金）午後２時頃、海上自衛隊は、喜界島（鹿児島県）の東約２００ｋｍの海域において、同海域を西進する中国海軍ルーヤンⅢ級ミサイル駆逐艦１隻（艦番号「１２１」）及びフユ級高速戦闘支援艦１隻（艦番号「９０１」）を確認した。', '2026-12-21');
  assert.deepEqual(s.hulls, ['121', '901']);
  assert.equal(s.sightings.length, 1);
  const [x] = s.sightings;
  assert.equal(x.at, '2026-12-18T05:00Z'); assert.equal(x.from, 'about 200 km east of Kikai Island'); assert.equal(x.radiusKm, 40);
  assert.ok(Math.abs(x.lat - 28.3) < 0.1 && Math.abs(x.lon - 132.0) < 0.1);
  assert.equal(P.japanSightings('12月31日(木)午後11時頃、宗谷岬の北東約40kmの海域', '2027-01-04').sightings[0].at, '2026-12-31T14:00Z');
  assert.deepEqual(P.japanSightings('対馬海峡を北上した。', '2026-12-21').sightings, []);
});
// Wording from the releases of 21 December, 2 December and 4 December 2026.
test('a second sighting on "the same day" keeps its own time and its own ships', () => {
  const s = P.japanSightings(`令和８年１２月２１日 統合幕僚監部（お知らせ） 中国海軍艦艇の動向について
 令和８年１２月１８日（金）午後８時頃、海上自衛隊は、宮古島（沖縄県）の東約
１５０ｋｍの海域において、同海域を北西進する中国海軍ルーヤンⅢ級ミサイル駆逐
艦（艦番号「１２３」）を確認した。
 その後、当該艦艇が、沖縄本島と宮古島との間の海域を北西進し、東シナ海へ向け
て航行したことを確認した。
 また、同日、午後１１時頃、海上自衛隊は、宮古島の東約１５０ｋｍの海域におい
て、同海域を北西進する中国海軍クズネツォフ級空母「遼寧」
                           （艦番号「１６」）及び
レンハイ級ミサイル駆逐艦２隻（艦番号「１０３」「１０４」）の計３隻を確認した。
 なお、これらの艦艇は、１０月１４日（水）に沖縄本島と宮古島の間の海域を南東進したものと同一である。`, '2026-12-21');
  assert.deepEqual(s.sightings.map((x) => x.at), ['2026-12-18T11:00Z', '2026-12-18T14:00Z']);
  assert.deepEqual(s.sightings[0].ships, [{ class: 'Luyang III-class (Type 052D) destroyer', hull: '123' }]);
  assert.deepEqual(s.sightings[1].ships.map((x) => `${x.class} ${x.hull}`), ['aircraft carrier Liaoning 16', 'Renhai-class (Type 055) destroyer 103', 'Renhai-class (Type 055) destroyer 104']);
  assert.equal(s.sightings[1].heading, 'northwest');
});
test('earlier sightings and map labels in a release are not new ones', () => {
  const s = P.japanSightings('１２月２３日（水）午前３時頃、海上自衛隊は、与那国島（沖縄県）の南約６０ｋｍの海域において、同海域を北東進するロシア海軍ウダロイⅢ級駆逐艦（艦番号「５４３」）を確認した。なお、これらの艦艇は、９月１１日（金）、龍飛崎の西約３８０ｋｍの海域を東進したものと同一である。行 動 概 要 ウダロイⅠ級駆逐艦（艦番号「５６４」）', '2026-12-23');
  assert.equal(s.sightings.length, 1); assert.deepEqual(s.hulls, ['543']);
});
test('aircraft releases name the straits flown through', () => {
  const s = P.japanSightings('中国軍の哨戒機（Ｙ－９）×１機が東シナ海から飛来し、沖縄本島と宮古島の間を通過して太平洋を南進した。また、同日午前から午後にかけて、無人機（ＴＢ－００１）×１機が、与那国島と台湾の間を通過して太平洋に至った。', '2026-12-04');
  assert.deepEqual(s.passed.map((x) => x.place), ['Miyako Strait, between Okinawa and Miyako Island', 'Between Yonaguni Island and Taiwan']);
  assert.deepEqual(s.sightings, []);
});
test('Taiwan table: unclear crossing counts stay unknown', () => {
  const head = 'date,aircraft_total,median_line_cross,cross_rate,aircraft_type,ships_total,activity_start,activity_end,special_event\n';
  const real = '2026-12-24,23,19,82.6,Manned,11,,,逾越中線進入北部、中部、西南及東部空域(19架次)\n2026-12-25,7,7,100.0,Manned,13,,,西南空域(7架次)\n2026-12-26,1,0,0,Manned,9,,,\n';
  const old = [...Array(100)].map((_, i) => `2025-${String(1 + (i / 28 | 0)).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')},0,0,,Zero,6,,,`).join('\n');
  const t = P.taiwanTable(head + real + old, 'https://x/');
  assert.deepEqual(t.slice(0, 3).map((r) => [r.date, r.aircraft, r.crossed, r.ships]), [['2026-12-26', 1, 0, 9], ['2026-12-25', 7, null, 13], ['2026-12-24', 23, 19, 11]]);
  assert.deepEqual(t[2].areas, ['northern', 'central', 'southwestern', 'eastern']);
  assert.throws(() => P.taiwanTable(head + real, 'https://x/'));
  assert.throws(() => P.taiwanTable('<html>maintenance</html>', 'https://x/'));
});
const SQUARE = '21-10.5N 111-20.0E、21-10.5N 111-40.0E、20-50.0N 111-40.0E、20-50.0N 111-20.0E';
test('Chinese notices: areas and dates', () => {
  const a = P.chinaAreas(`在(1)${SQUARE}；(2)19-00.00N/109-00.00E,19-30.00N/109-00.00E,19-30.00N/109-30.00E各点连线范围内`);
  assert.deepEqual(a.map((x) => x.points.length), [4, 3]);
  assert.deepEqual(a[0].points[0], [21.175, 111.3333]);
  assert.equal(P.chinaAreas('以38-55.0N 121-10.0E为中心，半径5海里范围内')[0].radiusKm, 9.26);
  assert.deepEqual(P.chinaAreas('沉船位于21-10.0N 111-20.0E'), []);
  assert.deepEqual(P.chinaDays('12月22日至24日每日0800时至1700时', '2026-12-20'), { from: '2026-12-22', to: '2026-12-24' });
  assert.deepEqual(P.chinaDays('12月30日0800时至1月2日1800时', '2026-12-29'), { from: '2026-12-30', to: '2027-01-02' });
});
const notice = (body, published = '2026-12-22') => P.chinaNotice(`<div>发布时间：${published} 15:21</div><p>${body}</p>`, { title: '军事任务—辽航警540/26', published });
test('Chinese notices give exact windows in UTC', () => {
  const a = notice('辽航警540/26，黄海北部，自12月23日2000时至24日1200时在38-45.5N121-15.8E、38-45.5N121-39.4E、38-31.0N121-39.4E、38-31.0N121-15.8E诸点连线范围内执行军事任务。禁止驶入。');
  assert.deepEqual(a.windows, [{ start: '2026-12-23T12:00Z', end: '2026-12-24T04:00Z' }]);
  assert.deepEqual([a.from, a.to, a.hours], ['2026-12-23', '2026-12-24', []]);
  const b = notice('辽航警544/26，自2026年12月27日1600时至2027年1月10日1600时在38-51.7N121-38.2E、38-34.2N121-38.2E、38-33.9N121-07.9E诸点连线范围内执行军事任务。', '2026-12-25');
  assert.deepEqual(b.windows, [{ start: '2026-12-27T08:00Z', end: '2027-01-10T08:00Z' }]);
  assert.deepEqual(notice('12月22日至24日每日0800时至1700时在38-51.7N121-38.2E、38-34.2N121-38.2E、38-33.9N121-07.9E').hours, ['08:00-17:00']);
});
test('numbered corners make one area, and a circle keeps its radius', () => {
  const a = notice('冀航警932/26，渤海，12月27日0000时30日0000时在下列四点连线海域范围内开展军事活动:（1）39-44.00N 119-42.00E；（2）39-44.00N 119-48.00E；（3）39-36.00N 119-48.00E；（4）39-36.00N 119-42.00E。禁止驶入。');
  assert.equal(a.areas.length, 1); assert.equal(a.areas[0].points.length, 4);
  assert.deepEqual(a.windows, [{ start: '2026-12-26T16:00Z', end: '2026-12-29T16:00Z' }]);
  const b = notice('12月26日0830时至27日1000时，在以36-37.86N 121-11.88E为中心，2千米为半径的圆形水域内和由36-37.86N 121-11.88E、36-36.70N 121-14.93E、36-35.48N 121-13.50E三点连线围成的区域内进行火箭发射。');
  assert.deepEqual(b.areas.map((x) => [x.points.length, x.radiusKm]), [[1, 2], [3, null]]);
  assert.deepEqual(P.cancelled('撤销粤航警403/26 撤销 粤航警937/26 取消琼航警281/26'), ['粤航警403/26', '粤航警937/26', '琼航警281/26']);
});
test('Chinese list keeps military notices and skips cancellations', () => {
  const row = (t, i) => `<li><a href="/html/cnmsa/hxaq/article/2026/a${i}.html" title="${t}">${t}</a><span>2026-12-25</span></li>`;
  const l = P.chinaList(['实弹射击—粤航警1/26', '撤销实弹射击—粤航警2/26', '海上风电场警告—粤航警3/26', '沉船—粤航警4/26', '火箭残骸—琼航警5/26'].map(row).join(''), 'https://www.msa.gov.cn/x/index.jhtml');
  assert.deepEqual(l.map((x) => x.kind), ['military', 'space']);
});
test('North Korean missile releases', () => {
  const base = 'https://www.mod.go.jp/j/press/news/news_ja.js';
  const l = P.missileList('var newsBox = [{"type": "top","yyyy": "2026","mm": "12","dd": "10","link":"/j/press/news/2026/12/10d.html","print":"","title":"北朝鮮のミサイル等関連情報（続報）について","dicon":""},\n{"type": "top","link":"/j/press/news/2026/12/10c.html","print":"","title":"北朝鮮のミサイル等関連情報（ミサイル落下推定情報）"},{"type": "top","link":"/j/press/news/2026/12/10b.html","print":"","title":"北朝鮮のミサイル等関連情報（速報）"}]', base);
  assert.deepEqual(l.map((x) => [x.id, x.stage]), [['jp-mod-20261210-d', 'details'], ['jp-mod-20261210-b', 'first alert']]);
  assert.throws(() => P.missileList('<html>maintenance</html>', base));
  const r = P.missileReport('<p>１．北朝鮮は本日１６時台、北朝鮮西岸付近から、少なくとも２発の弾道ミサイルを、東方向に向けて発射し、日本海に落下したと推定されます。</p><p>１６時４分頃発射され、最高高度約７０ｋｍ程度で、約５６０ｋｍを超えて飛翔。</p><p>１６時１６分頃発射され、最高高度約７０ｋｍ程度で、約５９０ｋｍを超えて飛翔。</p>', '2026-12-10');
  assert.deepEqual([r.count, r.atLeast, r.direction], [2, true, 'east']); assert.match(r.area.place, /west coast/);
  assert.deepEqual(r.launches, [{ at: '2026-12-10T07:04Z', apogeeKm: 70, rangeKm: 560 }, { at: '2026-12-10T07:16Z', apogeeKm: 70, rangeKm: 590 }]);
  // The coast where it fell is not where it came from.
  assert.equal(P.missileReport('<p>北朝鮮は、本日１２時３６分頃、弾道ミサイルの可能性があるものを発射しました。朝鮮半島東岸付近に落下したと推定され</p>', '2026-10-29').area, null);
});
test('Senkaku counts must match the printed totals', () => {
  const rows = [...Array(16)].map((_, i) => `   ${i + 1}   ${i === 8 ? '' : 4}   ${i === 6 ? '   2' : ''}   ${i < 15 ? `${i + 17}   4${i === 6 ? '    4' : ''}` : ''}`).join('\nR8   7\n');
  const page = (n) => `－令和８年７月－\n( 8/1 現在)\n${rows}\n接続水域入域； ３０ 日、のべ ${n} 隻\n領海侵入(接続水域入域の内数)； ２ 日、のべ ６隻`;
  const r = P.senkakuMonth(page(120), 2026, 7, 'u');
  assert.equal(r.days.length, 31); assert.equal(r.complete, true);
  assert.deepEqual([r.days[6].territorialWaters, r.days[8].contiguousZone, r.days[22].territorialWaters], [2, 0, 4]);
  assert.throws(() => P.senkakuMonth(page(121), 2026, 7, 'u'), /totals/);
  assert.throws(() => P.senkakuMonth(page(120), 2026, 8, 'u'), /another month/);
});
test('robots.txt rules are followed', () => {
  assert.equal(allowed('User-agent: *\nDisallow: /en/', '/news/plaact/1'), true);
  assert.equal(allowed('User-agent: *\nDisallow: /en/', '/en/news/plaact/1'), false);
  // Taiwan's defence ministry lets in one search engine and no one else.
  assert.equal(allowed('User-agent: Googlebot\nDisallow: /search\n\nUser-agent: *\nDisallow: /', '/news/plaactlist'), false);
  assert.equal(allowed('User-agent: bad\nDisallow: /\n\nUser-agent: *\nAllow: /', '/x'), true);
  assert.equal(allowed('User-agent: *\nDisallow: /\nAllow: /news/', '/news/a'), true);
});
test('a source that fails is reported, and what was already recorded stays', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asia-'));
  const opt = { readPdf: () => '12月1日(火)午前9時頃、男女群島の南西約150kmの海域', stateFile: path.join(dir, 's.json'), outDir: dir, log: () => {}, force: true, wait: 0 };
  let down = false;
  const fetchImpl = async (u) => {
    u = String(u);
    const body = u.endsWith('robots.txt') ? '' : u.includes('mod.go.jp') && !down ? jp() : null;
    return { ok: body !== null, status: body === null ? 403 : 200, text: async () => body, arrayBuffer: async () => new ArrayBuffer(4) };
  };
  await run({ ...opt, fetchImpl, now: Date.UTC(2026, 11, 26, 20) });
  down = true;
  await run({ ...opt, fetchImpl, now: Date.UTC(2026, 11, 26, 22) });
  const j = JSON.parse(fs.readFileSync(path.join(dir, 'latest.json')));
  assert.equal(j.japan.length, 25); assert.equal(j.sources.japan.error, 'HTTP 403 from /js/press/index.html'); assert.equal(j.sources.japan.lastOk, '2026-12-26T20:00:00.000Z');
  assert.equal(j.japan.filter((r) => r.sightings).length, 25);
  assert.equal(j.sources.taiwan.lastOk, null);
});
test('a site that is slow once is tried again, and a refusal is not', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asia-')), asked = {};
  const fetchImpl = async (u) => {
    u = String(u); asked[u] = (asked[u] || 0) + 1;
    if (u.includes('msa.gov.cn/robots') && asked[u] === 1) throw new Error('timeout');
    if (u.includes('mod.go.jp/j/')) return { ok: false, status: 403, text: async () => '' };
    const row = (i) => `<li><a href="/html/cnmsa/hxaq/article/2026/a${i}.html" title="沉船—粤航警${i}/26">x</a><span>2026-12-25</span></li>`;
    const body = u.includes('msa.gov.cn') && !u.endsWith('robots.txt') ? [1, 2, 3, 4, 5].map(row).join('') : '';
    return { ok: true, status: 200, text: async () => body, arrayBuffer: async () => new ArrayBuffer(4) };
  };
  await run({ readPdf: () => '', stateFile: path.join(dir, 's.json'), outDir: dir, log: () => {}, force: true, wait: 0, fetchImpl, now: Date.UTC(2026, 11, 26, 20) });
  const { sources } = JSON.parse(fs.readFileSync(path.join(dir, 'latest.json')));
  assert.equal(sources['china-Guangdong'].error, null);
  assert.equal(asked['https://www.mod.go.jp/j/press/news/news_ja.js'], 1);
  assert.match(sources.missiles.error, /403 from .*news_ja.js; HTTP 403 from .*index.html/);
});
