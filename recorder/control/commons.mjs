#!/usr/bin/env node
// Areas of control for wars that have a map on Wikimedia Commons which volunteers keep up to date.
// Each new version of the picture is read once: its colors say who holds what. Older versions give the past, a few in each run.
// Usage: node recorder/control/commons.mjs --state _live/state/control-commons.json --out _live/control [--force] [--most 8] [--budget 60]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { steadyFetch } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { country } from './outlines.mjs';
import { countryGrid, gridEdges, overlap, pieces, readAreas, readPng } from './raster.mjs';
import { areas, bearing, distanceKm, ringKm2 } from './shapes.mjs';
import { putInIndex } from './ukraine.mjs';
import { MAPS } from './maps.mjs';

const API = 'https://commons.wikimedia.org/w/api.php', HOSTS = /^(upload|thumb|commons)\.wikimedia\.org$/, EVERY = 6 * 3600e3, DAY = 864e5;
const AGENT = 'open-source-military-tracker/1.0 (automated, open source; control maps, four times a day)';
const plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

async function get(url) {
  if (!HOSTS.test(new URL(url).host)) throw new Error(`unexpected address ${new URL(url).host}`);
  const r = await steadyFetch(url, { headers: { 'User-Agent': AGENT } }, { timeout: 30000 });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
  return Buffer.from(await r.arrayBuffer());
}
export const askFor = (file, more = {}) => `${API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, titles: `File:${file}`, prop: 'imageinfo', iiprop: 'timestamp|url|sha1|extmetadata', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist', iilimit: 50, iiurlwidth: 1280, ...more })}`;

/** The versions of a map, newest first. `deep` also asks for those before the last 50. */
async function versionsOf(file, deep) {
  const out = []; let more = {};
  for (let page = 0; page < (deep ? 12 : 1) && more; page++) {
    if (page) await wait(1000);
    const a = JSON.parse(await get(askFor(file, more)));
    out.push(...(a.query?.pages?.[0]?.imageinfo || [])); more = a.continue?.iistart ? { iistart: a.continue.iistart, continue: a.continue.continue } : null;
  }
  return { list: out.filter((v) => v.thumburl && !v.filehidden), whole: !more };
}

/** The versions worth reading: the newest, one a week for 90 days, and one a month before that. Newest first. */
export function choose(versions, now) {
  const seen = new Set(), out = [];
  for (const v of [...versions].sort((a, b) => b.timestamp.localeCompare(a.timestamp))) {
    const age = (now - Date.parse(v.timestamp)) / DAY, slot = !out.length ? 'newest' : age < 90 ? `w${Math.floor(Date.parse(v.timestamp) / DAY / 7)}` : v.timestamp.slice(0, 7);
    if (!seen.has(slot)) { seen.add(slot); out.push(v); }
  }
  return out;
}

const pack = (cells) => zlib.deflateSync(Buffer.from(Uint8Array.from(cells, (c) => (c < 0 ? 255 : c)))).toString('base64');
const unpack = (s) => Int8Array.from(zlib.inflateSync(Buffer.from(s, 'base64')), (c) => (c === 255 ? -1 : c));
const plain = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);

/** Reads one picture, or says why it can't be used. */
export function read(map, buf, grid, outline) {
  const [w, e, n, s] = map.view, fit = [-w / (e - w), 1 / (e - w), n / (n - s), -1 / (n - s)], png = readPng(buf);
  const ok = overlap(png, fit, map.check ? country(map.check) : outline, map.colors, map.step * 4);
  if (ok < map.fits) throw new Error(`the picture no longer lines up with the outline for ${map.id} (${ok.toFixed(3)})`);
  const r = readAreas(png, fit, grid, map.colors, map);
  if (r.filled < 0.85) throw new Error(`only ${Math.round(r.filled * 100)}% of the picture has a known color`);
  return r;
}

