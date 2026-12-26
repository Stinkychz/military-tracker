#!/usr/bin/env node
// Once a week, reads which countries have which missile and air defense systems and writes missile-systems.json. Needs no key and no AI.
// Usage: node recorder/airdefense/collect.mjs --state _live/state/airdefense.json --out _live [--force]
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { operators } from './parse.mjs';
import { SYSTEMS, FIXED_ON } from './systems.mjs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const now = Date.now(), st = readJson(arg('state'), { lastOk: 0, lastTry: 0 }), file = path.join(arg('out'), 'missile-systems.json');
if (!process.argv.includes('--force') && (now - st.lastOk < 7 * 86400e3 || now - st.lastTry < 6 * 3600e3)) process.exit(0);
st.lastTry = now;
try {
  // Wikipedia asks automated readers for a contact; the public repository's address is that contact.
  const agent = `${UA} (https://github.com/${process.env.GITHUB_REPOSITORY || 'stinkychz/military-tracker'})`, pages = new Map();
  for (let i = 0; i < SYSTEMS.length; i += 12) {
    if (i) await new Promise((s) => setTimeout(s, 2000));
    const q = new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', redirects: '1', titles: SYSTEMS.slice(i, i + 12).map((s) => s.page).join('|'), format: 'json', formatversion: '2' });
    const r = await fetch('https://en.wikipedia.org/w/api.php?' + q, { headers: { 'User-Agent': agent }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { query } = await r.json(), from = new Map((query.redirects || []).map((x) => [x.to, x.from]));
    for (const p of query.pages) if (p.revisions) pages.set(from.get(p.title) || p.title, [p.revisions[0].slots.main.content, p.revisions[0].timestamp.slice(0, 10)]);
  }
  const before = new Map(readJson(file, []).map((s) => [s.id, s])), out = [];
  for (const { page, fixed, ...s } of SYSTEMS) {
    const old = before.get(s.id);
    try {
      const link = { source: 'Wikipedia', url: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.replace(/ /g, '_')).replace(/%2F/g, '/')}` };
      if (fixed) { out.push({ ...s, operators: Object.entries(fixed).map(([country, text]) => ({ country, text })), asOf: FIXED_ON, ...link }); continue; }
      const [text, asOf] = pages.get(page) || []; if (!text) throw new Error('page not found');
      const got = operators(text), others = got.unknown.filter((n) => !/^Ba'athist/.test(n));
      if (!got.operators.length || got.operators.length < (old?.operators.length || 0) / 2) throw new Error(`only ${got.operators.length} operators found`);
      out.push({ ...s, operators: got.operators, ...(others.length && { others }), asOf, ...link });
    } catch (e) { console.log(`::warning::${s.name}: ${e.message}${old ? ', kept the last good list' : ''}`); if (old) out.push(old); }
  }
  if (out.length < SYSTEMS.length / 2) throw new Error(`only ${out.length} systems read`);
  writeJson(file, out);
  st.lastOk = now;
  console.log(`Missile and air defense: ${out.length} systems, ${new Set(out.flatMap((s) => s.operators.map((o) => o.country))).size} countries`);
} catch (e) { console.log(`::warning::Missile and air defense systems failed: ${String(e.message || e).slice(0, 200)}`); process.exitCode = 1; }
writeJson(arg('state'), st);
