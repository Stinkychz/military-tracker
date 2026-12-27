#!/usr/bin/env node
// Reads which US nuclear submarines and carriers are or were in Yokosuka and Sasebo, from the lists Japan's local governments publish.
// Only facts are kept (ship, port, times), with a link. A name that isn't in ships.json is reported and left out, never guessed.
// Usage: node recorder/portcalls/collect.mjs --state _live/state/portcalls.json --out _live [--force]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson, writeJson } from '../lib/store.mjs';
import { steadyFetch, UA } from '../lib/http.mjs';

const HOUR = 3600e3, EVERY = 6 * HOUR, RETRY = HOUR, KEEP = 400 * 24 * HOUR;
const SHIPS = readJson(new URL('./ships.json', import.meta.url).pathname, {});
export const PORTS = {
  yokosuka: { place: 'Yokosuka, Japan', lat: 35.29, lon: 139.665, radiusKm: 4, source: 'Kanagawa Prefecture', url: 'https://www.pref.kanagawa.jp/docs/bz3/cnt/f417274/' },
  sasebo: { place: 'Sasebo harbor, Japan', lat: 33.155, lon: 129.71, radiusKm: 6, source: 'Sasebo City', url: 'https://www.city.sasebo.lg.jp/kankyo/kanhoz/chosa.html' },
};
const plain = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u3000/g, ' ').replace(/\s+/g, ' ').trim();
const key = (s) => s.normalize('NFKC').replace(/[\s・.]/g, '');
const BY_NAME = new Map(Object.entries(SHIPS).map(([k, v]) => [key(k), v]));
/** Japanese time, written with the year of the Reiwa era (1 is 2019), as UTC. */
const utc = ([, y, m, d, h = 0, min = 0]) => new Date(Date.UTC(2018 + +y, m - 1, d, h - 9, min)).toISOString().slice(0, 16) + 'Z';
const WHEN = /令和(\d+)年\s*(\d+)月\s*(\d+)日(?:\s*(\d+)時\s*(\d+)分)?/;

/** Kanagawa's table: one row a visit, with minutes. A ship still there has 寄港中 instead of a leaving time. */
export function yokosuka(html) {
  const visits = [], unknown = [], seenAt = plain(html).match(/更新日[：:]\s*(\d{4})年(\d+)月(\d+)日/);
  const checked = seenAt ? `${seenAt[1]}-${seenAt[2].padStart(2, '0')}-${seenAt[3].padStart(2, '0')}` : null;
  for (const [, row] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const [name, times] = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => plain(c[1]));
    if (!name || !times) continue;
    const [from, to = ''] = times.split(/[～〜~]/), a = from.match(WHEN), b = to.match(WHEN);
    if (!a || !(b || to.includes('寄港中'))) { if (/令和/.test(times)) unknown.push({ text: `${name}: ${times}`.slice(0, 80), t: a && utc(a) }); continue; }
    const ship = BY_NAME.get(key(name)); if (!ship) { unknown.push({ text: name, t: utc(b || a) }); continue; }
    visits.push({ port: 'yokosuka', hull: ship[0], name: ship[1], arrived: utc(a), left: b ? utc(b) : null, ...(b ? {} : { listedOn: checked }) });
  }
  if (!visits.length) throw new Error('no visits could be read from the Yokosuka page');
  return { visits, unknown };
}

/** Sasebo links one radiation report a visit. The address holds the day, which the text gives without a year. */
export function sasebo(html) {
  const visits = [], unknown = [];
  for (const [, y, m, d, text] of html.matchAll(/<a href="[^"]*\/(\d\d)(\d\d)(\d\d)[a-z_-]*\.html">([^<]*佐世保港寄港[^<]*)<\/a>/g)) {
    const name = text.match(/「([^」]+)」/)?.[1], day = text.match(/（(\d+)月(\d+)日）/);
    if (!name || !day || +day[1] !== +m || +day[2] !== +d) { unknown.push({ text: text.slice(0, 80) }); continue; }
    const ship = BY_NAME.get(key(name)); if (!ship) { unknown.push({ text: name }); continue; }
    visits.push({ port: 'sasebo', hull: ship[0], name: ship[1], day: `20${y}-${m}-${d}` });
  }
  if (!html.includes('佐世保港')) throw new Error('the Sasebo page has changed');
  return { visits, unknown };
}

