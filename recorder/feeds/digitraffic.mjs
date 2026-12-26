// Ships in and around Finnish waters from Fintraffic. No key.
import { countryOfMmsi } from '../lib/country.mjs';
import { validPos } from '../lib/geo.mjs';
import { getJson, UA } from '../lib/http.mjs';

export const kind = 'ship';
export const attribution = 'Fintraffic / digitraffic.fi, CC BY 4.0';
export const url = 'https://www.digitraffic.fi/en/';
export async function read() {
  const now = Math.floor(Date.now() / 1000), h = { 'Digitraffic-User': UA };
  const [v, l] = await Promise.all([
    getJson('https://meri.digitraffic.fi/api/ais/v1/vessels', h),
    getJson('https://meri.digitraffic.fi/api/ais/v1/locations', h)]);
  return { ...parseAis(v, l, now), feedTotal: (l.features || []).length }; // health is judged on all ships, since military ones are few
}

export function parseAis(vessels, locs, now) {
  const mil = new Map(vessels.filter((v) => v.shipType === 35).map((v) => [v.mmsi, v]));
  const obs = [];
  for (const f of locs.features || []) {
    const v = mil.get(f.mmsi);
    const [lon, lat] = f.geometry?.coordinates || [];
    if (!v || !validPos(lat, lon)) continue;
    const p = f.properties;
    const t = Math.round(p.timestampExternal / 1000);
    if (now - t > 1800) continue; // the feed keeps repeating old positions; those are not "heard now"
    obs.push({ id: 'ms-' + f.mmsi, heardT: t, rate: null,
      meta: { name: (v.name || '').trim(), type: 'Military vessel (self-reported)', reg: v.callSign || '', op: '', country: countryOfMmsi(f.mmsi), kind: 'ship' },
      pos: { t, lat: +lat.toFixed(4), lon: +lon.toFixed(4), alt: null, kt: p.sog < 102 ? Math.round(p.sog * 10) / 10 : null,
        hdg: p.cog < 360 ? Math.round(p.cog) : null, flag: '' } });
  }
  return { t: now, obs };
}
