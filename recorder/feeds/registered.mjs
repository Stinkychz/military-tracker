// Military aircraft that adsb.lol's own military list leaves out, asked for by address: ones that a public registry says belong to armed forces,
// contractors that work for them, and listed ones heard before. The list is made daily by recorder/roster/registry.mjs.
import { getJson } from '../lib/http.mjs';
import { parseAdsb } from './adsblol.mjs';

export const kind = 'air';
export const attribution = 'adsb.lol, ODbL 1.0; owners from the FAA Aircraft Registry (public domain) and plane-alert-db (ODbL 1.0)';
export const url = 'https://www.adsb.lol/';
/** Seconds between readings. All readings share one daily limit, so this one runs less often. */
export const every = 14 * 60;
const LIST = 'https://raw.githubusercontent.com/stinkychz/military-tracker/roster/registry.json';

export async function read(get = getJson) {
  const { ask } = await get(LIST);
  if (!ask?.length) throw new Error('no addresses to ask for');
  return pick(await get('https://api.adsb.lol/v2/icao/' + ask.join(',')));
}
/** Aircraft that the military list has too are left to that reading. */
export function pick(j) {
  const r = parseAdsb({ ...j, ac: (j.ac || []).filter((a) => !((a.dbFlags || 0) & 1)) });
  for (const o of r.obs) o.meta.milSource = 'list';
  return r;
}