/** Dated places in the shape the ship and submarine lists read. A ship that left was last known to be there when it left. Sasebo's visits often last under an hour, so they don't say the ship is in port. */
export function sightings(visits) {
  return visits.map((v) => {
    const { place, lat, lon, radiusKm, source, url } = PORTS[v.port];
    const t = v.day || (v.left || v.arrived).slice(0, 10), here = v.left === null && v.listedOn > t ? v.listedOn : t;
    return { country: 'US', hull: v.hull, name: v.name, t: here, lat, lon, radiusKm, place, status: v.day ? null : v.left ? 'underway' : 'port', how: 'report', source, url };
  }).sort((a, b) => b.t.localeCompare(a.t));
}

const PAGES = [['yokosuka', yokosuka], ['sasebo', sasebo]];
export async function run({ stateFile, out, force = false, now = Date.now(), fetchImpl = fetch }) {
  const st = readJson(stateFile, { tried: 0, ok: 0, visits: {}, unknown: [], errors: {} });
  if (force || (now - st.ok >= EVERY && now - st.tried >= RETRY)) {
    st.tried = now; st.errors = {}; st.unknown = [];
    for (const [port, read] of PAGES) try {
      const r = await steadyFetch(PORTS[port].url, { headers: { 'User-Agent': UA } }, { fetchImpl });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const got = read(await r.text());
      st.unknown.push(...got.unknown.filter((u) => !(now - Date.parse(u.t) >= KEEP)).map((u) => u.text)); // ships retired years ago don't matter
      // Yokosuka lists every visit, so its rows replace the old ones and a correction sticks. Sasebo drops old links, so those are kept.
      if (port === 'yokosuka') for (const k of Object.keys(st.visits)) if (st.visits[k].port === port) delete st.visits[k];
      for (const v of got.visits) if (now - Date.parse(v.left || v.day || v.listedOn || v.arrived) < KEEP) st.visits[`${port}|${v.hull}|${v.day || v.arrived}`] = v;
    } catch (e) { st.errors[port] = e.message; }
    if (!Object.keys(st.errors).length) st.ok = now;
    for (const [k, v] of Object.entries(st.visits)) if (now - Date.parse(v.left || v.day || v.listedOn || v.arrived) >= KEEP) delete st.visits[k];
    writeJson(stateFile, st);
  }
  const visits = Object.values(st.visits).sort((a, b) => (b.arrived || b.day).localeCompare(a.arrived || a.day));
  if (!visits.length) return { st, result: null };
  const result = { v: 1, generated: new Date(now).toISOString(), note: 'US nuclear-powered ships in Yokosuka and Sasebo, as listed by Kanagawa Prefecture and Sasebo City. Times are UTC. left: null means the ship was still listed as in port on listedOn. Sasebo gives only the day.', sources: Object.values(PORTS).map(({ source, url }) => ({ source, url })), visits, sightings: sightings(visits) };
  writeJson(path.join(out, 'port-calls.json'), result);
  return { st, result };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
  const { st, result } = await run({ stateFile: arg('state'), out: arg('out'), force: process.argv.includes('--force') });
  for (const [p, e] of Object.entries(st.errors)) console.log(`::warning::Port visits, ${p}: ${e}`);
  for (const u of st.unknown) console.log(`::warning::Port visits, not recognized and left out: ${u}`);
  if (result) console.log(`${result.visits.length} visits, newest: ${result.sightings.slice(0, 3).map((s) => `${s.name} ${s.place} ${s.t} ${s.status}`).join('; ')}`);
}
