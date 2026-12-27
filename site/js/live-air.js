// Newer positions for military aircraft the map already knows, read by the viewer's own browser from AvioADSB. No account.
// It hears fewer aircraft than adsb.lol, but it lets a web page read it, so those move on real signals between recordings.
// Terms: 100 requests a day per network, one every 10 seconds at most, non-commercial, with credit (CC BY-NC 4.0). For showing only: nothing here is saved to our files.
export const CREDIT = [['https://avioadsb.org/', 'AvioADSB'], ['https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY-NC 4.0']];
const URL = 'https://avioadsb.org/v1/mil', MIN = 60e3;
const num = v => Number.isFinite(v) ? v : null;

/** [{id, lat, lon, alt, kt, hdg, seen}] with `seen` in milliseconds, for aircraft with a position from the last minute. */
export function readAir(j) {
  const now = j?.now > 1e11 ? j.now : j?.now * 1000; if (!Number.isFinite(now)) return [];
  return (j.ac || []).filter(a => /^[0-9a-f]{6}$/.test(a.hex) && Number.isFinite(a.lat) && Number.isFinite(a.lon) && Math.abs(a.lat) <= 90 && Math.abs(a.lon) <= 180 && (a.lat || a.lon) && a.seen_pos <= 60)
    .map(a => ({id: 'ac-' + a.hex, lat: a.lat, lon: a.lon, alt: a.alt_baro === 'ground' ? 0 : num(a.alt_baro ?? a.alt_geom), kt: num(a.gs), hdg: num(a.track), seen: Math.round(now - a.seen_pos * 1000)}));
}
/** An aircraft with its newer signal, or unchanged when there is none or no aircraft could have flown that far. */
export function withSignal(x, s) {
  if (!s || !(s.seen > x.seen) || x.layer === 'ship') return x;
  const km = Math.hypot(s.lat - x.lat, ((s.lon - x.lon + 540) % 360 - 180) * Math.cos(s.lat * Math.PI / 180)) * 111.2;
  if (km > (x.near ? x.radiusKm : 5) + (s.seen - x.seen) / 36e5 * 2500) return x;
  const {near, radiusKm, ...rest} = x; return {...rest, ...s, old: false, via: 'AvioADSB'};
}
/** How long after one request the next may follow, in milliseconds, from the limits the last answer gave.
 *  `focus` is 2 while an aircraft it hears is open, 1 while one is in view, and 0 when none is: the day's requests go where they show. */
export function pause(focus, {status, left, reset, retry}) {
  if (status === 429) return Math.max(retry || 0, left === 0 && reset > 0 ? reset : 60) * 1000;
  if (left === 0) return Math.max(60, reset || 3600) * 1000;
  if (status !== 200) return 5 * MIN;
  return left > 50 ? [5 * MIN, 20e3, 11e3][focus] : left > 15 ? [10 * MIN, MIN, 20e3][focus] : [30 * MIN, 2 * MIN, MIN][focus];
}
/** Reads while `wanted()` is true. Stops by itself when the day's requests are used up, until the network allows more. */
export function startAir({wanted, onAir, focus = () => 1, fetch: get = (...a) => fetch(...a), now = Date.now}) {
  let asked = 0, answer = null, busy = false, known = new Set();
  async function step() {
    if (busy || !wanted() || answer && now() < asked + pause(focus(known), answer)) return; busy = true;
    try {
      const r = await get(URL, {signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer'}), h = k => { const v = r.headers.get(k); return v == null ? undefined : +v; };
      asked = now(); answer = {status: r.status, left: h('x-ratelimit-remaining') ?? 100, reset: h('x-ratelimit-reset'), retry: h('retry-after')};
      if (r.ok) { const l = readAir(await r.json()); known = new Set(l.map(x => x.id)); onAir(l); }
    } catch { asked = now(); answer = {status: 0}; } finally { busy = false; }
  }
  const timer = setInterval(step, 2000); timer.unref?.(); step();
  return {stop: () => clearInterval(timer)};
}
