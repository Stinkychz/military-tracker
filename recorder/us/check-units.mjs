#!/usr/bin/env node
// Checks that every followed DVIDS unit page still exists and has a feed. Run by the pull request job when the list changes.
import { UA } from '../lib/http.mjs';
import { dvidsUnitFeed } from './parse.mjs';
import { DVIDS, UNITS } from './sources.mjs';
let bad = 0;
for (const u of UNITS) {
  try {
    const r = await fetch(`${DVIDS}/unit/${u}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const h = await r.text();
    console.log('N', u, dvidsUnitFeed(h).split('/').pop(), h.match(/<title>([^<]*)/)?.[1]);
  } catch (e) { bad++; console.log('N', u, 'FAILED', e.message); }
}
process.exitCode = bad ? 1 : 0;
