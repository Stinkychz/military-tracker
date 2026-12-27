// Squadrons and their home bases, from the unit lists in the Wikipedia articles named in squadron-articles.json.
// A home base says where a unit belongs, never where its aircraft are today.
import { HOLD_DAYS, kindOf } from './fleets.mjs';
import { linksIn, sections, strip } from './wikitable.mjs';

const GONE = /\b(?:former|formerly|retired|histor\w*|inactive|disbanded|deactivated|decommissioned|previous|past|future|planned|world war|accidents|incidents|see also|references|notes|losses|cadre)\b/i;
const BASE = /air ?base|naval station|joint base|\bair ?port|airfield|\bair ?station|\b(?:RT)?A?FB\b|\bBAN\b|\bField\b|\bANGS\b|\bAB\b|\bCamp [A-Z]|\bFort [A-Z]|Air Force Plant|Air (?:Force )?Academy|\bAcademy Asghar|\bAFS\b|\bBase\b|\bRAF [A-Z]|\bRNAS |\bRAAF Base|\bN(?:AS|AWS|AF|S)\b|\bMCAS\b|heliport|aerodrome|air force station|air force base|air reserve|joint reserve base|naval base|flugplatz|fliegerhorst|\bCGAS\b|\bINS\b/i;
// A designation needs a number in it, which keeps intelligence, support and security squadrons out.
const DESIGNATED = /[A-Z][A-Za-z/]{0,4}[- ]?\d|\d{3}|Typhoon|Rafale|Gripen|Hawkeye|Voyager|Wedgetail|Globemaster|Atlas|Hercules|Lightning|Wildcat|Merlin|Apache|Chinook|Puma|Dhruv|Chetak|Cheetah|Hawk|Tejas|Jaguar|Mirage|Reaper|Heron|Lynx|Panther|Dauphin|Falcon|Tornado|Harrier|Super Mushshak|Alouette|Gazelle|Caravan/;
const UNIT = /squadron|\bSQN?\b|escadr|\bgroup|wing\b|flight|\bmira\b|batt|regiment|brigade|geschwader|laivue|division|centre|center|school|^\d+(?:st|nd|rd|th|º|ª|°)?\b/i;
const NOT_FLYING = /returned from|operating location|Dvina|Pechora|Strela|Patriot|NASAMS|\bZSU|\bSAM\b|missile|associate to|maintenance|logistic|ground support|police|test facility/i;
const BY_TYPE = [['trainer', /\bHawk\b|Tutor\b|\bJuno\b|Prefect|Phenom T|Alpha Jet|\bL-39|\bT-(?:4|6|7|38|41|45|50|346|345)[A-Z]*\b|\bPC-(?:7|9|21)|Tucano|\bSF-?\.?260|\bCJ-6|Mushshak|\bK-8|\bG ?120|Kiran|Zl[ií]n/], ['transport', /\b(?:[HLM]?C-|CN[- ])(?:17|130|5|27|37|40|160|212|235|295|390)(?:[A-Z]{1,3})?\b|Globemaster|\bAn-(?:2|12|22|24|26|32|72|74|124)[A-Z]*\b|\bY-[789]\b|King Air|Gulfstream|Learjet|Falcon \d|Boeing 7\d7|A3[1234]\d|Dornier 228|Do ?228|\bLet L-410|Casa|Cessna|Fokker|Envoy/i]];
const NOT_A_UNIT = /^(?:with|commandant|BA \d|unknown|future)\b|unnamed/i;
// Links to articles that don't exist, where the base has one under another name.
const ALIAS = { 'BAN Landivisiau': 'Landivisiau Naval Air Base', 'BAN Lann-Bihoué': 'Lorient South Brittany Airport', 'BAN Hyères': 'Toulon–Hyères Airport', 'BAN Lanvéoc-Poulmic': 'Lanvéoc-Poulmic', 'Ching Chuan Kang Air Base': 'Taichung International Airport', 'Phú Cat Airport': 'Phu Cat Airport' };
const tidy = (s) => s.replace(/\s*¦\s*/g, ', ').replace(/\s*[*†‡^]+$/, '').replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '').trim();

