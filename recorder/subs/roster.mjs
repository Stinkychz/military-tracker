#!/usr/bin/env node
// Lists every navy's submarines from Wikipedia's fleet lists, and adds the last place each boat was publicly seen.
// Never estimates a position: a boat with no dated public sighting has last: null.
// Usage: node recorder/subs/roster.mjs --state _live/state/submarines.json --static data --live _live --out _live [--force]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson, writeJson } from '../lib/store.mjs';
import { UA } from '../lib/http.mjs';
import { tables } from './wikitable.mjs';

const HOUR = 3600e3, EVERY = 24 * HOUR, RETRY = 2 * HOUR;
const AGENT = `${UA}/1.0 (automated, open source; about once a day)`;
const NAVIES = JSON.parse(fs.readFileSync(new URL('./navies.json', import.meta.url)));

const COLUMNS = {
  name: /^(boats?|ships?|name|ship name|boat name|names?|vessels?|submarines?|boats\/ships|list of ships|name; \(english\))$/i,
  hull: /^(no\.?|pennant( no\.?| number)?|hull( no\.?| number)|number|hull|pennant no\.?|s\/n)$/i,
  class: /^(class|submarine class|type|class \/ type|class and type)$/i,
  count: /^(in service|quantity|number in service|active|qty\.?|units|number active)$/i,
  kind: /^(type|role)$/i,
  commissioned: /^(comm\.?|commissioned|commission|commission date|commissioning|entered service|in service since|service entry|estimated; commission)$/i,
  base: /^(home ?port|home port|base|fleet)$/i,
  condition: /^(notes?|status|comments?|service|fate|condition|remarks)$/i,
};
const fold = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const bare = (s) => fold(String(s || '').replace(/^(USS|HMS|HMAS|HMCS|INS|JS|ROKS|PNS|TCG|KRI|KD|RSS|HNoMS|KNM|HNLMS|Zr\.? ?Ms\.?|HSwMS|HS|BAP|ARC|SAS|NRP|ORP|BNS|ENS|UMS|ROCS|[A-Za-z]+ submarine)\s+/i, '').replace(/\(.*?\)/g, ''));
export const hullKey = (h) => fold(h).replace(/^([a-z]*)0+(?=\d)/, '$1');
const slug = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const blank = (s) => !s || /^[-–—?;.\s]*$|^(tba|tbd|n\/a|unknown|unnamed|none)$/i.test(s);

/** What a note says about whether the boat can sail. Anything it doesn't say stays as the list has it. */
export function statusFrom(note, fallback) {
  const n = String(note || '');
  if (/^active\b/i.test(n)) return fallback; // a shared note can go on to talk about another boat
  if (/\b(sunk|destroyed|heavily damaged|incapacitated|status unclear|unclear)\b/i.test(n)) return 'unknown';
  if (/^(inactive|in reserve|decommissioned)\b|^(both )?described as in reserve|\bin reserve\b/i.test(n)) return 'reserve';
  return fallback;
}
const HEADINGS = [[/construction|on order|ordered|future|planned|building|fitting out/i, 'building'], [/reserve|inactive/i, 'reserve'], [/retired|decommission|former|museum|sunk|lost/i, 'gone'], [/presumed/i, 'unknown'], [/active|in service|quantity|submarines?|fleet|strategic/i, 'active']];
const headingStatus = (t) => HEADINGS.find(([re]) => re.test(t))?.[1];

