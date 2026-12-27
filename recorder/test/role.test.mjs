import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addRegistry, describe } from '../lib/airframes.mjs';
import { cleanDays, cleanState } from '../lib/clean.mjs';
import { civilReg, roleOf } from '../lib/role.mjs';
import { pick } from '../feeds/registered.mjs';
import { listed } from '../between.mjs';
import { militaryOwned, toAsk } from '../roster/registry.mjs';

const craft = (name, reg, type, country = 'US', op = '') => ({ name, reg, type, country, op });
const known = (group, op, { reg = '', type = '', cat = '', tags = '' } = {}) => [reg, op, type, '', cat, group, tags];
const role = (hex, meta, k) => { const r = roleOf(hex, meta, k); return r && r.role + (r.maybe ? '?' : ''); };

test('civilian aircraft are not kept, even when the feed calls them military', () => {
  assert.equal(role('ab05f2', craft('N8092H', 'N8092H', 'P28A')), null, 'a flying club trainer');
  assert.equal(role('aaaa07', craft('N7866N', 'N7866N', 'C172'), known('Club', 'USAF')), null);
  assert.equal(role('aaaa07', craft('N7866N', 'N7866N', 'C172'), known('Mil', 'USAF')), null, 'a list that calls a club plane military does not decide');
  assert.equal(role('7824f3', craft('CES2224', 'B-32U3', 'A21N', 'CN')), null, 'an airline flight');
  assert.equal(role('5110d8', craft('ESTLV', 'ES-TLV', 'L39', 'EE'), known('Civ', 'Breitling Team', { cat: 'Aerobatic Teams' })), null);
  assert.equal(role('c07dd7', craft('CGVRA', 'C-GVRA', 'LANC', 'CA'), known('Mil', 'Canadian Warplane Heritage', { cat: 'Historic' })), null);
  assert.equal(role('407000', craft('XYZ1', 'G-VYGL', 'A332', 'GB'), known('Civ', 'AirTanker', { cat: 'Hired Gun', tags: 'Tanker, Air2Air' })), null);
});
test('a private aircraft is never called military for how it flies or what company owns it', () => {
  assert.equal(role('a00001', craft('', 'N1AB', 'GLEX'), known('Civ', 'Some Holding LLC', { cat: 'Bizjets', tags: 'Target Practice' })), null);
  assert.equal(role('a00001', craft('N1AB', 'N1AB', 'GLEX')), null);
  assert.equal(role('e49000', craft('PRSPK', 'PR-SPK', 'AS50', 'BR')), null, 'only the feed says so');
});
test('real military aircraft on civil registrations stay, with the reason where it is not certain', () => {
  assert.equal(role('0d09e7', craft('FAM3527', 'XA-ATM', 'B738', 'MX'), known('Mil', 'Mexican Air Force')), 'military');
  assert.equal(role('a339bd', craft('', 'N307EF', 'D328'), known('Registry', 'US Special Operations Command')), 'military');
  assert.equal(role('a2fad1', craft('', 'N291SR', 'GLEX'), known('Civ', 'L-3 Harris', { cat: 'Oxcart' })), 'military?');
  assert.equal(role('a88e47', craft('LATTE18', 'N650RX', 'GLEX')), 'military?');
  assert.equal(role('020031', craft('CNAOG', 'CN-AOG', 'C130', 'MA')), 'military');
  assert.equal(role('ae145e', craft('', '', '')), 'military', 'an address block of the armed forces');
  assert.equal(role('498430', craft('CF01', '9241', 'SB39', 'CZ')), 'military', 'a military tail number');
});
test('government, police and coast guard aircraft are kept under their own names', () => {
  assert.equal(role('06a001', craft('A7HHK', 'A7-HHK', 'A342', 'QA'), known('Gov', 'Qatar Amiri Flight')), 'government');
  assert.equal(role('ae2684', craft('C6013', '6013', 'H60'), known('Gov', 'United States Coast Guard')), 'coast guard');
  assert.equal(role('48d980', craft('PLF110', '0110', 'B738', 'PL'), known('Gov', 'Polish Air Force')), 'military');
  assert.equal(role('0ac395', craft('PNC0619', 'PNC-0619', 'H60', 'CO')), 'police');
  assert.equal(role('e0b2d8', craft('LQKKX', 'LQ-KKX', 'BE20', 'AR')), 'government');
});
test('the military serial and type name replace the airline registration and type', () => {
  const list = { '0d09e7': ['3527', 'Mexican Air Force', 'Boeing 737NG', 'B738', 'Other Air Forces', 'Mil', ''], ae0001: ['16-5833', 'USAF', 'Boeing C-40A Clipper', 'B737', 'USAF', 'Mil', ''] };
  const a = describe(craft('FAM3527', 'XA-ATM', 'B738', 'MX'), '0d09e7', list);
  assert.deepEqual([a.reg, a.op, a.role], ['3527', 'Mexican Air Force', undefined]);
  assert.equal(describe(craft('', '', 'B737'), 'ae0001', list).model, 'Boeing C-40A Clipper');
  assert.ok(civilReg('XA-ATM') && !civilReg('3527') && !civilReg('B-4080') && !civilReg('61-0293'));
});
test('the registry gives only what a government body owns, and marks flying clubs', () => {
  const head = 'N-NUMBER,MFR MDL CODE,TYPE REGISTRANT,NAME,OTHER NAMES(1),MODE S CODE HEX,';
  const r = militaryOwned([head, '307EF,1,5,U S AIR FORCE SPECIAL OPERATIONS COMMAND,,A339BD,', '8092H,2,5,UNITED STATES AIR FORCE OWNER,HANSCOM AFB AERO CLUB OPERATOR,AB05F2,', '1,1,3,FRIENDS OF THE US ARMY LLC,,A00001,', '2,1,5,CITY OF NAVY,,A00002,'], { 1: 'Dornier 328-100' });
  assert.deepEqual(r, { a339bd: ['N307EF', 'US Special Operations Command', 'Dornier 328-100', 0], ab05f2: ['N8092H', 'USAF', '', 1] });
  const list = addRegistry({ ab05f2: ['N8092H', 'USAF', 'Piper', 'P28A', 'USAF', 'Mil', ''] }, { aircraft: r });
  assert.equal(describe(craft('N8092H', 'N8092H', 'P28A'), 'ab05f2', list), null);
  assert.deepEqual(toAsk(r, { a2fad1: known('Civ', 'x'), a00009: known('Civ', 'y') }, { ae0009: { src: 'list' }, ae0008: { src: 'feed' } }, (h) => h === 'a2fad1'), ['ae0009', 'a339bd', 'a2fad1']);
});
test('aircraft asked for by address: the feed\'s own military ones are left to its list, and old ones are not passed on', () => {
  const r = pick({ now: 1e9, ac: [{ hex: 'ae0001', dbFlags: 1, lat: 1, lon: 2 }, { hex: 'a339bd', lat: 1, lon: 2 }] });
  assert.deepEqual(r.obs.map((o) => [o.id, o.meta.milSource]), [['ac-a339bd', 'list']]);
  const old = { assets: { a: { feed: 'registered', asOf: 900 }, b: { feed: 'adsblol', asOf: 900 }, c: { feed: 'registered', asOf: -9000 } } };
  assert.deepEqual(Object.keys(listed(old, 1000)), ['a']);
});
test('recorded days and the recorder\'s memory are cleaned; ships and military aircraft stay as they were', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-')), put = (f, j) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), JSON.stringify(j)); }, get = (f) => JSON.parse(fs.readFileSync(path.join(dir, f)));
  const club = craft('N8092H', 'N8092H', 'P28A'), jet = craft('RCH1', '06-6160', 'C17');
  put('tracks/2026-12-01/05.json', { v: 1, assets: { 'ac-ab05f2': { ...club, p: [[1, 2, 3], [2, 2, 3]] }, 'ac-ae145e': { ...jet, p: [[1, 2, 3]] }, 'sh-1': { name: 'S', p: [] } } });
  put('events/2026-12-01.json', [{ id: 'x', asset: 'ac-ab05f2' }, { id: 'y', asset: 'ac-ae145e' }]);
  put('state/open/2026-12-01.json', { ab05f2: { t: 1 }, ae145e: { t: 1 } });
  const r = cleanDays(dir, {});
  assert.deepEqual([r.civilian, r.positions, r.days], [['ac-ab05f2'], 2, 1]);
  assert.deepEqual(Object.keys(get('tracks/2026-12-01/05.json').assets), ['ac-ae145e', 'sh-1']);
  assert.deepEqual(get('events/2026-12-01.json').map((e) => e.id), ['y']);
  assert.deepEqual(Object.keys(get('state/open/2026-12-01.json')), ['ae145e']);
  const state = { assets: { 'ac-ab05f2': { meta: club }, 'ac-ae145e': { meta: jet }, 'sh-1': { meta: {} } }, lastSnapshot: { f: { assets: { 'ac-ab05f2': club } } }, losses: [{ asset: 'ac-ab05f2' }] };
  cleanState(state, {});
  assert.deepEqual([Object.keys(state.assets), state.lastSnapshot.f.assets, state.losses], [['ac-ae145e', 'sh-1'], {}, []]);
});
