// Search. It matches whole words from their start ("uk" is not in "Suzutsuki"), and knows the everyday words for things
// that the data calls something else ("bomber" is a B-52, "Kiev" is Kyiv, "K35R" is a KC-135 tanker).
import {db} from './data.js';
import {country} from './util.js';
import {typeName} from './photo.js';

// Everyday words, and what they are called in the data. Left: what people type, longest first. Right: a pattern.
const SAME = [
  ['spy planes?|surveillance planes?|reconnaissance', String.raw`reconnaissance|surveillance|[EWR]*C-135|RC-12|U-2S?|E[OP]-?3E?|RQ-4|Global Hawk|Il-20|signals intelligence`],
  ['air force one', String.raw`air force one|VC-25A?`],
  ['nuclear missiles?|icbms?', String.raw`icbms?|icbm field|intercontinental|minuteman|DF-(?:5|31|41)\w*|yars|topol|sarmat|hwasong-1[4-9]`],
  ['doomsday planes?', String.raw`E-4B?|E-6B?`],
  ['(?:aerial |air )?refuel(?:l?ing)?(?: tankers?| planes?)?', String.raw`refuel(?:l?ing)?|KC-\w+|KDC-10|Il-78|MRTT`],
  ['tankers?', String.raw`tankers?|KC-\w+|KDC-10|Il-78|MRTT`],
  ['bombers?', String.raw`bombers?|B-52\w*|B-1B|B-2A?(?= )|B-21|Tu-95\w*|Tu-160\w*|Tu-22M\w*|H-6[A-Z]?`],
  ['awacs|early warning', String.raw`awacs|early warning|E-3[A-G]?|E-7A?|E-2[CD]?|A-50U?|KJ-\d+`],
  ['fighters?|fighter jets?|jets', String.raw`fighters?|F-(?:15|16|22|35)\w*|F/A-18\w*|typhoon|rafale|gripen|Su-(?:27|30|34|35|57)\w*|MiG-(?:29|31|35)\w*|J-(?:10|11|15|16|20|35)\w*`],
  ['helicopters?|choppers?', String.raw`helicopters?|[A-Z]*H-(?:1|6|47|53|60|64|72)[A-Z]*|apache|black hawk|chinook|Mi-\d+|NH90`],
  ['drones?|uavs?', String.raw`drones?|uavs?|unmanned|uncrewed|MQ-\w+|RQ-\w+|reaper|bayraktar|global hawk`],
  ['subs', 'submarines?'],
  ['u\\.?s\\.?a?\\.?|united states|america|american', String.raw`united states|u\.?s\.?a?\.?|americans?|america`],
  ['u\\.?k\\.?|britain|british|england|united kingdom', String.raw`united kingdom|u\.?k\.?|britain|british|royal (?:navy|air force)`],
  ['kiev|kyiv', 'kyiv|kiev'], ['odessa|odesa', 'odesa|odessa'], ['kharkov|kharkiv', 'kharkiv|kharkov'],
  ['turkey|türkiye|turkish', 'turkey|türkiye|turkish'], ['uae|emirates', 'uae|united arab emirates'],
  ...'russia:russian china:chinese iran:iranian israel:israeli ukraine:ukrainian japan:japanese india:indian taiwan:taiwanese france:french germany:german cuba:cuban'
    .split(' ').map(p => { const [a, b] = p.split(':'); return [`${a}|${b}`, `${a}|${b}`]; }),
].map(([typed, means]) => [new RegExp(`^(?:${typed})(?![\\p{L}\\d])`, 'iu'), means]);

const START = '(?<![\\p{L}\\d])';
/** What was typed as patterns that must all be found. "f35" and "F-35" are the same, and neither finds the F-350. */
export function patterns(q) {
  const out = []; let left = q.trim();
  while (left) {
    const same = SAME.find(([re]) => re.test(left));
    if (same) { out.push(new RegExp(`${START}(?:${same[1]})(?![\\p{L}\\d])`, 'iu')); left = left.replace(same[0], '').trim(); continue; }
    const [w] = left.split(/\s+/); left = left.slice(w.length).trim();
    const parts = w.match(/\p{L}+|\d+/gu); if (!parts) continue; // only signs, such as "("
    const more = parts.length > 1 && /\d$/.test(w) ? '(?!\\d)' : /\p{L}{4,}s$/u.test(w) ? '?' : ''; // "carriers" also finds "carrier"
    out.push(new RegExp(START + parts.join('[^\\p{L}\\d]?') + more, 'iu'));
  }
  return out;
}
/** Whether every word typed is in this text. */
export const matcher = q => { const w = patterns(q); return s => w.length > 0 && w.every(re => re.test(s)); };

export function search(q, moving) {
  const has = matcher(q), type = x => x.live || x.lastSeen ? typeName(x.type, x.country) : x.type || '';
  const all = x => [x.name, x.title, x.hull, type(x), x.type, x.place, x.fix?.place, x.group, x.reg, x.broadcast, x.op, x.operator, x.kind?.includes?.('-') ? x.kind.replaceAll('-', ' ') : '', x.isEvent ? '' : x.country && country(x.country)].filter(v => typeof v === 'string').join(' | ');
  // Situations named by the search come first, then every ship or aircraft of the kind searched for ("carrier"), then anything with the
  // words in its own name, then events whose headline has them (so a struck bulk carrier comes after the carriers), then the rest.
  const rank = x => {
    const named = has(`${x.title || ''} | ${x.name || ''}`);
    if (named && (x.isBuildup || x.isConflict)) return 0;
    if (x.kind?.includes?.('-') && has(x.kind.replaceAll('-', ' '))) return 0.5; // nuclear and missile sites
    if (!x.isEvent && !x.isBase && !x.x && has(kindOf(type(x)))) return 1;
    return !named ? 4 : x.isEvent ? 3 : 2;
  };
  // One notice can be kept once for every place it bears on. In a list it reads as the same line again and again.
  const told = new Set(), again = x => { if (x.x !== 'clue') return false; const k = `${x.title || x.name}`; return told.has(k) || !told.add(k); };
  return [...db.assets, ...moving, ...db.lastSeen, ...[...db.buildups, ...db.conflicts].map(c => db.byId.get(c.id)), ...db.bases, ...db.extra, ...db.sites, ...db.allEvents]
    .filter(x => has(all(x))).filter(x => !again(x)).map((x, i) => ({x, i, r: rank(x)})).sort((a, b) => a.r - b.r || a.i - b.i).map(o => o.x);
}
/** "Ford-class aircraft carrier" is a kind of carrier, not a Ford, and "nuclear" asks for weapons before nuclear-powered ships. */
const kindOf = t => t.replace(/^.*-class\b ?|nuclear-powered /g, '');
