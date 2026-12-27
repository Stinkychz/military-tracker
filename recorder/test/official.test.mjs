import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../official/parse.mjs';
import * as S from '../official/signals.mjs';
import * as N from '../official/notices.mjs';
import * as US from '../lib/us-airspace.mjs';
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
  const iranOld = link('KICZ_NOTAM_A0016-20_Persian_Gulf_and_Gulf_of_Oman.pdf', 'e'), was = S.fromForeignAirspace(null, P.foreignAirspace(old + iranOld, base), NOW);
  assert.equal(S.fromForeignAirspace(was.next, P.foreignAirspace(old + iranOld, base), NOW + DAY).out.length, 0); // still old on the second run
  assert.throws(() => P.foreignAirspace('<a href="/x">x</a>', base));
});
test('GOV.UK alert levels', () => {
  const page = (s) => P.ukCountry({ public_updated_at: 'x', details: { alert_status: s, change_description: 'c' } });
  assert.equal(page('avoid_all_but_essential_travel_to_whole_country').rank, 3);
  assert.equal(page([]).rank, 0);
  const n = S.fromUk({ Cuba: { rank: 0, updated: 'a' } }, { Cuba: { rank: 3, slug: 'cuba', updated: 'b' } }, NOW);
  assert.equal(n.out[0].supports, true);
});

