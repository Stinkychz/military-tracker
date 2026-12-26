// Puts a DVIDS place name on the map. A place that can't be matched falls back to its country, drawn wide, and an undisclosed one stays unplaced.
import countries from './countries.json' with { type: 'json' };
export { countries };

const SEAS = { 'ATLANTIC OCEAN': [32, -50, 2500], 'PACIFIC OCEAN': [15, -170, 4000], 'INDIAN OCEAN': [-10, 75, 2500], 'PHILIPPINE SEA': [18, 132, 1000], 'SOUTH CHINA SEA': [13, 114, 900], 'EAST CHINA SEA': [29, 125, 500],
  'ARABIAN SEA': [16, 64, 900], 'ARABIAN GULF': [26.8, 51.5, 400], 'PERSIAN GULF': [26.8, 51.5, 400], 'GULF OF OMAN': [24.8, 58.5, 250], 'GULF OF ADEN': [12.5, 48, 450], 'RED SEA': [20, 38.5, 900],
  'MEDITERRANEAN SEA': [35, 18, 1700], 'BALTIC SEA': [57, 19.5, 500], 'BLACK SEA': [43.3, 34.5, 450], 'NORTH SEA': [56, 3, 450], 'NORWEGIAN SEA': [68, 2, 700], 'CARIBBEAN SEA': [15, -75, 1100], 'GULF OF AMERICA': [25, -90, 700], 'GULF OF MEXICO': [25, -90, 700],
  'SEA OF JAPAN': [40, 135, 600], 'YELLOW SEA': [35.5, 123.5, 400], 'CORAL SEA': [-18, 157, 1000], 'TASMAN SEA': [-39, 160, 900], 'BERING SEA': [58, -178, 900], 'BAY OF BENGAL': [14, 88, 800], 'NORTH ATLANTIC OCEAN': [45, -35, 1800] };
const flat = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const title = (s) => s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()).replace(/\b(Of|The|De|La)\b(?!$)/g, (w, _, i) => (i ? w.toLowerCase() : w));
export const undisclosed = (loc) => /undisclosed|\bcentcom\b|^\s*$/i.test(`${loc.place} ${loc.country}`);

export function seaOf(loc) {
  const text = flat(`${loc.place} ${loc.country}`);
  const name = Object.keys(SEAS).sort((a, b) => b.length - a.length).find((n) => text.includes(n));
  return name ? { place: title(name), country: null, lat: SEAS[name][0], lon: SEAS[name][1], radiusKm: SEAS[name][2], precision: 'area' } : null;
}
/** Known bases first: [{name, lat, lon, country}] */
export function baseOf(loc, bases) {
  const names = loc.place.split(',').map(flat).filter((n) => n.length > 5);
  const b = bases.find((x) => x.country === loc.country && names.some((n) => flat(x.name) === n || flat(x.name).startsWith(n + ' ') || n.startsWith(flat(x.name) + ' ')));
  return b ? { place: b.name, country: b.country, lat: b.lat, lon: b.lon, radiusKm: 5, precision: 'port' } : null;
}
export const lookupName = (loc) => title(loc.place.split(',')[0].trim());
/** `found` is Wikipedia's coordinate for the name, used only when it lies in the country the report gives. Towns and training areas are drawn 50 km wide. */
export function placed(loc, bases, found) {
  if (undisclosed(loc)) return { place: 'Undisclosed location', country: null, lat: null, lon: null, radiusKm: null, precision: 'none' };
  const sure = baseOf(loc, bases) || (!countries[loc.country] && seaOf(loc));
  if (sure) return sure;
  const c = countries[loc.country];
  if (!c) return { place: title(loc.place || loc.country), country: null, lat: null, lon: null, radiusKm: null, precision: 'none' };
  if (found?.country === loc.country) return { place: `${lookupName(loc)}, ${c[0]}`, country: loc.country, lat: found.lat, lon: found.lon, radiusKm: 50, precision: 'area' };
  return { place: loc.place ? `${title(loc.place)}, ${c[0]}` : c[0], country: loc.country, lat: c[1], lon: c[2], radiusKm: Math.max(50, c[3]), precision: 'area' };
}
