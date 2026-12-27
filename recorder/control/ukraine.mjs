// The history of who held what in Ukraine, from VIINA's daily record of every settlement, and the files the map draws it from.
// Finished years are read once and kept as a short list of changes, so a recording only has to read the current year.
import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJson } from '../lib/store.mjs';
import { areas, bearing, distanceKm, km2, polygonsOf, topology } from './shapes.mjs';

const DAY = 864e5, WAR = '2022-02-24';
const compactDay = (d) => d.replaceAll('-', '');
const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const FIRST_YEAR = 2022;
/** Turning points of the war. Every other date is regular: the first of each month, then every Monday of the last 90 days. */
export const MARKS = {
  '2022-02-23': 'Before the full invasion', '2022-03-25': 'Russia holds the most ground', '2022-04-08': 'Russia has left Kyiv, Chernihiv and Sumy regions',
  '2022-09-05': 'Before the Kharkiv offensive', '2022-10-03': 'After the Kharkiv offensive', '2022-11-14': 'Russia has left Kherson city',
};

/** One year as a short list: who held each place on the first day (Ukraine unless listed), and each change after it. */
export function pack(places) {
  let first = '9', last = '';
  for (const p of places.values()) { if (p.days[0] < first) first = p.days[0]; if (p.date > last) last = p.date; }
  first = first.slice(0, 8);
  const held = { R: [], C: [] }, changes = [];
  for (const [id, p] of places) for (const [i, d] of p.days.entries()) {
    if (i === 0 && d[8] !== 'U') held[d[8]].push(+id);
    if (i > 0) changes.push([+d.slice(0, 8), +id, d[8]]);
  }
  changes.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { first, last, held, changes };
}

/** All changes in order across the years, with the state before the war in front. Gives the state on any day. */
export function timeline(years, before) {
  const list = Object.keys(years).sort().map((y) => years[y]), at = new Map(), log = [];
  if (!list.length) return null;
  const set = (day, id, s) => { if ((at.get(id) || 'U') !== s) { at.set(id, s); log.push([day, id, s]); } };
  const start = new Map([...list[0].held.R.map((id) => [id, 'R']), ...list[0].held.C.map((id) => [id, 'C'])]);
  if (before && list[0].first <= '20220301') for (const id of before) if (start.get(id) === 'R') set(20220223, id, 'R');
  for (const y of list) {
    // The first day of a file is a full picture, so places missing from it are Ukrainian again.
    const now = new Map([...y.held.R.map((id) => [id, 'R']), ...y.held.C.map((id) => [id, 'C'])]);
    for (const id of new Set([...at.keys(), ...now.keys()])) set(+y.first, id, now.get(id) || 'U');
    for (const [day, id, s] of y.changes) set(day, id, s);
  }
  const from = log[0] ? iso(String(log[0][0])) : iso(list[0].first), to = iso(list.at(-1).last);
  return {
    from, to, log,
    on(day) {
      const n = +compactDay(day), s = new Map();
      for (const [d, id, v] of log) { if (d > n) break; if (v === 'U') s.delete(id); else s.set(id, v); }
      return s;
    },
  };
}

export function chooseDates(from, to) {
  const out = new Set(Object.keys(MARKS)), recent = plus(to, -90);
  for (let d = `${WAR.slice(0, 7)}-01`; d <= to; d = plus(d, 32).slice(0, 8) + '01') out.add(d);
  for (let d = recent; d <= to; d = plus(d, 1)) if (new Date(d).getUTCDay() === 1) out.add(d);
  for (const n of [7, 30, 90]) out.add(plus(to, -n));
  out.add(to);
  return [...out].filter((d) => d >= from && d <= to && (d >= WAR || d in MARKS)).sort();
}

