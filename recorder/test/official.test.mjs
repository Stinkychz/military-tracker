import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../official/parse.mjs';
import * as S from '../official/signals.mjs';
const NOW = Date.UTC(2026, 11, 26, 20), DAY = 86400e3;

test('staff departure is read from advisory wording', () => {
  assert.equal(P.staffDeparture('The Department of State ordered non-emergency U.S. government employees and U.S. government employee family members to leave Saudi Arabia.'), 'ordered');
  assert.equal(P.staffDeparture('On May 1, the Department authorized the voluntary departure of non-emergency U.S. government personnel.'), 'authorized');
  assert.equal(P.staffDeparture('The ordered departure of U.S. government employees was lifted on May 1.'), null);
  assert.equal(P.staffDeparture('U.S. government employees must obtain special authorization to travel to rural areas.'), null);
});
test('advisory feed: a short or empty feed is an error, not calm', () => {
  const item = (c, l, t = '') => `<item><title>${c} - Level ${l}: x</title><link>https://travel.state.gov/x</link><pubDate>Fri, 23 Oct 2026</pubDate><description><![CDATA[<p>${t}</p>]]></description></item>`;
  assert.throws(() => P.stateAdvisories(item('Cuba', 2)));
  assert.throws(() => P.rss('<html>maintenance</html>'));
  const a = P.stateAdvisories([...Array(100)].map((_, i) => item('Land' + i, 1)).join('') + item('Cuba', 2));
  assert.equal(a.Cuba.level, 2);
});
test('travel advice counts only when it gets worse, and not on the first reading', () => {
  const a = (level, departure = null) => ({ Cuba: { level, departure, url: 'https://x' } });
  const first = S.fromState(null, a(4, 'ordered'), NOW);
  assert.equal(first.out[0].supports, false);
  const calm = S.fromState(null, a(2), NOW);
  const up = S.fromState(calm.next, a(2, 'ordered'), NOW + DAY);
  assert.equal(up.out[0].supports, true);
  const later = S.fromState(up.next, a(2, 'ordered'), NOW + 2 * DAY);
  assert.equal(later.out[0].supports, true); assert.equal(later.out[0].time, up.out[0].time);
  assert.equal(S.fromState(up.next, a(2), NOW + 2 * DAY).out[0].supports, false);
  assert.equal(S.fromState(later.next, a(2, 'ordered'), NOW + 9 * DAY).out[0].supports, false);
});

