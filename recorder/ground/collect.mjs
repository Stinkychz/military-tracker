#!/usr/bin/env node
// Collects public figures on every country's ground forces: people, equipment, units with home bases, and troops abroad.
// Nobody reviews the result. Slow-moving data, so once a week is enough. Usage: node recorder/ground/collect.mjs --out <dir> [--part people,equipment,units,abroad]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import * as P from './parse.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out'), parts = arg('part', 'people,equipment,units,abroad').split(','), now = Date.now(), today = new Date(now).toISOString().slice(0, 10);
const WIKI = 'https://en.wikipedia.org/w/api.php', AGENT = `${UA}/1.0 (automated, open source; weekly)`, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const page = (t) => 'https://en.wikipedia.org/wiki/' + encodeURIComponent(t.replace(/ /g, '_')).replace(/%2C/g, ',');
const status = readJson(path.join(out, 'status.json'), { sources: {} });

async function get(url, as = 'json') {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(60000) });
      if (r.ok) return as === 'buffer' ? Buffer.from(await r.arrayBuffer()) : await r[as]();
      const e = new Error(`HTTP ${r.status}`); e.wait = +r.headers.get('retry-after') * 1000 || 0;
      if (r.status < 500 && r.status !== 429) e.final = true;
      throw e;
    } catch (e) { if (e.final || i >= 3) throw e; await wait(Math.max(e.wait || 0, 3000 * 2 ** i)); }
  }
}
// One request at a time, as Wikipedia asks of automated readers.
const wiki = async (q) => { const j = await get(`${WIKI}?${new URLSearchParams({ format: 'json', formatversion: 2, maxlag: 5, ...q })}`); if (j.error?.code === 'maxlag') { await wait(6000); return wiki(q); } if (j.error) throw new Error(j.error.info); return j; };
const html = async (title) => { const j = await wiki({ action: 'parse', page: title, prop: 'text|revid', redirects: 1 }); return { title: j.parse.title, html: j.parse.text, url: `https://en.wikipedia.org/w/index.php?oldid=${j.parse.revid}` }; };
async function members(cat, depth = 0, seen = new Set()) {
  if (seen.has(cat)) return []; seen.add(cat);
  const found = []; let more = {};
  do { const j = await wiki({ action: 'query', list: 'categorymembers', cmtitle: cat, cmlimit: 500, cmtype: 'page|subcat', ...more }); found.push(...j.query.categorymembers); more = j.continue; } while (more);
  const subs = depth ? found.filter((m) => m.ns === 14) : [], pages = found.filter((m) => m.ns === 0).map((m) => m.title);
  for (const s of subs) pages.push(...await members(s.title, depth - 1, seen));
  return pages;
}
async function source(name, read) {
  const s = (status.sources[name] ||= { lastOk: null, error: null });
  try { const r = await read(); Object.assign(s, { lastOk: new Date(now).toISOString(), error: null }); return r; }
  catch (e) { s.error = String(e.message || e).slice(0, 200); console.log(`::warning::ground source "${name}" failed: ${s.error}`); return null; }
}
const save = (name, data) => writeJson(path.join(out, name + '.json'), { v: 1, generated: new Date(now).toISOString(), reviewed: false, ...data });
const CC = { license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' };

let facts = null;
async function factbook() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-')), tar = path.join(dir, 'f.tgz'), by = {}, into = path.join(dir, 'x');
  fs.mkdirSync(into); fs.writeFileSync(tar, await get('https://codeload.github.com/factbook/factbook.json/tar.gz/refs/heads/master', 'buffer'));
  execFileSync('tar', ['-xzf', tar, '-C', into, '--strip-components=1']);
  for (const region of fs.readdirSync(into, { withFileTypes: true })) if (region.isDirectory()) for (const f of fs.readdirSync(path.join(into, region.name))) {
    if (!/^[a-z]{2}\.json$/.test(f)) continue;
    let r; try { r = P.factbook(JSON.parse(fs.readFileSync(path.join(into, region.name, f), 'utf8'))); } catch { continue; }
    const k = P.countryIn(r.name); if (k && P.COUNTRIES[k][5].some((n) => n.toLowerCase() === r.name.toLowerCase().replace(/^the /, '')) || k && !by[k]) by[k] = r;
  }
  if (Object.keys(by).length < 150) throw new Error(`only ${Object.keys(by).length} countries recognised`);
  return by;
}
const FACT_URL = 'https://github.com/factbook/factbook.json';

if (parts.includes('people') || parts.includes('abroad')) facts = await source('factbook', factbook);

