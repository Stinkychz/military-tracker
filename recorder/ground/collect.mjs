#!/usr/bin/env node
// Collects public figures on every country's ground forces: people, equipment, units with home bases, and troops abroad.
// Nobody reviews the result. Slow-moving data, so once a week is enough. Usage: node recorder/ground/collect.mjs --out <dir> [--part people,equipment,units,abroad]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { MISSIONS } from '../peacekeepers/missions.mjs';
import * as P from './parse.mjs';
import * as R from './rosters.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out'), parts = arg('part', 'people,equipment,units,abroad').split(','), now = Date.now(), today = new Date(now).toISOString().slice(0, 10);
const PACE = +arg('pace', 600), WIKI = 'https://en.wikipedia.org/w/api.php', // Wikipedia asks automated readers for a contact and allows them 200 requests a minute instead of 10. Hayden agreed to give it this address; no other site gets it.
  WIKI_AGENT = 'military-tracker/1.0 (https://github.com/stinkychz/military-tracker)', wait = (ms) => new Promise((r) => setTimeout(r, ms));
const page = (t) => 'https://en.wikipedia.org/wiki/' + encodeURIComponent(t.replace(/ /g, '_')).replace(/%2C/g, ',');
const status = readJson(path.join(out, 'status.json'), { sources: {} });

