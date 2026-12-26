// Countries whose main airports all stop sending weather reports (NOAA Aviation Weather Center, public domain).
// Airports send one or two an hour, day and night, and all go quiet when airspace closes or links are cut.
// Tried on 2024-2025 for 22 countries: silences of 12 hours or more came in the Iran (June 2025) and Pakistan (May 2025)
// fighting, on Yom Kippur in Israel, and three times with no cause found (Iraq once, Egypt twice).
// It came 1 to 3 days after the first strikes in those two wars, so it shows disruption and does not foretell an attack.
import { gunzipSync } from 'node:zlib';
import { km } from '../lib/geo.mjs';

export const source = 'NOAA Aviation Weather Center';
export const url = 'https://aviationweather.gov/data/metar/';
const FILE = 'https://aviationweather.gov/data/cache/metars.cache.csv.gz';
const H = 3600;
export const SILENT_H = 12, FEED_WINDOW = 1.5 * H;
// Airports that reported steadily through 2024 and 2025. Ukraine is absent: it has sent none since February 2022.
export const COUNTRIES = {
  Iran: 'OIII OIIE OIFM OISS OIMM OIKB', Pakistan: 'OPKC OPLA OPIS OPPS', Israel: 'LLBG LLER LLHA', Iraq: 'ORBI ORMM ORER ORNI',
  Cuba: 'MUHA MUVR MUHG MUCU MUCM', Venezuela: 'SVMI SVVA SVBC SVBM', Taiwan: 'RCTP RCSS RCKH RCMQ', 'South Korea': 'RKSI RKSS RKPK RKPC',
  'western Russia': 'UUEE UUDD URSS ULLI URWW UWWW', Belarus: 'UMMS UMGG UMBB', Poland: 'EPWA EPKK EPGD EPRZ', Jordan: 'OJAI OJAQ OJAM',
  'Saudi Arabia': 'OERK OEJN OEDF OEMA', India: 'VIDP VABB VIAR', Azerbaijan: 'UBBB UBBG UBBN', Armenia: 'UDYZ UDSG', Egypt: 'HECA HEGN HESH HEBA',
  Japan: 'RJTT RJAA RJFF ROAH', Philippines: 'RPLL RPVM RPMD', Turkey: 'LTFM LTAC LTAI LTBJ', China: 'ZBAA ZSPD ZGGG ZSAM ZSFZ',
};
const WATCHED = new Set(Object.values(COUNTRIES).flatMap((s) => s.split(' ')));

/** Newest report of each watched airport: { OIII: { t, lat, lon } }. */
export function parse(csv) {
  const lines = csv.split('\n'), at = lines.findIndex((l) => l.startsWith('raw_text,station_id,observation_time,latitude,longitude'));
  if (at < 0) throw new Error('weather file columns changed');
  const out = {};
  for (const l of lines.slice(at + 1)) {
    // The first column is quoted free text, so the rest is read from after its closing quote.
    const f = l.slice(l.startsWith('"') ? l.indexOf('",') + 2 : l.indexOf(',') + 1).split(',');
    if (!WATCHED.has(f[0])) continue;
    const t = Date.parse(f[1]) / 1000, lat = parseFloat(f[2]), lon = parseFloat(f[3]);
    if ([t, lat, lon].every(Number.isFinite) && !(out[f[0]]?.t >= t)) out[f[0]] = { t, lat, lon };
  }
  return out;
}

/** Remembers when each airport was last heard. After a gap in our own checks, silence is counted from now, not from before the gap. */
export function remember(mem, heard, now) {
  const gap = mem.checked && now - mem.checked > 3 * H;
  const last = (mem.last ||= {});
  if (gap) for (const s of Object.values(last)) if (mem.checked - s.t < 3 * H) s.t = Math.max(s.t, now - FEED_WINDOW);
  for (const [id, h] of Object.entries(heard)) if (!last[id] || h.t > last[id].t) last[id] = h;
  mem.checked = now;
}

/** Yom Kippur, from the evening before to the evening after: Israel's airports close every year. */
export function yomKippur(t) {
  const f = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', timeZone: 'Asia/Jerusalem' });
  return [0, 86400].some((d) => /^10 Tishri|^Tishri 10/.test(f.format(new Date((t + d) * 1000))));
}

export function judge(mem, now) {
  const silent = [];
  for (const [country, ids] of Object.entries(COUNTRIES)) {
    const known = ids.split(' ').map((i) => mem.last[i]).filter(Boolean);
    if (known.length < 2) continue; // too few heard so far to speak for a country
    const latest = Math.max(...known.map((s) => s.t));
    silent.push({ country, known, latest, hours: Math.floor((now - latest) / H) });
  }
  if (silent.filter((s) => s.hours >= 3).length >= 5) throw new Error('many countries quiet at once, so the feed is at fault');
  return silent.filter((s) => s.hours >= SILENT_H).map(({ country, known, latest, hours }) => {
    const mean = (k) => Math.round((known.reduce((n, s) => n + s[k], 0) / known.length) * 100) / 100, lat = mean('lat'), lon = mean('lon');
    const holiday = country === 'Israel' && yomKippur(latest);
    return {
      id: `airports-${country.toLowerCase().replaceAll(' ', '-')}`, kind: 'airports', situation: null, supports: !holiday,
      label: `Main airports in ${country} stopped sending weather reports`,
      value: `${known.length} airports silent for ${hours} hours`, normal: 'reports every hour, day and night',
      lat, lon, radiusKm: Math.ceil(Math.max(...known.map((s) => km(lat, lon, s.lat, s.lon)))), place: country,
      time: new Date(latest * 1000).toISOString(), source, url,
      falseAlarms: (holiday ? 'Israel closes its airports for Yom Kippur every year, so this is expected. ' : '')
        + 'A broken data link looks the same. In a two-year test on 22 countries, 3 of the long silences had no cause we could find. In past wars it came after the first strikes, not before.',
    };
  });
}

export async function read({ state, now }) {
  const r = await fetch(FILE, { headers: { 'User-Agent': 'open-source-military-tracker' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`weather file HTTP ${r.status}`);
  const heard = parse(gunzipSync(Buffer.from(await r.arrayBuffer())).toString());
  const newest = Math.max(0, ...Object.values(heard).map((s) => s.t));
  if (now - newest > 2 * H) throw new Error('weather file is stale');
  remember((state.airports ||= {}), heard, now);
  return { signals: judge(state.airports, now), dataTime: newest };
}
