import test from 'node:test'; import assert from 'node:assert/strict'; import zlib from 'node:zlib';
import { clean, conflictOf, group, headline, isNews, fightDays } from '../news/sort.mjs';
import { readFile, run, timeOf, unzip } from '../news/collect.mjs';

const NOW = Date.UTC(2026, 11, 27, 7, 30), H = 3600e3;
const h = (title, site = 'reuters.com', t = NOW, n = Math.random()) => headline({ title, site, url: `https://${site}/a${n}`, seen: t, published: null });
const row = (title, site, stamp = '20261227073000', extra = '') => { const c = Array(27).fill(''); c[1] = stamp; c[3] = site; c[4] = `https://${site}/x`; c[26] = `<PAGE_LINKS>q</PAGE_LINKS>${extra}<PAGE_TITLE>${title}</PAGE_TITLE>`; return c.join('\t'); };
const zip = (text, how = 8) => { const body = how ? zlib.deflateRawSync(text) : Buffer.from(text), b = Buffer.alloc(33); b.writeUInt32LE(0x04034b50, 0); b.writeUInt16LE(how, 8); b.writeUInt32LE(body.length, 18); b.writeUInt16LE(3, 26); b.write('a.b', 30); return Buffer.concat([b, body, Buffer.from('PK\x01\x02 the directory that follows')]); };

test('headlines go to the right conflict', () => {
  for (const [title, id] of [
    ['Houthis claim Saudi Arabia struck presidential palace in Sanaa', 'yemen-saudi'], ['Cuba rules out surrender amid US invasion threat', 'cuba'],
    ['Israel strikes Hezbollah commander near Beirut', 'lebanon'], ['South Sudan army fights rebels near Juba', 'south-sudan'], ['Sudan says RSF attacked from Ethiopia', 'sudan'],
    ['Russian drone crashes in Poland after entering airspace', 'nato-russia'], ['Russian missiles hit Kyiv power plant', 'ukraine'], ['US strike on drug boat in Pacific kills two', 'us-boat-strikes'],
    ['Lebanon County police investigate shots fired', null], ['Taliban say Pakistan drones struck Kabul', 'afghanistan-pakistan'],
  ]) assert.equal(conflictOf(title), id, title);
});
test('sport, opinion, old pages and headlines without any force are left out', () => {
  for (const t of ['Navy beats Army in annual football rivalry game', 'Why the US should not strike Cuba, by our columnist', 'Will Israel attack Iran again before new year?', 'Cuba tourism numbers fall for the third year running', 'Dozens killed in floods in Congo as soldiers help', 'Short war']) assert.equal(h(t), null, t);
  assert.equal(h('ICYMI: From the Iran war to new missiles, these are the biggest stories of 2026'), null, 'a roundup');
  assert.equal(headline({ title: 'Israel strikes Hezbollah targets near Beirut', site: 'bbc.com', url: 'https://bbc.com/2025/03/01/x', seen: NOW }), null, 'dated link');
  assert.equal(headline({ title: 'Israel strikes Hezbollah targets near Beirut', site: 'bbc.com', url: 'https://bbc.com/x', seen: NOW, published: NOW - 60 * H }), null, 'published long ago');
  assert.equal(headline({ title: 'Israel strikes Hezbollah targets near Beirut', site: 'bbc.com', url: 'javascript:alert(1)', seen: NOW }), null);
  assert.equal(headline({ title: 'Israel strikes Hezbollah targets near Beirut', site: 'bbc.com', url: 'https://bbc.com/x', seen: NOW, published: NOW + 5 * H }).t, NOW, 'a time in the future is not believed');
});
test('a headline loses the site name and its codes', () => {
  assert.equal(clean('Hezbollah confirms death of commander in Israeli airstrike-Xinhua', 'english.news.cn'), 'Hezbollah confirms death of commander in Israeli airstrike');
  assert.equal(clean('Arab News | Coalition air defenses down Houthi cruise missile', 'arabnews.com'), 'Coalition air defenses down Houthi cruise missile');
  assert.equal(clean('Fire crews called to Royal Navy warship HMS Glasgow – Ghanamma.com', 'ghanamma.com'), 'Fire crews called to Royal Navy warship HMS Glasgow');
  assert.equal(clean('Zelensky condemns those &#x2018;standing on sidelines&#x2019; &amp; more', 'smh.com.au'), 'Zelensky condemns those ‘standing on sidelines’ & more');
  assert.equal(clean('Israel strikes Beirut suburb - at least four people killed', 'bbc.com'), 'Israel strikes Beirut suburb - at least four people killed');
});
test('one story from many sites is one entry; a lone unknown site is not enough; state media are marked', () => {
  const g = group([
    h('Israel strikes Hezbollah commander near Beirut in closest attack', 'krcgtv.com', NOW - 3 * H), h('Israel strikes Hezbollah commander near Beirut', 'bbc.com', NOW - 2 * H), h('Israel strikes senior Hezbollah commander near Beirut', 'wtae.com', NOW - H),
    h('Cuba navy ships leave Havana harbor overnight', 'someblog.net'), h('US Navy warship seized by Cuban fishermen', 'presstv.ir', NOW - 4 * H),
  ]);
  assert.deepEqual(g.map((s) => [s.conflictId, s.site, s.sites, !!s.state, s.t]), [['lebanon', 'bbc.com', 3, false, NOW - 3 * H], ['cuba', 'presstv.ir', 1, true, NOW - 4 * H]]);
});
test('no conflict can fill the list', () => {
  const places = ['Kharkiv', 'Odesa', 'Sumy', 'Dnipro', 'Lviv', 'Poltava', 'Kherson', 'Mykolaiv', 'Chernihiv', 'Zhytomyr', 'Rivne', 'Lutsk', 'Uman', 'Izium', 'Kupiansk'];
  assert.equal(group(places.map((p, i) => h(`Russian missiles strike ${p} number${i} factory${i} district${i}`, 'reuters.com', NOW - i * H))).length, 12);
});
test('zip files are read with and without packing, and anything else is refused', () => {
  for (const how of [0, 8]) assert.equal(unzip(zip('héllo\nworld', how)), 'héllo\nworld');
  assert.throws(() => unzip(Buffer.from('<html>busy</html> and some more text to be long')), /not a zip/);
});
test('rows without a title or cut short are skipped, and a stated time wins', () => {
  const r = readFile([row('Russian missiles hit Kyiv power plant again', 'bbc.com', undefined, '<PAGE_PRECISEPUBTIMESTAMP>20261227051500</PAGE_PRECISEPUBTIMESTAMP>'), 'a\tb', ''].join('\n'));
  assert.deepEqual(r.map((i) => i.t), [timeOf('20261227051500')]);
});
test('a run reads what it has not read, keeps going past a missing file, and an outage keeps the old stories', async () => {
  let asked = [];
  const site = async (u) => { asked.push(u); if (u.endsWith('lastupdate.txt')) return new Response('1 a http://data.gdeltproject.org/gdeltv2/20261227073000.gkg.csv.zip\n'); return u.includes('20261227073000') ? new Response(zip(row('Russian missiles hit Kyiv power plant again', 'bbc.com'))) : new Response('', { status: 404 }); };
  const state = {}, a = await run({ state, now: NOW, fetchImpl: site }); assert.equal(a.items.length, 1); assert.equal(asked.length, 25); assert.equal(a.reviewed, false);
  asked = []; await run({ state, now: NOW, fetchImpl: site }); assert.ok(!asked.some((u) => u.includes('20261227073000.')), 'read once');
  const b = await run({ state, now: NOW + H, fetchImpl: async () => new Response('', { status: 404 }) }); assert.equal(b.items.length, 1); assert.equal(b.lastOk, NOW); assert.equal(b.errors.length, 1);
  assert.equal((await run({ state, now: NOW + 49 * H, fetchImpl: async () => new Response('', { status: 404 }) })).items.length, 0);
});

