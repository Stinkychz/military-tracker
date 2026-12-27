#!/usr/bin/env node
// Lists every navy's and coast guard's ships from Wikipedia's monthly bulk copy, with radio and IMO numbers and home ports from Wikidata.
// Submarines are left out; they have their own list. Needs no account and no AI. Writes <out>/ships.json and <out>/ships/state.json.
// Usage: node recorder/roster/ships/build.mjs --out _roster [--force] [--index <downloaded index>] [--where <file that keeps the page map and texts between tries>]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { UA } from '../../lib/http.mjs';
import { readJson, writeJson } from '../../lib/store.mjs';
import { findPages, latestDump, readPages } from './dump.mjs';
import { isSub, readFleet } from './wiki.mjs';
import { readArticle } from './article.mjs';
import { PREFIX, bare, slug } from './names.mjs';
import { visits } from './visits.mjs';
import { setHomes } from './homes.mjs';
import { portArticle } from './homeports.mjs';
import { placeIn } from './reports.mjs';

const here = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
export function parsePages(text) {
  return text.split('\n').filter((l) => l.trim() && l[0] !== '#').map((l) => {
    const [country, operator, list] = l.split('|').map((s) => s.trim());
    return { country, operator, pages: list.split(' + ').map((p) => { const m = p.trim().match(/^([?~]*)(.*?)(?: \[only: (.*?)\])?(?: \[not: (.*?)\])?$/); return { title: m[2], checked: m[1].includes('?'), bullets: m[1].includes('~'), only: m[3] || '', not: m[4] || '' }; }) };
  });
}
export { bare, slug };
/** "Arleigh Burke-class destroyer" and "Arleigh Burke class (Flight II)" give the same key. */
export const classKey = (s) => slug(s.replace(/\(.*?\)/g, ' ').replace(/^\s*\d+['’]\s*/, '').replace(/[-\s]class.*$/i, '').replace(/^.*?((?:type|project) [\w-]+).*$/i, '$1'));

const KINDS = [
  ['carrier', /aircraft carrier|helicopter carrier|drone carrier|\bcv[nh]?\b/i],
  ['amphib', /amphibi|landing|assault ship|dock ship|\bl[hps][dat]\b|\blc[acmuvt]+p?\b|transport dock|hovercraft/i],
  ['mine', /mine|mcm/i],
  ['support', /auxiliar|support|replenish|supply|tanker|oiler|tug|tender|survey|research|hydrograph|oceanograph|hospital|training|icebreaker|salvage|rescue|cargo|transport|repair|buoy|barge|floating|dry ?dock|yacht|sail|schooner|ferry|intelligence|spy|surveillance ship|command ship|lifeboat|store|pontoon|dredg|diving|torpedo (?:recovery|trials)|missile range|degaussing|logistic|ammunition|sealift|prepositioning|crane|launch\b/i],
  ['patrol', /patrol|cutter|gunboat|interceptor|fast attack|missile boat|torpedo boat|speed ?boat|rhib|\brib\b|inflatable|river|inshore|coastal|fac\b|opv|boat|craft|guard/i],
  ['surface', /destroyer|frigate|corvette|cruiser|battleship|warship|combatant|littoral/i],
];
export function kindOf(type, cls, group, operator) {
  for (const s of [type, cls, group]) { if (!s) continue; if (KINDS[5][1].test(s)) return 'surface'; for (const [k, re] of KINDS) if (re.test(s)) return k; }
  return /coast ?guard|border|police|sea guard|maritime (?:safety|security|enforcement)/i.test(operator) ? 'patrol' : 'ship';
}
const WEAPON = /\d ?mm\b|ciws|phalanx|goalkeeper|rubezh|oerlikon|marlin|oto melara|bofors|machine gun|dshkm|camouflage|howitzer|^\d+$|^[–—-]*$/i;
const JUNK = /^ex[- ]|\b(?:response|survey|security|life|speed|rubber|assault) ?boat$|^mark \d|^\d{1,3} [A-Z][a-z]|^project\b|icebreakers$|\b(?:oy|gmbh|shipyards?|ship marine)$|^(?:helicopter|gas mask|mv5|nulka|navy|used by.*|unknown name|vessels? .*)$|constructed in|\b(boats|vessels|ships|class|classes|commissioned|delivered|donated|battalion|academy|naval base|hq|harrier|rifle|carbine|pistol|helmet|automatkarbin|no data|on order|to be confirmed|details|series|list of|patrol boat|patrol craft|tons|used in|sea pole|cutter boat|warfare|bastion|body armou?r)\b|^(?:hc|mh|hh|ka|an|mi|ch)-\d+|^antonov|^(?:project|type) [\w.-]+$|\d(?:\.\d)? ?m ribs?|^\d+ ?x |^(?:one|two|three|four|five|six|several|a|the|based|former|patrol|type)\b(?! \w*$)|^(?:usa|uk|spain|france|germany|italy|china|russia|turkey|netherlands|norway)$|\d(?:-ft|-foot|m\b|ft\b)|^type$/i;
const DIGITS = /^[\p{L}\p{N}][\p{L}\p{N}'’`´ʻ‘".,&/+() \-–№ʿʾ·ʼ]*$/u;

/** A class name that is really one ship: it starts with a ship prefix, or ends with its own hull number. */
export function lone(cls) {
  if (!cls || /class|type|project/i.test(cls)) return null;
  const m = cls.match(/^\|?\s*(.{3,40}?)\s*\(([A-Z]{1,4}[- ]?\d{1,4})\)$/);
  if (m) return { name: m[1].trim(), hull: m[2] };
  return /^[A-Z]{2,6} \p{Lu}/u.test(cls.replace(/^\|\s*/, '')) && PREFIX.test(slug(cls).replace(/-/g, ' ')) ? { name: cls.replace(/^\|\s*/, '').slice(0, 60), hull: '' } : null;
}
/** A class article also names the ships its builder sold. Those stand in the buyer's own list, so the builder's copy goes. */
export function dropExports(rows) {
  const owner = new Map();
  for (const r of rows) if (!r.linked) for (const u of r.found.units) if (bare(u.name).length > 4 && /\p{L}{4}/u.test(u.name)) (owner.get(bare(u.name)) || owner.set(bare(u.name), new Set()).get(bare(u.name))).add(r.country);
  for (const r of rows) if (r.linked) r.found.units = r.found.units.filter((u) => { if (r.country === 'CN' && u.nation && !/^(?:PRC|CHN|China)/i.test(u.nation)) return false; const o = owner.get(bare(u.name)); return !o || o.has(r.country); });
}
/** Lists that give "how many" in the column where others give the pennant number: the same single digit on many ships. */
function countsAsHulls(units) {
  const by = {}; for (const u of units) if (/^\d$/.test(u.hull.trim())) (by[u.hull.trim()] ||= new Set()).add(u.name);
  if (Object.values(by).some((n) => n.size > 3)) for (const u of units) if (/^\d$/.test(u.hull.trim())) u.hull = '';
}
const flat = (h) => slug(h || '').replace(/-/g, '');
/** Turns what the pages say into one row per ship. `art` gives readArticle's result for an article title. */
export function assemble(rows, art, today) {
  const units = [], fleets = [], seen = new Map(), doubt = [], dropped = { sub: 0, retired: 0, unchecked: 0, junk: 0, twice: 0 };
  for (const { country, operator, page, checked, found } of rows) {
    countsAsHulls(found.units);
    for (const u of found.units) {
      const name = u.name.replace(/^["“'|]+|["”'|]+$/g, '').replace(/\s+/g, ' ').trim(), a = u.article ? art(u.article) : null;
      if (!name || JUNK.test(name) || !DIGITS.test(name) || (/^\p{Ll}/u.test(name) && !/^el|^al/i.test(name)) || (/^\d{1,2}$/.test(name) && !u.hull) || WEAPON.test(/^\d+$/.test(u.type) ? '' : `${u.type} `) || (!/^\d+$/.test(name) && WEAPON.test(name))) { dropped.junk++; continue; }
      if (isSub([u.type, u.cls, a?.type || '', a?.cls || ''].join(' '))) { dropped.sub++; continue; }
      // An article can belong to an older ship of the same name, so an old ending proves nothing about a ship on a current list.
      if (a?.state === 'retired' && (checked || a.ended >= +today.slice(0, 4) - 6)) { dropped.retired++; continue; }
      if (checked && !(a?.state === 'active' && a.sure && (!a.as || slug(a.as).includes(bare(name).replace(/ /g, '-'))))) { if (!a || a.state === 'unknown') doubt.push({ country, operator, page, u, name }); dropped.unchecked++; continue; }
      const comm = +(u.comm.match(/\b(?:19|20)\d\d\b/) || [0])[0];
      const building = a?.state === 'building' || comm > +today.slice(0, 4) || /planned|expected|tbd|under construction/i.test(u.comm);
      let hull = u.hull.replace(/\s+/g, ' ').replace(/^[| ]+|[*†‡]+$/g, '').trim(); if (!/\d/.test(hull) || /^n\/a$/i.test(hull)) hull = '';
      const type = u.type || (u.cls.match(/class (.{4,})$/i) || [])[1] || a?.type || (/^(?:commissioned|current|non-commissioned|support|vessels|ships|fleet|equipment|active)/i.test(u.group) ? '' : u.group.replace(/\s*\(.*$/, ''));
      const cls = (u.cls && u.cls.length < 90 ? u.cls : '') || a?.cls || '';
      const reserve = /reserve|laid up|inactive|mothball/i.test(`${u.group} ${u.note}`) && !/reserve (?:force ships? )?activated/i.test(u.note);
      const row = {
        id: '', name, hull, type: type.slice(0, 80), class: cls, kind: kindOf(type, cls, u.group, operator), operator, country,
        status: building ? 'building' : reserve ? 'reserve' : /refit|overhaul|\brcoh\b|dry dock/i.test(u.note) ? 'maintenance' : 'active',
        mmsi: a?.mmsi || '', imo: a?.imo || '', homePort: (u.port || a?.port || '').replace(/^\W+/, '').slice(0, 70), home: null, article: a ? u.article : '', page, last: null, estimate: null, portLink: u.portLink, ownPort: a?.port || '',
      };
      const keys = [hull && `${country}|${operator}|${flat(hull)}|${bare(name)}`, `${country}|${operator}|${bare(name)}|${flat(hull)}`, u.article && a && `${country}|${u.article}`, !/^\d+$/.test(name) && `${country}|${operator}|${bare(name)}|*`].filter(Boolean);
      const old = keys.map((k) => seen.get(k)).find((o) => o && (!o.hull || !hull || flat(o.hull) === flat(hull) || (row.article && o.article === row.article)));
      if (old) { for (const k of ['hull', 'type', 'class', 'mmsi', 'imo', 'homePort', 'article', 'portLink', 'ownPort']) old[k] ||= row[k]; dropped.twice++; for (const k of keys) seen.set(k, old); continue; }
      for (const k of keys) seen.set(k, row);
      units.push(row);
    }
    for (const c of found.counts) {
      if (isSub(`${c.cls} ${c.type}`) || /helicopter|aircraft(?! carrier)|\bgun\b|\bmissile$|howitzer|vehicle|\btank\b/i.test(`${c.cls} ${c.type}`) || WEAPON.test((c.cls || c.type).trim()) || c.count > 400) continue;
      const one = c.count === 1 && !c.unnamed && lone(c.cls); // "USCGC Mackinaw: 1" names the ship itself
      if (one) { if (![...seen.keys()].some((k) => k.startsWith(`${country}|${operator}|${bare(one.name)}|`))) { const row = { id: '', ...one, type: (c.type || c.group || '').slice(0, 80), class: '', kind: kindOf(c.type, c.cls, c.group, operator), operator, country, status: 'active', mmsi: '', imo: '', homePort: '', home: null, article: '', page, last: null, estimate: null, portLink: '' }; seen.set(`${country}|${operator}|${bare(one.name)}|*`, row); units.push(row); } continue; }
      fleets.push({ country, operator, class: c.cls || c.type, type: c.type || c.group, kind: kindOf(c.type, c.cls, c.group, operator), count: c.count, page, unnamed: c.unnamed });
    }
  }
  // A list that mixes serving and former ships proves nothing by itself. Where another page counts a class at least as large, all its names still serve.
  const groups = new Map(); for (const d of doubt) { const k = `${d.country}|${d.operator}|${classKey(d.u.cls || d.u.type || d.u.group)}`; (groups.get(k) || groups.set(k, new Map()).get(k)).set(bare(d.name), d); }
  for (const [k, g] of groups) {
    const f = fleets.find((x) => `${x.country}|${x.operator}|${classKey(x.class)}` === k); if (!f || g.size > f.count) continue;
    for (const { country, operator, page, u, name } of g.values()) { if (seen.has(`${country}|${operator}|${bare(name)}|*`)) continue; dropped.unchecked--; units.push({ id: '', name, hull: u.hull, type: u.type || f.type, class: f.class, kind: kindOf(u.type, u.cls, u.group, operator), operator, country, status: 'active', mmsi: '', imo: '', homePort: '', home: null, article: '', page, last: null, estimate: null, portLink: '' }); }
  }
  // A class counted on one page and named ship by ship on another must not be added twice.
  const named = new Map(), left = [], told = new Set();
  for (const u of units) if (u.status !== 'building') for (const k of new Set([classKey(u.class || (/class/i.test(u.type) ? u.type : '')), bare(u.name)])) if (k) named.set(`${u.country}|${u.operator}|${k}`, (named.get(`${u.country}|${u.operator}|${k}`) || 0) + 1);
  for (const f of fleets) {
    const key = `${f.country}|${f.operator}|${classKey(f.class)}`;
    const n = f.unnamed ? f.count : f.count - (named.get(key) || 0);
    if (n <= 0 || told.has(key + f.count + f.page.replace(/.*/, '') + f.type)) continue;
    told.add(key + f.count + f.type); delete f.unnamed; left.push({ ...f, count: n });
  }
  const used = new Set();
  for (const u of units) {
    const base = `sh-${u.country.toLowerCase()}-`, tries = [u.hull && /\d/.test(u.hull) && slug(u.hull), slug(u.name), slug(`${u.name} ${u.hull}`), slug(`${u.operator} ${u.name} ${u.hull}`)].filter(Boolean);
    let id = tries.map((t) => base + t).find((x) => !used.has(x)); for (let i = 2; !id; i++) if (!used.has(`${base}${tries.at(-1)}-${i}`)) id = `${base}${tries.at(-1)}-${i}`;
    used.add(id); u.id = id;
  }
  return { units, fleets: left, dropped };
}

/** Small navies no article lists ship by ship, read by hand from the page each entry names. Used only while no list gives that country. */
export function addListed(units, fleets, listed) {
  const used = [];
  for (const l of listed) {
    if (units.some((u) => u.country === l.country && u.operator === l.operator) || fleets.some((f) => f.country === l.country && f.operator === l.operator)) continue;
    used.push(l);
    for (const [name, hull, cls, type] of l.ships || []) units.push({ id: `sh-${l.country.toLowerCase()}-${slug(hull || name)}`, name, hull: hull || '', type: type || '', class: cls || '', kind: kindOf(type || '', cls || '', '', l.operator), operator: l.operator, country: l.country, status: 'active', mmsi: '', imo: '', homePort: '', home: null, article: '', page: l.source, last: null, estimate: null, portLink: '' });
    for (const [count, cls, type] of l.counts || []) fleets.push({ country: l.country, operator: l.operator, class: cls, type, kind: kindOf(type, cls, '', l.operator), count, page: l.source });
  }
  return used;
}
/** Words of a place where a ship can lie alongside. A country, a province or an ocean is no place to put a ship. */
const COUNTRIES = (() => { const n = new Intl.DisplayNames('en', { type: 'region' }), A = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']; return new Set(A.flatMap((a) => A.map((b) => n.of(a + b)).filter((x) => x && x.length > 2)).map((x) => slug(x.replace(/ & /g, ' and ')))); })();
const PORTLIKE = /\b(port|harbou?r|naval (?:base|station)|dockyard|shipyard|bay|arriv\w+ (?:at|in)|dock\w+|moor\w+|berth\w+|anchored)\b/i;

async function sparql(query) {
  let err;
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(100e3) });
      if (!r.ok) throw new Error(`Wikidata answered ${r.status}`);
      return (await r.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
    } catch (e) { err = e; await new Promise((s) => setTimeout(s, i * 15000)); }
  }
  throw err;
}
/** Ships Wikidata names for navies whose articles list none. Nothing there says a ship still serves, so their status is unknown. */
const wikidataFill = (isos) => sparql(`SELECT ?s ?sLabel ?iso ?opLabel ?pennant ?mmsi ?imo ?tLabel WHERE { ?s wdt:P137 ?op . ?op wdt:P31/wdt:P279* ?k . VALUES ?k {wd:Q4508 wd:Q1353040} ?op wdt:P17/wdt:P297 ?iso . VALUES ?iso {${isos.map((x) => `"${x}"`).join(' ')}}
  OPTIONAL {?s wdt:P587 ?mmsi} OPTIONAL {?s wdt:P879 ?pennant} OPTIONAL {?s wdt:P458 ?imo} OPTIONAL {?s wdt:P31 ?t} OPTIONAL {?s wdt:P729 ?in} OPTIONAL {?s wdt:P571 ?made} FILTER NOT EXISTS {?s wdt:P730 ?gone} FILTER NOT EXISTS {?s wdt:P576 ?end}
  FILTER(BOUND(?mmsi) || YEAR(?in) > 1985 || YEAR(?made) > 1985) SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,fr,de,es,it,ru,ja". } }`);
/** One row per ship from the answer above. Classes and aircraft models are not ships. */
export function filled(list, found) {
  const seen = new Set(), out = [];
  for (const b of found) {
    const name = (b.sLabel || '').replace(/ \([^)]*\)$/, ''), type = b.tLabel || '';
    const c = list.find((x) => x.country === b.iso && slug(x.operator) === slug(b.opLabel || ''));
    if (!c || seen.has(b.s) || !name || /^Q\d+$/.test(name) || /class|model|aircraft/i.test(type) || /[- ]class\b/i.test(name) || isSub(type)) continue;
    seen.add(b.s);
    out.push({ id: `sh-${c.country.toLowerCase()}-${slug(name)}`, name, hull: b.pennant || '', type: type === 'ship' ? '' : type, class: '', kind: kindOf(type, '', '', c.operator), operator: c.operator, country: c.country, status: 'unknown', mmsi: b.mmsi || '', imo: b.imo || '', homePort: '', home: null, article: '', page: WD, last: null, estimate: null, portLink: '' });
  }
  return out.filter((u, i) => out.findIndex((x) => x.id === u.id) === i);
}
const WD = 'Wikidata';
const titleOf = (url) => decodeURIComponent(url.replace(/^https:\/\/en\.wikipedia\.org\/wiki\//, '')).replace(/_/g, ' ');
/** Radio (MMSI) and IMO numbers of ships run by navies and coast guards. Wikidata, CC0. */
const wikidataShips = () => sparql(`SELECT ?s ?sLabel ?iso ?pennant ?mmsi ?imo ?article WHERE { ?s wdt:P587 ?mmsi ; wdt:P137 ?op . ?op wdt:P31/wdt:P279* ?k . VALUES ?k {wd:Q4508 wd:Q1353040}
  OPTIONAL {?op wdt:P17/wdt:P297 ?iso} OPTIONAL {?s wdt:P879 ?pennant} OPTIONAL {?s wdt:P458 ?imo} OPTIONAL {?article schema:about ?s ; schema:isPartOf <https://en.wikipedia.org/>} FILTER NOT EXISTS {?s wdt:P730 ?gone}
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,fr,de,es,it,ru". } }`);
/** Radio call signs, for ships that hide their name but not their call sign. Also Wikidata, CC0. */
const wikidataCalls = () => sparql(`SELECT ?s ?sLabel ?iso ?pennant ?call ?article WHERE { ?s wdt:P2317 ?call ; wdt:P137 ?op . ?op wdt:P31/wdt:P279* ?k . VALUES ?k {wd:Q4508 wd:Q1353040}
  OPTIONAL {?op wdt:P17/wdt:P297 ?iso} OPTIONAL {?s wdt:P879 ?pennant} OPTIONAL {?article schema:about ?s ; schema:isPartOf <https://en.wikipedia.org/>} FILTER NOT EXISTS {?s wdt:P730 ?gone}
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,fr,de,es,it,ru". } }`);
/** Finds a ship in a Wikidata list by its article, else its hull number and name, else a name only one ship there has. `m` is the number looked for. */
export function finder(wd, final = (t) => t) {
  const byArt = new Map(wd.filter((x) => x.a).map((x) => [x.a, x])), byHull = new Map(wd.filter((x) => x.h).map((x) => [`${x.c}|${slug(x.h).replace(/-/g, '')}|${bare(x.n)}`, x])), byName = new Map();
  for (const x of wd) { const k = `${x.c}|${bare(x.n)}`; byName.set(k, byName.has(k) && byName.get(k)?.m !== x.m ? null : x); }
  return (u) => (u.article && byArt.get(final(u.article))) || byHull.get(`${u.country}|${slug(u.hull).replace(/-/g, '')}|${bare(u.name)}`) || (bare(u.name).length > 3 && /\p{L}{3}/u.test(u.name) ? byName.get(`${u.country}|${bare(u.name)}`) : null);
}
async function places(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 150) {
    const v = titles.slice(i, i + 150).map((t) => `<https://en.wikipedia.org/wiki/${encodeURI(t.replace(/ /g, '_')).replace(/'/g, '%27').replace(/>|</g, '')}>`).join(' ');
    for (const b of await sparql(`SELECT ?a ?c WHERE { VALUES ?a { ${v} } ?a schema:about ?s . ?s wdt:P625 ?c }`)) { const m = b.c.match(/Point\(([-\d.]+) ([-\d.]+)\)/); if (m) out[titleOf(b.a)] ||= [+(+m[2]).toFixed(3), +(+m[1]).toFixed(3)]; }
  }
  return out;
}

async function main() {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
  const out = arg('out'), stateFile = path.join(out, 'ships', 'state.json'), file = path.join(out, 'ships.json');
  const old = readJson(file, null), st = readJson(stateFile, {});
  const code = crypto.createHash('sha1').update(['build.mjs', 'wiki.mjs', 'article.mjs', 'dump.mjs', 'names.mjs', 'homeports.mjs', 'visits.mjs', 'reports.mjs', 'places.json', 'listed.json', 'added.json', 'homes.mjs', 'bases.json', 'pages.txt'].map((f) => here('./' + f)).join('\0')).digest('hex').slice(0, 12);
  const day = await latestDump();
  if (old && st.day === day && st.code === code && !process.argv.includes('--force')) { console.log(`Nothing new since the copy of ${day}`); return; }
  const today = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}`, conf = parsePages(here('./pages.txt'));
  const titles = [...new Set(conf.flatMap((c) => c.pages.map((p) => p.title)))];
  // One pass over the index keeps every title that could be a ship, a fleet or a navy; a second finds the few others.
  const likely = /\b(?:navy|naval|navies|coast ?guard|maritime|marine?|ships?|vessels?|cutter|boat|border|frigate|corvette|destroyer|cruiser|carrier|minehunter|minesweeper|minelayer|tanker|tug|yacht|icebreaker|tender|patrol|forces?|equipment|docks?|gunboat|hovercraft|class)\b|^(?:Type \d{2,4}|Project \d|USS|USNS|USCGC|USAV|HMS|HM[A-Z]{1,4}S|RFA|INS|ICGS|PNS|BNS|CGS|KRI|KN|KD|RSS|ROKS|JS|JDS|HNLMS|HDMS|HSwMS|HNoMS|NoCGV|KV|SPS|ARA|BAP|ARM|ARC|ORP|TCG|NRP|SLNS|BRP|LÉ|SAS|NNS|GNS|FGS|ROCS|CCGS|HTMS|IRIS|EML|SS|MV|GTS|MT|RV|TS|HMC|ICGV|KNS|BAE|QENS|FNS) |\((?:[A-Z]{1,4}[- ]?)?\d{1,4}\)$/i;
  const seenFile = arg('where'), want = new Set(titles), skipNs = /^(?:Category|File|Portal|Wikipedia|Book|Module|MediaWiki|Help|Template|Draft|TimedText)(?: talk)?:/;
  let where = seenFile && fs.existsSync(seenFile) ? new Map(readJson(seenFile, [])) : null;
  if (!where) { where = await findPages(day, (t) => want.has(t) || (likely.test(t) && !skipNs.test(t)), arg('index')); if (seenFile) writeJson(seenFile, [...where]); }
  const kept = seenFile && `${seenFile}.text`, text = kept ? readJson(kept, {}) : {}, read = async (list) => {
    let need = [...new Set(list)].filter((t) => t && !(t in text));
    for (let hop = 0; hop < 3 && need.length; hop++) {
      Object.assign(text, await readPages(day, need, where));
      need = need.map((t) => text[t]?.redirect).filter((t) => t && !(t in text));
    }
  };
  const page = (t) => { let p = text[t]; for (let i = 0; i < 3 && p?.redirect; i++) p = text[p.redirect]; return p && !p.redirect ? p : null; };
  await read(titles);
  const rows = [], missing = [], used = new Map();
  for (const c of conf) for (const p of c.pages) {
    const w = page(p.title); if (!w) { missing.push(p.title); continue; }
    used.set(w.title, w);
    const found = readFleet(w.text, { bullets: p.bullets, only: p.only ? new RegExp(p.only, 'i') : null, not: p.not ? new RegExp(p.not, 'i') : null, naval: !/nav(?:y|al)|coast|marit|marine|ships?|vessel|cutter/i.test(w.title) });
    rows.push({ country: c.country, operator: c.operator, page: w.title, checked: p.checked, found });
  }
  if (missing.length) console.log(`::warning::No such article: ${missing.join('; ')}`);
  const linked = rows.flatMap((r) => r.found.counts.filter((c) => c.goto).map((c) => ({ r, c })));
  await read(linked.map((x) => x.c.goto));
  for (const { r, c } of linked) {
    const w = page(c.goto); if (!w) continue;
    const got = readFleet(w.text).units.filter((u) => u.name && !u.bullet).map((u) => ({ ...u, cls: c.cls, type: c.type, group: c.group }));
    // The class article also lists ships still being built or sold, so it is used only when it agrees with the count.
    const mine = got.filter((u) => !u.comm || +(u.comm.match(/\b20\d\d|19\d\d/) || [0])[0] > 0);
    if (!mine.length || mine.length > c.count * 1.25 + 1) { console.log(`${w.title}: ${mine.length} ships named, ${c.count} counted; kept as a count`); continue; }
    used.set(w.title, w); rows.push({ country: r.country, operator: r.operator, page: w.title, checked: false, linked: true, found: { units: mine, counts: [] } });
  }
  dropExports(rows);
  // Ships in service that no article lists yet, read by hand from the navy's own news.
  const added = JSON.parse(here('./added.json'));
  for (const l of added) rows.push({ country: l.country, operator: l.operator, page: l.source, checked: false, found: { units: l.ships.map(([name, hull, cls, type]) => ({ name, hull, cls, type, group: '', port: '', portLink: '', article: '', comm: '', note: '' })), counts: [] } });
  await read(rows.flatMap((r) => r.found.units.map((u) => u.article)));
  const cache = new Map(), art = (t) => { if (!cache.has(t)) { const p = page(t); cache.set(t, p && /\{\{\s*Infobox[ _]ship/i.test(p.text) && !/^List of|-class |^Type \d/.test(p.title) ? readArticle(p.text, today) : null); } return cache.get(t); };
  if (kept) writeJson(kept, text);
  const { units, fleets, dropped } = assemble(rows, art, today);
  const hand = addListed(units, fleets, JSON.parse(here('./listed.json')));

  let wd = st.wikidata || [], calls = st.calls || [], ports = st.ports || {};
  try { wd = (await wikidataShips()).map((b) => ({ c: b.iso || '', n: b.sLabel || '', h: b.pennant || '', m: b.mmsi, i: b.imo || '', a: b.article ? titleOf(b.article) : '' })); } catch (e) { console.log(`::warning::Radio numbers from Wikidata not updated: ${e.message}`); }
  try { calls = (await wikidataCalls()).map((b) => ({ c: b.iso || '', n: b.sLabel || '', h: b.pennant || '', m: b.call, a: b.article ? titleOf(b.article) : '' })); } catch (e) { console.log(`::warning::Call signs from Wikidata not updated: ${e.message}`); }
  const missed = conf.filter((c) => !units.some((u) => u.country === c.country && u.operator === c.operator) && !fleets.some((f) => f.country === c.country && f.operator === c.operator));
  let fill = st.fill || [];
  try { fill = await wikidataFill([...new Set(missed.map((c) => c.country))]); } catch (e) { console.log(`::warning::Ships named only by Wikidata not updated: ${e.message}`); }
  const ids = new Set(units.map((u) => u.id)); units.push(...filled(missed, fill).filter((u) => !ids.has(u.id)));
  const final = (t) => page(t)?.title || t;
  const findRadio = finder(wd, final), findCall = finder(calls, final);
  for (const u of units) {
    const x = findRadio(u), y = findCall(u);
    if (x) { u.mmsi ||= x.m; u.imo ||= x.i; }
    if (y) u.call = y.m.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  const callTimes = {}; for (const u of units) if (u.call) callTimes[u.call] = (callTimes[u.call] || 0) + 1;
  for (const u of units) if (u.call && (callTimes[u.call] > 1 || !/^[A-Z0-9]{4,7}$/.test(u.call))) delete u.call;
  // One radio number on two ships means one of them is wrong, so neither keeps it.
  const times = {}; for (const u of units) if (u.mmsi) times[u.mmsi] = (times[u.mmsi] || 0) + 1;
  for (const u of units) if (times[u.mmsi] > 1 || !/^[2-7]\d{8}$/.test(u.mmsi)) u.mmsi = '';
  // What a ship's own article says about where it was on a day. A port the tracker knows is used first, then the place's own article.
  const told = units.filter((u) => u.article && page(u.article)).flatMap((u) => visits(page(u.article).text, u.name, today, ['CN', 'RU'].includes(u.country) ? 3650 : 400).map((v) => ({ u, v, known: placeIn(v.place) || (v.title && placeIn(v.title)) })));
  const wantSpots = [...new Set(told.filter((x) => !x.known && x.v.title && !COUNTRIES.has(slug(x.v.title)) && PORTLIKE.test(`${x.v.title} ${x.v.how}`)).map((x) => x.v.title).filter((t) => !(t in ports)))];
  try { Object.assign(ports, await places(wantSpots)); } catch (e) { console.log(`::warning::Positions of visited places not updated: ${e.message}`); }
  for (const { u, v, known } of told) {
    const at = known || (!COUNTRIES.has(slug(v.title)) && PORTLIKE.test(`${v.title} ${v.how}`) && ports[v.title] && { place: v.title, lat: ports[v.title][0], lon: ports[v.title][1], radiusKm: 8 }); if (!at) continue;
    (u.seen ||= []).push({ t: v.t, lat: at.lat, lon: at.lon, radiusKm: at.radiusKm, place: at.place, status: at.radiusKm > 8 ? 'underway' : v.status, how: 'report', source: 'Wikipedia, CC BY-SA 4.0', url: `https://en.wikipedia.org/wiki/${encodeURI(final(u.article).replace(/ /g, '_'))}` });
  }
  for (const u of units) u.portLink = portArticle(u.country, u.homePort) ?? u.portLink;
  const wantPorts = [...new Set(units.map((u) => u.portLink).filter((t) => t && !(t in ports)))];
  try { Object.assign(ports, await places(wantPorts)); } catch (e) { console.log(`::warning::Home port positions not updated: ${e.message}`); }
  for (const u of units) { const p = ports[u.portLink]; if (p) u.home = { lat: p[0], lon: p[1] }; delete u.portLink; if (u.article) u.article = final(u.article); }
  setHomes(units);

  const gen = Math.floor(Date.now() / 1000), pages = [...used.values()].map((p) => ({ name: p.title, url: `https://en.wikipedia.org/w/index.php?oldid=${p.revid}`, edited: p.edited.slice(0, 10), licence: 'CC BY-SA 4.0' }));
  pages.push(...[...hand, ...added].map((h) => ({ name: h.source, url: h.url, edited: h.asOf, licence: 'facts only' })));
  if (units.some((u) => u.page === WD)) pages.push({ name: WD, url: 'https://www.wikidata.org/', edited: new Date().toISOString().slice(0, 10), licence: 'CC0' });
  const at = new Map(pages.map((p, i) => [p.name, i]));
  for (const x of [...units, ...fleets]) { x.source = at.get(x.page); x.asOf = pages[x.source].edited; delete x.page; }
  const none = conf.filter((c) => !units.some((u) => u.country === c.country && u.operator === c.operator) && !fleets.some((f) => f.country === c.country && f.operator === c.operator) && !hand.some((h) => h.country === c.country && h.operator === c.operator)).map((c) => ({ country: c.country, operator: c.operator }));
  const result = { v: 1, generated: gen, textAsOf: today, sources: pages, idSources: [{ name: 'Wikidata', url: 'https://www.wikidata.org/', licence: 'CC0' }], units, fleets, noList: none, coverage: coverage(units, fleets) };
  const live = (r) => r.units.filter((u) => u.status !== 'building').length + r.fleets.reduce((s, f) => s + f.count, 0);
  // An edit that wrecks a page, or a changed layout, shows up as a sudden drop. Keep the last good list then.
  if (old && live(result) < 0.8 * live(old) && !process.argv.includes('--force')) { console.log(`::warning::The new list has ${live(result)} ships, the last one ${live(old)}. Keeping the last one.`); return; }
  writeJson(file, result); writeJson(stateFile, { day, code, wikidata: wd, calls, ports, fill });
  console.log(JSON.stringify({ day, named: units.length, counted: fleets.reduce((s, f) => s + f.count, 0), countries: result.coverage.length, mmsi: units.filter((u) => u.mmsi).length, call: units.filter((u) => u.call).length, home: units.filter((u) => u.home).length, noList: none.length, dropped }));
}
/** Per country: ships named one by one, ships known only as part of a class count, and how many have a dated place. */
export function coverage(units, fleets, now = Date.now()) {
  const by = {}; const row = (c) => (by[c] ||= { country: c, published: null, listed: 0, counted: 0, building: 0, located: 0, locatedWeek: 0 });
  for (const u of units) { const r = row(u.country); if (u.status === 'building') { r.building++; continue; } r.listed++; if (u.last) { r.located++; const t = typeof u.last.t === 'number' ? u.last.t * 1000 : Date.parse(u.last.t); if (now - t <= 7 * 86400e3) r.locatedWeek++; } }
  for (const f of fleets) row(f.country).counted += f.count;
  return Object.values(by).sort((a, b) => a.country.localeCompare(b.country));
}
if (import.meta.url === 'file://' + path.resolve(process.argv[1] || '')) await main();