const unit = (name, base, title, aircraft, group, role = '') => {
  // When the types don't say what the unit does, its own name usually does.
  const row = { type: aircraft, variant: '', role: `${role} ${name}`, group: '', section: group, uncrewed: /\bM?Q-\d|\buav\b|unmanned|drone|remotely|Reaper|Heron|Hermes \d|Wing Loong|\bCH-4|\bGJ-\d|\bWZ-\d|Eitan|Camcopter|Bayraktar|\bRQ-|\bTB-?2/i.test(`${aircraft} ${role} ${name}`) && !/F-\d/.test(aircraft) };
  const n = tidy(name).replace(/^[|\s]+/, '').replace(/^No\.(?=\d)/, 'No. ');
  const kind = kindOf(row);
  return { name: (/^\d+$/.test(n) ? `No. ${n} Squadron` : n).slice(0, 90), aircraft: tidy(aircraft.replace(/^[|\s]+/, '')).slice(0, 160), kind: kind === 'other' ? BY_TYPE.find(([, re]) => re.test(aircraft))?.[0] || kind : kind, base: tidy(base.replace(/^[|\s]+|^\d+SQ\s/, '')).slice(0, 90), baseTitle: ALIAS[title] || title };
};

/** Units in tables that have a column for the unit, one for its base and one for its aircraft. */
export function fromTables(wikitext) {
  const out = [];
  for (const { path, grid } of sections(wikitext)) {
    if (path.some((p) => GONE.test(p) && !/active|current/i.test(p.replace(/inactive/i, '')))) continue;
    const h = grid.findIndex((r) => new Set(r.map((c) => c?.text)).size > 2);
    if (h < 0) continue;
    const names = grid[h].map((c) => c?.text.toLowerCase() || ''), col = (...res) => res.map((re) => names.findIndex((n) => re.test(n))).find((i) => i >= 0) ?? -1;
    const at = { unit: col(/^squadron|^flying squadron/, /^brigade name/, /^combat wing/, /^(?:aviation )?unit\b(?! numbers)|^name/, /^regiment/), base: col(/^(?:home ?)?base\b|airbase|air base|\bbase$/, /^station/, /^location|^garrison/), craft: col(/aircraft/, /^equipment/, /^type$/, /^model$/), status: col(/^status/), role: col(/^role/) };
    if (at.unit < 0 || at.base < 0 || at.craft < 0 || new Set([at.unit, at.base, at.craft]).size < 3) continue;
    for (const r of grid.slice(h + 1)) {
      const v = (i) => (i >= 0 && r[i] ? r[i].text : '');
      let craft = v(at.craft);
      // Some lists give the whole history of a unit in one cell.
      const now = craft.match(/(?:current|active|operational)(?:ly)?\s*:\s*(.*)/i);
      if (now) craft = now[1].split(/\b(?:retired|former|future|planned)\b[^:]*:/i)[0]; else if (/^(?:retired|former)\b.*:|^inactive/i.test(craft)) continue;
      if (/inactive|disbanded|closed|former/i.test(v(at.status)) || new Set(r.map((c) => c?.text)).size < 3) continue;
      if (!v(at.unit) || !v(at.base) || !DESIGNATED.test(craft) || NOT_FLYING.test(craft)) continue;
      out.push(unit(v(at.unit), v(at.base), r[at.base].links.find((l) => BASE.test(l)) || v(at.base).split(/[,/]/).map((x) => x.trim()).findLast((x) => BASE.test(x)) || null, craft, path.join(' / '), v(at.role)));
    }
  }
  return out;
}

