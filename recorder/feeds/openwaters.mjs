// Military ships worldwide from Open Waters AIS. No key. It gathers many sources with different terms, and this
// recorder's files are public, so only openly licensed positions are kept: volunteers (CC0), Norway (NLOD), Finland (CC BY).
// AISHub, the largest source, allows showing ships but not passing positions on. The map shows those live without saving them.
import { classify, mayStore, NAME_SEARCHES } from '../../site/ships/classify.mjs';
import { validPos } from '../lib/geo.mjs';
import { getJson } from '../lib/http.mjs';

export const kind = 'ship';
export const attribution = 'Open Waters AIS volunteer receivers (CC0), Norwegian Coastal Administration and BarentsWatch (NLOD), Fintraffic / digitraffic.fi (CC BY 4.0)';
export const url = 'https://openwaters.io/ais/';

const search = async (q, extra = '') => (await getJson(`https://ais.openwaters.io/v1/vessels?q=${encodeURIComponent(q)}&kind=vessel&max_age=30m${extra}`)).features;

export async function read() {
  const now = Math.floor(Date.now() / 1000), all = [];
  const jobs = [...Array.from({ length: 58 }, (_, i) => () => byNumber(String(20 + i))), ...NAME_SEARCHES.map((q) => async () => all.push(...await search(q)))];
  async function byNumber(code) {
    const list = await search(code, '&type=35');
    if (list.length >= 50 && code.length < 6) for (let d = 0; d < 10; d++) await byNumber(code + d); // one answer holds at most 50
    else all.push(...list);
  }
  let failed = 0;
  await Promise.all(Array.from({ length: 5 }, async () => { for (let j; (j = jobs.shift());) await j().catch(() => { failed++; }); }));
  if (failed > 5) throw new Error(`${failed} of 89 searches failed`); // a part answer would look like ships going silent
  const obs = parseShips(all, now);
  return { t: now, obs, feedTotal: obs.length };
}

export function parseShips(features, now) {
  const obs = new Map();
  for (const f of features) {
    const p = f.properties, t = Math.round(Date.parse(p.seen) / 1000), [lon, lat] = f.geometry?.coordinates || [];
    const c = classify(p);
    if (!c || !mayStore(p.source) || !(now - t <= 1800) || !validPos(lat, lon)) continue;
    const id = 'ms-' + p.mmsi;
    if (obs.get(id)?.heardT >= t) continue;
    const hdg = p.heading ?? p.cog;
    obs.set(id, { id, heardT: t, rate: null,
      meta: { name: (p.name || '').trim(), type: c.basis, reg: p.callsign || '', op: '', country: c.category === 'doubtful' ? '' : p.flag || '', kind: 'ship' },
      pos: { t, lat: +lat.toFixed(4), lon: +lon.toFixed(4), alt: null, kt: p.sog < 102 ? Math.round(p.sog * 10) / 10 : null, hdg: hdg < 360 ? Math.round(hdg) : null, flag: '' } });
  }
  return [...obs.values()];
}
