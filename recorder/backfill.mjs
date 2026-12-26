#!/usr/bin/env node
// Rebuilds one UTC day of military flights from an unpacked adsb.lol daily archive (ODbL 1.0).
// Usage: node recorder/backfill.mjs --src <unpacked dir> --day YYYY-MM-DD --out <dir>
// Unlike the live recorder this sees every aircraft, so it can check whether receivers near a lost signal were working.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { countryOf } from './lib/country.mjs';
import { dayOf, hourOf, km, validPos } from './lib/geo.mjs';
import { looksLanded, RULES } from './lib/signals.mjs';
import { point, readJson, writeJson } from './lib/store.mjs';

const gunzip = promisify(zlib.gunzip);
const GAP = RULES.air.minSilence, SPACING = 120, BIN = 600, CELL = 2;
export class Coverage { // lowest altitude heard per 2-degree cell per 10 minutes, from all aircraft, with who heard it
  constructor(start) { this.start = start; this.low = new Map(); }
  key(t, lat, lon) { return (Math.floor((t - this.start) / BIN) * 90 + Math.min(89, Math.floor((lat + 90) / CELL))) * 180 + (Math.floor((lon + 180) / CELL) % 180); }
  add(hex, t, lat, lon, alt) {
    const k = this.key(t, lat, lon), v = this.low.get(k);
    if (!v) this.low.set(k, [alt, hex, Infinity]);
    else if (hex === v[1]) { if (alt < v[0]) v[0] = alt; }
    else if (alt < v[0]) { v[2] = v[0]; v[0] = alt; v[1] = hex; }
    else if (alt < v[2]) v[2] = alt;
  }
  /** Was another aircraft at or below this height heard close by in the 20 minutes after t? */
  heardNear(hex, t, lat, lon, alt) {
    for (let b = 0; b <= 2; b++) {
      const v = this.low.get(this.key(t + b * BIN, lat, lon));
      if (v && (v[1] === hex ? v[2] : v[0]) <= alt + 2000) return true;
    }
    return false;
  }
}

export function parseTrace(j) {
  const mil = ((j.dbFlags || 0) & 1) === 1;
  const pts = [];
  let call = '';
  for (const r of j.trace || []) {
    const [dt, lat, lon, alt, gs, trk, , rate, ac, src] = r;
    if (!validPos(lat, lon)) continue;
    if (ac?.flight) call = ac.flight.trim();
    const ground = alt === 'ground';
    pts.push({ t: Math.round(j.timestamp + dt), lat, lon, alt: ground ? 0 : Number.isFinite(alt) ? alt : null, kt: Number.isFinite(gs) ? Math.round(gs) : null,
      hdg: Number.isFinite(trk) ? Math.round(trk) : null, rate: Number.isFinite(rate) ? rate : null, flag: (ground ? 'g' : '') + (src === 'mlat' ? 'm' : /^tis/.test(src || '') ? 't' : '') });
  }
  return { mil, pts, meta: { name: call, type: j.t || '', reg: j.r || '', op: j.ownOp || '', country: countryOf(j.icao), kind: 'air' } };
}

export function dayEvents(hex, meta, pts, cov, dayEnd, open) {
  const id = 'ac-' + hex, name = meta.name || meta.reg, events = [];
  const lose = (p) => {
    const landed = looksLanded(p, p.rate);
    const ev = ['From the full daily archive']; let reading;
    if (landed) { reading = 'likely_landed'; ev.push(landed[0].toUpperCase() + landed.slice(1)); }
    else if (cov.heardNear(hex, p.t, p.lat, p.lon, p.alt ?? 40000)) { reading = 'unexplained'; ev.push('Another aircraft at a similar or lower height was heard nearby in the next 20 minutes, so receivers there were working'); }
    else { reading = 'likely_coverage'; ev.push('No other aircraft at a similar or lower height was heard nearby in the next 20 minutes, so receivers probably could not reach it'); }
    return { id: `lost-${id}-${p.t}`, t: p.t, type: 'signal_lost', asset: id, name, lat: p.lat, lon: p.lon, reading, evidence: ev, pair: null, gapSec: null, provisional: false };
  };
  const back = (l, p) => {
    const gap = p.t - l.t, d = km(l.lat, l.lon, p.lat, p.lon), ev = [`Heard again after ${Math.round(gap / 60)} min, ${Math.round(d)} km from where it was last seen`];
    if (d / 1.852 / (gap / 3600) > RULES.air.maxKt) ev.push('Too far to have travelled in that time, so one of the positions or its identity is probably wrong');
    return { id: `back-${id}-${p.t}`, t: p.t, type: 'signal_returned', asset: id, name, lat: p.lat, lon: p.lon, reading: l.reading, evidence: ev, pair: l.id, gapSec: gap, provisional: false };
  };
  if (!pts.length) return { events, open };
  if (open) { events.push(back(open, pts[0])); open = null; }
  for (let i = 1; i < pts.length; i++) if (pts[i].t - pts[i - 1].t >= GAP) { const l = lose(pts[i - 1]); events.push(l, back(l, pts[i])); }
  const last = pts.at(-1);
  if (dayEnd - last.t >= GAP) { const l = lose(last); events.push(l); open = { id: l.id, t: l.t, lat: l.lat, lon: l.lon, reading: l.reading }; }
  else open = { id: `lost-${id}-${last.t}`, t: last.t, lat: last.lat, lon: last.lon, reading: 'cannot_tell', edge: true };
  return { events, open };
}

function* walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) yield* walk(f); else if (/^trace_full_.*\.json$/.test(e.name)) yield f; } }

async function main() {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
  const [src, day, out] = [arg('src'), arg('day'), arg('out')];
  const start = Date.parse(day + 'T00:00:00Z') / 1000, end = start + 86400;
  const cov = new Coverage(start), mil = [];
  let files = 0, bad = 0;
  const it = walk(src);
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let n = it.next(); !n.done; n = it.next()) {
      try {
        const buf = await fs.promises.readFile(n.value);
        const j = JSON.parse(buf[0] === 0x1f ? await gunzip(buf) : buf);
        const r = parseTrace(j); files++;
        const pts = r.pts.filter((p) => p.t >= start && p.t < end);
        for (const p of pts) cov.add(j.icao, p.t, p.lat, p.lon, p.alt ?? 40000);
        if (r.mil && !j.icao.startsWith('~') && r.meta.type !== 'TWR' && pts.length) mil.push([j.icao, r.meta, pts]);
      } catch { bad++; }
    }
  }));
  if (files < 5000 || bad > files / 20) throw new Error(`Archive looks incomplete: ${files} aircraft read, ${bad} unreadable`);
  if (!mil.length) throw new Error(`No military aircraft found for ${day}`);
  const openFile = path.join(out, 'state', 'open.json');
  const saved = readJson(openFile, { day: null, open: {} });
  const prev = saved.day === dayOf(start - 86400) ? saved.open : {}; // only carry on from the day just before
  const open = {}, events = [], hours = {};
  for (const [hex, meta, pts] of mil) {
    const r = dayEvents(hex, meta, pts, cov, end, prev[hex] && start + 86400 - prev[hex].t < 3 * 86400 ? edge(prev[hex], pts[0]) : null);
    events.push(...r.events); if (r.open) open[hex] = r.open;
    let last = -Infinity;
    pts.forEach((p, i) => {
      const next = pts[i + 1];
      if (p.t - last < SPACING && next && next.t - p.t < GAP) return; // keep both ends of every gap
      last = p.t;
      const h = (hours[hourOf(p.t)] ||= { v: 1, start: Math.floor(p.t / 3600) * 3600, assets: {} });
      (h.assets['ac-' + hex] ||= { ...meta, p: [] }).p.push(point({ ...p, lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4) }));
    });
  }
  for (const [hex, o] of Object.entries(prev)) if (!open[hex] && end - o.t < 3 * 86400 && !mil.some((m) => m[0] === hex)) open[hex] = o;
  for (const [h, j] of Object.entries(hours)) writeJson(path.join(out, 'tracks', day, h + '.json'), j);
  writeJson(path.join(out, 'events', day + '.json'), events.sort((a, b) => a.t - b.t));
  writeJson(openFile, { day, open });
  const by = {}; for (const e of events) { const k = e.type + ':' + e.reading; by[k] = (by[k] || 0) + 1; }
  console.log(JSON.stringify({ day, aircraftRead: files, unreadable: bad, military: mil.length, points: Object.values(hours).reduce((s, h) => s + Object.values(h.assets).reduce((q, a) => q + a.p.length, 0), 0), events: by }));
}
/** An aircraft still flying at midnight has only gone silent if the next day starts with a real gap. */
const edge = (o, first) => (o.edge && first.t - o.t < GAP ? null : o);
if (import.meta.url === 'file://' + path.resolve(process.argv[1] || '')) await main();
