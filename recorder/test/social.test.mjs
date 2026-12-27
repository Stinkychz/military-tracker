import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Gazetteer, Incidents, classify, looksOld, publicView, xLink, xTime } from '../../site/social/social-layer.js';

const gaz = new Gazetteer(JSON.parse(readFileSync(new URL('../../site/social/places.json', import.meta.url))));
const NOW = Date.parse('2026-12-26T20:00:00Z');
let n = 0;
const post = (text, extra = {}) => ({ uri: `at://did:plc:u${++n}/app.bsky.feed.post/${n}`, did: 'u' + n, time: extra.time || NOW, record: { text, createdAt: new Date(extra.created || extra.time || NOW).toISOString(), ...extra.record } });
const read = (t, e) => { const why = {}; return classify(post(t, e), gaz, why) || why.reason; };

test('reads what and where in several languages', () => {
  for (const [text, type, place] of [
    ['Air raid siren in Kyiv, 6th one in the last 13h. Drones over our area', 'siren', 'Kyiv'],
    ['Вибухи у Харкові, чути ППО', 'air-defence', 'Kharkiv'],
    ['Взрывы над Белгородом', 'explosion', 'Belgorod'],
    ['Прильот в Одесі', 'strike', 'Odesa'],
    ['صدای انفجار در شهر غزه شنیده شد', 'explosion', 'Gaza Strip'],
    ['انفجارات في كييف مع انتهاء هدنة', 'explosion', 'Kyiv'],
    ['אזעקות בתל אביב', 'siren', 'Tel Aviv'],
    ['Fuerte explosión en La Habana, se escuchó en toda la ciudad', 'explosion', 'Havana'],
    ['US warship filmed 12 km off Cuba', 'ship', 'Off Cuba'],
    ['Moscow says air defenses shot down 12 drones over Bryansk region', 'air-defence', 'Bryansk'],
    ['10 KC-135 tankers seen landing at MacDill', 'aircraft', 'MacDill AFB, Tampa'],
  ]) { const r = read(text); assert.equal(r.type, type, text); assert.equal(r.place, place, text); }
});
test('leaves out talk, jokes and other meanings', () => {
  for (const t of ['What are the chances that we see attempted drone strikes in Miami if we attack Cuba?', 'Miami is about 250 miles from Cuba. Shahed drones have a range of about 500 miles', '1 hospitalized after propane tank explosion in Socastee', 'Jon Spencer Blues Explosion, live in Kyiv',
    'My brother-in-law cranked an air raid siren to see how loud it gets. Merry Christmas', 'We must strike Cuba before they starve', 'Explosion heard in Houston tonight, loud boom', 'We desperately need a striker who can actually score']) assert.equal(typeof read(t), 'string', t);
});
test('tells first-hand from passed on', () => {
  assert.ok(!read('Just heard two loud explosions over my house in Kharkiv').flags.includes('relayed'));
  assert.ok(read('BREAKING: explosions heard in Kharkiv, according to local media').flags.includes('relayed'));
});
test('spots old material', () => {
  assert.ok(looksOld('Huge explosions in Kharkiv, video from 2022', [], NOW));
  assert.ok(looksOld('Strike on Kyiv', ['https://example.com/2026/11/02/kyiv'], NOW));
  assert.ok(!looksOld('Explosions in Kyiv now, Dec 26 2026', ['https://example.com/2026/12/26/kyiv'], NOW));
  assert.equal(read('Explosions heard in Kyiv', { created: NOW - 9 * 36e5 }), 'late-import');
});
test('the same picture days later counts as old', () => {
  const inc = new Incidents(), pic = { record: { embed: { images: [{ image: { ref: { $link: 'bafyX' } } }] } } };
  inc.add(classify(post('Explosions heard in Kyiv', { ...pic, time: NOW - 4 * 864e5 }), gaz));
  const i = inc.add(classify(post('Explosion in Beirut, huge blast heard', pic), gaz));
  assert.ok(publicView(i).flags.includes('old-footage'));
});
test('copies do not count as extra witnesses', () => {
  const inc = new Incidents(); let i;
  for (const t of ['Explosions were heard in Kyiv, the capital is under attack by ballistic missiles', 'Explosions were heard in Kyiv, the capital is under attack by ballistic missiles!!', '❗ Explosions were heard in Kyiv, the capital is under attack by ballistic missiles #Ukraine']) i = inc.add(classify(post(t), gaz));
  assert.equal(i.authors, 1); assert.equal(publicView(i).confidence, 'single');
  inc.add(classify(post('Just heard two huge explosions in Kyiv, windows shaking'), gaz));
  i = inc.add(classify(post('Air raid siren in Kyiv again, sitting in the corridor'), gaz));
  assert.equal(i.authors, 3); assert.equal(publicView(i).confidence, 'several'); assert.equal(publicView(i).status, 'unverified');
});
test('a deleted post disappears', () => {
  const inc = new Incidents(), p = post('Explosions heard in Kyiv'); inc.add(classify(p, gaz)); inc.remove(p.uri); assert.equal(inc.list().length, 0);
});
test('soldiers in place are widened but still counted; convoys are not widened', () => {
  const a = read('Russian troops spotted in Pokrovsk near the station'), b = read('Long military convoy moving through Kharkiv');
  assert.ok(a.radiusKm >= 50 && a.flags.includes('widened') && a.country === 'UA');
  assert.ok(b.radiusKm <= 20 && !b.flags.includes('widened') && b.place === 'Kharkiv');
});
test('published data holds no text and no username', () => {
  const inc = new Incidents(); inc.add(classify(post('Explosions heard in Kyiv SECRETWORD'), gaz));
  assert.ok(!JSON.stringify(inc.list()).includes('SECRETWORD')); assert.ok(!JSON.stringify(inc.toState()).includes('SECRETWORD'));
});
test('uses coordinates in the text, and is not fooled by a namesake abroad', () => {
  const r = read('Israeli airstrike struck Aramoun near Beirut (33.7660385, 35.4773895)');
  assert.equal(r.radiusKm, 2); assert.equal(r.country, 'LB');
  assert.equal(read('BREAKING: An Israeli airstrike has targeted an apartment in Doha El-Hoss, Mount Lebanon').country, 'LB');
  assert.equal(read('Polish fighter jets intercept Russian aircraft over Baltic Sea').type, 'aircraft');
  assert.equal(read('USS Lexington aircraft carrier spotted off Tokyo, navy photo of 17 September 1936'), 'history');
});
test('distances and digests', () => {
  assert.ok(read('Drone attack on a tanker reported 66 nautical miles northeast of Al Jubail').radiusKm > 60);
  assert.equal(read('MIDNIGHT PULSE 1. Missile strike hits Riyadh 2. Drones over Kyiv 3. Talks'), 'digest');
  assert.equal(typeof read('Ukraine is building a new air defense system active soon called Desna'), 'string');
});
test('X links', () => {
  const u = xLink('see https://twitter.com/a_b/status/2136726206485573719?s=20');
  assert.equal(u, 'https://x.com/a_b/status/2136726206485573719');
  assert.equal(new Date(xTime('https://x.com/jack/status/1212092628029698048')).toISOString().slice(0, 10), '2019-12-31');
  const r = classify({ ...post('Lots of them tonight'), uri: u, submitted: true, placeHint: 'Tampa, Florida' }, gaz);
  assert.equal(r.place, 'Tampa'); assert.equal(r.type, 'other');
  assert.equal(classify(post('Explosions heard in Kyiv https://x.com/abc/status/1212092628029698048'), gaz).flags.includes('old-footage'), true);
  assert.equal(read('انفجار مرفأ بيروت'), 'not-military');
});
test('says when a siren is a drill, and keeps a ship off the coast it was seen from', () => {
  assert.ok(read('Air raid sirens blast in Guantanamo as schoolkids practice ducking under desks').flags.includes('drill'));
  assert.ok(!read('Air raid siren in Kyiv, drones over our area').flags.includes('drill'));
  const ship = "A Navy ship was filmed about 7.5 miles off Cuba's coast on Christmas Eve, a warship spotted while the FAA reroutes some South Florida flights";
  assert.equal(read(ship).place, 'Off Cuba');
  assert.equal(read('US warship filmed about 7 miles off Las Tunas, Cuba').place, 'Las Tunas');
  assert.equal(typeof read('Athens voiced full solidarity with Helsinki after fighter jets shot down a Russian cruise missile'), 'string');
});
test('the panel says who, where and why to doubt it', async () => {
  const { ago, reportNotes, reportTitle } = await import('../../site/social/social-panel.js');
  const i = { type: 'siren', place: 'Kyiv', authors: 7, firsthand: 1, radiusKm: 25, flags: [] };
  assert.equal(reportTitle(i), 'Siren reported, Kyiv');
  assert.deepEqual(reportNotes(i), ['7 separate accounts. 1 seems to have seen or heard it.', 'Placed from the words in the posts, somewhere within about 25 km.']);
  assert.match(reportNotes({ ...i, authors: 1, firsthand: 0, flags: ['drill', 'widened'] }).join(' '), /1 account, passing on news.*wide area.*drill/);
  assert.equal(ago('2026-12-26T19:30:00Z', NOW), '30 min ago');
});
test('names that look like a place, or stand for a government, are not where it happened', () => {
  for (const [text, place] of [
    ['Israeli airstrike on Doha al-Hass area kills a commander, Lebanon says', 'Doha al-Hoss, Aramoun'],
    ['В Карачеве Брянской области произошёл взрыв на заводе', 'Karachev'],
    ['Moscow is moving more missiles. A drone strike hit Kremenchuk this morning', 'Kremenchuk'],
    ['Explosions reported near Russia’s Khanskaya airfield in Krasnodar Krai', 'Khanskaya air base'],
    ['Russian drone attack: the UAV hit in Hrubieszów County of Lublin Voivodeship', 'Hrubieszów'],
    ['Israel killed a commander in an air strike near Beirut, as protests turned violent in Tel Aviv', 'Beirut'],
    ['A drone strike hit a car in the Kyiv district of Kharkiv', 'Kharkiv'],
    ['Росіяни завдали удару по Балаклії', 'Balakliya'], ['Влучання у Кременчуці, є поранені', 'Kremenchuk'],
    ['Air defense activated near Moscow', 'Moscow'], ['A US warship was filmed off Cuba while tankers landed in Florida', 'Off Cuba'],
    ['Ballistic missile attack launched from the Voronezh region hit Kyiv', 'Kyiv'],
  ]) assert.equal(read(text).place, place, text);
  for (const t of ['Vladimir Putin could launch new missile strikes', 'Moscow is stockpiling missiles, Ukraine says', 'Денис та Дмитро витримали 130 днів обстрілів',
    'A sail from the submarine USS Houston arrived at a museum', 'The two clubs discuss the departure of a player in Dubai', 'A 2027 scenario: drones bomb the port of Rotterdam and soldiers are spotted near Narva',
    "I'd expect troops to be spotted at Guantanamo Bay, it is a naval base", 'Iraq Dec 26 2023: US struck three areas after a drone attack on Irbil airport'])
    assert.equal(typeof read(t), 'string', t);
});
test('news passed on for hours stays on one pin, a fresh eyewitness gets a new one', () => {
  const inc = new Incidents(), add = (t, h) => inc.add(classify(post(t, { time: NOW + h * 3600e3 }), gaz));
  add('Three injured in Russian drone strike on Kremenchuk, governor says', 0); add('BREAKING: drone strike on Kremenchuk apartment block', 7);
  assert.equal(inc.open.size, 1);
  add('I just heard two loud explosions over my house in Kremenchuk', 14); assert.equal(inc.open.size, 2);
});
