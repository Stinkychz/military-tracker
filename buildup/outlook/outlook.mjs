#!/usr/bin/env node
// For every situation on the map: all outcomes over the next 90 days, with odds adding to 100%, most likely first.
// Runs after detect.mjs, on the published folder: node buildup/outlook/outlook.mjs --data _site/data
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as gravity from './gravity.mjs';

const DAY = 86400e3, iso = (t) => new Date(t).toISOString().slice(0, 10), n0 = (x) => Math.round(x).toLocaleString('en-US');
const softmax = ({ coef, intercept }, x) => { const z = intercept.map((b, k) => b + coef[k].reduce((a, c, i) => a + c * x[i], 0)), m = Math.max(...z), e = z.map((v) => Math.exp(v - m)), s = e.reduce((a, b) => a + b); return e.map((v) => v / s); };
/** Rounds to a step and still adds up to exactly 1. */
export function round(ps, step) {
  const u = Math.round(1 / step), raw = ps.map((p) => p * u), out = raw.map(Math.floor);
  const order = raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (let i = 0, left = u - out.reduce((a, b) => a + b); i < left; i++) out[order[i][1]]++;
  return out.map((v) => +(v / u).toFixed(4));
}
const list = (labels, ps, step) => { const r = round(ps, step); return labels.map(([id, label], i) => ({ id, label, p: r[i], exact: ps[i] })).sort((a, b) => b.exact - a.exact).map(({ exact, ...o }) => o); };

const leaf = (t, x) => { let n = t[0]; while (Array.isArray(n)) n = t[x[n[0]] <= n[1] ? n[2] : n[3]]; return n; };
const hold = (p, most) => { if (p[3] <= most) return p; const k = (1 - most) / (1 - p[3]); return [p[0] * k, p[1] * k, p[2] * k, most]; };
/** The average of a logistic model and boosted trees, each with "much worse" held at its limit. */
export function blend(m, x, most) {
  const z = m.start.map((b, k) => m.trees.reduce((s, t) => s + leaf(t[k], x), b)), top = Math.max(...z), e = z.map((v) => Math.exp(v - top)), n = e.reduce((a, b) => a + b);
  const a = hold(softmax(m, x), most), b = hold(e.map((v) => v / n), most); return a.map((v, i) => (v + b[i]) / 2);
}
const L = Math.log1p;
/** `past` is the five-year summary from deaths.mjs. Without it, the earlier and slightly weaker model is used. */
export function war(days, dataTo, states, cfg, past = null, model = null) {
  const end = Date.parse(dataTo), sum = (a, b) => Object.entries(days).reduce((s, [d, v]) => { const back = (end - Date.parse(d)) / DAY; return s + (back >= a && back < b ? v : 0); }, 0);
  const d90 = sum(0, 90), d30 = sum(0, 30), d365 = sum(0, 365), act = Array.from({ length: 12 }, (_, i) => sum(30 * i, 30 * i + 30) > 0).filter(Boolean).length / 12;
  if (d365 < cfg.base) return null; // the test only covered wars with 25 or more deaths in a year
  const a = L(d90), c = L(d365), x = [a, L(3 * d30), c, act, states, Math.max(a - L(1000), 0), Math.max(c - a - 1.5, 0), Math.max(L(25) - a, 0)];
  if (!past || !model) return { d90, d365, p: hold(softmax(cfg, x), cfg.capWorse) };
  const month = Array.from({ length: 12 }, (_, i) => L(sum(30 * i, 30 * i + 30))), mean = month.reduce((s, v) => s + v, 0) / 12, swing = Math.sqrt(month.reduce((s, v) => s + (v - mean) ** 2, 0) / 12);
  const more = { d2: L(past.d2), d5: L(past.d5), pk: L(past.peak) - a, sd: swing, ch: a - L(sum(90, 180)), age: L(past.years), oc: L(Math.max(past.near90 - d90, 0)), ocy: L(Math.max(past.near365 - d365, 0)) };
  return { d90, d365, p: blend(model, [...x, ...model.terms.slice(8).map((k) => more[k])].map((v) => +v.toFixed(9)), cfg.capWorse) };
}
/** The chance that an attack which kills someone is recorded in the next 30 days. Tested only for wars with 25 or more deaths in a year. */
export function attack(days, dataTo, states, now, cfg) {
  const end = Date.parse(dataTo), on = Object.entries(days).filter(([, v]) => v > 0).map(([d, v]) => [(end - Date.parse(d)) / DAY, v]).filter(([b]) => b >= 0 && b < 365);
  const count = (n) => L(on.filter(([b]) => b < n).length), dead = (n) => L(on.reduce((s, [b, v]) => (b < n ? s + v : s), 0)); if (!on.length) return null;
  const x = [states, L(Math.min(...on.map(([b]) => b))), count(30), count(90), count(365), dead(90), dead(365), Math.min(Math.max((now - end) / DAY / 30, 1), 2)];
  return 1 / (1 + Math.exp(-cfg.coef.reduce((s, c, i) => s + c * x[i], cfg.intercept)));
}
export const tension = (since, cfg) => softmax(cfg, [Math.log(Math.min(Math.max(since, 7), 9999))]);