const MEMO = (head, ...w) => `${head}\n\n` + w.join('\n\n') + '\n';
const GUN = '251200Z DEC 26\nNAVAREA IV 2050/26(24).\nFLORIDA STRAITS.\n1. HAZARDOUS OPERATIONS, GUNNERY 261200Z\n   TO 271200Z DEC IN AREA BOUND BY\n   24-10.00N 082-30.00W, 24-10.00N 082-00.00W,\n   23-50.00N 082-00.00W.';
const ROCKET = '180350Z DEC 26\nNAVAREA IV 2028/26(GEN).\n1. HAZARDOUS OPERATIONS, ROCKET LAUNCHING\n   IN AREA 24-00.00N 080-00.00W.';
test('ship warnings: place, kind and age', () => {
  const l = P.shipWarnings(MEMO('NAVAREA IV IN FORCE AS OF 251450Z DEC.', GUN, ROCKET), NOW);
  assert.deepEqual(l.warnings.map((w) => w.kind), ['military', 'space']);
  assert.ok(Math.abs(l.warnings[0].points[0][1] + 82.5) < 1e-9);
  assert.throws(() => P.shipWarnings(MEMO('NAVAREA IV IN FORCE AS OF 091440Z DEC 26.', GUN), NOW), /out of date/);
  assert.throws(() => P.shipWarnings('MSI IS CURRENTLY UNDER MAINTENANCE', NOW));
  assert.throws(() => P.shipWarnings('NAVAREA IV IN FORCE AS OF 251450Z DEC 26.', NOW));
});
test('a list dated in December is still read correctly in January', () => {
  const jan = Date.UTC(2027, 0, 1, 12);
  assert.equal(P.shipWarnings(MEMO('NAVAREA IV IN FORCE AS OF 311450Z DEC.', GUN), jan).asOf, Date.UTC(2026, 11, 31, 14, 50));
});
test('counts are called above normal only after two weeks of history', () => {
  const lists = [P.shipWarnings(MEMO('NAVAREA IV IN FORCE AS OF 251450Z DEC 26.', GUN), NOW)], urls = { 'NAVAREA IV': 'https://msi.nga.mil/x' };
  const cuba = (h) => S.fromShipWarnings(h, lists, NOW, urls).find((r) => r.situation === 'cuba');
  assert.equal(cuba({}).supports, false);
  const quiet = Object.fromEntries([...Array(20)].map((_, i) => [new Date(NOW - (i + 1) * DAY).toISOString().slice(0, 10), 0]));
  assert.equal(cuba({ 'ship:cuba': quiet }).supports, true);
  const busy = Object.fromEntries(Object.keys(quiet).map((d) => [d, 2]));
  assert.equal(cuba({ 'ship:cuba': busy }).supports, false);
});
test('a VIP visit cancels a rise in security flight restrictions', () => {
  const row = (id, type) => ({ notam_id: id, type, state: 'FL', description: 'x', mod_date: '12/25/2026 10:00' });
  const quiet = () => ({ 'tfr:cuba': Object.fromEntries([...Array(20)].map((_, i) => [new Date(NOW - (i + 1) * DAY).toISOString().slice(0, 10), 0])) });
  const run = (rows) => S.fromRestrictions(quiet(), P.flightRestrictions(rows), NOW).find((r) => r.situation === 'cuba');
  assert.equal(run([row('6/1', 'SECURITY')]).supports, true);
  assert.equal(run([row('6/1', 'SECURITY'), row('6/2', 'VIP')]).supports, false);
});
test('foreign airspace: new notice numbers only, matched to the right place', () => {
  const link = (h, t) => `<a href="/air_traffic/publications/us_restrictions/${h}">${t}</a>`;
  const old = link('KICZ_ADVISORY_NOTAM_A0050_26_SKED.pdf', 'Colombia') + link('KICZ-NOTAM-A0007-25-Kabul-Pointer.pdf', 'a') + link('KICZ_NOTAM_A0023-26_Mali_Advisory.pdf', 'b') + link('KICZ_NOTAM_A0046-26_Haiti_Prohibition.pdf', 'c') + link('KICZ NOTAM A0022_24 - Sanaa Pointer.pdf', 'd');
  const base = 'https://www.faa.gov/air_traffic/publications/us_restrictions';
  const first = S.fromForeignAirspace(null, P.foreignAirspace(old, base), NOW);
  assert.equal(first.out.length, 0); assert.equal(Object.keys(first.next).length, 5);
  const two = S.fromForeignAirspace(first.next, P.foreignAirspace(old + link('kicz_advisory_notam_a0057_26_oejd.pdf', 'Advisory'), base), NOW + DAY);
  assert.deepEqual(two.out.map((r) => [r.situation, r.supports]), [['iran', true]]);
  assert.throws(() => P.foreignAirspace('<a href="/x">x</a>', base));
});
test('GOV.UK alert levels', () => {
  const page = (s) => P.ukCountry({ public_updated_at: 'x', details: { alert_status: s, change_description: 'c' } });
  assert.equal(page('avoid_all_but_essential_travel_to_whole_country').rank, 3);
  assert.equal(page([]).rank, 0);
  const n = S.fromUk({ Cuba: { rank: 0, updated: 'a' } }, { Cuba: { rank: 3, slug: 'cuba', updated: 'b' } }, NOW);
  assert.equal(n.out[0].supports, true);
});
