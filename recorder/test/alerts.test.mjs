import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { load } from '../alerts/check.mjs';
import { findChanges, isNight, newState, release } from '../alerts/rules.mjs';
import { body, plain, title } from '../alerts/format.mjs';
import { ntfy, send } from '../alerts/send.mjs';

const NOW = Date.parse('2026-12-26T20:00:00Z') / 1000, H = 3600; // 13:00 in Phoenix
const odds = (p) => [{ id: 'assess-cuba', title: 'Will it happen?', asOf: '2026-12-26', outcomes: [{ id: 'force', label: 'Force used', p }], history: [{ why: 'Tankers.', url: 'https://example.org/a' }] }];
const ship = (o) => ({ id: 'cvn-1', name: 'USS Test', kind: 'carrier', lat: 36.9, lon: -76.3, radiusKm: 4, place: 'Norfolk', status: 'port', asOf: '2026-12-21', source: 'USNI', url: 'https://news.usni.org/x', ...o });
const conflict = (status, o) => ({ id: 'cuba', name: 'Cuba', status, summary: 'S.', asOf: '2026-12-26', source: 'AP', url: 'https://example.org/c', ...o });
const report = (id, text) => ({ id, date: '2026-12-26', conflictId: 'cuba', text, sources: [{ source: 'Reuters', url: 'https://example.org/r' }] });
const surge = (o) => ({ kind: 'tanker_surge', situation: 'cuba', place: 'Florida', state: 'alert', count: 12, strength: 'moderate', title: '12 refueling tankers arrived in Florida in 72 hours', evidence: ['E.'], ordinary: ['A training exercise'], asOf: '2026-12-26T19:00:00Z', ...o });

