#!/usr/bin/env node
// Works out where ships and submarines probably are when nobody has reported them lately, and writes estimates.json.
// Fixed rules and weights learned beforehand (learn.mjs); nothing here needs a person or an AI.
// Usage: node recorder/estimates/estimate.mjs --static data --live _live --roster _roster --out _live [--archive _archive] [--force]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readJson, writeJson } from '../lib/store.mjs';
import { DAY, HOMES, blur, groupOf, history, mix, parts, smallest, weightsFor } from './model.mjs';
import { byShip, cellsOf, fromJapan, fromRecords, keyOf } from './sightings.mjs';
import { SILENT, airMix, replay } from './air.mjs';
import { airBases, readTracks } from './air-data.mjs';
import { km as flat } from '../lib/geo.mjs';
import { H, SEAS, STEP, W, km, latOf, lonOf, seaAt } from './sea.mjs';

const PATROLS = JSON.parse(fs.readFileSync(new URL('./published-at-sea.json', import.meta.url)));
const model = JSON.parse(fs.readFileSync(new URL('./model.json', import.meta.url)));
export const FRESH_DAYS = 1, KEEP_DAYS = 200, AT_HOME = 0.5, OUT = 0.3;
const round = (x, n = 2) => +x.toFixed(n);

/** Adds the newest dated places the submarine and ship lists carry. */
export function fromRoster(units, now) {
  return units.flatMap((u) => {
    if (!u.last || !Number.isFinite(u.last.lat)) return [];
    const t = typeof u.last.t === 'number' ? u.last.t * 1000 : Date.parse(u.last.t.length > 10 ? u.last.t : u.last.t + 'T12:00Z');
    if (!(now - t < 400 * DAY)) return [];
    return [{ id: keyOf(u), name: u.name || u.hull, navy: u.country, kind: u.kind || (/submarine/i.test(`${u.class} ${u.type}`) ? 'sub' : 'surface'), cls: u.class, t, port: (u.last.radiusKm ?? 99) <= 10, left: u.last.status === 'underway', place: u.last.place, lat: u.last.lat, lon: u.last.lon, radiusKm: Math.min(1500, u.last.radiusKm ?? 50), source: u.last.source, url: u.last.url }];
  });
}
/** A circle around the likeliest spot, as small as it can be while still more likely than not to hold the ship, up to 1,000 km. */
export function circle(cells, p) {
  const [top] = smallest(cells, p, [0.5]), at = new Map(cells.map((c, i) => [c, p[i]])), tried = top.slice(0, 40);
  if (at.get(top[0]) >= 0.5) return { lat: latOf(top[0]), lon: lonOf(top[0]), radiusKm: 60, p: at.get(top[0]), c: top[0] };
  let best = null;
  for (const r of [60, 150, 300, 600, 1000]) {
    for (const c of tried) { const la = latOf(c), lo = lonOf(c); let s = 0; for (let i = 0; i < cells.length; i++) if (p[i] > 1e-7 && Math.abs(latOf(cells[i]) - la) * 111 <= r && km(la, lo, latOf(cells[i]), lonOf(cells[i])) <= r) s += p[i]; if (!best || r > best.radiusKm || s > best.p) best = { lat: la, lon: lo, radiusKm: r, p: s, c }; }
    if (best.p >= 0.5) break;
  }
  return best;
}
/** Cells as rows of runs, [row, first column, how many], which a map can draw as strips. */
export function runs(cells) {
  const out = []; let r = null;
  for (const c of [...cells].sort((a, b) => a - b)) { const y = Math.floor(c / W), x = c % W; if (r && r[0] === y && r[1] + r[2] === x) r[2]++; else out.push((r = [y, x, 1])); }
  return out.flat();
}