if (parts.includes('people')) {
  const T = 'List of countries by number of military and paramilitary personnel';
  const table = await source('strength table', async () => { const p = await html(T), rows = P.strengthTable(p.html, now); if (Object.keys(rows).length < 120) throw new Error(`only ${Object.keys(rows).length} rows`); return { ...p, rows }; });
  const bank = await source('world bank', async () => { const [, rows] = await get('https://api.worldbank.org/v2/country/all/indicator/MS.MIL.TOTL.P1?format=json&per_page=20000&mrnev=1'); return Object.fromEntries(rows.filter((r) => P.BY3[r.countryiso3code]).map((r) => [P.BY3[r.countryiso3code], { n: r.value, year: +r.date }])); });
  if (table || facts) save('people', { note: 'Whole armed forces unless a line says army. Sources count differently, so each figure keeps its own source and year. World Bank figures include some paramilitary forces.',
    countries: Object.entries(P.COUNTRIES).map(([k, c]) => {
      const e = [], t = table?.rows[k], f = facts?.[k], b = bank?.[k];
      if (t) for (const kind of ['active', 'reserve', 'paramilitary']) if (t[kind] !== null) e.push({ kind, lo: t[kind], hi: t[kind], year: t.year, source: t.by === 'IISS Military Balance' ? 'IISS Military Balance, through Wikipedia' : 'Wikipedia', url: table.url, ...CC });
      if (f?.people) { e.push({ kind: 'active', lo: f.people.lo, hi: f.people.hi, year: f.people.year, said: f.people.said, source: 'CIA World Factbook, last edition', url: FACT_URL }); if (f.people.army) e.push({ kind: 'army', lo: f.people.army, hi: f.people.army, year: f.people.year, source: 'CIA World Factbook, last edition', url: FACT_URL }); }
      if (b) e.push({ kind: 'activeAndParamilitary', lo: b.n, hi: b.n, year: b.year, source: 'World Bank, from IISS', url: 'https://data.worldbank.org/indicator/MS.MIL.TOTL.P1', license: 'CC BY 4.0' });
      const act = e.filter((x) => x.kind === 'active' && x.hi > 0);
      return { country: k, name: c[0], active: act.length ? { lo: Math.min(...act.map((x) => x.lo)), hi: Math.max(...act.map((x) => x.hi)) } : null, noRegularForces: f?.none || false, forces: f?.forces || null, estimates: e };
    }) });
}

if (parts.includes('equipment')) await source('equipment lists', async () => {
  const titles = new Set([...await members('Category:Lists of armies (land forces) equipment', 2), ...await members('Category:Lists of military equipment', 1), ...await members('Category:Lists of currently active military equipment by country', 1).catch(() => [])]);
  for (const t of ['Lists of currently active military equipment by country', 'Lists of military equipment']) { try { const j = await wiki({ action: 'parse', page: t, prop: 'links', redirects: 1 }); for (const l of j.parse.links) if (l.ns === 0 && l.exists) titles.add(l.title); } catch (e) { console.log(`${t}: ${e.message}`); } }
  const lists = P.pickLists(titles), result = {};
  // Countries with no list of their own often have equipment tables in the article about their army.
  const armies = {}; try { const j = await wiki({ action: 'parse', page: 'List of armies by country', prop: 'links', redirects: 1 }); for (const l of j.parse.links) if (l.ns === 0 && l.exists && /army|ground|land forces|armed forces|defen[cs]e force|national guard/i.test(l.title) && !/^list|navy|air force/i.test(l.title)) { const k = P.countryIn(l.title); if (k) (armies[k] ||= []).push(l.title); } } catch (e) { console.log(`armies: ${e.message}`); }
  for (const k of Object.keys(P.COUNTRIES)) {
    const own = (lists[k] || []).slice(0, 3), via = [...(armies[k] || []).sort((a, b) => /army|ground|land/i.test(b) - /army|ground|land/i.test(a)).slice(0, 2), ...P.COUNTRIES[k][5].slice(0, 1).map((n) => `${n} Armed Forces`)];
    let best = null; const tried = [];
    for (const t of [...own, ...via]) {
      if (best && best.items.length >= 8 || best && !own.includes(t)) break;
      try { const p = await html(t), e = P.equipment(p.html, now); tried.push(`${p.title}: ${e.items.length}`); if (e.items.length > (best?.items.length || 0)) best = { title: p.title, url: p.url, ...e }; } catch (e) { tried.push(`${t}: ${e.message.slice(0, 60)}`); }
      await wait(200);
    }
    if (best) { result[k] = best; writeJson(path.join(out, 'equipment', k + '.json'), { v: 1, generated: new Date(now).toISOString(), reviewed: false, country: k, name: P.COUNTRIES[k][0], source: `Wikipedia, "${best.title}"`, url: best.url, ...CC, note: 'n null means the source gives no number. stored is held in storage and not counted in n. year is the edition or date of the footnote behind the number.', totals: P.totals(best.items), items: best.items }); }
    console.log(`equipment ${k} ${tried.join(' | ')}`);
  }
  if (Object.keys(result).length < 90) throw new Error(`only ${Object.keys(result).length} countries had a readable list`);
  // A second, separate count of tanks to compare with.
  let tanks = {}; try { const p = await html('List of main battle tanks by country'); tanks = P.tankTable(p.html); console.log(`tank table: ${Object.keys(tanks).length} countries`); } catch (e) { console.log(`::warning::tank table: ${e.message}`); }
  save('equipment', { ...CC, note: 'Totals per country and category. A total with unknown types is a minimum, because the source gives no number for them.', categories: P.CATEGORIES,
    countries: Object.fromEntries(Object.keys(P.COUNTRIES).map((k) => [k, result[k] ? { url: result[k].url, totals: P.totals(result[k].items), ...(tanks[k] ? { tanksSecondSource: tanks[k] } : {}) } : tanks[k] ? { url: page('List of main battle tanks by country'), totals: {}, tanksSecondSource: tanks[k] } : null])) });
});

