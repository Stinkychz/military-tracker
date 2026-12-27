// Decides which headlines count, which conflict each belongs to, and which ones tell the same story.
const FORCE = /\b(missiles?|rockets?|air ?strikes?|strikes?|struck|shell(?:s|ed|ing)|bomb(?:s|ed|ing|ings|ers?)?|drones?|troops?|soldiers?|army|armies|navy|naval|warships?|destroyers?|frigates?|carriers?|submarines?|warplanes?|fighter jets?|air ?force|marines|tankers?|military|militants?|rebels?|jihadists?|insurgents?|ceasefire|truce|blockades?|invasions?|invad\w+|offensives?|clash(?:es)?|attack(?:s|ed|ing)?|ambush\w*|raids?|kill(?:s|ed|ing)?|war|troop|weapons?|nuclear|ballistic|air defen[cs]e|coup|gunmen|hostages?|surrender|intercept\w*|deploy\w*|air ?space|evacuat\w*|embass(?:y|ies)|diplomats)\b/i;
const HOUTHI = /\bhouthis?\b|\briyadh\b.*\b(?:missile|drone|attack|strike)|\b(?:missile|drone)\w*\b.*\briyadh\b|\byemen\w*\b|\bsana'?a\b|\btaiz\b|\bhodeidah\b|\bmarib\b/i;
// First match wins, so the narrow ones stand before the wide ones. Names of the parties, the places and the armed groups.
const ABOUT = [
  ['us-boat-strikes', /\b(drug|narco|cartel|trafficking|smuggling)[\w -]*\b(boats?|vessels?)\b|\bboat strikes?\b/i],
  ['yemen-saudi', HOUTHI],
  ['cuba', /\bcubans?\b|\bcuba\b|\bhavana\b|\bguant[aá]namo\b/i],
  ['iran', /\bkata['’]?ib hezbollah\b/i], // an Iraqi militia close to Iran, not the Lebanese group
  ['ukraine', /\bnorth korea\w*\b.*\b(?:ukrain\w*|ky?iv|zelensk\w*)|\b(?:ukrain\w*|ky?iv|zelensk\w*)\b.*\bnorth korea/i],
  ['lebanon', /\bhezbollah\b|\bleban(?:on|ese)\b|\bbeirut\b/i],
  ['gaza', /\bgazan?s?\b|\bhamas\b|\brafah\b|\bkhan younis\b|\bwest bank\b/i],
  ['taiwan', /\btaiwan\w*\b|\btaipei\b/i],
  ['south-china-sea', /\bsouth china sea\b|\bscarborough\b|\bsecond thomas\b|\bspratly\b|\bphilippine (?:navy|coast guard|military)\b.*\bchin|\bchin\w+.*\bphilippine/i],
  ['korea', /\bnorth korea\w*\b|\bpyongyang\b|\bkim jong\b|\bdprk\b/i],
  ['nato-russia', /\b(?:nato|finland|finnish|estonia\w*|latvia\w*|lithuania\w*|poland|polish|baltic|romania\w*)\b.*\b(?:russia\w*|drones?|air ?space)\b|\brussia\w*\b.*\b(?:nato|finland|finnish|estonia\w*|latvia\w*|lithuania\w*|poland|polish|baltic)\b/i],
  ['ukraine', /\bukrain\w*\b|\bky?iv\b|\bkiev\b|\bkharkiv\b|\bodes?sa\b|\bzaporizh\w*\b|\bdonetsk\b|\bpokrovsk\b|\bkherson\b|\bzelensky+\w*\b|\brussian? (?:drones?|missiles?|troops?|forces|army|strikes?|attacks?|refiner\w+)\b|\bkremlin\b|\bcrimea\w*\b/i],
  ['south-sudan', /\bsouth sudan\w*\b|\bjuba\b/i],
  ['sudan', /\bsudan\w*\b|\bkhartoum\b|\bdarfur\b|\brsf\b|\brapid support forces\b|\bel[- ]fasher\b|\bel[- ]obeid\b/i],
  ['iran', /\biran\w*\b|\btehran\b|\bhormuz\b|\birgc\b|\bpersian gulf\b/i],
  ['syria', /\bsyrian?s?\b|\bdamascus\b|\baleppo\b/i],
  ['drc', /\bm23\b|\bdr ?congo\b|\bdrc\b|\bcongol\w+\b|\bcongo\b|\bgoma\b|\buvira\b|\bkivu\b/i],
  ['afghanistan-pakistan', /\b(?:taliban|afghan\w*|kabul)\b.*\bpakistan\w*\b|\bpakistan\w*\b.*\b(?:afghan\w*|kabul)\b/i],
  ['pakistan-insurgencies', /\bbaloch\w*\b|\bkhyber\b|\bttp\b|\bwaziristan\b|\bquetta\b|\bpeshawar\b/i],
  ['myanmar', /\bmyanmar\b|\bburmese\b|\barakan army\b|\brakhine\b|\bkachin\b/i],
  ['lake-chad', /\bboko haram\b|\biswap\b|\bborno\b|\bmaiduguri\b|\blake chad\b|\bchadian? (?:soldiers|army|troops)\b/i],
  ['sahel', /\bburkina\w*\b|\bmali(?:an)?\b|\bbamako\b|\bjnim\b|\bsahel\b|\btuareg\b/i],
  ['somalia', /\bsomali\w*\b|\bal[- ]?shabaa?b\b|\bmogadishu\b/i],
  ['ethiopia', /\bethiopia\w*\b|\btigray\w*\b|\bamhara\b|\bfano\b|\beritrea\w*\b/i],
  ['mozambique', /\bmozambi\w+\b|\bcabo delgado\b/i],
  ['haiti', /\bhaiti\w*\b|\bport-au-prince\b/i],
  ['colombia', /\bcolombia\w*\b.*\b(?:eln|farc|dissidents?|guerrill\w+|rebels?|soldiers?|army|military|bomb\w*|drones?)\b|\b(?:eln|farc)\b/i],
  ['thailand-cambodia', /\bcambodia\w*\b.*\bthai\w*\b|\bthai\w*\b.*\bcambodia\w*\b/i],
];
// Conflict names that also turn up all over ordinary news. "Lebanon" is also a town in several US states.
const PLACE_TOWNS = /\blebanon (?:county|high|valley|police|city|school|man|woman|, (?:pa|tn|ohio|mo|or|in|nh))\b|\b(?:pa|tn|ohio|tennessee|pennsylvania|indiana)\b.*\blebanon\b/i;
// Armed forces news outside the listed conflicts: only words that are hardly ever used for anything else.
const FORCES = /\b(?:warships?|aircraft carriers?|destroyers? (?:uss|hms)|submarines?|fighter jets?|navy|air force|ballistic missiles?|hypersonic|missile (?:test|launch|strike|attack)s?|nuclear (?:weapons?|warheads?|test|submarine)|troops|armed forces|USS [A-Z]\w+|HMS [A-Z]\w+)\b/i;
// Something was done or moved, as opposed to said. A situation's card shows one of these when there is one.
const ACT = /\b(?:strikes?|struck|hits?|shell(?:s|ed|ing)|bomb(?:s|ed|ing|ings)|killed|kills|killing|attack(?:s|ed)|raids?|ambush\w*|clash(?:es)?|intercept\w*|shot down|downs?|downed|crash(?:es|ed)|seiz\w+|captur\w+|invad\w+|launch(?:es|ed)|deploy(?:s|ed)|warships?|tankers?|troops|evacuat\w*|ceasefire|truce)\b/i;
// Said, feared or foretold: such a headline stays in the list but never stands for something that happened.
const SAID = /\b(?:predict\w*|could|may|might|would|hints?|fears?|vows?|vowed|condemns?|condemned|urges?|theory|plans?|rejects?|calls? (?:for|on|to)|accuses?|says? it will|running toward)\b/i;
const NOT_NEWS = /\b(?:football|soccer|basketball|baseball|hockey|cricket|rugby|nfl|nba|ncaa|bowl|wrestling|touchdown|quarterback|coach|playoffs?|season|box office|movie|film|trailer|netflix|video ?game|gaming|recipe|horoscope|obituar\w+|obits?|crossword|lottery|stocks?|shares|earnings|etf|market size|forecast 20\d\d|cagr|wedding|santa|toys?|book review|veterans?|anniversary|museum|heart attack|floods?|flooding|earthquake|mine accidents?|championships?|here[’']s why|marathon|shark|labou?r strike|strike action|union|walkout|falcons|army black knights|navy midshipmen|salvation army|old navy|navy blue|navy federal|psychics?|astrolog\w*|clairvoyants?|nostradamus|prophec(?:y|ies)|theories|yoga|\d+ years (?:after|later|ago)|reunited|journalis\w+|in travel|culture|cuisine|christmas (?:gift|dinner|tree)|on this day|throwback|photos of the|in pictures|quiz)\b/i;
const OPINION = /^(?:why|how|what|who|when|where|is|are|can|could|will|should|does|do|opinion|editorial|letters?|column|commentary|analysis|explainer|explained|podcast|watch|video|live|review|comment|op-ed|icymi|the plot|view|see)\b|\bopinion\b|\bbiggest stories\b|\byear in review\b|\beditorial\b|\?$/i;
// Read widely and answerable for what they print. One of these is enough; anything else needs company.
const KNOWN = /(?:^|\.)(?:reuters\.com|apnews\.com|afp\.com|bbc\.co\.uk|bbc\.com|aljazeera\.com|cnn\.com|nytimes\.com|washingtonpost\.com|wsj\.com|theguardian\.com|npr\.org|pbs\.org|abcnews\.go\.com|abcnews\.com|cbsnews\.com|nbcnews\.com|foxnews\.com|usatoday\.com|politico\.com|politico\.eu|axios\.com|bloomberg\.com|ft\.com|economist\.com|france24\.com|rfi\.fr|dw\.com|euronews\.com|sky\.com|independent\.co\.uk|telegraph\.co\.uk|cbc\.ca|abc\.net\.au|smh\.com\.au|rnz\.co\.nz|nzherald\.co\.nz|straitstimes\.com|channelnewsasia\.com|scmp\.com|japantimes\.co\.jp|nhk\.or\.jp|yna\.co\.kr|koreaherald\.com|koreatimes\.co\.kr|taipeitimes\.com|focustaiwan\.tw|thehindu\.com|hindustantimes\.com|indianexpress\.com|dawn\.com|tribune\.com\.pk|kyivindependent\.com|kyivpost\.com|ukrinform\.net|pravda\.com\.ua|themoscowtimes\.com|meduza\.io|rferl\.org|voanews\.com|timesofisrael\.com|jpost\.com|haaretz\.com|ynetnews\.com|arabnews\.com|aawsat\.com|thenationalnews\.com|gulfnews\.com|middleeasteye\.net|alarabiya\.net|rudaw\.net|iranintl\.com|sudantribune\.com|dabangasudan\.org|allafrica\.com|irrawaddy\.com|miamiherald\.com|defensenews\.com|defenseone\.com|navytimes\.com|militarytimes\.com|armytimes\.com|airforcetimes\.com|marinecorpstimes\.com|military\.com|stripes\.com|twz\.com|usni\.org|breakingdefense\.com|airandspaceforces\.com|navalnews\.com|thedefensepost\.com|gcaptain\.com|maritime-executive\.com|janes\.com|un\.org|reliefweb\.int)$/;
// Run or steered by a government that takes part in one of these conflicts. Kept, because what they claim matters, but marked.
const STATE = /(?:^|\.)(?:rt\.com|tass\.com|sputnik\w*\.\w+|ria\.ru|xinhuanet\.com|news\.cn|globaltimes\.cn|cgtn\.com|chinadaily\.com\.cn|china\.org\.cn|ecns\.cn|presstv\.ir|presstv\.com|irna\.ir|tasnimnews\.com|farsnews\.ir|mehrnews\.com|sana\.sy|kcna\.kp|granma\.cu|prensa-latina\.cu|plenglish\.com|telesurenglish\.net|almanar\.com\.lb|saba\.ye|spa\.gov\.sa|wam\.ae)$/;

// Known for passing on rumors or for opinion written as news.
const NEVER = /(?:^|\.)(?:zerohedge\.com|infowars\.com|naturalnews\.com|thegatewaypundit\.com|freethoughtblogs\.com|globalresearch\.ca|beforeitsnews\.com|townhall\.com)$/;

const ENTITY = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };
const decode = (s) => s.replace(/&#x([\da-f]{1,6});?/gi, (m, h) => char(parseInt(h, 16), m)).replace(/&#(\d{1,7});?/g, (m, d) => char(+d, m)).replace(/&(\w+);/g, (m, n) => ENTITY[n] ?? m);
const char = (n, m) => (n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : m);
/** The headline without the site's own name after it. */
export function clean(title, site = '') {
  let t = decode(decode(title)).replace(/\s+/g, ' ').trim();
  const own = site.replace(/^www\./, '').split('.')[0].replace(/[^a-z\d]/gi, '').toLowerCase();
  const front = /^([^|]{2,30}) \| (.{25,})$/.exec(t); if (front && own && front[1].replace(/[^a-z\d]/gi, '').toLowerCase().includes(own)) t = front[2];
  t = t.replace(/\s*-\s*Xinhua(?:\s*\|.*)?$/i, '');
  for (let i = 0; i < 3; i++) {
    const m = /^(.{25,}?)\s*(?:\s[|–—-]|\|)\s*([^|–—]{2,45})$/.exec(t); if (!m) break;
    const tail = m[2].replace(/[^a-z\d]/gi, '').toLowerCase();
    if (!(own && (tail.includes(own) || own.includes(tail))) && !/\s\|\s*[^|]*$|news|times|post|herald|xinhua|online|\.com/i.test(t.slice(m[1].length))) break;
    t = m[1].trim();
  }
  return t;
}
/** Also asked again about headlines already kept, so a better rule clears out old ones at once. */
export const isNews = (text) => !NOT_NEWS.test(text) && !OPINION.test(text);
export function conflictOf(title) {
  if (PLACE_TOWNS.test(title)) return null;
  return ABOUT.find(([, re]) => re.test(title))?.[0] || null;
}
/** The conflict a headline belongs to, if it is about force at all. */
export const about = (text) => (FORCE.test(text) ? conflictOf(text) : null);
const oldLink = (url, now) => { const m = /\/(20\d\d)[/-]?(\d\d)[/-]?(\d\d)(?=[/-])/.exec(url); const t = m && Date.UTC(+m[1], +m[2] - 1, +m[3]); return !!t && now - t > 3 * 864e5; };

/** One headline worth keeping, or null. The time is when the page went up, if it says so, else when GDELT read it. */
export function headline({ title, site, url, seen, published }) {
  if (!/^https?:\/\/\S+$/.test(url || '') || oldLink(url, seen) || /\/(?:opini?ons?|opinion[^/]*|editorials?|blogs?|commentisfree|op-?eds?|lifestyle|entertainment|travel|sports?)\//i.test(url) || NEVER.test(site)) return null;
  const real = published && published <= seen + 36e5 ? Math.min(published, seen) : null;
  if (real && seen - real > 2 * 864e5) return null; // an old page read again
  const text = clean(title, site); if (text.length < 25 || text.length > 220 || !isNews(text)) return null;
  const c = about(text); if (!c && !FORCES.test(text)) return null;
  return { t: real || seen, ...(real ? {} : { seen: true }), title: text, site: site.replace(/^www\./, '').toLowerCase(), url: url.replace(/^http:/, 'https:'), c };
}

const DULL = new Set('the and for with from after over into amid near says say said that this has have had its his her their are was were will would could new first more than about against during between who what when where while under not but out off all one two three some been being also just back down before since other report reports officials official'.split(' '));
const stem = (w) => w.replace(/(?:'s|’s)$/, '').replace(/(?:ing|ed|es|s)$/, '');
const words = (t) => new Set(t.toLowerCase().split(/[^\p{L}\d'’]+/u).map(stem).filter((w) => w.length > 2 && !DULL.has(w)));
const alike = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / Math.min(a.size, b.size) >= 0.6 && n >= 3; };
const weight = (i) => (KNOWN.test(i.site) ? 2 : STATE.test(i.site) ? 0 : 1);

const FIGHT = /\b(?:air ?strikes?|strikes?|struck|kill(?:s|ed)|shell(?:s|ed|ing)|bomb(?:s|ed|ing|ings)|attack(?:s|ed)|raids?|ambush\w*|clash(?:es)?|shot down)\b/i;
/** Adds the days on which a story told of fighting, and forgets old ones. Headlines last two days here; which days had an attack lasts a month.
    A story whose page gives no time is left out, since its day isn't known. */
export function fightDays(days, stories, now, keep = 30) {
  const out = {}, put = (c, d, v) => { if (now - Date.parse(d) < keep * 864e5 && !out[c]?.[d]) (out[c] ||= {})[d] = v; };
  for (const [c, l] of Object.entries(days || {})) for (const [d, v] of Object.entries(l)) put(c, d, v);
  for (const s of stories) if (s.conflictId && s.act && !s.seen && !s.state && FIGHT.test(s.title) && !/\bcrash/i.test(s.title)) put(s.conflictId, new Date(s.t).toISOString().slice(0, 10), { title: s.title, site: s.site, url: s.url });
  return out;
}
/** One entry per story, newest first. A story counts when a well-known newsroom or at least three sites carry it, or a state outlet, marked as such. */
export function group(items, max = 12) {
  const stories = [];
  for (const i of [...items].sort((a, b) => a.t - b.t)) {
    const w = words(i.title); if (w.size < 3) continue;
    const s = stories.find((q) => q.c === i.c && i.t - q.first < 36 * 3600e3 && q.sets.some((x) => alike(w, x)));
    if (s) { s.all.push(i); if (s.sets.length < 6) s.sets.push(w); } else stories.push({ c: i.c, first: i.t, sets: [w], all: [i] });
  }
  const out = [], count = new Map();
  for (const s of stories) {
    const best = s.all.reduce((a, b) => (weight(b) > weight(a) ? b : a)), sites = new Set(s.all.map((i) => i.site)).size, state = STATE.test(best.site);
    if (weight(best) < 2 && !state && sites < 3) continue;
    out.push({ id: 'news-' + hash(best.url), t: s.first, ...(s.all[0].seen ? { seen: true } : {}), title: best.title, site: best.site, url: best.url, conflictId: s.c, sites, ...(ACT.test(best.title) && !SAID.test(best.title) ? { act: true } : {}), ...(state ? { state: true } : {}) });
  }
  return out.sort((a, b) => b.t - a.t || (a.id < b.id ? -1 : 1)).filter((s) => { const n = (count.get(s.conflictId) || 0) + 1; count.set(s.conflictId, n); return n <= (s.conflictId ? max : 8); });
}
function hash(s) { let h = 0x811c9dc5; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0; return h.toString(36); }