/** What is known of where Chinese and Russian ships sail comes from Japan, so it says nothing about a ship last seen in another part of the world. */
export const elsewhere = (s) => ['CN', 'RU'].includes(s.navy) && !/^Japan/.test(s.source || '') && !cellsOf(s).some((c) => km(30, 130, latOf(c), lonOf(c)) < 1800);
/** One ship: chances over the sea, or null where the last sighting is too fresh or too old for an estimate to help. */
export function chances(past, fleet, now, atSea = 0) {
  const last = past.at(-1), days = (now - last.t) / DAY;
  const w = { ...weightsFor(model, elsewhere(last) ? { ...last, navy: 'other' } : last, days) };
  if (last.repair) { w.stay += 3; } // reported in a shipyard: overhauls last months
  else if (last.left && last.port && days > 0.5) w.stay *= 0.3; // reported leaving
  const P = parts(past, fleet, now);
  // A ship back on its home side is often in port, which strait sightings can never show. Taken as half the time; an assumption, not a measurement.
  if (P.out.basin && P.out.home && HOMES[last.navy] && days > 4) { let s = 0; P.cells.forEach((c, i) => { if (P.out.basin[i] > 0) s += P.out.home[i]; }); if (s > 0.2) { w.home += w.basin * AT_HOME; w.basin *= 1 - AT_HOME; } }
  const p = mix(P, w);
  // Missile submarines keep a published share of boats at sea, which says more than how seldom they are sighted.
  if (atSea && last.port && !last.repair) { const home = new Set(cellsOf(last)); let s = 0; P.cells.forEach((c, i) => { if (home.has(c)) s += p[i]; }); if (s > 0 && s < 1) P.cells.forEach((c, i) => { p[i] *= home.has(c) ? (1 - atSea) / s : atSea / (1 - s); }); }
  return { P, p, days };
}

function work({ n, N, jobs, fleetSightings, now, targets }) {
  const fleets = new Map(), fleetOf = (s) => {
    const g = groupOf(s);
    if (!fleets.has(g)) { const list = fleetSightings.filter((x) => groupOf(x) === g); if (list.length < 5) fleets.set(g, null); else { const ports = history(list, now, 365); fleets.set(g, { ports, waters: blur(ports, 4) }); } }
    return fleets.get(g);
  };
  const out = [];
  for (let i = n; i < jobs.length; i += N) {
    const { id, past, only, atSea } = jobs[i], last = past.at(-1), { P, p, days } = chances(past, elsewhere(last) ? null : fleetOf(last), now, atSea), g = groupOf(last), level = model.level[g] || [0.5, 0.88];
    const seas = new Float64Array(SEAS.length); for (let k = 0; k < p.length; k++) seas[seaAt[P.cells[k]]] += p[k];
    const c = circle(P.cells, p), [a50, a80] = smallest(P.cells, p, level), here = new Set(cellsOf(last)); let still = 0; for (let k = 0; k < p.length; k++) if (here.has(P.cells[k])) still += p[k];
    const near = Object.fromEntries(targets.map((t) => { let s = 0; for (let k = 0; k < p.length; k++) if (p[k] > 1e-7 && km(...t.target, latOf(P.cells[k]), lonOf(P.cells[k])) <= t.nearKm) s += p[k]; return [t.id, s]; }));
    out.push({ i, id, last: { ...last, cells: undefined }, only, days, near, sum: seas, item: { lat: round(c.lat), lon: round(c.lon), radiusKm: c.radiusKm, p: round(Math.min(0.99, c.p)), still: round(still), sea: SEAS[seaAt[c.c]],
      seas: [...seas.keys()].filter((k) => seas[k] >= 0.03).sort((a, b) => seas[b] - seas[a]).slice(0, 5).map((k) => ({ sea: SEAS[k], p: round(seas[k]) })), areas: { p50: runs(a50), p80: runs(a80) } } });
  }
  return out;
}

