import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { attack, outlook, round, war, tension } from '../outlook/outlook.mjs';
import { merge, mergeOthers, parseCsv, span, summary, update } from '../outlook/deaths.mjs';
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
  assert.ok(Math.abs(f(one('cuba')) - 0.3) < 0.051); assert.equal(one('cuba').outcomes[0].id, 'standoff'); assert.match(one('cuba').headline, /^No attack: 70%/); assert.deepEqual(one('cuba').lead, { label: 'No attack', p: 0.7 });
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
import * as gravity from '../outlook/gravity.mjs';
const peers = cfg.buildups.cuba.peers, sig = (o) => ({ signals: { air: 0, naval: 0, ground: 0, recent: 0, ...o } }), tk = (n) => ({ situation: 'cuba', kind: 'tanker', place: 'Florida', count: n, estimate: n, low: n, high: n });
test('seriousness counts the kinds of force at their mark', () => {
  const l = (o, rows = []) => gravity.buildup(sig(o), rows, [], peers).level;
  assert.deepEqual([l({}), l({}, [tk(4)]), l({ air: 1 }), l({ air: 1, naval: 1 }), l({ air: 1, naval: 1, ground: 1 }), l({ air: 1, recent: 1 })], [1, 2, 3, 4, 5, 5]);
  const t = (n) => gravity.buildup(sig({ air: 1 }), [tk(n)], [], peers).facts.some((f) => /^20 or more/.test(f)); assert.ok(t(20) && !t(19));
  assert.equal(peers.byKinds.reduce((s, r) => s + r[1], 0), 36);
});
test('seriousness of a war follows recorded deaths and compares with its usual pace', () => {
  const w = gravity.war({ '2026-11-20': 1200, '2026-05-01': 300 }, '2026-11-30', now); assert.equal(w.gravity.level, 4); assert.match(w.compare, /^1,200 deaths.*against 98 in.* Deaths had gone up by then/);
  assert.equal(gravity.war({}, '2026-11-30', now).gravity.level, 1); assert.deepEqual([10, 200, 9999].map((d) => gravity.tension(d).level), [3, 2, 1]);
});
test('seriousness never changes the odds, and Cuba shows what each attack would cost', () => {
  const a = [{ ...force(0.3)[0], ...sig({ air: 1 }), because: [{ date: '1990-01-31' }], history: [{ at: '2026-12-24', p: { force: 0.15 } }, { at: '2026-12-25', p: { force: 0.3 } }] }];
  const get = (extra) => outlook(conflicts, deaths, a, cfg, now, extra).items.find((i) => i.conflictId === 'cuba'), x = get({ forces: [tk(25)] }), y = get({});
  assert.deepEqual(x.outcomes, y.outcomes); assert.ok(x.outcomes.filter((o) => o.harm).length === 3);
  assert.match(x.compare, /under 1% in any 90 days.*30% now\. The odds were 15% on Dec 24/);
});
test('newer attacks and a blockade raise a level that old death records leave too low', () => {
  const hit = (n, x = {}) => Array.from({ length: n }, (_, i) => ({ conflictId: 'iran', type: 'naval', date: `2026-12-${String(26 - i).padStart(2, '0')}`, title: 'Tanker struck', note: '', ...x }));
  const lv = (reports, block = null, d = {}, t = now) => { const s = gravity.recent('iran', reports, t); return gravity.war(d, '2026-11-30', t, s, block).gravity; }, block = { what: 'A blockade', checked: '2026-12-26' };
  assert.deepEqual([lv([]), lv(hit(1)), lv(hit(8)), lv([], block), lv(hit(8), block), lv(hit(8), block, {}, now + 61 * 86400e3)].map((g) => g.level), [1, 2, 3, 3, 4, 1]);
  assert.equal(lv(hit(9, { type: 'deployment' })).level, 1); assert.equal(lv(hit(9, { date: '2026-12-26' })).level, 2); assert.equal(lv(hit(9, { conflictId: 'syria' })).level, 1);
  assert.equal(lv(hit(1, { note: 'The UN counted at least 297 people killed.' })).level, 3); assert.equal(lv(hit(1), null, { '2026-11-20': 20000 }).word, 'Extreme fighting');
  assert.deepEqual([lv(hit(1)).setBy, lv(hit(1), null, { '2026-11-20': 20000 }).setBy], ['recent events', 'deaths']);
});
test('a death toll is read from one report, not from running totals', () => {
  assert.deepEqual(['At least 56 Chadian soldiers are killed and 145 others injured.', 'About 1,800 people killed since the ceasefire.', 'A senior source said at least 150 fighters were killed.', 'An airstrike killed 1,250 people.', 'No deaths were reported in 2026.'].map(gravity.toll), [56, 0, 150, 1250, 0]);
});
test('one side\'s unchecked death claim is not stated as a count and raises nothing', () => {
  const r = (note, x = {}) => gravity.recent('sudan', [{ conflictId: 'sudan', type: 'strike', date: '2026-12-14', title: 'Strike', note, ...x }], now).most;
  assert.deepEqual([r('At least 300 fighters were killed. This was not verified.'), r('At least 300 fighters were killed.', { confidence: 'low' }), r('56 soldiers were killed. It also claimed more than 300 attackers were killed.'), r('At least 300 people were killed.')], [0, 0, 56, 300]);
});
test('Iran no longer reads as quiet, and its old odds carry a warning', () => {
  const reports = Array.from({ length: 10 }, (_, i) => ({ conflictId: 'iran', type: 'naval', date: `2026-12-${26 - i}`, title: 'Tanker struck', note: '' })), i = outlook(conflicts, deaths, force(0.3), cfg, now, { reports }).items.find((x) => x.conflictId === 'iran');
  assert.equal(i.gravity.level, 4); assert.match(i.how, /not in these odds/);
  assert.equal(outlook(conflicts, deaths, force(0.3), cfg, now, { reports: [{ conflictId: 'us-boat-strikes', type: 'strike', date: '2026-12-22', title: 'US strike kills two on boat' }] }).items.find((x) => x.conflictId === 'us-boat-strikes').gravity.level, 2);
});
test('deaths among civilians and between armed groups raise the level but never the odds', () => {
  const r = (t, c, n, g = 'A - B') => ({ type_of_violence: t, country: c, dyad_name: g, date_end: '2026-11-20', best: n }), w = { from: '2026-11-01', to: '2026-11-30' };
  const o = mergeOthers({}, [r('2', 'Colombia', '40'), r('3', 'Colombia', '5'), r('1', 'Colombia', '9'), r('3', 'Nigeria', '7'), r('3', 'Nigeria', '8', 'JAS - Civilians')], w, cfg.situations);
  assert.equal(o.colombia['2026-11-20'], 45); assert.equal(o['lake-chad']['2026-11-20'], 8); assert.equal(o.ukraine, undefined);
  const get = (d) => outlook(conflicts, d, force(0.3), cfg, now).items.find((x) => x.conflictId === 'colombia'), a = get(deaths), b = get({ ...deaths, others: undefined });
  assert.deepEqual(a.outcomes, b.outcomes); assert.equal(a.base, b.base); assert.ok(a.gravity.level > b.gravity.level);
});
test('a calm top outcome says it comes from old records when attacks are frequent', () => {
  const reports = Array.from({ length: 9 }, (_, i) => ({ conflictId: 'yemen-saudi', type: 'strike', date: `2026-12-${26 - i}`, title: 'Strike', note: '' }));
  assert.match(outlook(conflicts, deaths, force(0.3), cfg, now, { reports }).items.find((x) => x.conflictId === 'yemen-saudi').headline, /^Fewer battle deaths, though attacks are still reported$/); assert.equal(one('ukraine').headline, 'It goes on at about this level');
});
test('one massacre on record does not make everything after it look calm', () => {
  const w = gravity.war({ '2026-11-20': 1000, '2026-03-01': 3000 }, '2026-11-30', now, undefined, null, { '2025-12-15': 32505 }); assert.match(w.compare, /against 982 in .*leaving out one day with 32,505 on record \(2025-12-15\)\. That is about the usual pace/);
});

