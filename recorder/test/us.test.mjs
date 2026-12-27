import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import * as P from '../us/parse.mjs';
import { countries, namedCountry, placed, portMove, seaOf } from '../us/places.mjs';
import { sheets } from '../us/xlsx.mjs';
import { deployments } from '../us/deployments.mjs';

test('ships are read with their hull numbers, submarines included', () => {
  assert.deepEqual(P.shipsIn('Virginia-class submarine USS Delaware (SSN 791) and USS Delbert D. Black (DDG 119) left; USCGC Harriet Lane (WMEC 903) too'),
    [{ hull: 'SSN-791', name: 'USS Delaware' }, { hull: 'DDG-119', name: 'USS Delbert D. Black' }, { hull: 'WMEC-903', name: 'USCGC Harriet Lane' }]);
  assert.deepEqual(P.shipsIn('The USS Example sailed'), []);
});
test('headlines about a person are held back, headlines about forces are not', () => {
  for (const t of ['Blejski promoted to major general in Fort Huachuca ceremony', 'Army NCO Charts Her Own Path', 'Sgt. Jane Doe earns award', 'Global Strike major shares cancer journey']) assert.equal(P.aboutPerson(t), true, t);
  for (const t of ['USS Mustin Returns to Yokosuka Following 252-Day Patrol', '31st Marine Expeditionary Unit conducts live-fire range', 'Iowa National Guard Soldiers complete leadership course while deployed to Europe', 'U.S. Army Central Command hands over mission']) assert.equal(P.aboutPerson(t), false, t);
});
test('kinds', () => {
  assert.equal(P.kindOf('10th AAMDC welcomes soldiers from CENTCOM deployment'), 'deployment');
  assert.equal(P.kindOf('394th Bomb Squadron reactivates to support B-21 onboarding'), 'basing');
  assert.equal(P.kindOf('Womack Celebrates Graduation'), null);
  assert.equal(P.kindOf('Coast Guard rescues 2 teenagers from disabled vessel in Sandusky Bay'), null);
  assert.equal(P.kindOf('U.S. Forces Disable Non-Compliant Oil Tanker in Gulf of Oman'), 'strike');
});
test('units named in a headline', () => {
  assert.deepEqual(P.unitsIn('603rd Military Police Company, 342nd Military Police Company hold transfer of authority'), ['603rd Military Police Company, 342nd Military Police Company']);
  assert.deepEqual(P.unitsIn('3rd Cavalry Regiment Conducts M777 Live-Fire Exercise'), ['3rd Cavalry Regiment']);
});
const page = (loc) => `<h3 class="the_unit"><a href="/unit/734thRSG">734th Regional Support Group</a> <a href="/search/unit/734thRSG" title="x"></a></h3>
<td>Date Taken:</td>\n<td>12.25.2026</td><td>Location:</td>\n <td>${loc}</td>`;
test('a DVIDS page gives day, place, country and unit, and a changed page fails', () => {
  assert.deepEqual(P.dvidsPage(page('GRAFENWOHR, BAYERN, DE')), { date: '2026-12-25', place: 'GRAFENWOHR, BAYERN', country: 'DE', units: ['734th Regional Support Group'] });
  assert.throws(() => P.dvidsPage('<html>new layout</html>'));
});
test('placing: base, checked town, country fallback, sea, undisclosed', () => {
  const bases = [{ name: 'Camp Humphreys', lat: 36.96, lon: 127.03, country: 'KR' }];
  assert.equal(placed({ place: 'CAMP HUMPHREYS', country: 'KR' }, bases).radiusKm, 5);
  assert.equal(placed({ place: 'PABRADE', country: 'LT' }, [], { lat: 54.98, lon: 25.77, country: 'LT' }).radiusKm, 50);
  assert.equal(placed({ place: 'ANSBACH, BAYERN', country: 'DE' }, [], { lat: 49.3, lon: 10.57, country: null }).lat, 49.3);
  assert.equal(placed({ place: 'PARIS', country: 'DE' }, [], { lat: 33.66, lon: -95.5, country: 'US' }).lat, countries.DE[1]); // Paris, Texas is not in Germany
  assert.equal(placed({ place: 'PARIS', country: 'DE' }, [], { lat: 33.66, lon: -95.5, country: null }).lat, countries.DE[1]);
  const oki = placed({ place: 'KIN BLUE, OKINAWA', country: 'JP' }, []); assert.ok(oki.lat < 27 && oki.radiusKm < 100, 'not the middle of Japan');
  assert.equal(placed({ place: 'TOKYO', country: 'JP' }, []).lat, countries.JP[1]);
  assert.equal(placed({ place: '', country: 'ATLANTIC OCEAN' }, []).precision, 'area');
  assert.equal(seaOf({ place: 'SOUTH CHINA SEA', country: 'AT SEA' }).lat, 13);
  assert.equal(placed({ place: '', country: '(UNDISCLOSED LOCATION)' }, bases).lat, null);
});
test('ship headlines give the port and the direction', () => {
  assert.equal(portMove('USS Mustin Returns to Yokosuka Following 252-Day Patrol').place, 'Yokosuka');
  assert.deepEqual([portMove('USS Mustin Departs Port Klang after Scheduled Port Visit')].map((m) => [m.place, m.move]), [['Port Klang', 'departed']]);
  assert.equal(portMove('USS Example Returns from Guam'), null);
  assert.equal(portMove('USS Boxer Amphibious Ready Group Arrives in Thailand'), null);
});

