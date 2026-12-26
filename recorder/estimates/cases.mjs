// Past sightings turned into questions with known answers: "last seen here, then: where was it so many days later?"
import { SEAS, seaAt } from './sea.mjs';
import { byShip, cellsOf, seaCells } from './sightings.mjs';
import { BASINS, DAY, PARTS, basinAhead, blur, groupOf, history, parts } from './model.mjs';

/** Small repeatable random numbers, so a rerun gives the same cases. */
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function cases(all, { maxDays = 180 } = {}) {
  const ships = byShip(all), out = [], rand = rng(7);
  for (const [id, v] of ships) for (let i = 0; i + 1 < v.length; i++) {
    // The next sighting, and one further on with those between hidden, so longer silences are tested too.
    for (const j of new Set([i + 1, i + 2 + Math.floor(rand() * 4)])) {
      if (j >= v.length || v[j].wide || v[i].wide) continue;
      const days = (v[j].t - v[i].t) / DAY;
      if (days < 0.25 || days > maxDays) continue;
      out.push({ id, upto: i, t: v[j].t, truth: j, days, kind: 'seen' });
    }
    // Moments when nobody saw the ship, which later sightings alone cannot show. It went in through one strait; the next sighting shows
    // which side it came out of. If that is the same side, it was there all along. If not, it crossed unseen at an unknown moment,
    // taken as equally likely at any time between.
    const side = basinAhead(v[i]), back = side && basinAhead(v[i + 1], true), days = (v[i + 1].t - v[i].t) / DAY;
    if (side && back && days > 1 && days <= maxDays) for (let n = 0; n < 2; n++) { const u = 0.1 + 0.8 * rand(); out.push({ id, upto: i, t: v[i].t + days * DAY * u, side: side === back || rand() > u ? side : back, same: side === back, days: 0, kind: 'unseen' }); }
  }
  for (const c of out) if (!c.days) c.days = (c.t - ships.get(c.id)[c.upto].t) / DAY;
  return { ships, list: out.sort((a, b) => a.t - b.t) };
}
export const truthCells = (c, v) => (c.side ? seaCells(BASINS[c.side]) : cellsOf(v[c.truth]));

/** Where each navy had been seen before a moment, rebuilt once a month. */
export function fleets(all) {
  const by = new Map(), memo = new Map();
  for (const s of all) { const g = groupOf(s); (by.get(g) || by.set(g, []).get(g)).push(s); }
  return (s, t) => {
    const g = groupOf(s), m = Math.floor(t / (30 * DAY)), k = `${g}:${m}`;
    if (!memo.has(k)) { if (memo.size > 12) memo.clear(); const ports = history(by.get(g) || [], m * 30 * DAY, 365); let sum = 0; for (const x of ports) sum += x; memo.set(k, sum > 3 ? { ports, waters: blur(ports, 4) } : null); }
    return memo.get(k);
  };
}
/** How much chance each part gave to what turned out true. */
export function score(c, ships, fleet) {
  const v = ships.get(c.id), past = v.slice(0, c.upto + 1), P = parts(past, fleet(past.at(-1), past.at(-1).t), c.t), yes = new Set(truthCells(c, v)), q = {};
  for (const k of PARTS) { const p = P.out[k]; if (!p) { q[k] = null; continue; } let s = 0; for (let i = 0; i < p.length; i++) if (yes.has(P.cells[i])) s += p[i]; q[k] = s; }
  return { q, P, yes };
}
export const seaName = (c) => SEAS[seaAt[c]];
