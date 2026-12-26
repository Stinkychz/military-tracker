#!/usr/bin/env node
// Finds patterns that can come before a military operation. Node 22, no packages.
// It reports patterns, never intentions: every finding carries the ordinary reasons it could have happened.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { aircraftRows, shipRows, asSignal, ageEvidence, handCounts } from './estimate.mjs';

const DAY = 86400;
export const RULES = {
  windowH: 72,          // arrivals are counted over the last 72 hours
  presentDays: 14,      // a parked aircraft is silent, so its last known place counts for this long
  minBaselineDays: 10,  // no alert until this many earlier days were recorded
  baselineDays: 45,
  minCoverage: 0.6,     // share of recording attempts that must have worked in a window
  minExcess: { tanker: 6, airlift: 8 },
  shipMin: 3, shipCloserKm: 300, shipDays: 14, shipFreshDays: 10,
  darkMin: 4, darkHours: 2, darkKm: 400,
};
// adsb.lol files the KC-46 under the airliner code B762, so that code counts only for military-listed aircraft.
const CLASS = {
  tanker: /^(K35[A-Z]?|KC?46|KC10|DC10|B762|A332|MRTT|KC2|IL78)$/i,
  airlift: /^(C17|C5M|C5|C30J|C130|A400|IL76|AN12|Y20)$/i,
};
const ORDINARY = {
  tanker: ['A training exercise or a show of force', 'Support for bombers or fighters flying somewhere else', 'Moving aircraft away from weather or runway work', 'Better receiver coverage making the same aircraft easier to see'],
  airlift: ['Exercise or unit rotation', 'Disaster relief or medical flights', 'Normal resupply'],
  ships: ['Scheduled patrol, exercise or port visit', 'Ships passing through on the way to another region'],
  dark: ['A receiver or data feed problem', 'Several aircraft landing at the same base', 'Aircraft leaving receiver range over water', 'A training event flown with transponders off'],
};

