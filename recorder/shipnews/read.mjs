// Finds "which ship was where on which day" in a news text by fixed rules: a ship on the ship list, a known place, and a day, in one sentence.
// It says nothing when a sentence is about a plan, the past or two different places.
import { km } from '../lib/geo.mjs';
import { bare } from '../roster/ships/names.mjs';
import { fold, placesIn } from './places.mjs';

const DAY = 86400e3, iso = (t) => new Date(t).toISOString().slice(0, 10);
/** Which navies write a prefix. INS, HS and JS are used by more than one, and the ship list decides. */
const NAVIES = { USS: 'US', USNS: 'US', USCGC: 'US', HMS: 'GB', RFA: 'GB', HMAS: 'AU', HMCS: 'CA', HMNZS: 'NZ', HNLMS: 'NL', HDMS: 'DK', HNoMS: 'NO', HNOMS: 'NO', HSwMS: 'SE', HSWMS: 'SE', FGS: 'DE', FS: 'FR', ITS: 'IT', ESPS: 'ES', SPS: 'ES', NRP: 'PT', TCG: 'TR', HS: 'GR', ORP: 'PL', INS: 'IN', JS: 'JP', ROKS: 'KR', BRP: 'PH', KRI: 'ID', KD: 'MY', RSS: 'SG', HTMS: 'TH', PNS: 'PK', BNS: 'BD', SLNS: 'LK', LE: 'IE', ARA: 'AR' };
const TITLE = new RegExp(`\\b(${Object.keys(NAVIES).join('|')})\\.? ([A-Z0-9][\\w.'’"“”-]*(?: (?!(?:and |the )*(?:${Object.keys(NAVIES).join('|')}) )(?:[A-Z0-9“"(][\\w.'’"“”-]*|of|de|and|the|van|von|di|del|la|al)){0,5})`, 'g');
// Without a prefix the ship must come straight after the word for its kind, and only one navy of these may have the name.
const KIND = /\b(?:frigates?|corvettes?|destroyers?|cruisers?|minehunters?|minesweepers?|(?:aircraft|helicopter) carriers?|flagship|(?:supply|support|replenishment|patrol|training|assault|landing) (?:ships?|vessels?)|oilers?|fregatte|korvette|einsatzgruppenversorger|minenjagdboot|tender|fregat[at]?e?|fragata|portaerei|porte-avions) [“"']?([A-Z][\w'’-]*(?: (?:[A-Z][\w'’-]*|de|di|von|del|la|e)){0,3})/g;
const PLAIN = ['FR', 'IT', 'ES', 'DE', 'NL', 'BE', 'PT', 'NO', 'DK', 'SE', 'GR', 'TR', 'PL'];

/** Looks ships up by navy and name. A name two ships of one navy share is no answer. China and Russia have their own reader. */
export function shipIndex(units) {
  const by = new Map();
  for (const u of units) {
    if (['CN', 'RU'].includes(u.country) || ['retired', 'sunk'].includes(u.status)) continue;
    const n = bare(u.name); if (!/[a-z]{3}/.test(n)) continue;
    const k = `${u.country}|${n}`; by.set(k, by.has(k) && by.get(k) !== u ? null : u);
  }
  const longest = (country, words) => { for (let n = words.length; n; n--) { const u = by.get(`${country}|${bare(words.slice(0, n).join(' '))}`); if (u) return u; } return null; };
  return { find: longest, plain: (words) => { const hits = PLAIN.map((c) => longest(c, words)).filter(Boolean); return hits.length === 1 ? hits[0] : null; } };
}
/** Ships a text names: [{ u, a, b }] with where each name stands. */
export function shipsIn(text, index) {
  const out = [], put = (u, a, b) => { if (u && !out.some((o) => a < o.b && o.a < b)) out.push({ u, a, b }); };
  const clean = (s) => s.replace(/["“”()]/g, '').split(/\s+/).filter(Boolean);
  // The name ends where the ship list says it does; the words after it belong to the sentence.
  const end = (m, from, u) => { const want = bare(u.name).split(' ').length; let b = m.index + from; for (const w of m[0].slice(from).matchAll(/\S+/g)) { b = m.index + from + w.index + w[0].length; if (bare(m[0].slice(from, from + w.index + w[0].length)).split(' ').length >= want) break; } return b; };
  for (const m of text.matchAll(TITLE)) { const words = clean(m[2].replace(/['’]s\b.*/, '')), from = m[0].length - m[2].length, u = index.find(NAVIES[m[1]], words) || (m[1] === 'INS' ? index.find('IL', words) : null); if (u) put(u, m.index, end(m, from, u)); else out.push({ u: null, a: m.index, b: m.index + m[0].length }); }
  for (const m of text.matchAll(KIND)) { const words = clean(m[1].replace(/['’]s\b.*/, '')), u = index.plain(words); if (u && bare(u.name).length > 3) put(u, m.index, end(m, m[0].length - m[1].length, u)); }
  return out.sort((x, y) => x.a - y.a);
}
/** "Bush", "Eisenhower": how a report names a carrier once it has given the full name. Only for carriers named after people, and only in that report. */
export function shortNames(text, index) {
  const m = new Map();
  for (const { u } of shipsIn(text, index)) if (u?.kind === 'carrier' && u.name.split(' ').length > 2) { const w = u.name.split(' ').at(-1); if (/^\p{Lu}\p{L}{3,}$/u.test(w)) m.set(w, m.has(w) && m.get(w) !== u ? null : u); }
  return [...m].filter(([, u]) => u);
}
function withShort(s, named, short) {
  const out = [...named];
  for (const [w, u] of short) for (const m of s.matchAll(new RegExp(`(?<![\\p{L}.-] ?)(?:${w})(?![\\p{L}’'-]| \\p{Lu})`, 'gu'))) { const a = m.index, b = a + w.length; if (!out.some((o) => a < o.b && o.a < b) && !/(?:President|George|Mr|Gen|Adm|Capt)\.? $/.test(s.slice(0, a))) out.push({ u, a, b }); }
  return out.sort((x, y) => x.a - y.a);
}

const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], W = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MON = `(${M.join('|')})[a-z]*\\.?,?`, DATE = new RegExp(`\\b(?:${MON} ?(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?|(\\d{1,2})(?:st|nd|rd|th)? ${MON})(?:,? ?(20\\d\\d))?(?!\\d)`, 'gi');
/** The one day a sentence gives, 'none', or null when it gives several, or one that is far back or still to come. */
export function dayIn(s, published) {
  const pub = Date.parse(published), days = new Set();
  for (const m of s.matchAll(DATE)) {
    const mo = String(M.indexOf((m[1] || m[4]).toLowerCase()) + 1).padStart(2, '0'), d = (m[2] || m[3]).padStart(2, '0'), y = +published.slice(0, 4);
    const t = m[5] ? `${m[5]}-${mo}-${d}` : Date.parse(`${y}-${mo}-${d}`) > pub ? `${y - 1}-${mo}-${d}` : `${y}-${mo}-${d}`;
    if (!Number.isFinite(Date.parse(t))) return null; days.add(t);
  }
  if (!days.size) for (const m of s.matchAll(new RegExp(`\\b(last |next )?(${W.join('|')})\\b`, 'gi'))) { if (/next/i.test(m[1] || '')) return null; days.add(iso(pub - ((new Date(pub).getUTCDay() - W.indexOf(m[2].toLowerCase()) + 7) % 7) * DAY)); }
  if (!days.size && /\byesterday\b/i.test(s)) days.add(iso(pub - DAY));
  if (!days.size) return 'none';
  const t = [...days][0]; return days.size === 1 && Date.parse(t) <= pub && pub - Date.parse(t) < 45 * DAY ? t : null;
}

const PLAN = /\b(?:will|would|could|may|might|plans?|planned|planning|expect\w*|scheduled to|set to|due to|slated|preparing|prepares|ahead of|before (?:sail|depart|head)\w*|if|unless|should|likely to|canceled|cancelled|instead of)\b/i;
const PAST = /\b(?:ago|last (?:year|month|summer|winter|spring|autumn|fall)|in (?:19|20)\d\d|since (?:19|20)\d\d|previously|earlier this year|earlier (?:in|than)|had (?:been|returned|arrived|left|departed)|formerly|former|decommission\w*|sank|sunk|launched|christened|commission(?:ed|ing)|laid down|keel|built|world war|history|anniversary|veterans?|museum|named (?:for|after)|homeported|home-?ported|based (?:in|at|out of))\b/i;
const NOW = /\b(?:is|are|remains?|currently|now|today|continues?|still)\b/i;
const TO_PORT = /\b(?:arriv(?:es|ed|ing)|return(?:s|ed|ing)(?: home)?|pull(?:s|ed) into|moor(?:s|ed)|dock(?:s|ed)|berth(?:s|ed)|visit(?:s|ed|ing)|(?:makes?|made|conduct(?:s|ed|ing)) (?:a |an )?(?:[\w-]+ ){0,3}(?:port (?:call|visit))|(?:in|at) (?:port|pier|anchor)|pierside|is in(?= [A-Z])|anchored|undergoing|takes? on water|t(?:ook|akes) (?:in|on) water)\b/i;
const FROM_PORT = /\b(?:depart(?:s|ed|ing)|left|leaves|sail(?:s|ed) from|set sail|gets? underway from|got underway from)\b/i;
const AT_SEA = /\b(?:underway|operat(?:es|ed|ing)|sail(?:s|ed|ing)|transit(?:s|ed|ing)?|patrol(?:s|led|ling)|steam(?:s|ed|ing)|deployed (?:to|in)|conduct(?:s|ed|ing)|spotted|seen|on station|enter(?:s|ed)|at sea|participat\w+|sailing)\b/i;
export const sentences = (t) => t.replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|St|Adm|Capt|Cmdr|Lt|Gen|Col|No|Mr|Ms|Dr|U\.S|U\.K|H\.W|[A-Z])\. ?(?=[\w(])/g, '$1 ').split(/(?<=[.!?])\s+(?=[“"(\p{Lu}])|\n+/u).map((s) => s.trim()).filter(Boolean);

/**
 * Sightings in one text. `headline`: the first sentence may leave the day out, because a headline is about the day it came out.
 * Two ships in one sentence are fine when it names one place; two places are fine for one ship only when a verb points at the first.
 */
export function readText({ text, title = '', published, url, source }, index) {
  const out = [], pub = published.slice(0, 10);
  const body = sentences(fold(text).replace(/[ \t]+/g, ' ')), all = title ? [fold(title), ...body] : body, short = shortNames(all.join('\n'), index);
  all.forEach((s, i) => {
    const head = !!title && i === 0, named = withShort(s, shipsIn(s, index), head ? [] : short), ships = named.filter((x) => x.u); if (!ships.length || s.length > 600) return;
    if (PLAN.test(s) || PAST.test(s)) return;
    // Ship names hold place names (USS San Diego, HMCS Halifax), so they are blanked before places are looked for.
    let blank = s; for (const x of named) blank = blank.slice(0, x.a) + ' '.repeat(x.b - x.a) + blank.slice(x.b);
    const places = placesIn(blank); if (!places.length) return;
    let hit = null;
    for (const [re, status] of [[TO_PORT, 'port'], [FROM_PORT, 'left'], [AT_SEA, 'underway']]) {
      const v = re.exec(blank); if (!v) continue;
      // The place belongs to the verb when it follows closely, with no other verb or ship between.
      const p = places.find((q) => q.a >= v.index && q.a - (v.index + v[0].length) < 70 && !/[;:]/.test(blank.slice(v.index, q.a)) && !named.some((x) => x.a > v.index + v[0].length && x.b < q.a && x.a > v.index)); if (!p) continue;
      if (/\b(?:from|to|toward|towards|for|near)\s+(?:the )?$/i.test(blank.slice(0, p.a)) && status !== 'left' && !/(?:return|visit|transit|deploy|port visit|port call)\w*[^,]*\bto (?:its |the )?(?:home ?port (?:of|in|at) )?$/i.test(blank.slice(0, p.a))) continue;
      if (status === 'port' && !p.port) continue;
      if (hit && hit.at.place !== p.place) return; // two verbs, two places: which one is meant can't be told
      hit ||= { at: p, status: status === 'left' ? 'underway' : p.port && status === 'underway' ? null : status, v };
    }
    // "In Yokosuka, Japan, the only forward-deployed carrier, USS George Washington, is in port."
    if (!hit && places.length === 1 && places[0].port && /^(?:In|At) $/.test(blank.slice(0, places[0].a)) && /\b(?:is|are|remains?) (?:in port|pierside|moored)\b/.test(blank)) hit = { at: { ...places[0], a: blank.length }, status: 'port', v: { index: 0 } };
    if (!hit?.status || (hit.at.place === 'Portsmouth' && ships.some((x) => x.u.country === 'US') && !/England|Hampshire|U ?\.?K\b|Royal Navy/.test(s))) return; // there are Portsmouths in Virginia and New Hampshire
    // Another navy's or another ship's clause: the ship must stand before the verb, or right after it.
    const near = ships.filter((x) => x.a < hit.at.a && x.a <= hit.v.index + 90); if (!near.length) return;
    if (places.some((q) => q !== hit.at && q.place !== hit.at.place && q.port && hit.at.port && km(q.lat, q.lon, hit.at.lat, hit.at.lon) > 60 && !/\bfrom\b/i.test(blank.slice(0, q.a).slice(-12)))) return;
    let t = dayIn(s, pub); if (!t) return;
    let on = true; if (t === 'none') { if (!head && !(NOW.test(s) && !/\b(?:was|were)\b/i.test(s))) return; t = pub; on = false; }
    for (const { u } of near) out.push({ country: u.country, name: u.name, hull: u.hull || '', t, place: on ? hit.at.place : `${hit.at.place} (day of the report)`, lat: hit.at.lat, lon: hit.at.lon, radiusKm: hit.at.radiusKm, status: hit.status, source, url, ...(process.env.SHOW ? { said: s } : {}) });
  });
  // The text often gives the real day of what its headline tells.
  const real = (x) => out.some((o) => o !== x && o.name === x.name && o.country === x.country && o.lat === x.lat && !/day of the report/.test(o.place) && Date.parse(x.t) - Date.parse(o.t) < 15 * DAY && o.t <= x.t);
  const seen = new Set(); return out.filter((x) => !/day of the report/.test(x.place) || !real(x)).filter((x) => { const k = `${x.country}|${x.hull}|${x.name}|${x.t}|${x.place.split(' (')[0]}`; return !seen.has(k) && seen.add(k); });
}
