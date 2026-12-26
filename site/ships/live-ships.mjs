// Live military and government ships, worldwide, straight from Open Waters AIS to the viewer's browser. No account.
// start({ onShips, onStatus }) -> { stop() }. onShips gets the whole current list; onStatus gets 'connecting' | 'live' | 'off'.
// These positions are for showing only: AISHub's terms don't allow passing them on, so nothing here may be saved to our files.
import { classify, NAME_SEARCHES } from './classify.mjs';

const API = 'https://ais.openwaters.io';
const ROUND_EVERY = 2 * 60e3;  // look again for ships where some were found last time
const SLOW_EVERY = 10 * 60e3;  // name searches, and country codes that had no military ship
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
  let stopped = false, timer, slowAt = -Infinity, status = '';
  const say = (s) => { if (s !== status && !stopped) onStatus(status = s); };
  const keep = (s) => { const old = s && ships.get(s.id); if (s && !(old && old.t > s.t)) ships.set(s.id, s); };
  const ask = async (path) => {
    const r = await get(API + path, { signal: AbortSignal.any([stopper.signal, AbortSignal.timeout(20000)]) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r;
  };
  const search = async (q, extra = '') => (await (await ask(`/v1/vessels?q=${encodeURIComponent(q)}&kind=vessel&max_age=24h${extra}`)).json()).features;
  const add = (list) => { for (const f of list) if (f.geometry) keep(toShip(f.properties, ...f.geometry.coordinates, Math.round(Date.parse(f.properties.seen) / 1000))); };
  // Ship numbers start with a country code from 201 to 775. One search returns at most 50 ships, so a full answer is split by the next digit.
  const codes = Array.from({ length: 58 }, (_, i) => String(20 + i));
  let busy = codes;
  const found = new Set();
  async function byNumber(code) {
    const list = await search(code, '&type=35');
    if (list.length) found.add(code.slice(0, 2));
    if (list.length >= 50 && code.length < 6) for (let d = 0; d < 10; d++) await byNumber(code + d);
    else add(list);
  }

  async function round() {
    if (globalThis.document?.hidden) { timer = setTimeout(round, 5000); return; } // no traffic for a page nobody is looking at
    const slow = now() - slowAt >= SLOW_EVERY;
    let ok = await each(slow ? codes : busy, byNumber);
    if (slow) {
      ok += await each(NAME_SEARCHES, async (q) => add(await search(q)));
      if (ok) { slowAt = now(); busy = codes.filter((c) => found.has(c)); found.clear(); }
    }
    if (stopped) return;
    const oldest = now() / 1000 - MAX_AGE;
    for (const [id, s] of ships) if (s.t < oldest) ships.delete(id);
    if (ok) onShips([...ships.values()]);
    say(ok ? 'live' : 'off');
    if (!stopped) timer = setTimeout(round, ROUND_EVERY);
  }
  say('connecting');
  round();
  return { stop() { stopped = true; stopper.abort(); clearTimeout(timer); } };
}
