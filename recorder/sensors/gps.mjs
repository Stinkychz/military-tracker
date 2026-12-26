// GPS interference, read from what airliners report about their own position accuracy (adsb.lol).
// NACp 8 is the accuracy US rules require of ADS-B aircraft; interference drives it lower.
import { getJson } from '../lib/http.mjs';

export const source = 'adsb.lol, ODbL 1.0';
export const url = 'https://www.adsb.lol/';
const NM250 = 463;
export const REGIONS = [
  { id: 'florida-cuba', situation: 'cuba', name: 'Florida Strait and Cuba', lat: 23.6, lon: -81.0 },
  { id: 'gulf', situation: 'iran', name: 'the Persian Gulf and Strait of Hormuz', lat: 26.0, lon: 54.0 },
  { id: 'taiwan', situation: 'taiwan', name: 'Taiwan', lat: 24.2, lon: 120.6 },
  { id: 'baltic', situation: 'baltic', name: 'the southern Baltic', lat: 55.6, lon: 20.5 },
  { id: 'gulf-finland', situation: 'baltic', name: 'the Gulf of Finland', lat: 59.6, lon: 25.5 },
  { id: 'levant', situation: null, name: 'Israel, Lebanon and Cyprus', lat: 33.6, lon: 34.2 },
  { id: 'black-sea', situation: null, name: 'the western Black Sea', lat: 43.8, lon: 29.5 },
  { id: 'korea', situation: null, name: 'the Korean border area', lat: 37.7, lon: 126.6 },
];
export const MIN_AIRCRAFT = 12, MIN_HISTORY = 40, KEEP_DAYS = 21;

/** Airborne aircraft sending their own quality figures, and how many of those figures are bad. */
export function measure(j) {
  let n = 0, bad = 0;
  for (const a of j.ac || []) {
    if (a.type !== 'adsb_icao' || !(a.version >= 1) || a.alt_baro === 'ground' || !Number.isFinite(a.nac_p) || (a.seen ?? 0) > 60) continue;
    n++;
    if (a.nac_p < 8) bad++;
  }
  // One is taken off so that a single aircraft with a faulty receiver never shows as interference.
  return { n, bad, pct: n ? Math.round((1000 * Math.max(0, bad - 1)) / n) / 10 : 0 };
}

/** `past` = earlier shares for this region. "Normal" stays unknown until there are enough of them. */
export function judge(region, m, past, t, kp) {
  const enough = past.length >= MIN_HISTORY;
  const s = [...past].sort((a, b) => a - b);
  const usual = enough ? s[Math.floor(s.length / 2)] : null, high = enough ? s[Math.floor(s.length * 0.95)] : null;
  const storm = kp != null && kp >= 6;
  return {
    id: `gps-${region.id}`, kind: 'gps', situation: region.situation,
    supports: enough && !storm && m.pct > 10 && m.pct > high,
    label: `Aircraft reporting poor GPS near ${region.name}`,
    value: `${m.pct}% of ${m.n} aircraft`,
    normal: enough ? `${usual}% (middle of ${past.length} earlier readings)` : `not known yet (${past.length} of ${MIN_HISTORY} readings collected)`,
    lat: region.lat, lon: region.lon, radiusKm: NM250, place: region.name, time: new Date(t * 1000).toISOString(), source, url,
    falseAlarms: 'Faulty aircraft equipment and solar storms do this too. Defensive jamming is routine in some areas. It shows interference in the air, not who causes it.'
      + (storm ? ` A solar storm is under way now (Kp ${kp}), so this reading is not counted.` : ''),
  };
}

/** How busy the sky is, against earlier readings at the same time of day: airlines that cancel or go around leave a gap here. */
export const MIN_SAME_HOUR = 14;
export function traffic(region, n, past, t) {
  const hour = (x) => (x / 3600) % 24, apart = (x) => Math.min(Math.abs(hour(x) - hour(t)), 24 - Math.abs(hour(x) - hour(t)));
  const same = past.filter(([x, , k]) => Number.isFinite(k) && apart(x) <= 1.5).map(([, , k]) => k).sort((a, b) => a - b), enough = same.length >= MIN_SAME_HOUR;
  const usual = enough ? same[Math.floor(same.length / 2)] : null;
  return {
    id: `traffic-${region.id}`, kind: 'air_traffic', situation: region.situation, supports: false, // not tested on past operations, so it never counts
    label: enough && n < usual / 2 ? `Far fewer aircraft than usual near ${region.name}` : `Aircraft heard near ${region.name}`,
    value: `${n} aircraft`, normal: enough ? `${usual} at this time of day (middle of ${same.length} earlier readings)` : `not known yet (${same.length} of ${MIN_SAME_HOUR} readings at this time of day collected)`,
    lat: region.lat, lon: region.lon, radiusKm: NM250, place: region.name, time: new Date(t * 1000).toISOString(), source, url,
    falseAlarms: 'Storms, holidays, and volunteer receivers dropping out all lower the count. Aircraft that don’t send their own position are not counted.',
  };
}

export async function read({ state, now }) {
  const kp = await getJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json')
    .then((k) => { const v = Number(k.at(-1)?.Kp); return Number.isFinite(v) ? v : null; }).catch(() => null);
  const hist = (state.gps ||= {}), signals = [];
  let failed = 0;
  for (const r of REGIONS) {
    try {
      const heard = await getJson(`https://api.adsb.lol/v2/point/${r.lat}/${r.lon}/250`), m = measure(heard);
      if (m.n < MIN_AIRCRAFT) continue; // too few aircraft to say anything, which is not the same as no interference
      const h = (hist[r.id] || []).filter(([t]) => now - t < KEEP_DAYS * 86400);
      signals.push(judge(r, m, h.map(([, p]) => p), now, kp), traffic(r, m.n, h, now));
      hist[r.id] = [...h, [now, m.pct, m.n]];
    } catch { failed++; }
    await new Promise((s) => setTimeout(s, 1000));
  }
  if (failed === REGIONS.length) throw new Error('adsb.lol did not answer');
  return { signals, dataTime: now };
}
