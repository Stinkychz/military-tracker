#!/usr/bin/env node
// Collects dated conflict reports from Wikipedia's daily "Current events" pages (CC BY-SA 4.0, no key).
// Output is NOT reviewed by a person. latest.json holds the reports; update.mjs then lays them over the reviewed files by fixed
// rules, and the result is written one folder up, where it takes the place of data/conflicts.json and data/conflict-events.json.
// Usage: node collect.mjs --state <file> --out <dir> [--static data] [--force]
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { update } from './update.mjs';

const API = 'https://en.wikipedia.org/w/api.php';
const HEADERS = { 'User-Agent': 'conflict-events-collector/1.0 (automated, open source; hourly)' };
const MIN_GAP_SEC = 55 * 60;
const DAYS_BACK = 3; // today and the three days before, because entries are added and corrected late
const KEEP_DAYS = 90;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// First match wins, tested against the entry's topic headings, then its text.
const TOPICS = [
  ['ukraine', /russo-ukrainian|kyiv strikes|zaporizhzhia strikes/i],
  ['yemen-saudi', /yemen|houthi|red sea crisis|siege of taiz/i],
  ['lebanon', /lebanon|hezbollah(?!.*iraq)/i],
  ['gaza', /gaza/i],
  ['iran', /iran war|hormuz|iraq in the 2026/i],
  ['syria', /syria/i],
  ['cuba', /\bcuban?\b/i],
  ['sudan', /\bsudanese civil war|darfur/i],
  ['south-sudan', /south sudan/i],
  ['drc', /kivu|m23|democratic republic of the congo/i],
  ['afghanistan-pakistan', /afghanistan[–-]pakistan/i],
  ['pakistan-insurgencies', /insurgency in (balochistan|khyber)/i],
  ['myanmar', /myanmar/i],
  ['lake-chad', /boko haram|islamic state.*west africa|lake chad/i],
  ['sahel', /sahel|burkina faso|\bmali\b/i],
  ['somalia', /somali|al-shabaab/i],
  ['ethiopia', /ethiopia|tigray|amhara|fano/i],
  ['mozambique', /mozambique|cabo delgado/i],
  ['haiti', /haiti/i],
  ['colombia', /colombia/i],
  ['us-boat-strikes', /strikes on alleged drug|drug boat/i],
  ['nato-russia', /baltic states and finland|finland[–-]russia/i],
  ['taiwan', /taiwan/i],
  ['south-china-sea', /south china sea|scarborough shoal/i],
  ['korea', /north korea/i],
  ['thailand-cambodia', /cambodia/i],
];

export function matchConflict(path, text) {
  for (const hay of [path.join(' | '), text]) for (const [id, re] of TOPICS) if (re.test(hay)) return id;
  return null;
}

const linkRe = /\[\[([^\[\]|]+)(?:\|([^\[\]]*))?\]\]/g;
const links = (s) => [...s.matchAll(linkRe)].map((m) => m[1].split('#')[0].trim()).filter((t) => t && !/^(File|Image|Category):/i.test(t));

export function plain(s) {
  let out = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '');
  out = out.replace(/\{\{(?:cvt|convert)\|([^|{}]+)\|([^|{}]+)[^{}]*\}\}/gi, '$1 $2');
  out = out.replace(/\{\{slink\|([^|{}]+)\|([^|{}]+)[^{}]*\}\}/gi, '$2');
  for (let i = 0; i < 4; i++) out = out.replace(/\{\{[^{}]*\}\}/g, '');
  out = out.replace(linkRe, (_, t, l) => l || t).replace(/<[^>]+>/g, '').replace(/'{2,}/g, '');
  return out.replace(/&nbsp;/g, ' ').replace(/&ndash;/g, '–').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

function takeSources(s) {
  const sources = [];
  const body = s.replace(/\[(https?:\/\/[^\s\]]+)\s*((?:\[\[[^\]]*\]\]|[^\]])*)\]/g, (_, url, label) => {
    const name = plain(label).replace(/^\(|\)$/g, '').trim();
    if (url.startsWith('https://')) sources.push({ source: name || new URL(url).hostname, url });
    return '';
  });
  return { sources, body };
}

function hash(s) {
  let h = 0x811c9dc5;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return h.toString(36);
}