/** Units in nested bullet lists. A unit without a base of its own takes the one of the wing it stands under. `aircraft` holds the article titles of aircraft types. */
export function fromLists(wikitext, aircraft) {
  const out = [], heads = [];
  let stack = [];
  const text = clean(wikitext);
  for (const line of text.split('\n')) {
    const h = line.match(/^(={2,6})\s*(.*?)\s*\1\s*$/);
    if (h) { heads.length = Math.min(heads.length, h[1].length - 2); heads[h[1].length - 2] = h[2]; stack = []; continue; }
    const m = line.match(/^([*#:]+)\s*(.*)/);
    if (!m || heads.some((x) => x && GONE.test(strip(x)))) { if (line.trim() && !m) stack = []; continue; }
    const depth = m[1].length, links = linksIn(m[2]);
    stack.length = Math.min(stack.length, depth - 1);
    const own = links.find((l) => BASE.test(l)) || null, up = own || stack.findLast((x) => x) || heads.map((x) => x && linksIn(x).find((l) => BASE.test(l))).findLast(Boolean) || null;
    stack[depth - 1] = own;
    const types = links.filter((l) => aircraft.has(l));
    if (!types.length || !up || GONE.test(strip(m[2])) || NOT_FLYING.test(strip(m[2]))) continue;
    const plain = strip(m[2]);
    const name = tidy(plain.split(/\s[–—-]\s|[,(:;]|\s(?:with|at|operating|flying|equipped)\s/)[0]);
    if (!UNIT.test(name) || name.length < 4) continue;
    const shown = [...m[2].matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g)].filter((x) => aircraft.has(x[1].trim())).map((x) => strip(x[2] || x[1]));
    out.push(unit(name, up.replace(/ \([^)]*\)$/, ''), up, [...new Set(shown)].join(', '), heads.filter(Boolean).map(strip).join(' / ')));
  }
  return out;
}

const clean = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '');
const bullets = (t) => clean(t).split('\n').map((l) => l.match(/^[*#:]+\s*(.*)/)?.[1]).filter(Boolean);
/** The lines under headings that match, down to the next heading. */
function under(wikitext, re) {
  const out = []; let on = 0;
  for (const l of clean(wikitext).split('\n')) {
    const h = l.match(/^(={2,6})\s*(.*?)\s*\1\s*$/);
    if (h) { if (on && h[1].length > on && !GONE.test(h[2]) && !/United States|foreign|NATO/i.test(h[2])) continue; on = re.test(strip(h[2])) && !GONE.test(h[2]) ? h[1].length : 0; } else if (on) out.push(l);
  }
  return out.join('\n');
}
const baseLink = (s) => linksIn(s).find((l) => BASE.test(l)) || linksIn(s)[0] || null;

/** Lists of units with a base and types in brackets, in the three layouts used by the articles on Korea and Japan. */
export function fromBrackets(wikitext) {
  const out = [];
  for (const line of bullets(wikitext)) {
    const text = strip(line.replace(/\{\{ill\|([^|}]*)[^}]*\}\}/g, '$1'));
    let m;
    if ((m = text.match(/^(.*?), based at ([^(]+?) \(([^)]+)\)$/)) && DESIGNATED.test(m[3])) out.push(unit(m[1], m[2], baseLink(line.split(/based at/)[1] || ''), m[3], ''));
    else if (/\{[^}]*\}\s*\(/.test(line)) { // base - unit {role} (types), unit {role} (types)
      const [base, rest] = [line.slice(0, line.indexOf(' - ')), line.slice(line.indexOf(' - ') + 3)];
      for (const u of rest.matchAll(/([^,;(){}]*?Regiment)\s*\{([^}]*)\}\s*\(([^)]*)\)/g)) out.push(unit(u[1].includes('??') ? `${u[2]} regiment, number unknown` : u[1], strip(base), baseLink(base), strip(u[3]), '', u[2]));
    } else if ((m = text.match(/^(.*?) \((.*?Air Base): (.*?)\)?$/))) { // wing (base: 201SQ, types; 203SQ, types)
      for (const part of m[3].split(';')) {
        const [first, ...types] = part.split(',').map((x) => x.trim()), named = /^\d+SQ/.test(first);
        const craft = (named ? types : [first, ...types]).join(', ');
        if (DESIGNATED.test(craft)) out.push(unit(named ? `${first.replace(/SQ.*/, '')} Squadron, ${m[1]}` : m[1], m[2], baseLink(line.slice(line.indexOf('(['))), craft, m[1]));
      }
    }
  }
  return out;
}

/** An article about one base, whose section on units reads "unit – aircraft". */
export function fromBase(wikitext, title, wanted = '^(?:based )?units') {
  const out = [];
  for (const line of bullets(under(wikitext, new RegExp(wanted, 'i')))) {
    const m = strip(line).match(/^(.*?)\s*(?:\s[–—-]\s|\s(?:with|flying|which flies) the?\s?|\swith\s)(.*)$/);
    if (!m || !UNIT.test(m[1]) || GONE.test(m[1]) || !DESIGNATED.test(m[2]) || NOT_FLYING.test(m[0])) continue;
    out.push(unit(m[1], title, title, m[2].split(/\bbased in\b/i)[0].replace(/^the /, ''), ''));
  }
  return out;
}

