import test from 'node:test';
import assert from 'node:assert/strict';
import { ask, merge, strait, weekly } from '../straits/collect.mjs';
const day = (d, n) => ({ attributes: { date: d, n_total: n, n_tanker: 0 } }), iso = (t) => new Date(t).toISOString().slice(0, 10);
test('new days replace kept ones, bad rows are dropped, and an error keeps nothing', () => {
  assert.deepEqual(merge({ '2026-12-01': [5, 1], '2026-12-02': [6, 1] }, { features: [day('2026-12-02', 7), day('x', 1), day('2026-12-03', null)] }), { '2026-12-01': [5, 1], '2026-12-02': [7, 0] });
  assert.throws(() => merge({}, { error: { message: 'busy' } }), /busy/); assert.match(decodeURIComponent(ask('6', '2026-12-01')), /chokepoint6/);
});
test('weeks end on the newest day, thin weeks are left out, and the usual level is 2025', () => {
  const days = {}; for (let t = Date.parse('2025-01-01'); t <= Date.parse('2026-12-20'); t += 86400e3) days[iso(t)] = [t < Date.parse('2026-01-01') ? 80 : 4, 0];
  for (const d of ['14', '15', '16']) delete days[`2026-12-${d}`];
  const w = weekly(days); assert.equal(w.at(-1)[0], '2026-12-13'); assert.equal(w.at(-1)[1], 4);
  const s = strait(['6', 'the Strait of Hormuz', ['iran']], days); assert.equal(s.usual, 80); assert.equal(s.to, '2026-12-20'); assert.equal(strait(['6', 'x', []], { '2026-12-20': [1, 0] }), null);
});
