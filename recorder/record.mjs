#!/usr/bin/env node
// One reading of every live feed: save positions, notice lost and returned signals, write live.json.
// Usage: node recorder/record.mjs --data <dir> [--feeds adsblol,digitraffic]
import fs from 'node:fs';
import path from 'node:path';
import { attribution as airframeSource, describe, loadAirframes } from './lib/airframes.mjs';
import { cleanDays, cleanState, RULES as CLEAN } from './lib/clean.mjs';
import { newState, step } from './lib/signals.mjs';
import { appendDaily, appendTracks, listDays, noteHeard, point, prune, readJson, writeJson } from './lib/store.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const dir = arg('data', 'data');
const feedDir = new URL('./feeds/', import.meta.url);
const FEEDS = {}; // every file in recorder/feeds is one feed; its file name is the feed's name
for (const f of fs.readdirSync(feedDir).filter((n) => n.endsWith('.mjs')).sort()) FEEDS[f.slice(0, -4)] = await import(new URL(f, feedDir));
const names = arg('feeds', Object.keys(FEEDS).join(',')).split(',');
const stateFile = path.join(dir, 'state', 'recorder.json');
const state = readJson(stateFile, null) || newState();
const now = Math.floor(Date.now() / 1000);

const withLimit = (p, s) => Promise.race([p, new Promise((_, no) => setTimeout(no, s * 1000, new Error(`no answer in ${s} s`)).unref())]);
// A feed that is read less often than this recorder runs keeps its last reading in between.
const waiting = names.filter((f) => FEEDS[f].every && now - (state.lastSnapshot?.[f]?.t || 0) < FEEDS[f].every);
const reads = await Promise.all(names.filter((f) => !waiting.includes(f)).map(async (feed) => {
  try { return { feed, ok: true, ...(await withLimit(FEEDS[feed].read(), 60)) }; }
  catch (e) { console.error(`${feed}: ${e.message}`); return { feed, ok: false, t: now, obs: [], error: e.message }; }
}));

const airframes = await loadAirframes(path.join(dir, 'state', 'airframes.json'), now);
for (const r of reads) r.obs = r.obs.filter((o) => !o.id.startsWith('ac-') || (o.meta = describe(o.meta, o.id.slice(3), airframes))); // civilian aircraft are dropped here
if (state.cleaned !== CLEAN && Object.keys(airframes).length) {
  const r = cleanDays(dir, airframes); cleanState(state, airframes); state.cleaned = CLEAN;
  console.log(`${r.civilian.length} civilian aircraft taken out of ${r.days} recorded days`);
}

const events = [], coverage = [];
for (const r of reads) {
  const out = step(state, { ...r, kind: FEEDS[r.feed].kind });
  events.push(...out.events);
  coverage.push([r.t, r.feed, out.health === 'ok', r.obs.length]);
  if (r.ok) (state.lastSnapshot ||= {})[r.feed] = { t: r.t, assets: Object.fromEntries(r.obs.map((o) => [o.id, { ...o.meta, heard: true, p: o.pos ? point(o.pos) : null, ...(o.rough && { rough: o.rough }) }])) };
  console.log(`${r.feed}: ${out.health}, ${r.obs.length} heard, ${r.obs.filter((o) => o.pos).length} with a position, ${out.events.length} signal events`);
}
const added = appendTracks(dir, reads.flatMap((r) => r.obs.filter((o) => o.pos)));
noteHeard(dir, reads.flatMap((r) => r.obs));
appendDaily(dir, 'events', events, (e) => e.t, (e) => e.id);
appendDaily(dir, 'coverage', coverage, (c) => c[0]);
prune(dir, 60, 365, now);
writeJson(stateFile, state);

// If a feed failed this time, its previous snapshot stays, with its own older time, so the map can show its age.
const feeds = Object.fromEntries(Object.entries(FEEDS).map(([k, { kind, attribution, url }]) => [k, { kind, attribution, url, lastOk: state.feeds[k]?.lastOk || 0, ok: reads.find((r) => r.feed === k)?.ok ?? waiting.includes(k) }]));
const assets = {};
for (const [feed, s] of Object.entries(state.lastSnapshot || {})) for (const [id, a] of Object.entries(s.assets)) {
  const old = assets[id]; // two feeds can hear the same ship: keep the newer position
  if (!old || (a.p?.[0] ?? 0) > (old.p?.[0] ?? 0)) assets[id] = { ...a, feed, asOf: s.t };
}
writeJson(path.join(dir, 'live.json'), { v: 1, generated: now, feeds, airframeSource, assets });
writeJson(path.join(dir, 'index.json'), { v: 1, generated: now, days: listDays(dir), feeds });
console.log(`${added} new positions saved`);
if (!reads.some((r) => r.ok)) process.exitCode = 3; // recorded as a gap; the workflow still publishes it
process.exit(process.exitCode ?? 0); // do not wait on a feed that never answered
