// Made-up tracks only. None of this is real data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { airSurge, shipConvergence, groupDark, mergeBuildups, addClues, loadHistory, run } from '../detect.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const DAY = 86400, now = 1798300000;
const cuba = { id: 'cuba', name: 'Cuba', attackers: ['US'], target: [21.8, -79.5], nearKm: 700, staging: [{ name: 'Florida', box: [24.3, -87.7, 31.1, -79.8] }] };
const cov = (days, ok = () => 1) => { const c = []; for (let t = now - days * DAY; t <= now; t += 1800) c.push([t, 'adsblol', ok(t), 60]); return c; };
const flyIn = t => [[t - 7200, 47.6, -117.6, 30000], [t, 27.85, -82.5, 1500]];
const fleet = (n, at, type = 'K35R', tag = 'x') => Array.from({ length: n }, (_, i) => [`${tag}${i}`, { type, reg: `${tag}${i}`, p: flyIn(at + i * 60) }]);
// two home tankers go out and come back every day
const home = days => Array.from({ length: 2 }, (_, i) => { const p = []; for (let d = days; d >= 0; d--) p.push([now - d * DAY - 9000, 35, -75, 30000], [now - d * DAY - 1000, 27.85, -82.5, 1500]); return [`home${i}`, { type: 'K35R', p }]; });

