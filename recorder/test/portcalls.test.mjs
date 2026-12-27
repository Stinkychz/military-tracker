import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run, sasebo, sightings, yokosuka } from '../portcalls/collect.mjs';
import { sightings as subs } from '../subs/roster.mjs';

const row = (n, t) => `<tr>\n<td>${n}</td>\n<td><p>${t}</p></td>\n</tr>`;
const YOKOSUKA = `<p>更新日：2026年12月14日</p><table><tr><th>艦名</th><th>寄港期間</th></tr>
${row('ジョージ・ワシントン', '令和8年12月12日　9時18分　入港　～　寄港中')}
${row('トレド', '令和8年11月17日　10時34分　入港　～　令和8年11月27日　13時13分　出港')}
${row('セオドア・ルーズベルト', '令和8年10月16日　9時20分　入港　～　令和8年10月19日　8時57分　出港')}
${row('ナゾノフネ', '令和8年9月1日　9時00分　入港　～　令和8年9月2日　9時00分　出港')}
${row('オクラホマシティ', '令和3年9月1日　9時00分　入港　～　令和3年9月2日　9時00分　出港')}</table>`;
const SASEBO = `<h2>原子力艦の佐世保港寄港</h2><li><a href="/kankyo/kanhoz/261221vermont.html">米国原子力艦「バーモント」の佐世保港寄港にかかる放射能測定調査結果について（12月21日）</a></li>
<li><a href="/kankyo/kanhoz/261220vermont.html">米国原子力艦「バーモント」の佐世保港寄港にかかる放射能測定調査結果について（12月18日）</a></li>`;
const now = Date.parse('2026-12-27T09:00Z');

test('Yokosuka visits: Japanese time and era become UTC, and a ship still there has no leaving time', () => {
  const { visits } = yokosuka(YOKOSUKA);
  assert.deepEqual(visits.map((v) => [v.name, v.arrived, v.left]), [['USS George Washington', '2026-12-12T00:18Z', null], ['USS Toledo', '2026-11-17T01:34Z', '2026-11-27T04:13Z'], ['USS Theodore Roosevelt', '2026-10-16T00:20Z', '2026-10-18T23:57Z']]);
  assert.throws(() => yokosuka('<html></html>'), /no visits/);
});
test('Sasebo visits need the address and the text to give the same day', () => {
  const { visits, unknown } = sasebo(SASEBO);
  assert.deepEqual(visits, [{ port: 'sasebo', hull: 'SSN-792', name: 'USS Vermont', day: '2026-12-21' }]);
  assert.equal(unknown.length, 1);
});
test('a ship still listed is dated by the page, not by today', () => {
  const s = sightings(yokosuka(YOKOSUKA).visits);
  assert.deepEqual(s.map((x) => [x.name, x.t, x.status]), [['USS George Washington', '2026-12-14', 'port'], ['USS Toledo', '2026-11-27', 'underway'], ['USS Theodore Roosevelt', '2026-10-18', 'underway']]);
});
test('only submarines reach the submarine list', () => {
  assert.deepEqual(subs({ ports: sightings(yokosuka(YOKOSUKA).visits) }).map((s) => s.hull), ['SSN-769']);
});
test('one page failing keeps its earlier visits, and only recent unknown names are reported', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ports-')), stateFile = path.join(dir, 's.json');
  const answer = (y) => async (url) => (url.includes('sasebo') ? new Response(SASEBO) : y);
  let r = await run({ stateFile, out: dir, now, fetchImpl: answer(new Response(YOKOSUKA)) });
  assert.equal(r.result.visits.length, 4);
  assert.ok(r.st.unknown.includes('ナゾノフネ') && !r.st.unknown.includes('オクラホマシティ'));
  r = await run({ stateFile, out: dir, now: now + 7 * 3600e3, fetchImpl: answer(new Response('no', { status: 403 })) });
  assert.equal(r.st.errors.yokosuka, 'HTTP 403');
  assert.equal(r.result.visits.length, 4);
});