/** Everything the map page needs from the readings: { date: cells }. */
export function build(map, grid, readings) {
  const names = [...new Set(map.colors.map((c) => c[0]).filter(Boolean))], dates = Object.keys(readings).sort(), latest = dates.at(-1);
  const rows = Array.from({ length: grid.h }, (_, j) => { const y = grid.lat + j * grid.step; return ringKm2([[0, y], [grid.step, y], [grid.step, y + grid.step], [0, y + grid.step], [0, y]]); });
  const size = (c) => rows[Math.floor(c / grid.w)], tol = grid.step;
  let whole = 0; for (let c = 0; c < grid.land.length; c++) if (grid.land[c]) whole += size(c);
  const files = {}, steps = [];
  for (const d of dates) {
    const cells = readings[d], sum = Object.fromEntries([...names, 'contested'].map((n) => [n, 0]));
    cells.forEach((v, c) => { if (v >= 0) sum[names[v]] += size(c); });
    const k = Object.fromEntries(Object.entries(sum).map(([n, v]) => [n, Math.round(v)])), a = areas(gridEdges(grid, (c) => (cells[c] < 0 ? null : names[cells[c]])), (x) => x, { tol, attacker: map.attacker });
    files[d] = { date: d, areas: Object.fromEntries(Object.keys(sum).map((n) => [n, a.areas[n] || []])), front: a.front, share: Object.fromEntries(Object.entries(k).map(([n, v]) => [n, +(v / whole * 100).toFixed(2)])), km2: k };
    steps.push({ date: d, ...k });
  }
  const gained = (from, to) => names.filter((n) => n !== 'contested').flatMap((side) => {
    const a = readings[from], b = readings[to], v = names.indexOf(side), won = new Uint8Array(b.length);
    for (let c = 0; c < b.length; c++) won[c] = b[c] === v && a[c] !== v && a[c] >= 0 ? 1 : 0;
    const list = pieces(grid, won);
    if (!list.length) return [];
    const root = new Int32Array(b.length).fill(-1); list.forEach((p, i) => { for (const c of p) root[c] = i; });
    const shapes = areas(gridEdges(grid, (c) => (root[c] < 0 ? null : root[c])), (x) => x, { tol }).areas;
    const patches = list.map((p, i) => {
      const old = [0, 0, 0], fresh = [0, 0, 0];
      for (const c of p) for (const [u, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = c % grid.w + u, y = Math.floor(c / grid.w) + z, n = y * grid.w + x;
        if (x < 0 || y < 0 || x >= grid.w || y >= grid.h || root[n] === i || b[n] < 0) continue;
        const s = a[n] === v ? old : b[n] !== v ? fresh : null;
        if (s) { s[0] += x; s[1] += y; s[2]++; }
      }
      const mid = (s) => [grid.lon + (s[0] / s[2] + 0.5) * grid.step, grid.lat + (s[1] / s[2] + 0.5) * grid.step], known = old[2] && fresh[2] && distanceKm(mid(old), mid(fresh)) > 2;
      const km2 = Math.round(p.reduce((n, c) => n + size(c), 0));
      // No army takes a fiftieth of a country in one step often. Mostly the volunteers changed how they color empty land.
      return { km2, ...(km2 > whole * 0.02 ? { maybeRedrawn: true } : {}), toward: known ? bearing(mid(old), mid(fresh)) : null, polygons: shapes[i] || [] };
    }).sort((x, y) => y.km2 - x.km2);
    return [{ from, to, side, km2: patches.reduce((n, p) => n + p.km2, 0), patches }];
  });
  // Compare with the last version that was already up on that day, since a map changes only when someone updates it.
  const moves = [];
  for (const days of [7, 30, 90]) { const from = dates.filter((d) => d <= plus(latest, -days)).at(-1); if (from) moves.push(...gained(from, latest).map((m) => ({ days, ...m }))); }
  for (let i = 1; i < dates.length; i++) moves.push(...gained(dates[i - 1], dates[i]));
  return { dates, latest, files, moves, steps, km2: Math.round(whole) };
}

export function write(dir, map, made, about) {
  const own = path.join(dir, map.id);
  for (const [d, f] of Object.entries(made.files)) writeJson(path.join(own, d + '.json'), f);
  for (const n of fs.readdirSync(own)) if (/^\d{4}-\d\d-\d\d\.json$/.test(n) && !made.files[n.slice(0, 10)]) fs.rmSync(path.join(own, n));
  writeJson(path.join(own, 'moves.json'), { v: 1, war: map.id, latest: made.latest, moves: made.moves, steps: made.steps });
  putInIndex(dir, {
    id: map.id, sides: Object.fromEntries(Object.entries(map.sides).map(([k, v]) => [k, { tone: 'other', ...v }])), area: map.area, attacker: map.attacker, defender: map.defender, precision: 'approx',
    source: `Wikimedia Commons, "${map.file}", by ${about.artist || 'volunteers'} and others`, url: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(map.file.replaceAll(' ', '_'))}`, license: about.license, licenseUrl: about.licenseUrl,
    note: 'Read by color from a map volunteers draw from news and social media reports, so it shows wide areas of control, not a surveyed line. Each date is the day a version of the map was posted. Shares are of the whole country; large parts may be empty desert or forest that no one patrols.' + (map.note ? ' ' + map.note : ''),
    checked: about.checked, km2: made.km2, dates: made.dates, labels: {}, latest: made.latest,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => (process.argv.includes('--' + n) ? process.argv[process.argv.indexOf('--' + n) + 1] : null);
  const st = readJson(arg('state'), { v: 1, maps: {} }), now = Date.now(), force = process.argv.includes('--force');
  let left = +arg('most') || 8;
  // Every map's newest version comes first, and the past after that.
  const fresh = MAPS.some((m) => !st.maps[m.id]?.lastTry);
  // Commons asks for a pause when it has had enough. Then everything waits half an hour.
  const hold = (e) => { if (/HTTP 429/.test(e.message)) { st.holdUntil = now + 1800e3; left = 0; } };
  if (now < (st.holdUntil || 0) && !force) process.exit(0);
  for (const map of [...MAPS].sort((a, b) => (st.maps[a.id]?.lastTry || 0) - (st.maps[b.id]?.lastTry || 0))) {
    const s = (st.maps[map.id] ||= { lastTry: 0, readings: {}, bad: {}, more: true });
    if (!force && now - s.lastTry < (s.error ? 3600e3 : EVERY) - 5 * 60e3 && !s.more) continue;
    if (Date.now() - now > (+arg('budget') || 60) * 1000 || left <= 0) break;
    s.lastTry = now;
    try {
      const { list: versions, whole } = await versionsOf(map.file, !s.deep && !fresh);
      if (!versions.length) throw new Error('Commons lists no versions of the map');
      const meta = versions[0].extmetadata || {}, outline = country(map.outline), grid = countryGrid(outline, map.step), usable = versions.filter((v) => v.timestamp >= (map.since || '') && v.timestamp < (map.until || '9')), want = choose(usable, now);
      if (!want.length) throw new Error('no version of the map fits the dates it is set up for');
      if (!/^(CC0|CC BY|Public domain)/i.test(meta.LicenseShortName?.value || '')) throw new Error(`the map's licence is now "${plain(meta.LicenseShortName?.value)}"`);
      let news = 0;
      for (const v of want) {
        const day = v.timestamp.slice(0, 10);
        if (s.readings[day]?.sha === v.sha1 || s.bad[v.sha1]) continue;
        if ((fresh && v !== want[0]) || left-- <= 0 || Date.now() - now > (+arg('budget') || 60) * 1000) break;
        await wait(1500);
        let buf; try { buf = await get(v.thumburl); } catch (e) { if (/HTTP (404|400)/.test(e.message)) { s.bad[v.sha1] = e.message; continue; } if (v === want[0]) throw e; hold(e); console.log(`::warning::control: ${map.id} ${day} not fetched: ${e.message}`); break; }
        try { s.readings[day] = { sha: v.sha1, cells: pack(read(map, buf, grid, outline).cells) }; news++; console.log(`control: read ${map.id} ${day}`); }
        // An unreadable old version is skipped for good. An unreadable newest one is a problem to report.
        catch (e) { s.bad[v.sha1] = e.message; console.log(`::warning::control: ${map.id} ${day}: ${e.message}`); }
      }
      // Weekly readings thin out to monthly as they age. Readings older than this list stay, since the list is only the last 50 versions.
      const good = new Set(want.map((v) => v.timestamp.slice(0, 10))), first = want.at(-1).timestamp.slice(0, 10);
      for (const d of Object.keys(s.readings)) if (!good.has(d) && d >= first) { delete s.readings[d]; news++; }
      s.more = want.some((v) => s.readings[v.timestamp.slice(0, 10)]?.sha !== v.sha1 && !s.bad[v.sha1]);
      if (!s.more && whole) s.deep = true;
      s.error = s.bad[want[0].sha1] ? `the newest version, ${want[0].timestamp.slice(0, 10)}, can't be read: ${s.bad[want[0].sha1]}` : usable.length < versions.length && map.until && versions[0].timestamp >= map.until ? `a newer version, ${versions[0].timestamp.slice(0, 10)}, has to be fitted by hand` : null;
      const about = { artist: plain(meta.Artist?.value), license: plain(meta.LicenseShortName?.value), licenseUrl: /^https:\/\/creativecommons\.org\//.test(meta.LicenseUrl?.value || '') ? meta.LicenseUrl.value : null, checked: new Date(now).toISOString() };
      if (Object.keys(s.readings).length) write(arg('out'), map, build(map, grid, Object.fromEntries(Object.entries(s.readings).map(([d, r]) => [d, unpack(r.cells)]))), about);
      s.lastOk = now;
    } catch (e) { hold(e); s.error = String(e.message || e).slice(0, 200); console.log(`::warning::control: ${map.id} failed: ${s.error}`); }
  }
  writeJson(path.join(arg('out'), 'status.json'), Object.fromEntries(Object.entries(st.maps).map(([id, s]) => [id, { lastOk: s.lastOk ? new Date(s.lastOk).toISOString() : null, error: s.error || null }])));
  writeJson(arg('state'), st);
}
