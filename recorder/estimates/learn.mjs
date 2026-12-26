#!/usr/bin/env node
// Learns the weights from past sightings and measures how good the estimates are on later sightings that were not learned from.
// Writes model.json. Run by a developer when the method changes, never by the recording. Usage: node recorder/estimates/learn.mjs
import fs from 'node:fs';
import os from 'node:os';
import zlib from 'node:zlib';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import * as C from './cases.mjs';
import { chance, learn } from './fit.mjs';
import { DAY, PARTS, groupOf, mix, smallest, weightsFor } from './model.mjs';
import { cellsOf } from './sightings.mjs';
import { SEAS, areaOf, seaAt } from './sea.mjs';

export const loadHistory = () => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./history.json.gz', import.meta.url))));
// Everything after these days is only used to check, never to learn. US captions cover one year, the Japanese releases four and a half.
export const SPLIT = { CN: '2025-07-01', RU: '2025-07-01', US: '2026-09-15' };
const SHARES = [0.5, 0.6, 0.7, 0.8, 0.88, 0.94];
const LEVELS = SHARES.map((_, i) => i);

function shard({ n, N, weights }) {
  const all = loadHistory(), { ships, list } = C.cases(all), fleet = C.fleets(all), out = [];
  list.forEach((c, i) => {
    if (Math.floor(i * N / list.length) !== n) return;
    const last = ships.get(c.id)[c.upto], navy = last.navy;
    const late = c.t >= Date.parse(SPLIT[navy]);
    const { q, P, yes } = C.score(c, ships, fleet), r = { i, id: c.id, t: c.t, days: c.days, kind: c.kind, side: c.side, same: c.same, g: groupOf(last), navy, port: !!last.port, late, q, sub: last.kind === 'sub' };
    if (weights) {
      const p = mix(P, weightsFor({ weights }, last, c.days)), seas = new Float64Array(SEAS.length);
      for (let k = 0; k < p.length; k++) seas[seaAt[P.cells[k]]] += p[k];
      const order = [...seas.keys()].sort((a, b) => seas[b] - seas[a]), truth = [...new Set([...yes].map((x) => seaAt[x]))];
      r.sideP = c.side ? P.cells.reduce((s, x, k) => s + (yes.has(x) ? p[k] : 0), 0) : null;
      r.sea1 = c.side ? null : truth.includes(order[0]); r.sea3 = c.side ? null : order.slice(0, 3).some((x) => truth.includes(x)); r.seaP = seas[order[0]]; r.sameSea = c.side ? null : truth.includes(seaAt[cellsOf(last)[cellsOf(last).length >> 1]]);
      const t = c.side ? null : ships.get(c.id)[c.truth];
      // A caption that names only a sea can't say where in it the ship was, so only the share of that sea's chance inside the area counts.
      if (t?.seas) { let m = 0; for (let k = 0; k < p.length; k++) if (yes.has(P.cells[k])) m += p[k]; const at = new Map(P.cells.map((x, k) => [x, p[k]])); r.loose = SHARES.length && smallest(P.cells, p, SHARES).map((got) => { let s = 0; for (const x of got) if (yes.has(x)) s += at.get(x); return m > 0 ? s / m : 0; }); }
      if (t && !t.seas && t.radiusKm <= 150) r.inside = smallest(P.cells, p, SHARES).map((got) => { const s = new Set(got); let km2 = 0; for (const x of s) km2 += areaOf(x); return [cellsOf(t).filter((x) => s.has(x)).length / cellsOf(t).length, km2]; });
    }
    out.push(r);
  });
  return out;
}
if (!isMainThread) parentPort.postMessage(shard(workerData));
else {
  const N = Math.min(8, os.availableParallelism());
  const run = async (weights) => (await Promise.all(Array.from({ length: N }, (_, n) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { n, N, weights } }).once('message', ok).once('error', no))))).flat();
  const mean = (a) => (a.length ? +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(3) : null);
  // Later sightings happen where somebody is looking. Moments when nobody saw the ship are what an estimate is for, so they count ten times as much.
  const learnable = (list) => { const has = new Set(list.filter((c) => c.kind === 'unseen').map((c) => c.g)); return list.map((c) => ({ ...c, w: c.kind === 'seen' && has.has(c.g) ? 0.1 : 1 })); };
  const first = await run(null), weights = learn(learnable(first.filter((c) => !c.late))), all = await run(weights), late = all.filter((c) => c.late);
  // An area said to hold a ship 80% of the time must do so. The share actually drawn is the one that held true on the learning half.
  const level = {}, tests = {};
  for (const g of new Set(all.map((c) => c.g))) {
    const fitOn = all.filter((c) => c.g === g && !c.late && (c.inside || c.loose)), held = (c, k) => (c.inside ? c.inside[k][0] : c.loose[k]);
    const pick = (want) => { if (fitOn.length < 30) return want === 0.5 ? 1 : 4; const i = LEVELS.find((k) => mean(fitOn.map((c) => held(c, k))) >= want); return i ?? SHARES.length - 1; };
    const [a, b] = [pick(0.5), pick(0.8)]; level[g] = [SHARES[a], SHARES[b]];
    const spans = [['all', () => true], ['2 days or less', (d) => d <= 2], ['3 to 15 days', (d) => d > 2 && d <= 15], ['16 to 60 days', (d) => d > 15 && d <= 60], ['over 60 days', (d) => d > 60]];
    tests[g] = spans.map(([label, f]) => {
      const v = late.filter((c) => c.g === g && f(c.days)), seen = v.filter((c) => c.kind === 'seen'), spot = seen.filter((c) => c.inside), side = v.filter((c) => c.side);
      return { after: label, seen: seen.length, spots: spot.length, held50: mean(spot.map((c) => c.inside[a][0])), held80: mean(spot.map((c) => c.inside[b][0])), km2: spot.length ? Math.round(spot.map((c) => c.inside[b][1]).sort((x, y) => x - y)[spot.length >> 1]) : null,
        sea1: mean(seen.map((c) => +c.sea1)), sea3: mean(seen.map((c) => +c.sea3)), lastSea: mean(seen.map((c) => +c.sameSea)), unseen: side.length, sameSide: mean(side.map((c) => +c.same)), side: mean(side.map((c) => +(c.sideP > 0.5))), sideChance: mean(side.map((c) => c.sideP)) };
    });
  }
  const sum = (list, f) => mean(list.map((c) => Math.log(Math.max(1e-6, f(c)))));
  const versus = Object.fromEntries([...new Set(late.map((c) => c.g))].map((g) => { const v = late.filter((c) => c.g === g); return [g, { model: sum(v, (c) => chance(c.q, weightsFor({ weights }, { navy: c.navy, kind: c.sub ? 'sub' : 'surface', port: c.port }, c.days))), stayPut: sum(v, (c) => 0.5 * c.q.stay + 0.5 * c.q.any), anywhereInReach: sum(v, (c) => c.q.any) }]; }));
  const final = learn(learnable(all)); // the weights in use learn from everything; the figures above come from the split
  const round = (o) => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)));
  fs.writeFileSync(new URL('./model.json', import.meta.url), JSON.stringify(round({ learned: new Date().toISOString().slice(0, 10), cases: all.length, checkedOn: late.length, split: SPLIT, level, tests, versus, weights: final })) + '\n');
  for (const [g, v] of Object.entries(tests)) { console.log(g, level[g], versus[g]); console.table(v); }
}
