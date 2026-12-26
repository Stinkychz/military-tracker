#!/usr/bin/env node
// Learns and checks the aircraft landing estimate on recorded silences that ended with the aircraft heard low, so its field is known.
// The last days are only used to check. Writes model-air.json. Usage: node recorder/estimates/learn-air.mjs --tracks <folder of day folders>
import fs from 'node:fs';
import path from 'node:path';
import { km } from '../lib/geo.mjs';
import { SAME_KM, airMix, airWeigh, replay } from './air.mjs';
import { readTracks, airBases } from './air-data.mjs';

const dir = process.argv[process.argv.indexOf('--tracks') + 1], days = fs.readdirSync(dir).filter((d) => /^\d{4}-/.test(d)).sort(), split = Date.parse(days.at(-3)) / 1000;
const aircraft = readTracks(dir), cases = [];
const end = Math.max(...[...aircraft.values()].map((a) => a.p.at(-1)[0]));
replay(aircraft, airBases(new URL('../../data/', import.meta.url).pathname), end, (s, id, a, P, fields) => {
  const v = s.next; if (!v || !((v[6] || '').includes('g') || (v[3] != null && v[3] < 5000))) return;
  const right = (f) => km(f.lat, f.lon, v[1], v[2]) <= SAME_KM, q = {};
  for (const k of Object.keys(P)) { q[k] = null; if (P[k]) { q[k] = 0; for (const [f, x] of P[k]) if (right(f)) q[k] += x; } }
  const closest = fields.near(s.last[1], s.last[2], 150);
  cases.push({ t: v[0], hours: (v[0] - s.last[0]) / 3600, q, P, right, nearest: !!closest && right(closest), stayed: km(s.last[1], s.last[2], v[1], v[2]) <= SAME_KM });
});
const mean = (a) => +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(3), early = cases.filter((c) => c.t < split), late = cases.filter((c) => c.t >= split), w = airWeigh(early);
const check = (list, w) => { const r = list.map((c) => { const m = airMix(c.P, w); let s = 0, held = 0; for (const [f, x] of m) { if (s >= 0.8) break; s += x; if (c.right(f)) held = 1; } let near = 0; for (const [f, x] of m) if (km(f.lat, f.lon, m[0][0].lat, m[0][0].lon) <= SAME_KM) near += x; return { one: +c.right(m[0][0]), three: +m.slice(0, 3).some(([f]) => c.right(f)), held, p: near }; });
  const sure = r.filter((x) => x.p >= 0.6); return { cases: r.length, first: mean(r.map((x) => x.one)), said: mean(r.map((x) => x.p)), firstThree: mean(r.map((x) => x.three)), held80: mean(r.map((x) => x.held)), sureCases: sure.length, sureRight: sure.length ? mean(sure.map((x) => x.one)) : null, nearestField: mean(list.map((c) => +c.nearest)), whereLastHeard: mean(list.map((c) => +c.stayed)) }; };
const tests = check(late, w), out = { learned: new Date().toISOString().slice(0, 10), days: [days[0], days.at(-1)], checkedFrom: days.at(-3), tests, weights: airWeigh(cases) };
console.log('learning half', check(early, w), 'later days', tests, w);
fs.writeFileSync(new URL('./model-air.json', import.meta.url), JSON.stringify(out, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)) + '\n');
