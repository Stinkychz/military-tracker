#!/usr/bin/env node
// Published fleet counts for every country's military aircraft, from the "in service" tables in Wikipedia's articles. Read once a week.
// Writes <out>/roster/fleets.json. Usage: node recorder/roster/fleets.mjs --state <file> --out <dir> [--force]
import fs from 'node:fs';
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { fleetRows } from './wikitable.mjs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const stateFile = arg('state'), file = path.join(arg('out'), 'roster', 'fleets.json'), force = process.argv.includes('--force');
const now = Date.now(), st = readJson(stateFile, { last: 0, tried: 0 });
if (!force && (now - st.last < 7 * 86400e3 || now - st.tried < 6 * 3600e3)) process.exit(0);
writeJson(stateFile, { ...st, tried: now });

const ALIAS = { 'united states of america': 'US', 'uk': 'GB', 'russian federation': 'RU', 'republic of china': 'TW', 'taiwan': 'TW', "people's republic of china": 'CN', 'china': 'CN', 'south korea': 'KR', 'north korea': 'KP',
  'czech republic': 'CZ', 'turkey': 'TR', 'türkiye': 'TR', 'ivory coast': 'CI', "côte d'ivoire": 'CI', 'democratic republic of the congo': 'CD', 'republic of the congo': 'CG', 'eswatini': 'SZ', 'swaziland': 'SZ', 'north macedonia': 'MK',
  'the gambia': 'GM', 'cape verde': 'CV', 'east timor': 'TL', 'myanmar': 'MM', 'burma': 'MM', 'vatican city': 'VA', 'the bahamas': 'BS', 'usa': 'US', 'republic of ireland': 'IE', 'laos': 'LA', 'vietnam': 'VN', 'syria': 'SY', 'brunei': 'BN', 'moldova': 'MD' };
const byName = { ...Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(new URL('../us/countries.json', import.meta.url)))).map(([k, v]) => [v[0].toLowerCase(), k])), ...ALIAS };
const isoOf = (s) => byName[s.trim().toLowerCase()] || (/^[A-Z]{2}$/.test(s.trim()) ? s.trim() : '');

async function api(params) {
  const u = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: 2, action: 'query', maxlag: 5, ...params });
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json(); if (j.error) throw new Error(j.error.code); return j;
    } catch (e) { if (i === 3) throw e; await new Promise((s) => setTimeout(s, i * 3000)); }
  }
}
/** Text and last-edit time of each title, following redirects. */
async function pages(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 25) {
    const batch = titles.slice(i, i + 25);
    let cont = {}; const to = {}, got = {};
    do {
      const j = await api({ prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', redirects: 1, titles: batch.join('|'), ...cont });
      for (const x of [...(j.query.normalized || []), ...(j.query.redirects || [])]) to[x.from] = x.to;
      for (const p of j.query.pages) if (p.revisions) got[p.title] = { title: p.title, text: p.revisions[0].slots.main.content, edited: p.revisions[0].timestamp };
      cont = j.continue || null;
    } while (cont);
    for (const t of batch) { let k = t; for (let h = 0; h < 4 && to[k]; h++) k = to[k]; if (got[k]) out[t] = got[k]; }
  }
  return out;
}

const index = (await pages(['List of air forces']))['List of air forces'];
const found = {}; // country -> article titles
let country = '';
for (const line of index.text.split('\n')) {
  const f = line.match(/\{\{\s*(?:flag(?:country|icon|deco|u)?|flagicon image|air force|flagcountry)\s*\|\s*([^|}]+)/i);
  if (f && isoOf(f[1])) country = isoOf(f[1]);
  if (/^=+/.test(line)) country = isoOf(line.replace(/[=\[\]]/g, '')) || country;
  for (const m of line.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) if (country && /air|aviation|naval|navy|coast guard|army|flying|defen[cs]e/i.test(m[1]) && !/^(file|image|category|list of)/i.test(m[1])) (found[country] ||= new Set()).add(m[1].trim());
}
if (process.argv.includes('--show')) console.log(index.text.slice(0, 2500), '\n...\n', index.text.slice(20000, 21500), '\nCOUNTRIES', Object.keys(found).length, JSON.stringify(Object.fromEntries(Object.entries(found).map(([k, v]) => [k, [...v]]))).slice(0, 5000));
const lists = (await api({ list: 'search', srsearch: 'intitle:"military aircraft" intitle:"list of"', srlimit: 200, srnamespace: 0 })).query.search.map((x) => x.title);
console.log('LISTS', lists.join(' ; '));
const all = [...new Set([...Object.values(found).flatMap((s) => [...s]), ...lists.filter((t) => /active|current/i.test(t))])];
const text = await pages(all);
const res = {};
for (const t of all) { const p = text[t]; if (!p) continue; const r = fleetRows(p.text); res[t] = { n: r.length, sum: r.reduce((s, x) => s + (x.count || 0), 0), no: r.filter((x) => x.count === null).length, eg: r.slice(0, 2), tables: (p.text.match(/^\s*\{\|/gm) || []).length }; }
console.log('PAGES', all.length, 'read', Object.keys(text).length, 'with rows', Object.values(res).filter((x) => x.n).length);
for (const [t, r] of Object.entries(res)) console.log(`${t}: rows ${r.n}, sum ${r.sum}, no count ${r.no}, tables ${r.tables}`);
console.log(JSON.stringify(Object.entries(res).slice(0, 6), null, 1));
writeJson(file, { v: 1, generated: Math.floor(now / 1000) });