/** One navy's units (named boats) and fleets (classes known only by number). */
export function readList(navy, wikitext) {
  const units = [], fleets = [], found = [];
  for (const t of tables(wikitext)) {
    const rule = navy.tables.find((r) => new RegExp(r.in, 'i').test(t.section) && !(r.not && new RegExp(r.not, 'i').test(t.section)) && (!r.has || t.rows.some((x) => x.cells.some((c) => new RegExp(r.has, 'i').test(c)))));
    if (!rule) continue;
    let at = null, status = rule.status || 'active', lastClass = null;
    for (const r of t.rows) {
      const cells = r.cells;
      if (cells.length > 1 && new Set(cells).size === 1) { status = rule.status || headingStatus(cells[0]) || status; continue; }
      const idx = {};
      for (const [k, re] of Object.entries(COLUMNS)) { const i = cells.findIndex((c, n) => re.test(c.replace(/\s*\(.*\)$/, '').trim()) && !Object.values(idx).includes(n)); if (i >= 0) idx[k] = i; }
      if (Object.keys(idx).length >= 2 && (idx.name !== undefined || idx.class !== undefined)) { at = { ...idx, ...rule.columns }; continue; }
      if (!at) continue;
      const get = (k) => (at[k] === undefined ? '' : cells[at[k]] || '');
      if (rule.only && !cells.some((c) => new RegExp(rule.only, 'i').test(c))) continue;
      const cls = (navy.class || rule.class || get('class')).replace(/\s*\((?:\d{4}|\d+|France)\)$/, '').replace(/\s*;.*$/, '').replace(/(^| )submarine$/, '').trim() || null;
      const note = get('condition'), st = statusFrom(note, status);
      if (st === 'gone' || /^(decommissioned|retired|sunk|scrapped|lost)\b/i.test(note)) continue;
      const names = get('name').split(/;/).map((s) => s.replace(/\s*\((?:S|SS|SSK)?[ -]?\d+\)\s*$/, (m) => m).trim()).filter((s) => !blank(s));
      const hulls = get('hull').split(/;/).map((s) => s.trim()).filter((s) => !blank(s));
      if (!names.length && !hulls.length) {
        const n = parseInt(get('count').replace(/^[^\d]*/, ''), 10);
        if (cls && cls !== lastClass && n > 0) { fleets.push({ country: navy.country, type: 'submarine', class: cls, count: n, countText: get('count'), status: st }); lastClass = cls; }
        continue;
      }
      const many = names.length > 1 && hulls.length <= 1;
      for (const [i, raw] of (names.length ? names : hulls).entries()) {
        if (!many && i > 0 && hulls.length <= i) break;
        const inName = raw.match(/\((?:ex-?[^)]*|([A-Z]{0,4}[ -]?\d{2,4}))\)\s*$/)?.[1];
        const hull = (many ? inName : hulls[i] || inName) || '';
        const name = names.length ? raw.replace(/\s*\([A-Z]{0,4}[ -]?\d{2,4}\)\s*$/, '').replace(/\?$/, '').replace(/^[A-Z][a-z]+ submarine (?=\S)/, '').replace(/ (fr|it|es|de|ko|ja|pl|sv) .*$/, '').trim() : raw;
        units.push({ id: '', name, type: get('kind') && at.kind !== at.class ? get('kind').replace(/;/g, '').replace(/\s+/g, ' ').trim() : 'Submarine', class: cls, country: navy.country, hull, status: st,
          commissioned: st === 'building' ? null : get('commissioned').match(/\b(19|20)\d\d\b/)?.[0] || null, homePort: blank(get('base')) ? null : get('base').slice(0, 80), condition: blank(note) ? null : note.slice(0, 240) });
      }
    }
    found.push(t.section);
  }
  return { units, fleets, found };
}

function idFor(u, taken) {
  const base = `sh-${u.country.toLowerCase()}-${slug(/\d/.test(u.hull) ? u.hull : u.name)}`;
  let id = base; for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id); return id;
}

/** Dated public sightings from the hand-checked list and the automatic report readers, newest first for each boat. */
export function sightings({ checked = [], reports = [] }) {
  const out = [];
  for (const r of checked) for (const p of [{ ...r, date: r.asOf }, ...(r.track || [])]) out.push({ country: r.country, hull: r.hull, name: r.name, t: p.date, lat: p.lat, lon: p.lon, radiusKm: p.radiusKm ?? null, place: p.place, status: p === r ? r.status : p.status ?? (p.date === r.asOf ? r.status : 'reported'), how: 'report', source: p.source || r.source, url: p.url });
  for (const r of reports) if (Number.isFinite(r.lat) && r.precision !== 'none' && ['arrived', 'departed'].includes(r.move)) for (const s of r.ships || []) out.push({ country: 'US', hull: s.hull, name: s.name, t: r.date, lat: r.lat, lon: r.lon, radiusKm: r.radiusKm ?? null, place: r.place, status: r.move === 'departed' ? 'underway' : 'port', how: 'report', source: r.source, url: r.url });
  return out.filter((s) => /^\d{4}-\d\d-\d\d/.test(s.t || '') && Number.isFinite(s.lat) && Number.isFinite(s.lon)).sort((a, b) => b.t.localeCompare(a.t));
}

export function build(navies, seen, generated) {
  const taken = new Set(), units = [], fleets = [], coverage = [], sources = [];
  for (const [country, n] of Object.entries(navies)) {
    const src = { source: 'Wikipedia contributors', url: n.url, asOf: n.revised.slice(0, 10) };
    let located = 0;
    for (const u of n.units) {
      // Navies reuse names (Russia has two boats called Magadan), so a name counts only when one boat in the list has it.
      const own = bare(u.name), alone = own.length > 2 && n.units.filter((x) => bare(x.name) === own).length === 1;
      const hit = seen.find((s) => s.country === country && (/\d/.test(u.hull) && /\d/.test(s.hull || '') ? hullKey(s.hull) === hullKey(u.hull) : alone && bare(s.name) === own));
      const last = hit ? { t: hit.t, lat: hit.lat, lon: hit.lon, radiusKm: hit.radiusKm, place: hit.place, status: hit.status, how: hit.how, source: hit.source, url: hit.url } : null;
      if (last) located++;
      units.push({ ...u, id: idFor(u, taken), operator: null, ...src, last });
    }
    for (const f of n.fleets) fleets.push({ ...f, operator: null, ...src });
    const count = (st) => n.units.filter((u) => st.includes(u.status)).length + n.fleets.filter((f) => st.includes(f.status)).reduce((s, f) => s + f.count, 0);
    coverage.push({ country, published: null, listed: count(['active', 'reserve', 'unknown']), building: count(['building']), named: n.units.length, located, checkedAt: n.checkedAt, ...src });
    sources.push({ name: `Wikipedia: ${n.page}`, url: n.url, licence: 'CC BY-SA 4.0' });
  }
  return { v: 1, generated, reviewed: false, licence: 'CC BY-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    note: 'Every submarine listed by Wikipedia editors for each navy. last is the newest public report of where a boat was, never where it is now; null means no dated public sighting was found. homePort is the home port or fleet, not a sighting. condition is the wording of the source.',
    sources, units, fleets, coverage };
}

