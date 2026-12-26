// Notices when an asset that was being heard stops, and when it comes back.
// Pure functions: state in, events out. It never calls a loss deliberate.
import { isNewer, km } from './geo.mjs';

export const RULES = {
  air: { misses: 3, minSilence: 15 * 60, forget: 48 * 3600, maxKt: 1400 },
  ship: { misses: 3, minSilence: 60 * 60, forget: 14 * 86400, maxKt: 60 },
  recorderGap: 30 * 60, nearbyKm: 250, groupKm: 500, groupWindow: 30 * 60, groupSize: 3,
};
export const newState = () => ({ v: 1, assets: {}, feeds: {}, losses: [] });

const mins = (s) => (s < 5400 ? `${Math.round(s / 60)} min` : s < 172800 ? `${(s / 3600).toFixed(1)} h` : `${(s / 86400).toFixed(1)} days`);
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** A poll only counts against anybody if the feed itself looks normal. */
export function feedHealth(feed, count) {
  const c = feed.counts || [];
  if (c.length < 6) return 'ok';
  return count < 0.5 * median(c) ? 'thin' : 'ok';
}

export function looksLanded(p, rate) {
  if (!p) return false;
  if ((p.flag || '').includes('g')) return 'last heard on the ground';
  if (p.alt != null && p.alt < 3000 && p.kt != null && p.kt < 250) return `last heard low and slow (${p.alt} ft, ${p.kt} kt)`;
  if (p.alt != null && p.alt < 12000 && rate != null && rate <= -300) return `last heard descending through ${p.alt} ft`;
  return false;
}

/**
 * @param state mutated in place
 * @param poll {feed, kind, t, ok, obs, feedTotal?}
 * @returns {events, health}
 */
export function step(state, poll) {
  const F = (state.feeds[poll.feed] ||= { counts: [], lastOk: 0 });
  if (!poll.ok) return { events: [], health: 'failed' };
  const count = poll.feedTotal ?? poll.obs.length;
  const health = feedHealth(F, count);
  F.counts = [...F.counts, count].slice(-24);
  const since = F.lastOk;
  const recorderGap = since && poll.t - since > RULES.recorderGap ? poll.t - since : 0;
  const events = [];
  const rule = RULES[poll.kind];
  const heard = new Map(poll.obs.map((o) => [o.id, o]));

  for (const o of poll.obs) {
    const a = state.assets[o.id];
    if (a?.lost) events.push(returned(o, a, rule));
    const n = (state.assets[o.id] = { feed: poll.feed, meta: { ...a?.meta }, pos: a?.pos ?? null, rate: a?.rate ?? null, heardT: Math.max(o.heardT, a?.heardT || 0), miss: 0 });
    for (const [k, v] of Object.entries(o.meta)) if (v || !(k in n.meta)) n.meta[k] = v;
    if (o.pos && (!n.pos || isNewer(o.pos, n.pos.t))) { n.pos = o.pos; n.rate = o.rate; }
  }

  // With the feed itself down or thin, silence says nothing about any one asset.
  if (health === 'ok') {
    F.lastOk = poll.t;
    for (const [id, a] of Object.entries(state.assets)) {
      if (a.feed !== poll.feed || heard.has(id)) continue;
      const silent = poll.t - a.heardT;
      if (silent > rule.forget) { delete state.assets[id]; continue; }
      if (a.lost) continue;
      a.miss = (a.miss || 0) + 1;
      if (recorderGap) a.gap = recorderGap;
      if (a.miss < rule.misses || silent < rule.minSilence || !a.pos) continue;
      const e = lost(id, a, poll);
      a.lost = { id: e.id, t: e.t, reading: e.reading };
      events.push(e);
      state.losses.push({ id: e.id, asset: id, t: e.t, lat: e.lat, lon: e.lon, reading: e.reading });
    }
    state.losses = state.losses.filter((l) => poll.t - l.t < 6 * 3600);
    const g = group(state, poll.t);
    if (g) events.push(g);
  }
  return { events, health };
}

