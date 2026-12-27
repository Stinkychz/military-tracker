// Live military and government ships, worldwide, straight from Open Waters AIS to the viewer's browser. No account.
// start({ onShips, onMove, onStatus }) -> { stop(), watch(mmsi) }. onShips gets the whole list after each search, onMove one ship
// as soon as its radio signal arrives; onStatus gets 'connecting' | 'live' | 'off'. watch() puts a chosen ship on the live stream first.
// Searches find the ships. The stream then carries signals from the moving ones, within a second when a volunteer's receiver hears them.
// These positions are for showing only: AISHub's terms don't allow passing them on, so nothing here may be saved to our files.
import { classify, NAME_SEARCHES } from './classify.mjs';

const API = 'https://ais.openwaters.io', STREAM = 'wss://ais.openwaters.io/v1/stream';
const ROUND_EVERY = 2 * 60e3;  // look again for ships where some were found last time
const SLOW_EVERY = 10 * 60e3;  // name searches, and country codes that had no military ship
const FOLLOW = 10; // ships one stream may follow without an account; the service's welcome message can change it
const MAX_AGE = 24 * 3600; // seconds; a ship last heard earlier is dropped
export const CREDITS = [
  { text: 'Data: AISHub contributors', url: 'https://www.aishub.net' },
  { text: 'Open Waters AIS', url: 'https://openwaters.io/ais/' },
  { text: 'Norwegian Coastal Administration and BarentsWatch (NLOD)', url: 'https://www.kystverket.no/en/' },
  { text: 'Earlier ship names: Norwegian Coastal Administration (NLOD 1.0), matched with ship lists', url: 'https://kystdatahuset.kystverket.no/' },
  { text: 'Fintraffic / digitraffic.fi (CC BY 4.0)', url: 'https://www.digitraffic.fi/en/' }];

export function toShip(p, lon, lat, t) {
  const c = classify(p);
  if (!c || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (!lat && !lon)) return null;
  const n = (v, max) => (Number.isFinite(v) && v >= 0 && v < max ? v : null);
  return { id: 'ms-' + p.mmsi, mmsi: p.mmsi, name: (p.name || '').trim() || 'Unnamed ship', country: c.category === 'doubtful' ? '' : p.flag || '', type: p.type ?? null, call: p.callsign || '', imo: p.imo || null, ...c,
    lengthM: p.length >= 5 && p.length <= 400 ? p.length : null, lat, lon, kt: n(p.sog, 80), hdg: n(p.heading ?? p.cog ?? p.hdg, 360), cog: n(p.cog, 360), t, source: String(p.source || '').split(':')[0] };
}

// Runs jobs a few at a time and reports how many worked.
async function each(list, job, width = 5) {
  let i = 0, ok = 0;
  await Promise.all(Array.from({ length: width }, async () => { while (i < list.length) { const x = list[i++]; try { await job(x); ok++; } catch { /* counted by its absence */ } } }));
  return ok;
}

/** The ships worth a live line: the watched one, then the moving ones heard most recently. */
export function toFollow(ships, watched, max = FOLLOW) {
  const moving = ships.filter((s) => s.kt >= 0.5 && s.mmsi !== watched).sort((a, b) => b.t - a.t).map((s) => s.mmsi);
  return [...(watched ? [watched] : []), ...moving].slice(0, max);
}
/** A stream message applied to the ship it belongs to, or null when it holds no newer position. */
export function moved(ship, e) {
  const t = Math.round(Date.parse(e.time) / 1000), m = e.message || {}, n = (v, max) => (Number.isFinite(v) && v >= 0 && v < max ? v : null);
  if (!ship || e.type !== 'event' || !/^(PositionReport|(Standard|Extended)ClassBPositionReport|LongRangeAisBroadcastMessage)$/.test(e.msg_type)) return null;
  if (!(t > ship.t) || !Number.isFinite(e.lat) || !Number.isFinite(e.lon) || Math.abs(e.lat) > 90 || Math.abs(e.lon) > 180 || (!e.lat && !e.lon)) return null;
  // A jump no ship can make is a bad fix or two ships sharing one number.
  const km = Math.hypot(e.lat - ship.lat, ((e.lon - ship.lon + 540) % 360 - 180) * Math.cos(e.lat * Math.PI / 180)) * 111.2;
  if (km > 2 + (t - ship.t) / 3600 * 110) return null;
  const cog = n(m.Cog, 360);
  return { ...ship, lat: e.lat, lon: e.lon, t, kt: n(m.Sog, 80), cog, hdg: n(m.TrueHeading, 360) ?? cog, source: String(e.source || '').split(':')[0] };
}

export function start({ onShips, onMove = () => {}, onStatus = () => {}, WebSocket: Socket = globalThis.WebSocket, fetch: get = (...a) => fetch(...a), now = () => Date.now() }) {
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

  // One stream per page, because an address may hold two. It closes while the page is hidden.
  let ws, watched = null, sent = '', max = FOLLOW, tries = 0, retryAt = 0;
  function follow() {
    if (stopped || !Socket) return;
    const list = toFollow([...ships.values()], watched, max), key = [...list].sort().join();
    if (globalThis.document?.hidden || !list.length) { ws?.close(); return; }
    if (!ws) {
      if (now() < retryAt) return;
      const mine = ws = new Socket(STREAM); sent = '';
      mine.onopen = () => { if (ws === mine) follow(); };
      mine.onmessage = ({ data }) => {
        let e; try { e = JSON.parse(data); } catch { return; }
        if (e.type === 'welcome' && e.limits?.mmsis > 0) max = Math.min(50, e.limits.mmsis);
        const s = moved(ships.get('ms-' + e.mmsi), e); if (!s) return;
        tries = 0; ships.set(s.id, s); onMove(s);
      };
      mine.onclose = () => { if (ws !== mine) return; ws = null; retryAt = now() + Math.min(5 * 60e3, 10e3 * 2 ** tries++); }; // waits longer after each failure
      return;
    }
    if (ws.readyState === 1 && key !== sent) { sent = key; ws.send(JSON.stringify({ type: 'subscribe', mmsi: list, snapshot: true })); }
  }
  const keeper = setInterval(follow, 10e3); keeper.unref?.();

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
    if (ok) { onShips([...ships.values()]); follow(); }
    say(ok ? 'live' : 'off');
    if (!stopped) timer = setTimeout(round, ROUND_EVERY);
  }
  say('connecting');
  round();
  return {
    watch(mmsi) { watched = mmsi || null; follow(); },
    stop() { stopped = true; stopper.abort(); clearTimeout(timer); clearInterval(keeper); ws?.close(); },
  };
}
