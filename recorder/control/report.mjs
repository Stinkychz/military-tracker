#!/usr/bin/env node
// Prints the areas of control as numbers, to check a change by eye. Usage: node recorder/control/report.mjs <control folder>
import fs from 'node:fs';
import path from 'node:path';
import { readJson } from '../lib/store.mjs';

const dir = process.argv[2];
for (const w of readJson(path.join(dir, 'index.json'), { wars: [] }).wars) {
  console.log(`== ${w.id}: ${w.dates.length} dates to ${w.latest}, ${w.km2} km2, ${w.source}`);
  for (const d of w.dates) {
    const f = path.join(dir, w.id, d + '.json'), j = readJson(f, null);
    console.log(d, JSON.stringify(j.share), JSON.stringify(j.km2), `${fs.statSync(f).size >> 10} KB`, j.label || '');
  }
  const m = readJson(path.join(dir, w.id, 'moves.json'), { moves: [], steps: [] });
  console.log(`moves.json: ${fs.statSync(path.join(dir, w.id, 'moves.json')).size >> 10} KB, ${m.steps.length} steps`);
  for (const x of m.moves) console.log(x.days ? `last ${x.days} days` : '', x.from, x.to, x.side, `${x.km2} km2, ${x.places ?? x.patches.length} ${x.places ? 'places' : 'patches'}`);
}