function lost(id, a, poll) {
  const p = a.pos;
  const ev = [`Not heard in ${a.miss} readings in a row while the feed was working`];
  let reading;
  const landed = poll.kind === 'air' && looksLanded(p, a.rate);
  if (landed) { reading = 'likely_landed'; ev.push(landed[0].toUpperCase() + landed.slice(1)); }
  else if (a.heardT - p.t > 600) reading = 'cannot_tell'; // it was heard after that position, so it was somewhere else when it went silent
  else if (/[mt]/.test(p.flag || '')) { reading = 'cannot_tell'; ev.push('Its position was worked out or relayed by ground stations, which often drops out by itself'); }
  else {
    const near = poll.obs.filter((o) => o.pos && km(o.pos.lat, o.pos.lon, p.lat, p.lon) < RULES.nearbyKm).length;
    if (near && !a.gap) { reading = 'unexplained'; ev.push(`${near} other asset${near > 1 ? 's' : ''} still heard within ${RULES.nearbyKm} km, so receivers there were working`); }
    else { reading = 'cannot_tell'; if (!near) ev.push(`Nothing else heard within ${RULES.nearbyKm} km, so this may be missing receiver coverage`); }
  }
  if (a.gap) ev.push(`Our recorder had been stopped for ${mins(a.gap)} just before, so the time is uncertain`);
  if (a.heardT - p.t > 600) ev.push(`Its last position was ${mins(a.heardT - p.t)} older than its last signal`);
  return { id: `lost-${id}-${a.heardT}`, t: a.heardT, type: 'signal_lost', asset: id, name: a.meta.name || a.meta.reg || '',
    lat: p.lat, lon: p.lon, reading, evidence: ev, pair: null, gapSec: null, provisional: true };
}

function returned(o, a, rule) {
  const gap = o.heardT - a.lost.t;
  const ev = [`Heard again after ${mins(gap)}`];
  if (o.pos && a.pos && o.pos.t > a.pos.t) {
    const d = km(a.pos.lat, a.pos.lon, o.pos.lat, o.pos.lon);
    const kt = d / 1.852 / (Math.max(60, o.pos.t - a.pos.t) / 3600);
    ev.push(`${Math.round(d)} km from where it was last seen`);
    if (kt > rule.maxKt) ev.push('Too far to have travelled in that time, so one of the positions or its identity is probably wrong');
  } else ev.push('No new position yet');
  return { id: `back-${o.id}-${o.heardT}`, t: o.heardT, type: 'signal_returned', asset: o.id, name: o.meta.name || o.meta.reg || '',
    lat: o.pos?.lat ?? null, lon: o.pos?.lon ?? null, reading: a.lost.reading, evidence: ev, pair: a.lost.id, gapSec: gap, provisional: true };
}

function group(state, now) {
  const open = state.losses.filter((l) => l.reading === 'unexplained' && !l.grouped && now - l.t < 2 * 3600 && state.assets[l.asset]?.lost?.id === l.id);
  for (const c of open) {
    const m = open.filter((l) => Math.abs(l.t - c.t) <= RULES.groupWindow && km(l.lat, l.lon, c.lat, c.lon) <= RULES.groupKm);
    if (new Set(m.map((l) => l.asset)).size < RULES.groupSize) continue;
    for (const l of m) l.grouped = true;
    return { id: `group-${c.id}`, t: Math.max(...m.map((l) => l.t)), type: 'group_lost', asset: null, name: '', lat: c.lat, lon: c.lon, reading: 'unexplained',
      evidence: [`${m.length} assets went silent within ${RULES.groupWindow / 60} min and ${RULES.groupKm} km of each other`, 'This does not show why'],
      members: m.map((l) => l.asset), pair: null, gapSec: null, provisional: true };
  }
  return null;
}