/** Estimated number with an 80% range: ships with their own estimate, plus unlisted ones taken to behave like those of the same navy. */
export function tally(ps, unlisted, floor) {
  const e = ps.reduce((s, p) => s + p, 0), q = ps.length ? e / ps.length : 0;
  const v = ps.reduce((s, p) => s + p * (1 - p), 0) + (ps.length ? unlisted * q * (1 - q) + unlisted ** 2 * q * (1 - q) / (ps.length + 1) : 0), mid = e + unlisted * q, sd = Math.sqrt(v);
  return { estimate: Math.max(floor, Math.round(mid)), low: Math.max(floor, Math.floor(mid - 1.28 * sd)), high: Math.min(ps.length + unlisted, Math.max(floor, Math.ceil(mid + 1.28 * sd))) };
}
const active = (u) => ['active', 'reserve', 'maintenance', 'unknown'].includes(u.status);

const airModel = JSON.parse(fs.readFileSync(new URL('./model-air.json', import.meta.url)));
/** Aircraft whose signal stopped in flight and has not come back: the airfields they may have landed at. */
export function airItems(aircraft, bases, now) {
  const out = [], t0 = now / 1000, T = airModel.tests, newest = Math.max(0, ...[...aircraft.values()].map((a) => a.p.at(-1)[0]));
  if (t0 - newest > 6 * 3600) return out; // the recording itself has a gap, so silence means nothing
  replay(aircraft, bases, t0, (s, id, a, P) => {
    const quiet = t0 - s.last[0];
    if (s.next || quiet < SILENT || quiet > 7 * 86400) return;
    const h = Math.floor(s.last[0] / 3600); if (aircraft.hours && [1, 2, 3].some((k) => (h + k) * 3600 < t0 && !aircraft.hours.has(h + k))) return; // nobody was recording when it fell silent
    const m = airMix(P, airModel.weights); if (!m.length) return;
    const top = m[0][0]; let p = 0; for (const [f, x] of m) if (flat(f.lat, f.lon, top.lat, top.lon) <= 25) p += x;
    out.push({ id, name: a.reg || a.name || id, hull: a.reg || '', class: a.type || '', country: a.country || '', kind: 'air', lat: round(top.lat, 3), lon: round(top.lon, 3), radiusKm: 25, p: round(Math.min(0.99, p)), asOf: new Date(now).toISOString(),
      fields: m.slice(0, 3).map(([f, x]) => ({ name: f.name || 'Airfield seen in the recordings, name unknown', lat: round(f.lat, 3), lon: round(f.lon, 3), p: round(x) })),
      method: `Its signal stopped in flight ${quiet < 172800 ? `${Math.round(quiet / 3600)} hours` : `${Math.round(quiet / 86400)} days`} ago. Probable landing place, from its last heading and height, nearby airfields, and where it and aircraft like it have landed before. It may have moved since.`,
      from: { place: 'last signal', lat: s.last[1], lon: s.last[2], asOf: new Date(s.last[0] * 1000).toISOString(), source: 'adsb.lol', url: 'https://www.adsb.lol/' }, basis: 'signal',
      tested: `On ${T.cases} later silences whose landing place became known, the first airfield named was right ${Math.round(100 * T.first)}% of the time${T.sureCases >= 20 ? `, and ${Math.round(100 * T.sureRight)}% when its chance was 60% or more` : ''}.` });
  });
  return out;
}