/** Units and bases without aircraft types; the unit's name says what it does. `bases` turns a base number into an article title. */
export function fromNames(wikitext, bases = {}) {
  const out = [];
  if (Object.keys(bases).length) {
    for (const line of bullets(wikitext)) {
      const m = strip(line).match(/^(.*?)(?: \([^)]*\))? at (BA \d+)/);
      if (m && bases[m[2]]) out.push(unit(m[1], bases[m[2]], bases[m[2]], '', '', FRENCH.find(([re]) => re.test(m[1]))?.[1] || ''));
    }
    return out;
  }
  for (const { grid } of sections(wikitext)) {
    const names = grid[0]?.map((c) => c?.text.toLowerCase()) || [], at = names.indexOf('unit'), base = names.indexOf('name');
    if (at < 0 || base < 0) continue;
    for (const r of grid.slice(1)) for (const l of new Set(r[at]?.links || [])) {
      if (/aviation|squadron/i.test(l) && UNIT.test(l) && !GONE.test(r.at(-1)?.text || '')) out.push(unit(l, r[base].text, r[base].links[0] || null, '', '', RUSSIAN.find(([re]) => re.test(l))?.[1] || ''));
    }
  }
  return out;
}
const FRENCH = [[/chasse|rafale/i, 'fighter'], [/drone/i, 'drone'], [/ravitaillement/i, 'tanker'], [/h.licopt/i, 'helicopter'], [/transport/i, 'transport']];
const RUSSIAN = [[/fighter/i, 'fighter'], [/heavy bomber/i, 'bomber'], [/bomber|assault|attack/i, 'attack'], [/helicopter/i, 'helicopter'], [/refuel/i, 'tanker'], [/transport/i, 'transport'], [/reconn/i, 'reconnaissance']];

/** A table of wings with their base and squadron numbers, joined to a list that gives each squadron's aircraft. */
export function fromWings(wikitext) {
  const types = {}, out = [];
  for (const l of bullets(wikitext)) { const m = strip(l).match(/^(\d+) Squadron \(([^)]*)\)/); if (m && DESIGNATED.test(m[2])) types[m[1]] = m[2]; }
  for (const { grid } of sections(wikitext)) {
    const names = grid[0]?.map((c) => c?.text.toLowerCase()) || [], at = names.indexOf('squadrons'), base = names.indexOf('location');
    if (at < 0 || base < 0) continue;
    for (const r of grid.slice(1)) for (const m of (r[at]?.text || '').matchAll(/No\. (\d+) Squadron/g)) if (types[m[1]] && !out.some((u) => u.name === m[0])) out.push(unit(m[0], r[base].text.split(',')[0], r[base].links[0] || null, types[m[1]], ''));
  }
  return out;
}

