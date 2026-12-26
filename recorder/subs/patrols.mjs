#!/usr/bin/env node
// Finds flights by submarine-hunting aircraft that worked low over open sea, from the recorded aircraft tracks.
// This is a clue that a crew was searching or training there. It never means a submarine was found.
// Usage: node recorder/subs/patrols.mjs --data _site/data
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { iso, km } from '../lib/geo.mjs';
import { listDays, readJson, writeJson } from '../lib/store.mjs';

// ICAO type codes as adsb.lol gives them.
export const HUNTERS = { P8: 'P-8 Poseidon', P1: 'Kawasaki P-1', P3: 'P-3 Orion', ATLA: 'Atlantique 2' };
const SOURCE = { source: 'adsb.lol', url: 'https://www.adsb.lol/', license: 'ODbL 1.0' };
const GAP = 90 * 60;        // a longer silence starts a new flight
const COUNT_AT_MOST = 300;  // seconds credited between two readings, so silence is not counted as time on station
const LOW_FT = 10000;
const MIN_LOW = 20 * 60, MIN_TURN = 720; // two full circles: more than one approach or turn for home

// One bit per 0.1-degree cell, south-west corner first, set where there is no land at all within about 45 km. Made from
// Natural Earth's 1:10m land map (public domain). checks/land.bin.gz can't be used: it leaves out narrow islands such as Okinawa.
let sea;
export function offshore(lat, lon) {
  sea ||= zlib.gunzipSync(fs.readFileSync(new URL('./offshore.bin.gz', import.meta.url)));
  const x = Math.floor((((lon + 180) % 360 + 360) % 360) * 10) % 3600, y = Math.min(1799, Math.max(0, Math.floor((lat + 90) * 10))), i = y * 3600 + x;
  return (sea[i >> 3] >> (7 - (i & 7)) & 1) === 1;
}

export function flights(points) {
  const out = [];
  for (const p of [...points].sort((a, b) => a[0] - b[0])) {
    const f = out.at(-1);
    if (f && p[0] - f.at(-1)[0] < GAP) { if (p[0] > f.at(-1)[0]) f.push(p); } else out.push([p]);
  }
  return out;
}

/** points: [t, lat, lon, altFt, kt, heading]. Returns the low work at sea, or null when there was too little. */
export function lowWork(points) {
  let sec = 0, turn = 0;
  const at = [], low = (p) => Number.isFinite(p[3]) && p[3] > 0 && p[3] <= LOW_FT && offshore(p[1], p[2]);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dt = b[0] - a[0];
    if (!low(a) || !low(b)) continue;
    sec += Math.min(dt, COUNT_AT_MOST);
    if (dt <= COUNT_AT_MOST && Number.isFinite(a[5]) && Number.isFinite(b[5])) turn += Math.abs(((b[5] - a[5] + 540) % 360) - 180);
    if (at.at(-1) !== a) at.push(a);
    at.push(b);
  }
  if (sec < MIN_LOW || turn < MIN_TURN) return null;
  // Averaged as directions, so an area across the 180th meridian is not placed on the other side of the world.
  const rad = Math.PI / 180, v = [0, 0, 0];
  for (const [, la, lo] of at) { v[0] += Math.cos(la * rad) * Math.cos(lo * rad); v[1] += Math.cos(la * rad) * Math.sin(lo * rad); v[2] += Math.sin(la * rad); }
  const lat = Math.atan2(v[2], Math.hypot(v[0], v[1])) / rad, lon = Math.atan2(v[1], v[0]) / rad;
  return {
    lat: +lat.toFixed(2), lon: +lon.toFixed(2), radiusKm: Math.max(10, Math.ceil(Math.max(...at.map((p) => km(lat, lon, p[1], p[2]))))),
    start: iso(at[0][0]), end: iso(at.at(-1)[0]), lowMinutes: Math.round(sec / 60), circles: Math.round(turn / 360),
  };
}

export function findPatrols(assets) {
  const out = [];
  for (const [id, a] of Object.entries(assets)) {
    if (!Object.hasOwn(HUNTERS, a.type)) continue;
    for (const f of flights(a.p)) {
      const w = lowWork(f);
      if (w) out.push({ id: `patrol-${id}-${f[0][0]}`, asset: id, aircraft: HUNTERS[a.type], country: a.country || '', ...w, asOf: w.end, source: SOURCE.source, url: SOURCE.url });
    }
  }
  return out.sort((x, y) => y.start.localeCompare(x.start));
}

export function run(dir, now = Date.now()) {
  const assets = {}, days = listDays(dir);
  for (const d of days) {
    for (let h = 0; h < 24; h++) {
      const j = readJson(path.join(dir, 'tracks', d, String(h).padStart(2, '0') + '.json'), null);
      for (const [id, a] of Object.entries(j?.assets || {})) {
        if (Object.hasOwn(HUNTERS, a.type)) (assets[id] ||= { ...a, p: [] }).p.push(...a.p);
      }
    }
  }
  const out = {
    v: 1, generated: new Date(now).toISOString(), reviewed: false, days,
    note: 'Submarine-hunting aircraft that circled low over open sea. They may have been searching, training or watching ships. It does not mean a submarine was there. Many patrols fly beyond the reach of volunteer receivers, so none shown does not mean none flown.',
    ...SOURCE, patrols: findPatrols(assets),
  };
  writeJson(path.join(dir, 'patrols.json'), out);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[process.argv.indexOf('--data') + 1];
  const r = run(dir);
  console.log(`patrols: ${r.patrols.length} over ${r.days.length} recorded days`);
}
