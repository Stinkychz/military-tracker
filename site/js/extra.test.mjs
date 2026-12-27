import test from 'node:test'; import assert from 'node:assert/strict';
import {clueId, warheadText, rings, extraAt, X, linkBases, likelyNow, groupHomes, othersAbroad, ownHome, sameUnit, readBased} from './extra.js'; import {db} from './data.js'; import {DAY} from './util.js'; import {pausedText, weak} from './extra-views.js';
test('a warhead estimate is always worded as one', () => {
  assert.equal(warheadText({low: 100, high: 150}), '100–150'); assert.equal(warheadText({low: 200, high: 200}), 'about 200'); assert.equal(warheadText({low: 480, high: null}), 'at least 480');
  assert.equal(warheadText({low: 0, high: 0}), '0');  assert.equal(warheadText({low: 0, high: 360}), '0–360'); assert.equal(warheadText(null), null);
});
test('an area across the date line is not drawn around the globe', () => {
  const [r] = rings({polygon: [[10, 179], [10, -179], [5, -179], [5, 179]]}), lon = r.map(p => p[0]); assert.ok(Math.max(...lon) - Math.min(...lon) < 3);
});
test('a notice is hidden once it has expired', () => {
  const t = Date.parse('2026-12-26T12:00Z'); X.firing = [{id: 'a', from: t - DAY, until: t + 1}, {id: 'b', from: t - DAY, until: t - 1}, {id: 'c', from: t + 1, until: t + DAY}];
  assert.deepEqual(extraAt(t, t).firing.map(a => a.id), ['a']);
});
test('old front reports are not carried forward', () => {
  const t = Date.parse('2026-12-26T12:00Z'); X.front = {reports: [{published: '2026-12-20T06:00Z', sectors: [{id: 's', lat: 1, lon: 1}]}]};
  assert.equal(extraAt(t, t).sectors.length, 0); assert.equal(extraAt(t - 5 * DAY, t).sectors.length, 1);
});
test('a nuclear site shares the marker of the base at the same place, but not of another country’s', () => {
  X.nuke = [{id: 'n', operator: 'US', precision: 'site', lat: 47.72, lon: -122.72}]; db.bases = [{id: 'b', operator: 'US', lat: 47.73, lon: -122.71}, {id: 'c', operator: 'GB', lat: 47.73, lon: -122.71}];
  linkBases(); assert.equal(X.nuke[0].base, 'b'); assert.deepEqual(db.bases[0].nuke, ['n']); assert.deepEqual(db.bases[1].nuke, []);
});
test('our own rough range never reads like a published one', () => {
  assert.equal(warheadText({low: 180, high: 950, basis: 'modelled'}), 'roughly 180–950'); assert.equal(warheadText({low: 40, high: 40, basis: 'modelled'}), 'roughly 40'); assert.equal(warheadText({low: 40, high: null, basis: 'modelled'}), 'at least roughly 40');
});
test('an estimate gives way to a live signal and to a report from the same place', () => {
  const e = (unit, more) => ({unit, lat: 36.9, lon: -76.3, radiusKm: 60, ...more}), at = (id, precision) => ({id, lat: 36.95, lon: -76.33, fix: {precision}});
  const left = likelyNow([e('live'), e('port'), e('region'), e('far', {lat: 10}), e('wide', {radiusKm: 1000}), e('new')], [{id: 'x', ref: 'live'}], [at('port', 'port'), at('region', 'area'), at('far', 'port'), at('wide', 'port')]);
  assert.deepEqual(left.map(q => q.unit), ['region', 'far', 'wide', 'new']);
});
test('squadrons share one marker per base and country, and one without a place gets none', () => {
  const u = (country, lat) => ({country, source: 0, homeBase: {name: 'A', lat, lon: 1}}), g = groupHomes({units: [u('US', 5), u('US', 5.001), u('GB', 5), u('US', null)], sources: [{title: 'T', url: 'https://x', asOf: 2019}]});
  assert.deepEqual(g.map(h => [h.country, h.units.length, h.asOf]), [['US', 2, 2019], ['GB', 1, 2019]]);
});
test('troops abroad leave out UN missions, the US and places nobody named', () => {
  const d = (country, more) => ({country, where: 'LV', mission: 'M', n: 5, lat: 1, lon: 1, ...more});
  assert.deepEqual(othersAbroad({deployments: [d('IT'), d('US'), d('FR', {alsoIn: 'un-missions.json'}), d('DE', {lat: null}), d('CA', {n: 9})]}).map(q => q.operator), ['CA', 'IT']);
});
test('a unit known only by its region or parent formation gets no home marker', () => assert.deepEqual(['base', 'town', 'parent', 'area', 'none'].filter(precision => ownHome({precision, lat: 1})), ['base', 'town']));
test('a paused aircraft check is said in words, and single aircraft are kept apart', () => {
  assert.equal(pausedText([]), ''); assert.equal(pausedText(undefined), ''); assert.match(pausedText(['AE', 'US', 'FR']), /for the United States and 2 other countries,/); assert.match(pausedText(['FR', 'DE']), /for France and 1 other country,/); assert.match(pausedText(['FR']), /for France,/);
  assert.ok(weak({x: 'anomaly', strength: 'weak', count: 1}) && !weak({x: 'anomaly', strength: 'strong', count: 4}) && !weak({strength: 'weak', count: 1}));
});
test('an estimate finds the hand-checked report of the same ship by country and hull number', () => {
  const same = sameUnit([{id: 'us-ddg-75', layer: 'ship', country: 'US', hull: 'DDG-75'}, {id: 'a', layer: 'ship', country: 'CN', hull: '57'}, {id: 'b', layer: 'ship', country: 'CN', hull: '57'}, {id: 'sh-x', layer: 'ship', country: 'RU', hull: ''}]);
  assert.equal(same({id: 'sh-us-ddg-75', country: 'US', hull: 'DDG 75'}), 'us-ddg-75'); assert.equal(same({id: 'sh-cn-57', country: 'CN', hull: '57'}), 'sh-cn-57'); assert.equal(same({id: 'sh-x', country: 'RU', hull: ''}), 'sh-x'); assert.equal(same({id: 'sh-gb', country: 'GB', hull: 'DDG-75'}), 'sh-gb');
});
test('two clues about one place never share an id', () => {
  const used = new Set(), c = {kind: 'travel_advice', situation: 'cuba', place: 'Cuba'};
  assert.deepEqual([clueId(c, 0, used), clueId(c, 1, used), clueId({...c, id: 'own'}, 2, used)], ['clue-travel_advice-cuba-Cuba', 'clue-travel_advice-cuba-Cuba-2', 'clue-own']);
});
test('aircraft and ships are drawn at the base they belong to, and the rest as one number per country', () => {
  const air = {bases: [{id: 'a', name: 'A', country: 'US', lat: 1, lon: 2, count: 47.6}, {id: 'b', country: 'US', lat: null, lon: null, count: 5}, {id: 'c', country: 'US', lat: 1, lon: 1, count: 0}], countries: [{country: 'US', lat: 39, lon: -98, total: 60, based: 48, noBase: 12}, {country: 'IS', lat: 65, lon: -18, total: 2, based: 2, noBase: 0}]};
  const sea = {bases: [{id: 'p', name: 'P', country: 'US', lat: 5, lon: 6, count: 3}], countries: [{country: 'US', lat: 39, lon: -98, total: 10, based: 3, noBase: 7}, {country: 'XX', lat: null, lon: null, total: 4, based: 0, noBase: 4}]};
  const r = readBased({air, sea});
  assert.deepEqual(r.homes.map(h => [h.id, h.holds, h.n]), [['home-a', 'air', 48], ['home-p', 'sea', 3]]);
  assert.deepEqual(r.natl.map(c => [c.id, c.n]), [['natl-US', 19]], 'planes and ships share one marker, and a country with none left over has no marker');
  assert.equal(readBased({air, sea: null}).natl[0].n, 12);
});
