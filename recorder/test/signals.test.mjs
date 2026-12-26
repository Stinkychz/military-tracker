import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, step } from '../lib/signals.mjs';

const P = 300;
const ob = (id, t, lat, lon, o = {}) => ({ id, heardT: t, rate: o.rate ?? 0, meta: { name: id, kind: 'air' }, pos: o.nopos ? null : { t, lat, lon, alt: o.alt ?? 30000, kt: o.kt ?? 400, hdg: 90, flag: o.flag ?? '' } });
const filler = (t) => Array.from({ length: 10 }, (_, i) => ob('f' + i, t, -40, i * 10));
function run(s, from, n, make, opt = {}) {
  const ev = [];
  for (let i = 0; i < n; i++) { const t = from + i * P; ev.push(...step(s, { feed: 'x', kind: 'air', ok: true, t, obs: [...filler(t), ...make(t)], ...opt }).events); }
  return ev;
}
const warm = (make) => { const s = newState(); assert.deepEqual(run(s, 0, 8, make), []); return s; };

test('silence with a neighbour still heard is unexplained, and the return is paired', () => {
  const s = warm((t) => [ob('a', t, 25, -80), ob('b', t, 25.5, -80)]);
  const e = run(s, 8 * P, 6, (t) => [ob('b', t, 25.5, -80)]);
  assert.equal(e.length, 1);
  assert.equal(e[0].type, 'signal_lost'); assert.equal(e[0].reading, 'unexplained'); assert.equal(e[0].t, 7 * P);
  const r = run(s, 14 * P, 2, (t) => [ob('a', t, 26, -80), ob('b', t, 25.5, -80)]);
  assert.equal(r.length, 1); assert.equal(r[0].type, 'signal_returned'); assert.equal(r[0].pair, e[0].id); assert.equal(r[0].gapSec, 7 * P);
});
test('one or two missed readings are not an event', () => {
  const s = warm((t) => [ob('a', t, 25, -80)]);
  assert.deepEqual(run(s, 8 * P, 2, () => []), []);
  assert.deepEqual(run(s, 10 * P, 3, (t) => [ob('a', t, 25, -80)]), []);
});
test('a landing is called a likely landing', () => {
  const s = warm((t) => [ob('a', t, 25, -80, { alt: 1500, kt: 130, rate: -600 }), ob('b', t, 25.5, -80)]);
  assert.equal(run(s, 8 * P, 5, (t) => [ob('b', t, 25.5, -80)])[0].reading, 'likely_landed');
});
test('with nothing else nearby it says it cannot tell', () => {
  const s = warm((t) => [ob('a', t, 45, -40)]);
  assert.equal(run(s, 8 * P, 5, () => [])[0].reading, 'cannot_tell');
});
test('a feed outage or a half-empty reading blames nobody', () => {
  const s = warm((t) => [ob('a', t, 25, -80)]);
  for (let i = 8; i < 20; i++) assert.deepEqual(step(s, { feed: 'x', kind: 'air', ok: false, t: i * P, obs: [] }).events, []);
  for (let i = 20; i < 26; i++) { const r = step(s, { feed: 'x', kind: 'air', ok: true, t: i * P, obs: filler(i * P).slice(0, 3) }); assert.equal(r.health, 'thin'); assert.deepEqual(r.events, []); }
  assert.deepEqual(run(s, 26 * P, 1, (t) => [ob('a', t, 25, -80)]), []);
});
test('still transmitting without a position is not silence', () => {
  const s = warm((t) => [ob('a', t, 25, -80)]);
  assert.deepEqual(run(s, 8 * P, 10, (t) => [ob('a', t, 0, 0, { nopos: true })]), []);
});
test('after the recorder itself was stopped, a loss is marked uncertain', () => {
  const s = warm((t) => [ob('a', t, 25, -80), ob('b', t, 25.5, -80)]);
  const e = run(s, 50 * P, 5, (t) => [ob('b', t, 25.5, -80)]);
  assert.equal(e.length, 1); assert.equal(e[0].reading, 'cannot_tell'); assert.match(e[0].evidence.join(), /recorder had been stopped/);
});
test('three nearby unexplained losses make one group event', () => {
  const many = (t) => ['a', 'b', 'c'].map((id, i) => ob(id, t, 25 + i / 10, -80));
  const s = warm((t) => [...many(t), ob('z', t, 25.5, -80)]);
  const e = run(s, 8 * P, 8, (t) => [ob('z', t, 25.5, -80)]);
  assert.equal(e.filter((x) => x.type === 'signal_lost').length, 3);
  assert.equal(e.filter((x) => x.type === 'group_lost').length, 1);
});
test('an impossible jump on return is flagged', () => {
  const s = warm((t) => [ob('a', t, 25, -80)]);
  run(s, 8 * P, 5, () => []);
  assert.match(run(s, 13 * P, 1, (t) => [ob('a', t, -30, 100)])[0].evidence.join(), /probably wrong/);
});
