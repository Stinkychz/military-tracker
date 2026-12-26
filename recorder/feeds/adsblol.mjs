// Live military aircraft from adsb.lol. No key; 500 requests a day per address.
import { countryOf } from '../lib/country.mjs';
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
    if (!a.hex || a.hex.startsWith('~')) continue;          // anonymous addresses are not a stable identity
    if (a.t === 'TWR' || /^C/.test(a.category || '')) continue; // fixed transmitters and ground vehicles
    const ground = a.alt_baro === 'ground';
    const hasPos = validPos(a.lat, a.lon);
    const o = {
      id: 'ac-' + a.hex, heardT: Math.round(now - (a.seen || 0)),
      meta: { name: (a.flight || '').trim(), type: a.t || '', reg: a.r || '', op: '', country: countryOf(a.hex), kind: 'air' },
      rate: num(a.baro_rate ?? a.geom_rate), pos: null,
    };
    if (hasPos) {
      const flag = (ground ? 'g' : '') + (a.type === 'mlat' ? 'm' : /^tis/.test(a.type || '') ? 't' : '');
      o.pos = { t: Math.round(now - (a.seen_pos || 0)), lat: +a.lat.toFixed(4), lon: +a.lon.toFixed(4),
        alt: ground ? 0 : num(a.alt_baro ?? a.alt_geom), kt: a.gs == null ? null : Math.round(a.gs),
        hdg: a.track == null ? null : Math.round(a.track), flag };
    }
    seen.set(o.id, o);
  }
  return { t: now, obs: [...seen.values()] };
}
