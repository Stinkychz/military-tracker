// Shallow tremors at known nuclear test sites (USGS catalogue, public domain).
import { getJson } from '../lib/http.mjs';

export const source = 'USGS';
export const url = 'https://earthquake.usgs.gov/earthquakes/map/';
export const SITES = [
  { id: 'punggye-ri', name: 'Punggye-ri test site, North Korea', lat: 41.28, lon: 129.09 },
  { id: 'lop-nor', name: 'Lop Nor test site, China', lat: 41.6, lon: 88.4 },
  { id: 'novaya-zemlya', name: 'Novaya Zemlya test site, Russia', lat: 73.4, lon: 54.9 },
  { id: 'nevada', name: 'Nevada test site, US', lat: 37.1, lon: -116.05 },
  { id: 'pokhran', name: 'Pokhran test site, India', lat: 27.1, lon: 71.75 },
  { id: 'chagai', name: 'Chagai test site, Pakistan', lat: 28.8, lon: 64.95 },
];
export const RADIUS_KM = 50, MIN_MAG = 3;

export function judge(site, features, now) {
  const quakes = features.map((f) => ({ t: f.properties.time / 1000, mag: f.properties.mag, type: f.properties.type, depth: f.geometry.coordinates[2], url: f.properties.url }))
    .filter((q) => q.mag >= MIN_MAG && (q.depth == null || q.depth <= 15 || /explosion/.test(q.type || '')));
  const recent = quakes.filter((q) => now - q.t <= 7 * 86400).sort((a, b) => b.mag - a.mag);
  if (!recent.length) return null;
  const q = recent[0], before = quakes.length - recent.length, named = /explosion/.test(q.type || '');
  return {
    id: `tremor-${site.id}`, kind: 'tremor', situation: null, supports: named || before === 0,
    label: `${named ? 'Explosion' : 'Shallow tremor'} at ${site.name}`,
    value: `magnitude ${q.mag}${q.depth == null ? '' : `, ${Math.round(q.depth)} km deep`}`, normal: `${before} like it in the year before`,
    lat: site.lat, lon: site.lon, radiusKm: RADIUS_KM, place: site.name, time: new Date(q.t * 1000).toISOString(), source,
    url: /^https:/.test(q.url || '') ? q.url : url,
    falseAlarms: 'Natural earthquakes, tunnel collapses and mining are far more common than tests. Early depth figures are often wrong.',
  };
}

export async function read({ now }) {
  const start = new Date((now - 365 * 86400) * 1000).toISOString().slice(0, 10);
  const all = await Promise.all(SITES.map(async (s) => judge(s, (await getJson(
    `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=${s.lat}&longitude=${s.lon}&maxradiuskm=${RADIUS_KM}&minmagnitude=${MIN_MAG}&starttime=${start}`)).features, now)));
  return { signals: all.filter(Boolean), dataTime: now };
}