const row = (n, title, area = 'ZJX/ZMA') => `<tr><td><a href="/adv/adv_otherdis?adv_date=12262026&advn=${n}">${n}</a></td><td>DCC</td><td>12/26/26</td><td>ATCSCC&nbsp;ADVZY&nbsp;${n}&nbsp;DCC&nbsp;12/26/26&nbsp;FCA RQD<BR>NAME: FCA022:${title}<BR>CONSTRAINED AREA: ${area}<BR>VALID: x</td><td>12/26/26 00:20</td></tr>`;
const list = (rows) => `<th>ATCSCC ADVISORIES FOR 2026-12-26</th>${rows}`;
test('FAA advisory list: route, area, time and link are read, and an error page is not a quiet day', () => {
  const [a] = N.advisoryList(list(row(19, 'MIA_AND_SATS_VIA_DEEP_WATER')));
  assert.equal(a.name, 'MIA_AND_SATS_VIA_DEEP_WATER'); assert.equal(a.sent, Date.UTC(2026, 11, 26, 0, 20)); assert.equal(a.url, 'https://www.fly.faa.gov/adv/adv_otherdis?adv_date=12262026&advn=19');
  assert.deepEqual(N.situationsOf(a.area), ['cuba']); assert.deepEqual(N.situationsOf('ZDV'), []);
  assert.throws(() => N.advisoryList('<html>Invalid/Missing Input Data</html>'));
});
test('a reroute stays until its stated end, not until it is a day old', () => {
  const sent = Date.UTC(2026, 11, 26, 0, 20), line = 'NAME: X | CONSTRAINED AREA: ZMA | VALID: FCA ENTRY TIME FROM 260200 TO 270200';
  assert.equal(N.validUntil(line, sent), Date.UTC(2026, 11, 27, 2)); assert.equal(N.validUntil('x', sent), null);
  assert.equal(N.validUntil('VALID: ETD 311100 TO 010200', Date.UTC(2026, 11, 31, 10)), Date.UTC(2027, 0, 1, 2));
  assert.equal(N.inForce({ sent, until: N.validUntil(line, sent) }, sent + DAY + 3600e3), true); assert.equal(N.inForce({ sent, until: N.validUntil(line, sent) }, sent + 2 * DAY), false); assert.equal(N.inForce({ sent, until: null }, sent + DAY + 1), false);
});
test('only special or military operations count as a reason, not weather, crowding or launches', () => {
  const r = (x) => N.advisoryReason(`<PRE>NAME: X\nREMARKS: ${x}\nASSOCIATED RESTRICTIONS: </PRE>`).reason;
  assert.equal(r('INTERNATIONAL ARRIVALS TO MIA AREA. IMPLEMENTED DUE TO \n         SPECIAL OPERATIONS.'), 'special'); assert.equal(r('DUE TO SPECIAL OPS.'), 'special');
  assert.equal(r('IMPL DUE TO ACTIVE SUA.'), 'military'); assert.equal(r('DUE TO THUNDERSTORMS.'), null); assert.throws(() => N.advisoryReason('<html></html>'));
});
test('a visit explains the Miami reroutes; without one they are unusual', () => {
  const rows = [{ name: 'MIA_AND_SATS_VIA_DEEP_WATER', area: 'ZJX/ZMA', reason: 'special', sent: NOW - 3600e3, url: 'https://x' }];
  assert.equal(N.fromAdvisories(rows, true, NOW)[0].supports, false); assert.match(N.fromAdvisories(rows, true, NOW)[0].falseAlarms, /explains/);
  assert.equal(N.fromAdvisories(rows, false, NOW)[0].supports, true);
  assert.equal(N.fromAdvisories([{ ...rows[0], reason: 'military' }], false, NOW)[0].supports, false);
  assert.deepEqual(N.fromAdvisories([{ ...rows[0], sent: NOW - 2 * DAY }], false, NOW), []);
  assert.equal(N.vipIn([{ state: 'FL', type: 'SECURITY' }, { state: 'OH', type: 'VIP' }], 'FL'), false); assert.equal(N.vipIn([{ state: 'FL', type: 'VIP' }], 'FL'), true);
});
const E = '&#034;', Q = '&#039;', pt = (a, b) => `${a}\u00b014${Q}37.000${E}N ${b}\u00b029${Q}44.000${E}W`;
const booking = (o = {}) => ({ type: 'W', airspace_name: '174C', start_time: '12/27/2026 00:30', end_time: '12/27/2026 14:00', CenterID: 'ZMA', min_alt: 50, max_alt: 350, tfr_short: [pt(24, 82), pt(24, 81), pt(23, 81)].join(', '), ...o });
const schedule = (...rows) => { const all = [...rows, ...Array(20).fill({ type: 'R' })]; return JSON.stringify({ total: String(all.length), schedule: all }); };
test('military airspace: booked times, corners and heights; standing bookings and cut-off lists are refused', () => {
  const [a, ...rest] = US.warningAreas(schedule(booking(), booking(), booking({ airspace_name: '386', start_time: '10/30/2026 00:00', end_time: '12/31/2026 23:59' })), NOW);
  assert.equal(rest.length, 0); assert.equal(a.id, 'W-174C'); assert.equal(a.windows.length, 1); assert.equal(a.windows[0].to, '35,000 feet');
  assert.deepEqual(a.polygon[0], [24.2436, -82.4956]); assert.equal(US.hoursBooked(a.windows, NOW, NOW + DAY), 13.5);
  assert.equal(US.hoursBooked([{ start: 0, end: 36e5 }, { start: 18e5, end: 72e5 }], 0, DAY), 2);
  assert.throws(() => US.warningAreas(JSON.stringify({ total: '300', schedule: Array(50).fill({ type: 'R' }) }), NOW)); assert.throws(() => US.warningAreas('{}', NOW));
  const near = N.fromMilitaryAirspace({}, [a], NOW, 'https://x');
  assert.match(near[0].value, /14 hours in the next 24: W-174C/); assert.equal(near[0].supports, false); assert.match(near[1].value, /None/);
});
test('Coast Guard notices: naval ones only, and nothing is new on the first run', () => {
  const f = (id, d, sub = 'Hazards To Navigation') => ({ geometry: { type: 'Polygon', coordinates: [[[-82, 24], [-81, 24], [-81, 23], [-82, 24]]] }, properties: { MSI_UID: id, ATU: 7, STATUS: 'Approved', TYPE: 'Security Zone', SUB_CATEGORY: sub, DESCRIPTION: d, WATERWAY_NAME: 'Key West', CREATE_DATE: NOW, BEGIN_DATE: NOW - DAY, END_DATE: NOW + DAY } });
  const read = (...x) => US.seaNotices(JSON.stringify({ features: x }), NOW);
  const all = read(f(1, 'Shoaling reported'), f(2, 'Closed for Navy warship movements'), f(3, 'x', 'Naval Activity'));
  assert.deepEqual(all.map((n) => n.id), ['uscg-2', 'uscg-3']);
  const first = N.fromSeaNotices(null, all.slice(0, 1), NOW, 'https://x'), second = N.fromSeaNotices(first.next, all, NOW + 3600e3, 'https://x');
  assert.equal(first.out.length, 0); assert.equal(second.out.length, 1); assert.equal(second.out[0].situation, 'cuba'); assert.equal(second.out[0].supports, false);
});
test('airport closures: the whole airport only', () => {
  const x = (code, t) => `<Airport><ARPT>${code}</ARPT><Reason>${t}</Reason><Start>Dec 27 at 01:00 UTC.</Start><Reopen>Dec 28 at 01:00 UTC.</Reopen></Airport>`;
  const c = N.airportClosures(`<AIRPORT_STATUS_INFORMATION>${x('EYW', '!EYW 12/001 EYW AD AP CLSD 2612270100-2612280100')}${x('MIA', '!MIA AD AP CLSD TO NON SKED TRANSIENT GA ACFT')}${x('SJU', '!SJU AD AP CLSD EXC EMERG')}</AIRPORT_STATUS_INFORMATION>`);
  assert.deepEqual(c.map((a) => a.code), ['EYW']); assert.equal(N.fromClosures(c, NOW)[0].situation, 'cuba'); assert.throws(() => N.airportClosures('<html>'));
});
test('EU warnings: active ones, tied to the right conflict, never counted as a warning sign', () => {
  const z = (Nid, name, country, status = 'Active') => ({ Nid, name: `Airspace of ${name}`, country, status, issued_date: '2026-07-08T00:00:00+0300', valid_until_date: '31/01/2027', updated: '' });
  const l = N.euBulletins({ conflict_zones: [z('1', 'Iran', 'Iran'), z('2', 'Mali', 'Mali'), z('3', 'x', 'Kenya', 'Withdrawn'), z('4', 'Libya', 'Libya'), z('5', 'the Persian Gulf', 'Bahrain, Kuwait')] });
  const { out, next } = N.fromEuBulletins(null, l, NOW);
  assert.equal(out.length, 4); assert.equal(out[0].situation, 'iran'); assert.equal(out[1].conflictId, 'sahel'); assert.equal(out[3].label, 'EU warning to airlines: Persian Gulf'); assert.ok(out.every((r) => !r.supports));
  assert.match(N.fromEuBulletins(Object.fromEntries(Object.entries(next).slice(1)), l, NOW).out[0].label, /^New EU/); assert.throws(() => N.euBulletins({}));
});