async function get(url, as = 'json') {
  for (let i = 0, asked = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': /^https:\/\/\w+\.wikipedia\.org\//.test(url) ? WIKI_AGENT : UA }, signal: AbortSignal.timeout(60000) });
      if (r.ok) return as === 'buffer' ? Buffer.from(await r.arrayBuffer()) : await r[as]();
      const e = new Error(`HTTP ${r.status}`); e.wait = +r.headers.get('retry-after') * 1000 || 0;
      if (r.status === 429 && asked++ < 12) i--; // told to slow down: wait as long as asked, it doesn't count as a failure
      if (r.status < 500 && r.status !== 429) e.final = true;
      throw e;
    } catch (e) { if (e.final || i >= 3) throw e; await wait(Math.max(e.wait ? e.wait + 1000 : 0, 3000 * 2 ** Math.max(0, i))); }
  }
}
// One request at a time, spaced out to stay well under the limit.
let last = 0;
const wiki = async ({ lang = 'en', ...q }, tries = 0) => { await wait(Math.max(0, last + PACE - Date.now())); last = Date.now(); const j = await get(`${WIKI.replace('//en.', `//${lang}.`)}?${new URLSearchParams({ format: 'json', formatversion: 2, maxlag: 5, ...q })}`); if (/maxlag|too-busy|ratelimited|readonly/.test(j.error?.code || '') && tries < 10) { await wait(Math.min(60000, 6000 * (tries + 1))); return wiki({ lang, ...q }, tries + 1); } if (j.error) throw new Error(j.error.info); return j; };
/** Article sources by the title asked for: {title: {title, src, url}}. Missing pages are left out. */
async function sources(titles, lang = 'en') {
  const out = {};
  for (let i = 0; i < titles.length; i += 20) {
    const batch = titles.slice(i, i + 20), to = {}, got = {}; let more = {};
    do {
      const j = await wiki({ lang, action: 'query', prop: 'revisions', rvprop: 'content|ids', rvslots: 'main', redirects: 1, titles: batch.join('|'), ...more });
      for (const x of [...(j.query?.normalized || []), ...(j.query?.redirects || [])]) to[x.from] = x.to;
      for (const p of j.query?.pages || []) { const v = p.revisions?.[0]; if (v) got[p.title] = { title: p.title, src: v.slots.main.content, url: `https://${lang}.wikipedia.org/w/index.php?oldid=${v.revid}` }; }
      more = j.continue;
    } while (more);
    for (const t of batch) { let k = t; for (let n = 0; n < 4 && to[k]; n++) k = to[k]; if (got[k]) out[t] = got[k]; }
  }
  return out;
}
async function linksOn(title) { const out = []; let more = {}; do { const j = await wiki({ action: 'query', prop: 'links', titles: title, plnamespace: 0, pllimit: 500, redirects: 1, ...more }); out.push(...(j.query?.pages?.[0]?.links || []).map((l) => l.title)); more = j.continue; } while (more); return out; }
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
// What a reader must know before using a country's list.
const CAVEAT = { AF: 'This is the army that fell in August 2021. How much of it the Taliban hold now is not known.', SY: 'The army of the former government dissolved in December 2024. Few numbers exist for the new one.' };
const OFFICIAL = readJson(new URL('./official.json', import.meta.url), {}); // government totals, entered by hand
// Countries the usual lists leave out: read from the article about their armed forces, or entered by hand where even that has no number.
const BOXES = { LY: 'Libyan Armed Forces', SY: 'Syrian Arab Army' }, BY_HAND = readJson(new URL('./strength.json', import.meta.url), {});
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
  const table = await source('strength table', async () => { const p = (await sources([T]))[T], rows = P.strengthTable(p.src); if (Object.keys(rows).length < 120) throw new Error(`only ${Object.keys(rows).length} rows`); return { url: p.url, rows }; });
  const bank = await source('world bank', async () => { const [, rows] = await get('https://api.worldbank.org/v2/country/all/indicator/MS.MIL.TOTL.P1?format=json&per_page=20000&mrnev=1'); return Object.fromEntries(rows.filter((r) => P.BY3[r.countryiso3code]).map((r) => [P.BY3[r.countryiso3code], { n: r.value, year: +r.date }])); });
  const boxes = await source('armed forces articles', async () => { const got = await sources(Object.values(BOXES)), out = {}; for (const [k, t] of Object.entries(BOXES)) { const p = got[t], x = p ? P.parts(p.src) : []; if (x.length) out[k] = { url: p.url, parts: x }; } if (!Object.keys(out).length) throw new Error('no numbers read'); return out; });
  if (table || facts) save('people', { note: 'Whole armed forces unless a line says army. Sources count differently, so each figure keeps its own source and year. World Bank figures include some paramilitary forces.',
    countries: Object.entries(P.COUNTRIES).map(([k, c]) => {
      const e = [], t = table?.rows[k], f = facts?.[k], b = bank?.[k];
      if (t) for (const kind of ['active', 'reserve', 'paramilitary']) if (t[kind]) e.push({ kind, lo: t[kind], hi: t[kind], year: t.year, source: t.by === 'IISS Military Balance' ? 'IISS Military Balance, through Wikipedia' : 'Wikipedia', url: table.url, ...CC });
      if (f?.people) { e.push({ kind: 'active', lo: f.people.lo, hi: f.people.hi, year: f.people.year, said: f.people.said, source: 'CIA World Factbook, last edition', url: FACT_URL }); if (f.people.army) e.push({ kind: 'army', lo: f.people.army.lo, hi: f.people.army.hi, year: f.people.year, source: 'CIA World Factbook, last edition', url: FACT_URL }); }
      if (b?.n) e.push({ kind: 'activeAndParamilitary', lo: b.n, hi: b.n, year: b.year, source: 'World Bank, from IISS', url: 'https://data.worldbank.org/indicator/MS.MIL.TOTL.P1', license: 'CC BY 4.0' });
      const o = OFFICIAL[k]; if (o?.army) e.push({ kind: 'army', lo: o.army, hi: o.army, year: +o.asOf.slice(0, 4), source: o.source, url: o.url });
      const some = boxes?.[k] ? boxes[k].parts.map((x) => ({ ...x, source: 'Wikipedia', url: boxes[k].url, ...CC })) : BY_HAND[k]?.parts;
      if (some && !e.some((x) => x.kind === 'active' && x.hi > 0)) {
        if (some.length > 1) for (const x of some) e.push({ kind: 'part', ...x });
        e.push({ ...some[0], kind: 'active', who: some.map((x) => x.who).filter(Boolean).join(' + ') || null, lo: some.reduce((n, x) => n + x.lo, 0), hi: some.reduce((n, x) => n + x.hi, 0), rough: true });
      }
      const act = e.filter((x) => x.kind === 'active' && x.hi > 0);
      return { country: k, name: c[0], active: act.length ? { lo: Math.min(...act.map((x) => x.lo)), hi: Math.max(...act.map((x) => x.hi)) } : null, noRegularForces: f?.none || P.NO_FORCES.has(k), forces: f?.forces || null, estimates: e };
    }) });
}

if (parts.includes('equipment')) await source('equipment lists', async () => {
  const titles = new Set([...await members('Category:Lists of armies (land forces) equipment', 2), ...await members('Category:Lists of military equipment', 1), ...await members('Category:Lists of currently active military equipment by country', 1).catch(() => [])]);
  for (const t of ['Lists of currently active military equipment by country', 'Lists of military equipment']) for (const l of await linksOn(t)) titles.add(l);
  const lists = P.pickLists(titles), result = {}, armies = {};
  // Countries with no list of their own often have equipment tables in the article about their army.
  for (const t of await linksOn('List of armies by country')) if (/army|ground|land forces|armed forces|defen[cs]e force|national guard/i.test(t) && !/^list|navy|air force/i.test(t)) { const k = P.countryIn(t); if (k) (armies[k] ||= []).push(t); }
  const plan = Object.fromEntries(Object.keys(P.COUNTRIES).map((k) => [k, { own: (lists[k] || []).slice(0, 4), via: [...(armies[k] || []).sort((a, b) => /army|ground|land/i.test(b) - /army|ground|land/i.test(a)).slice(0, 2), `${P.COUNTRIES[k][5][0]} Armed Forces`] }]));
  const texts = await sources([...new Set([...Object.values(plan).flatMap((x) => [...x.own, ...x.via]), 'List of main battle tanks by country'])]);
  for (const [k, { own, via }] of Object.entries(plan)) {
    let best = null; const tried = [];
    for (const t of [...own, ...via]) {
      if (best && best.items.length >= 8 || best && !own.includes(t)) break;
      if (!texts[t]) continue;
      const e = P.equipment(texts[t].src, now); tried.push(`${texts[t].title}: ${e.items.length}`);
      if (e.items.length > (best?.items.length || 0)) best = { title: texts[t].title, url: texts[t].url, ...e };
    }
    if (best) { result[k] = best; writeJson(path.join(out, 'equipment', k + '.json'), { v: 1, generated: new Date(now).toISOString(), reviewed: false, country: k, name: P.COUNTRIES[k][0], source: `Wikipedia, "${best.title}"`, url: best.url, ...CC, ...(CAVEAT[k] ? { caveat: CAVEAT[k] } : {}), note: 'n null means the source gives no number. stored is held in storage and not counted in n. year is the edition or date of the footnote behind the number.', totals: P.totals(best.items), items: best.items }); }
    console.log(`equipment ${k} ${tried.join(' | ')}`);
  }
  if (Object.keys(result).length < 90) throw new Error(`only ${Object.keys(result).length} countries had a readable list`);
  // A second, separate count of tanks to compare with.
  const mbt = texts['List of main battle tanks by country'], tanks = mbt ? P.tankTable(mbt.src) : {}; console.log(`tank table: ${Object.keys(tanks).length} countries`);
  save('equipment', { ...CC, note: 'Totals per country and category. A total with unknown types is a minimum, because the source gives no number for them.', categories: P.CATEGORIES,
    countries: Object.fromEntries(Object.keys(P.COUNTRIES).map((k) => [k, result[k] ? { url: result[k].url, ...(CAVEAT[k] ? { caveat: CAVEAT[k] } : {}), totals: P.totals(result[k].items), ...(tanks[k] ? { tanksSecondSource: tanks[k] } : {}), ...(OFFICIAL[k] ? { official: OFFICIAL[k] } : {}) } : tanks[k] ? { url: page('List of main battle tanks by country'), totals: {}, tanksSecondSource: tanks[k] } : null])) });
});

if (parts.includes('units')) await source('units', async () => {
  const units = [], left = {}, seen = new Set(); let read = 0;
  // A search gives its first 10,000 results only, so it is read from both ends in case there are more.
  for (const sort of ['create_timestamp_asc', 'create_timestamp_desc']) { let more = {}; do {
    // Only articles whose source has the word "present": the rest are units that no longer exist.
    const j = await wiki({ action: 'query', generator: 'search', gsrsearch: 'hastemplate:"Infobox military unit" insource:present', gsrnamespace: 0, gsrlimit: 50, gsrsort: sort, prop: 'revisions', rvprop: 'content', rvslots: 'main', rvsection: 0, ...more });
    for (const p of j.query?.pages || []) { const src = p.revisions?.[0]?.slots?.main?.content; if (!src || seen.has(p.title)) continue; seen.add(p.title); read++; const box = P.infobox(src), u = box ? P.unit(p.title, box) : { out: 'no-box' }; if (u.out) left[u.out] = (left[u.out] || 0) + 1; else units.push(u); }
    more = j.continue; if (read % 2000 < 50) console.log(`units: ${read} read, ${units.length} kept`);
  } while (more); if (read < 9990) break; }
  if (units.length < 1000) throw new Error(`only ${units.length} units`);
  // Lists inside articles name many units that have no article of their own.
  const listed = [], lists = {};
  for (const lang of ['en', 'zh', 'ko']) {
    const mine = R.ROSTERS.filter((r) => r.lang === lang), src = await sources(mine.map((r) => r.page), lang);
    for (const r of mine) { const got = src[r.page] ? R.roster(src[r.page].src, r, src[r.page].url) : []; lists[r.page] = got.length; if (!got.length) console.log(`::warning::no units read from "${r.page}"`); listed.push(...got); }
  }
  // Chinese brigades have their garrison in their own article.
  const own = listed.filter((u) => u.lang === 'zh' && u.own), pages = await sources([...new Set(own.map((u) => u.own))], 'zh');
  for (const u of own) if (pages[u.own]) { u.links = R.ownHome(pages[u.own].src); u.url = pages[u.own].url; }
  const joined = R.merge(units, listed); units.splice(0, units.length, ...joined.units); if (joined.replaced) left.replaced = joined.replaced;
  const at = {}, english = {};
  async function locate(titles, lang) {
    const want = [...new Set(titles)].filter((t) => t && !/[|#<>[\]{}\n]/.test(t)), tag = lang === 'en' ? '' : lang + ':';
    for (let i = 0; i < want.length; i += 50) {
      const batch = want.slice(i, i + 50), { query = {} } = await wiki({ lang, action: 'query', prop: lang === 'en' ? 'coordinates' : 'coordinates|langlinks', coprop: 'type|country', colimit: 500, ...(tag ? { lllang: 'en', lllimit: 500 } : {}), redirects: 1, titles: batch.join('|') });
      const to = Object.fromEntries([...(query.normalized || []), ...(query.redirects || [])].map((x) => [x.from, x.to])), c = Object.fromEntries((query.pages || []).map((p) => [p.title, p]));
      for (const t of batch) { let k = t; for (let n = 0; n < 4 && to[k]; n++) k = to[k]; if (c[k]?.coordinates?.[0]) at[tag + t] = c[k].coordinates[0]; const e = c[k]?.langlinks?.[0]?.title; if (e) english[tag + t] = e; }
    }
  }
  const foreign = (u, links, lang) => (lang && lang !== 'en' ? links.map((l) => `${lang}:${l}`) : links);
  for (const u of units) if (u.basis === 'list') u.links = foreign(u, u.links, u.lang); else if (u.more?.length) u.links = [...u.links, ...foreign(u, u.more, u.moreLang)];
  for (const lang of ['zh', 'ko']) await locate(units.flatMap((u) => u.links).filter((l) => l.startsWith(lang + ':')).map((l) => l.slice(3)), lang);
  await locate(units.filter((u) => !u.coord).flatMap((u) => [...u.links, ...u.guess]).filter((l) => !/^(zh|ko):/.test(l)), 'en');
  for (const u of units) if (u.country === 'CN') u.links = u.links.filter((l) => !at[l]?.country || at[l].country === 'CN'); // not the base in Djibouti
  for (const u of units) { // places named in Chinese or Korean are shown, and judged, by their English names
    const names = u.links.filter((l) => /^(zh|ko):/.test(l)).map((l) => english[l]).filter(Boolean);
    for (const l of u.links) if (english[l] && at[l]) at[english[l]] ||= at[l];
    u.links = u.links.map((l) => english[l] || l); if (names.length && (!u.home || /[^\x00-\u024f]/.test(u.home))) u.home = names.slice(0, 2).filter((n, i, a) => !i || !a[0].includes(n)).join(', ').slice(0, 120); else if (/[\u3000-\u9fff\uac00-\ud7af]/.test(u.home || '')) u.home = null;
  }
  const bases = {}; // places the map already has, for the few big bases whose article gives no position
  for (const f of fs.readdirSync('data').filter((x) => /^bases/.test(x))) for (const b of readJson(path.join('data', f), [])) bases[P.baseKey(b.name)] ||= { lat: b.lat, lon: b.lon, country: b.country };
  for (const u of units) P.place(u, at, bases);
  R.fallback(units); const taken = new Set(); for (const u of units) { u.id ||= 'gu-' + `${u.country} ${u.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''); let n = 1; const first = u.id; while (taken.has(u.id)) u.id = `${first}-${++n}`; taken.add(u.id); }
  save('units', { source: 'Wikipedia contributors', url: 'https://en.wikipedia.org/wiki/Category:Military_units_and_formations', ...CC, note: 'Units whose own article says they still exist (basis article), and units named in the lists of 31 other articles (basis list). The position is a home, not where the unit is now. precision base or town is its own home; parent means only the home of the formation above it is known; area means only the region is known.', read, leftOut: left, lists, formations: R.formations(units), units: units.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name)) });
});

if (parts.includes('abroad')) {
  const un = await source('un peacekeeping', async () => {
    const id = '76d1790e-1303-4284-a245-e9093419e357', set = (await get(`https://data.humdata.org/api/3/action/package_show?id=${id}`)).result, file = set.resources.find((r) => /csv/i.test(r.format));
    const x = P.peacekeepers(P.csv(await get(file.url, 'text'))); if (!x) throw new Error('no country, mission, month and count columns');
    return { ...x, page: `https://data.humdata.org/dataset/${id}`, licence: 'CC BY-IGO' };
  });
  const rows = [];
  if (un) rows.push(...un.rows.map((r) => ({ ...r, asOf: un.asOf, source: 'UN Peace and Security Data Hub', url: un.page, license: un.licence })));
  if (facts) for (const [k, f] of Object.entries(facts)) for (const d of f.abroad) {
    if (un && /UN[A-Z]{2,}|MINU|MONUSCO/.test(d.mission || '')) continue; // the UN's own newer count is used
    rows.push({ country: k, where: d.where, mission: d.mission, n: d.n, asOf: d.year ? String(d.year) : null, source: 'CIA World Factbook, last edition', url: FACT_URL });
  }
  const us = readJson(arg('us', ''), null); // the Pentagon's own quarterly count, collected by recorder/us
  for (const c of us?.countries || []) if (P.COUNTRIES[c.country] && c.country !== 'US' && c.activeDuty > 0) rows.push({ country: 'US', where: c.country, mission: null, n: c.activeDuty, asOf: us.asOf, source: `${us.source}, permanently assigned only`, url: us.url });
  if (rows.length) save('abroad', { note: 'Troops that a public source says one country has in another. Shown for the whole host country, not a position. Not a complete list of forces abroad.',
    deployments: rows.map((r) => { const c = P.COUNTRIES[r.where], m = MISSIONS[r.mission]; return { ...r, ...(m ? { alsoIn: 'un-missions.json' } : {}), lat: m?.[1] ?? c?.[2] ?? null, lon: m?.[2] ?? c?.[3] ?? null, radiusKm: m?.[3] ?? c?.[4] ?? null }; }) });
}

writeJson(path.join(out, 'status.json'), { generated: new Date(now).toISOString(), sources: status.sources });
const cover = P.coverage({ people: readJson(path.join(out, 'people.json'), null), equipment: readJson(path.join(out, 'equipment.json'), null), units: readJson(path.join(out, 'units.json'), null), abroad: readJson(path.join(out, 'abroad.json'), null) });
save('coverage', cover);
console.log('coverage', JSON.stringify(cover.world));
if (!Object.values(status.sources).some((s) => s.lastOk === new Date(now).toISOString())) process.exitCode = 1;
