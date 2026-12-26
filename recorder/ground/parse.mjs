// Turns public pages about ground forces into records. No network here, so all of it can be tested.
import fs from 'node:fs';
import { tables, notes, text } from './html.mjs';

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
  let s = raw.replace(/(\d)[,\u2009 ](?=\d{3}(?!\d))/g, '$1').replace(/[−‒–—]/g, '-');
  if (!/\d/.test(s)) return { ...NONE };
  s = s.replace(/\b\d+(\.\d+)?[ -]?(mm|km|cm|tons?|tonnes?|kg|th|st|nd|rd|%)\b/gi, ' ').replace(/\b(in|since|as of|by|from|until|during|before|after|late|early|mid)[ -]+(19|20)\d\d\b/gi, ' ')
    .replace(/\((as of )?[^()\d]*(19|20)\d\d\)/gi, ' ').replace(/\b\d{1,2} (january|february|march|april|may|june|july|august|september|october|november|december)\b( \d{4})?/gi, ' ').replace(/\b(january|february|march|april|may|june|july|august|september|october|november|december)( \d{1,2},)? (19|20)\d\d\b/gi, ' ');
  let stored = null;
  const notInUse = '(?:in |into |held in |kept in |are |)(?:storage|store\\b|stored|reserves?\\b|mothball)';
  const take = (re) => { s = s.replace(re, (m, a) => { stored = (stored || 0) + +a; return ' '; }); };
  take(new RegExp(`(?:\\+ ?)?(\\d+)\\+? (?:more |others? |units? |vehicles? |tanks? |additional )?${notInUse}`, 'gi'));
  take(/(?:in storage|in reserve|storage|reserve|stored) ?[:=-] ?~?(\d+)/gi);
  s = s.replace(/(?:\+ ?)?\d+\+? (?:more |others? |additional |units? )?(?:are |were |to be |have been |)(?:on order|ordered|planned|delivered|pledged|donated|lost|destroyed|captured|retired|upgraded|expected|under delivery|awaiting|modernized|modernised|being)[^\n,;)]*/gi, ' ');
  s = s.replace(/\b[A-Za-z]+-?\d[\w./-]*|\b\d+[A-Za-z][\w-]*/g, ' '); // names such as M1A2, T-72 and 2S19
  const approx = /~|≈|\bc\.|\bca\.|circa|about|around|approx|est\b|estimated|some|roughly|up to/i.test(s), more = /\d\+|over|more than|at least|>/i.test(s);
  const pick = (t) => { const m = /(\d+)(?: ?- ?(\d+)(?!\d))?/.exec(t); if (!m) return null; const a = +m[1], b = m[2] ? +m[2] : a; return b < a ? [a, a] : [a, b]; };
  const done = (r) => (r[1] > 200000 ? { ...NONE, unsure: true } : { n: Math.round((r[0] + r[1]) / 2), lo: r[0], hi: r[1], stored, approx: approx || r[0] !== r[1], ...(more ? { orMore: true } : {}) });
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

