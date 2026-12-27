// Turns the dated reports the tracker already collects into one list of sightings: which ship, when, and which sea cells it was in.
import { SEAS, around, seaAt } from './sea.mjs';
import { portMove, PORTS } from '../us/places.mjs';

const MED = ['Mediterranean Sea', 'Balearic Sea', 'Golfe du Lion', 'Tyrrhenian Sea', 'Ionian Sea', 'Adriatic Sea', 'Aegean Sea'];
const PACIFIC = ['Northwest Pacific', 'Central Pacific', 'Eastern Pacific', 'Philippine Sea'];
export const C5F = ['Arabian Sea', 'Red Sea', 'Gulf of Oman', 'Persian Gulf', 'Gulf of Aden'];
const ATLANTIC = ['Western Atlantic', 'Eastern Atlantic', 'Sargasso Sea'];
/** Places a caption names that are really whole seas. `wide` ones are too vague to score a test against. */
export const AREAS = [
  [/5TH FLEET|\bCENTCOM\b|MIDDLE EAST/, C5F], [/ARABIAN SEA/, ['Arabian Sea', 'Gulf of Oman']], [/GULF OF OMAN/, ['Gulf of Oman']], [/(ARABIAN|PERSIAN) GULF/, ['Persian Gulf']], [/RED SEA/, ['Red Sea']], [/GULF OF ADEN/, ['Gulf of Aden']],
  [/PHILIPPINE SEA/, ['Philippine Sea']], [/SOUTH CHINA SEA/, ['South China Sea', 'Gulf of Tonkin']], [/EAST CHINA SEA/, ['East China Sea']], [/SEA OF JAPAN|EAST SEA\b/, ['Sea of Japan']], [/YELLOW SEA/, ['Yellow Sea']], [/ANDAMAN SEA/, ['Andaman Sea']], [/(JAVA|SULU|CELEBES|CORAL|TASMAN|TIMOR|BERING|LABRADOR|BLACK|BARENTS|NORTH|NORWEGIAN|IONIAN|ADRIATIC|AEGEAN|TYRRHENIAN|BALTIC) SEA/, null],
  [/CARIBBEAN/, ['Caribbean Sea']], [/GULF OF (AMERICA|MEXICO)/, ['Gulf of Mexico']], [/STRAITS? OF FLORIDA/, ['Straits of Florida']], [/TAIWAN STRAIT/, ['Taiwan Strait']], [/MEDITERRANEAN/, MED], [/ENGLISH CHANNEL/, ['English Channel']], [/GULF OF ALASKA/, ['Gulf of Alaska']], [/BAY OF BENGAL/, ['Bay of Bengal']], [/GULF OF GUINEA/, ['Gulf of Guinea']], [/GULF OF THAILAND/, ['Gulf of Thailand']], [/MOZAMBIQUE CHANNEL/, ['Mozambique Channel']],
  [/ATLANTIC/, ATLANTIC, 'wide'], [/6TH FLEET/, [...MED, ...ATLANTIC, 'Baltic Sea', 'North Sea', 'Norwegian Sea', 'Black Sea'], 'wide'], [/4TH FLEET/, ['Caribbean Sea', 'Eastern Pacific', 'Southeast Pacific', 'South Atlantic Ocean', 'Gulf of Mexico', 'Straits of Florida'], 'wide'], [/7TH FLEET/, ['Philippine Sea', 'South China Sea', 'East China Sea', 'Sea of Japan', 'Yellow Sea', 'Northwest Pacific', 'Andaman Sea', 'Eastern Indian Ocean', 'Bay of Bengal'], 'wide'], [/3RD FLEET/, ['Eastern Pacific', 'Central Pacific'], 'wide'], [/PACIFIC/, PACIFIC, 'wide'], [/INDIAN OCEAN/, ['Western Indian Ocean', 'Eastern Indian Ocean'], 'wide'],
];
const cellsOfSeas = new Map();
export function seaCells(names) {
  const key = names.join('|');
  if (!cellsOfSeas.has(key)) { const want = new Set(names.map((n) => SEAS.indexOf(n))), out = []; for (let c = 0; c < seaAt.length; c++) if (seaAt[c] >= 0 && want.has(seaAt[c])) out.push(c); cellsOfSeas.set(key, out); }
  return cellsOfSeas.get(key);
}
const title = (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
export function areaNamed(text) {
  const T = text.toUpperCase();
  for (const [re, seas, wide] of AREAS) { const m = re.exec(T); if (m) { const s = seas || SEAS.filter((n) => n === title(m[0])); if (s.length) return { seas: s, wide: !!wide }; } }
  return null;
}

const NEARBY = { Silverdale: 'Bremerton', Bangor: 'Bremerton', Kitsap: 'Bremerton', 'Virginia Beach': 'Norfolk', 'Portsmouth, Virginia': 'Norfolk', Coronado: 'San Diego', 'Naval Base Point Loma': 'San Diego', 'New London': 'Groton', Honolulu: 'Pearl Harbor', Crete: 'Souda Bay', Manama: 'Bahrain', 'Naval Base Guam': 'Guam', Pattaya: 'Laem Chabang' };
// Ports the headline reader does not know, met in photo captions.
const MORE = { 'Newport News': ['US', 36.98, -76.44], Gaeta: ['IT', 41.21, 13.58], 'White Beach': ['JP', 26.3, 127.91], Okinawa: ['JP', 26.3, 127.91], Jacksonville: ['US', 30.39, -81.41], Boston: ['US', 42.35, -71.03], 'Fort Lauderdale': ['US', 26.09, -80.12], 'Port Everglades': ['US', 26.09, -80.12], 'New York': ['US', 40.67, -74.03], 'New Orleans': ['US', 29.94, -90.06], Pensacola: ['US', 30.35, -87.27], Miami: ['US', 25.77, -80.17],
  'Key West': ['US', 24.55, -81.8], Baltimore: ['US', 39.26, -76.57], Colombo: ['LK', 6.95, 79.85], 'Morehead City': ['US', 34.71, -76.7], 'Indian Island': ['US', 48.07, -122.73], Seattle: ['US', 47.6, -122.34], 'San Francisco': ['US', 37.8, -122.4], Portland: ['US', 45.55, -122.72], Brisbane: ['AU', -27.38, 153.17], Sydney: ['AU', -33.86, 151.23], 'Garden Island, Western': ['AU', -32.23, 115.69], Split: ['HR', 43.5, 16.44], Piraeus: ['GR', 37.94, 23.62], Koper: ['SI', 45.55, 13.73], Tromso: ['NO', 69.65, 18.96], Oslo: ['NO', 59.9, 10.74], Bergen: ['NO', 60.39, 5.3], Gdynia: ['PL', 54.53, 18.55], Kiel: ['DE', 54.33, 10.15], Copenhagen: ['DK', 55.69, 12.6], Cadiz: ['ES', 36.53, -6.28], Marseille: ['FR', 43.33, 5.35], Toulon: ['FR', 43.11, 5.93], Jeddah: ['SA', 21.47, 39.15], Djibouti: ['DJ', 11.6, 43.14], 'Da Nang': ['VN', 16.12, 108.22], Changi: ['SG', 1.32, 104.03], 'Port-of-Spain': ['TT', 10.65, -61.52], 'Port of Spain': ['TT', 10.65, -61.52], Bridgetown: ['BB', 13.1, -59.63], Willemstad: ['CW', 12.11, -68.93], 'Buenos Aires': ['AR', -34.59, -58.37], Callao: ['PE', -12.05, -77.15], Balboa: ['PA', 8.95, -79.57] };
const ALL = { ...PORTS, ...MORE };
const flat = (s) => s.toUpperCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
export function portNamed(place) {
  const T = flat(place);
  const n = Object.entries(NEARBY).find(([k]) => T.includes(flat(k)))?.[1] || Object.keys(ALL).find((p) => T.includes(flat(p))) || (/^GU$/.test(T.trim()) ? 'Guam' : null);
  return n ? { name: n, lat: ALL[n][1], lon: ALL[n][2] } : null;
}

const HULL = /\b(CVN|LHA|LHD|LPD|LSD|LCC|DDG|CG|LCS|FFG|SSBN|SSGN|SSN|ESB|MCM|AS)[ -]?(\d{1,4})\b/g;
export const kindOfHull = (h) => (/^SS/.test(h) ? 'sub' : /^CVN/.test(h) ? 'carrier' : /^L(H|PD|SD)/.test(h) ? 'amphib' : /^(AS|ESB)/.test(h) ? 'support' : 'surface');
const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
/** The day written in a caption, which is more reliable than the page's own date field. */
export function captionDay(text) {
  const m = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2}),? (20\d\d)\b/i.exec(text);
  return m ? `${m[3]}-${String(MONTHS.indexOf(m[1].toUpperCase()) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}
export const hullsIn = (text) => [...new Set([...text.matchAll(HULL)].map((m) => `${m[1]}-${m[2]}`))];
/** One DVIDS photo or story that names a US Navy ship. item: {title, text, place, date (YYYY-MM-DD), url} */
export function fromCaption(item) {
  const text = `${item.title}. ${item.text}`;
  const hulls = hullsIn(text);
  if (!hulls.length || hulls.length > 3 || /pre-commissioning|\bfuture USS|christen|decommission/i.test(text)) return [];
  const said = captionDay(item.text);
  if (said && item.date && Math.abs(Date.parse(said) - Date.parse(item.date)) > 4 * 86400e3) return []; // one of the two is wrong
  const day = said || item.date;
  if (!day) return [];
  const port = portNamed(item.place) || (/^(US|AT SEA|\(UNDISCLOSED.*)?$/i.test(item.place.trim()) ? portMove(item.title) : null);
  const area = port ? null : areaNamed(item.place) || (/AT SEA|UNDISCLOSED|^US$|^$|OCEAN|FLEET/i.test(item.place.trim()) ? areaNamed(item.text) : null);
  if (!port && !area) return [];
  // An ocean in the place field with a smaller sea in the words: the smaller one says more.
  const finer = area?.wide ? areaNamed(item.text) : null, at = finer && !finer.wide ? finer : area;
  return hulls.map((hull) => ({ id: `us-${hull.toLowerCase()}`, name: shipName(text, hull) || hull, navy: 'US', kind: kindOfHull(hull), cls: hull.split('-')[0], t: Date.parse(day + 'T12:00Z'),
    ...(port ? { port: true, place: port.name || port.place, lat: port.lat, lon: port.lon, radiusKm: 5 } : { port: false, place: seaLabel(at.seas), seas: at.seas, wide: at.wide }), source: 'DVIDS', url: item.url }));
}
export const seaLabel = (seas) => (seas === MED ? 'Mediterranean Sea' : seas === C5F ? 'Middle East waters (US 5th Fleet area)' : seas === ATLANTIC ? 'Atlantic Ocean' : seas === PACIFIC ? 'Pacific Ocean' : seas.length > 4 ? 'Western Pacific or Indian Ocean (US 7th Fleet area)' : seas[0]);
function shipName(text, hull) {
  const m = new RegExp(String.raw`(USS [A-Z][\w.'’-]*(?: [A-Z][\w.'’-]*){0,3})\s*\(${hull.replace('-', '[ -]?')}\)`).exec(text);
  return m ? m[1].replace(/\bUss\b/, 'USS') : null;
}

const CARRIER = { Liaoning: '16', Shandong: '17', Fujian: '18' };
const kindOfClass = (c) => (/submarine(?! rescue)/.test(c) ? 'sub' : /carrier/.test(c) ? 'carrier' : /landing ship/.test(c) ? 'amphib' : /replenish|tanker|tug|rescue|support/.test(c) ? 'support' : 'surface');
/** Japan Joint Staff releases, as asia/latest.json holds them. */
export function fromJapan(records) {
  const out = [];
  for (const r of records) for (const s of r.sightings || []) for (const x of s.ships) {
    const hull = x.hull || CARRIER[/carrier (\w+)/.exec(x.class)?.[1]];
    if (!hull || !s.at || r.joint) continue;
    out.push({ id: `${r.country.toLowerCase()}-${hull}`, name: `${x.class}, hull ${hull}`, navy: r.country, kind: kindOfClass(x.class), cls: x.class, t: Date.parse(s.at.length > 10 ? s.at : s.at + 'T03:00Z'),
      port: false, place: s.from, lat: s.lat, lon: s.lon, radiusKm: s.radiusKm, heading: s.heading, source: 'Japan Joint Staff', url: r.url });
  }
  return out;
}
const PREFIX = /^(uss|usns|uscgc|hms|hmas|hmcs|hnlms|cns|rfs|js|roks|ins|brp|fs|fgs|tcg|hs|esps|ns|nrp|hdms|knm|ans|kri|iris) /;
/** One name for a ship across all the lists: country and hull number where hulls are reported, otherwise country and plain name. */
export function keyOf(u) {
  const c = u.country.toLowerCase(), hull = String(u.hull || ''), sub = u.kind === 'sub' || /submarine(?! rescue)/i.test(`${u.class || ''} ${u.type || ''}`), n = /(\d+)/.exec(hull)?.[1];
  if (c === 'us' && hull) return `us-${hull.toLowerCase()}`;
  if (c === 'ru' && sub && hull) return `ru-${hull.toLowerCase()}`;
  if (['cn', 'ru'].includes(c) && n && !sub) return `${c}-${n}`;
  const name = (u.name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(PREFIX, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return name ? `${c}:${name}` : u.id;
}
/** Records in the shared shape (DATA-SPEC), with any earlier positions they carry. */
export function fromRecords(list, days = 400, now = Date.now()) {
  const out = [];
  for (const r of list) {
    if (!['carrier', 'amphib', 'surface', 'sub', 'support'].includes(r.kind) || !Number.isFinite(r.lat)) continue;
    const id = /ccg|cga|coast guard/i.test(`${r.id} ${r.type}`) && r.country !== 'US' ? r.id : keyOf(r);
    const base = { id, name: r.name, navy: r.country, kind: r.kind, cls: r.type, source: r.source };
    for (const p of [...(r.track || []).map((q) => ({ ...q, asOf: q.date, radiusKm: q.radiusKm ?? (/port|naval (base|station)|harbou?r/i.test(q.place) ? 5 : 150), port: /port|naval (base|station)|harbou?r/i.test(q.place) })), { ...r, port: r.precision === 'port' }]) {
      const t = Date.parse((p.asOf || '').slice(0, 10) + 'T12:00Z');
      if (!Number.isFinite(t) || now - t > days * 86400e3) continue;
      const named = p.precision === 'area' ? areaNamed(p.place) : null, area = named && !named.wide ? named : null; // for a whole ocean the record's own circle says more
      out.push({ ...base, t, port: p.port, status: p === r ? r.status : undefined, repair: p.status === 'maintenance', left: p.status === 'underway' || p.status === 'transit', place: p.place, url: p.url, ...(area ? { seas: area.seas, wide: area.wide } : { lat: p.lat, lon: p.lon, radiusKm: Math.min(p.radiusKm, 1500) }) });
    }
  }
  return out;
}
export function cellsOf(s) { return s.cells || (s.cells = s.seas ? seaCells(s.seas) : around(s.lat, s.lon, s.radiusKm)); }
/** Sorted by ship and time, one per ship, day and place, the most exact of a day's first. */
export function byShip(all) {
  const m = new Map();
  for (const s of all) if (cellsOf(s).length) (m.get(s.id) || m.set(s.id, []).get(s.id)).push(s);
  for (const [id, v] of m) {
    v.sort((a, b) => a.t - b.t || cellsOf(a).length - cellsOf(b).length);
    m.set(id, v.filter((s, i) => !v.slice(0, i).some((o) => s.t - o.t < 86400e3 && (o.place === s.place || (cellsOf(o).length < cellsOf(s).length && s.wide)))));
  }
  return m;
}
