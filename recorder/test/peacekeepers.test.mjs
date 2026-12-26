import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, parse } from '../peacekeepers/missions.mjs';
import { checkStatic } from '../../checks/check.mjs';
const NOW = Date.UTC(2026, 11, 26);
const ids = Object.keys(MISSIONS);
const csv = (rows) => 'mission,month,total,women\n' + rows.map((r) => [...r, 0].join()).join('\n') + '\n';
const month = (m, f = () => 500) => ids.map((id) => [id, m, f(id)]);

test('newest month is used, dated to its last day, with the change over a year', () => {
  const { records } = parse(csv([...month('2025-10', () => 1000), ...month('2026-10', (id) => (id === 'UNIFIL' ? 990 : 700))]), NOW);
  const by = Object.fromEntries(records.map((r) => [r.id, r]));
  assert.equal(records.length, ids.length); assert.equal(by['un-unifil'].asOf, '2026-10-31');
  assert.match(by['un-unifil'].note, /About the same/); assert.match(by['un-unmiss'].note, /700 .* 300 fewer/);
  assert.deepEqual(checkStatic({ 'un-missions.json': records }, NOW).filter((f) => f.level === 'error'), []);
});
test('a mission with no history says nothing about change', () => {
  assert.doesNotMatch(parse(csv(month('2026-10')), NOW).records[0].note, /year/);
});
test('new missions are reported, tiny ones ignored', () => {
  const r = parse(csv([...month('2026-10'), ['UNNEW', '2026-10', 900], ['UNMIK', '2026-10', 7]]), NOW);
  assert.deepEqual(r.unplaced, ['UNNEW']);
});
test('half-written, changed or old files are failures', () => {
  assert.throws(() => parse(csv(month('2026-10').slice(0, 3)), NOW), /only 3/);
  assert.throws(() => parse('a,b\n1,2', NOW), /columns/);
  assert.throws(() => parse(csv(month('2025-10')), NOW), /newest month/);
});
