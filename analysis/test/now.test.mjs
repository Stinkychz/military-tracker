import test from 'node:test';
import assert from 'node:assert/strict';
import { aircraft, counted, heard, latest, pace, remember, standing, strength, warships } from '../now.mjs';

const now = Date.parse('2027-01-20T12:00:00Z'), D = 864e5, ago = (k) => new Date(now - k * D).toISOString().slice(0, 10);
const c = { id: 'x', status: 'war', countries: ['UA', 'RU'], zones: [{ lat: 50, lon: 30, radiusKm: 100 }] };
const hit = (k) => ({ conflictId: 'x', date: ago(k), type: 'strike', text: 'An air strike killed 3 soldiers', title: 'Air strike' });
const base = { events: [], reports: [], since: ago(40), signs: [], rows: [], book: {} };

test('days with attacks are counted once, and compared only when both weeks were collected', () => {
  const p = pace(c, [hit(0), hit(0), hit(2), hit(9)], ago(40), now); assert.equal(p.week, 2); assert.equal(p.before, 1); assert.match(p.text, /2 of the last 7 days, and on 1 of the 7 before/);
  assert.equal(pace(c, [hit(0)], ago(5), now).before, null); assert.doesNotMatch(pace(c, [hit(0)], ago(5), now).text, /before/);
});
test('no reports is never called calm', () => {
  assert.match(pace(c, [], ago(40), now).text, /does not prove it is calm/); assert.match(pace({ ...c, status: 'tension' }, [hit(12)], ago(40), now).text, /weapons fired.*latest was on 8 Jan/);
});
test('the newest event leads, never a future or an old one', () => {
  const e = (title, k, more) => ({ conflictId: 'x', title, date: ago(k), ...more }), l = latest(c, [e('old', 30), e('auto', 1, { auto: true }), e('checked', 1), e('future', -2)], now);
  assert.deepEqual(l.map((x) => x.text), ['checked', 'auto']);
  const own = { ...c, latest: { date: ago(0), text: 'Count for 2027-01-20 was 4. More.' } }; assert.equal(latest(own, [e('checked', 1)], now)[0].text, 'Count for 20 Jan was 4'); assert.equal(latest(own, [e('today', 0)], now)[0].text, 'today');
});
test('a sign changes only when it was read twice, and a source that is down changes nothing', () => {
  const s = (state) => [{ id: 'a', label: 'Bombers move', state }]; let b = remember({}, 'x', s('not seen'), [], now - 3 * D);
  assert.equal(b.signs.x.a.since, undefined); b = remember(b, 'x', s('no data'), [], now - 2 * D); assert.equal(b.signs.x.a.state, 'not seen');
  b = remember(b, 'x', s('seen'), [], now - D); assert.equal(b.signs.x.a.since, ago(1));
  const n = standing(c, { ...base, signs: s('seen'), book: b }, now); assert.equal(n.changes[0].text, 'Warning sign seen: bombers move'); assert.match(n.lead, /1 of 1 warning signs is seen, 1 of them new/);
  assert.equal(standing(c, { ...base, signs: s('seen'), book: b }, now + 20 * D).changes.length, 0, 'an old change is no longer news');
});
test('counts give the full number, and last week only when it really moved', () => {
  const row = { kind: 'tanker', place: 'Florida', count: 19, estimate: 25, low: 22, high: 30, asOf: ago(0) }, past = (k) => ({ 'tanker, Florida': [[ago(8), k]] });
  assert.match(counted([row], past(10), now)[0].text, /About 25 \(22 to 30\), 19 confirmed\. It was about 10 on 12 Jan/); assert.doesNotMatch(counted([row], past(24), now)[0].text, /It was/);
  assert.equal(counted([{ ...row, estimate: null }], {}, now)[0].brief, null); assert.equal(counted([{ ...row, count: 0, estimate: 0 }], {}, now).length, 0);
});
test('aircraft are counted per day near the zones, and a day is read only once', () => {
  let reads = 0; const load = () => { reads++; return [{ 'ac-1': { country: 'US', p: [[0, 50, 30]] }, 'ac-2': { country: 'US', p: [[0, 10, 10]] }, 'sh-1': { p: [[0, 50, 30]] } }]; };
  const h = heard([c], [ago(2), ago(1)], load, {}); assert.deepEqual(h.x.days[0], [ago(2), 1, { US: 1 }]);
  heard([c], [ago(2), ago(1)], load, h); assert.equal(reads, 2);
  heard([{ ...c, zones: [{ lat: 0, lon: 0, radiusKm: 1 }] }], [ago(2), ago(1)], load, h); assert.equal(reads, 4, 'moved zones start again');
});
test('a count says whether it is unusual, and too few heard is not a count', () => {
  const rows = (k, last) => [...Array(20)].map((_, i) => [ago(21 - i), k, { US: k }]).concat([[ago(1), last, { US: last }]]);
  assert.match(aircraft(rows(10, 30), now).text, /30 heard.*more than on most days/); assert.equal(aircraft(rows(1, 1), now).none, true); assert.equal(aircraft(rows(10, 30), now + 9 * D), null, 'an old archive says nothing about now'); assert.equal(aircraft(rows(10, 30).slice(-5), now), null);
});
test('ships count only with a recent place nearby', () => {
  const s = (o) => ({ kind: 'surface', country: 'US', lat: 50, lon: 31, t: ago(2), source: 'S', ...o });
  assert.match(warships(c, [s(), s({ t: ago(40) }), s({ lat: 0 }), s({ radiusKm: 2000 })], now).text, /^1 warship placed/); assert.equal(warships(c, [], now), null);
});
test('missing files leave out their parts and never break the rest', () => {
  const n = standing(c, { events: [], reports: [] }, now); assert.ok(n.lead); assert.deepEqual([n.near, n.strength, n.changes], [[], [], []]); assert.doesNotMatch(n.lead, /undefined|NaN|null/);
  assert.deepEqual(strength(c, { people: { countries: [] } }), []);
});
test('when collection has stopped or signs cannot be read, the page says so', () => {
  const s = (id, state) => ({ id, label: id, state }), lead = (d) => standing(c, { ...base, ...d }, now).lead;
  assert.match(lead({ lastOk: now - 9 * D }), /not been collected since 11 Jan/); assert.doesNotMatch(lead({ lastOk: now - 9 * D }), /No report of/);
  assert.match(lead({ signs: [s('a', 'not seen'), s('b', 'no data')] }), /None of the 2 warning signs is seen, but 1 can't be read/); assert.match(lead({ signs: [s('a', 'no data')] }), /No warning sign can be read/);
  assert.doesNotMatch(lead({ outlook: [{ conflictId: 'x', windowEnds: '2027-01-02', outcomes: [{ label: 'Past', p: 0.9 }] }] }), /Past/);
});
test('the likeliest outcome is named without its death counts', () => {
  const o = { conflictId: 'x', windowEnds: '2027-04-20', outcomes: [{ label: 'It goes on at about this level: 8,598 to 34,390 deaths', p: 0.65 }] };
  assert.match(standing(c, { ...base, outlook: [o] }, now).lead, /Most likely by 20 Apr: it goes on at about this level, 65%\./);
  assert.match(standing(c, { ...base, outlook: [{ ...o, lead: { label: 'Another deadly attack', p: 0.8, ends: '2027-02-19' } }] }, now).lead, /Most likely by 19 Feb: another deadly attack, 80%\./);
});
test('an unusual movement and aircraft that fell silent overhead are in the short read', () => {
  const rows = [{ situation: 'iran', kind: 'tanker', place: 'the Gulf states', count: 0, estimate: null, flying: Array(9).fill('x'), asOf: new Date(now).toISOString() }];
  const n = standing(c, { ...base, rows, findings: [{ title: '11 refueling tankers arrived in the Gulf states in 72 hours', normal: 3 }] }, now);
  assert.match(n.lead, /Unusual: 11 refueling tankers arrived in the Gulf states in 72 hours, against a normal 3\./); assert.match(n.lead, /9 refueling tankers last heard flying over the Gulf states/); assert.match(n.near[0].text, /0 confirmed.*Another 9 were last heard flying/);
});
