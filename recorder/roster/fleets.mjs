// Published fleet counts for every country, from the inventory tables in the Wikipedia articles listed in articles.json.
import { fleetRows } from './wikitable.mjs';

const KINDS = [ // the first that fits wins; the row's own role is tried before the heading it stands under
  ['drone', /\buavs?\b|\bucavs?\b|unmanned|uncrewed|drones?\b/i], ['tanker', /tanker|refuel/i], ['early warning', /aew|awacs|early warning|airborne warning/i],
  ['maritime patrol', /maritime|\basw\b|anti-submarine|\bmpa\b/i], ['reconnaissance', /reconn|surveil|sigint|elint|\bisr\b|electronic|\bew\b|intelligence|command and control/i],
  ['trainer', /train/i], ['bomber', /^(?:strategic |heavy |stealth )*bomber|strategic bomber/i], ['fighter', /fighter|multi-?role|interceptor|air superiority|\bstrike\b/i], ['helicopter', /helicopter|rotor|tiltrotor/i],
  ['attack', /attack|close air support|\bcas\b|counter-insurgency|\bcoin\b|gunship/i], ['transport', /transport|airlift|cargo|vip|utility|liaison|presidential|executive/i], ['search and rescue', /search|rescue|\bsar\b|medevac/i]];
const HELICOPTER = /helicopter|rotor|\b(?:Mi-\d|Ka-\d|[ACEHKMNOSTU]{1,2}H-\d|AW\d|AB[ -]?\d|NH-?90|EC ?\d{3}|H1\d\d|H2\d\d|AS ?[35]\d\d|SA[ -]?3\d|Z-(?:8|9|10|11|18|19|20)\b|Bell[ -]|Apache|Black Hawk|Chinook|Puma|Alouette|Lynx|Gazelle|Merlin|Dhruv|Chetak|Cheetah|MD ?5\d\d|Mil |Kamov )/i;
// Well-known types, because articles file two-seat fighters under trainers and multi-purpose aircraft under any one of their roles.
const BY_NAME = [['tanker', /\bKC-|\bIl-78|\bKE-3|\bYY-20|MRTT|Voyager/], ['early warning', /\bE-[237]\b|\bE-[23][A-Z]|\bKJ-\d|\bA-50\b|GlobalEye|Wedgetail/], ['reconnaissance', /\bEA-|\bRC-|\bU-2/], ['maritime patrol', /\bC?P-(?:3|8|1|140)\b|\bP-[38][A-Z]|Atlanti|Poseidon/],
  ['fighter', /\b(?:F\/A|F|CF|EF|AT-F|KF|QF)-(?:4|5|14|15|16|18|22|35)\b|\b[KEQ]?F(?:\/A)?-(?:4|5|7|15|16|18|22|35)[A-Z]|\bFT-7|\bKF-21|\bT?FA-50|\bF-2(?:[AB]\b|\b)|\bJH-7|Tornado|Eurofighter|Typhoon|Rafale|Gripen|Kfir|Tejas|\bM[iI]G-(?:21|23|25|29|31|35)(?:[A-Za-z]|\b)|\bSu-(?:27|30|33|35|57)(?:[A-Z]|\b)|\bJ-(?:7|8|10|11|15|16|20|35)(?:[A-Z]|\b)|\bJF-17|Mirage (?:F1|III|2000)|\bF-7\b|F-CK-1/],
  ['bomber', /\bB-(?:1|2|21|52)\b|\bB-\d+[A-Z]|\bIl-28\b|\bTu-(?:22|95|160)|\bH-6[A-Z]?\b/], ['attack', /\bA-10|\bKA-1\b|Jaguar|\bSu-2[245](?:[A-Z]|\b)|Harrier|\bAC-130|\bAMX\b/], ['transport', /A400M|\bC-(?:17|130|5|27|295|390)\b|Globemaster|\bIl-76|\bY-20\b|\bV-22|[MC]V-22/]];
