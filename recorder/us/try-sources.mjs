#!/usr/bin/env node
// Prints which DVIDS unit pages exist and what their feeds hold. Saves nothing.
import { UA } from '../lib/http.mjs';
import { rss } from '../official/parse.mjs';
import { dvidsUnitFeed, dvidsPage } from './parse.mjs';
import { UNITS, DVIDS } from './sources.mjs';
const get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); };
const q = [...UNITS];
await Promise.all([1, 2, 3, 4].map(async () => { while (q.length) { const u = q.shift(); try {
  const h = await get(`${DVIDS}/unit/${u}`), name = h.match(/<title>([^<]*)/)?.[1].trim(), f = dvidsUnitFeed(h), it = rss(await get(f));
  const p = dvidsPage(await get(it[0].link));
  console.log(u, '|', name, '|', f.split('/').pop(), it.length, it[0].date.slice(5, 16), it.at(-1).date.slice(5, 16), it.map((x) => x.link.split('/')[3][0]).join(''), JSON.stringify(p), it[0].title.slice(0, 70));
} catch (e) { console.log(u, 'FAILED', e.message); } } }));