export async function build({ read, now, aircraft = new Map(), bases = [], threads = Math.min(4, os.availableParallelism()), limit = null }) {
  const past = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./history.json.gz', import.meta.url))));
  const subs = read('roster/submarines.json')?.units || [], ships = read('roster/ships.json')?.units || [], units = [...subs, ...ships].filter(active);
  const reported = ['reported.json', 'reported-mea.json', 'reported-europe.json'].flatMap((f) => { const j = read(f); return Array.isArray(j) ? j : j?.items || []; });
  const all = [...past, ...fromJapan(read('asia/latest.json')?.japan || []), ...(read('us/ship-sightings.json')?.sightings || []).map((s) => ({ ...s, t: Date.parse(s.t) })), ...fromRecords(reported, 400, now), ...fromRoster(units, now)].filter((s) => s.t <= now + DAY / 2);
  const groups = byShip(all), byKey = new Map(units.map((u) => [keyOf(u), u])), jobs = [], fresh = new Map();
  for (const [key, v] of groups) {
    const useful = v.filter((s) => !s.wide || s === v.at(-1)), last = useful.at(-1), days = (now - last.t) / DAY, u = byKey.get(key);
    if (days < FRESH_DAYS) { fresh.set(key, last); continue; }
    if (days > KEEP_DAYS || (u === undefined && units.some((x) => x.country === last.navy && (x.kind === 'sub') === (last.kind === 'sub')) && days > 90)) continue;
    if (u?.homePort?.lat != null) last.home = [u.homePort.lat, u.homePort.lon];
    jobs.push({ id: key, past: useful.slice(-40) });
  }
  // Boats nobody has reported in the past months: all that is known is where they are based.
  for (const [key, u] of byKey) if (!jobs.some((j) => j.id === key) && !fresh.has(key) && u.homePort?.lat != null) {
    const kind = subs.includes(u) ? 'sub' : 'surface', repair = u.status === 'maintenance' || undefined;
    jobs.push({ id: key, only: 'home', past: [{ id: key, name: u.name || u.hull, navy: u.country, kind, cls: u.class, t: now - 60 * DAY, port: true, repair, home: [u.homePort.lat, u.homePort.lon], place: u.homePort.name, lat: u.homePort.lat, lon: u.homePort.lon, radiusKm: 5, source: u.source, url: u.url }] });
  }
  for (const j of jobs) { const u = byKey.get(j.id), f = u && PATROLS.find((x) => x.country === u.country && /ballistic/i.test(u.type || '') && (u.class || '').includes(x.class)); if (f) j.atSea = (f.low + f.high) / 2 / f.total; else if (j.only) j.assumed = j.atSea = OUT; } // three in ten away from home: what US boats' own sightings show, assumed for the rest
  if (limit) jobs.splice(0, jobs.length, ...jobs.filter((j) => limit(j.id))); // tests only
  const targets = read('buildup-watch.json')?.situations || [];
  const fleetSightings = all.filter((s) => now - s.t < 1100 * DAY).map(({ cells, ...s }) => s);
  for (const j of jobs) for (const s of j.past) delete s.cells;
  const data = { jobs, fleetSightings, now, targets }, N = Math.max(1, Math.min(threads, jobs.length));
  const done = N === 1 ? work({ ...data, n: 0, N }) : (await Promise.all(Array.from({ length: N }, (_, n) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { estimate: { ...data, n, N } } }).once('message', ok).once('error', no))))).flat();
  done.sort((a, b) => a.i - b.i);

  const iso = (t) => new Date(t).toISOString().slice(0, 10), tests = (g, days) => { const t = model.tests[g]; if (!t) return null; const v = t.find((x) => ({ '2 days or less': days <= 2, '3 to 15 days': days > 2 && days <= 15, '16 to 60 days': days > 15 && days <= 60, 'over 60 days': days > 60 })[x.after]); return v && v.seen + v.unseen >= 20 ? v : t[0].seen + t[0].unseen >= 20 ? t[0] : null; };
  const items = done.map(({ i, id, last, only, days, item }) => {
    const { assumed } = jobs[i];
    const u = byKey.get(id), t = only || elsewhere({ ...last }) ? null : tests(groupOf(last), days);
    const said = !t ? null : t.unseen >= 20 ? `On past cases checked, the right side of Japan's straits was named ${Math.round(100 * t.side)}% of the time (${t.unseen} cases).` : `On past cases checked, the sea named first was right ${Math.round(100 * t.sea1)}% of the time (${t.seen} cases).`;
    return { id: u?.id || id, name: (u?.name || last.name || id), hull: u?.hull || '', class: u?.class || last.cls || '', country: last.navy, kind: last.kind, ...item, asOf: new Date(now).toISOString(),
      method: only ? `Home port only: no dated sighting this year. It may be there or at sea.${assumed ? ' A 30% chance of being away is assumed for every such boat.' : ' The share at sea comes from published figures for this class.'}` : `From its last sighting ${Math.round(days)} day${Math.round(days) === 1 ? '' : 's'} ago, how far it can have sailed since, and where it and its navy have been seen before.`,
      from: only ? { place: last.place, lat: last.lat, lon: last.lon, asOf: null, source: last.source, url: last.url } : { place: last.place, lat: last.lat ?? null, lon: last.lon ?? null, asOf: iso(last.t), source: last.source, url: last.url },
      basis: only ? 'home port' : 'sighting', tested: said };
  });

  try { items.push(...airItems(aircraft, bases, now)); } catch (e) { console.log(`::warning::estimates: aircraft left out: ${e.message}`); }

  // Counts. "confirmed" is a dated place in the last week; the estimate covers the whole list, including ships with no estimate of their own.
  const kinds = [['sub', 'Submarines', (k) => k === 'sub'], ['carrier', 'Aircraft carriers', (k) => k === 'carrier'], ['amphib', 'Amphibious ships', (k) => k === 'amphib'], ['warship', 'Warships', (k) => k === 'surface']];
  const listKind = (u) => (subs.includes(u) ? 'sub' : /carrier/i.test(`${u.class} ${u.type}`) ? 'carrier' : /amphib|landing|dock/i.test(`${u.class} ${u.type}`) ? 'amphib' : /frigate|destroyer|cruiser|corvette|littoral|warship/i.test(`${u.class} ${u.type}`) ? 'surface' : 'other');
  const counts = [], situations = [], notWorkedOut = [];
  for (const navy of [...new Set(done.map((d) => d.last.navy))].sort()) for (const [kind, label, is] of kinds) {
    const mine = done.filter((d) => d.last.navy === navy && is(d.last.kind)), here = [...fresh.values()].filter((s) => s.navy === navy && is(s.kind)), listed = units.filter((u) => u.country === navy && is(listKind(u))).length;
    if (!mine.length) continue;
    const total = Math.max(listed, mine.length + here.length), unlisted = total - mine.length - here.length, seas = {};
    const recent = [...mine.filter((d) => !d.only && d.days <= 7).map((d) => ({ s: d.last })), ...here.map((s) => ({ s }))];
    const biased = ['CN', 'RU'].includes(navy) && unlisted > 0; // these navies' sightings come mostly from around Japan, so they say little about ships never seen there
    for (let k = 0; k < SEAS.length; k++) { const ps = mine.map((d) => d.sum[k]), sum = ps.reduce((a, b) => a + b, 0); if (sum >= 0.5) { const got = recent.filter(({ s }) => { const c = cellsOf(s); return c.filter((x) => seaAt[x] === k).length > 0.8 * c.length; }).length; seas[SEAS[k]] = { confirmed: got, ...tally(ps, biased ? 0 : unlisted, got) }; } }
    counts.push({ country: navy, kind, label, known: listed || null, withEstimate: mine.length, recent: recent.length, notCovered: biased ? unlisted : 0, seas: Object.entries(seas).map(([sea, v]) => ({ sea, ...v })).sort((a, b) => b.estimate - a.estimate) });
    for (const t of targets) if (t.attackers.includes(navy)) {
      // A number that leaves out most of a navy would mislead, so none is given.
      if (['CN', 'RU'].includes(navy) && (!listed || unlisted > mine.length)) { notWorkedOut.push({ situation: t.id, country: navy, kind, why: 'Most of this navy\'s ships have no sighting to start from.' }); continue; }
      const confirmed = recent.filter(({ s }) => { const c = cellsOf(s); return c.filter((x) => km(...t.target, latOf(x), lonOf(x)) <= t.nearKm).length > 0.8 * c.length; }).length;
      situations.push({ situation: t.id, country: navy, kind, confirmed, ...tally([...mine.map((d) => d.near[t.id]), ...here.map((s) => +(km(...t.target, latOf(cellsOf(s)[0]), lonOf(cellsOf(s)[0])) <= t.nearKm))], biased ? 0 : unlisted, confirmed), asOf: new Date(now).toISOString(),
        how: `Each listed ship's chance of being within ${t.nearKm} km, added up.${unlisted && !biased ? ` ${unlisted} ships without a sighting are taken to be spread like the rest of the navy.` : ''}${biased ? ` ${unlisted} ships that were never sighted are not included, so the real number may be higher.` : ''} Range covers 80%.` });
    }
  }
  // Taiwan counts the Chinese ships around it every day, which beats any estimate of ours.
  const daily = (read('asia/latest.json')?.taiwan || []).filter((d) => Number.isFinite(d.ships) && now - Date.parse(d.date) < 16 * DAY).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14);
  if (daily.length >= 5 && targets.some((t) => t.id === 'taiwan')) {
    const n = daily.map((d) => d.ships).sort((a, b) => a - b), at = (q) => n[Math.round(q * (n.length - 1))], c = daily[0].ships;
    situations.push({ situation: 'taiwan', country: 'CN', kind: 'warship', confirmed: c, estimate: Math.max(c, at(0.5)), low: Math.max(c, at(0.1)), high: Math.max(c, at(0.9)), asOf: daily[0].date, how: `Taiwan's defence ministry counted ${c} Chinese navy and government ships on ${daily[0].date}. The estimate and range come from its counts on the last ${daily.length} reported days. Ships it did not detect are not included.` });
    const i = notWorkedOut.findIndex((x) => x.situation === 'taiwan' && x.kind === 'warship'); if (i >= 0) notWorkedOut.splice(i, 1);
  }
  return { v: 1, generated: new Date(now).toISOString(), grid: { step: STEP, columns: W, rows: H, south: -90, west: -180, areas: 'Runs of cells: row, first column, number of cells, repeated. Row 0 is the southernmost.' },
    note: 'Estimates, not sightings. No one has reported these ships at these places. p is the chance that the ship is within radiusKm of the point. A later sighting always replaces an estimate.',
    limits: 'Tests compare estimates with later public sightings, so they say more about ships that were eventually seen than about ones that never were. Submarines are the least certain.',
    credits: [{ source: 'Japan Ministry of Defense, Joint Staff', license: 'Public Data License 1.0', url: 'https://www.mod.go.jp/js/press/index.html' }, { source: 'US Navy photo captions, DVIDS', license: 'Public domain', url: 'https://www.dvidshub.net/' }, { source: 'Aircraft positions: adsb.lol', license: 'ODbL 1.0', url: 'https://www.adsb.lol/' }, { source: 'Sea names: Natural Earth', license: 'Public domain', url: 'https://www.naturalearthdata.com/' }],
    tests: { learned: model.learned, checkedOn: model.checkedOn, split: model.split, groups: model.tests, versus: model.versus, aircraft: airModel }, items, counts, atSea: PATROLS, situations, notWorkedOut };
}