const TOL = 0.003, LEAST = 5; // how much a line is simplified, in degrees, and the smallest patch drawn, in square km
const NAME = { U: 'UA', R: 'RU', C: 'contested' };
/** Everything the map needs: the state at each date, the ground that changed hands, and the size of each side's area week by week. */
export function build(line, geo) {
  const cells = new Map();
  let whole = 0;
  for (const f of geo.features) {
    const p = polygonsOf(f.geometry), size = km2(p);
    cells.set(Math.trunc(f.properties.geonameid), { p, size }); whole += size;
  }
  const topo = topology(new Map([...cells].map(([id, c]) => [id, c.p])));
  const sizes = (s) => {
    const k = { RU: 0, contested: 0 };
    for (const [id, v] of s) k[NAME[v]] += cells.get(id)?.size || 0;
    return { RU: Math.round(k.RU), UA: Math.round(whole - k.RU - k.contested), contested: Math.round(k.contested) };
  };
  const state = new Map(), get = (d) => state.get(d) || state.set(d, line.on(d)).get(d);
  const dates = chooseDates(line.from, line.to);
  const files = Object.fromEntries(dates.map((date) => {
    const s = get(date), k = sizes(s), d = areas(topo, (id) => NAME[s.get(id) || 'U'], { tol: TOL, attacker: 'RU' });
    return [date, { date, ...(MARKS[date] ? { label: MARKS[date] } : {}), areas: { RU: d.areas.RU || [], UA: d.areas.UA || [], contested: d.areas.contested || [] }, front: d.front,
      share: Object.fromEntries(Object.entries(k).map(([n, v]) => [n, +(v / whole * 100).toFixed(2)])), km2: k }];
  }));
  const gained = (from, to) => {
    const a = get(from), b = get(to), out = [];
    for (const [v, side] of [['R', 'RU'], ['U', 'UA']]) {
      const won = new Set([...new Set([...a.keys(), ...b.keys()])].filter((id) => cells.has(id) && (b.get(id) || 'U') === v && (a.get(id) || 'U') !== v));
      if (won.size) out.push({ from, to, side, km2: Math.round([...won].reduce((n, id) => n + cells.get(id).size, 0)), places: won.size, patches: patches(won, (id) => (a.get(id) || 'U') === v, (id) => (b.get(id) || 'U') === v) });
    }
    return out;
  };
  /** Ground won, one entry per connected piece. `toward` runs from the old line along the piece to the new one. */
  const patches = (won, had, has) => {
    const up = new Map([...won].map((id) => [id, id])), root = (id) => { while (up.get(id) !== id) id = up.get(id); return id; };
    for (const e of topo) if (won.has(e.left) && won.has(e.right)) up.set(root(e.left), root(e.right));
    const all = new Map();
    for (const id of won) { const r = root(id), p = all.get(r) || all.set(r, { size: 0, places: 0, old: [0, 0, 0], new: [0, 0, 0] }).get(r); p.size += cells.get(id).size; p.places++; }
    for (const e of topo) {
      if (won.has(e.left) === won.has(e.right)) continue;
      const mine = won.has(e.left) ? e.left : e.right, other = mine === e.left ? e.right : e.left;
      if (other === null) continue;
      const [p, q] = [e.a, e.b].map((x) => x.split(',').map(Number)), l = distanceKm(p, q), to = had(other) ? 'old' : !has(other) ? 'new' : null;
      if (to) { const s = all.get(root(mine))[to]; s[0] += (p[0] + q[0]) / 2 * l; s[1] += (p[1] + q[1]) / 2 * l; s[2] += l; }
    }
    const big = new Map([...all].filter(([, p]) => p.size >= LEAST)), d = areas(topo, (id) => (won.has(id) && big.has(root(id)) ? root(id) : null), { tol: TOL });
    return [...big].map(([id, p]) => {
      const mid = (s) => [s[0] / s[2], s[1] / s[2]], known = p.old[2] && p.new[2] && distanceKm(mid(p.old), mid(p.new)) > 0.3;
      return { km2: Math.round(p.size), places: p.places, toward: known ? bearing(mid(p.old), mid(p.new)) : null, polygons: d.areas[id] || [] };
    }).sort((x, y) => y.km2 - x.km2);
  };
  const to = line.to, moves = [];
  for (const days of [7, 30, 90]) moves.push(...gained(plus(to, -days), to).map((m) => ({ days, ...m })));
  const main = dates.filter((d) => d in MARKS || d.endsWith('-01') || d === to);
  for (let i = 1; i < main.length; i++) moves.push(...gained(main[i - 1], main[i]));
  const steps = [];
  for (let d = line.from; d < to; d = plus(d, 7)) steps.push({ date: d, ...sizes(get(d)) });
  steps.push({ date: to, ...sizes(get(to)) });
  return { dates, files, moves, steps, km2: Math.round(whole) };
}

export const ABOUT = {
  id: 'ukraine', sides: { RU: { name: 'Russia', tone: 'ru' }, UA: { name: 'Ukraine', tone: 'other' } }, area: ['UKR'], defender: 'UA', precision: 'line',
  source: 'VIINA 2.0, Zhukov and Ayers, Georgetown University', url: 'https://github.com/zhukovyuri/VIINA', license: 'ODbL 1.0', licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  before: { date: '2022-02-23', source: 'VIINA places on 24 February 2022 that lie in Crimea or in the breakaway areas drawn by Natural Earth (public domain)', url: 'https://www.naturalearthdata.com/' },
  note: 'Majority vote of up to five control maps, settlement by settlement, so the line is only as fine as the distance between villages. Shares are of all Ukraine, Crimea included. Ground gained counts every place that ended the period on that side, also where neither side held it before.',
};

/** Writes control/ukraine/. Dated files no longer listed stay two weeks, because an open page may still ask for them. */
export function write(dir, made) {
  const own = path.join(dir, 'ukraine');
  for (const [d, f] of Object.entries(made.files)) writeJson(path.join(own, d + '.json'), f);
  const latest = made.dates.at(-1);
  for (const n of fs.readdirSync(own)) if (/^\d{4}-\d\d-\d\d\.json$/.test(n) && !made.files[n.slice(0, 10)] && n.slice(0, 10) < plus(latest, -104)) fs.rmSync(path.join(own, n));
  writeJson(path.join(own, 'moves.json'), { v: 1, war: 'ukraine', latest, moves: made.moves, steps: made.steps });
  putInIndex(dir, { ...ABOUT, km2: made.km2, dates: made.dates, labels: MARKS, latest });
}
export function putInIndex(dir, war) {
  const f = path.join(dir, 'index.json'), old = readJson(f, { wars: [] });
  writeJson(f, { v: 1, generated: new Date().toISOString(), wars: [...old.wars.filter((w) => w.id !== war.id), war].sort((a, b) => a.id.localeCompare(b.id)) });
}
