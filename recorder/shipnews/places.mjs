// Ports and seas a ship report can name. The shared lists, plus the bases and waters that US and allied reports use.
import fs from 'node:fs';
import { PORTS } from '../us/places.mjs';

const GAZ = JSON.parse(fs.readFileSync(new URL('../roster/ships/places.json', import.meta.url)));
const PORT_KM = 8;
/** Written forms first, so "Norfolk Naval Shipyard, Portsmouth" is the yard in Virginia and not the English base. [pattern, name, lat, lon, km] */
const NAMED = [
  ['Norfolk Naval Shipyard|Portsmouth, V(?:irginia|a)', 'Norfolk Naval Shipyard, Virginia', 36.815, -76.295, 4], ['Newport News|HII-NNS', 'Newport News, Virginia', 36.99, -76.44, 5], ['Portsmouth Naval Shipyard|Portsmouth, N(?:ew Hampshire|\\.?H)|Kittery', 'Portsmouth Naval Shipyard, Maine', 43.08, -70.74, 4],
  ['(?:Naval Station|NS|Naval Base) Norfolk', 'Norfolk, Virginia', 36.95, -76.33, 5], ['Little Creek', 'Little Creek, Virginia', 36.92, -76.18, 4], ['Puget Sound Naval Shipyard|Kitsap-Bremerton|Naval Base Kitsap|Bremerton', 'Bremerton, Washington', 47.557, -122.65, 5], ['Bangor, W\\w+', 'Bangor, Washington', 47.74, -122.73, 5],
  ['Naval Station Everett|Everett', 'Everett, Washington', 47.99, -122.23, 5], ['Pascagoula', 'Pascagoula, Mississippi', 30.35, -88.57, 5], ['Port Everglades|Fort Lauderdale', 'Port Everglades, Florida', 26.09, -80.12, 5], ['Port Hueneme', 'Port Hueneme, California', 34.15, -119.21, 5], ['Alameda', 'Alameda, California', 37.77, -122.3, 5],
  ['Ketchikan', 'Ketchikan, Alaska', 55.34, -131.65, 5], ['Kodiak', 'Kodiak, Alaska', 57.73, -152.52, 5], ['Changi', 'Changi, Singapore', 1.32, 104.03, 5], ['Apra Harbou?r|Naval Base Guam', 'Apra Harbor, Guam', 13.44, 144.65, 5], ['Phuket', 'Phuket, Thailand', 7.82, 98.4, 15], ['Map Ta Phut', 'Map Ta Phut, Thailand', 12.66, 101.15, 8], ['Tien Sa', 'Da Nang, Vietnam', 16.12, 108.22, 8],
  ['HMNB Clyde|Faslane', 'Faslane', 56.07, -4.82, 5], ['Scotstoun', 'Scotstoun, Glasgow', 55.88, -4.37, 5], ['Port Stanley|Mare Harbour|East Cove', 'East Cove, Falkland Islands', -51.9, -58.45, 15], ['Stavanger', 'Stavanger', 58.97, 5.73, 8], ['Trondheim', 'Trondheim', 63.44, 10.4, 8], ['Oslo', 'Oslo', 59.9, 10.74, 8], ['Copenhagen', 'Copenhagen', 55.69, 12.6, 8], ['Hamburg', 'Hamburg', 53.54, 9.97, 8], ['Amsterdam', 'Amsterdam', 52.38, 4.9, 8], ['Rotterdam', 'Rotterdam', 51.9, 4.48, 12], ['Riga', 'Riga', 57.03, 24.08, 8], ['Klaipeda', 'Klaipeda', 55.7, 21.12, 8], ['Liverpool', 'Liverpool', 53.41, -3.0, 8], ['Gothenburg', 'Gothenburg', 57.7, 11.9, 8], ['Helsinki', 'Helsinki', 60.16, 24.96, 8],
  ['Tangier', 'Tangier', 35.79, -5.8, 8], ['Valletta', 'Valletta, Malta', 35.89, 14.51, 5], ['Split, Croatia', 'Split', 43.5, 16.44, 5], ['Constan[tţț]a', 'Constanta', 44.17, 28.65, 8], ['Varna', 'Varna', 43.2, 27.92, 8], ['Fujairah', 'Fujairah', 25.17, 56.36, 8], ['Diego Garcia', 'Diego Garcia', -7.3, 72.4, 10], ['Ponta Delgada', 'Ponta Delgada, Azores', 37.74, -25.66, 5], ['Port of Spain', 'Port of Spain', 10.65, -61.52, 5], ['Willemstad', 'Willemstad, Curacao', 12.11, -68.93, 5], ['Kagoshima', 'Kagoshima', 31.58, 130.57, 8], ['Maizuru', 'Maizuru', 35.48, 135.39, 5], ['Yokohama', 'Yokohama', 35.45, 139.66, 8], ['White Beach', 'White Beach, Okinawa', 26.3, 127.91, 5],
  ['Virginia Capes', 'Virginia Capes, off Virginia', 36.5, -74.6, 200], ['Southern California Operating Areas?', 'Off southern California', 32.4, -118.6, 200], ['Guam Operating Area|vicinity of Guam', 'Around Guam', 13.6, 144.6, 350], ['(?:the )?south coast of (?:Shikoku, )?Japan', 'South of Japan', 32.5, 136, 400], ['east of Okinawa', 'East of Okinawa', 26.5, 130, 250],
  ['Straits? of Singapore|Singapore Strait', 'Singapore Strait', 1.2, 103.9, 60], ['Andaman Sea', 'Andaman Sea', 11, 96, 600], ['(?:Straits? of )?Bab[ -]el[ -]Mande[bp](?: Strait)?', 'Bab el-Mandeb Strait', 12.6, 43.4, 60], ['Suez Canal', 'Suez Canal', 30.5, 32.34, 90], ['Panama Canal', 'Panama Canal', 9.1, -79.7, 50], ['Gulf of Alaska', 'Gulf of Alaska', 57, -145, 700],
  ['(?:off (?:the )?(?:coast of )?|near )Cuba|Cuban? coast', 'Off Cuba', 22.6, -79.5, 650], ['Mediterranean(?: Sea)?', 'Mediterranean Sea', 35, 18, 1700], ['Gulf of (?:America|Mexico)', 'Gulf of Mexico', 25, -90, 750], ['Adriatic(?: Sea)?', 'Adriatic Sea', 43, 15, 400], ['Ionian Sea', 'Ionian Sea', 38, 18.5, 300], ['(?:Straits? of )?Florida Straits?|Straits? of Florida', 'Straits of Florida', 24, -81, 250], ['Java Sea', 'Java Sea', -5, 111, 700], ['Coral Sea', 'Coral Sea', -18, 157, 1000], ['Sulu Sea', 'Sulu Sea', 8.5, 120, 400],
];
const fold = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o');
const safe = (s) => fold(s).replace(/[.]/g, '\\.');
/** Names that also mean something else in English, or name several towns. They count only in the form NAMED gives. */
const SKIP = new Set(['Yulin', 'Hamad', 'Victoria', 'Portland', 'Perth', 'Brest', 'Boston', 'New London']);
const EXTRA = [['Boston(?=,|\\b)', 'Boston', 42.35, -71.03, 8], ['Brest(?!,? Belarus)', 'Brest', 48.38, -4.49, 8], ['Fleet Base West|Garden Island, W|HMAS Stirling|Rockingham, W', 'Fleet Base West, Australia', -32.23, 115.69, 5]];
const LIST = [...NAMED, ...EXTRA, ...Object.entries(GAZ.ports).filter(([n]) => !SKIP.has(n)).map(([n, [lat, lon]]) => [safe(n), n.replace(/, .*/, ''), lat, lon, PORT_KM]),
  ...Object.entries(PORTS).filter(([n]) => !SKIP.has(n) && !GAZ.ports[n]).map(([n, [, lat, lon]]) => [safe(n), n, lat, lon, 5]), ...Object.entries(GAZ.seas).map(([n, [lat, lon, km]]) => [safe(n), n, lat, lon, km])]
  .map(([re, place, lat, lon, radiusKm]) => ({ re: new RegExp(`(?<![\\p{L}-])(?:${fold(re)})(?![\\p{L}-])`, 'gu'), place, lat, lon, radiusKm, port: radiusKm <= 20 }));

/** Every place a text names, in order. Where two forms overlap, the first in the list wins. */
export function placesIn(text) {
  const t = fold(text), hits = [];
  for (const { re, ...p } of LIST) for (const m of t.matchAll(re)) { const a = m.index, b = a + m[0].length; if (!hits.some((h) => a < h.b && h.a < b)) hits.push({ ...p, a, b }); }
  return hits.sort((x, y) => x.a - y.a);
}
export { fold };