if (parts.includes('units')) await source('units', async () => {
  const units = [], left = {}; let more = {}, read = 0;
  do {
    const j = await wiki({ action: 'query', generator: 'embeddedin', geititle: 'Template:Infobox military unit', geinamespace: 0, geilimit: 50, prop: 'revisions', rvprop: 'content', rvslots: 'main', rvsection: 0, ...more });
    for (const p of j.query?.pages || []) { const src = p.revisions?.[0]?.slots?.main?.content; if (!src) continue; read++; const box = P.infobox(src), u = box ? P.unit(p.title, box) : { out: 'no-box' }; if (u.out) left[u.out] = (left[u.out] || 0) + 1; else units.push(u); }
    more = j.continue; if (read % 5000 < 50) console.log(`units: ${read} read, ${units.length} kept`);
  } while (more);
  if (units.length < 1000) throw new Error(`only ${units.length} units`);
  const want = [...new Set(units.filter((u) => !u.coord).flatMap((u) => u.links))], at = {};
  for (let i = 0; i < want.length; i += 50) {
    const batch = want.slice(i, i + 50), { query = {} } = await wiki({ action: 'query', prop: 'coordinates', coprop: 'type|country', colimit: 500, redirects: 1, titles: batch.join('|') });
    const to = Object.fromEntries([...(query.normalized || []), ...(query.redirects || [])].map((x) => [x.from, x.to])), c = Object.fromEntries((query.pages || []).map((p) => [p.title, p.coordinates?.[0]]));
    for (const t of batch) { let k = t; for (let n = 0; n < 4 && to[k]; n++) k = to[k]; if (c[k]) at[t] = c[k]; }
  }
  for (const u of units) P.place(u, at);
  save('units', { source: 'Wikipedia contributors', url: 'https://en.wikipedia.org/wiki/Category:Military_units_and_formations', ...CC, note: 'Units whose own article says they still exist, with their home base. A home base is not where the unit is now.', read, leftOut: left, units: units.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name)) });
});

if (parts.includes('abroad')) {
  const un = await source('un peacekeeping', async () => {
    const j = await get('https://data.humdata.org/api/3/action/package_search?q=uniformed+personnel&fq=organization:unpeacesecurity&rows=20');
    const all = j.result.results.flatMap((p) => p.resources.map((r) => ({ set: p.title, page: `https://data.humdata.org/dataset/${p.name}`, licence: p.license_title, name: r.name, url: r.url, format: r.format, modified: r.last_modified })));
    for (const r of all) console.log(`un file: ${r.set} | ${r.name} | ${r.format} | ${r.modified} | ${r.licence} | ${r.url}`);
    let best = null;
    for (const r of all.filter((x) => /csv/i.test(x.format) && !/fatal/i.test(x.name + x.set))) {
      const rows = P.csv(await get(r.url, 'text')); console.log(`un columns: ${r.name}: ${Object.keys(rows[0] || {}).join(',')} (${rows.length})`); if (rows[0]) console.log(JSON.stringify(rows.at(-1)));
      const x = P.peacekeepers(rows); if (x && (!best || x.asOf > best.asOf)) best = { ...x, page: r.page, licence: r.licence };
    }
    if (!best) throw new Error('no file with country, mission and month'); return best;
  });
  const rows = [];
  if (un) rows.push(...un.rows.map((r) => ({ ...r, asOf: un.asOf, source: 'UN Peace and Security Data Hub', url: un.page, license: un.licence })));
  if (facts) for (const [k, f] of Object.entries(facts)) for (const d of f.abroad) {
    if (un && /UN[A-Z]{2,}|MINU|MONUSCO/.test(d.mission || '')) continue; // the UN's own newer count is used
    rows.push({ country: k, where: d.where, mission: d.mission, n: d.n, asOf: d.year ? String(d.year) : null, source: 'CIA World Factbook, last edition', url: FACT_URL });
  }
  if (rows.length) save('abroad', { note: 'Troops that a public source says one country has in another. Shown for the whole host country, not a position. Not a complete list of forces abroad.',
    deployments: rows.map((r) => { const c = P.COUNTRIES[r.where]; return { ...r, lat: c?.[2] ?? null, lon: c?.[3] ?? null, radiusKm: c?.[4] ?? null }; }) });
}

writeJson(path.join(out, 'status.json'), { generated: new Date(now).toISOString(), sources: status.sources });
const cover = P.coverage({ people: readJson(path.join(out, 'people.json'), null), equipment: readJson(path.join(out, 'equipment.json'), null), units: readJson(path.join(out, 'units.json'), null), abroad: readJson(path.join(out, 'abroad.json'), null) });
save('coverage', cover);
console.log('coverage', JSON.stringify(cover.world));
if (!Object.values(status.sources).some((s) => s.lastOk === new Date(now).toISOString())) process.exitCode = 1;