export function km(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLon = (bLon - aLon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const inBox = ([s, w, n, e], lat, lon) => lat >= s && lat <= n && lon >= w && lon <= e;
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
const iso = t => new Date(t * 1000).toISOString();

// An arrival is a point inside the box whose previous recorded point was outside it.
const ours = (a, attackers) => !a.country || attackers.includes(a.country);   // a Colombian 767 is not a US tanker
function arrivals(assets, cls, box, attackers) {
  const out = [];
  for (const [id, a] of assets) {
    if (!CLASS[cls].test(a.type || '') || !ours(a, attackers)) continue;
    let was = null;
    for (const p of a.p) {
      const is = inBox(box, p[1], p[2]);
      if (is && was === false) out.push({ id, t: p[0], reg: a.reg || '', type: a.type });
      was = is;
    }
  }
  return out;
}
const distinct = (list, from, to) => new Set(list.filter(x => x.t > from && x.t <= to).map(x => x.id)).size;

function coverageIn(cov, from, to) {
  const rows = cov.filter(c => c[0] > from && c[0] <= to);
  return rows.length ? rows.filter(c => c[2]).length / rows.length : 0;
}

export function airSurge(assets, cov, situation, now, cls, R = RULES) {
  const res = [], W = R.windowH * 3600;
  for (const st of situation.staging) {
    const arr = arrivals(assets, cls, st.box, situation.attackers);
    const present = [...assets].filter(([, a]) => {
      const l = a.p[a.p.length - 1];
      return CLASS[cls].test(a.type || '') && ours(a, situation.attackers) && l && now - l[0] <= R.presentDays * DAY && inBox(st.box, l[1], l[2]);
    }).length;
    const base = [];
    for (let d = 0; d < R.baselineDays; d++) {
      const end = now - W - d * DAY;
      if (coverageIn(cov, end - W, end) >= R.minCoverage) base.push(distinct(arr, end - W, end));
    }
    const count = distinct(arr, now - W, now), covNow = coverageIn(cov, now - W, now);
    const r = { kind: cls + '_surge', situation: situation.id, place: st.name, count, present, baselineDays: base.length, asOf: iso(now) };
    if (covNow < R.minCoverage) { res.push({ ...r, state: 'not_enough_data', why: `Recording worked ${Math.round(covNow * 100)}% of the time in this window.` }); continue; }
    if (base.length < R.minBaselineDays) { res.push({ ...r, state: 'learning', why: `Has ${base.length} of the ${R.minBaselineDays} days needed to know what is normal here.` }); continue; }
    const med = median(base), mad = median(base.map(x => Math.abs(x - med))) * 1.4826, spread = Math.max(mad, 1);
    const z = (count - med) / spread, hit = count - med >= R.minExcess[cls] && z >= 3 && count > Math.max(...base);
    res.push({ ...r, state: hit ? 'alert' : 'normal', normal: med, z: +z.toFixed(1),
      strength: hit ? (z >= 6 ? 'strong' : 'moderate') : null,
      title: hit ? `${count} ${cls === 'tanker' ? 'refueling tankers' : 'cargo aircraft'} arrived in ${st.name} in ${R.windowH} hours` : null,
      evidence: hit ? [`${count} different aircraft crossed in, against a normal ${med} for the same length of time.`, `${present} are now last seen there.`] : [],
      ordinary: hit ? ORDINARY[cls] : [], aircraft: hit ? [...new Set(arr.filter(x => x.t > now - W).map(x => x.reg || x.id))] : [] });
  }
  return res;
}

const FIGHTING = new Set(['carrier', 'amphib', 'surface', 'sub']);
// Ships use dated published positions, so this is only as fresh as the reports.
export function shipConvergence(ships, situation, now, R = RULES) {
  const [tl, tn] = situation.target, near = [], closing = [];
  for (const s of ships) {
    if (!FIGHTING.has(s.kind) || !situation.attackers.includes(s.country)) continue;
    const t = Date.parse(s.asOf) / 1000;
    if (!(now - t <= R.shipFreshDays * DAY)) continue;
    const d = km(tl, tn, s.lat, s.lon);
    const pos = (s.radiusKm || 0) > situation.nearKm ? null : d;      // too vague to say it is near
    if (pos === null || d > situation.nearKm) continue;
    near.push(s.name);
    const prev = (s.track || []).filter(p => { const pt = Date.parse(p.date) / 1000; return pt < t && t - pt <= R.shipDays * DAY; });
    if (prev.some(p => km(tl, tn, p.lat, p.lon) - d >= R.shipCloserKm)) closing.push(s.name);
  }
  const hit = closing.length >= R.shipMin;
  return [{ kind: 'ship_convergence', situation: situation.id, place: situation.name, count: closing.length, present: near.length,
    state: hit ? 'alert' : 'normal', strength: hit ? (closing.length >= 6 ? 'strong' : 'moderate') : null, ships: closing, asOf: iso(now),
    title: hit ? `${closing.length} warships moved toward ${situation.name} within ${R.shipDays} days` : null,
    evidence: hit ? [`Each came at least ${R.shipCloserKm} km closer: ${closing.join(', ')}.`] : [], ordinary: hit ? ORDINARY.ships : [] }];
}

// Uses the recorder's own verdicts. Only losses it calls "unexplained" count, so landings and coverage gaps are out.
// Real data showed about 20 such clusters a day in busy training areas, so a cluster must also beat every earlier day in its own area.
export function groupDark(events, cov, now, R = RULES) {
  const W = R.darkHours * 3600, all = events.filter(e => e.type === 'signal_lost' && e.reading === 'unexplained').sort((a, b) => a.t - b.t);
  const ev = all.filter(e => now - e.t <= DAY), used = new Set(), out = [];
  const recorded = []; for (let d = 1; d <= R.baselineDays; d++) if (coverageIn(cov, now - (d + 1) * DAY, now - d * DAY) >= R.minCoverage) recorded.push(d);
  for (const e of ev) {
    if (used.has(e.id)) continue;
    const g = ev.filter(x => !used.has(x.id) && x.t >= e.t && x.t - e.t <= W && km(e.lat, e.lon, x.lat, x.lon) <= R.darkKm), n = new Set(g.map(x => x.asset)).size;
    if (n < R.darkMin || coverageIn(cov, e.t - 3600, Math.min(now, e.t + W)) < 0.9) continue;
    g.forEach(x => used.add(x.id));
    const near = all.filter(x => x.t < now - DAY && km(e.lat, e.lon, x.lat, x.lon) <= R.darkKm);
    const most = recorded.map(d => { // busiest stretch of the same length on each earlier day
      const day = near.filter(x => x.t > now - (d + 1) * DAY && x.t <= now - d * DAY);
      return Math.max(0, ...day.map(x => new Set(day.filter(y => y.t >= x.t && y.t - x.t <= W).map(y => y.asset)).size));
    });
    const f = { kind: 'group_dark', count: n, lat: e.lat, lon: e.lon, asOf: iso(now), baselineDays: most.length, normal: most.length ? median(most) : null };
    if (most.length < R.minBaselineDays) { out.push({ ...f, state: 'learning', why: `${n} lost signal together; has ${most.length} of the ${R.minBaselineDays} days needed to know if that is normal here.` }); continue; }
    const hit = n > Math.max(...most) && n - median(most) >= R.darkMin;
    out.push({ ...f, state: hit ? 'alert' : 'normal', strength: hit ? (n >= 2 * Math.max(...most) + R.darkMin ? 'strong' : 'moderate') : null, assets: g.map(x => x.asset),
      title: hit ? `${n} aircraft or ships lost signal in the same area within ${R.darkHours} hours` : null,
      evidence: hit ? [`More than on any of the ${most.length} earlier days recorded here, when the most was ${Math.max(...most)}.`, `First loss ${iso(e.t)}, last ${iso(g[g.length - 1].t)}, while the recorder was working normally.`] : [], ordinary: hit ? ORDINARY.dark : [] });
  }
  return out;
}

// Fixed rule from backtest/PROTOCOL.md. A weights file from the history test replaces these numbers.
export const PROTOCOL = { version: 'fixed rule, 2026-12-26', tested: false, intercept: -1.4, weights: { air: .7, naval: .5, ground: .7, deadline: .8, evac: .8, legal: .8, recent: .8, disavow: -.7, talks: -.4, nuclear: -1.5 } };
export function probability(signals, m = PROTOCOL) {
  let x = m.intercept;
  for (const [k, v] of Object.entries(signals)) { if (!(k in m.weights)) throw new Error('unknown signal ' + k); x += m.weights[k] * v; }
  return 1 / (1 + Math.exp(-x));
}
// Tries every combination of the codings that are judgment calls and returns the lowest and highest result.
export function range(signals, unsure, m = PROTOCOL) {
  const r = [];
  for (let i = 0; i < 2 ** unsure.length; i++) { const s = { ...signals }; unsure.forEach((k, j) => { s[k] = (i >> j) & 1; }); r.push(probability(s, m)); }
  return [Math.min(...r), Math.max(...r)];
}
const r5 = p => Math.round(p * 20) / 20;
// The history test found the raw number runs too high, so show how often that band came true instead.
const shown = (raw, m) => (m.display ? m.display.find(b => raw < b.rawBelow).show : r5(raw));
// Shape from FORMATS.md, plus "range" and "method".
export function score(sit, m = PROTOCOL, windowDays = 90) {
  const { codings, ...rest } = sit, last = codings[codings.length - 1];
  const p = s => { const f = shown(probability(s, m), m); return { force: f, none: +(1 - f).toFixed(2) }; };
  const cur = p(last.signals), [lo, hi] = range(last.signals, last.unsure, m);
  return { ...rest, asOf: last.date, windowDays, windowEnds: iso(Date.parse(last.date) / 1000 + windowDays * DAY).slice(0, 10),
    outcomes: [{ id: 'force', label: `Force used within ${windowDays} days`, p: cur.force }, { id: 'none', label: `No force within ${windowDays} days`, p: cur.none }],
    range: { outcome: 'force', low: shown(lo, m), high: shown(hi, m), why: `${last.rangeWhy || 'What the same rule gives if the disputed evidence goes the other way.'}` },
    tested: !!m.tested, testedNote: m.testedNote || 'Not yet tested on past cases, so treat this as a rough estimate.', method: m.version,
    signals: last.signals, history: codings.map(h => ({ at: h.date, p: p(h.signals), why: h.why, url: h.url })) };
}

// A live alert becomes its own item on the map, or a line on the matching hand-checked item.
export function mergeBuildups(curated, findings, watch) {
  const out = structuredClone(curated), src = { source: 'adsb.lol recorded tracks', url: 'https://www.adsb.lol/' };
  for (const f of findings) {
    if (f.state !== 'alert') continue;
    const w = watch.find(s => s.id === f.situation);
    const sig = { label: f.title, observed: f.evidence.join(' '), baseline: f.normal == null ? '' : `Normally ${f.normal}`, supports: true, lat: f.lat ?? null, lon: f.lon ?? null, asOf: f.asOf, ...(f.kind === 'ship_convergence' ? { source: 'Dated ship reports', url: 'https://news.usni.org/category/fleet-tracker' } : src) };
    const home = w && out.find(b => b.id === 'buildup-' + w.id);
    if (home) { home.signals.push(sig); continue; }
    const [lat, lon] = w ? w.target : [f.lat, f.lon];
    out.push({ id: `auto-${f.kind}-${f.situation || Math.round(lat) + '_' + Math.round(lon)}-${f.asOf.slice(0, 10)}`, title: f.title, lat, lon, radiusKm: w ? w.nearKm : 400, place: w ? w.name : 'See map', countries: w ? w.attackers : [], asOf: f.asOf, confidence: 'low', signals: [sig],
      reading: 'Found automatically and not reviewed. The pattern is unusual for this area; the cause is not known.', alternatives: f.ordinary, notFound: [], assets: f.ships || f.assets || f.aircraft || [] });
  }
  return out;
}

const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw new Error(`${f}: ${e.message}`); } };
export function loadHistory(dir, now, R = RULES) {
  const assets = new Map(), events = [], cov = [], start = now - (R.baselineDays + 7) * DAY;
  const archived = new Set(read(path.join(dir, 'index.json'), {}).archived || []);   // complete days loaded from the adsb.lol archive
  for (let t = start; t <= now + DAY; t += DAY) {
    const day = iso(t).slice(0, 10), td = path.join(dir, 'tracks', day);
    for (const f of fs.existsSync(td) ? fs.readdirSync(td).filter(f => f.endsWith('.json')).sort() : [])
      for (const [id, a] of Object.entries(read(path.join(td, f), {}).assets || {})) {
        const cur = assets.get(id) || { ...a, p: [] };
        cur.p.push(...a.p.filter(p => p[0] <= now && p[1] != null && p[2] != null)); assets.set(id, cur);
      }
    events.push(...read(path.join(dir, 'events', day + '.json'), []).filter(e => e.t <= now));
    if (archived.has(day)) for (let c = Date.parse(day) / 1000; c < Date.parse(day) / 1000 + DAY; c += 1800) { if (c <= now) cov.push([c, 'adsblol-archive', 1, 0]); }
    else cov.push(...read(path.join(dir, 'coverage', day + '.json'), []).filter(c => c[0] <= now));
  }
  for (const a of assets.values()) a.p.sort((x, y) => x[0] - y[0]);
  return { assets, events, archived, cov: cov.filter(c => /adsb/i.test(c[1])) };
}