// The page is a nested bullet list. Bullets with a cited source are reports; the others are topic headings.
export function parseDay(wikitext, date, page) {
  const start = wikitext.search(/'''\s*Armed conflicts and attacks\s*'''/i);
  if (start < 0) return [];
  const lines = wikitext.slice(start).split('\n').slice(1);
  const heads = [];
  const items = [];
  for (const line of lines) {
    if (/^;?\s*'''/.test(line)) break; // next section
    const m = /^(\*+)\s*(.+)$/.exec(line);
    if (!m) continue;
    const depth = m[1].length;
    const { sources, body } = takeSources(m[2]);
    const text = plain(body);
    heads.length = Math.min(heads.length, depth - 1);
    if (!sources.length) {
      heads[depth - 1] = { text, links: links(body) };
      continue;
    }
    if (!text) continue;
    const path = heads.filter(Boolean).map((h) => h.text);
    items.push({
      id: `wp-${date}-${hash(sources[0].url + '|' + text.slice(0, 60))}`,
      date, topic: path, conflictId: matchConflict(path, text), text, sources, page,
      _links: links(body),
    });
  }
  return items;
}

async function api(params, fetchImpl) {
  const u = new URL(API);
  for (const [k, v] of Object.entries({ format: 'json', formatversion: '2', ...params })) u.searchParams.set(k, v);
  const r = await fetchImpl(u, { headers: HEADERS, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Wikipedia answered ${r.status}`);
  return r.json();
}

// Smaller places first: a named village beats the province named in the same sentence.
// Many pages give no type, so those get a wide circle.
const RANK = { landmark: 0, airport: 0, city: 1, mountain: 1, isle: 1, adm3rd: 2, adm2nd: 3, waterbody: 3, adm1st: 5 };
const UNKNOWN = 4;
const RADIUS = [10, 15, 30, 80, 100, 150];

// A country's centre says nothing about where something happened, and "an [[Egypt]]ian" is not a place at all.
const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const COUNTRIES = new Set(['Democratic Republic of the Congo', 'Republic of the Congo', 'State of Palestine', 'Palestine', 'Myanmar', 'Burma', 'Turkey', 'Ivory Coast', 'Georgia (country)', 'Hong Kong', 'Bosnia and Herzegovina', 'Trinidad and Tobago', 'Czech Republic']);
const AZ = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
for (const x of AZ) for (const y of AZ) { const n = regions.of(x + y); if (n) COUNTRIES.add(n); }
// Organisations can carry the position of their headquarters, which is not where the event was.
const ORGANISATION = /\b(forces?|army|armies|navy|corps|guards?|council|ministry|government|agency|party|command|police|coalition|movement|front|organi[sz]ation|university|embassy|nations|union)\b/i;
// Places whose pages give no usable position.
const EXTRA = { Taiz: { lat: 13.58, lon: 44.02, type: 'city' } };

export function placeFor(titles, coords) {
  let best = null;
  for (const t of titles) {
    const c = coords[t] || EXTRA[t];
    if (!c || c.type === 'country' || c.type === 'event' || COUNTRIES.has(t) || ORGANISATION.test(t)) continue;
    const wide = /\b(governorate|province|region|state|district|strip)\b/i.test(t);
    const rank = Math.max(RANK[(c.type || '').replace(/\(.*/, '')] ?? UNKNOWN, wide ? 3 : 0);
    if (!best || rank < best.rank) best = { rank, place: t, lat: c.lat, lon: c.lon, radiusKm: RADIUS[rank] };
  }
  if (!best) return { place: '', lat: null, lon: null, radiusKm: null };
  const { rank, ...rest } = best;
  return rest;
}

async function coordinates(titles, known, fetchImpl) {
  const need = titles.filter((t) => !(t in known));
  for (let i = 0; i < need.length; i += 50) {
    const batch = need.slice(i, i + 50);
    const j = await api({ action: 'query', redirects: '1', prop: 'coordinates', colimit: '500', coprop: 'type|dim', titles: batch.join('|') }, fetchImpl);
    const to = {};
    for (const x of [...(j.query?.normalized || []), ...(j.query?.redirects || [])]) to[x.from] = x.to;
    const byTitle = {};
    for (const p of j.query?.pages || []) byTitle[p.title] = p.coordinates?.[0];
    for (const t of batch) {
      let k = t;
      for (let n = 0; n < 4 && to[k]; n++) k = to[k];
      const c = byTitle[k];
      known[t] = c ? { lat: +c.lat.toFixed(3), lon: +c.lon.toFixed(3), type: c.type || '' } : null;
    }
  }
}

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJson(file, value) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file + '.tmp', JSON.stringify(value));
  await rename(file + '.tmp', file);
}

export async function run({ state: stateFile, out, force = false, now = Date.now(), fetchImpl = fetch }) {
  const nowSec = Math.floor(now / 1000);
  const state = await readJson(stateFile, {});
  if (!force && state.lastTry && nowSec - state.lastTry < MIN_GAP_SEC) return { skipped: true };
  state.lastTry = nowSec;
  state.places ||= {};
  state.items ||= {};
  const errors = [];
  let ok = 0;
  for (let back = 0; back <= DAYS_BACK; back++) {
    const d = new Date(now - back * 864e5);
    const date = d.toISOString().slice(0, 10);
    const title = `Portal:Current events/${d.getUTCFullYear()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
    try {
      const j = await api({ action: 'parse', page: title, prop: 'wikitext', redirects: '1' }, fetchImpl);
      if (j.error) {
        if (j.error.code === 'missingtitle') { ok++; continue; } // the day's page is not written yet
        throw new Error(j.error.code);
      }
      const items = parseDay(j.parse.wikitext, date, `https://en.wikipedia.org/wiki/${encodeURI(title.replaceAll(' ', '_'))}`);
      await coordinates([...new Set(items.flatMap((i) => i._links))], state.places, fetchImpl);
      const before = Object.fromEntries((state.items[date] || []).map((i) => [i.id, i.firstSeen]));
      state.items[date] = items.map(({ _links, ...i }) => ({ ...i, ...placeFor(_links, state.places), firstSeen: before[i.id] || nowSec }));
      ok++;
    } catch (e) {
      errors.push(`${date}: ${e.message}`); // keep what we had for that day
    }
  }
  const oldest = new Date(now - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  for (const d of Object.keys(state.items)) if (d < oldest) delete state.items[d];
  if (ok) state.lastOk = nowSec;
  const all = Object.keys(state.items).sort().reverse().flatMap((d) => state.items[d]);
  const lastReport = {};
  for (const i of all) {
    if (!i.conflictId) continue;
    const l = (lastReport[i.conflictId] ||= { date: i.date, last7Days: 0 });
    if (i.date > new Date(now - 7 * 864e5).toISOString().slice(0, 10)) l.last7Days++;
  }
  await writeJson(join(out, 'latest.json'), {
    v: 1, generated: nowSec, lastOk: state.lastOk || null, errors, reviewed: false,
    attribution: 'Wikipedia contributors, Portal:Current events', license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', lastReport, reports: all,
  });
  await writeJson(stateFile, state);
  return { skipped: false, reports: all.length, errors };
}

/** Runs every time, also when collecting was skipped or failed, so a change to the reviewed files is never held back. */
export async function publish({ fixed, out, now = Date.now() }) {
  const read = async (f) => JSON.parse(await readFile(f, 'utf8'));
  const [conflicts, events] = await Promise.all(['conflicts.json', 'conflict-events.json'].map((f) => read(join(fixed, f))));
  const latest = await readJson(join(out, 'latest.json'), { reports: [] });
  // Written by recorder/asia and recorder/europe.
  const [asia, air] = await Promise.all(['asia/latest.json', 'europe/strikes-on-ukraine.json'].map((f) => readJson(join(out, '..', f), {})));
  const r = update(conflicts, events, latest.reports, now, undefined, { taiwan: asia.taiwan || [], ukraine: air.reports || [] });
  await writeJson(join(out, '..', 'conflicts.json'), r.conflicts);
  await writeJson(join(out, '..', 'conflict-events.json'), r.events);
  return r;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const state = arg('--state'), out = arg('--out');
  if (!state || !out) { console.error('Usage: collect.mjs --state <file> --out <dir> [--force]'); process.exit(2); }
  const r = await run({ state, out, force: process.argv.includes('--force') });
  console.log(r.skipped ? 'conflicts: skipped, last run under an hour ago' : `conflicts: ${r.reports} reports${r.errors.length ? '; errors: ' + r.errors.join('; ') : ''}`);
  const p = await publish({ fixed: arg('--static') || 'data', out });
  console.log(`conflicts: ${p.conflicts.filter((c) => c.auto.length).length} changed by rule, ${p.events.filter((e) => e.auto).length} events added by rule`);
  if (!r.skipped && r.errors.length > DAYS_BACK) process.exit(1);
}
