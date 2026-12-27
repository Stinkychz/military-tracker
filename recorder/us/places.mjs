// Puts a DVIDS place name on the map. A place that can't be matched falls back to its country, drawn wide, and an undisclosed one stays unplaced.
import countries from './countries.json' with { type: 'json' };
export { countries };

const SEAS = { 'ATLANTIC OCEAN': [32, -50, 2500], 'PACIFIC OCEAN': [15, -170, 4000], 'INDIAN OCEAN': [-10, 75, 2500], 'PHILIPPINE SEA': [18, 132, 1000], 'SOUTH CHINA SEA': [13, 114, 900], 'EAST CHINA SEA': [29, 125, 500],
  'ARABIAN SEA': [16, 64, 900], 'ARABIAN GULF': [26.8, 51.5, 400], 'PERSIAN GULF': [26.8, 51.5, 400], 'GULF OF OMAN': [24.8, 58.5, 250], 'GULF OF ADEN': [12.5, 48, 450], 'RED SEA': [20, 38.5, 900],
  'MEDITERRANEAN SEA': [35, 18, 1700], 'BALTIC SEA': [57, 19.5, 500], 'BLACK SEA': [43.3, 34.5, 450], 'NORTH SEA': [56, 3, 450], 'NORWEGIAN SEA': [68, 2, 700], 'CARIBBEAN SEA': [15, -75, 1100], 'GULF OF AMERICA': [25, -90, 700], 'GULF OF MEXICO': [25, -90, 700],
  'SEA OF JAPAN': [40, 135, 600], 'YELLOW SEA': [35.5, 123.5, 400], 'CORAL SEA': [-18, 157, 1000], 'TASMAN SEA': [-39, 160, 900], 'BERING SEA': [58, -178, 900], 'BAY OF BENGAL': [14, 88, 800], 'NORTH ATLANTIC OCEAN': [45, -35, 1800] };
// Places far from the middle of their country, where the country's own circle would point at the wrong island. Tried after the base list and before the whole country.
const REGIONS = { OKINAWA: ['JP', 26.5, 127.95, 60, 'Okinawa, Japan'], HOKKAIDO: ['JP', 43.4, 142.8, 250, 'Hokkaido, Japan'], JEJU: ['KR', 33.38, 126.55, 50, 'Jeju, South Korea'], SICILY: ['IT', 37.6, 14.1, 160, 'Sicily, Italy'], SARDINIA: ['IT', 40.1, 9.1, 150, 'Sardinia, Italy'], CRETE: ['GR', 35.25, 24.8, 140, 'Crete, Greece'], PALAWAN: ['PH', 9.8, 118.7, 230, 'Palawan, Philippines'] };
const regionOf = (loc) => { const text = ` ${flat(loc.place)} `, r = Object.entries(REGIONS).find(([n, v]) => v[0] === loc.country && text.includes(` ${n} `))?.[1]; return r ? { place: r[4], country: r[0], lat: r[1], lon: r[2], radiusKm: r[3], precision: 'area' } : null; };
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
const km = (a, b, c, d) => { const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
// Same name, wrong country is the usual mistake: trust the page's own country, or, when it gives none, a distance the country could span.
const inside = (f, code) => f && (f.country ? f.country === code : km(f.lat, f.lon, countries[code][1], countries[code][2]) < countries[code][3] * 2.5 + 30);

export const PORTS = { Yokosuka: ['JP', 35.29, 139.66], Sasebo: ['JP', 33.16, 129.71], 'San Diego': ['US', 32.68, -117.13], Norfolk: ['US', 36.95, -76.33], Mayport: ['US', 30.39, -81.41], 'Pearl Harbor': ['US', 21.35, -157.95], Everett: ['US', 47.99, -122.23],
  Bremerton: ['US', 47.56, -122.64], 'Kings Bay': ['US', 30.8, -81.52], Groton: ['US', 41.39, -72.09], 'New London': ['US', 41.39, -72.09], Guam: ['GU', 13.44, 144.65], Rota: ['ES', 36.62, -6.33], Faslane: ['GB', 56.07, -4.82], 'Souda Bay': ['GR', 35.49, 24.15],
  'Port Klang': ['MY', 3, 101.35], Phuket: ['TH', 7.82, 98.4], 'Laem Chabang': ['TH', 13.08, 100.88], Busan: ['KR', 35.1, 129.09], Bahrain: ['BH', 26.21, 50.61], Singapore: ['SG', 1.32, 104.03], Eilat: ['IL', 29.55, 34.95], Haifa: ['IL', 32.82, 35], Limassol: ['CY', 34.65, 33.02],
  Naples: ['IT', 40.84, 14.27], 'Diego Garcia': ['IO', -7.3, 72.4], 'Subic Bay': ['PH', 14.8, 120.27], Manila: ['PH', 14.58, 120.96], Darwin: ['AU', -12.47, 130.85], Perth: ['AU', -32.23, 115.69], 'Ponce': ['PR', 17.97, -66.62], 'San Juan': ['PR', 18.45, -66.1], 'Guantanamo Bay': ['CU', 19.92, -75.15] };
/** "Returns to Yokosuka", "Departs Port Klang": which port a ship headline names, and which way it is going. */
export function portMove(headline) {
  const m = headline.match(new RegExp(`\\b(arriv\\w+|returns?|visits?|pulls|moors|departs?|leaves?|sails? from)\\b((?:(?!\\bfrom\\b).){0,40}?)\\b(${Object.keys(PORTS).join('|')})\\b`, 'i'));
  if (!m) return null;
  const name = Object.keys(PORTS).find((n) => n.toLowerCase() === m[3].toLowerCase()), [country, lat, lon] = PORTS[name];
  return { move: /^(depart|leave|sail)/i.test(m[1]) ? 'departed' : 'arrived', place: name, country, lat, lon, radiusKm: 5, precision: 'port' };
}
/** `found` is Wikipedia's coordinate for the name, used only when it lies in the country the report gives. Towns and training areas are drawn 50 km wide. */
export function placed(loc, bases, found) {
  if (undisclosed(loc)) return { place: 'Undisclosed location', country: null, lat: null, lon: null, radiusKm: null, precision: 'none' };
  const sure = baseOf(loc, bases) || (!countries[loc.country] && seaOf(loc));
  if (sure) return sure;
  const c = countries[loc.country];
  if (!c) return { place: title(loc.place || loc.country), country: null, lat: null, lon: null, radiusKm: null, precision: 'none' };
  if (inside(found, loc.country)) return { place: `${lookupName(loc)}, ${c[0]}`, country: loc.country, lat: found.lat, lon: found.lon, radiusKm: 50, precision: 'area' };
  const region = regionOf(loc); if (region) return region;
  return { place: loc.place ? `${title(loc.place)}, ${c[0]}` : c[0], country: loc.country, lat: c[1], lon: c[2], radiusKm: Math.max(50, c[3]), precision: 'area' };
}
/** A headline that names one country and no port gets the country's name but no position: a ship is not in the middle of it. */
export function namedCountry(headline) {
  const hits = Object.entries({ ...countries, 'GB-SCT': ['Scotland'] }).filter(([c, v]) => c !== 'US' && v[0].length > 3 && new RegExp(`\\b${v[0].replace(/[^\p{L} ]/gu, '.')}\\b`, 'u').test(headline));
  return hits.length === 1 ? { place: hits[0][1][0], country: hits[0][0].slice(0, 2) } : {};
}
