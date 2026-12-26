import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { readJson } from '../lib/store.mjs';
/** Recorded aircraft from one or more folders of day folders, each with all its positions in time order. A day in an earlier folder wins. */
export function readTracks(...dirs) {
  const all = new Map(), days = new Map();
  for (const dir of dirs) if (dir && fs.existsSync(dir)) for (const d of fs.readdirSync(dir)) if (/^\d{4}-\d\d-\d\d$/.test(d) && !days.has(d)) days.set(d, path.join(dir, d));
  for (const d of [...days.keys()].sort().slice(-14)) for (const f of fs.readdirSync(days.get(d)).filter((n) => n.endsWith('.json')).sort()) for (const [id, a] of Object.entries(readJson(path.join(days.get(d), f), { assets: {} }).assets)) {
    if (!id.startsWith('ac-')) continue;
    const x = all.get(id) || all.set(id, { ...a, p: [] }).get(id);
    for (const p of a.p) if (!x.p.length || p[0] > x.p.at(-1)[0]) x.p.push(p);
  }
  all.hours = new Set([...days].flatMap(([d, f]) => fs.readdirSync(f).map((n) => Date.parse(`${d}T${n.slice(0, 2)}:00Z`) / 3600e3))); // hours that were recorded at all
  return all;
}
export const airBases = (dir) => fs.readdirSync(dir).filter((f) => /^bases.*\.json$/.test(f)).flatMap((f) => { const j = readJson(path.join(dir, f), []); return Array.isArray(j) ? j : j.items || []; }).filter((b) => Number.isFinite(b.lat))
  .concat(JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fields.json.gz', import.meta.url)))).map(([lat, lon, name]) => ({ lat, lon, name, type: 'air' })));
