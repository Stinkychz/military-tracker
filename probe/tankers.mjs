// One-off: where did each US tanker go today? Reads today's raw track per aircraft from adsb.lol (ODbL), one request each.
import fs from 'node:fs';
import path from 'node:path';
const [arch, db] = process.argv.slice(2), MAX = 450, fleet = new Map();
for (const line of fs.readFileSync(db, 'utf8').split('\n')) {
  const [hex, reg, type, , desc] = line.split(';');
  if (/^\d\d-\d+$/.test(reg || '') && /^(K35|KC46|B762|KC10)/.test(type || '')) fleet.set(hex.toLowerCase(), { reg, type, desc });
}
const heard = new Set();
for (const d of fs.readdirSync(path.join(arch, 'tracks'))) for (const f of fs.readdirSync(path.join(arch, 'tracks', d)))
  for (const [id, a] of Object.entries(JSON.parse(fs.readFileSync(path.join(arch, 'tracks', d, f), 'utf8')).assets)) if (/^(K35|KC?46|B762)/.test(a.type) && /^\d\d-/.test(a.reg)) heard.add(id.slice(3));
const newer = [...fleet].filter(([, a]) => a.type === 'B762').map(([h]) => h);
const list = [...new Set([...heard, ...newer])].slice(0, MAX);
console.log(`fleet list ${fleet.size}, heard in archive ${heard.size}, asking for ${list.length}`);
let none = 0, fail = 0;
for (const hex of list) {
  await new Promise((r) => setTimeout(r, 1100));
  try {
    const r = await fetch('https://api.adsb.lol/1/trace/full/' + hex, { signal: AbortSignal.timeout(20000) });
    if (r.status === 404) { none++; continue; }
    if (r.status === 429) { console.log('RATE LIMITED, stopping'); break; }
    if (!r.ok) { fail++; continue; }
    const j = await r.json(), pts = (j.trace || []).filter((p) => p[1] != null && p[2] != null);
    if (!pts.length) { none++; continue; }
    const T = (p) => new Date((j.timestamp + p[0]) * 1000).toISOString().slice(0, 16) + 'Z', calls = [...new Set((j.trace || []).map((p) => p[8]?.flight?.trim()).filter(Boolean))].join('/');
    const legs = []; let s = 0;
    for (let i = 1; i <= pts.length; i++) if (i === pts.length || pts[i][0] - pts[i - 1][0] > 1200) { const a = pts[s], b = pts[i - 1]; legs.push([T(a), a[1].toFixed(2), a[2].toFixed(2), a[3], '>', T(b), b[1].toFixed(2), b[2].toFixed(2), b[3]].join(' ')); s = i; }
    console.log('TRK|' + [hex, fleet.get(hex)?.reg || j.r || '', fleet.get(hex)?.type || j.t || '', calls, legs.join(' ; ')].join('|'));
  } catch (e) { fail++; }
}
console.log(`no track today ${none}, failed ${fail}`);
