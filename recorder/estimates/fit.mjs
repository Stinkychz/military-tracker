// Learns how much weight each simple guess deserves, from scored cases (cases.mjs). Weights are chances and add up to 1.
import { PARTS, SPANS, spanOf } from './model.mjs';

const EMPTY = 1e-7;
/** Expectation-maximisation, pulled toward `prior` with the strength of `pull` cases so that thin groups stay sensible. */
export function weigh(cases, prior, pull = 12, rounds = 60) {
  let w = { ...prior };
  for (let r = 0; r < rounds; r++) {
    const n = Object.fromEntries(PARTS.map((k) => [k, prior[k] * pull]));
    let total = pull;
    for (const c of cases) {
      let s = 0, all = 0; const m = c.w ?? 1;
      for (const k of PARTS) if (c.q[k] !== null) { all += w[k]; s += w[k] * (c.q[k] + EMPTY); }
      for (const k of PARTS) n[k] += c.q[k] === null ? 0 : m * w[k] * (c.q[k] + EMPTY) / s * all; // a silent part neither gains nor loses
      for (const k of PARTS) if (c.q[k] === null) n[k] += m * w[k];
      total += m;
    }
    w = Object.fromEntries(PARTS.map((k) => [k, n[k] / total]));
  }
  return w;
}
export const chance = (q, w) => { let s = 0, all = 0; for (const k of PARTS) if (q[k] !== null) { all += w[k]; s += w[k] * q[k]; } return s / all; };

/** One set of weights per navy, port or sea, and time since last seen; `other:` sets, learned from every navy, serve the rest. */
export function learn(cases) {
  const even = Object.fromEntries(PARTS.map((k) => [k, 1 / PARTS.length])), out = {}, get = (f) => cases.filter(f);
  for (const from of ['port', 'sea']) {
    const here = get((c) => c.port === (from === 'port')), all = SPANS.map((_, i) => weigh(here.filter((c) => spanOf(c.days) === i), i ? weigh(here.filter((c) => Math.abs(spanOf(c.days) - i) <= 1), even) : even));
    out[`other:ship:${from}`] = all;
    for (const g of new Set(cases.map((c) => c.g))) { const mine = here.filter((c) => c.g === g); if (mine.length >= 15) out[`${g}:${from}`] = SPANS.map((_, i) => weigh(mine.filter((c) => spanOf(c.days) === i), all[i])); }
  }
  return out;
}
