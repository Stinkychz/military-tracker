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
export function merge(days, rows, { from, to }, situations) {
  for (const [id, s] of Object.entries(situations)) {
    if (!s.dyads) continue; // tensions and buildups are followed too, to score their odds later
    const d = days[id] ??= {}, rx = new RegExp(s.dyads);
    for (const k of Object.keys(d)) if (k >= from && k <= to) delete d[k];
    for (const r of rows) {
      const k = r.date_end?.slice(0, 10);
      if (r.type_of_violence === '1' && k >= from && k <= to && rx.test(r.dyad_name) && +r.best > 0) d[k] = (d[k] || 0) + +r.best;
    }
  }
  return days;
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
    merge(st.days, rows, s, situations); st.files.push(n); if (s.to > st.dataTo) st.dataTo = s.to;
  }
  const old = new Date(now - KEEP_DAYS * DAY).toISOString().slice(0, 10);
  for (const d of Object.values(st.days)) for (const k of Object.keys(d)) if (k < old) delete d[k];
  return todo.length;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1], now = Date.now(), here = (f) => path.join(import.meta.dirname, f);
  const st = read(arg('state'), null) || { lastTry: 0, ...read(here('deaths.json')) };
  if (process.argv.includes('--force') || now - st.lastTry > 23 * 3600e3) {
    st.lastTry = now;
    try { console.log(`UCDP: ${await update(st, read(here('config.json')).situations, now, (u) => steadyFetch(u, { headers: { 'User-Agent': UA } }, { timeout: 40000 }))} new files, deaths known to ${st.dataTo}`); }
    catch (e) { st.lastTry = now - 20 * 3600e3; console.log(`::warning::UCDP failed, keeping the last figures: ${String(e.message || e).slice(0, 200)}`); }
    save(arg('state'), st);
  }
  save(path.join(arg('out'), 'war-deaths.json'), { v: 1, generated: new Date(now).toISOString(), dataTo: st.dataTo, source: 'Uppsala Conflict Data Program, candidate events', url: PAGE, days: st.days });
}
