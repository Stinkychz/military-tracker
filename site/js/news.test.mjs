import test from 'node:test'; import assert from 'node:assert/strict';
import {N, newsAt} from './news.js';
const H = 36e5, now = Date.UTC(2026, 11, 27, 12);
test('headlines are those of the two days before the time shown, for one conflict or for all', () => {
  N.items = [{id: 'a', t: now - H, conflictId: 'cuba'}, {id: 'b', t: now - 5 * H, conflictId: null}, {id: 'c', t: now - 60 * H, conflictId: 'cuba'}];
  assert.deepEqual(newsAt(now).map(i => i.id), ['a', 'b']); assert.deepEqual(newsAt(now, 'cuba').map(i => i.id), ['a']);
  assert.deepEqual(newsAt(now - 2 * H).map(i => i.id), ['b'], 'nothing from after the time shown'); assert.deepEqual(newsAt(now - 20 * H, 'cuba').map(i => i.id), ['c']);
});
