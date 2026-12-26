// Turns official US military sources into plain facts. No network here, so all of it can be tested offline.
import { plain } from '../official/parse.mjs';

const HULL = String.raw`(?:CVN|LHA|LHD|LPD|LSD|LCC|DDG|CG|LCS|FFG|SSBN|SSGN|SSN|ESB|ESD|MCM|AS|PC|WMSL|WMEC|WPC|WHEC|WAGB|T-A[A-Z]{0,3}|T-EP?F|T-ESB|EPF)[- ]\d{1,4}`;
/** Ships named with their hull number, submarines included: "USS Delaware (SSN 791)". */
export function shipsIn(text) {
  const out = new Map();
  for (const m of text.matchAll(new RegExp(String.raw`((?:USS|USNS|USCGC|PCU)\s+[A-Z][\w.'’-]*(?:\s+(?:[A-Z][\w.'’-]*|of|the))*)\s*\((${HULL})\)`, 'g')))
    out.set(m[2].replace(' ', '-'), { hull: m[2].replace(' ', '-'), name: m[1].replace(/\s+/g, ' ') });
  return [...out.values()];
}

// The map follows units, ships and forces, never a person, so a headline about somebody is not passed on.
const PERSON = /\b(sgt|sergeant|spc|specialist|pfc|pvt|private|cpl|corporal|lt|lieutenant|capt|captain|maj|major|col|colonel|gen|general|adm|admiral|cmdr|commander|ensign|petty officer|chief|nco|soldier|sailor|airman|marine|guardian|veteran|dad|mom|mother|father|brothers?|sisters?|wife|husband|family|retires?|promot\w+|hometown|career|journey|native|(?:po|hm|et|bm|mm)[1-3])\b(?!s\b)/i;
const TITLED = /\b(?:sgt|spc|pfc|pvt|cpl|lt|capt|maj|col|gen|adm|cmdr|sergeant|major general|colonel|admiral|petty officer)\b\.?\s+[A-Z]/;
const POSSESSIVE = /\b(his|her|she|he)\b/i;
export const aboutPerson = (title) => PERSON.test(title.replace(/\bmarine (corps|expeditionary|rotational|air|aircraft|littoral|division|regiment|logistics|wing|forces?)\b/gi, '').replace(/\bmajor (?=[a-z])/g, '').replace(/\b(central|southern|africa|european|pacific|general) command\b|\bcommand(?:er)?'?s? task\b/gi, '')) || TITLED.test(title) || POSSESSIVE.test(title);

const KINDS = [
  ['strike', /\b(air ?strikes?|strikes? (?:in|on|against|targets?)|kinetic strike|combat operations|intercept(?:s|ed)|shot down|disables? (?:[\w-]+ ){0,3}(?:tanker|vessel|ship))\b/i],
  ['deployment', /\b(deploy(?:s|ed|ing|ment|ments)?|redeploy\w*|rotation(?:s|al)?|relie(?:f in place|ves)|transfer of authority|homecoming|returns? (?:home|from)|sendoff|send-off|reinforce\w*)\b/i],
  ['port_visit', /\b(port (?:call|visit)|visits?|moor(?:s|ed)|homeport|home port|arriv(?:e|es|ed|al)|depart(?:s|ed|ure)?|gets? underway|pulls? into)\b/i],
  ['exercise', /\b(exercises?|live[- ]fire|wargame|drills?|bilateral|multinational|trilateral|joint training|interoperability)\b/i],
  ['basing', /\b(activat(?:es|ed|ion)|reactivat\w+|inactivat\w+|deactivat\w+|realign\w*|stand(?:s|ing)? up|new squadron|bed ?down)\b/i],
];
export const kindOf = (text) => KINDS.find(([, re]) => re.test(text))?.[0] || null;

/** Units a headline names outright, such as "3rd Cavalry Regiment" or "1st Brigade Combat Team, 101st Airborne Division". */
export function unitsIn(text) {
  const one = String.raw`\d{1,4}(?:st|nd|rd|th|d)\s+(?:[A-Z][\w-]*\s+){0,5}?(?:Regiment|Brigade Combat Team|Brigade|Battalion|Squadron|Wing|Group|Division|Company|Unit|Battery|Command)\b`;
  return [...new Set([...text.matchAll(new RegExp(`${one}(?:,\\s+${one})*`, 'g'))].map((m) => m[0].replace(/\s+/g, ' ')))];
}

// Units that write stories or run services rather than move: their location says nothing about forces.
const DESK = /public affairs|media|broadcast|AFN\b|visual information|combat camera|recruit|talent acquisition|medical (?:center|command)|hospital|health|dental|veterinary|corps of engineers|engineer district|contracting|history|museum|band\b|school|academy|college|university|exchange service|commissary|legal|chaplain|defense logistics|marksmanship|warfare center/i;
export const isDesk = (unit) => DESK.test(unit);

/** One DVIDS story, photo or video page: what day it shows, where, and which unit it is credited to. */
export function dvidsPage(html) {
  const cell = (n) => plain(html.match(new RegExp(`<td>\\s*${n}:\\s*</td>\\s*<td>([\\s\\S]*?)</td>`))?.[1] || '');
  const day = cell('Date Taken').match(/^(\d\d)\.(\d\d)\.(\d{4})$/), loc = cell('Location');
  if (!day || !loc) throw new Error('no date or location on the DVIDS page');
  const parts = loc.split(',').map((s) => s.trim());
  const units = [...html.matchAll(/<h3 class="the_unit">([\s\S]*?)<\/h3>/g)].flatMap((m) => [...m[1].matchAll(/<a href="\/unit\/[^"]+">([\s\S]*?)<\/a>/g)].map((u) => plain(u[1])).filter(Boolean));
  return { date: `${day[3]}-${day[1]}-${day[2]}`, place: parts.slice(0, -1).join(', '), country: parts.at(-1), units: [...new Set(units)] };
}
export function dvidsUnitFeed(html) {
  const id = html.match(/href="\/rss\/unit\/(\d+)"/)?.[1] || html.match(/\/rss\/unit\/(\d+)/)?.[1];
  if (!id) throw new Error('no feed on the unit page');
  return `https://www.dvidshub.net/rss/unit/${id}`;
}

const MONTH = 'January February March April May June July August September October November December'.split(' ');
const NAMES = { 'KOREA, REPUBLIC OF': 'KR', 'SOUTH KOREA': 'KR', 'KOREA, SOUTH': 'KR', 'CONGO, DEMOCRATIC REPUBLIC OF THE': 'CD', 'CONGO, REPUBLIC OF THE': 'CG', 'BAHAMAS, THE': 'BS', 'GAMBIA, THE': 'GM', BURMA: 'MM', 'COTE D\'IVOIRE': 'CI', 'MICRONESIA, FEDERATED STATES OF': 'FM',
  'TIMOR-LESTE': 'TL', 'BRITISH INDIAN OCEAN TERRITORY': 'IO', 'HOLY SEE': 'VA', 'CABO VERDE': 'CV', MACEDONIA: 'MK', 'TURKIYE': 'TR', TURKEY: 'TR', 'CONGO (BRAZZAVILLE)': 'CG', 'CONGO (KINSHASA)': 'CD', 'COTE DIVOIRE': 'CI', 'VIRGIN ISLANDS, U.S.': 'VI', SWAZILAND: 'SZ' };
const flat = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]+/g, ' ').trim();
/** The Pentagon's quarterly count of people by duty country. It counts where people are assigned, not where they are deployed. */
export function troops(rows, countries) {
  const asOf = rows.slice(0, 8).map((r) => String(r[0] ?? '')).join('\n').match(/As of (\w+) (\d+), (\d{4})/);
  const head = rows.findIndex((r) => r[1] === 'DUTY STATE / COUNTRY');
  const col = (from, name) => rows[head + 1].findIndex((x, i) => i >= from && x === name);
  const [active, reserve, civil] = ['ACTIVE DUTY', 'NATIONAL GUARD / RESERVE', 'APF DOD CIVILIAN'].map((n) => rows[head]?.indexOf(n));
  if (!asOf || head < 0 || [active, reserve, civil].some((i) => !(i > 1))) throw new Error('the troop count sheet has a new layout');
  const total = (at) => col(at, 'TOTAL'), service = ['ARMY', 'NAVY', 'MARINE CORPS', 'AIR FORCE', 'SPACE FORCE', 'COAST GUARD'];
  const byName = new Map(Object.entries(countries).map(([c, v]) => [flat(v[0]), c]));
  for (const [n, c] of Object.entries(NAMES)) byName.set(flat(n), c);
  const out = [], unmatched = []; let overseas = false, sum = 0, stated = null;
  for (const r of rows.slice(head + 2)) {
    if (r[0] === 'OVERSEAS') overseas = true;
    if (/^OVERSEAS TOTAL/.test(r[0] || '')) { stated = r[total(active)]; break; }
    const name = String(r[1] ?? '').trim().replace(/^ZZ-UNKNOWN$/, 'Location not given');
    if (!overseas || !name) continue;
    const activeDuty = r[total(active)] || 0, code = byName.get(flat(name)) || null;
    sum += activeDuty;
    if (!code) unmatched.push(name);
    const [label, lat, lon] = code ? countries[code] : [name, null, null];
    out.push({ country: code, name: label, lat, lon, activeDuty, services: Object.fromEntries(service.map((s) => [s, r[col(active, s)] || 0]).filter(([, n]) => n)), reserve: r[total(reserve)] || 0, civilians: r[total(civil)] || 0 });
  }
  if (out.length < 100 || stated !== sum) throw new Error(`troop counts don't add up: ${out.length} countries, ${sum} counted, ${stated} stated`);
  return { asOf: `${asOf[3]}-${String(MONTH.indexOf(asOf[1]) + 1).padStart(2, '0')}-${asOf[2].padStart(2, '0')}`, total: stated, unmatched, countries: out };
}

const SERVICE = { afr: 'Air Force Reserve', airNationalGuard: 'Air National Guard', armyNationalGuard: 'Army National Guard', usa: 'Army', usaf: 'Air Force', ussf: 'Space Force', usar: 'Army Reserve', usmc: 'Marine Corps', usmcr: 'Marine Corps Reserve', usn: 'Navy', usnr: 'Navy Reserve', uscg: 'Coast Guard', whs: 'Defense Department' };
const STATUS = { act: 'active', care: 'caretaker', semi: 'partly active' };
/** Official list of US sites. Closed ones are left out. */
export function installations(j) {
  if (!Array.isArray(j?.features) || j.features.length < 500 || j.exceededTransferLimit) throw new Error('installation list is short');
  return j.features.filter((f) => STATUS[f.attributes.SITEOPERATIONALSTATUS] && f.geometry).map(({ attributes: a, geometry: g }) => ({
    id: `mirta-${a.OBJECTID}`, name: a.FEATURENAME || a.SITENAME, service: SERVICE[a.SITEREPORTINGCOMPONENT] || 'Other', state: String(a.STATENAMECODE || '').toUpperCase(),
    lat: +g.y.toFixed(4), lon: +g.x.toFixed(4), status: STATUS[a.SITEOPERATIONALSTATUS], joint: a.ISJOINTBASE === 'yes',
  }));
}
