import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { outlook } from '../outlook/outlook.mjs';
import { merge } from '../outlook/deaths.mjs';
import { entry, run, score, makeDay } from '../scorecard/scorecard.mjs';
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const cfg = read('../outlook/config.json'), conflicts = read('../../data/conflicts.json'), deaths = read('../outlook/deaths.json'), T = Date.parse('2026-12-27T02:00:00Z'), DAY = 86400e3;
const a = [{ id: 'assess-cuba', outcomes: [{ id: 'force', p: 0.3 }, { id: 'none', p: 0.7 }], signals: { air: 1 } }], look = (t) => outlook(conflicts, deaths, a, cfg, t);
const setup = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-')), data = path.join(d, 'data'), book = path.join(d, 'book'); fs.mkdirSync(data); const put = (f, v) => fs.writeFileSync(path.join(data, f), JSON.stringify(v)); return { data, book, put, go: (now, x = {}) => run({ data, book, now, cfg, ...x }) }; };

test('saves one file a day, keeps the first, and never saves old odds as new', () => {
  const s = setup(); s.put('outlook.json', look(T)); assert.equal(s.go(T).added.length, 1);
  const f = path.join(s.book, 'days/2026-12-27.json'), first = fs.readFileSync(f, 'utf8'), d = JSON.parse(first);
  assert.deepEqual([d.from, d.to, d.prev], ['2026-12-28', '2027-03-27', null]); assert.deepEqual(d.none, ['us-boat-strikes']); assert.deepEqual(d.items.find((i) => i.id === 'cuba').p, [0.7, 0.3]);
  for (const i of d.items) { assert.ok(Math.abs(i.p.reduce((x, y) => x + y) - 1) < 1e-6, i.id); assert.ok(Math.abs(i.usual.reduce((x, y) => x + y) - 1) < 1e-6); assert.equal(i.p.length, i.usual.length); }
  s.put('outlook.json', look(T + 3600e3)); assert.equal(s.go(T + 3600e3).added.length, 0); assert.equal(fs.readFileSync(f, 'utf8'), first);
  assert.equal(s.go(T + DAY).added.length, 0); assert.equal(s.go(T + DAY).out.firstScores, '2027-04-21');
});
test('an edited or missing day is noticed and nothing more is added', () => {
  const s = setup(); for (let i = 0; i < 3; i++) { s.put('outlook.json', look(T + i * DAY)); assert.equal(s.go(T + i * DAY).out.broken, undefined); }
  const f = path.join(s.book, 'days/2026-12-28.json'), was = fs.readFileSync(f, 'utf8'); fs.writeFileSync(f, was.replace('0.3', '0.9')); s.put('outlook.json', look(T + 3 * DAY));
  let r = s.go(T + 3 * DAY); assert.equal(r.out.broken, '2026-12-29'); assert.equal(r.added.length, 0);
  fs.rmSync(f); assert.equal(s.go(T + 3 * DAY).out.broken, '2026-12-29'); fs.writeFileSync(f, was); assert.equal(s.go(T + 3 * DAY).added.length, 1);
});
test('scores once, only after 90 days with full records', () => {
  const s = setup(); s.put('outlook.json', look(T)); s.go(T); const later = T + 115 * DAY, rec = (to) => s.put('war-deaths.json', { dataTo: to, days: { cuba: { '2027-01-05': 40 }, ukraine: { '2026-12-27': 90000, '2027-02-01': 17000 } } });
  rec('2027-02-28'); assert.equal(s.go(later).out.all.scored, 0); rec('2027-03-31'); assert.equal(s.go(T + 60 * DAY).out.all.scored, 0);
  const { out } = s.go(later); assert.equal(out.all.scored, 25); assert.equal(out.all.periods, 25); assert.equal(s.go(later + DAY).added.length, 0);
  const L = fs.readFileSync(path.join(s.book, 'scores.jsonl'), 'utf8').trim().split('\n').map((x) => JSON.parse(x)), of = (id) => L.find((x) => x.id === id);
  assert.deepEqual([of('cuba').happened, of('cuba').right, of('cuba').error], ['force', false, 0.98]); assert.deepEqual([of('ukraine').happened, of('ukraine').right], ['same', true]); assert.equal(of('taiwan').happened, 'not');
});
test('hand entries only add what the records missed, and changed records void a forecast', () => {
  const d = makeDay(look(T), cfg, '2026-12-27', null), c = d.items.find((i) => i.id === 'cuba'), none = { days: {} }, e = (o) => [{ situation: 'cuba', date: '2027-01-02', url: 'https://x', ...o }];
  assert.equal(score(d, c, none, cfg, [], 'x').happened, 'none'); assert.equal(score(d, c, none, cfg, e({}), 'x').happened, 'force');
  assert.equal(score(d, c, none, cfg, e({ date: '2026-12-27' }), 'x').happened, 'none'); assert.equal(score(d, c, none, cfg, e({ url: '' }), 'x').happened, 'none');
  assert.ok(score(d, { ...c, dyads: 'other' }, none, cfg, [], 'x').void);
});
test('deaths between the watched governments are collected, and Ukraine is not taken for NATO', () => {
  const r = (n) => ({ dyad_name: n, type_of_violence: '1', date_end: '2026-12-30', best: '2' }), G = (x, y) => r(`Government of ${x} - Government of ${y}`);
  const m = merge({}, [G('Cuba', 'United States of America'), G('Russia (Soviet Union)', 'Ukraine'), G('Cambodia (Kampuchea)', 'Thailand'), G('Finland', 'Russia (Soviet Union)')], { from: '2026-12-01', to: '2026-12-31' }, cfg.situations);
  assert.equal(m.cuba['2026-12-30'], 2); assert.equal(m['thailand-cambodia']['2026-12-30'], 2); assert.equal(m['nato-russia']['2026-12-30'], 2); assert.deepEqual(m.taiwan, {});
});

test('the 30-day chance of a deadly attack is saved and scored apart from the bands', () => {
  const c = { windowDays: 90, usual: { war: [0.29, 0.21, 0.37, 0.13] }, attacks: { usual: 0.7 }, situations: { x: { kind: 'war', dyads: 'X' } } };
  const e = entry({ conflictId: 'x', base: 25, outcomes: [{ id: 'same', p: 1 }], attack: { p: 0.8, days: 30 } }, c), d = { day: '2026-01-01', from: '2026-01-02', to: '2026-04-01' };
  assert.deepEqual(e.attack, { p: 0.8, days: 30, usual: 0.7 });
  assert.equal(score(d, e, { days: { x: { '2026-01-31': 2 } } }, c, [], '2026-05-01').attack.happened, true);
  assert.deepEqual(score(d, e, { days: { x: { '2026-02-01': 2 } } }, c, [], '2026-05-01').attack, { said: 0.8, happened: false, error: 1.28, usual: 0.98 });
});
