import test from 'node:test';
import assert from 'node:assert/strict';
import {merge, during} from './social.js';
import {km, FAMILY} from '../social/social-layer.js';
const T = Date.parse('2026-12-26T20:00:00Z'), iso = h => new Date(T + h * 36e5).toISOString();
const inc = (id, o = {}) => ({id, type: 'strike', lat: 50.45, lon: 30.52, radiusKm: 25, firstSeen: iso(-1), lastSeen: iso(-1), posts: [{uri: 'at://' + id}], ...o});
test('a recorded report is not shown twice next to its live copy', () => {
  const live = [inc('l')], ids = r => merge(live, [r], {km, FAMILY}).map(i => i.id).join();
  assert.equal(ids(inc('r')), 'l');
  assert.equal(ids(inc('r', {type: 'ship'})), 'l,r');
  assert.equal(ids(inc('r', {lat: 46.48, lon: 30.72})), 'l,r');
  assert.equal(ids(inc('r', {firstSeen: iso(-16), lastSeen: iso(-15)})), 'l,r');
  assert.equal(ids(inc('r', {type: 'ship', posts: [{uri: 'at://l'}]})), 'l');
});
test('looking back shows only what had been posted by then, for one day', () => {
  const list = [inc('later', {firstSeen: iso(1), lastSeen: iso(1)}), inc('old', {firstSeen: iso(-30), lastSeen: iso(-26)}), inc('open', {firstSeen: iso(-2), lastSeen: iso(3)})];
  assert.deepEqual(during(list, T).map(i => i.id), ['open']);
});