const model = read('../outlook/model.json'), past = read('../outlook/history.json'), five = summary(deaths, past);
test('the five-year sums join the old and new records once each', () => {
  const st = { dataTo: '2026-11-30', days: { a: { '2026-11-30': 5, '2025-12-01': 7 } }, country: { a: { '2026-11-30': 9 } } };
  const old = { to: '2025-11-01', first: { a: '2016-12-03' }, days: { a: { '2024-01-01': 11, '2022-06-01': 13, '2021-01-01': 99 } }, country: { a: { '2025-10-31': 3 } } };
  const r = summary(st, old).a; assert.deepEqual(r, { d2: 12, d5: 36, peak: 13, years: r.years, near90: 9, near365: 9 + 3 * 0 }); assert.ok(Math.abs(r.years - 10) < 0.02);
  for (const [id, s] of Object.entries(cfg.situations)) if (s.kind === 'war') assert.ok(past.first[id] && s.home && five[id].d5 >= five[id].d2, id);
});
test('the newer war model gives fair odds for every war, and the older one steps in without the five-year sums', () => {
  for (const [id, s] of Object.entries(cfg.situations)) if (s.kind === 'war') {
    const a = war(deaths.days[id], deaths.dataTo, s.states, cfg.war, five[id], model), b = war(deaths.days[id], deaths.dataTo, s.states, cfg.war);
    assert.ok(Math.abs(a.p.reduce((x, y) => x + y) - 1) < 1e-9 && a.p.every((v) => v > 0) && a.p[3] <= 0.3 + 1e-9, id); assert.notDeepEqual(a.p, b.p, id);
    assert.deepEqual(war(deaths.days[id], deaths.dataTo, s.states, cfg.war, null, model).p, b.p, id);
  }
});
test('two outcomes with the same top chance are called too close, not decided by order', () => {
  const o = outlook(conflicts, { ...deaths, history: five }, force(0.3), cfg, now, { model }).items.filter((i) => i.basis === 'tested' && i.base);
  for (const i of o) assert.equal(i.headline === 'Too close to call', i.outcomes[0].p === i.outcomes[1].p, i.conflictId);
});

test('the chance of another deadly attack follows how often they happen, and leads when the bands tie', () => {
  const p = (d) => attack(d, '2026-11-30', 0, now, cfg.attacks), daily = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [new Date(Date.parse('2026-11-30') - i * 86400e3).toISOString().slice(0, 10), 3]));
  assert.ok(p(daily) > 0.95 && p({ '2026-02-01': 40 }) < 0.4); assert.equal(p({}), null);
  const o = outlook(conflicts, { ...deaths, history: five }, force(0.3), cfg, now, { model }).items;
  for (const i of o.filter((x) => x.base)) { assert.ok(i.attack.p > 0 && i.attack.p <= 0.95, i.conflictId); if (i.lead) assert.equal(i.outcomes[0].p, i.outcomes[1].p); }
  assert.equal(o.find((x) => x.conflictId === 'iran').lead.label, 'Another deadly attack'); assert.ok(!o.find((x) => x.conflictId === 'cuba').attack);
});
