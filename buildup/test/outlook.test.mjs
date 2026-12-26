import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { outlook, round, war, tension } from '../outlook/outlook.mjs';
import { merge, parseCsv, span, update } from '../outlook/deaths.mjs';
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const cfg = read('../outlook/config.json'), conflicts = read('../../data/conflicts.json'), deaths = read('../outlook/deaths.json');
const now = Date.parse('2026-12-26T22:00:00Z'), force = (p) => [{ id: 'assess-cuba', outcomes: [{ id: 'force', p }, { id: 'none', p: 1 - p }] }];
const run = (c = conflicts, d = deaths, a = force(0.3), t = now) => outlook(c, d, a, cfg, t).items, one = (id, ...r) => run(...r).find((i) => i.conflictId === id);

test('every situation has an entry, and its odds add to 100% with the likeliest first', () => {
  const items = run(); assert.equal(items.length, conflicts.length);
  for (const i of items) {
    if (!i.outcomes.length) { assert.ok(i.basisNote, i.conflictId); continue; }
    assert.ok(Math.abs(i.outcomes.reduce((s, o) => s + o.p, 0) - 1) < 1e-9, i.conflictId);
    i.outcomes.forEach((o, k) => assert.ok(!k || i.outcomes[k - 1].p >= o.p, i.conflictId));
  }
  assert.ok(items.filter((i) => i.outcomes.length).length >= conflicts.length - 1);
});
test("Cuba's outcomes keep the tested 90-day odds of force", () => {
  const f = (x) => x.outcomes.filter((o) => ['strikes', 'raid', 'invasion'].includes(o.id)).reduce((s, o) => s + o.p, 0);
  assert.ok(Math.abs(f(one('cuba')) - 0.3) < 0.051); assert.equal(one('cuba').outcomes[0].id, 'standoff'); assert.match(one('cuba').headline, /^No attack: 70%/);
  assert.match(one('cuba', conflicts, deaths, force(0.6)).headline, /^An attack/); assert.equal(one('cuba', conflicts, deaths, []).basis, 'none');
});
test('odds of a war getting much worse are held at 30%', () => {
  const r = war({ '2026-11-20': 11, '2026-03-05': 3800 }, '2026-11-30', 1, cfg.war); assert.ok(r.p[3] <= 0.3 + 1e-9); assert.ok(Math.abs(r.p.reduce((a, b) => a + b) - 1) < 1e-9);
  assert.equal(war({ '2026-11-20': 11 }, '2026-11-30', 0, cfg.war), null);
});
test('recent force makes another incident likelier', () => assert.ok(tension(9999, cfg.tension)[0] > 0.9 && tension(10, cfg.tension)[0] < 0.5));
test('a tension raised by newer reports uses their date', () => {
  const c = conflicts.map((x) => (x.id === 'taiwan' ? { ...x, status: 'active', auto: ['status'], asOf: '2026-12-26' } : x));
  assert.equal(one('taiwan', c).outcomes[0].id, 'minor');
});
test('stale or missing records give no odds, never old ones', () => {
  assert.equal(one('ukraine', conflicts, null).basis, 'none'); assert.equal(one('ukraine', conflicts, deaths, force(0.3), now + 150 * 86400e3).basis, 'none');
  assert.equal(one('auto-x', [{ id: 'auto-x', name: 'X' }]).basis, 'none');
});
test('rounding always adds to 1', () => { for (const p of [[1 / 3, 1 / 3, 1 / 3], [0.96, 0.021, 0.019], [0.26, 0.26, 0.24, 0.24]]) assert.ok(Math.abs(round(p, 0.05).reduce((a, b) => a + b) - 1) < 1e-9); });
test('reads quoted text and works out which days a file covers', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, ""y""\nz",2\r\n'), [{ a: 'x, "y"\nz', b: '2' }]);
  assert.deepEqual(span('GEDEvent_v26_0_11.csv'), { from: '2026-11-01', to: '2026-11-30' }); assert.deepEqual(span('GEDEvent_v26_01_26_09.csv'), { from: '2026-01-01', to: '2026-09-30' }); assert.equal(span('GEDEvent_v26_1.csv'), null);
});
test('a corrected file replaces its days instead of adding to them', () => {
  const s = { u: { kind: 'war', dyads: 'Ukraine$' } }, r = (d, n, t = '1') => ({ dyad_name: 'Russia - Ukraine', type_of_violence: t, date_end: d + ' 00:00', best: n });
  const d = merge({ u: { '2026-10-31': 5, '2026-11-02': 7 } }, [r('2026-11-02', '9'), r('2026-11-02', '1'), r('2026-10-30', '50'), r('2026-11-03', '4', '3')], span('GEDEvent_v26_0_11.csv'), s);
  assert.deepEqual(d.u, { '2026-10-31': 5, '2026-11-02': 10 });
});
test('a broken download changes nothing', async () => {
  const st = { files: [], dataTo: '2026-10-31', days: {} };
  await assert.rejects(update(st, cfg.situations, now, async (u) => ({ ok: true, text: async () => (u.endsWith('/') ? 'GEDEvent_v26_0_11.csv' : 'id,dyad_name\n1,x\n') })));
  assert.deepEqual(st, { files: [], dataTo: '2026-10-31', days: {} });
});
