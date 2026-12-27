#!/usr/bin/env node
// Turns the saved forecasts into one small file the page can draw: what was published for each situation on each day. It only reads the book.
// Usage: node buildup/scorecard/history.mjs --book _forecasts --data _site/data
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { broken } from './scorecard.mjs';

/** The one chance per kind that a line can show. A war's four outcomes become "goes on at this level or gets worse". */
const ONE = { war: (p) => p[2] + p[3], tension: (p) => p[1], buildup: (p) => p[1] };
/** files: [[day, text]], oldest first. An altered book gives nothing, because its days can't be trusted. */
export function history(files, now, keep = 180) {
  const items = {}, bad = broken(files), first = new Date(now - keep * 86400e3).toISOString().slice(0, 10);
  if (!bad) for (const [day, text] of files) if (day >= first) for (const e of JSON.parse(text).items) {
    const p = ONE[e.kind]?.(e.p); if (!Number.isFinite(p)) continue;
    // A situation judged by other records, or as another kind, is not the same question any more, so its line starts again.
    if (items[e.id]?.kind !== e.kind || items[e.id].dyads !== e.dyads) items[e.id] = { kind: e.kind, dyads: e.dyads, days: [] };
    items[e.id].days.push([day, +p.toFixed(3)]);
  }
  for (const i of Object.values(items)) delete i.dyads;
  return { v: 1, generated: new Date(now).toISOString(), ...(bad ? { broken: bad } : {}), items };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1], dir = path.join(arg('book'), 'days');
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().map((f) => [f.slice(0, 10), fs.readFileSync(path.join(dir, f), 'utf8')]);
  const out = history(files, Date.now()); fs.writeFileSync(path.join(arg('data'), 'odds-history.json'), JSON.stringify(out));
  console.log(`${files.length} days, ${Object.keys(out.items).length} situations${out.broken ? `, broken from ${out.broken}` : ''}`);
}
