import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { attacks, merge, redDays, namedDays } from '../warnings/read.mjs';
import { regionId, REGIONS } from '../warnings/regions.mjs';
import { frequency, forecast, correction, lastUsable, monthList, redTomorrow } from '../warnings/model.mjs';
import { build } from '../warnings/build.mjs';

const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const history = read('../warnings/history.json'), NOW = Date.parse('2026-12-27T12:00:00Z');
const row = (o) => ({ country: 'Ukraine', adm_1: 'Kharkiv oblast', deaths_civilians: '2', date_prec: '1', type_of_violence: '1', dyad_name: 'Government of Russia (Soviet Union) - Government of Ukraine', date_end: '2026-11-03 00:00:00.000', ...o });

test('region names from both sources lead to the right place', () => {
  for (const [n, c, id] of [['Kyiv Special Republican city', 'UA', 'UA-30'], ['Kyivska oblast', 'UA', 'UA-32'], ['Kyiv City', 'UA', 'UA-30'], ['Odessa oblast', 'UA', 'UA-51'], ['Moscow oblast', 'RU', 'RU-MOW'], ['Moskva gorod', 'RU', 'RU-MOS'], ['Krasnodar krai', 'RU', 'RU-KDA'], ['Bashkortostan republic', 'RU', 'RU-BA'], ['Atlantis oblast', 'UA', null], ['Kharkiv oblast', 'RU', null]]) assert.equal(regionId(n, c), id, n);
});
test('only dated attacks of this war that killed civilians count', () => {
  assert.deepEqual(attacks([row(), row({ deaths_civilians: '0' }), row({ date_prec: '4' }), row({ adm_1: '' }), row({ type_of_violence: '3', dyad_name: 'IS - Civilians' }), row({ dyad_name: 'Government of Russia (Soviet Union) - Wagner' })]), [{ id: 'UA-63', month: '2026-11', killed: 2 }]);
});
test('a corrected file replaces its months instead of adding to them', () => {
  const h = { dataTo: '2026-10', regions: { 'UA-63': { '2026-10': [5, 9], '2026-11': [7, 7] } } };
  assert.deepEqual(merge(h, attacks([row(), row()]), '2026-11', '2026-11'), { dataTo: '2026-11', regions: { 'UA-63': { '2026-10': [5, 9], '2026-11': [2, 4] } } });
});
test('chances follow the past, stay between 0 and 1, and recent months weigh more', () => {
  const [often, never, lately, before] = frequency([Array(24).fill(1), Array(24).fill(0), [...Array(18).fill(0), ...Array(6).fill(1)], [...Array(6).fill(1), ...Array(18).fill(0)]], { half: 6, prior: 0.5 });
  assert.ok(often > 0.95 && often < 1 && never > 0 && never < 0.05 && lately > before);
  assert.ok(correction([0.2, 0.2, 0.2, 0.2], [1, 1, 1, 0]) > 0.5); assert.equal(correction([], []), 0);
});
test('a forecast uses nothing that was not known yet', () => {
  const rows = REGIONS.filter((r) => r.country === 'UA').map((r) => monthList('2022-03', '2025-12').map((m) => (history.regions[r.id]?.[m] ? 1 : 0)));
  const a = forecast(rows, 1, { half: 30, prior: 0.5 }), later = rows.map((r) => [...r, 1, 1]);
  assert.deepEqual(forecast(later.map((r) => r.slice(0, 46)), 1, { half: 30, prior: 0.5 }), a);
});
test('months still being filled in are left out, real quiet spells before them are not', () => {
  assert.equal(lastUsable([10, 10, 10, 10, 10, 10, 10, 9, 1, 0, 0]), 8);
  assert.equal(lastUsable([10, 10, 10, 10, 10, 10, 2, 10, 10]), 9);
});
test('red alerts are counted by whole UTC days, across midnight, without yellow ones', () => {
  const line = (o, a, b, l) => `${o},,,oblast,${a}+00:00,${b}+00:00,official,${l},official`;
  const s = redDays(['cut in half', line('Lvivska oblast', '2026-12-01 01:00:00', '2026-12-01 02:00:00', 'yellow'), line('Kharkivska oblast', '2026-12-24 23:30:00', '2026-12-25 01:00:00', 'red'), line('Kharkivska oblast', '2026-12-27 01:00:00', '2026-12-27 02:00:00', 'red')].join('\n'), 4);
  assert.deepEqual(s.regions, { 'UA-63': [0, 1, 1, 0] }); assert.equal(s.enough, true);
  assert.equal(redDays(['x', line('Kharkivska oblast', '2026-12-25 23:30:00', '2026-12-26 01:00:00', 'red')].join('\n'), 28).enough, false);
  assert.ok(redTomorrow(Array(28).fill(1), 0.5) > 0.95 && redTomorrow(Array(28).fill(0), 0.5) < 0.05);
});
test('a region named twice on one day counts once', () => {
  const over = [{ country: 'RU', name: 'Kursk' }], at = (published) => ({ published, over });
  assert.deepEqual(namedDays([at('2026-12-27T05:00:00Z'), at('2026-12-27T09:00:00Z'), at('2026-12-26T05:00:00Z'), at('2026-12-10T05:00:00Z')], NOW), { 'RU|Kursk': 2 });
});
test('every region gets an entry, and an old record gives no estimate instead of a low one', () => {
  const a = build({ history, sirens: null, reports: null, now: NOW });
  assert.equal(a.regions.length, 110); assert.equal(a.record.RU.dataTo, '2026-07');
  assert.ok(a.regions.every((r) => r.p >= 0 && r.p <= 1 && !r.red));
  const old = build({ history, sirens: null, reports: null, now: Date.parse('2027-12-27T12:00:00Z') });
  assert.ok(old.regions.every((r) => r.p === null));
});
test('the page has an outline and advice for every area, and names areas, not sites', () => {
  const places = read('../../data/warnings/places.json'), geo = new Set(read('../../site/geo/areas.json').objects.areas.geometries.map((g) => g.properties.id));
  for (const id of [...REGIONS.map((r) => r.id), ...places.cuba.areas.map((a) => a.id), 'US-FL', 'US-KEYS']) assert.ok(geo.has(id), id);
  for (const a of places.cuba.areas) assert.ok(!('lat' in a) && [1, 2, 3].includes(a.level), a.id);
  for (const c of ['UA', 'RU', 'CU', 'US']) assert.ok(places.advice[c].steps.length >= 3 && places.advice[c].links.every((l) => l.url.startsWith('https://')), c);
});
