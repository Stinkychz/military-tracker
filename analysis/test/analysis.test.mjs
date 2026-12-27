import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fill, RULES } from '../build.mjs';

const dir = new URL('../../data/analysis/', import.meta.url), conflicts = JSON.parse(fs.readFileSync(new URL('../../data/conflicts.json', import.meta.url)));
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')), day = /^\d{4}-\d\d-\d\d$/, https = /^https:\/\//;
const all = files.map((f) => [f, JSON.parse(fs.readFileSync(new URL(f, dir)))]);

for (const [f, a] of all) test(`${f} is complete, and every fact has a source and a date`, () => {
  assert.equal(f, a.conflictId + '.json');
  assert.ok(conflicts.some((c) => c.id === a.conflictId), 'not in conflicts.json');
  assert.match(a.written, day); assert.ok(a.goodForDays >= 1 && a.goodForDays <= 30);
  assert.ok(['low', 'medium', 'high'].includes(a.confidence)); assert.ok(a.confidenceWhy);
  assert.ok(a.bottomLine.length > 80 && a.bottomLine.length < 520, `bottom line is ${a.bottomLine.length} characters`);
  for (const k of ['can', 'cannot', 'missing', 'reactions', 'steps', 'signs', 'other', 'unknown']) assert.ok(a[k]?.length >= 1, k);
  assert.ok(a.forces.length >= 2, 'both sides need forces'); assert.ok(a.steps.length >= 3); assert.ok(a.signs.length >= 4);
  const cited = [...a.forces.flatMap((g) => g.items), ...a.reactions];
  for (const x of [...cited, ...a.signs.filter((s) => !s.rule)]) { assert.match(x.url || '', https, x.name || x.who || x.label); assert.ok(x.source); assert.match(x.asOf || '', day); assert.ok(x.asOf <= a.written, `${x.asOf} is after it was written`); }
  for (const g of a.forces) for (const i of g.items) { assert.ok(i.name && i.text && i.means); if (i.count) assert.ok(RULES[i.count.kind]); }
  assert.equal(a.steps.filter((s) => s.now).length, 1, 'exactly one step is now');
  assert.equal(new Set(a.signs.map((s) => s.id)).size, a.signs.length);
  assert.ok(a.signs.filter((s) => s.rule).length >= 2, 'too few signs that update by themselves');
  for (const s of a.signs) { assert.ok(s.label && s.means); if (s.rule) assert.ok(RULES[s.rule.kind], s.rule.kind); if (s.rule?.match) new RegExp(s.rule.match, 'i'); }
  assert.doesNotMatch(JSON.stringify(a), /—|–\s|\u200b/, 'plain punctuation');
});

const now = Date.parse('2026-12-26T22:00:00Z'), row = (o) => ({ situation: 'cuba', kind: 'tanker', place: 'Florida', count: 16, estimate: 20, low: 18, high: 25, asOf: '2026-12-26T21:00:00Z', ...o });
const d = (o) => ({ checks: { generated: '2026-12-26T21:00:00Z', forces: [row()] }, reports: { lastOk: now / 1000, reports: [{ conflictId: 'x', date: '2026-12-25', text: 'A truce is signed', sources: [{ source: 'S', url: 'https://s.example' }] }] }, ...o });
const r = (rule, data = d(), t = now) => RULES[rule.kind](rule.of && rule.kind === 'force' ? { ...rule, kind: rule.of } : rule, data, t, 'x');
test('counts give the confirmed and the full number', () => {
  const x = r({ kind: 'force', of: 'tanker', situation: 'cuba', atLeast: 20 });
  assert.equal(x.state, 'seen'); assert.match(x.text, /16 tankers confirmed in Florida, about 20 in full \(18 to 25\)/);
});
test('silence from aircraft that seldom broadcast is never read as absence', () => {
  const x = r({ kind: 'force', of: 'bomber', situation: 'cuba' }, d({ checks: { generated: '2026-12-26T21:00:00Z', forces: [row({ kind: 'bomber', count: 0, estimate: null })] } }));
  assert.equal(x.state, 'no data');
});
test('old or missing sources say so', () => {
  assert.equal(r({ kind: 'force', of: 'tanker', situation: 'cuba' }, d(), now + 5 * 864e5).state, 'no data');
  assert.equal(r({ kind: 'report', match: 'truce' }, d({ reports: null })).state, 'no data');
  assert.equal(r({ kind: 'notice', situation: 'cuba' }, {}).state, 'no data');
});
test('news matches are for this conflict only and are called unreviewed', () => {
  assert.match(r({ kind: 'report', match: 'truce' }).text, /not reviewed/);
  assert.equal(RULES.report({ match: 'truce' }, d(), now, 'other').state, 'not seen');
});
const a = { conflictId: 'x', written: '2026-12-26', goodForDays: 5, forces: [], signs: [{ id: 's', label: 'Truce', means: 'm', major: true, rule: { kind: 'report', match: 'truce' } }] };
test('the text goes stale with age, a changed status or a major new sign', () => {
  const quiet = { ...a, signs: [] };
  assert.equal(fill(quiet, d(), now).stale, null);
  assert.match(fill(quiet, d(), now + 7 * 864e5).stale, /written 7 days ago/);
  assert.match(fill(a, d(), now).stale, /major warning sign has appeared since: truce/);
  assert.match(fill(quiet, d({ conflict: { status: 'active', auto: ['status'], asOf: '2026-12-27' } }), now).stale, /status changed/);
});
test('a sign already seen when it was written does not make the text stale', () => assert.equal(fill({ ...a, signs: [{ ...a.signs[0], seen: true }] }, d(), now).stale, null));

test('ready-made signs keep their state, limits and age', () => {
  const s = { id: 'cuba-jets', state: 'not_seen', text: 'None heard.', limits: 'Seldom broadcast.', time: '2026-12-26T21:00:00Z' }, rule = { kind: 'sign', id: 'cuba-jets' };
  assert.deepEqual([r(rule, { signs: [s] }).state, r(rule, { signs: [s] }).limits], ['not seen', 'Seldom broadcast.']);
  assert.equal(r(rule, { signs: [{ ...s, state: 'no_data' }] }).state, 'no data');
  assert.equal(r(rule, { signs: [s] }, now + 5 * 864e5).state, 'no data');
});