const head = [['As of September 30, 2026'], ['LOCATION', 'DUTY STATE / COUNTRY', 'ACTIVE DUTY', null, null, 'NATIONAL GUARD / RESERVE', 'APF DOD CIVILIAN'], [null, null, 'ARMY', 'NAVY', 'TOTAL', 'TOTAL', 'TOTAL'], ['UNITED STATES', 'IOWA', 9, 9, 18, 0, 0]];
const abroad = Object.values(countries).slice(0, 110).map((c, i) => [i ? null : 'OVERSEAS', c[0], 2, 1, 3, 1, 0]);
test('troop counts: overseas only, matched to countries, and checked against the stated total', () => {
  const t = P.troops([...head, ...abroad, ['OVERSEAS TOTAL', ' ', 220, 110, 330, 110, 0]], countries);
  assert.equal(t.asOf, '2026-09-30'); assert.equal(t.total, 330); assert.equal(t.countries.length, 110); assert.deepEqual(t.countries[0].services, { ARMY: 2, NAVY: 1 });
  assert.throws(() => P.troops([...head, ...abroad, ['OVERSEAS TOTAL', ' ', 0, 0, 999, 0, 0]], countries), /add up/);
  assert.throws(() => P.troops([['new layout']], countries), /layout/);
});
test('installations leave out closed sites and refuse a short list', () => {
  const f = (i, s) => ({ attributes: { OBJECTID: i, FEATURENAME: 'Site ' + i, SITEREPORTINGCOMPONENT: 'usa', SITEOPERATIONALSTATUS: s, STATENAMECODE: 'tx', ISJOINTBASE: 'no' }, geometry: { x: -98, y: 31 } });
  const r = P.installations({ features: Array.from({ length: 600 }, (_, i) => f(i, i % 2 ? 'act' : 'clsd')) });
  assert.equal(r.length, 300); assert.equal(r[0].state, 'TX');
  assert.throws(() => P.installations({ features: [f(1, 'act')] }));
});
test('xlsx cells', () => {
  const files = { 'xl/sharedStrings.xml': '<sst><si><t>A &amp; B</t></si></sst>', 'xl/worksheets/sheet1.xml': '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>3</v></c></row></sheetData>' };
  const local = [], central = []; let at = 0;
  for (const [n, t] of Object.entries(files)) {
    const d = zlib.deflateRawSync(t), l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    local.push(l, Buffer.from(n), d); central.push(c, Buffer.from(n)); at += 30 + n.length + d.length;
  }
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(2, 10); end.writeUInt32LE(at, 16);
  assert.deepEqual(sheets(Buffer.concat([...local, ...central, end])), [[['A & B', null, 3]]]);
  assert.throws(() => sheets(Buffer.from('Internal Server Error page, not a spreadsheet')));
});
test('a headline naming one country gets its name, never a position', () => {
  assert.deepEqual(namedCountry('USS Boxer Amphibious Ready Group Arrives in Thailand'), { place: 'Thailand', country: 'TH' });
  assert.deepEqual(namedCountry('USS Delaware Visits Scotland for Scheduled Maintenance'), { place: 'Scotland', country: 'GB' });
  assert.deepEqual(namedCountry('Navy Trains With Japan and Australia'), {});
  assert.deepEqual(namedCountry('New Strategy Positions Cyber'), {});
});

test('checked deployments: a later sighting is added and remembered, old ones are marked, then dropped', () => {
  const rec = [{ id: 'a', asOf: '2026-12-01', dvids: ['24th Marine Expeditionary Unit'] }, { id: 'b', asOf: '2026-12-01', endsBy: '2027-01-31', dvids: [] }];
  const seen = {}, at = (d) => Date.parse(d), sight = [{ name: '24TH MARINE EXPEDITIONARY UNIT', latest: { date: '2026-12-20', place: 'Puerto Rico' } }];
  let d = deployments(rec, sight, seen, at('2026-12-26'));
  assert.deepEqual(d.map((x) => [x.lastSeen, x.state, x.later?.place]), [['2026-12-20', 'recent', 'Puerto Rico'], ['2026-12-01', 'recent', undefined]]);
  d = deployments(rec, [], seen, at('2027-02-10')); // the sighting has left units.json, and b's tour is over
  assert.deepEqual(d.map((x) => [x.id, x.lastSeen, x.state]), [['a', '2026-12-20', 'old']]);
  assert.equal(deployments(rec, [], seen, at('2027-05-01')).length, 0);
  deployments([rec[1]], [], seen, at('2026-12-26')); assert.deepEqual(seen, {});
});
