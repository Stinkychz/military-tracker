import fs from 'node:fs';
import path from 'node:path';
import { dayOf, hourOf, isNewer } from './geo.mjs';

export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}
/** Written beside the target and renamed, so a stopped run can't leave half a file. */
export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(value));
  fs.renameSync(file + '.tmp', file);
}
export const point = (p) => (p.flag ? [p.t, p.lat, p.lon, p.alt, p.kt, p.hdg, p.flag] : [p.t, p.lat, p.lon, p.alt, p.kt, p.hdg]);

/** Adds positions to the hour files they belong to. Returns how many were new. */
export function appendTracks(dir, rows) {
  const byFile = new Map();
  for (const r of rows) {
    const f = path.join(dir, 'tracks', dayOf(r.pos.t), hourOf(r.pos.t) + '.json');
    (byFile.get(f) || byFile.set(f, []).get(f)).push(r);
  }
  let added = 0;
  for (const [f, list] of byFile) {
    const hourStart = Math.floor(list[0].pos.t / 3600) * 3600;
    const j = readJson(f, { v: 1, start: hourStart, assets: {} });
    for (const { id, meta, pos } of list) {
      const a = (j.assets[id] ||= { ...meta, p: [] });
      for (const [k, v] of Object.entries(meta)) if (v) a[k] = v;
      const last = a.p.at(-1);
      if (last && (last[0] >= pos.t || !isNewer(pos, last[0]))) continue; // same reading seen twice
      a.p.push(point(pos)); added++;
    }
    writeJson(f, j);
  }
  return added;
}
export function appendDaily(dir, kind, rows, tOf, idOf) {
  const byDay = new Map();
  for (const r of rows) { const d = dayOf(tOf(r)); (byDay.get(d) || byDay.set(d, []).get(d)).push(r); }
  for (const [d, list] of byDay) {
    const f = path.join(dir, kind, d + '.json');
    const old = readJson(f, []);
    const have = idOf ? new Set(old.map(idOf)) : null;
    writeJson(f, old.concat(idOf ? list.filter((r) => !have.has(idOf(r))) : list).sort((a, b) => tOf(a) - tOf(b)));
  }
}
/** Every asset heard on a day, including those that never gave a position: first and last time, and how many readings. */
export function noteHeard(dir, obs) {
  const byDay = new Map();
  for (const o of obs) { const d = dayOf(o.heardT); (byDay.get(d) || byDay.set(d, []).get(d)).push(o); }
  for (const [d, list] of byDay) {
    const f = path.join(dir, 'heard', d + '.json'), j = readJson(f, {});
    for (const o of list) {
      const a = (j[o.id] ||= { ...o.meta, first: o.heardT, last: o.heardT, readings: 0, withPosition: 0 });
      for (const [k, v] of Object.entries(o.meta)) if (v) a[k] = v;
      a.first = Math.min(a.first, o.heardT); a.last = Math.max(a.last, o.heardT); a.readings++; if (o.pos) a.withPosition++;
    }
    writeJson(f, j);
  }
}
export function listDays(dir, kind = 'tracks') {
  try { return fs.readdirSync(path.join(dir, kind)).map((n) => n.replace('.json', '')).filter((n) => /^\d{4}-\d\d-\d\d$/.test(n)).sort(); }
  catch { return []; }
}
export function prune(dir, keepTrackDays, keepDays, now) {
  const cut = (n) => dayOf(now - n * 86400);
  for (const d of listDays(dir)) if (d < cut(keepTrackDays)) fs.rmSync(path.join(dir, 'tracks', d), { recursive: true });
  for (const k of ['events', 'coverage', 'heard']) for (const d of listDays(dir, k)) if (d < cut(keepDays)) fs.rmSync(path.join(dir, k, d + '.json'));
}
