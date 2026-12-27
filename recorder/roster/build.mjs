#!/usr/bin/env node
// The roster of military aircraft: published fleet counts for each country, and every airframe that public lists know, with where it was last heard.
// Usage: node recorder/roster/build.mjs --out <dir> [--tracks <dir>]... Files are described in the README.
import fs from 'node:fs';
import path from 'node:path';
import { countryOf } from '../lib/country.mjs';
import { addPoints, newLastKnown } from '../lib/lastknown.mjs';
import { looksLanded } from '../lib/signals.mjs';
import { addRegistry, describe, loadAirframes } from '../lib/airframes.mjs';
import { roleOf } from '../lib/role.mjs';
import { listDays, readJson, writeJson } from '../lib/store.mjs';
import { loadRegistry, SOURCE as REGISTRY, toAsk } from './registry.mjs';
import { LISTS, loadLists } from './airframes.mjs';
import { readCountry, settle, total } from './fleets.mjs';
import { armyUnits, based, keptUnits } from './based.mjs';
import { baseTitles, homeBases, listedPlaces, readSquadrons } from './squadrons.mjs';
import { articles, places } from './wiki.mjs';
import { fleetRows } from './wikitable.mjs';

/** Articles that list a country's airfields with their positions. */
const AIRFIELDS = { CN: "List of People's Liberation Army Air Force airbases" };

/** Raise to read every recorded day again. */
const HEARD_AS = 2;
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
    if (p && p[0] > (last[hex]?.p[0] || 0)) last[hex] = { p: p.slice(0, 3), landed: !!looksLanded({ alt: p[3], kt: p[4], flag: p[6] || '' }, null), name: meta.name || '', reg: meta.reg || '', type: meta.type || '', op: meta.op || '', src: meta.milSource || '' };
  }
  const today = [...read].map((k) => k.split('/')[1]).sort().at(-1);
  return { last, days: [...done, ...read].filter((k) => k.split('/')[1] !== today).sort() };
}

/** Every airframe on a list or heard flying, by country. */
export function units(lists, last, now, known = {}) {
  const by = {};
  for (const hex of new Set([...Object.keys(lists), ...Object.keys(last)])) {
    const l = lists[hex], h = last[hex], c = countryOf(hex) || '--';
    // One that was heard is judged like a live one. One that is only on a list stays, unless something better says it is civilian.
    const meta = { name: h?.name || '', reg: h?.reg || l?.reg || '', type: h?.type || l?.code || '', op: h?.op || l?.op || '', country: c === '--' ? '' : c };
    const d = h || known[hex] ? describe(meta, hex, known) : {};
    if (!d) continue;
    (by[c] ||= []).push({
      ...(d.role && { role: d.role }), ...(d.maybe && { maybe: d.maybe }),
      id: 'ac-' + hex, name: l?.reg || h?.reg || '', type: l?.type || '', class: l?.code || h?.type || '', operator: l?.op || h?.op || '',
      // The lists don't say which airframes have retired, so only one that was heard is called active.
      status: h ? 'active' : 'unknown', source: l ? l.from : 'heard',
      last: h ? { t: h.p[0], lat: h.p[1], lon: h.p[2], how: 'signal', source: 'adsb.lol', landed: h.landed } : null,
    });
  }
  for (const l of Object.values(by)) l.sort((a, b) => (b.last?.t || 0) - (a.last?.t || 0) || a.class.localeCompare(b.class) || a.name.localeCompare(b.name));
  return by;
}

export function coverage(fleets, by, others = null) {
  return [...new Set([...Object.keys(fleets), ...Object.keys(by)])].filter((c) => c !== '--').sort().map((country) => {
    const rows = fleets[country]?.rows || [], u = (by[country] || []).filter((x) => !x.role), basis = rows.map((r) => r.basis).filter(Boolean);
    const counted = rows.some((r) => r.count !== null);
    const o = others?.totals[country];
    // Published totals disagree, so where a second one is known both are shown.
    const other = o ? { other: { count: o.count, asOf: others.asOf, ...others.sources[o.source], ...(o.why && { why: o.why }) } } : {};
    return { country, published: counted ? total(rows) : null, drones: counted ? total(rows, false) : null, uncounted: rows.filter((r) => r.count === null).length, basis: basis.length ? [Math.min(...basis), Math.max(...basis)] : null, listed: u.length, located: u.filter((x) => x.last).length, ...other };
  });
}

