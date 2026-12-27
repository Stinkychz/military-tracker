#!/usr/bin/env node
// Once a day, looks for newer UCDP monthly files and keeps daily deaths for each war on the map. Needs no key and no AI.
// Usage: node buildup/outlook/deaths.mjs --state _live/state/ucdp.json --out _live [--force]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { UA, steadyFetch } from '../../recorder/lib/http.mjs';

const PAGE = 'https://ucdp.uu.se/downloads/', DAY = 86400e3, KEEP_DAYS = 430;
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw e; } };
const save = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f); };

/** CSV with quoted fields that can hold commas, quotes and line breaks. */
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map((h) => h.replace(/^\uFEFF/, ''));
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
/** Which days a file covers: GEDEvent_v26_0_11 is November 2026, GEDEvent_v26_01_26_09 is January to September. */
export function span(name) {
  let m = name.match(/v(\d\d)_0_(\d{1,2})\.csv$/), y, a, b;
  if (m) { y = 2000 + +m[1]; a = b = +m[2]; } else if ((m = name.match(/v(\d\d)_(\d\d)_(\d\d)_(\d\d)\.csv$/)) && m[1] === m[3]) { y = 2000 + +m[1]; a = +m[2]; b = +m[4]; } else return null;
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  return { from: iso(Date.UTC(y, a - 1, 1)), to: iso(Date.UTC(y, b, 0)) };
}
/** Replaces the days a file covers, so a corrected file never counts anyone twice. */
function replace(days, rows, { from, to }, id, test) {
  const d = days[id] ??= {};
  for (const k of Object.keys(d)) if (k >= from && k <= to) delete d[k];
  for (const r of rows) { const k = r.date_end?.slice(0, 10); if (k >= from && k <= to && +r.best > 0 && test(r)) d[k] = (d[k] || 0) + +r.best; }
}
/** Fighting that involves a government: the only deaths the odds and their scores use. Tensions and buildups are followed too, to score them later. */
export function merge(days, rows, when, situations) {
  for (const [id, s] of Object.entries(situations)) if (s.dyads) { const rx = new RegExp(s.dyads); replace(days, rows, when, id, (r) => r.type_of_violence === '1' && rx.test(r.dyad_name)); }
  return days;
}
/** Fights between armed groups and attacks on civilians in the same country. Used for seriousness only, never for the odds. */
export function mergeOthers(days, rows, when, situations) {
  for (const [id, s] of Object.entries(situations)) if (s.others) { const c = new RegExp(s.others.country), g = new RegExp(s.others.groups || ''); replace(days, rows, when, id, (r) => (r.type_of_violence === '2' || r.type_of_violence === '3') && c.test(r.country) && g.test(r.dyad_name)); }
  return days;
}
/** Every recorded death in the country where most of the fighting is. The odds use it as a sign of what else is going on there. */
export function mergeCountry(days, rows, when, situations) {
  for (const [id, s] of Object.entries(situations)) if (s.home) { const c = new RegExp(s.home); replace(days, rows, when, id, (r) => c.test(r.country)); }
  return days;
}
/** What the odds need from the last five years, measured back from the last known day. `past` holds the days before `past.to`; the state holds the rest. */
export function summary(st, past) {
  const end = Date.parse(st.dataTo), out = {};
  for (const id of Object.keys(past.days)) {
    const own = { ...past.days[id], ...st.days[id] }, all = { ...past.country[id], ...st.country?.[id] }, back = (k) => Math.round((end - Date.parse(k)) / DAY);
    const sum = (d, a, b) => Object.entries(d).reduce((n, [k, v]) => (back(k) >= a && back(k) < b ? n + v : n), 0);
    const blocks = Array(20).fill(0); for (const [k, v] of Object.entries(own)) { const i = Math.floor(back(k) / 90); if (i >= 0 && i < 20) blocks[i] += v; }
    out[id] = { d2: sum(own, 0, 730), d5: sum(own, 0, 1826), peak: Math.max(...blocks), years: +((end + DAY - Date.parse(past.first[id])) / DAY / 365).toFixed(2), near90: sum(all, 0, 90), near365: sum(all, 0, 365) };
  }
  return out;
}
export async function update(st, situations, now, get) {
  const page = await (await get(PAGE)).text(), names = [...new Set([...page.matchAll(/GEDEvent_v[\d_]+\.csv/g)].map((m) => m[0]))];
  // Long files first, so a newer single month lands on top.
  const todo = names.map((n) => ({ n, s: span(n) })).filter((x) => x.s && !st.files.includes(x.n)).sort((a, b) => a.s.from.localeCompare(b.s.from));
  if (!names.length) throw new Error('no data files listed on the UCDP page');
  for (const { n, s } of todo) {
    const r = await get(`${PAGE}candidateged/${n}`); if (!r.ok) throw new Error(`${n}: HTTP ${r.status}`);
    const rows = parseCsv(await r.text());
    if (rows.length < 500 || !('dyad_name' in rows[0])) throw new Error(`${n}: only ${rows.length} usable rows`);
    // A long file published after a month that is already in keeps the month up to its own end.
    merge(st.days, rows, s, situations); mergeOthers(st.others ??= {}, rows, s, situations); mergeCountry(st.country ??= {}, rows, s, situations); st.files.push(n); if (s.to > st.dataTo) st.dataTo = s.to;
  }
  return todo.length;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1], now = Date.now(), here = (f) => path.join(import.meta.dirname, f);
  const st = read(arg('state'), null) || { lastTry: 0, ...read(here('deaths.json')) };
  for (const k of ['others', 'country']) st[k] ??= read(here('deaths.json'))[k]; // a state saved before these were counted
  if (process.argv.includes('--force') || now - st.lastTry > 23 * 3600e3) {
    st.lastTry = now;
    try { console.log(`UCDP: ${await update(st, read(here('config.json')).situations, now, (u) => steadyFetch(u, { headers: { 'User-Agent': UA } }, { timeout: 40000 }))} new files, deaths known to ${st.dataTo}`); }
    catch (e) { st.lastTry = now - 20 * 3600e3; console.log(`::warning::UCDP failed, keeping the last figures: ${String(e.message || e).slice(0, 200)}`); }
    save(arg('state'), st);
  }
  // The state keeps every day, because the five-year sums need them. The published file keeps the last 14 months.
  const old = new Date(now - KEEP_DAYS * DAY).toISOString().slice(0, 10), trim = (o) => Object.fromEntries(Object.entries(o || {}).map(([id, d]) => [id, Object.fromEntries(Object.entries(d).filter(([k]) => k >= old))]));
  save(path.join(arg('out'), 'war-deaths.json'), { v: 1, generated: new Date(now).toISOString(), dataTo: st.dataTo, source: 'Uppsala Conflict Data Program, candidate events', url: PAGE, days: trim(st.days), others: trim(st.others), history: summary(st, read(here('history.json'))) });
}
