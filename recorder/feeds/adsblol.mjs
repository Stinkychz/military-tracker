// Live military aircraft from adsb.lol. No key; 500 requests a day per address.
import { countryOf, realAddress } from '../lib/country.mjs';
import { validPos } from '../lib/geo.mjs';
import { getJson } from '../lib/http.mjs';

export const kind = 'air';
export const attribution = 'adsb.lol, ODbL 1.0';
export const url = 'https://www.adsb.lol/';
export const read = async () => parseAdsb(await getJson('https://api.adsb.lol/v2/mil'));

const num = (v) => (Number.isFinite(v) ? v : null);

export function parseAdsb(j) {
  const now = Math.round((j.now > 1e11 ? j.now / 1000 : j.now));
  const seen = new Map();
  for (const a of j.ac || []) {
    if (!realAddress(a.hex || '')) continue;
    if (a.t === 'TWR' || /^C/.test(a.category || '')) continue; // fixed transmitters and ground vehicles
    const ground = a.alt_baro === 'ground';
    // After 60 seconds without a fix the feed moves the position to lastPosition; it stays true for its own, older time.
    const old = !validPos(a.lat, a.lon) && validPos(a.lastPosition?.lat, a.lastPosition?.lon) && Number.isFinite(a.lastPosition.seen_pos) ? a.lastPosition : null;
    const fix = old || a, hasPos = validPos(fix.lat, fix.lon);
    const o = {
      id: 'ac-' + a.hex, heardT: Math.round(now - (a.seen || 0)),
      meta: { name: (a.flight || '').trim(), type: a.t || '', reg: a.r || '', op: '', country: countryOf(a.hex), kind: 'air', milSource: 'feed' },
      rate: num(a.baro_rate ?? a.geom_rate), pos: null,
    };
    if (hasPos) {
      const flag = old ? 'o' : (ground ? 'g' : '') + (a.type === 'mlat' ? 'm' : /^tis/.test(a.type || '') ? 't' : '');
      o.pos = { t: Math.round(now - (fix.seen_pos || 0)), lat: +fix.lat.toFixed(4), lon: +fix.lon.toFixed(4),
        // Height, speed and heading are from now, so they don't belong to an older fix.
        alt: old ? null : ground ? 0 : num(a.alt_baro ?? a.alt_geom), kt: old || a.gs == null ? null : Math.round(a.gs),
        hdg: old || a.track == null ? null : Math.round(a.track), flag };
    } else if (validPos(a.rr_lat, a.rr_lon)) o.rough = [+a.rr_lat.toFixed(1), +a.rr_lon.toFixed(1)]; // where the receiver is, not the aircraft
    seen.set(o.id, o);
  }
  return { t: now, obs: [...seen.values()] };
}
