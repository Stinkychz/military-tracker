// Turns public pages about ground forces into records. No network here, so all of it can be tested.
import fs from 'node:fs';
import { decode, text } from './html.mjs';
import { article } from './wikitext.mjs';

export const COUNTRIES = JSON.parse(fs.readFileSync(new URL('./names.json', import.meta.url), 'utf8')); // ISO: [name, ISO3, lat, lon, radiusKm, [names and adjectives]]
export const BY3 = Object.fromEntries(Object.entries(COUNTRIES).map(([k, c]) => [c[1], k]));
const plain = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Longest first, so "South Sudanese" is not read as Sudan and "Republic of China" is not read as China.
const NAMES = Object.entries(COUNTRIES).flatMap(([k, c]) => c[5].map((n) => [plain(n), k])).filter(([n]) => n.length > 1).sort((a, b) => b[0].length - a[0].length)
  .map(([n, k]) => [new RegExp(`(?<![\\p{L}])${esc(n)}(?![\\p{L}])`, 'gu'), k, n.length]);

/** Every country named in a text, in order: [{country, at}]. */
export function countriesIn(s) {
  let t = plain(s); const found = [];
  for (const [re, k, len] of NAMES) t = t.replace(re, (m, at) => { found.push({ country: k, at }); return '#'.repeat(len); });
  return found.sort((a, b) => a.at - b.at);
}
export const countryIn = (s) => countriesIn(s)[0]?.country || null;

// ---- Numbers -------------------------------------------------------------------------------------------------------

