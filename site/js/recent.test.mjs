import test from 'node:test';
import assert from 'node:assert/strict';
import {lastDay, steps} from './recent.js';
import {dayMs} from './util.js';
const T = Date.parse('2026-12-27T08:00:00Z'), H = 36e5;
test('last 24 hours: attacks and moves, one line for each conflict, the biggest first', () => {
  const C = [{id: 'a', name: 'A'}, {id: 'b', name: 'B'}, {id: 'c', name: 'C'}, {id: 'd', name: 'D'}];
  const ev = (id, o) => ({conflictId: id, cls: 'fight', title: id, ...o}), n = (id, o) => ({conflictId: id, act: true, sites: 1, t: T - H, title: 'n' + id, ...o});
  const rows = lastDay(T, [ev('a', {hasTime: true, t: T - 2 * H, title: 'new'}), ev('a', {hasTime: true, t: T - 30 * H, title: 'old'}), ev('b', {day: '2026-12-25'}), ev('b', {cls: 'talk', day: '2026-12-26'}), ev('d', {hasTime: true, t: T + H}), ev('zz', {day: '2026-12-26'})],
    [n('c', {sites: 300}), n('c', {sites: 2, title: 'small'}), n('b', {act: false}), n('b', {t: T - 40 * H})], C);
  assert.deepEqual(rows.map(r => [r.id, r.title, r.sites]), [['c', 'nc', 300], ['a', 'new', 0]]);
  assert.equal(lastDay(T, [ev('b', {day: '2026-12-26'})], [], C)[0].when, '26 Dec');
});
test('odds stay level until they change, and an unsaved day leaves a gap', () => {
  const p = [['2026-12-01', 0.1], ['2026-12-02', 0.2], ['2026-12-05', 0.3]], end = dayMs('2026-12-06');
  assert.deepEqual(steps(p, end, false), [[[0, 0.1], [20, 0.1], [20, 0.2], [80, 0.2], [80, 0.3], [100, 0.3]]]);
  assert.deepEqual(steps(p, end, true), [[[0, 0.1], [20, 0.1], [20, 0.2], [40, 0.2]], [[80, 0.3], [100, 0.3]]]);
});
