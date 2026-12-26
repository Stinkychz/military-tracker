#!/usr/bin/env node
// Automatic accuracy checks for everything the map shows. Finds records that contradict themselves, each other or the
// physical world. It cannot tell whether a source is right: that needs a person or an outside comparison.
// Usage: node checks/check.mjs [--static data] [--live _live] [--out _live/checks.json] [--strict]
//   --strict  exit 1 when the hand-made files in --static have an error (used on pull requests)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { km, validPos } from '../recorder/lib/geo.mjs';

const DAY = 86400e3;
const SHIP = new Set(['carrier', 'amphib', 'surface', 'sub', 'support', 'ship']);
const MOVING = new Set(['deployed', 'underway', 'transit']);
const MAX_KT = { ship: 60, air: 1500 };

// One bit per 0.1-degree cell, south-west corner first. Set only when the whole cell is land in Natural Earth's 1:10m
// map (public domain), so coasts, harbours and river mouths never count. Lakes and rivers do count as land.
let grid;
export function inland(lat, lon) {
  grid ||= zlib.gunzipSync(fs.readFileSync(new URL('./land.bin.gz', import.meta.url)));
  const x = Math.min(3599, Math.floor((lon + 180) * 10)), y = Math.min(1799, Math.floor((lat + 90) * 10)), i = y * 3600 + x;
  return (grid[i >> 3] >> (7 - (i & 7)) & 1) === 1;
}

