import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { history } from '../scorecard/history.mjs';
const NOW = Date.parse('2026-12-30'), sha = (s) => createHash('sha256').update(s).digest('hex');
const book = (...days) => { let prev = null; return days.map(([day, items]) => { const t = JSON.stringify({ day, prev, items }); prev = sha(t); return [day, t]; }); };
test('one chance a day for each kind of situation, in the order each kind is saved', () => {
  const items = [{ id: 'w', kind: 'war', dyads: 'x', p: [0.1, 0.2, 0.65, 0.05] }, { id: 't', kind: 'tension', dyads: 'y', p: [0.9, 0.1] }, { id: 'b', kind: 'buildup', dyads: 'z', p: [0.7, 0.3] }];
  assert.deepEqual(history(book(['2026-12-28', items]), NOW).items, { w: { kind: 'war', days: [['2026-12-28', 0.7]] }, t: { kind: 'tension', days: [['2026-12-28', 0.1]] }, b: { kind: 'buildup', days: [['2026-12-28', 0.3]] } });
});
test('other records start a new line, and an altered book gives none', () => {
  const at = (dyads) => [{ id: 't', kind: 'tension', dyads, p: [0.9, 0.1] }], files = book(['2026-12-27', at('a')], ['2026-12-28', at('b')], ['2026-12-29', at('b')]);
  assert.deepEqual(history(files, NOW).items.t.days.map((d) => d[0]), ['2026-12-28', '2026-12-29']);
  files[0][1] += ' '; const bad = history(files, NOW); assert.deepEqual(bad.items, {}); assert.equal(bad.broken, '2026-12-28');
});
