// Where each military aircraft was last seen. A parked aircraft sends nothing, so it vanishes from a live feed;
// this keeps it at its last known place, with that position's age and whether it looked like a landing.
import path from 'node:path';
import { km } from './geo.mjs';
import { looksLanded } from './signals.mjs';
import { listDays, readJson, writeJson } from './store.mjs';

export const KEEP_DAYS = 14;
const AWAY_KM = 300;

/** Climb or descent in feet a minute, from the last two heights if they are close enough in time. */
function rateOf(a, b) {
  const dt = b[0] - (a?.[0] ?? -Infinity);
  return a && dt > 0 && dt <= 600 && a[3] != null && b[3] != null ? (b[3] - a[3]) / (dt / 60) : null;
}
export function newLastKnown() { return new Map(); }
/** Add points in time order. */
export function addPoints(all, id, meta, pts) {
  let a = all.get(id);
  if (!a) all.set(id, (a = { meta: {}, last: null, before: null, trail: [] }));
  for (const [k, v] of Object.entries(meta)) if (k !== 'p' && (v || !(k in a.meta))) a.meta[k] = v;
  for (const p of pts) {
    if (a.last && p[0] <= a.last[0]) continue;
    a.trail.push(p);
    a.before = a.last; a.last = p;
  }
}
export function finish(all, now) {
  const assets = {};
  for (const [id, a] of all) {
    if (!a.last || now - a.last[0] > KEEP_DAYS * 86400) continue;
    const p = a.last;
    const landed = looksLanded({ alt: p[3], kt: p[4], flag: p[6] || '' }, rateOf(a.before, p));
    // The newest point far from here says where it came from.
    const far = a.trail.findLast((q) => km(q[1], q[2], p[1], p[2]) > AWAY_KM);
    assets[id] = { ...a.meta, p, landed: !!landed, why: landed || 'last heard in flight', from: far ? far.slice(0, 3) : null };
  }
  return assets;
}

/** Reads the last days of tracks in a published data folder and writes last-known.json beside them. */
export function writeLastKnown(dir, now) {
  const all = newLastKnown();
  const days = listDays(dir).slice(-KEEP_DAYS);
  for (const d of days) for (let h = 0; h < 24; h++) {
    const j = readJson(path.join(dir, 'tracks', d, String(h).padStart(2, '0') + '.json'), null);
    for (const [id, a] of Object.entries(j?.assets || {})) if (id.startsWith('ac-')) addPoints(all, id, a, a.p);
  }
  const assets = finish(all, now);
  writeJson(path.join(dir, 'last-known.json'), { v: 1, generated: now, days, assets });
  return Object.keys(assets).length;
}
