#!/usr/bin/env node
// The roster of military aircraft: published fleet counts for each country, and every airframe that public lists know, with where it was last heard.
// Usage: node recorder/roster/build.mjs --out <dir> [--tracks <dir>]... Files are described in the README.
import fs from 'node:fs';
import path from 'node:path';
import { countryOf } from '../lib/country.mjs';
import { addPoints, newLastKnown } from '../lib/lastknown.mjs';
import { looksLanded } from '../lib/signals.mjs';
import { listDays, readJson, writeJson } from '../lib/store.mjs';
import { LISTS, loadLists } from './airframes.mjs';
import { readCountry, settle, total } from './fleets.mjs';
import { articles } from './wiki.mjs';

/** Folds recorded days into the newest place of each aircraft. Days already read are skipped, except the last, which may have grown. */
export function heard(dirs, state) {
  const all = newLastKnown(), done = new Set(state.days || []), read = new Set();
  for (const dir of dirs) for (const d of listDays(dir)) {
    const key = `${path.basename(dir)}/${d}`;
    if (done.has(key)) continue;
    read.add(key);
    for (let h = 0; h < 24; h++) for (const [id, a] of Object.entries(readJson(path.join(dir, 'tracks', d, String(h).padStart(2, '0') + '.json'), null)?.assets || {})) if (id.startsWith('ac-')) {
      if (!all.has(id)) all.set(id, []);
      all.get(id).push({ a, pts: a.p });
    }
  }
  const last = { ...(state.last || {}) };
  for (const [id, parts] of all) {
    // Two folders can hold the same day, so put everything in time order first.
    const one = newLastKnown();
    parts.sort((x, y) => (x.pts[0]?.[0] || 0) - (y.pts[0]?.[0] || 0));
    for (const { a, pts } of parts) addPoints(one, id, a, pts);
    const { last: p, meta } = one.get(id);
    const hex = id.slice(3);
    if (p && p[0] > (last[hex]?.p[0] || 0)) last[hex] = { p: p.slice(0, 3), landed: !!looksLanded({ alt: p[3], kt: p[4], flag: p[6] || '' }, null), reg: meta.reg || '', type: meta.type || '', op: meta.op || '' };
  }
  const today = [...read].map((k) => k.split('/')[1]).sort().at(-1);
  return { last, days: [...done, ...read].filter((k) => k.split('/')[1] !== today).sort() };
}

/** Every airframe on a list or heard flying, by country. */
export function units(lists, last, now) {
  const by = {};
  for (const hex of new Set([...Object.keys(lists), ...Object.keys(last)])) {
    const l = lists[hex], h = last[hex], c = countryOf(hex) || '--';
    (by[c] ||= []).push({
      id: 'ac-' + hex, name: l?.reg || h?.reg || '', type: l?.type || '', class: l?.code || h?.type || '', operator: l?.op || h?.op || '',
      // The lists don't say which airframes have retired, so only one that was heard is called active.
      status: h ? 'active' : 'unknown', source: l ? l.from : 'heard',
      last: h ? { t: h.p[0], lat: h.p[1], lon: h.p[2], how: 'signal', source: 'adsb.lol', landed: h.landed } : null,
    });
  }
  for (const l of Object.values(by)) l.sort((a, b) => (b.last?.t || 0) - (a.last?.t || 0) || a.class.localeCompare(b.class) || a.name.localeCompare(b.name));
  return by;
}

export function coverage(fleets, by) {
  return [...new Set([...Object.keys(fleets), ...Object.keys(by)])].filter((c) => c !== '--').sort().map((country) => {
    const rows = fleets[country]?.rows || [], u = by[country] || [], basis = rows.map((r) => r.basis).filter(Boolean);
    const counted = rows.some((r) => r.count !== null);
    return { country, published: counted ? total(rows) : null, drones: counted ? total(rows, false) : null, uncounted: rows.filter((r) => r.count === null).length, basis: basis.length ? [Math.min(...basis), Math.max(...basis)] : null, listed: u.length, located: u.filter((x) => x.last).length };
  });
}

async function main() {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
  const out = arg('out'), dirs = process.argv.flatMap((a, i) => (a === '--tracks' ? [process.argv[i + 1]] : []));
  const now = Math.floor(Date.now() / 1000), stateFile = path.join(out, 'state.json'), st = readJson(stateFile, { pending: {}, countries: {}, lists: null, last: {}, days: [] });
  const sourceMap = JSON.parse(fs.readFileSync(new URL('./articles.json', import.meta.url), 'utf8'));
  let failed = 0;
  try {
    const pages = await articles(Object.values(sourceMap).flatMap((l) => l.map((x) => x[0])));
    for (const [c, list] of Object.entries(sourceMap)) {
      const next = readCountry(list, pages, new Date(now * 1000).getUTCFullYear());
      const { use, pending } = settle(st.countries[c], next, st.pending[c], now);
      st.countries[c] = use;
      if (pending) { st.pending[c] = pending; console.log(`::warning::${c}: fleet total went from ${total(use.rows)} to ${pending.total}${next.missing.length ? `, article missing: ${next.missing.join(', ')}` : ''}; keeping the last good figures for now`); } else delete st.pending[c];
    }
    st.read = now;
  } catch (e) { failed++; console.log(`::warning::Fleet counts not updated: ${e.message}`); }
  try { st.lists = await loadLists(); st.listed = now; } catch (e) { failed++; console.log(`::warning::Aircraft lists not updated: ${e.message}`); }
  if (!st.lists || !Object.keys(st.countries).length) throw new Error('nothing to build a roster from yet');
  Object.assign(st, heard(dirs, st));

  const by = units(st.lists, st.last, now), cover = coverage(st.countries, by);
  const sum = (k) => cover.reduce((s, c) => s + (c[k] || 0), 0);
  const totals = { published: sum('published'), drones: sum('drones'), listed: Object.values(by).flat().length, located: Object.values(by).flat().filter((u) => u.last).length, countries: cover.filter((c) => c.published !== null).length };
  const sources = [...Object.entries(LISTS).map(([id, { name, url, licence }]) => ({ id, name, url, licence })),
    { id: 'heard', name: 'adsb.lol', url: 'https://www.adsb.lol/', licence: 'Open Database License 1.0' },
    { id: 'fleets', name: 'Wikipedia contributors, the articles linked for each country', url: 'https://en.wikipedia.org/', licence: 'CC BY-SA 4.0' }];
  const fleets = Object.entries(st.countries).map(([country, f]) => ({ country, sources: f.sources, rows: f.rows, held: !!st.pending[country] }));
  fs.rmSync(path.join(out, 'aircraft'), { recursive: true, force: true });
  for (const [c, list] of Object.entries(by)) writeJson(path.join(out, 'aircraft', (c === '--' ? 'unknown' : c) + '.json'), { v: 1, generated: now, country: c === '--' ? '' : c, units: list });
  writeJson(path.join(out, 'aircraft.json'), { v: 1, generated: now, fleetsRead: st.read || null, listsRead: st.listed || null, sources, totals, coverage: cover });
  writeJson(path.join(out, 'fleets.json'), { v: 1, generated: st.read || now, licence: 'CC BY-SA 4.0', fleets });
  writeJson(stateFile, st);
  console.log(JSON.stringify(totals));
  if (failed === 2) process.exitCode = 1;
}
if (import.meta.url === 'file://' + path.resolve(process.argv[1] || '')) await main();
