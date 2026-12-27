import assert from 'node:assert/strict';
import test from 'node:test';
import { aircraftOf, allowed, build, DAILY, readsToday, toAssets, tooSoon, wait } from '../between.mjs';

const day = Date.parse('2026-12-27T00:00:00Z') / 1000, old = (n, recorded = 0) => ({ recorded, reads: { day: '2026-12-27', n } });

test('all readings of a day stay under the limit and are spread over it', () => {
  assert.equal(allowed(old(30), day + 3600), true);
  assert.equal(allowed(old(60), day + 3600), false); // too many for one in the morning
  assert.equal(allowed(old(DAILY - 1), day + 86399), false);
  assert.equal(readsToday(old(400), day + 86400), 0); // a new day starts from zero
  assert.equal(allowed(null, day), true);
  // A whole day: a recording every 320 s, which always reads, and a try for an extra one in between.
  let n = 0, extra = 0, longest = 0, skipped = 0;
  for (let t = day; t < day + 86400; t += 320) { n++; if (allowed(old(n), t + 160)) { n++; extra++; skipped = 0; } else longest = Math.max(longest, ++skipped); }
  assert.ok(n <= DAILY && extra > 180 && longest <= 3, `${n} readings, ${extra} extra, ${longest} skipped in a row`);
});
test('the extra reading settles about halfway between recordings', () => {
  assert.equal(wait(old(1, day), day + 160), 0);
  assert.equal(wait(old(1, day), day + 120), 40);
  assert.equal(wait(null, day), 0); assert.equal(wait(old(1, day), day + 900), 0); // recording has stopped: no reason to wait
  for (let start = 0; start < 320; start += 20) {
    let age = start, i = 0;
    while (age < 130 || age > 200) { age = (age + wait(old(1, day), day + age)) % 320; assert.ok(++i < 10, `from ${start}`); }
  }
});
test('no extra reading right after another one', () => { assert.equal(tooSoon({ generated: day }, day + 20), true); assert.equal(tooSoon({ generated: day }, day + 130), false); assert.equal(tooSoon(null, day), false); });
test('a recording passes on its aircraft but no ships, and resets the clock', () => {
  const assets = aircraftOf({ assets: { 'ac-ae0001': { name: 'RCH1' }, 'ms-1': { name: 'ship' } } });
  assert.deepEqual(Object.keys(assets), ['ac-ae0001']);
  const f = build({ old: old(5), t: day + 60, assets, recorded: true }); assert.deepEqual([f.recorded, f.generated, f.reads.n], [day + 60, day + 60, 6]);
  const g = build({ old: f, t: day + 200, assets }); assert.deepEqual([g.recorded, g.generated, g.reads.n], [day + 60, day + 200, 7]);
});
test('an extra reading has the same form as live.json', () => {
  const o = { id: 'ac-ae0001', meta: { name: 'RCH1', type: '', reg: '', op: '', country: 'US', kind: 'air' }, pos: { t: 5, lat: 1, lon: 2, alt: 3, kt: 4, hdg: 6, flag: '' } };
  const a = toAssets({ t: 9, obs: [o, { ...o, id: 'ac-ae0002', pos: null, rough: [1, 2] }] }, { ae0001: ['R', 'US Air Force', '', 'C17', 'Cargo'] });
  assert.deepEqual(a['ac-ae0001'].p, [5, 1, 2, 3, 4, 6]); assert.equal(a['ac-ae0001'].op, 'US Air Force'); assert.deepEqual([a['ac-ae0002'].p, a['ac-ae0002'].rough, a['ac-ae0002'].asOf], [null, [1, 2], 9]);
});
