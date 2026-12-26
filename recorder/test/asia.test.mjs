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
const TW = '<div>一、日期:中華民國115年12月23日</div><p>截至今（２３）日0600時止，偵獲共機17架次（其中14架次逾越中線進入北部、中部、西南及東部空域）、共艦6艘及公務船1艘，持續在臺海周邊活動。</p>';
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
test('Taiwanese daily report', () => {
  const r = P.taiwanReport(TW);
  assert.deepEqual([r.aircraft, r.ships, r.official], [17, 6, 1]);
  assert.deepEqual(r.areas, ['northern', 'central', 'southwestern', 'eastern']);
  assert.equal(P.taiwanReport('<p>偵獲共艦6艘，持續在臺海周邊活動</p>').aircraft, 0);
  assert.throws(() => P.taiwanReport('<p>系統維護中</p>'));
  assert.deepEqual(P.taiwanList('<a href="/news/plaact/88573">115.12.25 中共解放軍臺海周邊海、空域動態</a>', 'https://www.mnd.gov.tw/news/plaactlist'), [{ url: 'https://www.mnd.gov.tw/news/plaact/88573', date: '2026-12-25' }]);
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
test('Chinese list keeps military notices and skips cancellations', () => {
  const row = (t, i) => `<li><a href="/html/cnmsa/hxaq/article/2026/a${i}.html" title="${t}">${t}</a><span>2026-12-25</span></li>`;
  const l = P.chinaList(['实弹射击—粤航警1/26', '撤销实弹射击—粤航警2/26', '海上风电场警告—粤航警3/26', '沉船—粤航警4/26', '火箭残骸—琼航警5/26'].map(row).join(''), 'https://www.msa.gov.cn/x/index.jhtml');
  assert.deepEqual(l.map((x) => x.kind), ['military', 'space']);
});
test('robots.txt rules are followed', () => {
  assert.equal(allowed('User-agent: *\nDisallow: /en/', '/news/plaact/1'), true);
  assert.equal(allowed('User-agent: *\nDisallow: /en/', '/en/news/plaact/1'), false);
  assert.equal(allowed('User-agent: bad\nDisallow: /\n\nUser-agent: *\nAllow: /', '/x'), true);
  assert.equal(allowed('User-agent: *\nDisallow: /\nAllow: /news/', '/news/a'), true);
});
test('a source that fails is reported, and what was already recorded stays', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asia-'));
  const opt = { readPdf: () => '12月1日(火)午前9時頃、男女群島の南西約150kmの海域', stateFile: path.join(dir, 's.json'), outDir: dir, log: () => {}, force: true };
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
  assert.equal(j.japan.length, 25); assert.equal(j.sources.japan.error, 'HTTP 403'); assert.equal(j.sources.japan.lastOk, '2026-12-26T20:00:00.000Z');
  assert.equal(j.japan.filter((r) => r.sightings).length, 15); // the most read in one run; the site was down for the next
  assert.equal(j.sources.taiwan.lastOk, null);
});
