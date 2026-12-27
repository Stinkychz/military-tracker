#!/usr/bin/env node
// Lists every navy's submarines from Wikipedia's fleet lists, and adds the last place each boat was publicly seen.
// Never estimates a position: a boat with no dated public sighting has last: null.
// Usage: node recorder/subs/roster.mjs --state _live/state/submarines.json --static data --live _live --out _live [--force]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { km } from '../lib/geo.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { UA } from '../lib/http.mjs';
import { tables } from './wikitable.mjs';

const HOUR = 3600e3, EVERY = 24 * HOUR, RETRY = 2 * HOUR;
const AGENT = `${UA}/1.0 (automated, open source; about once a day)`;
const own = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const NAVIES = own('./navies.json'), PORTS = own('./ports.json');

const COLUMNS = {
  name: /^(boats?|ships?|name|ship name|boat name|names?|vessels?|submarines?|boats\/ships|list of ships|name; \(english\))$/i,
  hull: /^(#|no\.?|pennant( no\.?| number)?|hull( no\.?| number)|number|hull|pennant no\.?|s\/n)$/i,
  class: /^(class|class name|submarine class|type|class \/ type|class and type)$/i,
  count: /^(in service|quantity|number in service|active|qty\.?|units|number active)$/i,
  kind: /^(type|role)$/i,
  commissioned: /^(comm\.?|commissioned|commission|commission date|commissioning|entered service|in service since|service entry|estimated; commission)$/i,
  base: /^(home ?port|home port|base|fleet)$/i,
  gone: /^(decommissioned|paid off)$/i,
  condition: /^(notes?|status|comments?|fate|condition|remarks)$/i,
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
const HEADINGS = [[/\d+\s+(?:in )?active\b/i, 'active'], [/construction|on order|ordered|future|planned|building|fitting out/i, 'building'], [/reserve|inactive|non-operational/i, 'reserve'], [/retired|decommission|former|museum|sunk|lost/i, 'gone'], [/presumed/i, 'unknown'], [/active|in service|quantity|submarines?|fleet|strategic/i, 'active']];
const headingStatus = (t) => HEADINGS.find(([re]) => re.test(t))?.[1];

/** The home port with coordinates where it is known, or only the name (a fleet or sea) where it isn't. */
function port(text) {
  if (blank(text)) return null;
  const p = PORTS.find((x) => text.includes(x.match));
  return p ? { name: p.name, lat: p.lat, lon: p.lon } : { name: text.replace(/^(All based in the Northern Fleet).*/, 'Northern Fleet').slice(0, 80), lat: null, lon: null };
}

/** One navy's units (named boats) and fleets (classes known only by number). */
export function readList(navy, wikitext) {
  const units = [], fleets = [], found = [];
  for (const t of tables(wikitext)) {
    const rule = navy.tables.find((r) => new RegExp(r.in, 'i').test(t.section) && !(r.not && new RegExp(r.not, 'i').test(t.section)) && (!r.has || t.rows.some((x) => x.cells.some((c) => new RegExp(r.has, 'i').test(c)))));
    if (!rule) continue;
    let at = null, status = rule.status || 'active', lastCount = null, says = false;
    for (const r of t.rows) {
      const cells = r.cells;
      if (cells.length > 1 && new Set(cells).size === 1) { status = rule.status || headingStatus(cells[0]) || status; continue; }
      const idx = {};
      for (const [k, re] of Object.entries(COLUMNS)) { const i = cells.findIndex((c, n) => re.test(c.replace(/\s*\(.*\)$/, '').trim()) && !Object.values(idx).includes(n)); if (i >= 0) idx[k] = i; }
      if (Object.keys(idx).length >= 2 && (rule.columns || idx.name !== undefined || idx.class !== undefined)) { at = { ...idx, ...rule.columns }; says = /^status$/i.test(cells[at.condition] || ''); continue; }
      if (!at) { if (!rule.anyHeader) continue; at = rule.columns; }
      const get = (k) => (at[k] == null ? '' : cells[at[k]] || '');
      if (rule.only && !cells.some((c) => new RegExp(rule.only, 'i').test(c))) continue;
      if (rule.skip && cells.some((c) => new RegExp(rule.skip, 'i').test(c))) continue;
      const cls = (rule.class || get('class')).replace(/\s*\((?:\d{4}|\d+|France)\)$/, '').replace(/\s*;.*$/, '').replace(/(^| )submarine$/, '').trim() || null;
      const note = get('condition'), gone = get('gone'), comm = get('commissioned');
      if ((!blank(gone) && !/reserve/i.test(gone)) || (says ? /^sunk|decommissioned/i : /^(decommissioned|retired|sunk|scrapped|lost)\b/i).test(note) || status === 'gone') continue;
      let st = /reserve/i.test(gone) ? 'reserve' : statusFrom(note, status);
      // Only a column headed "Status" speaks for the one boat; a note such as "sea trials after refit" doesn't mean it is new.
      if ((says && !/\bactive\b/i.test(note) && /under construction|under contract|trials|launched|ordered|keel laid/i.test(note)) || /planned|expected|scheduled/i.test(comm) || (rule.blankMeansBuilding && !/\d{4}/.test(comm))) st = 'building';
      let names = get('name').split(/;/).map((x) => x.trim()).filter((x) => !blank(x) && !/^\(|^(KRI |HMS |USS )?(tbd|tba|tbc)$|\(\?+\)/i.test(x));
      let hulls = get('hull').split(/;/).map((x) => x.trim()).filter((x) => !blank(x) && !/^\(|^(tbd|tba|tbc)$/i.test(x));
      if (names.length === 1 && /^\d+(\s+\d+)+$/.test(names[0])) { hulls = names[0].split(/\s+/); names = []; }
      const only = names.length === 1 && names[0].match(/^~?\s*(\d+)\+?$/); // "~5+" under Name is a count
      if (only || (!names.length && !hulls.length)) {
        const text = only ? names[0] : get('count'), n = parseInt(text.replace(/^[^\d]*/, ''), 10);
        if (cls && n > 0 && !(lastCount === cls + text)) { fleets.push({ country: navy.country, type: 'submarine', class: cls, count: n, countText: text, status: st }); lastCount = cls + text; }
        continue;
      }
      const many = names.length > 1 && hulls.length <= 1;
      for (const [i, raw] of (names.length ? names : hulls).entries()) {
        if (!many && names.length && i > 0) break; // later lines repeat the name in another form
        const tail = /\s*\(((?:[A-Z]{0,3}[ -]?)?\d{2,4})\)\s*$/, hull = (names.length ? (many ? '' : hulls[0]) || raw.match(tail)?.[1] : raw) || '';
        const name = names.length ? raw.replace(tail, '').replace(/\s*\(ex-?.*\)$/i, '').replace(/\?$/, '').replace(/^[A-Z][a-z]+ submarine (?=\S)/, '').replace(/ (fr|it|es|de|ko|ja|pl|sv) .*$/, '').trim() : rule.name || raw;
        const kind = at.kind !== at.class ? get('kind').replace(/^[\s/;]+/, '').replace(/;/g, ' ').replace(/\s+/g, ' ').trim() : '';
        units.push({ id: '', name, type: /[a-z]{4}/i.test(kind) ? kind : 'Submarine', class: cls, country: navy.country, hull: hull.replace(/\s*\(ex-?.*\)$/i, ''), status: st,
          commissioned: st === 'building' ? null : comm.match(/\b(19|20)\d\d\b/)?.[0] || null, homePort: port(rule.homePort || get('base')), condition: blank(note) ? null : note.replace(/^[;\s]+/, '').slice(0, 240) });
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

const STATE = { arrived: 'port', departed: 'underway' };
/** Dated public sightings from the hand-checked lists and the automatic report readers, newest first. */
export function sightings({ checked = [], us = [], japan = [], ports = [] }) {
  const out = [];
  for (const r of checked) for (const p of [...(r.track || []), { ...r, date: r.asOf, main: true }]) out.push({ country: r.country, hull: r.hull || null, name: r.name, class: r.type, t: p.date, lat: p.lat, lon: p.lon, radiusKm: p.radiusKm ?? null, place: p.place, status: p.main ? r.status : null, how: 'report', source: p.main ? r.source : null, url: p.url });
  // Releases often carry only the day they were published, so a checked record of the same arrival has the better date.
  const sameTrip = (hull, r) => out.some((c) => hullKey(c.hull) === hullKey(hull) && km(c.lat, c.lon, r.lat, r.lon) < 50 && Date.parse(r.date) - Date.parse(c.t) >= 0 && Date.parse(r.date) - Date.parse(c.t) <= 7 * 86400e3);
  for (const r of us) if (r.lat !== null && r.precision !== 'none' && STATE[r.move]) for (const s of r.ships || []) if (/^SS/.test(s.hull || '') && !sameTrip(s.hull, r)) out.push({ country: 'US', hull: s.hull, name: s.name, class: null, t: r.date, lat: r.lat, lon: r.lon, radiusKm: r.radiusKm ?? null, place: r.place, status: STATE[r.move], how: 'report', source: r.source, url: r.url });
  for (const { country, hull, name, ...s } of ports) if (/^SS/.test(hull)) out.push({ country, hull, name, class: null, ...s });
  const known = new Set(out.map((s) => `${s.url}`.replace(/e?\.pdf$/, '')));
  for (const r of japan) {
    const kind = (r.what || []).find((w) => /submarine(?! (?:rescue|support|tender))/i.test(w));
    if (!kind || known.has(`${r.url}`.replace(/e?\.pdf$/, ''))) continue;
    // Without a readable position, the strait it passed through is still a dated place, only wider.
    for (const p of r.sightings?.length ? r.sightings : r.strait ? [{ ...r.strait, from: r.strait.place }] : []) out.push({ country: r.country, hull: null, name: null, class: kind, t: (p.at || r.published).slice(0, 10), lat: p.lat, lon: p.lon, radiusKm: p.radiusKm ?? null, place: p.from, status: r.presumed ? 'presumed submarine' : 'transit', how: 'report', source: 'Japan Joint Staff', url: r.url });
  }
  return out.filter((s) => /^\d{4}-\d\d-\d\d/.test(s.t || '') && Number.isFinite(s.lat) && Number.isFinite(s.lon)).sort((x, y) => y.t.localeCompare(x.t));
}

export function build(navies, seen, generated) {
  const taken = new Set(), units = [], fleets = [], coverage = [], sources = new Map();
  for (const [country, n] of Object.entries(navies)) {
    let located = 0;
    const all = n.parts.flatMap((p) => p.units);
    for (const p of n.parts) {
      const src = { source: p.source, url: p.url, asOf: p.asOf };
      sources.set(p.url, { name: p.source, url: p.url, licence: p.url.includes('wikipedia.org') ? 'CC BY-SA 4.0' : null });
      for (const u of p.units) {
        // Navies reuse names (Russia has two boats called Magadan), so a name counts only when one boat in the list has it.
        const own = bare(u.name), alone = own.length > 2 && all.filter((x) => bare(x.name) === own).length === 1;
        const hit = seen.find((s) => s.country === country && s.name && (/\d/.test(u.hull) && /\d/.test(s.hull || '') ? hullKey(s.hull) === hullKey(u.hull) : alone && bare(s.name) === own));
        if (hit) located++;
        const last = hit ? { t: hit.t, lat: hit.lat, lon: hit.lon, radiusKm: hit.radiusKm, place: hit.place, status: hit.status, how: hit.how, source: hit.source, url: hit.url } : null;
        units.push({ type: 'Submarine', condition: null, commissioned: null, operator: null, ...u, country, homePort: typeof u.homePort === 'string' ? port(u.homePort) : u.homePort ?? null, id: idFor({ ...u, country }, taken), ...src, last });
      }
      for (const f of p.fleets) fleets.push({ country, type: 'submarine', operator: null, countText: String(f.count), ...f, ...src });
    }
    const count = (st) => [...all.map((u) => [u.status, 1]), ...n.parts.flatMap((p) => p.fleets.map((f) => [f.status, f.count]))].reduce((s, [x, c]) => s + (st.includes(x) ? c : 0), 0);
    coverage.push({ country, published: null, listed: count(['active', 'reserve', 'unknown']), building: count(['building']), named: all.length, located, asOf: n.parts.map((p) => p.asOf).sort()[0], source: n.parts[0].source, url: n.parts[0].url });
  }
  return { v: 1, generated, reviewed: false, licence: 'CC BY-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    note: 'Submarines each navy is publicly known to have, mostly from fleet lists kept by Wikipedia editors. last is the newest public report of where a boat was, never where it is now; null means no dated public sighting was found. homePort is where it is based, not a sighting. listed counts boats in service, in reserve or of unclear status.',
    sources: [...sources.values()], units, fleets, coverage };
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
  const st = readJson(stateFile, { tried: 0, ok: 0, lists: {}, errors: {} });
  if (force || (now - st.ok >= EVERY && now - st.tried >= RETRY)) {
    st.tried = now; st.errors = {};
    try {
      const pages = await fetchPages([...new Set(navies.filter((n) => n.page).map((n) => n.page))], async (url) => {
        const r = await fetchImpl(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      });
      for (const n of navies) if (n.page) {
        const p = pages[n.page], key = `${n.country} ${n.page}`, old = st.lists[key];
        const got = p ? readList(n, p.text) : { units: [], fleets: [] };
        const size = (x) => (x ? x.units.length + x.fleets.length : 0);
        if (!size(got)) st.errors[key] = p ? 'nothing readable on the page' : 'the page was not found';
        // A navy doesn't lose a third of its submarines overnight. The page's layout changed, or someone damaged it.
        else if (size(got) < size(old) * 0.67) st.errors[key] = `only ${size(got)} of ${size(old)} entries could be read, so the older list is kept`;
        else st.lists[key] = { source: `Wikipedia: ${n.page}`, url: `https://en.wikipedia.org/w/index.php?oldid=${+p.revid}`, asOf: p.revised.slice(0, 10), checkedAt: new Date(now).toISOString(), units: got.units, fleets: got.fleets };
      }
      st.ok = now;
    } catch (e) { st.errors.all = e.message; }
    writeJson(stateFile, st);
  }
  const byCountry = {};
  for (const n of navies) {
    const part = n.fixed ? n : st.lists[`${n.country} ${n.page}`];
    if (part) (byCountry[n.country] ||= { parts: [] }).parts.push(part);
  }
  if (!Object.keys(st.lists).length) return { st, roster: null };
  const seen = sightings({ checked: [...readJson(path.join(fixed, 'reported.json'), []).filter((r) => r.kind === 'sub'), ...own('./older.json')], us: readJson(path.join(live, 'us/reports.json'), {}).reports || [], japan: readJson(path.join(live, 'asia/latest.json'), {}).japan || [], ports: readJson(path.join(live, 'port-calls.json'), {}).sightings || [] });
  const since = new Date(now - 365 * 86400e3).toISOString().slice(0, 10);
  const roster = { ...build(byCountry, seen, new Date(now).toISOString()), sightings: seen.filter((s) => s.t >= since), checkedAt: st.ok ? new Date(st.ok).toISOString() : null, errors: st.errors };
  writeJson(path.join(out, 'roster/submarines.json'), roster);
  return { st, roster };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
  const { st, roster } = await run({ stateFile: arg('state'), fixed: arg('static'), live: arg('live'), out: arg('out'), force: process.argv.includes('--force') });
  for (const [c, e] of Object.entries(st.errors)) console.log(`::warning::Submarine list, ${c}: ${e}`);
  if (roster) console.log(`${roster.units.length} named submarines and ${roster.fleets.length} classes known by number, ${roster.coverage.length} navies, ${roster.units.filter((u) => u.last).length} with a last known place, ${roster.sightings.length} dated sightings`);
  if (process.argv.includes('--show')) for (const c of roster?.coverage || []) {
    console.log(`\n${c.country} listed ${c.listed} building ${c.building} located ${c.located}`);
    for (const u of roster.units.filter((x) => x.country === c.country)) console.log(`  ${u.id} | ${u.name} | ${u.hull} | ${u.class} | ${u.type} | ${u.status} | ${u.commissioned} | ${u.homePort?.name} | ${(u.condition || '').slice(0, 50)} | ${u.last ? u.last.t + ' ' + u.last.place : '-'}`);
    for (const f of roster.fleets.filter((x) => x.country === c.country)) console.log(`  [${f.class}] x${f.count} (${f.countText}) ${f.status}`);
  }
}