const WAR_SRC = { source: 'Uppsala Conflict Data Program', url: 'https://ucdp.uu.se/downloads/' }, MID_SRC = { source: 'Militarized Interstate Disputes', url: 'https://correlatesofwar.org/data-sets/mids/' };
export function outlook(conflicts, deaths, assessments, cfg, now, { forces = [], buildups = [], reports = [], model = null } = {}) {
  const items = [], end = iso(now + cfg.windowDays * DAY);
  for (const c of conflicts) {
    const s = cfg.situations[c.id], base = { id: 'outlook-' + c.id, conflictId: c.id, name: c.name, windowDays: cfg.windowDays, windowEnds: end };
    const none = (why) => items.push({ ...base, outcomes: [], basis: 'none', headline: 'No odds yet', basisNote: why });
    if (!s) { none('No odds yet. This situation is new here and has not been matched to past records.'); continue; }
    const seen = gravity.recent(c.id, reports, now);
    if (s.kind === 'none') { none(s.why); const g = gravity.unscored(now, seen); if (g) items.at(-1).gravity = g; continue; }
    if (s.kind === 'war') {
      const age = deaths && (now - Date.parse(deaths.dataTo)) / DAY, g = deaths && age < 120 ? gravity.war(deaths.days[c.id] || {}, deaths.dataTo, now, seen, s.blockade, deaths.others?.[c.id]) : {}, r = deaths && age < 120 ? war(deaths.days[c.id] || {}, deaths.dataTo, s.states, cfg.war, deaths.history?.[c.id], model) : null;
      if (!r) { none(deaths && age < 120 ? 'No odds yet. Too few deaths were recorded in the past year for the tested method.' : 'No odds now. The death records are missing or too old.'); Object.assign(items.at(-1), g); continue; }
      const b = Math.max(r.d90, cfg.war.base), quiet = r.d90 < 5, few = r.d90 < cfg.war.base;
      const outcomes = list([['stops', quiet ? `It stays quiet: under ${Math.ceil(b * 0.1)} deaths` : few ? `Few or no battle deaths: under ${Math.ceil(b * 0.1)}` : `Fighting nearly stops: under ${n0(Math.max(b * 0.1, 1))} deaths`], ['eases', `Fighting eases: ${n0(b * 0.1)} to ${n0(b * 0.5)} deaths`],
        ['same', `It goes on at about this level: ${n0(b * 0.5)} to ${n0(b * 2)} deaths`], ['worse', `It gets much worse: over ${n0(b * 2)} deaths`]], r.p, 0.05);
      const top = outcomes[0], tied = outcomes.filter((o) => o.p === top.p), calm = tied.some((o) => ['stops', 'eases'].includes(o.id)) && (g.gravity.setBy === 'recent events' || seen.days >= 8);
      const chance = Math.min(Math.round(attack(deaths.days[c.id], deaths.dataTo, s.states, now, cfg.attacks) * 20) / 20, 0.95), ends = iso(now + cfg.attacks.days * DAY);
      const next = { attack: { p: chance, days: cfg.attacks.days, ends, label: 'Another attack that kills someone, in fighting between these sides', note: 'Tested on 9,172 past forecasts: when it said about 75%, that came true 74% of the time. Attacks that kill nobody are not counted, because no long record of them exists.' } };
      // A tie between bands says little, so the page then leads with the question that has a clear answer.
      if (tied.length > 1 && chance > 0.5) next.lead = { label: 'Another deadly attack', p: chance, ends };
      items.push({ ...base, ...g, ...next, base: b, outcomes, headline: tied.length > 1 ? 'Too close to call' : calm ? `${top.id === 'stops' ? 'Few' : 'Fewer'} battle deaths, though attacks are still reported` : top.label.split(':')[0], basis: 'tested', dataTo: deaths.dataTo, ...WAR_SRC,
        basisNote: 'Tested on 9,172 past forecasts from 2012 to 2026, with records as late as they really are. Its top pick came true 54% of the time.',
        how: `The odds count only fighting that involves a government: ${n0(r.d90)} recorded deaths in the 90 days to ${deaths.dataTo}. Anything after that date, including truces and new offensives, is not in the odds yet. Recorded deaths are below the true number.${calm ? ' Attacks have been reported since then and are not in these odds. The odds are about deaths: attacks can go on while few people are killed.' : ''}` });
    } else if (s.kind === 'tension') {
      // Reports collected since then can show newer force than the date entered by hand.
      const raised = c.auto?.includes?.('status') && c.asOf > (s.lastForce.date || '') ? c.asOf : null, date = raised || s.lastForce.date;
      const since = date ? Math.floor((now - Date.parse(date)) / DAY) : 9999, p = tension(since, cfg.tension);
      const outcomes = list([['none', `No shots, strikes or ramming between ${s.between}`], ['minor', 'An incident with force but no deaths'], ['deadly', 'A deadly clash or worse']], p, date ? 0.05 : 0.01);
      items.push({ ...base, gravity: gravity.tension(since), outcomes, headline: outcomes[0].label, basis: 'tested', ...(s.lastForce.url && !raised ? { source: s.lastForce.source, url: s.lastForce.url } : raised ? { source: c.source, url: c.url } : MID_SRC),
        basisNote: 'Tested on 1,722 past forecasts from 2005 to 2014. Where force was recent, it said "no force" too often: when it said about 60%, that came true 46% of the time.',
        how: raised ? `Rests on how recently force was used: news reports of ${raised}.` : date ? `Rests on how recently force was used: ${date}. ${s.lastForce.what}.` : `Rests on how long it has been since force was used between them: none in the records since at least 1993.` });
    } else {
      const b = cfg.buildups[c.id], a = assessments.find((x) => x.id === b.assessment), f = a?.outcomes?.find((o) => o.id === 'force')?.p;
      if (!Number.isFinite(f)) { none('No odds now. The buildup estimate is missing.'); continue; }
      const split = (rows, total) => { const n = rows.reduce((t, r) => t + r[2], 0); return rows.map((r) => (total * r[2]) / n); };
      const outcomes = list([...b.force, ...b.none], [...split(b.force, f), ...split(b.none, 1 - f)], 0.05).map((o) => (b.harm[o.id] ? { ...o, harm: b.harm[o.id] } : o));
      const g = gravity.buildup(a, forces.filter((r) => r.situation === c.id), buildups.find((x) => x.id === b.buildupId)?.signals || [], b.peers);
      items.push({ ...base, buildupId: b.buildupId, gravity: g, compare: gravity.compare(a, now), outcomes, headline: f < 0.5 ? `No attack: ${Math.round((1 - f) * 100)}% in all` : `An attack of some kind: ${Math.round(f * 100)}% in all`, lead: f < 0.5 ? { label: 'No attack', p: +(1 - f).toFixed(2) } : { label: 'An attack of some kind', p: f }, basis: 'part tested', basisNote: b.note, source: 'Past buildups, with sources', url: 'https://github.com/Stinkychz/military-tracker/tree/main/buildup/backtest' });
    }
  }
  return { v: 1, generated: new Date(now).toISOString(), windowDays: cfg.windowDays, items };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const dir = process.argv[process.argv.indexOf('--data') + 1], read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw e; } };
  const o = outlook(read(path.join(dir, 'conflicts.json')), read(path.join(dir, 'war-deaths.json'), null), read(path.join(dir, 'assessments.json'), []), read(path.join(import.meta.dirname, 'config.json')), Date.now(),
    { model: read(path.join(import.meta.dirname, 'model.json'), null), forces: read(path.join(dir, 'buildup-checks.json'), {}).forces, buildups: read(path.join(dir, 'buildups.json'), []),
      reports: [...read(path.join(dir, 'conflict-events.json'), []), ...read(path.join(dir, 'ship-attacks.json'), []), ...(read(path.join(dir, 'conflicts/latest.json'), {}).reports || [])] });
  fs.writeFileSync(path.join(dir, 'outlook.json'), JSON.stringify(o, null, 1));
  for (const i of o.items) console.log(i.conflictId.padEnd(22), i.basis.padEnd(12), `${i.gravity?.level ?? '-'}/${i.gravity?.of ?? '-'}`, i.outcomes.map((x) => `${Math.round(x.p * 100)}% ${x.id}`).join(', '));
}
