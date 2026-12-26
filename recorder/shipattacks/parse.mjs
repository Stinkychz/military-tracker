// Turns news wording such as "a tanker was struck 22 nautical miles north of Sohar" into a place on the map.
// No network here, so it can be tested offline. Only facts are kept (what, when, where, link), never the article's text.
import { km } from '../lib/geo.mjs';
import { PLACES } from './places.mjs';

const DAY = 86400e3;
const POINTS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast',
  'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const iso = (t) => new Date(t).toISOString().slice(0, 10);

/** The point a distance and compass bearing away from a place. */
export function offset(lat, lon, nm, bearing) {
  const r = Math.PI / 180, d = nm / 3440.065, b = bearing * r, a = lat * r;
  const y = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(b));
  const x = lon * r + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(y));
  return { lat: +(y / r).toFixed(3), lon: +(x / r).toFixed(3) };
}

/** A bearing such as "north-east" can be off by 11 degrees or more, so the circle grows with the distance. */
export const spread = (nm) => Math.max(5, Math.round(nm * 1.852 * 0.25));

const text = (html) => html
  .replace(/<(script|style|svg|head|nav|footer)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/(p|li|h\d|div|blockquote)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&#8217;|&rsquo;|&#x27;|&#39;|&apos;/gi, "'").replace(/&amp;/g, '&')
  .replace(/[‐‑–]/g, '-').replace(/[ \t\u00a0]+/g, ' ');

const SHIP = /\b(tankers?|vessels?|ships?|carriers?|bulkers?|dhows?|tugs?|boats?|yachts?)\b/i;
const HARM = /\b(struck|hit|attack(ed|s)?|fired|firing|gunfire|boarded|boarding|hijack(ed|ing)?|seized|projectiles?|missiles?|drones?|explosions?|security incident|approached|sunk|sank)\b/i;
const WHERE = /(\d{1,3}(?:\.\d+)?)\s?(?:nautical miles?|nm|nmi)\b(?:\s*\([^)]{0,30}\))?,?\s+(?:to the\s+)?((?:(?:north|south)[- ]?)?(?:north|south)?[- ]?(?:east|west)|north|south)(?:ern)?\b(.{0,70})/gi;

export function what(s) {
  if (/hijack|seized|took control|take control/i.test(s)) return 'seizure';
  if (/illegal boarding|boarded\b/i.test(s) && !/attempt/i.test(s)) return 'boarding';
  if (/struck|\bhit\b|sunk|sank|fired|gunfire|explosion/i.test(s)) return 'attack';
  if (/approach|attempt/i.test(s)) return 'approach';
  return 'incident';
}

/** The day a paragraph says it happened, or null when it points somewhere we can't pin down. `exact` is false when no day is given. */
export function dayIn(s, published) {
  const m = new RegExp(`\\b(${MONTHS.map((x) => x.slice(0, 3)).join('|')})[a-z]*\\.? (\\d{1,2})\\b|\\b(\\d{1,2}) (${MONTHS.map((x) => x.slice(0, 3)).join('|')})[a-z]*`, 'i').exec(s);
  if (m) {
    const mon = MONTHS.findIndex((x) => x.startsWith((m[1] || m[4]).toLowerCase())), d = +(m[2] || m[3]), y = new Date(published).getUTCFullYear();
    let t = Date.UTC(y, mon, d);
    if (t > published + DAY) t = Date.UTC(y - 1, mon, d); // a December event in a January story
    return published - t > 10 * DAY ? null : { date: iso(t), exact: true };
  }
  if (new RegExp(`\\b(in|since|during|early|late|last) (${MONTHS.join('|')}|month|year|week)\\b`, 'i').test(s)) return null;
  const w = WEEKDAYS.findIndex((x) => new RegExp(`\\b${x}\\b`, 'i').test(s));
  if (w >= 0) return { date: iso(published - ((new Date(published).getUTCDay() - w + 7) % 7) * DAY), exact: true };
  if (/\byesterday\b/i.test(s)) return { date: iso(published - DAY), exact: true };
  return { date: iso(published), exact: false };
}

export function incidents(html, { url, source, published }) {
  const out = [];
  for (const p of text(html).split('\n')) {
    if (!SHIP.test(p) || !HARM.test(p)) continue;
    for (const m of p.matchAll(WHERE)) {
      const nm = +m[1], bearing = POINTS.indexOf(direction(m[2])) * 22.5;
      // The place must come straight after the bearing: "north of Oman's Khasab", "northeast off the coast of Djibouti".
      const near = PLACES.map((x) => [x, m[3].search(x[0])]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])[0];
      if (!near || nm > 600 || bearing < 0) continue;
      const when = dayIn(p, published);
      if (!when) continue;
      const [, place, lat, lon] = near[0], warning = /\b(\d{3}-\d\d)\b/.exec(p)?.[1] || '';
      out.push({
        id: `sr-${when.date}-${place.split(',')[0].toLowerCase().replace(/[^a-z]+/g, '-')}-${nm}${direction(m[2])}`,
        date: when.date, dateExact: when.exact, what: what(p), ...offset(lat, lon, nm, bearing), precision: 'reported', radiusKm: spread(nm),
        place: `${nm} nautical miles ${direction(m[2])} of ${place}`, warning, sources: [{ source, url }],
      });
    }
  }
  return out;
}
const direction = (s) => {
  const parts = s.toLowerCase().match(/north|south|east|west/g);
  return parts.length === 3 ? `${parts[0]}-${parts[1]}${parts[2]}` : parts.join('');
};

/** Two mentions are one incident when they give almost the same point within three days. */
const same = (a, b) => Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 3 * DAY && km(a.lat, a.lon, b.lat, b.lon) < 6;

/** Adds new mentions to what is known. Incidents already in the checked list are left to it. */
export function merge(known, found, checked = []) {
  const out = known.map((x) => ({ ...x, sources: [...x.sources] }));
  for (const f of found) {
    const k = out.find((x) => same(x, f));
    if (!k) { out.push(f); continue; }
    if (f.dateExact && !k.dateExact) Object.assign(k, { date: f.date, dateExact: true });
    k.warning ||= f.warning;
    if (k.sources.length < 4 && !k.sources.some((s) => s.source === f.sources[0].source)) k.sources.push(...f.sources);
  }
  return out.filter((x) => !checked.some((c) => Number.isFinite(c.lat) && same(c, x))).sort((a, b) => b.date.localeCompare(a.date));
}

const field = (s, tag) => (new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(s)?.[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
/** Reads RSS and Atom. */
export function feedItems(xml) {
  return (xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/g) || []).map((x) => ({
    title: field(x, 'title'),
    url: (field(x, 'link') || /<link\b[^>]*href="([^"]+)"/.exec(x)?.[1] || '').replace(/&amp;|&#0?38;/g, '&').replace(/[?&]utm_[\s\S]*$/, ''),
    published: Date.parse(field(x, 'pubDate') || field(x, 'updated') || field(x, 'published')),
    summary: field(x, 'description') || field(x, 'summary'),
  })).filter((x) => /^https:\/\//.test(x.url) && Number.isFinite(x.published));
}
export const aboutShipAttack = (i) => SHIP.test(i.title + ' ' + i.summary) && (HARM.test(i.title + ' ' + i.summary) || /UKMTO|pirates?|piracy/i.test(i.title + ' ' + i.summary));
