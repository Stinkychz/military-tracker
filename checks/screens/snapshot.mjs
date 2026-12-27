#!/usr/bin/env node
// Saves today's recorded data files as the fixed data the screen check runs on, so results change only when the page does.
// The written analyses are taken as published, because the recording adds the part that writes itself.
// node checks/screens/snapshot.mjs     The files in data/ are included, so adding data never fails this check.
import fs from 'node:fs'; import zlib from 'node:zlib';
const U = 'https://stinkychz.github.io/military-tracker/data/', root = new URL('../../', import.meta.url), at = Date.now(), day = new Date(at).toISOString().slice(0, 10);
const names = ['live.json', 'index.json', 'last-known.json', `coverage/${day}.json`, ...process.argv.slice(2)];
const old = new URL('snapshot.json.gz', import.meta.url); if (fs.existsSync(old)) names.push(...Object.keys(JSON.parse(zlib.gunzipSync(fs.readFileSync(old))).files).filter(f => !/\d{4}-\d\d-\d\d/.test(f)));
for (const f of fs.readdirSync(new URL('data/', root), {recursive: true})) if (f.endsWith('.json')) names.push(f);
const files = {};
for (const f of new Set(names)) { const own = new URL('data/' + f, root); if (fs.existsSync(own) && !f.startsWith('analysis/')) { files[f] = fs.readFileSync(own, 'utf8'); continue; } const r = await fetch(U + f); if (!r.ok) { console.log('missing', f); continue; } files[f] = (await r.text()).replace(/did:plc:\w+/g, 'did:plc:test'); JSON.parse(files[f]); } // no real accounts in a test file
fs.writeFileSync(old, zlib.gzipSync(JSON.stringify({at, files}), {level: 9})); console.log(Object.keys(files).length, 'files', fs.statSync(old).size, 'bytes');