test('a psychic, a theory or a class in yoga is not news, and words about force are not force', () => {
  for (const t of ['Polish psychic predicts US-Israeli strike on Iran in March 2027', 'Dominican diesel seizure fuels Cuba invasion theories', 'Yoga now part of armed forces in nearly 25 countries: PM Modi', 'Ukrainian Culture in 2026: Art, Theater and Music Amid the War']) assert.equal(isNews(t), false, t);
  const act = (title) => group([{ t: 1, title, site: 'reuters.com', url: 'https://reuters.com/a', c: 'iran' }])[0].act;
  assert.equal(act('Iran vows more missile strikes if talks fail this week'), undefined);
  assert.equal(act('Israeli strikes hit missile depot outside Tehran, army says'), true);
});
test('a militia in Iraq is not Lebanon, North Korean missiles on Kyiv are Ukraine, and a page without a date says so', () => {
  assert.equal(conflictOf('Kataib Hezbollah orders fighters to stand down as mediation goes on'), 'iran');
  assert.equal(conflictOf('Hezbollah to suspend airport blockade'), 'lebanon');
  assert.equal(conflictOf('Zelensky says Russia used North Korean missiles on Kyiv power plant'), 'ukraine');
  assert.equal(conflictOf('North Korea fires ballistic missile toward sea'), 'korea');
  assert.equal(isNews('63 years after USS Thresher disaster, a family is reunited at sea'), false);
  const h = headline({ title: 'Israeli strikes hit missile depot outside Tehran, army says', site: 'reuters.com', url: 'https://reuters.com/a', seen: 1e12, published: null });
  assert.equal(h.seen, true); assert.equal(group([h])[0].seen, true);
});
test('days with fighting outlast the headlines, and talk, state media or an unknown day never make one', () => {
  const now = Date.parse('2026-12-27T12:00Z'), s = (title, o = {}) => ({ conflictId: 'gaza', act: true, t: now - 36e5, title, site: 'x', url: 'https://x', ...o });
  const a = fightDays({}, [s('Israeli strikes in Gaza kill nine')], now); assert.deepEqual(Object.keys(a.gaza), ['2026-12-27']);
  for (const x of [s('Israeli strikes in Gaza kill nine', { seen: true }), s('Israeli strikes in Gaza kill nine', { state: true }), s('Israel deploys troops at Gaza border'), s('Hamas condemns killing', { act: undefined })]) assert.deepEqual(fightDays({}, [x], now), {});
  assert.equal(fightDays(a, [], now + 10 * 864e5).gaza['2026-12-27'].title, 'Israeli strikes in Gaza kill nine'); assert.deepEqual(fightDays(a, [], now + 40 * 864e5), {});
});
