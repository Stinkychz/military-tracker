#!/usr/bin/env node
// Saves each day's published odds, never edits them, and scores each one when its 90 days are over. Rules: RULES.md.
// Usage: node buildup/scorecard/scorecard.mjs --data _site/data --book _forecasts [--commit sha]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const DAY = 86400e3, iso = (t) => new Date(t).toISOString().slice(0, 10), plus = (d, n) => iso(Date.parse(d) + n * DAY), r3 = (x) => +x.toFixed(3);
const sha = (s) => createHash('sha256').update(s).digest('hex');
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw e; } };
const OPTIONS = { war: ['stops', 'eases', 'same', 'worse'], tension: ['not', 'deadly'], buildup: ['none', 'force'] };

/** The part of one published situation that can be checked later, or null if it gave no odds. */
export function entry(i, cfg) {
  const s = cfg.situations[i.conflictId], kind = s?.kind;
  if (!OPTIONS[kind] || !i.outcomes?.length || !s.dyads) return null;
  const p = (id) => i.outcomes.find((o) => o.id === id)?.p ?? 0, two = (x) => [r3(1 - x), r3(x)];
  const ps = kind === 'war' ? OPTIONS.war.map(p) : two(kind === 'tension' ? p('deadly') : cfg.buildups[i.conflictId].force.reduce((t, [id]) => t + p(id), 0));
  return { id: i.conflictId, kind, p: ps, usual: cfg.usual[kind], dyads: s.dyads, ...(kind === 'war' ? { base: i.base, ...(i.attack ? { attack: { p: i.attack.p, days: i.attack.days, usual: cfg.attacks.usual } } : {}) } : {}) };
}
export function makeDay(o, cfg, day, prev, extra = {}) {
  const items = [], none = [];
  for (const i of o.items) { const e = entry(i, cfg); if (e && (e.kind !== 'war' || e.base > 0)) items.push(e); else none.push(i.conflictId); }
  return { v: 1, day, from: plus(day, 1), to: plus(day, cfg.windowDays), odds: o.generated, ...extra, prev, items, none };
}
/** The first day whose saved file no longer matches the fingerprint in the next one, or null. */
export function broken(files) {
  let prev = null;
  for (const [day, text] of files) { const d = JSON.parse(text); if (d.prev !== prev || d.day !== day) return day; prev = sha(text); }
  return null;
}
export function score(d, e, deaths, cfg, seen, today) {
  const base = { day: d.day, id: e.id, kind: e.kind, scored: today };
  if (cfg.situations[e.id]?.dyads !== e.dyads) return { ...base, void: 'The records behind this situation changed after the forecast.' };
  const n = Object.entries(deaths.days[e.id] || {}).reduce((s, [k, v]) => (k >= d.from && k <= d.to ? s + v : s), 0);
  const hand = e.kind !== 'war' && seen.find((x) => x.situation === e.id && x.url && x.date >= d.from && x.date <= d.to);
  const k = e.kind === 'war' ? (n < e.base * 0.1 ? 0 : n < e.base * 0.5 ? 1 : n <= e.base * 2 ? 2 : 3) : n > 0 || hand ? 1 : 0;
  const err = (p) => r3(p.reduce((s, x, i) => s + (x - (i === k ? 1 : 0)) ** 2, 0));
  const a = e.attack, hit = a && Object.entries(deaths.days[e.id] || {}).some(([k, v]) => v > 0 && k >= d.from && k <= plus(d.day, a.days)), miss = (p) => r3(2 * (p - (hit ? 1 : 0)) ** 2);
  return { ...base, ...(a ? { attack: { said: a.p, happened: hit, error: miss(a.p), usual: miss(a.usual) } } : {}), happened: OPTIONS[e.kind][k], deaths: n, ...(hand && !n ? { url: hand.url } : {}), said: Math.max(...e.p), right: e.p[k] === Math.max(...e.p), error: err(e.p), usual: err(e.usual) };
}
export function summary(days, scores, cfg, now) {
  const mean = (l, f) => r3(l.reduce((s, x) => s + f(x), 0) / l.length);
  const sum = (l) => {
    const ok = l.filter((x) => !x.void); if (!ok.length) return { scored: 0, void: l.length };
    let periods = 0; for (const id of new Set(ok.map((x) => x.id))) { let next = ''; for (const x of ok.filter((y) => y.id === id).sort((a, b) => a.day.localeCompare(b.day))) if (x.day >= next) { periods++; next = plus(x.day, cfg.windowDays); } }
    return { scored: ok.length, void: l.length - ok.length, periods, right: ok.filter((x) => x.right).length, error: mean(ok, (x) => x.error), usualError: mean(ok, (x) => x.usual) };
  };
  const by = (key) => Object.fromEntries([...new Set(scores.map((x) => x[key]))].map((k) => [k, sum(scores.filter((x) => x[key] === k))]));
  const near = scores.filter((x) => !x.void && x.attack), attacks = near.length ? { scored: near.length, said: mean(near, (x) => x.attack.said), came: mean(near, (x) => +x.attack.happened), error: mean(near, (x) => x.attack.error), usualError: mean(near, (x) => x.attack.usual) } : { scored: 0 };
  const bands = [0, 0.4, 0.5, 0.6, 0.75, 0.9].map((lo, i, a) => { const l = scores.filter((x) => !x.void && x.said >= lo && x.said < (a[i + 1] ?? 1.01)); return l.length ? { from: lo, to: a[i + 1] ?? 1, said: mean(l, (x) => x.said), came: mean(l, (x) => +x.right), n: l.length } : null; }).filter(Boolean);
  const saved = days.reduce((s, d) => s + d.items.length, 0), end = days[0] && new Date(days[0].to), first = days[0] && iso(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 21));
  return { v: 1, generated: new Date(now).toISOString(), started: days[0]?.day ?? null, days: days.length, saved, firstScores: first ?? null, all: sum(scores), byKind: by('kind'), bySituation: by('id'), attacks, bands,
    url: 'https://github.com/Stinkychz/military-tracker/tree/forecasts', rules: 'https://github.com/Stinkychz/military-tracker/blob/main/buildup/scorecard/RULES.md' };
}
export function run({ data, book, now, cfg, seen = [], commit }) {
  const dir = path.join(book, 'days'), today = iso(now), scoreFile = path.join(book, 'scores.jsonl'), added = [];
  fs.mkdirSync(dir, { recursive: true });
  const load = () => fs.readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().map((f) => [f.slice(0, 10), fs.readFileSync(path.join(dir, f), 'utf8')]);
  let files = load(); const bad = broken(files), o = read(path.join(data, 'outlook.json'), null), deaths = read(path.join(data, 'war-deaths.json'), null);
  const scores = fs.existsSync(scoreFile) ? fs.readFileSync(scoreFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  if (!bad) {
    // Only odds worked out in this same recording count, so an old file can't be saved as today's.
    if (!files.some(([d]) => d >= today) && o?.items?.some((i) => i.outcomes?.length) && now - Date.parse(o.generated) < 3600e3) {
      fs.writeFileSync(path.join(dir, today + '.json'), JSON.stringify(makeDay(o, cfg, today, files.length ? sha(files.at(-1)[1]) : null, commit ? { commit } : {})) + '\n', { flag: 'wx' });
      added.push(`forecasts for ${today}`); files = load();
    }
    const done = new Set(scores.map((x) => x.day + x.id)), fresh = [];
    if (deaths) for (const [, text] of files) { const d = JSON.parse(text); if (d.to < today && deaths.dataTo >= d.to) for (const e of d.items) if (!done.has(d.day + e.id)) fresh.push(score(d, e, deaths, cfg, seen, today)); }
    if (fresh.length) { fs.appendFileSync(scoreFile, fresh.map((x) => JSON.stringify(x) + '\n').join('')); scores.push(...fresh); added.push(`${fresh.length} scores`); }
  }
  const out = { ...summary(files.map(([, t]) => JSON.parse(t)), scores, cfg, now), ...(bad ? { broken: bad } : {}) };
  fs.writeFileSync(path.join(data, 'track-record.json'), JSON.stringify(out, null, 1));
  return { added, out };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; }, here = (f) => path.join(import.meta.dirname, f);
  const { added, out } = run({ data: arg('data'), book: arg('book'), commit: arg('commit'), now: Date.now(), cfg: read(here('../outlook/config.json')), seen: read(here('seen.json'), []) });
  if (out.broken) console.log(`::warning::The saved forecasts no longer match from ${out.broken}. Nothing was added.`);
  console.log(added.length ? 'Added ' + added.join(' and ') : 'Nothing new', `(${out.days} days, ${out.saved} forecasts, ${out.all.scored} scored)`);
}