async function fetchPages(titles, get) {
  const pages = {};
  for (let i = 0; i < titles.length; i += 20) {
    let more = {};
    do {
      const j = await get(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content|ids|timestamp', rvslots: 'main', redirects: '1', format: 'json', formatversion: '2', titles: titles.slice(i, i + 20).join('|'), ...more })}`);
      const from = {}; for (const r of [...(j.query?.normalized || []), ...(j.query?.redirects || [])]) from[r.to] = [...(from[r.to] || []), r.from, ...(from[r.from] || [])];
      for (const p of j.query?.pages || []) if (p.revisions) for (const t of [p.title, ...(from[p.title] || [])]) pages[t] = { text: p.revisions[0].slots.main.content, revid: p.revisions[0].revid, revised: p.revisions[0].timestamp };
      more = j.continue;
    } while (more);
  }
  return pages;
}

export async function run({ stateFile, fixed, live, out, force = false, now = Date.now(), navies = NAVIES, fetchImpl = fetch }) {
  const st = readJson(stateFile, { tried: 0, ok: 0, navies: {}, errors: {} });
  if (force || (now - st.ok >= EVERY && now - st.tried >= RETRY)) {
    st.tried = now; st.errors = {};
    try {
      const pages = await fetchPages([...new Set(navies.map((n) => n.page))], async (url) => {
        const r = await fetchImpl(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      });
      const next = {};
      for (const n of navies) {
        const p = pages[n.page];
        const got = p ? readList(n, p.text) : { units: [], fleets: [] };
        const N = got.units.length + got.fleets.length;
        if (!N) { st.errors[n.country] = `${p ? 'nothing readable on' : 'no page'}: ${n.page}`; (next[n.country] ||= null); continue; }
        const part = { page: n.page, url: `https://en.wikipedia.org/w/index.php?oldid=${+p.revid}`, revised: p.revised, checkedAt: new Date(now).toISOString(), units: got.units, fleets: got.fleets };
        next[n.country] = next[n.country] ? { ...next[n.country], units: [...next[n.country].units, ...part.units], fleets: [...next[n.country].fleets, ...part.fleets] } : part;
      }
      for (const [c, v] of Object.entries(next)) {
        const old = st.navies[c], size = (x) => (x ? x.units.length + x.fleets.length : 0);
        // A navy doesn't lose a third of its submarines overnight. The page's layout changed, or someone damaged it.
        if (old && size(v) < size(old) * 0.67) st.errors[c] ||= `only ${size(v)} of ${size(old)} entries could be read, so the older list is kept`;
        else if (v) st.navies[c] = v;
      }
      st.ok = now;
    } catch (e) { st.errors.all = e.message; }
    writeJson(stateFile, st);
  }
  if (!Object.keys(st.navies).length) return { st, roster: null };
  const seen = sightings({ checked: readJson(path.join(fixed, 'submarines.json'), []), reports: readJson(path.join(live, 'us/reports.json'), {}).reports || [] });
  const roster = { ...build(st.navies, seen, new Date(now).toISOString()), errors: st.errors };
  writeJson(path.join(out, 'roster/submarines.json'), roster);
  return { st, roster };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
  const { st, roster } = await run({ stateFile: arg('state'), fixed: arg('static'), live: arg('live'), out: arg('out'), force: process.argv.includes('--force') });
  for (const [c, e] of Object.entries(st.errors)) console.log(`::warning::Submarine list, ${c}: ${e}`);
  if (roster) console.log(`${roster.units.length} named submarines and ${roster.fleets.length} classes known by number, ${roster.coverage.length} navies, ${roster.units.filter((u) => u.last).length} with a last known place`);
  if (process.argv.includes('--show')) for (const c of roster?.coverage || []) {
    console.log(`\n${c.country} listed ${c.listed} building ${c.building} located ${c.located}`);
    for (const u of roster.units.filter((x) => x.country === c.country)) console.log(`  ${u.id} | ${u.name} | ${u.hull} | ${u.class} | ${u.type} | ${u.status} | ${u.commissioned} | ${u.homePort} | ${(u.condition || '').slice(0, 50)} | ${u.last ? u.last.t + ' ' + u.last.place : '-'}`);
    for (const f of roster.fleets.filter((x) => x.country === c.country)) console.log(`  [${f.class}] x${f.count} (${f.countText}) ${f.status}`);
  }
}
