// Reads units out of the lists inside articles ("this army has these brigades"), for countries where most units have no article of their own.
// No network here, so all of it can be tested.
import { infobox, words } from './parse.mjs';

const zh = (page, partOf) => ({ lang: 'zh', page, country: 'CN', branch: "People's Liberation Army Ground Force", partOf, spread: 150 });
const ru = (page, x = {}) => ({ lang: 'en', page, country: 'RU', branch: 'Russian Armed Forces', in: /^component units$/i, out: /air force|aerospace|^naval forces$|unmanned|ceremonial|gabtu|soviet/i, spread: 300, ...x });
const HAN = ['七十一', '七十二', '七十三', '七十四', '七十五', '七十六', '七十七', '七十八', '七十九', '八十', '八十一', '八十二', '八十三'];
/** Which lists to read. `in` and `out` pick headings; `spread` is how far from its parent's home a unit without a known home may be, in km. */
export const ROSTERS = [
  { lang: 'en', page: "People's Liberation Army Ground Force", country: 'CN', branch: "People's Liberation Army Ground Force", in: /theater command ground force|subordinate military districts/i, spread: 150, comma: true },
  ...HAN.map((n, i) => zh(`中国人民解放军陆军第${n}集团军`, `${ordinal(71 + i)} Group Army`)),
  { ...zh('中国人民解放军海军陆战队', "People's Liberation Army Navy Marine Corps"), branch: "People's Liberation Army Navy Marine Corps", spread: 600 },
  { lang: 'en', page: 'Xinjiang Military District', country: 'CN', branch: "People's Liberation Army Ground Force", in: /current military units/i, partOf: 'Xinjiang Military District', area: ['Xinjiang', 41.5, 85, 900] },
  { lang: 'en', page: 'Tibet Military District', country: 'CN', branch: "People's Liberation Army Ground Force", in: /subordinate units/i, partOf: 'Tibet Military District', area: ['Tibet', 30.5, 91, 700] },
  { lang: 'en', page: "People's Liberation Army Air Force Airborne Corps", country: 'CN', branch: 'Airborne Corps', in: /post-2017/i, partOf: "People's Liberation Army Air Force Airborne Corps", spread: 700 },
  { lang: 'en', page: 'Russian Ground Forces', country: 'RU', branch: 'Russian Ground Forces', in: /dispositions since/i, spread: 300, armies: true },
  ru('Moscow Military District', { area: ['Moscow Military District', 54.5, 38, 600] }), ru('Leningrad Military District', { area: ['Leningrad Military District', 62, 33, 900], skip: /^336th Guards Naval/ }), ru('Southern Military District', { area: ['Southern Military District', 46, 43, 600] }),
  ru('Central Military District', { area: ['Central Military District', 56, 65, 1600] }), ru('Eastern Military District', { area: ['Eastern Military District', 53, 127, 1900], skip: /^155th Guards Naval/ }), // the two skipped brigades became divisions, listed under naval infantry
  { lang: 'en', page: 'Russian Airborne Forces', country: 'RU', branch: 'Russian Airborne Forces', in: /^organization$/i, partOf: 'Russian Airborne Forces', spread: 300 },
  { lang: 'en', page: 'Russian Naval Infantry', country: 'RU', branch: 'Russian Naval Infantry', in: /^organization$/i, partOf: 'Russian Naval Infantry', spread: 300, skip: /Battalion/ },
  { lang: 'ko', page: '조선인민군 육군', country: 'KP', branch: "Korean People's Army Ground Force", in: /^(군단|사단)$/, partOf: "Korean People's Army Ground Force", area: ['North Korea', 40, 127, 300] },
  { lang: 'en', page: 'Syrian Ground Force', country: 'SY', branch: 'Syrian Army', in: /major officials and units/i, partOf: 'Syrian Army', table: true, areas: { 'Latakia and Tartous': [35.2, 36, 60], 'Aleppo and Idlib': [36.05, 36.95, 80], 'Hama and Homs': [34.8, 37, 100], 'Damascus and Daraa': [33.1, 36.3, 70], 'Raqqa, Hasakah and Deir ez Zor': [35.9, 40, 150] } },
  { lang: 'en', page: 'Libyan Army', country: 'LY', branch: 'Libyan Army (Government of National Unity)', in: /^combat unit$/i, partOf: 'Libyan Army', loose: true, areas: { 'unit under the direct command': [32.8, 13.2, 60], 'Tripoli Military Region': [32.8, 13.2, 60], 'Western Coast': [32.8, 12.4, 90], 'Central Military': [32.2, 15, 100], 'Western Mountain': [32, 12.2, 100] } },
  { lang: 'en', page: 'Libyan Arab Armed Forces', country: 'LY', branch: 'Libyan Arab Armed Forces (Haftar)', in: /^regular forces$/i, partOf: 'Libyan Arab Armed Forces', headings: true, skip: /^9th Brigade/, asOf: '2019', area: ['Eastern, central and southern Libya', 29, 19, 500] },
  { lang: 'en', page: 'Al-Qassam Brigades', country: 'PS', branch: 'Hamas, al-Qassam Brigades', in: /^organization$/i, partOf: 'al-Qassam Brigades', loose: true, asOf: '2023', area: ['Gaza Strip', 31.42, 34.37, 25] },
];
/** Published totals of formations, to compare the named ones with. Entered by hand, so each keeps its date. */
const CMPR = { asOf: '2025-12-23', source: "US Department of Defense, 2025 report on China's military, page 75", url: 'https://media.defense.gov/2025/Dec/23/2003849070/-1/-1/1/ANNUAL-REPORT-TO-CONGRESS-MILITARY-AND-SECURITY-DEVELOPMENTS-INVOLVING-THE-PEOPLES-REPUBLIC-OF-CHINA-2025.PDF' };
export const TOTALS = {
  CN: { ...CMPR, types: [['Group armies', 13, /Group Army$/], ['Combined arms brigades and divisions', 80, /Combined[- ]Arms (Brigade|Division)$/i], ['Artillery brigades', 15, /Artillery Brigade$/], ['Army aviation brigades', 13, /Army Aviation Brigade$/], ['Air assault brigades', 3, /Air Assault Brigade$/], ['Airborne brigades', 6, /Airborne Brigade$/], ['Marine brigades', 11, /Marine Brigade|Marine Corps .*Brigade/]] },
  KP: { asOf: '2017', source: 'IISS Military Balance 2017, through Wikipedia', url: 'https://en.wikipedia.org/wiki/Korean_People%27s_Army_Ground_Force', types: [['Infantry corps', 9, /^[IVX]+ Corps$/], ['Infantry divisions', 27, /^\d+\w\w Division$/], ['Mechanized divisions', 4, /Mechanized Division$/], ['Armored divisions', 1, /Armored Division$/], ['Armored brigades', 15, /Armored Brigade$/], ['Infantry brigades', 14, /Infantry Brigade$/], ['Artillery brigades', 21, /Artillery Brigade$/], ['Rocket launcher brigades', 9, /Rocket.* Brigade$/]] },
};
/** Published totals next to how many of each we can name. */
export function formations(units) {
  return Object.fromEntries(Object.entries(TOTALS).map(([k, { types, ...from }]) => [k, { ...from, types: types.map(([type, published, re]) => ({ type, published, named: units.filter((u) => u.country === k && re.test(u.name)).length })) }]));
}