const list = (x) => (Array.isArray(x) ? x : []); // some files use these names for other shapes
const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const plain = (s) => (s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const shipName = (s) => plain(s).replace(/^(future )?(uss|usns|uscgc|hms|hmas|hmcs|hnlms|cns|rfs|js|roks|ins|brp|fs|fgs|tcg|hs|esps) /, '');
const words = (s) => new Set(plain(s).split(' ').filter((w) => w.length > 3));
const overlap = (a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(1, Math.min(A.size, B.size)); };
// The day in a news address is when the story ran, so a position cannot be dated after it.
const urlDay = (u) => { const m = /\/(20\d\d)[/-](\d\d)[/-](\d\d)(?=\/|-|$)/.exec(u || ''); const d = m && `${m[1]}-${m[2]}-${m[3]}`; return d && !Number.isNaN(Date.parse(d)) ? d : null; };

/** files: {name: parsed JSON}. Returns [{level, file, id, rule, text}]. */
export function checkStatic(files, now = Date.now()) {
  const found = [], add = (level, file, id, rule, text) => found.push({ level, file, id, rule, text });
  const tomorrow = new Date(now + DAY).toISOString().slice(0, 10); // a day's grace for places ahead of UTC
  const all = [];
  for (const [file, data] of Object.entries(files)) {
    if (!Array.isArray(data)) continue;
    const seen = new Set();
    for (const r of data) {
      const id = r?.id || '';
      const err = (rule, text) => add('error', file, id, rule, text), warn = (rule, text) => add('warning', file, id, rule, text);
      if (!r || typeof r !== 'object') { err('shape', 'Not a record.'); continue; }
      if (id) { if (seen.has(id)) err('id-twice', 'The id is used twice in this file.'); seen.add(id); }
      all.push({ ...r, id, file, day: r.asOf || r.date || '' });
      const spots = [[r, 'position'], ...list(r.zones).map((z) => [z, `zone "${z.name}"`]), ...list(r.track).map((t) => [t, `earlier position ${t.date}`])];
      for (const [p, what] of spots) {
        if (!('lat' in p) || (p.lat === null && p.lon === null)) continue;
        if (!validPos(p.lat, p.lon)) err('position', `The ${what} is not a valid latitude and longitude.`);
        else if (SHIP.has(r.kind) && !(p === r && r.precision === 'port') && inland(p.lat, p.lon)) err('ship-on-land', `The ${what} (${p.lat}, ${p.lon}) is well inland.`);
        if ('radiusKm' in p && p.radiusKm !== null && !(p.radiusKm > 0)) err('radius', `The ${what} has no usable radius.`);
      }
      for (const u of [r.url, ...[...list(r.sources), ...list(r.signals), ...list(r.because), ...list(r.track)].map((x) => x.url)]) {
        if (u !== undefined && !/^https:\/\/[^\s/]+\.[^\s/]+/.test(u)) err('source', `Not a usable source link: ${JSON.stringify(u)}`);
      }
      if (('asOf' in r || 'date' in r || 'lat' in r) && !r.url && !list(r.sources).length && !list(r.signals).length && !list(r.because).length) err('source', 'No source link.');
      for (const d of [r.asOf, r.date, ...list(r.track).map((t) => t.date)]) {
        if (d === undefined) continue;
        if (!isDay(String(d).slice(0, 10))) err('date', `Not a real date: ${JSON.stringify(d)}`);
        else if (String(d).slice(0, 10) > tomorrow) err('future', `Dated ${d}, which has not happened yet.`);
      }
      const day = isDay(String(r.asOf || r.date).slice(0, 10)) ? String(r.asOf || r.date).slice(0, 10) : null;
      if (day) {
        const story = urlDay(r.url), age = Math.floor((now - Date.parse(day)) / DAY);
        if (story && Date.parse(day) - Date.parse(story) > DAY) err('after-source', `Dated ${day}, but its source ran on ${story}.`);
        if (MOVING.has(r.status) && SHIP.has(r.kind) && age > 30) warn('stale', `Shown as ${r.status}, but last reported ${age} days ago.`);
        else if (r.status && r.kind !== 'event' && age > 90) warn('stale', `Last reported ${age} days ago.`);
        const way = [...list(r.track), { ...r, date: day }].filter((p) => isDay(p.date) && validPos(p.lat, p.lon));
        for (let i = 1; i < way.length; i++) {
          const [a, b] = [way[i - 1], way[i]];
          if (b.date < a.date) { err('track-order', `Earlier positions are out of order: ${a.date} comes before ${b.date}.`); continue; }
          const d = km(a.lat, a.lon, b.lat, b.lon) - (r.radiusKm || 0), days = (Date.parse(b.date) - Date.parse(a.date)) / DAY + 1;
          if (SHIP.has(r.kind) && d / days > 1300) err('too-fast', `${Math.round(d)} km between ${a.date} and ${b.date} is too fast for a ship.`);
        }
      }
      if (r.precision === 'port' && r.radiusKm > 10) warn('port-radius', `Said to be at a port, but the circle is ${r.radiusKm} km.`);
      if (list(r.outcomes).length) {
        const sum = r.outcomes.reduce((n, o) => n + o.p, 0);
        if (Math.abs(sum - 1) > 0.011 || r.outcomes.some((o) => !(o.p >= 0 && o.p <= 1))) err('odds', `The chances add up to ${Math.round(sum * 100)}%.`);
        if (r.windowDays && r.windowEnds && (Date.parse(r.windowEnds) - Date.parse(day)) / DAY !== r.windowDays) warn('window', `The window does not end ${r.windowDays} days after ${day}.`);
        if (r.windowEnds && Date.parse(r.windowEnds) < now) warn('window', 'The forecast window has ended, so it needs a result.');
      }
    }
  }
  pairs(all, add);
  return found;
}

function pairs(all, add) {
  const replaced = new Set(all.map((r) => r.replaces).filter(Boolean));
  const live = all.filter((r) => !replaced.has(r.id));
  const by = (list, key) => { const m = new Map(); for (const r of list) { const k = key(r); if (k) m.set(k, [...(m.get(k) || []), r]); } return [...m.values()].filter((l) => l.length > 1); };
  const ships = live.filter((r) => SHIP.has(r.kind) && r.name);
  const told = new Set();
  for (const l of [...by(ships, (r) => r.hull && `${r.country} ${plain(r.hull)}`), ...by(ships, (r) => `${r.country} ${shipName(r.name)}`)]) {
    const key = l.map((r) => r.file + r.id).sort().join(); if (told.has(key)) continue; told.add(key);
    const apart = Math.round(Math.max(...l.map((r) => km(l[0].lat, l[0].lon, r.lat, r.lon))));
    add('error', l[1].file, l[1].id, 'ship-twice', `${l[1].name} is also ${l[0].file} ${l[0].id}, ${apart} km away.`);
  }
  // Ships said to be in the same port should be near each other, or one of the points is wrong.
  for (const l of by(live.filter((r) => r.precision === 'port'), (r) => plain(r.place))) for (const r of l.slice(1)) {
    const d = km(l[0].lat, l[0].lon, r.lat, r.lon);
    if (d > 10) add('warning', r.file, r.id, 'same-place', `"${r.place}" is ${Math.round(d)} km from where ${l[0].id} puts it.`);
  }
  const bases = live.filter((r) => /(^|-)bases(-\w+)?\.json$/.test(r.file) && validPos(r.lat, r.lon));
  for (let i = 0; i < bases.length; i++) for (const b of bases.slice(i + 1)) {
    const a = bases[i], d = km(a.lat, a.lon, b.lat, b.lon);
    if (a.file !== b.file && (a.id === b.id || d < 0.5)) add('warning', b.file, b.id, 'base-twice', `Also ${a.id} in ${a.file}, ${d.toFixed(1)} km away. Draw one marker.`);
  }
  const events = live.filter((r) => (r.kind === 'event' || r.conflictId) && r.day && validPos(r.lat, r.lon)).map((r) => ({ ...r, label: r.title || r.name }));
  for (let i = 0; i < events.length; i++) for (let j = i + 1; j < events.length; j++) {
    const [a, b] = [events[i], events[j]];
    if (a.day.slice(0, 10) === b.day.slice(0, 10) && km(a.lat, a.lon, b.lat, b.lon) < 150 && overlap(a.label, b.label) >= 0.6) add('error', b.file, b.id, 'event-twice', `"${b.label}" looks like the same event as ${a.file} ${a.id}.`);
  }
}

/** The recorder's live.json and today's track files. `hold` lists assets whose latest position should not be drawn. */
export function checkLive(live, tracks = [], now = Date.now()) {
  const found = [], hold = new Set(), t0 = now / 1000;
  const add = (level, id, rule, text, h) => { found.push({ level, file: 'live.json', id, rule, text }); if (h) hold.add(id); };
  const past = new Map();
  for (const tr of tracks) for (const [id, a] of Object.entries(tr?.assets || {})) past.set(id, [...(past.get(id) || []), ...(a.p || [])]);
  for (const [id, a] of Object.entries(live?.assets || {})) {
    const kind = a.kind === 'ship' ? 'ship' : 'air';
    if (/^[@\s]+$/.test(a.name || '')) add('warning', id, 'no-name', 'The callsign is only filler characters; show it as unknown.');
    if (!a.p) continue;
    const [t, lat, lon, , kt] = a.p;
    if (!validPos(lat, lon)) { add('error', id, 'position', 'Not a valid latitude and longitude.', true); continue; }
    if (t > t0 + 600) add('error', id, 'future', 'The position is timed in the future.', true);
    if (kt > MAX_KT[kind]) add('error', id, 'too-fast', `Reports ${kt} knots.`, true);
    if (kind === 'ship' && inland(lat, lon)) add('warning', id, 'ship-on-land', 'Well inland: on a lake or river, or a wrong position.');
    const prev = (past.get(id) || []).filter((p) => p[0] < t).sort((x, y) => y[0] - x[0])[0];
    if (prev) {
      const d = km(prev[1], prev[2], lat, lon), kts = d / 1.852 / Math.max(1 / 60, (t - prev[0]) / 3600);
      if (d > (kind === 'ship' ? 5 : 40) && kts > MAX_KT[kind]) add('error', id, 'jump', `Jumped ${Math.round(d)} km in ${Math.round((t - prev[0]) / 60)} min: a wrong position now or before, or two assets sharing one identity.`, true);
    }
  }
  return { found, hold: [...hold] };
}

const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new Error(`${f}: ${e.message}`); } };