test('the first look at any file is silent', () => {
  const s = newState();
  assert.equal(findChanges(s, { assessments: odds(0.7), conflicts: [conflict('war')], ships: [ship()], findings: [surge()], reports: [report('a', 'Jets strike Havana.')], buildups: [{ id: 'buildup-cuba', title: 'T' }] }, NOW).length, 0);
});
test('odds: small steps add up to one alert, and a file that vanishes changes nothing', () => {
  const s = newState(); findChanges(s, { assessments: odds(0.3) }, NOW);
  assert.equal(findChanges(s, { assessments: odds(0.35) }, NOW).length, 0);
  assert.equal(findChanges(s, { assessments: null }, NOW).length, 0);
  const [i] = findChanges(s, { assessments: odds(0.4) }, NOW);
  assert.match(i.title, /30% to 40%/); assert.equal(i.urgent, false); assert.equal(i.label, 'assessment');
  assert.equal(findChanges(s, { assessments: odds(0.7) }, NOW)[0].urgent, true);
});
test('a conflict turning violent is urgent; a bulk addition to the list is not news', () => {
  const s = newState(); findChanges(s, { conflicts: [conflict('tension')] }, NOW);
  assert.equal(findChanges(s, { conflicts: [conflict('active')] }, NOW)[0].urgent, true);
  assert.equal(findChanges(s, { conflicts: [conflict('active'), ...'abc'.split('').map((id) => conflict('war', { id }))] }, NOW).length, 0);
  assert.equal(findChanges(s, { conflicts: [conflict('war', { id: 'new' })] }, NOW).length, 1);
});
test('unreviewed reports alert only for force already used in an area listed as tension', () => {
  const s = newState(), c = [conflict('tension')]; findChanges(s, { conflicts: c, reports: [] }, NOW);
  assert.equal(findChanges(s, { conflicts: c, reports: [report('a', 'The president threatens to strike Cuba.'), report('b', 'Talks continue.')] }, NOW).length, 0);
  const got = findChanges(s, { conflicts: c, reports: [report('d', 'US jets strike a port in Cuba.')] }, NOW);
  assert.equal(got[0].label, 'unreviewed');
  assert.equal(findChanges(s, { conflicts: c, reports: [report('e', 'Missiles hit Cuba.')] }, NOW + H).length, 0);
  assert.equal(findChanges(s, { conflicts: [conflict('active')], reports: [report('f', 'Missiles hit Cuba.')] }, NOW + 90 * H).filter((i) => i.label === 'unreviewed').length, 0);
});
test('a carrier alerts for a real move, not for a correction, a small move or stale news', () => {
  const s = newState(), sea = { lat: 21, lon: -80, radiusKm: 400, place: 'Florida Straits', status: 'deployed' };
  findChanges(s, { ships: [ship()] }, NOW);
  assert.equal(findChanges(s, { ships: [ship(sea)] }, NOW).length, 0);
  const got = findChanges(s, { ships: [ship({ ...sea, asOf: '2026-12-25' })] }, NOW);
  assert.match(got[0].title, /left Norfolk/);
  assert.equal(findChanges(s, { ships: [ship({ ...sea, lat: 24, asOf: '2026-12-26' })] }, NOW).length, 0);
  assert.equal(findChanges(s, { ships: [ship({ ...sea, lat: 40, lon: 10, asOf: '2026-12-26' })] }, NOW + 20 * 24 * H).length, 0);
});
test('a Navy headline about a carrier alerts once, and the checked file does not repeat it', () => {
  const s = newState(), us = (o) => ({ id: 'us-1', title: 'USS Test Departs Norfolk', date: '2026-12-26', move: 'departed', place: 'Norfolk', lat: 36.9, lon: -76.3, radiusKm: 5, ships: [{ hull: 'CVN-1', name: 'USS Test' }], source: 'US Navy', url: 'https://example.org/n', ...o });
  const carrier = (o) => ship({ id: 'us-cvn-1', ...o });
  findChanges(s, { ships: [carrier()], usReports: [us({ id: 'us-0' })] }, NOW);
  const got = findChanges(s, { ships: [carrier()], usReports: [us(), us({ id: 'us-2', ships: [{ hull: 'DDG-1', name: 'USS Other' }] })] }, NOW);
  assert.deepEqual(got.map((i) => i.title), ['USS Test left Norfolk']);
  assert.equal(findChanges(s, { ships: [carrier({ asOf: '2026-12-27', status: 'underway', lat: 36, lon: -74, radiusKm: 200 })], usReports: [us()] }, NOW + H).length, 0);
});
test('carriers are found in any top-level file, and the newest dated copy wins', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alerts-')), put = (f, j) => fs.writeFileSync(path.join(dir, f), JSON.stringify(j));
  put('a-fleet.json', [ship({ asOf: '2026-12-25' }), ship({ id: 'dd', kind: 'destroyer' })]); put('b-old.json', [ship()]); put('index.json', { v: 1 });
  fs.writeFileSync(path.join(dir, 'broken.json'), '{');
  const { data, bad } = load(dir);
  assert.deepEqual(data.ships.map((s) => s.asOf), ['2026-12-25']); assert.equal(bad.length, 1);
  assert.equal(load(path.join(dir, 'missing')).data.ships, null);
});
test('a warning sign alerts when it appears, not on the first look or after a gap; two at once are urgent', () => {
  const s = newState(), sign = (id, state) => ({ id, situation: 'cuba', label: id, state, time: '2026-12-26T19:00:00Z', text: 'T.', limits: 'L.', source: 'S', url: 'https://example.org/s' });
  const look = (t, a, b) => findChanges(s, { signs: [sign('net', a), sign('air', b)] }, t);
  assert.equal(look(NOW, 'seen', 'no_data').length, 0);
  assert.equal(look(NOW + H, 'no_data', 'not_seen').length, 0);
  assert.equal(look(NOW + 2 * H, 'seen', 'not_seen').length, 0);
  assert.equal(look(NOW + 20 * H, 'not_seen', 'not_seen').length, 0);
  const [one] = look(NOW + 60 * H, 'seen', 'not_seen');
  assert.equal(one.urgent, false); assert.equal(one.label, 'pattern'); assert.match(one.what, /L\.$/);
  const two = look(NOW + 61 * H, 'seen', 'seen');
  assert.deepEqual(two.map((i) => [i.title, i.urgent]), [['Warning sign: air', true]]);
});
test('a continuing surge alerts once, again only if it grows by half', () => {
  const s = newState(); findChanges(s, { findings: [surge({ state: 'learning' })] }, NOW);
  assert.equal(findChanges(s, { findings: [surge()] }, NOW).length, 1);
  assert.equal(findChanges(s, { findings: [surge({ count: 14 })] }, NOW + H).length, 0);
  assert.equal(findChanges(s, { findings: [surge({ count: 18 })] }, NOW + 2 * H).length, 1);
  assert.equal(findChanges(s, { findings: [{ ...surge(), kind: 'group_dark' }] }, NOW).length, 0);
});

