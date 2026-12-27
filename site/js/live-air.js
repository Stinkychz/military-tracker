// Newer positions for military aircraft the map already knows, read by the viewer's own browser from AvioADSB. No account.
// It hears fewer aircraft than adsb.lol, but it lets a web page read it, so those move on real signals between recordings.
// Terms: 100 requests a day per network, one every 10 seconds at most, non-commercial, with credit (CC BY-NC 4.0). For showing only: nothing here is saved to our files.
export const CREDIT = [['https://avioadsb.org/', 'AvioADSB'], ['https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY-NC 4.0']];
const URL = 'https://avioadsb.org/v1/mil', FAST = 20e3, SLOW = 60e3;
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
/** How long to wait before the next request, in milliseconds, from the limits the last answer gave. */
export function pause(status, left, reset, retry) {
  if (status === 429) return Math.max(retry || 0, left === 0 && reset > 0 ? reset : 60) * 1000;
  if (left === 0) return Math.max(60, reset || 3600) * 1000;
  return status !== 200 ? 5 * SLOW : left > 50 ? FAST : SLOW;
}
/** Reads while `wanted()` is true. Stops by itself when the day's requests are used up, until the network allows more. */
export function startAir({wanted, onAir, fetch: get = (...a) => fetch(...a), now = Date.now}) {
  let next = 0, busy = false;
  async function step() {
    if (busy || now() < next || !wanted()) return; busy = true;
    try {
      const r = await get(URL, {signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer'}), h = k => { const v = r.headers.get(k); return v == null ? undefined : +v; };
      next = now() + pause(r.status, h('x-ratelimit-remaining'), h('x-ratelimit-reset'), h('retry-after'));
      if (r.ok) onAir(readAir(await r.json()));
    } catch { next = Math.max(next, now() + 5 * SLOW); } finally { busy = false; }
  }
  const timer = setInterval(step, 2000); timer.unref?.(); step();
  return {stop: () => clearInterval(timer)};
}
