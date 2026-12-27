import test from 'node:test'; import assert from 'node:assert/strict';
import {split, count, restOf, countryList, subCountry, chinaNote, systemKind, fleetMatch} from './countries.js'; import {X} from './extra.js';
test('a count is split into states that add up, without empty ones', () => assert.equal(split({confirmed: 5, estimated: 0, stale: 24, never: 1487}), '5 placed recently, 24 placed too long ago, 1,487 never placed'));
test('countries come from every list, warhead holders first, with a minimum worded as one', () => {
  X.forces = [{country: 'KP', total: 60}]; X.accounted = {categories: [{id: 'aircraft', countries: [{country: 'US', known: 13019, minimum: true}, {country: 'XX', known: 1}]}]};
  const l = countryList(); assert.deepEqual(l.map(c => c.code), ['KP', 'US']); assert.equal(subCountry(l[1]), 'at least 13,019 aircraft'); assert.equal(subCountry(l[0]), '60 warheads');
});

test('China says when its two submarine counts disagree', () => {
  const china = {totals: {rows: [{kind: 'Frigates', china: 50}, {kind: 'Nuclear attack submarines', china: 6}]}};
  const fleets = [{country: 'CN', count: 8, status: 'active'}, {country: 'CN', count: 3, status: 'building'}, {country: 'US', count: 9}];
  assert.match(chinaNote({china, subs: {fleets}}), /report counts 6, .* counts 8\./);
  assert.doesNotMatch(chinaNote({china, subs: {fleets: [{country: 'CN', count: 6}]}}), /disagree/);
  assert.doesNotMatch(chinaNote({china}), /disagree/);
});
test('kinds of missile system read as plain words', () => assert.deepEqual(['long-air-defense', 'anti-ship-missile', 'rocket-artillery'].map(systemKind), ['Long-range air defense', 'Anti-ship missiles', 'Rocket artillery']));
test('a total with an upper figure shows the range, and one without a split says what is missing', () => {
  assert.equal(count({known: 69492, high: 72670, minimum: true}), 'at least 69,492–72,670'); assert.equal(count({known: 516}), '516');
  assert.equal(restOf({known: 9, homeKnown: 4, withoutFigure: 65}), '4 with a known home base, no figure for 65 countries'); assert.equal(restOf({confirmed: 5, never: 2}), '5 placed recently, 2 never placed');
});
test('an aircraft type is found however it is written, and a number only matches whole', () => {
  const rows = [{country: 'US', type: 'Lockheed Martin F-35 Lightning II', variant: 'F-35A', count: 400}, {country: 'US', type: 'Lockheed Martin F-35 Lightning II', variant: 'F-35B', count: null}, {country: 'US', type: 'Boeing B-52 Stratofortress', variant: 'B-52H', count: 76}, {country: 'JP', type: 'Lockheed Martin F-35 Lightning II', variant: '', count: 40}];
  for (const q of ['f35', 'F-35', 'f 35', 'lightning']) assert.deepEqual(fleetMatch(q, rows).map(o => [o.country, o.count, o.open]), [['US', 400, true], ['JP', 40, false]], q);
  assert.equal(fleetMatch('b-52', rows)[0].count, 76);
  for (const q of ['f3', 'b', '(', 'zz', '']) assert.deepEqual(fleetMatch(q, rows), [], q);
});