export function ordinal(n) { return n + (n % 100 > 10 && n % 100 < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); }
const DIGIT = '〇一二三四五六七八九';
/** Chinese numerals up to 999: 二〇二, 一百, 三十五, 十. */
export function han(s) {
  if (/十/.test(s)) { const [a, b] = s.split('十'); return (a ? DIGIT.indexOf(a) : 1) * 10 + (b ? DIGIT.indexOf(b) : 0); }
  return +[...s].map((c) => DIGIT.indexOf(c)).join('');
}
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const ZH = [[/^海军陆战队第(.+)旅/, 'Marine Brigade'], [/^海军陆战队.*特战旅/, null, 'Marine Corps Special Operations Brigade'], [/^独立航空兵旅/, null, 'Marine Corps Aviation Brigade'], [/^合成第(.+)旅/, 'Combined Arms Brigade'], [/^陆航第(.+)旅/, 'Army Aviation Brigade'], [/^炮兵第(.+)旅/, 'Artillery Brigade'], [/^防空第(.+)旅/, 'Air Defense Brigade'], [/^特(?:种作)?战第(.+)旅/, 'Special Operations Brigade'], [/^(?:工程防化|工化)第(.+)旅/, 'Engineering and Chemical Defense Brigade'], [/^工(?:兵|程)第(.+)旅/, 'Engineering Brigade'], [/^防化第(.+)旅/, 'Chemical Defense Brigade'], [/^勤务支援第(.+)旅/, 'Service Support Brigade'], [/^空(?:中)?突(?:击)?第(.+)旅/, 'Air Assault Brigade']];
const KIND = [[/两栖|兩棲/, 'amphibious'], [/山地/, 'mountain'], [/空中突击|空突/, 'air assault'], [/履带|重型/, 'heavy, tracked vehicles'], [/轮式|中型/, 'medium, wheeled vehicles'], [/摩托化|高机动|轻型/, 'light, trucks']];
const KO = [[/^제(\d+)군단/, (n) => `${ROMAN[n] || ordinal(n)} Corps`], [/^제(\d+)포병군단/, (n) => `${ordinal(n)} Artillery Corps`], [/^제(\d+)전차군단/, (n) => `${ordinal(n)} Armored Corps`], [/^제(\d+)(?:전차|기갑)사단/, (n) => `${ordinal(n)} Armored Division`], [/^제(\d+)기계화사단/, (n) => `${ordinal(n)} Mechanized Division`], [/^제(\d+)사단/, (n) => `${ordinal(n)} Division`]];