const item = (topic, urgent = false) => ({ topic, urgent, title: topic + ' changed', what: 'W.', label: 'reported', source: 'S', url: 'https://example.org', asOf: '2026-12-26' });
test('changes on one topic arrive as one alert, then wait six hours', () => {
  const s = newState(), a = release(s, [item('cuba'), item('cuba')], NOW);
  assert.equal(a.length, 1); assert.equal(a[0].items.length, 2); assert.match(a[0].title, /\+1 more/);
  assert.equal(release(s, [item('cuba')], NOW + H).length, 0);
  assert.equal(release(s, [], NOW + 7 * H).length, 1);
});
test('ordinary alerts stop at four a day and overnight; urgent ones do not', () => {
  const s = newState();
  assert.equal(release(s, 'abcdef'.split('').map((t) => item(t)), NOW).length, 4);
  assert.equal(release(s, [item('g', true)], NOW).length, 1);
  const night = NOW + 12 * H, n = newState(); // 01:00 in Phoenix
  assert.ok(isNight(night)); assert.equal(release(n, [item('a')], night).length, 0);
  assert.equal(release(n, [item('b', true)], night).length, 1);
  assert.equal(release(n, [], night + 7 * H).length, 1);
});
test('text from outside cannot mention people, add links or HTML', () => {
  assert.equal(plain('@bob <img src=x> [a](https://evil.example/x) `c` #12'), 'bob img src=x a(  c no. 12'.replace('  ', ' '));
  const b = body({ id: 'x', title: 't', items: [{ ...item('x'), what: '@everyone <!-- x --> hi', url: 'javascript:alert(1)', found: NOW }] }, { mention: 'me' });
  assert.deepEqual(b.match(/@\w+/g), ['@me']); assert.ok(!b.includes('javascript')); assert.equal(b.split('<!--').length, 2);
  assert.ok(title({ title: 'a'.repeat(300) }).length <= 110);
});
test('an alert already posted is not posted again, and old ones are dropped', async () => {
  const posted = [], api = async (m, p, d) => (m === 'GET' ? posted : (posted.push({ ...d, number: 1 }), d));
  const alerts = [{ id: 'x-1', t: NOW, title: 't', items: [{ ...item('x'), found: NOW }] }, { id: 'y-1', t: NOW - 9 * H, title: 't', items: [] }];
  assert.deepEqual((await send({ alerts, now: NOW, api })).sent, ['x-1']);
  assert.deepEqual((await send({ alerts, now: NOW, api })).sent, []);
});
test('the phone gets each alert once; a failed send is tried again without a second issue', async () => {
  const issues = [], got = []; let down = true;
  const api = async (m, p, d) => {
    if (m === 'GET') return issues;
    if (p === '/issues') { const i = { ...d, labels: d.labels.map((name) => ({ name })), number: 7, html_url: 'https://github.com/o/r/issues/7' }; issues.push(i); return i; }
    assert.equal(p, '/issues/7/labels'); issues[0].labels.push(...d.labels.map((name) => ({ name })));
  };
  const post = async (url, o) => { if (down) return { ok: false, status: 429 }; got.push(JSON.parse(o.body)); return { ok: true }; };
  const run = () => send({ alerts: [{ id: 'cuba-1', t: NOW, urgent: true, title: 'T', items: [{ ...item('cuba'), found: NOW }] }], now: NOW, api, push: ntfy('secret-name', post) });
  const first = await run();
  assert.equal(first.failed.length, 1); assert.ok(!first.failed[0].includes('secret-name'));
  down = false; await run(); await run();
  assert.equal(issues.length, 1); assert.equal(got.length, 1);
  assert.equal(got[0].topic, 'secret-name'); assert.equal(got[0].priority, 5); assert.equal(got[0].click, 'https://github.com/o/r/issues/7');
  assert.ok(!JSON.stringify(issues).includes('secret-name'));
});