const NONE = { n: null, lo: null, hi: null, stored: null, approx: false };
/** Reads a quantity cell. Returns n = null when the cell gives no number, or numbers it can't be sure how to add up. */
export function count(raw) {
  let s = raw.replace(/(\d)[,\u2009 '’](?=\d{3}(?!\d))/g, '$1').replace(/[−‒–—]/g, '-');
  if (!/\d/.test(s)) return { ...NONE };
  // "575 (2023); 700 (2024)" is one thing counted twice, so the newest count is used.
  const again = s.split(/[\n;]/).map((l) => l.trim()).filter((l) => /\d/.test(l) && !/\border/i.test(l)).map((l) => [l, +/\(((?:19|20)\d\d)\)$/.exec(l)?.[1]]);
  if (again.length > 1 && again.every(([, y]) => y) && new Set(again.map(([, y]) => y)).size + 1 >= again.length) s = again.sort((a, b) => a[1] - b[1]).at(-1)[0];
  s = s.replace(/\b\d+(\.\d+)?[ -]?(mm|km|cm|tons?|tonnes?|kg|th|st|nd|rd|%)\b/gi, ' ').replace(/\b(in|since|as of|by|from|until|during|before|after|late|early|mid)[ -]+(19|20)\d\d\b/gi, ' ')
    .replace(/\((as of )?[^()\d]*(19|20)\d\d\)/gi, ' ').replace(/\b\d{1,2} (january|february|march|april|may|june|july|august|september|october|november|december)\b( \d{4})?/gi, ' ').replace(/\b(january|february|march|april|may|june|july|august|september|october|november|december)( \d{1,2},)? (19|20)\d\d\b/gi, ' ');
  s = s.replace(/\btotal order of ~?\d+[^\n;]*/gi, ' ');
  s = s.replace(/\d+\+? ?\((?:all )?(?:on order|ordered|planned)\)/gi, ' ');
  let stored = null;
  const notInUse = '(?:in |into |held in |kept in |are |)(?:storage|store\\b|stored|reserves?\\b|mothball)';
  const take = (re) => { s = s.replace(re, (m, a) => { stored = (stored || 0) + +a; return ' '; }); };
  take(new RegExp(`(?:\\+ ?)?(?<![\\w.])(\\d+)\\+? \\(?(?:(?!\\d+ |and |active)[\\w/.-]+ ){0,3}?${notInUse}`, 'gi'));
  take(/(?:in storage|in reserve|storage|reserve|stored) ?[:=-] ?~?(\d+)/gi);
  s = s.replace(/(?:\+ ?)?\d+\+? (?:more |others? |additional |units? )?(?:are |were |to be |have been |)(?:on order|ordered|planned|delivered|pledged|donated|lost|destroyed|captured|retired|upgraded|expected|under delivery|awaiting|modernized|modernised|being)[^\n,;)]*/gi, ' ').replace(/\d+ (?:were )?built\b/gi, ' ');
  // "2,100 M2A3 and 210 M2A4": numbers that each name their own model are added up.
  const models = [...s.matchAll(/(?<![\w.-])(\d+) (?=[A-Za-z]+[-/]?\d)/g)].map((m) => +m[1]), all = models.length > 1 && models.length === (s.replace(/\b[A-Za-z]+-?\d[\w./-]*/g, ' ').match(/\d+/g) || []).length ? models.reduce((a, b) => a + b) : null;
  s = s.replace(/\b[A-Za-z]+-?\d[\w./-]*|\b\d+[A-Za-z][\w-]*/g, ' '); // names such as M1A2, T-72 and 2S19
  const approx = /~|≈|<|ε|\bc\.|\bca\.|circa|about|around|approx|est\b|estimated|some|roughly|up to/i.test(s), more = /\d\+|over|more than|at least|>/i.test(s);
  const pick = (t) => { const m = /(\d+)(?: ?- ?(\d+)(?!\d))?/.exec(t); if (!m) return null; const a = +m[1], b = m[2] ? +m[2] : a; return b < a ? [a, a] : [a, b]; };
  const done = (r) => (r[1] > 200000 ? { ...NONE, unsure: true } : { n: Math.round((r[0] + r[1]) / 2), lo: r[0], hi: r[1], stored, approx: approx || r[0] !== r[1], ...(more ? { orMore: true } : {}) });
  if (all) return done([all, all]);
  const total = /(\d+(?: ?- ?\d+)?)\+? ?(?:in )?total\b|\btotal(?: of|:)? ?~?(\d+(?: ?- ?\d+)?)/i.exec(s);
  if (total) return done(pick(total[1] || total[2]));
  const lines = s.replace(/\([^()]*\)/g, ' ').split('\n').map((l) => l.trim()).filter((l) => /\d/.test(l));
  if (!lines.length) { const inner = pick(s); return stored !== null ? { n: 0, lo: 0, hi: 0, stored, approx } : inner && (s.match(/\d+/g) || []).length === 1 ? done(inner) : { ...NONE, unsure: true }; }
  const nums = lines.map((l) => l.replace(/(\d+) ?- ?(\d+)/g, '$1-$2').match(/\d+(-\d+)?/g));
  if (lines.length === 1 && (nums[0].length === 1 || /^\W*(c\.|ca\.|about|around|over|approx\w*|up to)?\W*\d/i.test(lines[0]) && !/\d+ ?[+&/]\s*\d|\d+ (and|or) \d/.test(lines[0]))) return done(pick(lines[0]));
  if (nums.every((x) => x.length === 1)) return done(nums.map((x) => pick(x[0])).reduce((a, b) => [a[0] + b[0], a[1] + b[1]])); // one number per variant
  return { ...NONE, unsure: true };
}

// ---- Equipment lists -----------------------------------------------------------------------------------------------

export const CATEGORIES = { tank: 'Tanks', ifv: 'Infantry fighting vehicles', apc: 'Armored personnel carriers', armored: 'Armored cars, scout and mine-resistant vehicles', spg: 'Self-propelled artillery', towed: 'Towed artillery', artillery: 'Artillery, kind not stated', mlrs: 'Rocket artillery', mortar: 'Mortars', antitank: 'Anti-tank weapons', manpads: 'Shoulder-fired air defense missiles', support: 'Engineering and recovery vehicles', truck: 'Trucks and unarmored vehicles', smallarms: 'Small arms', drone: 'Drones and ground robots' };
const KINDS = [
  ['manpads', /manpads|man[- ]portable|shoulder[- ](fired|launched) (surface|air)/], ['skip', /air[- ]defen[cs]e|anti[- ]?air|surface[- ]to[- ]air|\bsam\b|\bspaag\b|radar|ballistic|cruise missile|coastal|anti-ship|warship|\bboats?\b|helicopter|airplane|fixed[- ]wing|aircraft|electronic warfare|communicat/],
  ['drone', /drone|unmanned|\bua[vs]\b|\bugv\b|loitering|robot/],
  ['support', /recovery|bridge|bridging|engineer|mine[- ]?(clear|lay|roller|plough|sweep)|demining|\barvs?\b|bulldozer|excavator|crane|obstacle/],
  ['truck', /truck|tractor|transporter|utility|logistic|lorr|motorcycle|\batvs?\b|all[- ]terrain|unarmou?red|off-road|jeep|light vehicle|ambulance|\bcars?\b(?<!armou?red cars?)|tanker|pickup/],
  ['antitank', /anti[- ]?tank|\batgms?\b|tank destroyer|recoilless|rocket launcher(?!.*multiple)(?!.*artillery)|\brpg\b|anti[- ]armou?r|anti[- ]material(?! rifle)/],
  ['mortar', /mortar/], ['mlrs', /multiple[- ](launch )?rocket|rocket artillery|\bmlrs?\b|multiple rocket|rocket system/],
  ['smallarms', /pistol|revolver|rifle|machine gun|carbine|sniper|shotgun|grenade|small arms|handgun|\bsmg\b|\bgpmg\b|\bhmg\b|\blmg\b|bayonet|kni(fe|ves)|infantry weapon|personal weapon|firearm/],
  ['spg', /self[- ]propelled|\bsph?gs?\b|\bsph\b|\bspgs?\b|wheeled howitzer|truck[- ]mounted (gun|howitzer)/], ['towed', /towed|field gun|howitzer|mountain gun|\bcannon/],
  ['ifv', /infantry fighting|\bifvs?\b|infantry combat vehicle|\bicvs?\b|\baifvs?\b|airborne (combat|fighting)|amphibious (assault|fighting)/],
  ['apc', /personnel carrier|\bapcs?\b|armou?red transport|troop carrier/],
  ['tank', /\btanks?\b|\bmbts?\b/],
  ['armored', /mrap|mine[- ]resistant|armou?red car|scout|reconn?ais|infantry mobility|protected|armou?red (utility|patrol|vehicle)|\bimvs?\b|\blavs?\b|patrol vehicle|fire support/],
  ['artillery', /artillery/],
];
const GONE = /retired|former|histor|future|procure|planned|on order|phased|withdrawn|out of service|potential|see also|uniform|insignia|previous|obsolete|decommission|world war|cold war|camouflage|ammunition|munition|\bshells\b|naval|navy|air force|equipment losses/;
export const classify = (s) => { const t = s.toLowerCase(); return KINDS.find(([, re]) => re.test(t))?.[0] || null; };

// Lists often put a truck or a personnel carrier under a broad heading. These names say what the vehicle is.
const NAMED = [['skip', /-l?class$|^radio$/i], ['truck', /humvee|hmmwv|vamtac|\bvm ?90|land cruiser|hilux|\bjeep|unimog|\bkraz\b|\bural-/i], ['apc', /^m-?113\b(?!.*(mortar|fsv|recovery))|\bbtr-(60|70|80)\b|\bmt-lb\b|\bfahd\b|\bsaad\b|\btpz\b/i], ['armored', /akrep|brdm|kirpi|\bmrap|casspir|maxxpro|\bnimr\b|\bcobra ?(i+)?$/i]];
const byName = (name, kind) => (kind && kind !== 'skip' && kind !== 'support' ? NAMED.find(([, re]) => re.test(name))?.[0] || kind : kind);

const H = { qty: /quantity|\bnumbers?\b|in service|inventory|\bunits\b|amount|\btotal\b|in use|\bstock|^active$|operational|^no\.?$|^#$|^qty|strength|^count/, name: /^(name|model|vehicle|weapon|equipment|system|designation|item|platform|title|weapon name|tank)\b/, type: /^(type|class|role|category|description|function|roles)\b/, origin: /origin|country|manufactur/, notes: /note|status|comment|remark|detail|service|description/ };
function columns(rows) {
  const n = rows.findIndex((r, i) => i < 3 && new Set(r.filter((c) => c?.th)).size >= 3 || i === 0 && new Set(r).size >= 3);
  if (n < 0) return null;
  const heads = rows[n].map((c) => (c?.text || '').toLowerCase().replace(/\n/g, ' ')), find = (re, not) => heads.findIndex((h, i) => re.test(h) && !not?.includes(i));
  let name = find(H.name), type = find(H.type, [name]);
  if (name < 0) { name = type >= 0 ? type : 0; if (name === type) type = -1; }
  // A column of years ("In service: 1987") is not a quantity, whatever its heading says.
  const years = (i) => { const v = rows.slice(n + 1).map((r) => r[i]?.text || '').filter((x) => /\d/.test(x)); return v.length > 1 && v.filter((x) => /^\D{0,6}(19|20)\d\d\b/.test(x)).length > v.length / 2; };
  const could = heads.map((h, i) => i).filter((i) => i !== name && H.qty.test(heads[i]) && !/serial|number of (crew|barrel|rocket)|calib|introduc|entered|year|since|date|acquired/.test(heads[i]) && !(/order/.test(heads[i]) && !/service|deliver|active/.test(heads[i])) && !years(i));
  const qty = could.find((i) => /quantity|number|inventory|^qty|amount/.test(heads[i])) ?? could[0] ?? -1;
  // "31/146" is delivered against ordered when the heading says so, or when the same article also has "0/54".
  const pairs = qty >= 0 && (/order|planned/.test(heads[qty]));
  return { from: n + 1, name, type, qty, pairs, origin: find(H.origin, [name]), notes: find(H.notes, [name, type, qty]) };
}
const YEAR = (now) => new Date(now).getUTCFullYear();
/** Where a number comes from, from its footnotes: the newest edition named, not the day somebody looked it up. */
export function dated(refs, foot, now = Date.now()) {
  const best = refs.map((r) => foot[r]).filter(Boolean).map((t) => {
    const s = t.replace(/(retrieved|archived|accessed)( from[^.]*)?( on)? [^.]*\d{4}/gi, ' ').replace(/https?:\S+/g, ' ');
    const iiss = /military balance|IISS|International Institute for Strategic/i.test(s), mb = /military balance,? \(?(20\d\d)/i.exec(s);
    const years = [...s.matchAll(/(?<![\d–-])(20[0-4]\d|19[5-9]\d)(?!\d)/g)].map((m) => +m[1]).filter((y) => y <= YEAR(now) + (iiss ? 0 : 0));
    return { year: mb ? +mb[1] : years.length ? Math.max(...years) : null, by: iiss ? 'IISS Military Balance' : /SIPRI/.test(s) ? 'SIPRI' : /oryx/i.test(s) ? 'Oryx' : 'other' };
  }).sort((a, b) => (b.year || 0) - (a.year || 0));
  return best[0] || { year: null, by: null };
}

export function equipment(src, now = Date.now()) {
  const { tables, foot } = article(src), items = [], skipped = {};
  const ordered = tables.some((t) => t.rows.some((r) => r.some((c) => /^0 ?\/ ?\d+$/.test(c?.text || ''))));
  for (const t of tables) {
    if (t.path.some((h) => GONE.test(h.toLowerCase())) || !t.rows.length) continue;
    const col = columns(t.rows); if (!col) continue;
    const title = t.rows.slice(0, col.from - 1).find((r) => new Set(r).size === 1)?.[0].text; // a full-width row above the headings
    let group = title || ''; const counted = new Set(), seen = new Map();
    for (const row of t.rows.slice(col.from)) {
      const distinct = new Set(row.filter(Boolean));
      if (distinct.size === 1 && row.length > 1) { group = row[0].text.replace(/=+/g, ''); continue; } // a full-width row is a heading
      if (row.filter((c) => c?.th).length >= 3) continue; // headings repeated
      const name = row[col.name]?.text.split('\n')[0].slice(0, 90).trim(); if (!name) continue;
      const typeText = col.type >= 0 ? row[col.type]?.text || '' : '';
      let kind = classify(typeText) || classify(group) || [...t.path].reverse().map(classify).find(Boolean) || (GONE.test(group.toLowerCase()) ? 'skip' : null);
      kind = byName(name, kind);
      if (!kind || kind === 'skip' || GONE.test(group.toLowerCase())) { skipped[kind || 'unknown'] = (skipped[kind || 'unknown'] || 0) + 1; continue; }
      const q = col.qty >= 0 ? row[col.qty] : null, noteText = col.notes >= 0 ? row[col.notes]?.text || '' : '';
      if (/^\W*(retired|withdrawn|out of service|no longer in|on order|phased out|cancelled|planned|future)/i.test(noteText) || /^\W*(retired|withdrawn|on order|planned|tbd)/i.test(q?.text || '')) { skipped.notInService = (skipped.notInService || 0) + 1; continue; }
      const shared = q && counted.has(q); // one number that covers several rows is counted once
      const said = col.pairs || ordered ? q?.text.replace(/^(\d+) ?\/ ?\d+/, '$1') : q?.text, c = q && !shared ? count(said) : { ...NONE };
      if (!shared && !c.n && !c.stored && /order|planned|^0 ?\/|\(?\+ ?\(?\d/i.test(q?.text || '')) { skipped.notInService = (skipped.notInService || 0) + 1; continue; }
      if (c.n > 20000 && MAIN.includes(kind)) Object.assign(c, NONE, { unsure: true }); // no army has that many of one type: rounds of ammunition, or a misread
      if (q && /\d/.test(q.text)) counted.add(q);
      const allStored = /storage|reserve stock|stored/i.test([...t.path, group].join(' '));
      if (allStored && c.n !== null) { c.stored = (c.stored || 0) + c.n; c.n = c.lo = c.hi = 0; }
      const d = dated(q?.refs.length ? q.refs : row.flatMap((x) => x?.refs || []), foot, now);
      const key = `${kind}|${name}|${c.n}|${c.stored}`; if (c.n && seen.has(key) || shared && row[col.name] === seen.get(name)) continue; seen.set(key, true); seen.set(name, row[col.name]); // the same thing listed twice
      items.push({ kind, name, origin: col.origin >= 0 ? row[col.origin]?.text.split('\n').filter(Boolean).slice(0, 3).join(', ').slice(0, 60) || null : null, ...c, ...(shared ? { withRowAbove: true } : {}), said: q && !shared && q.text && !/^[\d,]+$/.test(q.text) ? q.text.replace(/\n/g, '; ').slice(0, 120) : undefined, year: d.year, by: d.by });
    }
  }
  return { items, skipped };
}

/** Totals per category. `unknown` types have no number, so a total with any of them is a minimum. */
export function totals(items) {
  const out = {};
  for (const i of items) {
    const t = (out[i.kind] ||= { n: null, lo: null, hi: null, stored: 0, types: 0, unknown: 0, years: [] });
    t.types++;
    if (i.n === null) { if (!i.withRowAbove) t.unknown++; continue; }
    t.n = (t.n || 0) + i.n; t.lo = (t.lo || 0) + i.lo; t.hi = (t.hi || 0) + i.hi; t.stored += i.stored || 0;
    if (i.year) t.years.push(i.year);
  }
  for (const t of Object.values(out)) { t.oldest = t.years.length ? Math.min(...t.years) : null; t.newest = t.years.length ? Math.max(...t.years) : null; delete t.years; }
  return out;
}

/** Which list article to read for each country. An army's own list beats one for all services. */
export function pickLists(titles) {
  const by = {};
  for (const t of titles) {
    const l = t.toLowerCase();
    if (!/equipment|vehicles|armou?r|weapons|tanks/.test(l) || /histor|world war|retired|former|navy|naval|air force|aircraft|ships|aviation|police|coast guard|marine corps|nuclear|civil war|cold war|soviet|ottoman|uniform|artillery of world|by country|wehrmacht|missiles|gendarm|bundesgrenz/.test(l)) continue;
    const c = countryIn(t.replace(/^(list|lists) of /i, '')); if (!c) continue;
    const score = (/army|ground|land forces|land vehicles/.test(l) ? 4 : /armed forces|defen[cs]e force|military/.test(l) ? 2 : 0) + (/equipment/.test(l) ? 2 : 0) + (/active|modern|current/.test(l) ? 1 : 0) - (/weapons|small arms/.test(l) ? 1 : 0);
    (by[c] ||= []).push([score, t]);
  }
  return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.sort((a, b) => b[0] - a[0] || a[1].length - b[1].length).map((x) => x[1])]));
}

// ---- People --------------------------------------------------------------------------------------------------------

const whole = (s) => { const m = /\d[\d,]*/.exec(s || ''); return m ? +m[0].replace(/,/g, '') : null; };
/** Active, reserve and paramilitary strength, from the source text of Wikipedia's list. A zero there can mean "no figure", so zeros are dropped. */
export function strengthTable(src) {
  const out = {}, ref = {};
  for (const m of src.matchAll(/<ref name="?([^">/]+?)"?\s*>([\s\S]*?)<\/ref>/g)) ref[m[1].trim()] = m[2];
  for (const line of src.split(/\{\{\s*Number of soldiers\s*\|/i).slice(1)) {
    const f = (k) => new RegExp(`(?:^|\\|)\\s*${k}\\s*=\\s*([^|{}]*)`, 'i').exec(line)?.[1].trim(), n = (k) => whole(f(k)) || null;
    const k = countryIn(f('country') || ''); if (!k || out[k]) continue;
    const foot = line + ' ' + [...line.matchAll(/<ref name="?([^">/]+?)"?\s*\/>/g)].map((m) => ref[m[1].trim()] || '').join(' ');
    const years = [...foot.matchAll(/IISS\D{0,3}(20\d\d)/g)].map((m) => +m[1]);
    out[k] = { active: n('active'), reserve: n('reserve'), paramilitary: n('paramilitary'), year: years.length ? Math.max(...years) : null, by: years.length ? 'IISS Military Balance' : null };
  }
  return out;
}

const factText = (x) => decode((typeof x === 'string' ? x : x?.text ?? Object.values(x || {}).map((v) => v?.text || '').join('; ')).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
/** Every amount in a sentence: [{lo, hi, after}]. Bare years are not amounts, and "40-50,000" means 40,000 to 50,000. */
export function amounts(s) {
  const val = (n, m) => Math.round(parseFloat(n.replace(/,/g, '')) * (m ? 1e6 : 1)), out = [];
  for (const m of s.matchAll(/(?<![\d,.])(\d+(?:,\d{3})*(?:\.\d+)?)( million)?(?: ?(?:-|–|to) ?(\d+(?:,\d{3})*(?:\.\d+)?)( million)?)?/g)) {
    if (/^(19|20)\d\d$/.test(m[1]) && !m[2]) continue;
    const hi = m[3] ? val(m[3], m[4]) : val(m[1], m[2]); let lo = val(m[1], m[2] || m[4] && !/,/.test(m[1]) && m[4]);
    if (m[3] && lo < 1000 && hi >= 1000 && lo * 1000 <= hi) lo *= 1000;
    out.push({ lo: Math.min(lo, hi), hi, before: s.slice(Math.max(0, m.index - 30), m.index), after: s.slice(m.index + m[0].length) });
  }
  return out;
}
// Places with police but no armed forces, where the Factbook doesn't say so in words.
/** The people in each part of an armed force, from the "active" line of its article's fact box: "c. 32,000 [[Army A]]<br>c. 90,000 [[Army B]]". */
export function parts(src) {
  const box = infobox(src, 'national military'); if (!box?.active) return [];
  return words(box.active).split('\n').flatMap((l) => { const a = amounts(l.replace(/\(.*$/, ''))[0], y = /\b20\d\d\b/.exec(l); return a ? [{ who: l.replace(/^[\s~c.\d,+–-]+/, '').replace(/\(.*$/, '').trim() || null, lo: a.lo, hi: a.hi, year: y ? +y[0] : null }] : []; });
}
export const NO_FORCES = new Set(['DM', 'FM', 'KI', 'MH', 'SB', 'VA']);
/** One country of the CIA World Factbook, whose last edition is from early 2026. */
export function factbook(j) {
  const mil = j['Military and Security'] || {}, get = (re) => { const k = Object.keys(mil).find((x) => re.test(x)); return k ? factText(mil[k]) : ''; };
  const name = factText(j.Government?.['Country name']?.['conventional short form'] || '') || factText(j.Government?.['Country name']?.['conventional long form'] || '');
  const people = get(/personnel strength/i), forces = get(/^Military and security forces/i), abroad = get(/^Military deployments/i);
  const y = [...people.matchAll(/\((20\d\d)\)/g)].map((m) => +m[1]), year = y.length ? Math.max(...y) : null;
  const none = NO_FORCES.has(countryIn(name)) || /no regular (military|armed)|no (standing )?(military|armed forces|army)\b|^Ministry of Public Security/i.test(forces);
  const all = amounts(people), first = all.find((a) => !/authori[sz]ed[^.;]*$/i.test(a.before)), army = all.find((a) => /^ (?:(?:in|the|Regular) )*(?:Army|Ground Forces?|Land Forces?|Ground|Land)\b/.test(a.after));
  return { name, people: !first || none ? null : { lo: first.lo, hi: first.hi, year, said: people.slice(0, 400), army: army ? { lo: army.lo, hi: army.hi } : null }, none, forces: forces.slice(0, 300), abroad: factAbroad(abroad), abroadSaid: abroad.slice(0, 600) };
}
const PLACES = { 'bosnia-herzegovina': 'BA', 'bosnia herzegovina': 'BA', 'democratic republic of congo': 'CD', 'golan heights': 'SY', abyei: 'SD', turkiye: 'TR', monusco: 'CD' };
const EXACT = Object.fromEntries(Object.entries(COUNTRIES).flatMap(([k, c]) => c[5].slice(0, 2).concat(c[0]).map((n) => [plain(n), k])).concat([['uae', 'AE'], ['czech republic', 'CZ'], ["cote d'ivoire", 'CI'], ['turkey', 'TR'], ['burma', 'MM']]));
/** A country only when the whole name is one, so "French Guyana" is not France or Guyana. */
const exactly = (s) => { const t = plain(s).replace(/^the /, '').split('/')[0].trim(); return PLACES[t] || EXACT[t] || null; };
/** "200 Lebanon (UNIFIL); up to 1,600 Iraq (2024)", "1,000 in Estonia (NATO)" or "including Bulgaria (750)" */
export function factAbroad(s) {
  const year = [...s.matchAll(/\((20\d\d)\)/g)].map((m) => +m[1]).pop() || null, out = [], t = s.replace(/\bnote: .*/i, ' ').replace(/\((20\d\d)\)/g, ' ');
  const NAME = "[A-Z][\\p{L}'.-]*(?:(?: (?:and|of|the))* [A-Z][\\p{L}'.-]*|/[A-Z][\\p{L}'.-]*)*";
  const add = (n, name, mission) => { const where = exactly(name); if (where && n && !out.some((o) => o.where === where && o.mission === mission)) out.push({ n, where, mission, year }); };
  for (const m of t.matchAll(new RegExp(`(?<![\\d,.])(\\d[\\d,]*)(?:-(\\d[\\d,]*))?(?: \\([^()]*\\))? (?:troops |personnel )?(?:in |to )?(?:the )?(${NAME})(?: ?\\(([^()]*)\\))?`, 'gu'))) if (!/^(19|20)\d\d$/.test(m[1])) add(whole(m[2] || m[1]), m[3], m[4]?.slice(0, 80) || (/^MONUSCO$/.test(m[3]) ? 'MONUSCO' : null));
  for (const m of t.matchAll(new RegExp(`(?<!\\d )(${NAME}) \\((\\d[\\d,]*)\\)`, 'gu'))) add(whole(m[2]), m[1], null);
  return out;
}

export const MISSIONS = { MINUSCA: 'CF', MONUSCO: 'CD', UNMISS: 'SS', UNIFIL: 'LB', UNDOF: 'SY', UNFICYP: 'CY', UNISFA: 'SD', MINURSO: 'MA', UNMIK: 'XK', UNTSO: 'IL', UNMOGIP: 'IN', UNSOS: 'SO', UNTMIS: 'SO', UNSMIL: 'LY', UNAMA: 'AF', UNAMI: 'IQ', UNMHA: 'YE', BINUH: 'HT', UNVMC: 'CO', MINUSMA: 'ML', UNSOH: 'HT' };
export function csv(s) {
  const rows = [[]]; let f = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { f += c; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ',') { rows.at(-1).push(f); f = ''; } else if (c === '\n') { rows.at(-1).push(f.replace(/\r$/, '')); f = ''; rows.push([]); } else f += c; }
  if (f || rows.at(-1).length) rows.at(-1).push(f); else rows.pop();
  const [h, ...r] = rows; return r.map((x) => Object.fromEntries(h.map((k, i) => [k.replace(/^\ufeff/, '').trim().toLowerCase().replace(/\W+/g, '_'), (x[i] || '').trim()])));
}

// ---- Units ---------------------------------------------------------------------------------------------------------

/** The fields of a unit's fact box, from the article's source text. */
export function infobox(src, kind = 'military unit') {
  const box = new RegExp(`\\{\\{\\s*Infobox ${kind}`, 'i'); if (src.search(box) < 0) return null;
  src = src.replace(/<!--[\s\S]*?-->/g, '');
  const s = src.slice(src.search(box)); const parts = []; let depth = 0, link = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '{{') { depth++; i++; } else if (two === '}}') { depth--; i++; if (!depth) { parts.push(s.slice(from, i - 1)); break; } }
    else if (two === '[[') { link++; i++; } else if (two === ']]') { link = Math.max(0, link - 1); i++; }
    else if (s[i] === '|' && depth === 1 && !link) { parts.push(s.slice(from, i)); from = i + 1; }
  }
  const o = {}; for (const p of parts.slice(1)) { const e = p.indexOf('='); if (e > 0) { const v = p.slice(e + 1).trim(); if (v) o[p.slice(0, e).trim().toLowerCase()] = v; } }
  return o;
}
/** Plain words from article source. */
export function words(w = '') {
  let s = w.replace(/<ref\b[^>]*\/>|<ref\b[\s\S]*?<\/ref>/gi, '').replace(/<br\s*\/?>/gi, '\n');
  for (let i = 0; i < 6 && /\{\{/.test(s); i++) s = s.replace(/\{\{([^{}]*)\}\}/g, (_, t) => { const [n, ...a] = t.split('|'); return /^\s*(cite|efn|sfn|citation|small image|flagicon|cn|refn|as of|when|update)/i.test(n) ? ' ' : a.filter((x) => !/^\s*\w+\s*=/.test(x)).join(' ').trim() || n; });
  return text(s.replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/^\s*\*\s*/gm, ''));
}
const GROUND = /army|ground force|land force|marine|infantry|armou?r|artillery|mechani[sz]ed|motori[sz]ed|national guard|territorial|airborne|paratroop|special (operations|forces|force)|commando|cavalry|\btank\b|ranger|engineer|brigade|regiment|battalion|division|corps\b|gendarm|border guard|ground/i;
const OTHER = /air (?:force|national guard|combat|mobility)|\bnavy\b|naval|aerospace|coast guard|space force|air wing|fighter|squadron|aviation|cadet|police|submarine|fleet|missile (wing|squadron)|rocket force|band\b/i;
/** A unit that its article says still exists, or a reason it was left out. */
export function unit(title, box) {
  const dates = words(box.dates || ''), branch = words(box.branch || ''), type = words(box.type || ''), role = words(box.role || '');
  if (!/present|current|today|\bnow\b/i.test(dates)) return { out: /\d{4}/.test(dates) ? 'ended' : 'no-dates' };
  // "Soviet Union (1941-1991), Russia (1991-present)": take the country that goes with "present", otherwise the last.
  const where = words(box.country || '') || words(box.allegiance || ''), found = countriesIn(where), now = plain(where).search(/present|current/);
  const c = (now > 0 ? found.filter((f) => f.at < now) : found).at(-1)?.country || countryIn(branch) || countryIn(title);
  if (!c) return { out: 'no-country' };
  const about = `${branch} ${type} ${role}`;
  if (OTHER.test(branch) && !/army|marine|ground|land force/i.test(branch) || !GROUND.test(`${about} ${title}`) || /squadron|\bwing\b|\bfleet\b|\bband\b|\bmusic\b|cadet|^august 1st|adventure corps|corvette|bomber|fighter|assault aviation|air and air defen[cs]e forces|command air force|navy air force|main .*directorate|joint operations command|\bunit 61398|^HM[A-Z]{1,2}S |\bV?M[A-Z]{1,4}-\d|\bHM[A-Z]*-\d|aircraft group|air (?:national guard|control|base|station|refuel|lift|group|task force)|airlift|naval|^camp |^fort /i.test(title) || /aviation (?:division|regiment)/i.test(title) && !/army/i.test(branch)) return { out: 'not-ground' };
  // "Vilnius (1919–1939), Ciechanów (2022–present)": keep the home marked present, and drop earlier or forward ones in brackets.
  let home = (box.garrison || '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, '');
  const kept = /(?:^|\)|\n|<br ?\/?>)([^()\n]*)\((?:[^()]*[–-]\s*)?present\)/i.exec(home)?.[1]; if (kept && /[A-Z]/.test(kept)) home = kept;
  home = home.replace(/\([^()]*(?:forward|former|previous|histor|until|\d{4}\s*[–-]\s*\d{4})[^()]*\)/gi, ' ');
  const links = [...home.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim()).filter((l) => !/^(file|image):/i.test(l));
  const ownAt = /\{\{\s*coord\s*\|([^{}]*)\}\}/i.exec(box.coordinates || home)?.[1];
  // Homes written without a link: "Panama City, Florida" or "Fort Benning, Georgia" can still name an article.
  const line = words(home).split('\n')[0].replace(/[.;].*$/, '').split(',').map((x) => x.trim()).filter(Boolean), guess = line.length && line[0].length < 45 && !/\d{3}/.test(line[0]) ? [...(line.length > 1 ? [`${line[0]}, ${line[1]}`] : []), line[0]] : [];
  const one = (s, n = 80) => s.split('\n').filter(Boolean).slice(0, 2).join(', ').slice(0, n) || null;
  return { id: 'gu-' + plain(title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name: title.replace(/ \([^()]*\)$/, ''), country: c, branch: one(branch), type: one(type), size: one(words(box.size || '')), home: one(words(home), 120), links: links.slice(0, 4), guess, coord: ownAt ? coord(ownAt) : null, partOf: one(words(box.command_structure || '')), url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_')).replace(/%2C/g, ',') };
}
export function coord(t) {
  const a = t.split('|').map((x) => x.trim()), v = [], got = [];
  for (const x of a) { if (/^-?\d+(\.\d+)?$/.test(x)) v.push(+x); else if (/^[NSEW]$/i.test(x)) { got.push((v[0] + (v[1] || 0) / 60 + (v[2] || 0) / 3600) * (/[SW]/i.test(x) ? -1 : 1)); v.length = 0; } else break; }
  const p = got.length === 2 ? got : v.length >= 2 ? v.slice(0, 2) : null;
  return p && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? p.map((x) => +x.toFixed(3)) : null;
}

const FACILITY = /\b(fort|camp|base|barracks|garrison|cantonment|armou?ry|station|training|kaserne|caserma|depot|lines|cfb|raf|arsenal|proving ground|kazarma|headquarters|citadel|castle|centre|center|field)\b/i;
const far = (a, c) => { const r = Math.PI / 180, x = Math.sin((a.lat - c[2]) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(c[2] * r) * Math.sin((a.lon - c[3]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
export const baseKey = (s) => plain(s).replace(/[^a-z0-9]+/g, ' ').trim();
/** Gives a unit its home position: its own coordinates, else the first linked place that has some, else a known base or a place of that name in its own country. */
export function place(u, at, bases = {}) {
  // The middle of a province is nobody's home, so those stay without a position.
  const usable = (l) => at[l] && !/^(country|adm1st|state|satellite)/.test(at[l].type || '') && !(/\b(oblast|province|governorate|region|krai|county|prefecture|league)$/i.test(l) && !/,/.test(l) && !(/ county$/i.test(l) && ['CN', 'KP'].includes(u.country))); // "Belogorsk, Amur Oblast" is a town, and Asian counties are small enough
  const near = (c, times, more) => far(c, COUNTRIES[u.country]) < COUNTRIES[u.country][4] * times + more;
  // "Kensington" for a South African unit is the wrong Kensington, unless the home names a country itself.
  const fits = (c) => c.country || near(c, 3, 600) || countryIn(u.home || '');
  let name = null, c = u.coord ? { lat: u.coord[0], lon: u.coord[1] } : null, base = !!c;
  for (const l of c ? [] : u.links) if (usable(l) && fits(at[l])) { c = at[l]; name = l; break; }
  for (const l of c ? [] : [...u.links, ...(u.guess || [])]) if (bases[baseKey(l)]) { c = bases[baseKey(l)]; name = l; base = true; break; }
  for (const l of c ? [] : u.guess || []) if (usable(l) && (!at[l].country || at[l].country === u.country) && near(at[l], 2.5, 300)) { c = at[l]; name = l; break; }
  base ||= FACILITY.test(name || '') && !/^(city|adm)/.test(c?.type || '');
  Object.assign(u, c ? { lat: +c.lat.toFixed(3), lon: +c.lon.toFixed(3), radiusKm: base ? 4 : /^adm2nd/.test(c.type || '') ? 25 : / county$/i.test(name || '') ? 30 : 8, precision: base ? 'base' : 'town', baseCountry: c.country || null } : { lat: null, lon: null, radiusKm: null, precision: 'none', baseCountry: null });
  Object.assign(u, { status: 'active', last: null }); // last: a dated place away from home, which this source never gives
  delete u.links; delete u.coord; delete u.guess;
}

/** Tanks per country from the separate list of tanks by country. */
export function tankTable(src) {
  const out = {};
  for (const t of article(src).tables) {
    const col = columns(t.rows); if (!col || t.path.some((h) => GONE.test(h.toLowerCase()))) continue;
    const head = t.rows[col.from - 1].map((c) => (c?.text || '').toLowerCase()), who = head.findIndex((h) => /country|operator|user|nation/.test(h));
    const qty = head.findIndex((h, i) => i !== who && H.qty.test(h)); if (qty < 0) continue;
    const seen = new Set();
    for (const r of t.rows.slice(col.from)) {
      const k = countryIn((who >= 0 ? r[who]?.text : '') || '') || countryIn([...t.path].reverse()[0] || ''); if (!k || !r[qty] || seen.has(r[qty])) continue; seen.add(r[qty]);
      const c = count(r[qty].text), o = (out[k] ||= { lo: 0, hi: 0, unknown: 0 }); if (c.n === null) o.unknown++; else { o.lo += c.lo; o.hi += c.hi; }
    }
  }
  return out;
}

/** The newest month of the UN's count of uniformed people by contributor and mission. */
export function peacekeepers(rows) {
  const keys = Object.keys(rows[0] || {}), find = (re) => keys.find((k) => re.test(k));
  const who = find(/iso.*3|isocode3|m49|contributing.*(country|iso)|^country/) , mission = find(/mission_acronym|mission/), when = find(/date|month|as_of/), sums = keys.filter((k) => /^(fe)?male(_personnel)?$/.test(k)), n = sums.length === 2 ? sums : [find(/personnel_count|^count|total|number/)].filter(Boolean), kind = find(/personnel_type|category|type/), name = find(/contributing_country$|country_name|contributing_country|^country/);
  if (!who || !mission || !when || !n.length) return null;
  const asOf = rows.map((r) => r[when].slice(0, 10)).sort().at(-1), sum = {};
  for (const r of rows) {
    if (r[when].slice(0, 10) !== asOf || kind && /police|expert.*police|civil/i.test(r[kind])) continue; // soldiers, observers and staff officers only
    const k = BY3[r[who]] || countryIn(r[name] || r[who]); if (!k) continue;
    const key = `${k}|${r[mission]}`; sum[key] = (sum[key] || 0) + n.reduce((x, c) => x + (+r[c].replace(/,/g, '') || 0), 0);
  }
  return { asOf, rows: Object.entries(sum).filter(([, v]) => v).map(([key, v]) => { const [country, m] = key.split('|'); return { country, where: MISSIONS[m] || null, mission: m, n: v }; }) };
}

export const MAIN = ['tank', 'ifv', 'apc', 'armored', 'spg', 'towed', 'mlrs', 'mortar', 'antitank'];
/** How much is known, as numbers, for the world and for each country. */
export function coverage({ people, equipment, units, abroad }) {
  const by = {};
  for (const [k, c] of Object.entries(COUNTRIES)) by[k] = { name: c[0], forces: true, active: null, equipmentTypes: 0, typesWithNumber: 0, tanks: null, units: 0, unitsPlaced: 0, unitsInArea: 0, abroad: 0 };
  for (const c of people?.countries || []) { by[c.country].active = c.active; if (c.noRegularForces) by[c.country].forces = false; }
  for (const [k, e] of Object.entries(equipment?.countries || {})) {
    if (!e) continue; const t = Object.entries(e.totals).filter(([x]) => MAIN.includes(x) || x === 'artillery').map(([, v]) => v);
    by[k].equipmentTypes = t.reduce((n, x) => n + x.types, 0); by[k].typesWithNumber = t.reduce((n, x) => n + x.types - x.unknown, 0);
    // The second list is mostly undated and often older, so it only fills in for a country whose own list has no number.
    const a = e.totals.tank?.n != null ? e.totals.tank : null, b = e.tanksSecondSource?.hi ? e.tanksSecondSource : null, t2 = a || b;
    const o = e.official?.tank, all = [t2, o && { lo: o, hi: o, unknown: 0 }].filter(Boolean);
    if (all.length) by[k].tanks = { lo: Math.min(...all.map((x) => x.lo)), hi: Math.max(...all.map((x) => x.hi)), unknownTypes: t2?.unknown ?? 0, basis: a ? 'own list' : b ? 'older list' : 'government report' };
  }
  for (const u of units?.units || []) { by[u.country].units++; if (u.precision === 'base' || u.precision === 'town') by[u.country].unitsPlaced++; else if (u.lat !== null) by[u.country].unitsInArea++; }
  for (const d of abroad?.deployments || []) if (by[d.country]) by[d.country].abroad += d.n;
  const v = Object.entries(by), armed = v.filter(([, c]) => c.forces), sum = (f) => v.reduce((n, [, c]) => n + f(c), 0), miss = (f) => armed.filter(([, c]) => !f(c)).map(([k]) => k);
  return { world: { countries: v.length, withForces: armed.length, withStrength: armed.filter(([, c]) => c.active).length, active: { lo: sum((c) => c.active?.lo || 0), hi: sum((c) => c.active?.hi || 0) }, withEquipment: armed.filter(([, c]) => c.equipmentTypes).length, equipmentTypes: sum((c) => c.equipmentTypes), typesWithNumber: sum((c) => c.typesWithNumber), withTankCount: armed.filter(([, c]) => c.tanks).length, tanks: { lo: sum((c) => c.tanks?.lo || 0), hi: sum((c) => c.tanks?.hi || 0) }, withUnits: armed.filter(([, c]) => c.units).length, units: sum((c) => c.units), unitsPlaced: sum((c) => c.unitsPlaced), unitsInArea: sum((c) => c.unitsInArea), troopsAbroadListed: sum((c) => c.abroad) },
    noRegularForces: v.filter(([, c]) => !c.forces).map(([k]) => k), missing: { strength: miss((c) => c.active), equipment: miss((c) => c.equipmentTypes), units: miss((c) => c.units) }, countries: by };
}