export function kindOf(r) {
  if (r.uncrewed) return 'drone';
  const what = `${r.type} ${r.variant}`, under = `${r.group} ${r.section}`;
  for (const [k, re] of BY_NAME) if (re.test(r.type) || (/^(?:tanker|reconnaissance)$/.test(k) && re.test(r.variant))) return k;
  if (HELICOPTER.test(what) || /helicopter|rotor/i.test(r.role) || /helicopter|rotor/i.test(r.group)) return 'helicopter';
  for (const s of [r.role, under]) for (const [k, re] of KINDS) if (re.test(s)) return k;
  return 'other';
}
const SERVICE = [[/army/i, 'Army'], [/marine corps/i, 'Marine Corps'], [/coast guard/i, 'Coast Guard'], [/nav(?:y|al)|fleet air arm/i, 'Navy'], [/national guard|national republican/i, 'National Guard'], [/carabinieri|guardia|gendarm|police/i, 'Police'], [/space force/i, 'Space Force'], [/air force|air and space/i, 'Air Force']];
const serviceOf = (section) => SERVICE.find(([re]) => re.test(section))?.[1] || section.split(' / ')[0];

/** Raise when the reading rules change, so corrected figures are not mistaken for a sudden edit. */
const RULES = 2;
const GERMAN = [['Luftfahrzeuge', 'Aircraft'], ['Herkunft', 'Origin'], ['Verwendung', 'Role'], ['Version', 'Variant'], ['Aktiv', 'In service'], ['Bestellt', 'Ordered'], ['Anmerkungen', 'Notes'], ['Aktuelle Ausrüstung', 'Current equipment'],
  ['Mehrzweckkampfflugzeug', 'multirole fighter'], ['Erdkampfflugzeug', 'ground attack'], ['Kampfflugzeuge?', 'fighter'], ['Jagdbomber', 'fighter-bomber'], ['Seeaufklärer', 'maritime patrol'], ['Aufklärungsflugzeug', 'reconnaissance'], ['Transportflugzeuge?', 'transport'], ['Schulflugzeuge?', 'trainer'], ['Spezialflugzeuge', 'Special aircraft'], ['\\w*hubschrauber', 'helicopter'], ['Flugzeuge', 'Aircraft']];
const english = (t) => GERMAN.reduce((s, [de, en]) => s.replace(new RegExp(`(?<![\\p{L}\\d])${de}(?![\\p{L}\\d])`, 'gu'), en), t);

/** Reads one country's articles. Returns { rows, sources, missing }. */
export function readCountry(list, pages, thisYear) {
  const rows = [], sources = [], missing = [];
  // Options: `since`, see fleetRows; `asOf`, the year the article gives for its whole table; `drop`, rows that are wrong, each with the reason.
  for (const [title, service, only, opt = {}] of list) {
    const p = pages[title];
    if (!p) { missing.push(title); continue; }
    const url = `https://${p.lang || 'en'}.wikipedia.org/w/index.php?title=${encodeURIComponent(p.title.replace(/ /g, '_'))}&oldid=${p.rev}`;
    sources.push({ title: p.title, url, edited: p.edited });
    for (const r of fleetRows(p.lang === 'de' ? english(p.text) : p.text, only ? new RegExp(only, 'i') : null, null, opt.since)) {
      if (r.shared) continue; // its count is on the row above
      if (opt.drop?.some((d) => r.type.includes(d.type) && r.variant === d.variant && r.count === d.count)) continue;
      const kind = kindOf(r);
      // `basis` is the year of the reference behind the count. Without one the count is only as good as the article's last edit.
      rows.push({ operator: service || serviceOf(r.section), type: r.type.slice(0, 80), variant: r.variant.slice(0, 80), kind, crewed: kind !== 'drone', count: r.count, ...(r.raw && r.raw !== String(r.count) && { text: r.raw }), basis: r.year ? Math.min(r.year, thisYear) : opt.asOf || null, source: sources.length - 1 });
    }
  }
  return { rows, sources, missing, key: `${RULES}:${JSON.stringify(list)}` };
}
export const total = (rows, crewed = true) => rows.reduce((s, r) => s + (r.crewed === crewed ? r.count || 0 : 0), 0);

/**
 * Anyone can edit Wikipedia, and nobody checks this file by hand. So a country whose total jumps, or whose table vanishes,
 * keeps its last good figures until the new ones have stood for HOLD_DAYS.
 */
export const HOLD_DAYS = 7;
export function settle(old, next, pending, now) {
  if (!old || !old.rows.length || (old.key !== next.key && !next.missing.length)) return { use: next, pending: null };
  const a = total(old.rows), b = total(next.rows);
  const jump = next.missing.length || !next.rows.length || Math.abs(b - a) > Math.max(10, a * 0.2);
  if (!jump) return { use: next, pending: null };
  const p = pending && pending.total === b ? pending : { total: b, since: now };
  return now - p.since >= HOLD_DAYS * 86400 && next.rows.length ? { use: next, pending: null } : { use: old, pending: p };
}