function main() {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : null; };
  const [fixed, liveDir, out] = [arg('static') || 'data', arg('live'), arg('out')], now = Date.now();
  const files = {}, broken = [];
  for (const f of fs.existsSync(fixed) ? fs.readdirSync(fixed).filter((n) => n.endsWith('.json')).sort() : []) {
    try { files[f] = read(path.join(fixed, f)); } catch (e) { broken.push({ level: 'error', file: f, id: '', rule: 'json', text: e.message }); }
  }
  const fixedFound = [...broken, ...checkStatic(files, now)];
  let live = { found: [], hold: [] }, assets = 0;
  if (liveDir) {
    const l = read(path.join(liveDir, 'live.json')), day = path.join(liveDir, 'tracks', new Date(now).toISOString().slice(0, 10));
    const tracks = fs.existsSync(day) ? fs.readdirSync(day).filter((n) => n.endsWith('.json')).map((n) => read(path.join(day, n))) : [];
    live = checkLive(l, tracks, now); assets = Object.keys(l?.assets || {}).length;
  }
  const items = [...fixedFound, ...live.found], errors = items.filter((x) => x.level === 'error').length;
  const records = Object.values(files).reduce((n, d) => n + (Array.isArray(d) ? d.length : 0), 0);
  if (out) fs.writeFileSync(out, JSON.stringify({ v: 1, generated: Math.floor(now / 1000), checked: { records, live: assets }, errors, warnings: items.length - errors, hold: live.hold, items }));
  for (const x of items) console.log(`${x.level.toUpperCase()} ${x.file} ${x.id} [${x.rule}] ${x.text}`);
  console.log(`${records} records and ${assets} live assets checked: ${errors} errors, ${items.length - errors} warnings`);
  if (process.argv.includes('--strict') && fixedFound.some((x) => x.level === 'error')) process.exit(1);
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