if (!isMainThread) { if (workerData?.estimate) parentPort.postMessage(work(workerData.estimate)); }
else if (process.argv[1] && import.meta.url === 'file://' + path.resolve(process.argv[1])) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
  const out = path.join(arg('out'), 'estimates.json'), now = Date.now(), had = readJson(out, null);
  if (!process.argv.includes('--force') && had && now - Date.parse(had.generated) < 55 * 60e3) process.exit(0); // once an hour is enough
  // The newest copy wins: a live file over one kept in the repository.
  const read = (f) => { if (f === 'buildup-watch.json') { try { return readJson(new URL('../../buildup/watch.json', import.meta.url).pathname, null); } catch { return null; } } for (const d of ['live', 'roster', 'static']) { try { const j = arg(d) && readJson(path.join(arg(d), f), null); if (j) return j; } catch (e) { console.log(`::warning::estimates: ${d}/${f} could not be read: ${e.message}`); } } return null; };
  const live = arg('live') && path.join(arg('live'), 'tracks'), arch = arg('archive') && path.join(arg('archive'), 'tracks');
  const r = await build({ read, now, aircraft: readTracks(arch, live), bases: airBases(arg('static')) });
  if (!r.items.length) throw new Error('no estimates came out; the last file is kept');
  writeJson(out, r);
  console.log(`${r.items.length} estimates, ${r.items.filter((i) => i.basis === 'sighting').length} from a sighting, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
}