/** A table with one row per airfield: name, position and the aircraft kept there. */
export function fromAirfields(wikitext) {
  const out = [], deg = (d, m, s) => Math.round((+d + m / 60 + s / 3600) * 1e4) / 1e4;
  for (const { grid } of sections(wikitext)) {
    const names = grid[0]?.map((c) => c?.text.toLowerCase()) || [], at = names.indexOf('aircraft'), base = names.indexOf('name'), where = names.indexOf('location');
    if (at < 0 || base < 0 || where < 0) continue;
    for (const r of grid.slice(1)) {
      const p = r[where]?.text.match(/(\d+)°(\d+)['′](\d+)["″]N (\d+)°(\d+)['′](\d+)["″]E/), craft = r[at]?.text || '';
      if (p && DESIGNATED.test(craft)) out.push({ ...unit(`Units at ${r[base].text}`, r[base].text, null, craft.replace(/^composite (?:unit|unt)\s*/i, ''), ''), lat: deg(p[1], p[2], p[3]), lon: deg(p[4], p[5], p[6]) });
    }
  }
  return out;
}

const READERS = { table: (p) => fromTables(p.text), list: (p, o, craft) => fromLists(p.text, craft), brackets: (p) => fromBrackets(p.text), base: (p) => fromBase(p.text, p.title), names: (p, o) => fromNames(p.text, o.bases), wings: (p) => fromWings(p.text), airfields: (p) => fromAirfields(p.text) };
/**
 * What each article says now. `state` keeps, per article, the last good list: if an edit removes more than a third of an article's units,
 * the old list stays until the short one has stood for a week, as for the fleet counts.
 */
export function readSquadrons(map, pages, craft, state = {}, now = 0) {
  const next = {};
  for (const [country, list] of Object.entries(map)) for (const [title, service, how, opt = {}] of list) {
    const p = pages[title], id = `${country}|${title}`, old = state[id], key = `${RULES}:${how}:${JSON.stringify(opt)}`;
    const units = (p ? READERS[how](p, opt, craft) : []).filter((u) => !NOT_A_UNIT.test(u.name) && (!opt.only || new RegExp(opt.only, 'i').test(u.name)));
    const link = p && { title: p.title, url: `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(p.title.replace(/ /g, '_'))}&oldid=${p.rev}`, edited: p.edited, ...(opt.asOf && { asOf: opt.asOf }) };
    const shrunk = old?.units.length && (!units.length || (old.key === key && units.length < old.units.length * 0.67));
    const since = shrunk ? old.since || now : null;
    if (shrunk && (!units.length || now - since < HOLD_DAYS * 86400)) next[id] = { ...old, since };
    else if (units.length) next[id] = { country, service, key, link, units };
  }
  return next;
}
/** Raise when the reading rules change. */
const RULES = 1;
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const slug = (s) => plain(s).replace(/\u0111/g, 'd').replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '');

/** One list of units with their home bases, from what the articles say and where the bases are ({ title: [lat, lon] }). */
export function homeBases(articles, where = {}, listed = {}) {
  const units = [], sources = [], seen = new Map(), ids = new Set();
  for (const a of Object.values(articles)) {
    const source = sources.push(a.link) - 1;
    // A list often links a base only the first time it names it.
    const linked = Object.fromEntries(a.units.filter((u) => u.baseTitle).map((u) => [u.base, u.baseTitle]));
    for (const u of a.units) {
      const key = `${a.country}|${slug(plain(u.name).replace(/^the |["“”].*?["“”]/g, ''))}`, old = seen.get(key) || [];
      // The same unit can stand in two articles: the first wins. Within one article it can have several bases, or a row for each type.
      if (old.some((x) => x.source !== source) && !/unknown/.test(u.name)) continue;
      const same = old.find((x) => x.homeBase.name === u.base);
      if (same) { if (u.aircraft && !same.aircraft.includes(u.aircraft)) same.aircraft = `${same.aircraft}, ${u.aircraft}`.slice(0, 160); continue; }
      const at = u.lat !== undefined ? [u.lat, u.lon] : where[u.baseTitle || linked[u.base]] || listed[a.country]?.[bare(u.baseTitle || u.base.split(/[,/]/).at(-1))] || null;
      let id = `sq-${a.country.toLowerCase()}-${slug(u.name)}`.slice(0, 80);
      if (ids.has(id)) id = `${id}-${slug(u.base)}`;
      for (let n = 2, first = id; ids.has(id); n++) id = `${first}-${n}`;
      ids.add(id);
      const out = { id, name: u.name, country: a.country, operator: u.operator || (/naval/i.test(u.name) ? 'Navy' : /\barmy\b/i.test(u.name) ? 'Army' : a.service), kind: u.kind, aircraft: u.aircraft, homeBase: { name: u.base, lat: at?.[0] ?? null, lon: at?.[1] ?? null }, source, ...(u.holds && { holds: u.holds }), ...(u.most && { most: u.most }) };
      units.push(out); seen.set(key, [...old, out]);
    }
  }
  return { units, sources };
}
const bare = (s) => slug(s.replace(/\b(?:international|air ?base|airbase|airport|air force base)\b/gi, ''));
/** Positions from an article that lists airfields with coordinates, by plain name, for bases that have no article of their own. */
export function listedPlaces(wikitext) {
  const out = {};
  for (const row of wikitext.split(/\n\|-/)) {
    const c = row.match(/\{\{coord\|(\d+)\|(\d+)\|([\d.]+)\|([NS])\|(\d+)\|(\d+)\|([\d.]+)\|([EW])/i);
    if (!c) continue;
    const at = [(+c[1] + c[2] / 60 + c[3] / 3600) * (/s/i.test(c[4]) ? -1 : 1), (+c[5] + c[6] / 60 + c[7] / 3600) * (/w/i.test(c[8]) ? -1 : 1)].map((n) => Math.round(n * 1e4) / 1e4);
    for (const cell of row.split('\n|').slice(1, 4)) { const k = bare(strip(cell)); if (/[a-z]{4}/.test(k)) out[k] ??= at; }
  }
  return out;
}
export const baseTitles = (articles) => Object.values(articles).flatMap((a) => a.units.map((u) => u.baseTitle).filter(Boolean));
