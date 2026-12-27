#!/usr/bin/env node
// Learns the weights for ships that Japan's releases and the US Navy's captions don't cover: Chinese and Russian ships far from Japan, and every other navy.
// Each ship is checked with weights learned from the other ships only. Writes model-away.json. Run by a developer, never by the recording.
// Usage: node recorder/estimates/learn-away.mjs --list <data/roster/ships.json>
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { cases, truthCells } from './cases.mjs';
import { fromRoster, isAway, navalBases, spanAway } from './estimate.mjs';
import { weigh } from './fit.mjs';
import { PARTS, mix, parts, smallest } from './model.mjs';
import { SEAS, seaAt } from './sea.mjs';
import { cellsOf } from './sightings.mjs';

const SHARES = [0.5, 0.6, 0.7, 0.8, 0.88, 0.94];
/** Two time spans, port and sea apart, each pulled toward what all the cases say so that thin groups stay sensible. */
export function learnAway(list) {
  const even = Object.fromEntries(PARTS.map((k) => [k, 1 / PARTS.length]));
  const all = [0, 1].map((i) => weigh(list.filter((c) => spanAway(c.days) === i), even, 6));
  return Object.fromEntries(['port', 'sea'].map((from) => [from, [0, 1].map((i) => weigh(list.filter((c) => spanAway(c.days) === i && c.port === (from === 'port')), all[i], 12))]));
}
export function awayCases(sightings) {
  const { ships, list } = cases(sightings), out = [];
  for (const c of list) {
    const v = ships.get(c.id), last = v[c.upto];
    if (c.kind !== 'seen' || !isAway(last)) continue;
    const P = parts(v.slice(0, c.upto + 1), null, c.t), truth = new Set(truthCells(c, v)), q = {};
    for (const k of PARTS) q[k] = P.out[k] ? P.cells.reduce((s, x, i) => s + (truth.has(x) ? P.out[k][i] : 0), 0) : null;
    out.push({ id: c.id, days: c.days, port: !!last.port, q, P, truth, last });
  }
  return out;
}
const most = (cells) => { const n = {}; for (const c of cells) n[seaAt[c]] = (n[seaAt[c]] || 0) + 1; return +Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]; };
export function check(list) {
  const mean = (a) => (a.length ? +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(3) : null), seen = [];
  for (const c of list) {
    const w = learnAway(list.filter((x) => x.id !== c.id))[c.port ? 'port' : 'sea'][spanAway(c.days)], p = mix(c.P, w), seas = new Float64Array(SEAS.length);
    for (let k = 0; k < p.length; k++) seas[seaAt[c.P.cells[k]]] += p[k];
    const order = [...seas.keys()].sort((a, b) => seas[b] - seas[a]), t = most(c.truth);
    seen.push({ days: c.days, id: c.id, sea1: +(order[0] === t), sea3: +order.slice(0, 3).includes(t), same: +(most(cellsOf(c.last)) === t), in: smallest(c.P.cells, p, SHARES).map((a) => { const s = new Set(a); return [...c.truth].filter((x) => s.has(x)).length / c.truth.size; }) });
  }
  const held = (v) => SHARES.map((_, i) => mean(v.map((x) => x.in[i])));
  return [['all', () => true], ['5 days or less', (d) => d <= 5], ['over 5 days', (d) => d > 5]].map(([after, f]) => { const v = seen.filter((x) => f(x.days)); return { after, seen: v.length, ships: new Set(v.map((x) => x.id)).size, sea1: mean(v.map((x) => x.sea1)), sea3: mean(v.map((x) => x.sea3)), lastSea: mean(v.map((x) => x.same)), held: held(v) }; });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const list = JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('--list') + 1])), now = Date.now(), own = navalBases((f) => { const file = new URL('../../data/' + f, import.meta.url); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : null; }), found = awayCases(fromRoster(list.units, now, list.sightings).map((s) => ({ ...s, bases: own[s.navy] }))), tests = check(found);
  // The shares drawn are the smallest that held the ship half and four fifths of the time in the check.
  const pick = (want) => { const i = tests[0].held.findIndex((x) => x >= want); return SHARES[i < 0 ? SHARES.length - 1 : i]; };
  const round = (o) => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)));
  fs.writeFileSync(new URL('./model-away.json', import.meta.url), JSON.stringify(round({ learned: new Date(now).toISOString().slice(0, 10), cases: found.length, level: [pick(0.5), pick(0.8)], shares: SHARES, tests, weights: learnAway(found) })) + '\n');
  for (const t of tests) console.log(JSON.stringify(t));
}
