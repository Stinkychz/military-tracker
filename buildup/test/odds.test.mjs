import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assess, stateAt, record, checklist, liveMoves } from '../odds.mjs';
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const m = read('../method.json'), cuba = read('../situations.json')[0], at = (d) => Date.parse(d) / 1000;
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.002, `${a} is not ${b}`);
const tankers = (estimate, low = estimate, high = estimate) => [{ situation: 'cuba', kind: 'tanker', count: 16, estimate, low, high }];
const sit = (evidence, lastForce = { date: '1990-01-31', text: 't', source: 's', url: 'https://a' }) => ({ id: 'x', situation: 'cuba', evidence, lastForce });
const ev = (signal, date, o = {}) => ({ signal, date, text: signal, source: 's', url: 'https://a', ...o });

test('gives the same numbers as the history test code', () => {
  const s = stateAt(cuba, m, at('2026-12-26'));
  near(record(s, m), 0.278); near(checklist(s, m), 0.332);
  near(record({ ...s, threats: 0 }, m), 0.135); near(record({ ...s, threats: 2 }, m), 0.396); near(record({ ...s, threats: 0, moves: 0 }, m), 0.051);
});
test("today's Cuba estimate, its range and how it got there", () => {
  const a = assess(cuba, m, at('2026-12-26T22:00:00Z'), tankers(20, 18, 25));
  assert.equal(a.outcomes[0].p, 0.3); assert.deepEqual([a.range.low, a.range.high], [0.15, 0.45]);
  assert.equal(a.outcomes[0].p + a.outcomes[1].p, 1); assert.equal(a.history.at(-1).p.force, 0.3); assert.ok(a.history.length > 1);
  assert.ok(a.ifs.find((i) => /ultimatum/.test(i.label)).p > 0.3); assert.ok(a.ifs.find((i) => /rules out/.test(i.label)).p < 0.3);
  for (const b of a.because) assert.match(b.url, /^https:/);
});
test('old evidence drops out by itself', () => {
  const p = (d) => assess(cuba, m, at(d)).outcomes[0].p;
  assert.ok(p('2027-02-20') >= 0.3); assert.ok(p('2027-03-15') < 0.15);
});
test('a repeat within a year of the last use of force is far likelier', () => {
  const p = (d) => assess(sit([ev('threat', '2026-12-20')], { date: d, text: 't', source: 's', url: 'https://a' }), m, at('2026-12-26')).outcomes[0].p;
  assert.ok(p('2026-11-01') > p('1990-01-31') + 0.2);
});
test('an ultimatum is one threat, and several threats in a day are one', () => {
  const s = stateAt(sit([ev('deadline', '2026-12-20'), ev('threat', '2026-12-20'), ev('threat', '2026-12-21')]), m, at('2026-12-26'));
  assert.equal(s.threats, 2); assert.equal(s.signals.deadline, 1);
});
test('counted forces use the full number, and a doubtful full number widens the range', () => {
  assert.deepEqual(liveMoves(tankers(12), 'cuba', m), ['air']); assert.deepEqual(liveMoves(tankers(9), 'cuba', m), []);
  assert.deepEqual(liveMoves([{ situation: 'cuba', kind: 'carrier', count: 1, estimate: null }, { situation: 'cuba', kind: 'amphib', count: 1, estimate: null }], 'cuba', m), ['naval']);
  assert.deepEqual(liveMoves([{ situation: 'cuba', kind: 'bomber', count: 0, estimate: null }], 'cuba', m), []);
  const maybe = ['carrier', 'amphib'].map((kind) => ({ situation: 'cuba', kind, count: 0, estimate: 0, low: 0, high: 1 }));
  assert.deepEqual(liveMoves(maybe, 'cuba', m, 'high'), []);
  const a = assess(sit([ev('threat', '2026-12-20')]), m, at('2026-12-26'), tankers(9, 7, 14)); assert.ok(a.range.high > a.outcomes[0].p);
});
test('an unknown signal is an error, not a silent zero', () => assert.throws(() => stateAt(sit([ev('airr', '2026-12-20')]), m, at('2026-12-26'))));
test('old evidence is marked and never narrows the range', () => {
  const sits = JSON.parse(fs.readFileSync(new URL('../situations.json', import.meta.url))), m = JSON.parse(fs.readFileSync(new URL('../method.json', import.meta.url))), sit = sits.find((s) => s.situation === 'cuba');
  const at = (d) => assess(sit, m, Date.parse(d + 'T00:00:00Z') / 1000), width = (a) => a.range.high - a.range.low, fresh = at('2026-12-28');
  assert.equal(fresh.stale, false); for (const d of ['2027-01-27', '2027-02-25', '2027-06-01']) { const a = at(d); assert.equal(a.stale, true); assert.match(a.staleNote, /^Not updated/); assert.ok(width(a) >= width(fresh) - 1e-9, `${d} ${a.range.low}-${a.range.high}`); }
});
