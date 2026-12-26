// Satellite heat detections (NASA FIRMS, VIIRS 375 m, no key). Fires and explosions look the same from orbit,
// so a place is reported only when it is unusual against its own previous six days.
import { km } from '../lib/geo.mjs';

export const source = 'NASA FIRMS';
export const url = 'https://firms.modaps.eosdis.nasa.gov/map/';
const ROOT = 'https://firms.modaps.eosdis.nasa.gov/data/active_fire/';
export const FILES = { N20: ROOT + 'noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_7d.csv', N21: ROOT + 'noaa-21-viirs-c2/csv/J2_VIIRS_C2_Global_7d.csv' };
export const BASE_KM = 3;
const MAX_ZONE_KM = 250; // a wider circle takes in too much farmland and industry to mean anything
const DAY = 86400;

/** Areas to watch: each listed base, and each zone where fighting is reported. */
export function areasOf(bases, conflicts) {
  return [
    ...bases.map((b) => ({ id: b.id, type: 'base', name: b.name, lat: b.lat, lon: b.lon, r: BASE_KM })),
    ...conflicts.flatMap((c) => (c.zones || []).filter((z) => /^(war|active)$/.test(z.status || c.status) && z.radiusKm > 0 && z.radiusKm <= MAX_ZONE_KM)
      .map((z, i) => ({ id: `${c.id}-${i}`, type: 'zone', name: z.name, lat: z.lat, lon: z.lon, r: z.radiusKm }))),
  ];
}

/** Areas filed by one-degree latitude band, so that each of a few hundred thousand rows meets only a few of them. */
export function indexAreas(areas) {
  const bands = new Map();
  for (const a of areas) {
    const d = a.r / 111 + 0.01;
    for (let b = Math.floor(a.lat - d); b <= Math.floor(a.lat + d); b++) (bands.get(b) || bands.set(b, []).get(b)).push(a);
  }
  return bands;
}

/** Counts per area and per 24-hour step back from `now`: [last day, the day before, ...]. */
export function countRows(lines, bands, now, counts = new Map()) {
  let col = null;
  let newest = 0;
  for (const line of lines) {
    const f = line.split(',');
    if (!col) {
      col = Object.fromEntries(f.map((n, i) => [n.trim(), i]));
      if (!['latitude', 'longitude', 'acq_date', 'acq_time', 'confidence'].every((n) => n in col)) throw new Error('FIRMS columns changed');
      continue;
    }
    if (f.length < 5) continue;
    const lat = +f[col.latitude], lon = +f[col.longitude];
    const hm = f[col.acq_time].padStart(4, '0');
    const t = Date.parse(`${f[col.acq_date]}T${hm.slice(0, 2)}:${hm.slice(2)}:00Z`) / 1000;
    if (!Number.isFinite(t) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (t > newest) newest = t;
    if (/^l/i.test(f[col.confidence])) continue; // low confidence is mostly sun glint
    const k = Math.floor((now - t) / DAY);
    if (k < 0 || k > 6) continue;
    for (const a of bands.get(Math.floor(lat)) || []) {
      if (km(lat, lon, a.lat, a.lon) > a.r) continue;
      const c = counts.get(a.id) || counts.set(a.id, { days: Array(7).fill(0), latest: 0 }).get(a.id);
      c.days[k]++;
      if (t > c.latest) c.latest = t;
    }
  }
  return { counts, newest };
}

const median = (v) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function signalsFrom(areas, counts) {
  const out = [];
  for (const a of areas) {
    const c = counts.get(a.id);
    if (!c || !c.days[0]) continue;
    const [value, ...before] = c.days;
    const usual = median(before);
    const unusual = a.type === 'base' ? before.every((n) => n === 0) : value >= 20 && value > Math.max(...before) && value >= 2 * usual;
    if (a.type === 'base' && !unusual) continue; // a base that glows most days is a boiler or a flare, not news
    out.push({
      id: `heat-${a.id}`, kind: 'heat', situation: null, supports: unusual,
      label: a.type === 'base' ? `Heat seen from space at ${a.name}` : `Heat detections around ${a.name}`,
      value: `${value} in 24 hours`,
      normal: a.type === 'base' ? 'none in the 6 days before' : `${usual} a day (middle of the 6 days before)`,
      lat: a.lat, lon: a.lon, radiusKm: a.r, place: a.name, time: new Date(c.latest * 1000).toISOString(), source, url,
      falseAlarms: a.type === 'base'
        ? 'Training fires, planned burning, waste burning and accidents look the same as an attack.'
        : 'Farm burning, wildfires, gas flares and industry look the same as fighting. Cloud hides real fires.',
    });
  }
  return out;
}

async function* linesOf(body) {
  let rest = '';
  for await (const part of body.pipeThrough(new TextDecoderStream())) {
    const rows = (rest + part).split('\n');
    rest = rows.pop();
    yield rows;
  }
  if (rest) yield [rest];
}

export async function read({ bases, conflicts, now }) {
  const areas = areasOf(bases, conflicts), bands = indexAreas(areas), counts = new Map();
  let newest = 0;
  // Both satellites or neither: with one missing, the counts would drop for a reason that is not on the ground.
  await Promise.all(Object.values(FILES).map(async (u) => {
    const r = await fetch(u, { headers: { 'User-Agent': 'open-source-military-tracker' }, signal: AbortSignal.timeout(40000) });
    if (!r.ok) throw new Error(`FIRMS HTTP ${r.status}`);
    let header = null, last = 0;
    for await (const rows of linesOf(r.body)) {
      if (!rows.length) continue;
      const res = countRows(header ? [header, ...rows] : rows, bands, now, counts);
      header ||= rows[0];
      last = Math.max(last, res.newest);
    }
    if (now - last > 12 * 3600) throw new Error('FIRMS file is stale');
    newest = Math.max(newest, last);
  }));
  return { signals: signalsFrom(areas, counts), dataTime: newest };
}
