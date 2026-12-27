import test from 'node:test';
import assert from 'node:assert/strict';
import { fromGonavy } from '../shipnews/carriers.mjs';
import { collect } from '../shipnews/collect.mjs';
import { dayIn, readText, shipIndex } from '../shipnews/read.mjs';
import { C5F, hullsIn } from '../estimates/sightings.mjs';
import { placesIn } from '../shipnews/places.mjs';
import { seaArea, sharper, unlisted } from '../roster/ships/place.mjs';

const ship = (country, name, hull, kind = 'surface') => ({ id: `${country}-${hull}`, country, name, hull, kind, status: 'active' });
const UNITS = [ship('US', 'USS George H.W. Bush', 'CVN-77', 'carrier'), ship('US', 'USS Nimitz', 'CVN-68', 'carrier'), ship('US', 'USS Dwight D. Eisenhower', 'CVN-69', 'carrier'), ship('US', 'USS Abraham Lincoln', 'CVN-72', 'carrier'), ship('US', 'USS Ronald Reagan', 'CVN-76', 'carrier'),
  ship('US', 'USS Higgins', 'DDG-76'), ship('US', 'USS Boxer', 'LHD-4', 'amphib'), ship('US', 'USS San Diego', 'LPD-22', 'amphib'), ship('US', 'USS Anchorage', 'LPD-23', 'amphib'), ship('JP', 'JS Harusame', 'DD-102'), ship('GB', 'HMS Medway', 'P223'), ship('FR', 'Languedoc', 'D653'), ship('CN', 'Shandong', '17', 'carrier')];
const index = shipIndex(UNITS), read = (text, published = '2026-12-21', title = '') => readText({ text, title, published, url: 'u', source: 's' }, index).map((x) => `${x.name} ${x.t} ${x.place} ${x.status}`);

test('a ship, a day and a place in one sentence make a report', () => {
  assert.deepEqual(read('Guided-missile destroyer USS Higgins, also returned to Yokosuka, Japan, on December 18 after a 316-day cruise.'), ['USS Higgins 2026-12-18 Yokosuka port']);
  assert.deepEqual(read('USS Anchorage was last underway in the Philippine Sea drilling with Japanese destroyer JS Harusame from December 15 to 17.'), ['USS Anchorage 2026-12-15 Philippine Sea underway']);
  assert.deepEqual(read('The frigate Languedoc arrived in Djibouti on 3 December.'), ['Languedoc 2026-12-03 Djibouti port']);
  assert.deepEqual(read('HMS Medway left Gibraltar on Friday.'), ['HMS Medway 2026-12-18 Gibraltar underway']);
});
test('the weekly carrier roundup is read ship by ship, short names included', () => {
  const t = 'On the East Coast, USS Nimitz and USS Dwight D. Eisenhower are pierside at NS Norfolk. On the West Coast, USS Abraham Lincoln and USS Ronald Reagan are pierside at Naval Base Kitsap-Bremerton in Washington state. USS George H.W. Bush was extended. Bush remains underway in the Arabian Sea.';
  assert.deepEqual(read(t).map((x) => x.replace(' 2026-12-21', '').replace(' (day of the report)', '')), ['USS Nimitz Norfolk, Virginia port', 'USS Dwight D. Eisenhower Norfolk, Virginia port', 'USS Abraham Lincoln Bremerton, Washington port', 'USS Ronald Reagan Bremerton, Washington port', 'USS George H.W. Bush Arabian Sea underway']);
});
test('plans, history, homeports, vague days and other navies’ readers are left alone', () => {
  for (const s of ['USS Higgins will arrive in Yokosuka on December 18.', 'USS Higgins arrived in Yokosuka on December 18, 2019.', 'USS Higgins is homeported in Yokosuka.', 'USS Higgins arrived in Yokosuka last month.', 'USS Higgins arrived in Yokosuka.', 'USS Higgins left Guam and arrived in Yokosuka on December 18.', 'Sailors from USS Higgins ate turkey in Yokosuka on December 18.',
    'President Bush visited San Diego on December 18.', 'USS San Diego conducted flight operations on December 18.', 'The aircraft carrier Shandong returned to Sanya on December 18.']) assert.deepEqual(read(s), [], s);
});
test('a headline stands for the day it came out, unless the text has the real day', () => {
  assert.deepEqual(read('', '2026-12-21', 'USS Higgins returns to Yokosuka following combat deployment'), ['USS Higgins 2026-12-21 Yokosuka (day of the report) port']);
  assert.deepEqual(read('USS Higgins (DDG 76) returned to Yokosuka, Japan, Dec. 18.', '2026-12-21', 'USS Higgins returns to Yokosuka'), ['USS Higgins 2026-12-18 Yokosuka port']);
});
test('days: over the new year, to come, and several at once', () => {
  assert.equal(dayIn('on December 30', '2027-01-02'), '2026-12-30'); assert.equal(dayIn('from Dec 3 and Dec 9', '2026-12-21'), null); assert.equal(dayIn('in port', '2026-12-21'), 'none'); assert.equal(dayIn('next Monday', '2026-12-21'), null);
});
test('Portsmouth in Virginia is not Portsmouth in England', () => {
  assert.equal(placesIn('at Norfolk Naval Shipyard (NNSY) in Portsmouth, Virginia')[0].place, 'Norfolk Naval Shipyard, Virginia'); assert.equal(placesIn('returned to Portsmouth')[0].place, 'Portsmouth'); assert.equal(placesIn('the Strait of Singapore')[0].place, 'Singapore Strait');
});

