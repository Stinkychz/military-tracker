import test from 'node:test';
import assert from 'node:assert/strict';
import {stretches, unwrap, sailed} from './trails.js';

test('a gap in the record is marked, not drawn as a known path', () => {
  const s = stretches([[0, 0, 0], [1, 0, 600], [5, 0, 600 + 3 * 3600], [6, 0, 1200 + 3 * 3600]]);
  assert.deepEqual(s.map(x => [x.gap, x.points.length]), [[false, 2], [true, 2], [false, 2]]);
});
test('a path over the Pacific keeps going the short way', () => {
  assert.deepEqual(unwrap([[179, 0, 0], [-179, 0, 1], [178, 0, 2]]).map(p => p[0]), [179, 181, 178]);
});
test('a carrier gets a line only between dated reports of the last 30 days', () => {
  const t = Date.parse('2026-12-27'), fix = (date, lon) => ({date, lat: 30, lon});
  const [a, ...rest] = sailed([{id: 'a', country: 'US', fixes: [fix('2026-10-01', 0), fix('2026-12-10', 10), fix('2026-12-20', 20), fix('2026-12-29', 30)]}, {id: 'b', country: 'US', fixes: [fix('2026-12-20', 1)]}], t);
  assert.deepEqual(a.path.map(p => p[0]), [10, 20]); assert.equal(rest.length, 0);
});