test('19 tankers arriving stands out from home-base flying', () => {
  const [r] = airSurge(new Map([...home(50), ...fleet(19, now - 20 * 3600)]), cov(52), cuba, now, 'tanker');
  assert.equal(r.state, 'alert'); assert.equal(r.count, 21); assert.equal(r.normal, 2); assert.equal(r.strength, 'strong'); assert.ok(r.ordinary.length);
});
test('KC-46s filed as B762 are counted', () => assert.equal(airSurge(new Map(fleet(9, now - 5000, 'B762')), cov(52), cuba, now, 'tanker')[0].state, 'alert'));
test('ordinary flying does not alert', () => assert.equal(airSurge(new Map(home(50)), cov(52), cuba, now, 'tanker')[0].state, 'normal'));
test('a small group does not alert', () => assert.equal(airSurge(new Map([...home(50), ...fleet(4, now - 9000)]), cov(52), cuba, now, 'tanker')[0].state, 'normal'));
test('says learning, not alert, while there is no history', () => assert.equal(airSurge(new Map(fleet(19, now - 9000)), cov(4), cuba, now, 'tanker')[0].state, 'learning'));
test('a feed outage gives no verdict', () => assert.equal(airSurge(new Map(fleet(19, now - 9000)), cov(52, t => (now - t < 3 * DAY ? 0 : 1)), cuba, now, 'tanker')[0].state, 'not_enough_data'));
test('old outage days are left out of normal', () => assert.equal(airSurge(new Map(home(50)), cov(52, t => (now - t > 20 * DAY ? 0 : 1)), cuba, now, 'tanker')[0].baselineDays < 20, true));
test('parked aircraft still count as present', () => assert.equal(airSurge(new Map(fleet(19, now - 5 * DAY)), cov(52), cuba, now, 'tanker')[0].present, 19));
test('aircraft that left are not present', () => {
  const f = fleet(1, now - 2 * DAY); f[0][1].p.push([now - DAY, 47.6, -117.6, 0]);
  assert.equal(airSurge(new Map(f), cov(52), cuba, now, 'tanker')[0].present, 0);
});
const d = n => new Date((now - n * DAY) * 1000).toISOString().slice(0, 10);
const ship = (i, o = {}) => ({ name: 'S' + i, kind: 'surface', country: 'US', lat: 23, lon: -78, radiusKm: 50, asOf: d(1), track: [{ lat: 36.9, lon: -76.3, date: d(6) }], ...o });
test('three warships closing alerts, two do not', () => {
  assert.equal(shipConvergence([1, 2, 3].map(i => ship(i)), cuba, now)[0].state, 'alert');
  assert.equal(shipConvergence([1, 2].map(i => ship(i)), cuba, now)[0].state, 'normal');
});
test('support, foreign, stale and vague ships are left out', () => assert.equal(shipConvergence([ship(1), ship(2), ship(3, { kind: 'support' }), ship(4, { country: 'RU' }), ship(5, { asOf: d(30) }), ship(6, { radiusKm: 900 })], cuba, now)[0].count, 2));
const lost = (n, o = {}) => Array.from({ length: n }, (_, i) => ({ id: 'e' + i, asset: 'a' + i, type: 'signal_lost', reading: 'unexplained', t: now - 7200 + i * 60, lat: 24, lon: -80, ...o }));
test('signals lost together must beat what is normal in that area', () => {
  const st = (e, c = cov(52)) => groupDark(e, c, now).map(x => x.state);
  assert.deepEqual(st(lost(5)), ['alert']);
  assert.deepEqual(st(lost(5), cov(4)), ['learning']);
  const daily = Array.from({ length: 30 }, (_, d) => lost(6, { t: now - (d + 1) * DAY - 5000 }).map(x => ({ ...x, id: x.id + 'd' + d }))).flat();
  assert.deepEqual(st([...daily, ...lost(5)]), ['normal']);
  assert.deepEqual(st(lost(5, { reading: 'likely_landed' })), []);
  assert.deepEqual(st(lost(5), cov(52, t => (now - t < 10000 ? 0 : 1))), []);
  assert.deepEqual(st(lost(3)), []);
});
test('an alert joins the hand-checked item, or stands alone marked unreviewed', () => {
  const f = [{ state: 'alert', kind: 'tanker_surge', situation: 'cuba', title: 't', evidence: ['e'], ordinary: ['o'], asOf: '2026-12-26T00:00:00Z', normal: 2 }, { state: 'normal', kind: 'x' }];
  assert.equal(mergeBuildups([{ id: 'buildup-cuba', signals: [] }], f, [cuba])[0].signals.length, 1);
  const [b] = mergeBuildups([], f, [cuba]); assert.equal(b.confidence, 'low'); assert.deepEqual(b.alternatives, ['o']);
});
test('reads the recorder files end to end', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bu-')), w = (f, d) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(d)); };
  const day = t => new Date(t * 1000).toISOString().slice(0, 10), split = {};
  for (const [id, a] of [...home(50), ...fleet(19, now - 20 * 3600)]) for (const p of a.p) (((split[day(p[0])] ??= {})[id] ??= { type: a.type, reg: a.reg, p: [] }).p).push(p);
  for (const [k, v] of Object.entries(split)) w(`tracks/${k}/00.json`, { v: 1, assets: v });
  const cd = {}; for (const c of cov(52)) (cd[day(c[0])] ??= []).push(c); for (const [k, v] of Object.entries(cd)) w(`coverage/${k}.json`, v);
  w('watch.json', { situations: [cuba] });
  const r = run({ data: dir, out: dir, watch: path.join(dir, 'watch.json'), situations: path.join(dir, 'none'), curated: path.join(dir, 'none'), now });
  assert.equal(r.findings.find(f => f.kind === 'tanker_surge').state, 'alert'); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'buildups.json'))).length, 1);
  // archived days count as recorded even with no coverage file
  for (const k of Object.keys(cd)) fs.rmSync(path.join(dir, `coverage/${k}.json`));
  const go = () => run({ data: dir, out: dir, watch: path.join(dir, 'watch.json'), situations: path.join(dir, 'none'), curated: path.join(dir, 'none'), now }).findings.find(f => f.kind === 'tanker_surge').state;
  assert.equal(go(), 'not_enough_data'); w('index.json', { archived: Object.keys(cd) }); assert.equal(go(), 'alert');
  fs.rmSync(dir, { recursive: true });
});
test('clues join only when recent, unusual, sourced and tied to the situation', () => {
  const t = new Date((now - DAY) * 1000).toISOString(), c = { situation: 'cuba', supports: true, kind: 'notam', time: t, value: 3, normal: 0, source: 's', url: 'https://a' };
  const old = new Date((now - 20 * DAY) * 1000).toISOString();
  const [b] = addClues([{ id: 'buildup-cuba', signals: [] }], [c, { ...c, supports: false }, { ...c, time: old }, { ...c, url: 'javascript:1' }, { ...c, situation: 'iran' }], now);
  assert.equal(b.signals.length, 1);
});
const E = await import('../estimate.mjs'), classes = { tanker: /^(K35R|B762)$/, airlift: /^C17$/ };
const known = [{ kinds: ['tanker'], known: 19, caught: 15 }], opt = { classes, known, enough: true, days: 14 };
const florida = { ...cuba, staging: [{ ...cuba.staging[0], home: { tanker: { name: 'MacDill', assigned: 26, regs: ['h1'] } } }] };
const land = [now - 3600, 27.85, -82.5, 0, 0, 0, 'g'], far = [now - 20000, 47.6, -117.6, 30000];
test('a count is corrected for the share our signals miss', () => {
  const f = E.fullNumber(16, 15, 19);
  assert.deepEqual([f.estimate, f.low, f.high].map(Math.round), [20, 18, 25]);
  assert.ok(E.fullNumber(5, 20, 20).low >= 5); assert.equal(E.fullNumber(0, 15, 19).estimate, 0);
});
test('visitors, home aircraft and aircraft passing over are told apart', () => {
  const a = new Map([['v', { type: 'K35R', reg: 'v', country: 'US', p: [far, land] }], ['h', { type: 'K35R', reg: 'h1', p: [far, land] }],
    ['back', { type: 'K35R', reg: 'b', p: [[now - 9 * DAY, 27.85, -82.5, 0, 0, 0, 'g'], far, land] }], ['over', { type: 'K35R', reg: 'o', p: [far, [now - 3600, 27.9, -82.5, 30000, 450]] }],
    ['co', { type: 'B762', reg: 'c', country: 'CO', p: [far, land] }], ['still', { type: 'K35R', reg: 's', p: [land] }]]);
  const r = E.aircraftRows(a, florida, now, opt).find((x) => x.kind === 'tanker');
  assert.deepEqual(r.aircraft, ['v']); assert.deepEqual(r.basedThere.aircraft, ['h1', 'b']); assert.deepEqual(r.unclear, ['s']);
  assert.ok(r.total.low < r.total.estimate && r.total.estimate < r.total.high);
});
test('aircraft that fall silent high over the area are never counted as none there', () => {
  const up = (id, d = 0) => [id, { type: 'B762', reg: id, country: 'US', p: [far, [now - 3600 - d * DAY, 27.9, -82.5, 27000, 410]] }], tankers = (l) => E.aircraftRows(new Map(l), florida, now, opt).find((x) => x.kind === 'tanker');
  const r = tankers([up('a'), up('b'), up('c')]); assert.deepEqual([r.count, r.estimate, r.flying.length], [0, null, 3]); assert.match(r.how, /3 were last heard in flight/);
  assert.equal(tankers([up('a')]).estimate, 0); assert.equal(tankers([up('a', 5), up('b', 5), up('c', 5)]).flying.length, 0);
});
test('one earlier visit does not make an aircraft based here', () => {
  const field = (d) => [now - d * DAY, 47.6, -117.6, 2000], box = (d) => [now - d * DAY, 27.85, -82.5, 0, 0, 0, 'g'];
  const got = (p) => E.aircraftRows(new Map([['x', { type: 'K35R', reg: 'x', p }]]), florida, now, opt).find((r) => r.kind === 'tanker');
  assert.equal(got([field(40), field(35), field(30), box(25), field(20), land]).count, 1);
  assert.equal(got([box(40), box(35), box(30), field(20), land]).basedThere.count, 1);
});
test('a second catch rate can only widen the range', () => {
  const a = E.fullNumber(24, 469, 517), b = E.fullNumber(24, 469, 517, { k: 19, n: 20 });
  assert.equal(a.estimate, b.estimate); assert.ok(b.low <= a.low && b.high > a.high);
});
test('an aircraft whose first record lacks its type takes it from a later one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b-')), put = (d, a) => { fs.mkdirSync(path.join(dir, 'tracks', d), { recursive: true }); fs.writeFileSync(path.join(dir, 'tracks', d, '00.json'), JSON.stringify({ assets: { x: a } })); };
  put(new Date((now - 3 * DAY) * 1000).toISOString().slice(0, 10), { type: '', reg: '', p: [[now - 3 * DAY, 1, 1]] }); put(new Date((now - DAY) * 1000).toISOString().slice(0, 10), { type: 'B762', reg: '23-46117', p: [[now - DAY, 1, 1]] });
  const x = loadHistory(dir, now).assets.get('x'); fs.rmSync(dir, { recursive: true });
  assert.equal(x.type, 'B762'); assert.equal(x.reg, '23-46117'); assert.equal(x.p.length, 2);
});
test('no full number for fighters, or before enough days are recorded', () => {
  const rows = E.aircraftRows(new Map(), florida, now, { ...opt, enough: false });
  assert.ok(rows.every((r) => r.estimate === null && r.how));
  assert.equal(E.aircraftRows(new Map(), florida, now, opt).find((r) => r.kind === 'fighter').estimate, null);
});
test('a hand count stands in only until that day is archived', () => {
  const b = [{ id: 'buildup-cuba', signals: [{ supports: true, asOf: '2026-12-26', hand: { kind: 'tanker', place: 'Florida', aircraft: Array.from({ length: 16 }, (_, i) => 't' + i) } }] }];
  const hand = E.handCounts(b, new Set()), r = E.aircraftRows(new Map(), florida, now, { ...opt, hand }).find((x) => x.kind === 'tanker');
  assert.equal(r.count, 16); assert.equal(r.estimate, 20); assert.equal(E.asSignal(r).supports, true);
  assert.deepEqual(E.handCounts(b, new Set(['2026-12-26'])), []);
});
test('hand-checked evidence shows its age and then drops out', () => {
  const at = (n) => ({ label: 'x', supports: true, asOf: d(n) }), f = (n) => E.ageEvidence([{ id: 'b', signals: [at(n)] }], now);
  assert.equal(f(2)[0].signals[0].label, 'x'); assert.match(f(20)[0].signals[0].label, /days old, not rechecked/); assert.equal(f(70)[0].signals.length, 0);
});
test('ships near the target take a full number only from the estimates file', () => {
  const s = [ship(1)], one = (e) => E.shipRows(s, cuba, now, 10, e).find((r) => r.kind === 'warship');
  assert.equal(one([]).count, 1); assert.equal(one([]).estimate, null);
  assert.equal(one([{ situation: 'cuba', kind: 'warship', estimate: 3, low: 1, high: 6 }]).high, 6);
});

test('confirmed and full ship numbers come from the same file, and weak signal groups stay off the map', () => {
  const r = E.shipRows([ship(1), ship(2), ship(3)], cuba, now, 10, [{ situation: 'cuba', kind: 'warship', confirmed: 1, estimate: 2, low: 1, high: 4 }]).find((x) => x.kind === 'warship');
  assert.deepEqual([r.count, r.reported, r.estimate], [1, 3, 2]);
  const g = (strength) => [{ state: 'alert', kind: 'group_dark', strength, lat: 60, lon: 5, title: 't', evidence: ['e'], ordinary: ['o'], asOf: '2026-12-26T00:00:00Z' }];
  assert.equal(mergeBuildups([], g('moderate'), []).length, 0); assert.equal(mergeBuildups([], g('strong'), []).length, 1);
});
