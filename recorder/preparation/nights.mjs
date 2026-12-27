// The next five nights at each conflict: moonlight, cloud and waves. Weather conditions only.
// Moonlight was tried on 21 past strikes and landings that began at night or near dawn (RESULTS.md): 9 came in moonless or thin-moon hours,
// where chance alone gives about 11 or 12. So a dark night says nothing about whether or when an attack comes, and this never feeds the odds.
import { nights } from './sky.mjs';
import { readGrid } from './grib.mjs';

const H = 3600e3, GFS = 'https://noaa-gfs-bdp-pds.s3.amazonaws.com', WAVES = 'https://pae-paha.pacioos.hawaii.edu/erddap/griddap/ww3_global';
export const NIGHTS = 5;
export const SOURCES = [
  { name: 'NOAA Global Forecast System (cloud)', url: 'https://registry.opendata.aws/noaa-gfs-bdp-pds/' },
  { name: 'PacIOOS, University of Hawaii, WaveWatch III global model (waves)', url: 'https://www.pacioos.hawaii.edu/waves/model-global/' },
];
const pad = (n, w) => String(n).padStart(w, '0');
/** The forecast runs to try, newest first. A run is complete about 5 hours after its start. */
export const cycles = (now) => [0, 1, 2].map((i) => (Math.floor((now - 5 * H) / (6 * H)) - i) * 6 * H);
export function cloudUrl(cycle, hour) {
  const d = new Date(cycle), day = d.toISOString().slice(0, 10).replace(/-/g, ''), hh = pad(d.getUTCHours(), 2);
  return `${GFS}/gfs.${day}/${hh}/atmos/gfs.t${hh}z.pgrb2.1p00.f${pad(hour, 3)}`;
}
/** Byte range of the whole-sky cloud field, at that moment and not averaged, from the file's index. */
export function cloudRange(idx) {
  const l = idx.trim().split('\n'), i = l.findIndex((x) => /:TCDC:entire atmosphere:(\d+ hour fcst|anl):/.test(x));
  if (i < 0 || !l[i + 1]) throw new Error('no cloud field in the forecast index');
  return [+l[i].split(':')[1], +l[i + 1].split(':')[1] - 1];
}
export function waveUrl([lat, lon], from, to) {
  const t = (ms) => new Date(ms).toISOString().slice(0, 13) + ':00:00Z';
  return `${WAVES}.csv?Thgt%5B(${t(from)}):3:(${t(to)})%5D%5B(0.0)%5D%5B(${lat})%5D%5B(${((lon % 360) + 360) % 360})%5D`;
}
export function waveRows(csv) {
  const l = csv.trim().split('\n');
  if (!l[0].startsWith('time,')) throw new Error('unexpected wave reply');
  return l.slice(2).map((x) => x.split(',')).map((f) => [Date.parse(f[0]), f[4] === 'NaN' ? NaN : +f[4]]).filter((r) => Number.isFinite(r[0]) && Number.isFinite(r[1]));
}
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
/** clouds: [[time, grid]], waves: { id: [[time, metres]] }. Anything the forecast doesn't reach is null, never filled in. */
export function outlook(places, clouds, waves, now) {
  const out = {};
  for (const [id, p] of Object.entries(places)) {
    if (id[0] === '_') continue;
    out[id] = { place: p.place, nights: nights(now, NIGHTS, ...p.sky).map((n) => {
      const during = (rows) => rows.filter(([t]) => t >= n.from - 1.5 * H && t <= n.to + 1.5 * H).map((r) => r[1]);
      const c = during(clouds).map((g) => g.at(...p.sky)).filter(Number.isFinite), w = during(waves[id] || []);
      return { from: new Date(n.from).toISOString(), to: new Date(n.to).toISOString(), hours: n.hours, darkHours: n.dark, darkFrom: n.darkFrom && new Date(n.darkFrom).toISOString(), darkTo: n.darkTo && new Date(n.darkTo).toISOString(),
        moonLit: +n.lit.toFixed(2), cloud: c.length > 1 ? Math.round(mean(c)) : null, waveMax: w.length > 1 ? +Math.max(...w).toFixed(1) : null };
    }) };
  }
  return out;
}

export async function collect(places, now, get) {
  let cycle, clouds = [], why = {};
  for (const c of cycles(now)) {
    try { await get(cloudUrl(c, 144) + '.idx', 'text'); cycle = c; break; } catch (e) { why.cloud = e.message; }
  }
  if (cycle != null) {
    const hours = []; for (let h = 3; h <= 144; h += 3) if (cycle + h * H > now) hours.push(h);
    const next = hours[Symbol.iterator]();
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (const h of next) try {
        const [a, b] = cloudRange(await get(cloudUrl(cycle, h) + '.idx', 'text'));
        clouds.push([cycle + h * H, readGrid(await get(cloudUrl(cycle, h), 'bytes', { Range: `bytes=${a}-${b}` }))]);
      } catch (e) { why.cloud = e.message; }
    }));
    if (clouds.length > hours.length * 0.8) delete why.cloud;
  }
  const waves = {};
  for (const [id, p] of Object.entries(places)) if (p.sea) try { waves[id] = waveRows(await get(waveUrl(p.sea, now, now + 5 * 24 * H), 'text')); } catch (e) { why.waves = e.message; }
  if (!clouds.length && !Object.keys(waves).length) throw new Error(why.cloud || why.waves);
  return { v: 1, generated: new Date(now).toISOString(), about: 'Forecast darkness, cloud and waves for the next nights. Conditions only: on past operations moonlight did not foretell when force was used.', forecastRun: cycle != null ? new Date(cycle).toISOString() : null, missing: why, sources: SOURCES, places: outlook(places, clouds.sort((a, b) => a[0] - b[0]), waves, now) };
}
