#!/usr/bin/env node
// Once an hour, reads shipping and regional news feeds and writes attacks on ships that give a distance from a port.
// Runs on GitHub only; nobody checks the result, so the file says reviewed: false and data/ship-attacks.json comes first.
// Usage: node recorder/shipattacks/collect.mjs --state _live/state/shipattacks.json --out _live [--static data] [--force]
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { aboutShipAttack, feedItems, incidents, merge } from './parse.mjs';

const FEEDS = [
  ['gCaptain', 'https://gcaptain.com/feed/'],
  ['Seatrade Maritime News', 'https://www.seatrade-maritime.com/rss.xml'],
  ['The Maritime Executive', 'https://maritime-executive.com/articles.rss'],
  ['Marine Insight', 'https://www.marineinsight.com/feed/'],
  ['Iran International', 'https://www.iranintl.com/en/feed'],
  ['Middle East Eye', 'https://www.middleeasteye.net/rss'],
];
const DAY = 86400e3, KEEP = 60 * DAY, PER_SITE = 3; // articles opened per site and run
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
const now = Date.now(), st = readJson(arg('state'), { lastTry: 0, seen: {}, reports: [] });
if (now - st.lastTry < 55 * 60e3 && !process.argv.includes('--force')) process.exit(0);
st.lastTry = now;
const get = async (url) => {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
};

const errors = [], found = [];
let read = 0;
await Promise.all(FEEDS.map(async ([source, feed]) => {
  try {
    const items = feedItems(await get(feed));
    if (!items.length) throw new Error('no stories in the feed');
    read++;
    const fresh = items.filter((i) => aboutShipAttack(i) && !st.seen[i.url] && now - i.published < 7 * DAY).slice(0, PER_SITE);
    for (const i of fresh) {
      const from = { url: i.url, source, published: i.published };
      try { found.push(...incidents(await get(i.url), from)); st.seen[i.url] = now; }
      catch (e) {
        found.push(...incidents(i.summary, from));
        if (/HTTP 4/.test(e.message)) st.seen[i.url] = now; // the site says no: don't ask again
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  } catch (e) { errors.push(`${source}: ${String(e.message || e).slice(0, 120)}`); }
}));
for (const [u, t] of Object.entries(st.seen)) if (now - t > KEEP) delete st.seen[u];
const checked = readJson(path.join(arg('static') || 'data', 'ship-attacks.json'), []);
st.reports = merge(st.reports, found, checked).filter((r) => now - Date.parse(r.date) < KEEP);
if (read) st.lastOk = now;
writeJson(arg('state'), st);
for (const e of errors) console.log(`::warning::ship attacks: ${e}`);
if (!read) process.exit(1); // the last good file stays
writeJson(path.join(arg('out'), 'ship-reports.json'), { v: 1, generated: new Date(now).toISOString(), reviewed: false, errors, reports: st.reports });
console.log(`ship attacks: ${st.reports.length} in the last 60 days, ${found.length} mentions this time`);
