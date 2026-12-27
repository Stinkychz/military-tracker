import test from 'node:test';
import assert from 'node:assert/strict';
const box = new Map(); globalThis.localStorage = {getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v)};
const {follow, follows, fresh, opened} = await import('./follow.js');
const T = Date.now(), H = 36e5, x = {id: 'cuba'}, b = {id: 'buildup-cuba'};
test('following counts only what came after it began or was last opened', () => {
  const ev = [{conflictId: 'cuba', t: T - H}, {conflictId: 'cuba', t: T - 5 * H}, {conflictId: 'iran', t: T - H}, {conflictId: 'cuba', t: T - H, quiet: true}], news = [{conflictId: 'cuba', t: T - H}];
  assert.equal(fresh(x, ev, news), 0); follow(x, true, T - 3 * H);
  assert.ok(follows(b), 'a buildup and its conflict are one'); assert.equal(fresh(b, ev, news), 2);
  opened(b, T); assert.equal(fresh(x, ev, news), 0); follow(b, false); assert.ok(!follows(x)); opened(x, T); assert.ok(!follows(x), 'opening does not follow');
});
test('a damaged or blocked store means nothing is followed', () => {
  for (const v of ['[1]', '{', 'null', '"a"']) { box.set('mt-follow', v); assert.ok(!follows(x), v); }
  globalThis.localStorage = {getItem() { throw 0; }, setItem() { throw 0; }}; assert.equal(follow(x, true), false); assert.ok(!follows(x));
});