// Clue files from the sensor and official-notice jobs. A record joins a situation only if it names one and says it is unusual.
export function addClues(buildups, clues, now, days = 7) {
  for (const b of buildups) {
    const mine = clues.filter(c => b.id === 'buildup-' + c.situation && c.supports === true && /^https:/.test(c.url || '') && now - Date.parse(c.time) / 1000 <= days * DAY && Date.parse(c.time) / 1000 <= now);
    for (const c of mine) b.signals.push({ label: c.label || c.kind, observed: String(c.value ?? ''), baseline: String(c.normal ?? ''), supports: true, lat: c.lat ?? null, lon: c.lon ?? null, asOf: c.time, source: c.source, url: c.url, falseAlarms: c.falseAlarms ?? '' });
  }
  return buildups;
}

const withForces = (buildups, forces) => buildups.map(b => ({ ...b, signals: [...forces.filter(r => b.id === 'buildup-' + r.situation).map(asSignal).filter(Boolean), ...b.signals] })).filter(b => b.signals.some(s => s.supports));

const save = (f, d) => { fs.writeFileSync(f + '.tmp', JSON.stringify(d, null, 1)); fs.renameSync(f + '.tmp', f); };
export function run({ data, out, watch, situations, curated, weights, known, now }) {
  const { assets, events, archived, cov } = loadHistory(data, now), W = read(watch).situations, findings = [];
  const seen = new Map();                                             // one record per ship, newest report wins
  for (const s of ['reported', 'us-surface', 'submarines', 'asia-pacific', 'europe-mideast'].flatMap(f => read(path.join(data, f + '.json'), [])))
    if (!seen.has(s.id) || seen.get(s.id).asOf < s.asOf) seen.set(s.id, s);
  for (const s of W) findings.push(...airSurge(assets, cov, s, now, 'tanker'), ...airSurge(assets, cov, s, now, 'airlift'), ...shipConvergence([...seen.values()], s, now));
  findings.push(...groupDark(events, cov, now));
  // Confirmed count, estimated full number and range for each kind of force. The odds method reads these rows.
  const est = read(path.join(data, 'estimates.json'), {}).situations || [], days = new Set(cov.filter(c => c[2]).map(c => iso(c[0]).slice(0, 10))).size;
  const checked = read(curated, []), hand = handCounts(checked, archived);
  const forces = W.flatMap(s => [...aircraftRows(assets, s, now, { classes: CLASS, known: known ? read(known, []) : [], enough: days >= 5, days: RULES.presentDays, hand }), ...shipRows([...seen.values()], s, now, RULES.shipFreshDays, est)]);
  const m = weights ? read(weights) : PROTOCOL;
  if (!m) throw new Error('weights file not found: ' + weights);
  const assessments = read(situations, []).map(s => score(s, m)), buildups = addClues(mergeBuildups(withForces(ageEvidence(checked, now), forces), findings, W), ['sensor-signals', 'official-signals'].flatMap(f => read(path.join(data, f + '.json'), [])), now);
  fs.mkdirSync(out, { recursive: true });
  save(path.join(out, 'buildups.json'), buildups); save(path.join(out, 'assessments.json'), assessments);
  save(path.join(out, 'buildup-checks.json'), { v: 1, generated: iso(now), findings, forces });
  return { findings, forces, assessments, buildups };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const o = {}; for (let i = 2; i < process.argv.length; i += 2) o[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  const here = f => path.join(import.meta.dirname, f);
  if (!o.data) { console.error('usage: node detect.mjs --data DIR [--out DIR] [--weights FILE] [--now ISO]'); process.exit(2); }
  const now = o.now ? Date.parse(o.now) / 1000 : Math.floor(Date.now() / 1000);
  const r = run({ data: o.data, out: o.out || o.data, watch: o.watch || here('watch.json'), situations: o.situations || here('situations.json'), curated: o.curated || here('buildups.curated.json'), weights: o.weights || here('method.json'), known: o.known || here('known-landings.json'), now });
  for (const f of r.findings) console.log(f.state.padEnd(16), f.kind.padEnd(17), f.situation || '', f.place || '', f.title || f.why || `count ${f.count}`);
  for (const f of r.forces) if (f.count || f.estimate) console.log('force', f.situation, f.kind, f.place, `count ${f.count}`, `full ${f.estimate} (${f.low}-${f.high})`, f.total ? JSON.stringify(f.total) : '');
  for (const s of r.assessments) console.log(s.id, JSON.stringify(s.outcomes), JSON.stringify(s.range));
}