async function main() {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
  const out = arg('out'), dirs = process.argv.flatMap((a, i) => (a === '--tracks' ? [process.argv[i + 1]] : []));
  const now = Math.floor(Date.now() / 1000), stateFile = path.join(out, 'state.json'), st = readJson(stateFile, { pending: {}, countries: {}, lists: null, last: {}, days: [] });
  const json = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
  const sourceMap = json('./articles.json'), squadronMap = json('./squadron-articles.json');
  let failed = 0;
  try {
    const pages = await articles([...Object.values(sourceMap), ...Object.values(squadronMap)].flatMap((l) => l.map((x) => x[0])).concat(Object.values(AIRFIELDS)));
    for (const [c, list] of Object.entries(sourceMap)) {
      const next = readCountry(list, pages, new Date(now * 1000).getUTCFullYear());
      const { use, pending } = settle(st.countries[c], next, st.pending[c], now);
      st.countries[c] = use;
      if (pending) { st.pending[c] = pending; console.log(`::warning::${c}: fleet total went from ${total(use.rows)} to ${pending.total}${next.missing.length ? `, article missing: ${next.missing.join(', ')}` : ''}; keeping the last good figures for now`); } else delete st.pending[c];
    }
    st.read = now;
    // Links to aircraft types in the fleet tables tell the squadron reader which links in a list are aircraft.
    const craft = new Set(Object.values(sourceMap).flat().flatMap(([t, , only]) => (pages[t] ? fleetRows(pages[t].text, only ? new RegExp(only, 'i') : null).flatMap((r) => r.links || []) : [])));
    st.squadrons = readSquadrons(squadronMap, pages, craft, st.squadrons, now);
    for (const [c, l] of Object.entries(squadronMap)) for (const [t] of l) if (!st.squadrons[`${c}|${t}`] || st.squadrons[`${c}|${t}`].since) console.log(`::warning::Squadrons: "${t}" lost its list or most of it`);
    st.airfields = { ...st.airfields, ...Object.fromEntries(Object.entries(AIRFIELDS).filter(([, t]) => pages[t]).map(([c, t]) => [c, listedPlaces(pages[t].text)])) };
    const found = await places(baseTitles(st.squadrons), st.places);
    st.places = Object.fromEntries(Object.entries(found).filter(([, p]) => p)); // the rest are asked again tomorrow
  } catch (e) { failed++; console.log(`::warning::Fleet counts not updated: ${e.message}`); }
  try { st.lists = await loadLists(); st.listed = now; } catch (e) { failed++; console.log(`::warning::Aircraft lists not updated: ${e.message}`); }
  if (!st.lists || !Object.keys(st.countries).length) throw new Error('nothing to build a roster from yet');
  if (st.heardAs !== HEARD_AS) Object.assign(st, { last: {}, days: [], heardAs: HEARD_AS });
  Object.assign(st, heard(dirs, st));
  try { st.registry = await loadRegistry(); st.registryRead = now; } catch (e) { console.log(`::warning::Aircraft registry not updated: ${e.message}`); }
  const known = addRegistry(await loadAirframes(path.join(process.env.RUNNER_TEMP || '/tmp', 'airframes.json')), { aircraft: st.registry || {} });

  const by = units(st.lists, st.last, now, known), cover = coverage(st.countries, by, json('./other-totals.json'));
  const squadrons = homeBases({ ...keptUnits(json('./china-units.json')), ...keptUnits(json('./russia-units.json')), ...armyUnits(json('./army-units.json')), ...st.squadrons }, st.places, st.airfields);
  const sum = (k) => cover.reduce((s, c) => s + (c[k] || 0), 0);
  const totals = { published: sum('published'), drones: sum('drones'), listed: Object.values(by).flat().length, located: Object.values(by).flat().filter((u) => u.last).length, countries: cover.filter((c) => c.published !== null).length, squadrons: squadrons.units.length };
  const sources = [...Object.entries(LISTS).map(([id, { name, url, licence }]) => ({ id, name, url, licence })),
    { id: 'heard', name: 'adsb.lol', url: 'https://www.adsb.lol/', licence: 'Open Database License 1.0' },
    { id: 'fleets', name: 'Wikipedia contributors, the articles linked for each country', url: 'https://en.wikipedia.org/', licence: 'CC BY-SA 4.0' }];
  const fleets = Object.entries(st.countries).map(([country, f]) => ({ country, sources: f.sources, rows: f.rows, held: !!st.pending[country] }));
  fs.rmSync(path.join(out, 'aircraft'), { recursive: true, force: true });
  for (const [c, list] of Object.entries(by)) writeJson(path.join(out, 'aircraft', (c === '--' ? 'unknown' : c) + '.json'), { v: 1, generated: now, country: c === '--' ? '' : c, units: list });
  writeJson(path.join(out, 'aircraft.json'), { v: 1, generated: now, fleetsRead: st.read || null, listsRead: st.listed || null, sources, totals, coverage: cover });
  if (st.registry) {
    const hired = (hex) => { const m = roleOf(hex, { name: 'X', reg: known[hex][0], type: known[hex][3] }, known[hex]); return m?.role === 'military' && !!m.maybe; };
    const ask = toAsk(st.registry, known, st.last, hired);
    writeJson(path.join(out, 'registry.json'), { v: 1, generated: st.registryRead, source: REGISTRY, note: 'Aircraft on civil registrations that a government body of the armed forces owns: [registration, owner, type, 1 for a flying club]. ask is what the recorder asks the live feed for, because its military list leaves them out.', aircraft: st.registry, ask });
    console.log(`${ask.length} aircraft to ask the live feed for`);
  }
  writeJson(path.join(out, 'fleets.json'), { v: 1, generated: st.read || now, licence: 'CC BY-SA 4.0', fleets });
  writeJson(path.join(out, 'squadrons.json'), { v: 1, generated: st.read || now, licence: 'CC BY-SA 4.0', placement: 'home base', note: 'Where a unit belongs, not where its aircraft are now.', sources: squadrons.sources, units: squadrons.units });
  const share = based(fleets, squadrons, json('./centres.json'));
  writeJson(path.join(out, 'based.json'), { v: 1, generated: st.read || now, licence: 'CC BY-SA 4.0', placement: 'home base', note: 'Published counts shared out over the home bases of the units that fly each type. Worked out, not published, and not where the aircraft are now. noBase is what no listed unit accounts for.', ...share });
  writeJson(stateFile, st);
  console.log(JSON.stringify(totals));
  if (failed === 2) process.exitCode = 1;
}
if (import.meta.url === 'file://' + path.resolve(process.argv[1] || '')) await main();