const H = { qty: /quantity|\bnumbers?\b|in service|inventory|\bunits\b|amount|\btotal\b|in use|\bstock|^active$|operational|^no\.?$|^#$|^qty|strength|^count/, name: /^(name|model|vehicle|weapon|equipment|system|designation|item|platform|title|weapon name|tank)\b/, type: /^(type|class|role|category|description|function|roles)\b/, origin: /origin|country|manufactur/, notes: /note|status|comment|remark|detail|service|description/ };
function columns(rows) {
  const n = rows.findIndex((r, i) => i < 3 && r.filter((c) => c?.th).length >= 3 || i === 0 && r.length >= 3);
  if (n < 0) return null;
  const heads = rows[n].map((c) => (c?.text || '').toLowerCase().replace(/\n/g, ' ')), find = (re, not) => heads.findIndex((h, i) => re.test(h) && !not?.includes(i));
  let name = find(H.name), type = find(H.type, [name]);
  if (name < 0) { name = type >= 0 ? type : 0; if (name === type) type = -1; }
  const qty = heads.findIndex((h, i) => i !== name && H.qty.test(h) && !/order|serial|number of (crew|barrel|rocket)|calib|introduc|entered|year/.test(h));
  return { from: n + 1, name, type, qty, origin: find(H.origin, [name]), notes: find(H.notes, [name, type, qty]) };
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

export function equipment(html, now = Date.now()) {
  const foot = notes(html), items = [], skipped = {};
  for (const t of tables(html)) {
    if (t.path.some((h) => GONE.test(h.toLowerCase())) || !t.rows.length) continue;
    const col = columns(t.rows); if (!col) continue;
    let group = ''; const counted = new Set(), seen = new Map();
    for (const row of t.rows.slice(col.from)) {
      const distinct = new Set(row.filter(Boolean));
      if (distinct.size === 1 && row.length > 1) { group = row[0].text; continue; } // a full-width row is a heading
      if (row.filter((c) => c?.th).length >= 3) continue; // headings repeated
      const name = row[col.name]?.text.split('\n')[0].slice(0, 90).trim(); if (!name) continue;
      const typeText = col.type >= 0 ? row[col.type]?.text || '' : '';
      const kind = classify(typeText) || classify(group) || [...t.path].reverse().map(classify).find(Boolean) || (GONE.test(group.toLowerCase()) ? 'skip' : null);
      if (!kind || kind === 'skip' || GONE.test(group.toLowerCase())) { skipped[kind || 'unknown'] = (skipped[kind || 'unknown'] || 0) + 1; continue; }
      const q = col.qty >= 0 ? row[col.qty] : null, noteText = col.notes >= 0 ? row[col.notes]?.text || '' : '';
      if (/^\W*(retired|withdrawn|out of service|no longer in|on order|phased out|cancelled|planned|future)/i.test(noteText) || /^\W*(retired|withdrawn|on order|planned|tbd)/i.test(q?.text || '')) { skipped.notInService = (skipped.notInService || 0) + 1; continue; }
      const shared = q && counted.has(q); // one number that covers several rows is counted once
      const c = q && !shared ? count(q.text) : { ...NONE };
      if (q && /\d/.test(q.text)) counted.add(q);
      const allStored = /storage|reserve stock|stored/i.test([...t.path, group].join(' '));
      if (allStored && c.n !== null) { c.stored = (c.stored || 0) + c.n; c.n = c.lo = c.hi = 0; }
      const d = dated(q?.refs.length ? q.refs : row.flatMap((x) => x?.refs || []), foot, now);
      const key = `${kind}|${name}|${q?.text}`; if (seen.has(key) && row[col.name] === seen.get(key) && shared) continue; seen.set(key, row[col.name]);
      items.push({ kind, name, origin: col.origin >= 0 ? row[col.origin]?.text.split('\n').filter(Boolean).slice(0, 3).join(', ').slice(0, 60) || null : null, ...c, ...(shared ? { withRowAbove: true } : {}), said: c.unsure ? q.text.replace(/\n/g, '; ').slice(0, 120) : undefined, year: d.year, by: d.by });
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
/** The table of active, reserve and paramilitary strength. */
export function strengthTable(html, now = Date.now()) {
  const foot = notes(html), out = {};
  for (const t of tables(html)) {
    const n = t.rows.findIndex((r) => r.some((c) => /active/i.test(c?.text || ''))); if (n < 0) continue;
    const h = t.rows[n].map((c) => (c?.text || '').toLowerCase()), at = (re) => h.findIndex((x) => re.test(x) && !/per|1,?000|%/.test(x));
    const [who, active, reserve, para] = [at(/country|state|nation/), at(/active/), at(/reserve/), at(/paramilitary/)];
    if (active < 0) continue;
    for (const r of t.rows.slice(n + 1)) {
      const k = countryIn(r[who < 0 ? 0 : who]?.text || ''); if (!k || out[k] || r[active]?.th) continue;
      const d = dated(r.flatMap((c) => c?.refs || []), foot, now);
      out[k] = { active: whole(r[active].text), reserve: whole(r[reserve]?.text), paramilitary: whole(r[para]?.text), year: d.year, by: d.by };
    }
  }
  return out;
}

const factText = (x) => (typeof x === 'string' ? x : x?.text ?? Object.values(x || {}).map((v) => v?.text || '').join('; ')).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const num = (a, m) => Math.round(parseFloat(a.replace(/,/g, '')) * (m ? 1e6 : 1));
/** One country of the CIA World Factbook, whose last edition is from early 2026. */
export function factbook(j) {
  const mil = j['Military and Security'] || {}, get = (re) => { const k = Object.keys(mil).find((x) => re.test(x)); return k ? factText(mil[k]) : ''; };
  const name = factText(j.Government?.['Country name']?.['conventional short form'] || '') || factText(j.Government?.['Country name']?.['conventional long form'] || '');
  const people = get(/personnel strength/i), forces = get(/^Military and security forces/i), abroad = get(/^Military deployments/i), gear = get(/equipment inventor/i);
  const yr = (s) => { const y = [...s.matchAll(/\((20\d\d)\)/g)].map((m) => +m[1]); return y.length ? Math.max(...y) : null; };
  const m = /(?:approximately|estimated|about|up to|over|roughly)?[^\d(;]{0,40}?(\d[\d,.]*)( million)?(?: ?(?:-|–|to) ?(\d[\d,.]*)( million)?)?/i.exec(people);
  const lo = m ? num(m[1], m[2] || (!m[2] && m[4] && !/,/.test(m[1]))) : null, hi = m ? (m[3] ? num(m[3], m[4]) : lo) : null;
  const none = /no regular (military|armed)|no (standing )?(military|armed forces|army)\b/i.test(forces);
  const land = /(\d[\d,]*) (?:\w+ ){0,2}(?:Army|Ground Forces?|Land Forces?|Ground)\b/.exec(people);
  return { name, people: lo === null || none && lo < 50 ? null : { lo, hi: Math.max(lo, hi), year: yr(people), said: people.slice(0, 400), army: land ? +land[1].replace(/,/g, '') : null }, none, forces: forces.slice(0, 300), gear: gear ? { said: gear.slice(0, 500), year: yr(gear) } : null, abroad: factAbroad(abroad), abroadSaid: abroad.slice(0, 600) };
}
/** "200 Lebanon (UNIFIL); up to 1,600 Iraq (2024)" */
export function factAbroad(s) {
  const year = [...s.matchAll(/\((20\d\d)\)/g)].map((m) => +m[1]).pop() || null, out = [];
  for (const part of s.split(/;|\(20\d\d\)/)) {
    const m = /(?:^|\s)(\d[\d,]*)(?:-(\d[\d,]*))? (?:\w+ (?:troops|personnel) )?(?:in |to |the )*((?:[A-Z][\p{L}'-]+)(?: (?:and|of|the|[A-Z][\p{L}'-]*))*) ?(?:\(([^()]*)\))?/u.exec(part); if (!m) continue;
    const where = countryIn(m[3]); if (!where) continue;
    out.push({ n: whole(m[2] || m[1]), where, mission: m[4]?.slice(0, 60) || null, year });
  }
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
export function infobox(src) {
  const at = src.search(/\{\{\s*Infobox military unit/i); if (at < 0) return null;
  src = src.replace(/<!--[\s\S]*?-->/g, '');
  const s = src.slice(src.search(/\{\{\s*Infobox military unit/i)); const parts = []; let depth = 0, link = 0, from = 0;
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
  for (let i = 0; i < 6 && /\{\{/.test(s); i++) s = s.replace(/\{\{([^{}]*)\}\}/g, (_, t) => { const [n, ...a] = t.split('|'); return /^\s*(cite|efn|sfn|citation|small image|flagicon|cn|refn|as of|when)/i.test(n) ? ' ' : a.filter((x) => !/^\s*\w+\s*=/.test(x)).join(' ').trim() || n; });
  return text(s.replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/^\s*\*\s*/gm, ''));
}
const GROUND = /army|ground force|land force|marine|infantry|armou?r|artillery|mechani[sz]ed|motori[sz]ed|national guard|territorial|airborne|paratroop|special (operations|forces|force)|commando|cavalry|\btank\b|ranger|engineer|brigade|regiment|battalion|division|corps\b|gendarm|border guard|ground/i;
const OTHER = /air force|\bnavy\b|naval|aerospace|coast guard|space force|air wing|fighter|squadron|aviation|cadet|police|submarine|fleet|missile (wing|squadron)|rocket force|band\b/i;
/** A unit that its article says still exists, or a reason it was left out. */
export function unit(title, box) {
  const dates = words(box.dates || ''), branch = words(box.branch || ''), type = words(box.type || ''), role = words(box.role || '');
  if (!/present|current|today|\bnow\b/i.test(dates)) return { out: /\d{4}/.test(dates) ? 'ended' : 'no-dates' };
  // "Soviet Union (1941-1991), Russia (1991-present)": take the country that goes with "present", otherwise the last.
  const where = words(box.country || '') || words(box.allegiance || ''), found = countriesIn(where), now = plain(where).search(/present|current/);
  const c = (now > 0 ? found.filter((f) => f.at < now) : found).at(-1)?.country || countryIn(branch) || countryIn(title);
  if (!c) return { out: 'no-country' };
  const about = `${branch} ${type} ${role}`;
  if (OTHER.test(branch) && !/army|marine|ground|land force/i.test(branch) || !GROUND.test(`${about} ${title}`) || /squadron|air wing|\bfleet\b|\bband\b|cadet/i.test(title)) return { out: 'not-ground' };
  const home = (box.garrison || '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, ''), links = [...home.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim()).filter((l) => !/^(file|image):/i.test(l));
  const ownAt = /\{\{\s*coord\s*\|([^{}]*)\}\}/i.exec(box.coordinates || home)?.[1];
  const one = (s, n = 80) => s.split('\n').filter(Boolean).slice(0, 2).join(', ').slice(0, n) || null;
  return { id: 'gu-' + plain(title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name: title.replace(/ \([^()]*\)$/, ''), country: c, branch: one(branch), type: one(type), size: one(words(box.size || '')), home: one(words(home), 120), links: links.slice(0, 4), coord: ownAt ? coord(ownAt) : null, partOf: one(words(box.command_structure || '')), url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_')).replace(/%2C/g, ',') };
}
export function coord(t) {
  const a = t.split('|').map((x) => x.trim()), v = [], got = [];
  for (const x of a) { if (/^-?\d+(\.\d+)?$/.test(x)) v.push(+x); else if (/^[NSEW]$/i.test(x)) { got.push((v[0] + (v[1] || 0) / 60 + (v[2] || 0) / 3600) * (/[SW]/i.test(x) ? -1 : 1)); v.length = 0; } else break; }
  const p = got.length === 2 ? got : v.length >= 2 ? v.slice(0, 2) : null;
  return p && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? p.map((x) => +x.toFixed(3)) : null;
}

/** Gives a unit its home position from its own coordinates or the first linked place that has some. */
export function place(u, at) {
  const own = u.coord, link = own ? null : u.links.map((l) => [l, at[l]]).find(([, c]) => c && !/^(country|adm1st|adm2nd|state|satellite)/.test(c.type || ''));
  const c = own ? { lat: own[0], lon: own[1] } : link?.[1];
  const town = c && /^city|^adm3rd/.test(c.type || '');
  Object.assign(u, c ? { lat: +c.lat.toFixed(3), lon: +c.lon.toFixed(3), radiusKm: town ? 8 : 4, precision: town ? 'town' : 'base', baseCountry: c.country || null } : { lat: null, lon: null, radiusKm: null, precision: 'none', baseCountry: null });
  delete u.links; delete u.coord;
}

/** Tanks per country from the separate list of tanks by country. */
export function tankTable(html) {
  const out = {};
  for (const t of tables(html)) {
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
  const who = find(/iso.*3|isocode3|m49|contributing.*(country|iso)|^country/) , mission = find(/mission_acronym|mission/), when = find(/date|month|as_of/), n = find(/personnel_count|^count|total|number|personnel$/), kind = find(/personnel_type|category|type/), name = find(/contributing_country$|country_name|contributing_country|^country/);
  if (!who || !mission || !when || !n) return null;
  const asOf = rows.map((r) => r[when].slice(0, 10)).sort().at(-1), sum = {};
  for (const r of rows) {
    if (r[when].slice(0, 10) !== asOf || kind && /police|expert.*police|civil/i.test(r[kind])) continue; // soldiers, observers and staff officers only
    const k = BY3[r[who]] || countryIn(r[name] || r[who]); if (!k) continue;
    const key = `${k}|${r[mission]}`; sum[key] = (sum[key] || 0) + (+r[n].replace(/,/g, '') || 0);
  }
  return { asOf, rows: Object.entries(sum).filter(([, v]) => v).map(([key, v]) => { const [country, m] = key.split('|'); return { country, where: MISSIONS[m] || null, mission: m, n: v }; }) };
}

export const MAIN = ['tank', 'ifv', 'apc', 'armored', 'spg', 'towed', 'mlrs', 'mortar', 'antitank'];
/** How much is known, as numbers, for the world and for each country. */
export function coverage({ people, equipment, units, abroad }) {
  const by = {};
  for (const [k, c] of Object.entries(COUNTRIES)) by[k] = { name: c[0], forces: true, active: null, equipmentTypes: 0, typesWithNumber: 0, tanks: null, units: 0, unitsPlaced: 0, abroad: 0 };
  for (const c of people?.countries || []) { by[c.country].active = c.active; if (c.noRegularForces) by[c.country].forces = false; }
  for (const [k, e] of Object.entries(equipment?.countries || {})) {
    if (!e) continue; const t = Object.entries(e.totals).filter(([x]) => MAIN.includes(x) || x === 'artillery').map(([, v]) => v);
    by[k].equipmentTypes = t.reduce((n, x) => n + x.types, 0); by[k].typesWithNumber = t.reduce((n, x) => n + x.types - x.unknown, 0);
    const a = e.totals.tank?.n != null ? e.totals.tank : null, b = e.tanksSecondSource?.hi ? e.tanksSecondSource : null;
    if (a || b) by[k].tanks = { lo: Math.min(...[a, b].filter(Boolean).map((x) => x.lo)), hi: Math.max(...[a, b].filter(Boolean).map((x) => x.hi)) };
  }
  for (const u of units?.units || []) { by[u.country].units++; if (u.lat !== null) by[u.country].unitsPlaced++; }
  for (const d of abroad?.deployments || []) if (by[d.country]) by[d.country].abroad += d.n;
  const v = Object.entries(by), armed = v.filter(([, c]) => c.forces), sum = (f) => v.reduce((n, [, c]) => n + f(c), 0), miss = (f) => armed.filter(([, c]) => !f(c)).map(([k]) => k);
  return { world: { countries: v.length, withForces: armed.length, withStrength: armed.filter(([, c]) => c.active).length, active: { lo: sum((c) => c.active?.lo || 0), hi: sum((c) => c.active?.hi || 0) }, withEquipment: armed.filter(([, c]) => c.equipmentTypes).length, equipmentTypes: sum((c) => c.equipmentTypes), typesWithNumber: sum((c) => c.typesWithNumber), withTankCount: armed.filter(([, c]) => c.tanks).length, tanks: { lo: sum((c) => c.tanks?.lo || 0), hi: sum((c) => c.tanks?.hi || 0) }, withUnits: armed.filter(([, c]) => c.units).length, units: sum((c) => c.units), unitsPlaced: sum((c) => c.unitsPlaced), troopsAbroadListed: sum((c) => c.abroad) },
    noRegularForces: v.filter(([, c]) => !c.forces).map(([k]) => k), missing: { strength: miss((c) => c.active), equipment: miss((c) => c.equipmentTypes), units: miss((c) => c.units) }, countries: by };
}