const PAGE = `<p>Last update on Dec.23, 2026</p><table><tr><td>USS Nimitz (CVN 68)</td><td>Home Port : Norfolk, VA.<br>Deck Logs<br>03Dec2026, departed Norfolk<br>03Dec-09Dec2026,<br>FRS Carrier Qualifications in the Virginia Capes Operating Area<br>10Dec2026, returned to Norfolk<br>-------[ Schedule ]------<br>01Mar2027, departed Norfolk</td><td>Dec.16, 2026</td></tr>
<tr><td>USS George H.W. Bush (CVN 77)</td><td>13Oct-21Dec2026, North Arabian Sea in support of operations</td><td>Dec.23, 2026</td></tr>
<tr><td>USS Gerald R. Ford (CVN 78)</td><td>07Jul-21Dec2026,<br>Planned Incremental Availability (PIA)<br>at Norfolk Naval Shipyard (NNSY) in Portsmouth, Virginia</td><td>Dec.23, 2026</td></tr></table><p>Aircraft Carrier Locations (Retired)</p><p>ex-Kitty Hawk (CV 63)</p><p>01Dec2026, arrived at Bremerton</p>`;
test('the carrier log gives each move its days, and says what "still there" rests on', () => {
  const { updated, sightings } = fromGonavy(PAGE, Date.parse('2026-12-27')), of = (h) => sightings.filter((x) => x.hull === h).map((x) => `${x.t} ${x.place} ${x.status}`);
  assert.equal(updated, '2026-12-23');
  assert.deepEqual(of('CVN-68'), ['2026-12-03 Norfolk underway', '2026-12-03 Virginia Capes, off Virginia underway', '2026-12-09 Virginia Capes, off Virginia underway', '2026-12-10 Norfolk port', '2026-12-23 Norfolk (there since 10 December 2026, no departure listed) port']);
  assert.equal(of('CVN-77').at(-1), '2026-12-21 Arabian Sea underway'); assert.match(of('CVN-78').at(-1), /^2026-12-23 Norfolk Naval Shipyard, Virginia .* maintenance$/);
  assert.equal(sightings.length, 5 + 2 + 3);
});
test('one source failing leaves the others and what was known before', async () => {
  const old = { country: 'US', name: 'USS Nimitz', hull: 'CVN-68', t: '2026-12-01', place: 'Norfolk', lat: 1, lon: 2, radiusKm: 5, status: 'port', source: 'x', url: 'x' }, now = Date.parse('2026-12-27');
  const item = '<rss><item><title>USS Higgins returns to Yokosuka</title><link>https://a/1</link><pubDate>Mon, 21 Dec 2026 12:00:00 GMT</pubDate><description>x</description></item></rss>';
  const st = await collect({ sightings: [old] }, { units: UNITS, now, headlines: [{ t: now, title: 'USS Boxer arrives in Singapore', url: 'h', site: 'a.com' }], get: async (u) => { if (u.includes('twz')) return item; throw new Error('HTTP 500'); } });
  assert.deepEqual(st.sightings.map((x) => x.name), ['USS Boxer', 'USS Higgins', 'USS Nimitz']); assert.equal(st.sources.GONAVY.error, 'HTTP 500'); assert.ok(st.next.TWZ > st.next.GONAVY);
  await collect(st, { units: UNITS, now: now + 60e3, get: () => assert.fail('asked again too soon') });
});

test('a vague newer report does not replace a precise recent one, unless the ship has left', () => {
  const at = (t, lat, lon, radiusKm, status) => ({ checked: false, last: { t, lat, lon, radiusKm, status, how: 'report' } }), vague = at('2026-12-25', 30, -70, 2000, 'underway'), off = at('2026-12-24', 25.5, -79.8, 20, 'underway');
  assert.equal(sharper(vague, [off, vague]), off); assert.equal(sharper(vague, [at('2026-12-24', 36.9, -76.3, 5, 'port')]), null); assert.equal(sharper(vague, [at('2026-12-10', 25.5, -79.8, 20, 'underway')]), null); assert.equal(sharper(vague, [at('2026-12-24', 1, 100, 20, 'underway')]), null); assert.equal(sharper(off, [vague]), null);
});
test('a carrier on trials is followed by its hull number', () => {
  const r = { id: 'us-cvn-79', country: 'US', kind: 'carrier', name: 'Future USS John F. Kennedy', hull: 'CVN-79', type: 'Ford-class' };
  assert.deepEqual(unlisted(UNITS, [r, { ...r, hull: 'CVN-77' }, { ...r, country: 'FR', hull: 'R91' }]).map((u) => [u.id, u.hull]), [['rep-us-cvn-79', 'CVN-79']]);
});
test('a caption that names only the Middle East fleet area still dates the ship, as a wide area', () => { assert.equal(seaArea(C5F).radiusKm, 2000); assert.deepEqual(hullsIn('USS Mason (DDG 87) and DDG-87 with CVN 71'), ['DDG-87', 'CVN-71']); });
