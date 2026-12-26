import test from 'node:test';
import assert from 'node:assert/strict';
import { shipWarnings } from '../official/parse.mjs';
import { firingAreas } from '../firing/areas.mjs';
import { aboutShipAttack, dayIn, feedItems, incidents, merge, offset } from '../shipattacks/parse.mjs';
const from = (d, source = 'Test News') => ({ url: 'https://example.org/a', source, published: Date.parse(d + 'T18:00:00Z') });
const one = (s, d = '2026-12-24') => incidents(`<p>${s}</p>`, from(d));

test('a worked-out point matches the coordinates UKMTO published', () => {
  const p = offset(15.8167, 52.2, 103, 135); // warning 238-26: 14-47N 053-37E
  assert.ok(Math.abs(p.lat - 14.783) < 0.35 && Math.abs(p.lon - 53.617) < 0.35, JSON.stringify(p));
  assert.deepEqual(offset(0, 50, 60, 90), { lat: 0, lon: 50.999 });
});
test('distance, direction and place are read from different wordings', () => {
  const [a] = one('A tanker was struck 22 nautical miles north of Oman&#x27;s Sohar port on Thursday, UKMTO said in warning 268-26.');
  assert.deepEqual([a.id, a.date, a.dateExact, a.what, a.warning], ['sr-2026-12-24-sohar-22north', '2026-12-24', true, 'attack', '268-26']);
  assert.equal(one('A vessel was hit 33 nautical miles northeast off the coast of Djibouti.')[0].place, '33 nautical miles northeast of Djibouti');
  assert.equal(one('A small boat approached the tanker about 60 nautical miles (111 kilometers) southwest of Yemen’s southern port city of Aden.')[0].what, 'approach');
  assert.equal(one('A ship was struck 7 NM south-east of Khor Fakkan.')[0].id, 'sr-2026-12-24-khor-fakkan-7southeast');
});
test('text without a hostile act, a ship or a known place gives nothing', () => {
  assert.deepEqual(one('The tanker anchored 10 nautical miles east of Fujairah.'), []);
  assert.deepEqual(one('A drone struck a site 10 nautical miles east of Fujairah.'), []);
  assert.deepEqual(one('A tanker was struck 10 nautical miles east of Atlantis.'), []);
});
test('old events mentioned in a new story are not dated today', () => {
  assert.deepEqual(one('In August a vessel was hit 18 nautical miles east of Khasab.'), []);
  assert.deepEqual(one('A vessel was hit 18 nautical miles east of Khasab on 8 August.'), []);
  assert.equal(one('A tanker was struck on Monday 32 nautical miles southeast of Faw.')[0].date, '2026-12-21');
  assert.equal(dayIn('It was hit on December 30.', Date.parse('2027-01-02')).date, '2026-12-30');
});
test('repeat mentions join one incident, and checked ones are left out', () => {
  const a = one('A tanker was struck 22 nautical miles north of Sohar.', '2026-12-25'), b = incidents('<p>A tanker was hit 22 nm north of Sohar on Thursday.</p>', from('2026-12-25', 'Other News'));
  const m = merge(a, b);
  assert.equal(m.length, 1); assert.equal(m[0].date, '2026-12-24'); assert.equal(m[0].sources.length, 2);
  assert.deepEqual(merge(m, [], [{ date: '2026-12-24', lat: m[0].lat, lon: m[0].lon }]), []);
});
test('RSS and Atom are both read, without tracking tags', () => {
  const rss = '<item><title><![CDATA[Tanker hit off Oman]]></title><link>https://a.org/x?utm_source=rss&#038;utm_medium=rss</link><pubDate>Thu, 24 Dec 2026 13:14:33 +0000</pubDate></item>';
  const atom = '<entry><title>Quiet day</title><link href="https://b.org/y"/><updated>2026-12-24T10:00:00Z</updated></entry>';
  const [x, y] = [...feedItems(rss), ...feedItems(atom)];
  assert.equal(x.url, 'https://a.org/x'); assert.equal(y.url, 'https://b.org/y');
  assert.equal(aboutShipAttack(x), true); assert.equal(aboutShipAttack(y), false);
});
test('a reported sea mine becomes a point', () => {
  const t = 'HYDROPAC IN FORCE AS OF 261450Z DEC 26.\n\n182134Z JUN 26\nHYDROPAC 1772/26.\nSTRAIT OF HORMUZ.\nOMAN.\n1. MINE REPORTED IN 26-24.58N 056-20.67E.\n2. CANCEL HYDROPAC 1586/26.\n';
  const now = Date.UTC(2026, 11, 26, 20), [m] = firingAreas([shipWarnings(t, now)], now, { HYDROPAC: 'https://msi.nga.mil/x' });
  assert.equal(m.kind, 'mine'); assert.deepEqual(m.shapes, [{ centre: [26.4097, 56.3445], radiusKm: null }]);
});