const ECHELON = '(?:Group Army|Combined[- ]Arms Army|Tank Army|Army Corps|Armou?red Corps|Corps|Army(?! Aviation)|Division|Brigade|Regiment|Battalion|Military Base|Military District|Garrison|Operational Group of Russian Forces)';
const NAME = new RegExp(`^.*?\\b${ECHELON}\\b(?: (?:Majhfal))?`);
const NOT = /aviation (?:division|regiment)|fighter|bomber|helicopter|air (?:and|forces)|squadron|fleet|flotilla|naval aviation|air defen[cs]e division|storage|honou?r|\bband\b|\?|unnamed|^additional|^HQ|headquarters$|^brigade |possible|^theater command/i;
const linksIn = (s) => [...s.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim()).filter((l) => !/^(file|image):|^:?ru:|command$|\btroops\b|air force|^russian |^list of|\btroops$/i.test(l));
const tidy = (s) => s.replace(/["“”][^"“”]*["“”]/g, ' ').replace(/^['‘’]+|['‘’]+$/g, '').replace(/\b(?:Twice )?(?:Orders? of (?:the )?(?:Red (?:Banner|Star)|Alexander Nevsky|[A-Z]\w+(?: and [A-Z]\w+)?)|Red (?:Banner|Star))\b,?/g, ' ').replace(/Motori[sz]ed Rifle/gi, 'Motor Rifle').replace(/Combined-Arms/g, 'Combined Arms').replace(/Air-Defen[cs]e/g, 'Air Defense').replace(/^\(\w+\)\s*/, '').replace(/\s+/g, ' ').trim();
const upper = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** Splits "1st Tank Brigade ([[Town]])" into the name and the source text of its home. */
function item(raw, cfg) {
  if (cfg.lang === 'zh') {
    const t = words(raw).replace(/^\s+/, ''), hit = ZH.find(([re]) => re.test(t)); if (!hit) return [];
    const n = hit[1] && han(hit[0].exec(t)[1]), kind = hit[1] === 'Combined Arms Brigade' ? KIND.find(([re]) => re.test(t))?.[1] : null;
    if (hit[1] && !(n > 0)) return [];
    return [{ name: hit[1] ? `${ordinal(n)} ${hit[1]}` : hit[2], type: kind ? `Combined arms, ${kind}` : null, own: linksIn(raw.split(/[（(]/)[0])[0] || null, homes: [], home: null }];
  }
  if (cfg.lang === 'ko') {
    const t = words(raw), hit = KO.find(([re]) => re.test(t)); if (!hit) return [];
    const [, after = ''] = raw.split(/\s-\s/);
    return [{ name: hit[1](+hit[0].exec(t)[1]), type: null, own: null, homes: linksIn(after).reverse(), home: words(after).trim() || null }];
  }
  const plainText = words(raw).replace(/\s+/g, ' ').trim();
  // "7 motorized rifle brigades (1st, 3rd and 5th Motorized Rifle Brigades)" and "29th ([[Bryansk]]) and 38th Railway Brigades" name several units in one line.
  const many = /(\w[\w ]*?) (Brigade|Regiment|Battalion|Division)s\b/i.exec(plainText);
  if (many && !/^\s*\[\[/.test(raw) && /\d(st|nd|rd|th)\b/.test(plainText)) {
    const kind = upper(tidy(many[0].replace(/^(?:\d+\w*|and|\s)+/gi, '').replace(/s$/i, '')));
    if (/battalion/i.test(kind) || NOT.test(kind)) return [];
    return [...raw.matchAll(/\b(\d+(?:st|nd|rd|th))\b(?:\s*\(\[\[([^\]|]+)[^\]]*\]\]\))?/g)].map((m) => ({ name: `${m[1]} ${kind}`, type: null, own: null, homes: m[2] ? [m[2]] : [], home: m[2] || null }));
  }
  const theater = cfg.comma && /^(?:Eastern|Southern|Western|Northern|Central) Theater Command/.exec(plainText); if (theater) return [{ name: `${theater[0]} Ground Force`, context: true, homes: [], home: null }];
  if (/^\d+ [a-z]/i.test(plainText) && !/^\d+(st|nd|rd|th)\b/.test(plainText)) return []; // "2 infantry brigades": a count, no names
  const name = NAME.exec(plainText.replace(/\s*\([^()]*\)(?=.*\b(?:Division|Brigade|Regiment)\b)/, '')); if (!name || name[0].length > 110) return [];
  const own = /^['"\s]*\[\[([^\]|#]+)(?=[\]|])/.exec(raw)?.[1]?.trim() || null, clean = tidy(name[0]);
  if (NOT.test(clean) || !cfg.loose && !own && !/\d/.test(clean) || /^\W*(?:the|a|an)\b/i.test(clean)) return [];
  // What follows the name: "([[Town]])", "in [[Town]]", "HQ [[Town]]".
  const last = name[0].split(' ').at(-1), end = own ? raw.indexOf(']]') + 2 : 0, rest = raw.slice(own && !raw.slice(end).startsWith(' ' + last) && raw.slice(0, end).includes(last) ? end : raw.indexOf(last, own ? end : 0) + last.length);
  const usable = (s) => /[A-Z]/.test(s) && !/^\W*(?:former|equipped|expanded|see|experimental|mountain|reported|territorial|russia|united|mucd|in 20\d\d|formed|a regiment|tor m|9k)|volunteer|missile|howitzer|\bMLRS\b|\bguns?\b|carriers|в\/ч|military unit|МУН/i.test(words(s)) && !/^[A-Z]{2,5}(?:\/[A-Z]+)?\)?$/.test(words(s).trim());
  let home = [...rest.matchAll(/\(((?:[^()]|\([^()]*\))*)\)/g)].map((m) => m[1]).find(usable) || /(?:\bin|\bat|based in|HQ in|stationed in|located in(?: the)?|:|\bHQ)\s+(\(?\[\[[^\n]+|\(?[A-Z][\w-]+)/.exec(rest)?.[1] || (cfg.comma ? rest.replace(/^\s*,/, '') : '');
  home = home.replace(/\b(?:established|transferred|reconstituted|equipped|formation|subordinate|says)\b[\s\S]*$/i, '').replace(/^\s*(?:HQ in|HQ|at|in)\s+|^\(/, '');
  const text = words(home).replace(/[;.].*$/, '').replace(/\s+/g, ' ').replace(/[,\s()–-]+$/, '').trim();
  if (cfg.table) return [{ name: clean, type: null, own, homes: [], home: null }]; // the brackets there name the group it came from
  return [{ name: clean, type: null, own, homes: linksIn(home), home: /[A-Z]/.test(text) ? text.slice(0, 80) : null }];
}

/** Units named in one article's lists. Each has the source titles its home may be under (`links`) and its parent. */
export function roster(src, cfg, url) {
  const text = src.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref\b[^>]*\/>/gi, '').replace(/<ref\b[\s\S]*?<\/ref>/gi, '').replace(/<del>[\s\S]*?<\/del>[^\n]*/gi, '').replace(/\{\{(?:sfn|citation needed|cn|efn|zh|lang)[^{}]*\}\}/gi, '')
    .replace(/\{\{ill\|([^|{}]*)\|zh\|([^|{}]*)\}\}/gi, '$1').replace(/\[\[([^\][|]*)\|\n/g, '[[$1|');
  const out = [], heads = [], stack = []; let area = null, off = false, top = null;
  const add = (raw, depth) => {
    if (cfg.skip?.test(words(raw).trim())) return;
    for (const x of item(raw, cfg)) {
      while (stack.length && stack.at(-1).depth >= depth) stack.pop();
      const parent = stack.at(-1)?.unit || top;
      // Battalions of a listed brigade or division are part of it, so only separate ones count as units of their own.
      if (/Battalion$/.test(x.name) && parent && /Division|Brigade|Regiment|Base/.test(parent.name)) continue;
      const u = { name: x.name, country: cfg.country, branch: cfg.branch, type: x.type, size: null, home: x.home, links: x.homes, guess: x.home && !x.homes.length && cfg.lang === 'en' ? [x.home.split(/,| and /)[0].trim()] : [], coord: null, partOf: parent?.name || cfg.partOf || cfg.page, own: x.own, lang: cfg.lang, url, asOf: cfg.asOf || null, parent, spread: cfg.spread || 200, area: area || cfg.area || null, basis: 'list' };
      if (!x.context) out.push(u); if (depth) stack.push({ depth, unit: u }); else top = u;
    }
  };
  for (const line of text.split('\n')) {
    const h = /^(=+)\s*(.*?)\s*=+\s*$/.exec(line);
    if (h) { const d = h[1].length; while (heads.length && heads.at(-1).d >= d) heads.pop(); heads.push({ d, t: words(h[2]).trim() }); stack.length = 0; top = null; off = false; if (cfg.headings && heads.slice(0, -1).some((x) => cfg.in.test(x.t))) add(h[2].replace(/ (Mechanized infantry|infantry)$/i, ''), 1); continue; }
    if (cfg.in && !heads.some((x) => cfg.in.test(x.t)) || cfg.out && heads.some((x) => cfg.out.test(x.t)) || cfg.headings) continue;
    if (cfg.table || cfg.armies) {
      const g = cfg.table && /^!\s*colspan[^|]*\|\s*(.+)$/.exec(line); if (g) { const t = words(g[1]).trim(), a = cfg.areas[t]; area = a ? [t, ...a] : null; continue; }
      const cell = /^\|(?!\||[-}])\s*(.+)$/.exec(line);
      if (cell && cfg.table && area) add(cell[1], 1); else if (cell && cfg.armies && /\|\|/.test(cell[1])) { const [a, b] = cell[1].split('||'); add(`${a.trim()} (${b.trim()})`, 1); }
      continue;
    }
    const b = /^(\*+)\s*(.+)$/.exec(line), t = /^(?:;|\|?\s*'''(?!''))\s*(.+)$/.exec(line);
    if (t && !b) { const name = words(t[1]); off = !!cfg.out?.test(name.replace(/ units$/, '')); stack.length = 0; top = null; if (!off) add(t[1].replace(/'''/g, ''), 0); continue; }
    if (!b || off) continue;
    const bold = words(b[2]); if (cfg.areas && b[1].length === 1) { const a = Object.entries(cfg.areas).find(([k]) => bold.includes(k)); if (a) { area = [a[0] === 'unit under the direct command' ? 'Tripoli area' : a[0], ...a[1]]; stack.length = 0; continue; } }
    add(b[2].replace(/'''/g, ''), b[1].length);
  }
  return out;
}

/** The home in a unit's own article in Chinese: links from the smallest place to the largest. */
export const ownHome = (src) => { const g = infobox(src)?.garrison || ''; return linksIn(g).reverse(); };

const KINDS = [['aa', /anti-aircraft|air[- ]defen[cs]e/], ['radio', /radio|reconnaissance|electronic|ecm/], ['engineer', /engineer|pontoon|bridge/], ['nbc', /nbc|chemical/], ['missile', /missile|(?<!artillery )rocket (?!artillery)/], ['art', /artillery|mrl/], ['tank', /tank|armou?red/], ['air', /airborne|air assault/], ['sf', /spetsnaz|special/], ['marine', /naval infantry|marine/], ['coast', /coastal/], ['rail', /railway/], ['signal', /signal|communication|command|control|headquarters|c3|administration/], ['log', /logistic|support|repair/], ['rifle', /motor|rifle|mechani[sz]ed/]];
/** The same unit under two spellings gets the same key: "20th Guards Motor Rifle Division" and "20th Motorised Rifle Division". */
export function key(u) {
  const s = u.name.toLowerCase().replace(/combined[- ]arms army/, 'army').replace(/armored corps/, 'corps'), no = /(\d+)(?:st|nd|rd|th)/.exec(s)?.[1] || /^([ivx]+) corps/.exec(s)?.[1]; if (!no) return `${u.country}|${s.replace(/[^a-z0-9]+/g, '-')}`;
  const size = /(army corps|group army|corps|army|division|brigade|regiment|battalion|base)(?!.*\b(?:corps|army|division|brigade|regiment|battalion|base)\b)/.exec(s.replace(/army (aviation)/, '$1'))?.[1] || '';
  const move = /transport/.test(s); const same = ['army', 'corps', 'army corps', 'group army'].includes(size) || u.country === 'KP' && size === 'division' && !/mechanized|artillery/.test(s);
  if (u.country === 'CN' && !move && ['brigade', 'division'].includes(size) && /combined arms|infantry|armou?red|mechanized|motorized|^\S+ brigade$/.test(s)) return `CN|${no}|maneuver`;
  return [u.country, no, same ? '' : KINDS.find(([, re]) => re.test(s))?.[0] || 'other', size === 'army corps' ? 'corps' : size].join('|');
}
/** Joins the lists with the units that have articles. A unit in both appears once, with its article's page and home and the list's parent. */
export function merge(articles, listed) {
  const by = new Map(), titles = new Map(), out = []; let replaced = 0;
  for (const a of articles) { const k = key(a); if (!by.has(k)) by.set(k, a); titles.set(decodeURIComponent(a.url.split('/wiki/')[1] || ''), a); a.basis = 'article'; a.asOf ??= null; }
  const seen = new Set(), used = new Set();
  for (const u of listed) {
    const k = key(u), page = u.lang === 'en' && u.own ? titles.get(u.own.replace(/ /g, '_')) : null, own = page && parseInt(page.name) === parseInt(u.name) || page && !/\d/.test(u.name) ? page : null;
    const a = own && own.country === u.country ? own : by.get(k);
    if (seen.has(k) && !a || a && used.has(a)) { if (a) { a.links ||= []; u.unit = a; } else u.unit = out.find((x) => key(x) === k); if (u.unit && !u.unit.links?.length && u.links.length) Object.assign(u.unit, { links: u.links, home: u.unit.home || u.home, lang: u.lang }); continue; }
    seen.add(k);
    if (!a) { u.unit = u; out.push(u); by.set(k, u); used.add(u); continue; }
    used.add(a); u.unit = a;
    if (u.country === 'CN') { a.name = u.name; if (u.links.length) Object.assign(a, { links: [], guess: [], coord: null, home: null }); } // the newer list also knows the newer home
    // A home the article does not give, or gives only as a province, comes from the list.
    a.more = u.links; a.partOf = u.partOf; Object.assign(a, { parent: u.parent, spread: u.spread, area: u.area, type: a.type || u.type, home: a.home || u.home, guess: a.guess?.length ? a.guess : u.guess, moreLang: u.lang });
  }
  // China renumbered its army in 2017. Older names that the current lists don't have are gone, even where an article still says "present".
  const cn = listed.filter((u) => u.country === 'CN').length > 100;
  const keep = articles.filter((a) => { const gone = cn && a.country === 'CN' && !used.has(a) && /^\d+(st|nd|rd|th) .*(Division|Brigade|Group Army)/.test(a.name) && !/Guard Division|Production/.test(a.name); if (gone) replaced++; return !gone; });
  for (const u of [...keep, ...out]) if (u.parent?.unit) { u.parent = u.parent.unit; if (u.parent === u) u.parent = null; else u.partOf = u.parent.name; }
  return { units: [...keep, ...out], replaced };
}
/** Units whose own home nobody publishes are drawn at their parent's home, or in the region the list gives, with a wide circle. */
export function fallback(units) {
  const named = new Map(units.filter((u) => u.lat !== null).map((u) => [`${u.country}|${u.name}`, u]));
  const home = (u, n = 0) => (!u || n > 4 ? null : ['base', 'town'].includes(u.precision) ? u : home(u.parent || named.get(`${u.country}|${u.partOf}`), n + 1));
  for (const u of units) {
    if (u.lat !== null || !u.spread) continue;
    const p = home(u.parent || named.get(`${u.country}|${u.partOf}`));
    if (p && p !== u) Object.assign(u, { lat: p.lat, lon: p.lon, radiusKm: u.spread, precision: 'parent', baseCountry: p.baseCountry });
    else if (u.area) Object.assign(u, { lat: u.area[1], lon: u.area[2], radiusKm: u.area[3], precision: 'area', baseCountry: u.country, home: u.home || u.area[0] });
  }
  for (const u of units) for (const k of ['parent', 'spread', 'area', 'own', 'lang', 'more', 'moreLang', 'unit']) delete u[k];
  return units;
}
