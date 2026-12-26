// Live military and government ships, worldwide, straight from Open Waters AIS to the viewer's browser. No account.
// start({ onShips, onStatus }) -> { stop() }. onShips gets the whole current list; onStatus gets 'connecting' | 'live' | 'off'.
// These positions are for showing only: AISHub's terms don't allow passing them on, so nothing here may be saved to our files.
import { classify, NAME_SEARCHES } from './classify.mjs';
import { decodePoints } from './tiles.mjs';

const API = 'https://ais.openwaters.io';
const ZOOM = 2; // 16 tiles cover the world
const TILE_EVERY = 60e3, NAMES_EVERY = 5 * 60e3;
const MAX_AGE = 24 * 3600; // seconds; a ship last heard earlier is dropped
export const CREDITS = [
  { text: 'Data: AISHub contributors', url: 'https://www.aishub.net' },
  { text: 'Open Waters AIS', url: 'https://openwaters.io/ais/' },
  { text: 'Norwegian Coastal Administration and BarentsWatch (NLOD)', url: 'https://www.kystverket.no/en/' },
  { text: 'Fintraffic / digitraffic.fi (CC BY 4.0)', url: 'https://www.digitraffic.fi/en/' }];

export function toShip(p, lon, lat, t) {
  const c = classify(p);
  if (!c || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (!lat && !lon)) return null;
  const n = (v, max) => (Number.isFinite(v) && v >= 0 && v < max ? v : null);
  return { id: 'ms-' + p.mmsi, mmsi: p.mmsi, name: (p.name || '').trim() || 'Unnamed ship', country: p.flag || '', type: p.type ?? null, ...c,
    lengthM: p.length >= 5 && p.length <= 400 ? p.length : null, lat, lon, kt: n(p.sog, 80), hdg: n(p.heading ?? p.cog ?? p.hdg, 360), t, source: String(p.source || '').split(':')[0] };
}

// Runs jobs a few at a time and reports how many worked.
async function each(list, job, width = 5) {
  let i = 0, ok = 0;
  await Promise.all(Array.from({ length: width }, async () => { while (i < list.length) { const x = list[i++]; try { await job(x); ok++; } catch { /* counted by its absence */ } } }));
  return ok;
}

export function start({ onShips, onStatus = () => {}, fetch: get = (...a) => fetch(...a), now = () => Date.now() }) {
  const ships = new Map(), stopper = new AbortController();
  let stopped = false, timer, namesAt = 0, status = '';
  const say = (s) => { if (s !== status && !stopped) onStatus(status = s); };
  const keep = (s) => { const old = s && ships.get(s.id); if (s && !(old && old.t > s.t)) ships.set(s.id, s); };
  const ask = async (path) => {
    const r = await get(API + path, { signal: AbortSignal.any([stopper.signal, AbortSignal.timeout(20000)]) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r;
  };
  const tiles = [];
  for (let x = 0; x < 2 ** ZOOM; x++) for (let y = 0; y < 2 ** ZOOM; y++) tiles.push([x, y]);

  async function round() {
    if (globalThis.document?.hidden) { timer = setTimeout(round, 5000); return; } // no traffic for a page nobody is looking at
    let ok = await each(tiles, async ([x, y]) => {
      const buf = await (await ask(`/v1/vessels/tiles/${ZOOM}/${x}/${y}?type=35&kind=vessel&max_age=24h`)).arrayBuffer();
      const at = now() / 1000;
      for (const f of decodePoints(new Uint8Array(buf), 'vessels', ZOOM, x, y)) keep(toShip(f.props, f.lon, f.lat, Math.round(at - (f.props.age_s || 0))));
    });
    if (now() - namesAt >= NAMES_EVERY) {
      const got = await each(NAME_SEARCHES, async (q) => {
        for (const f of (await (await ask(`/v1/vessels?q=${encodeURIComponent(q)}&kind=vessel&max_age=24h`)).json()).features) {
          if (f.geometry) keep(toShip(f.properties, ...f.geometry.coordinates, Math.round(Date.parse(f.properties.seen) / 1000)));
        }
      });
      if (got) namesAt = now();
      ok += got;
    }
    if (stopped) return;
    const oldest = now() / 1000 - MAX_AGE;
    for (const [id, s] of ships) if (s.t < oldest) ships.delete(id);
    if (ok) onShips([...ships.values()]);
    say(ok ? 'live' : 'off');
    timer = setTimeout(round, TILE_EVERY);
  }
  say('connecting');
  round();
  return { stop() { stopped = true; stopper.abort(); clearTimeout(timer); } };
}
