#!/usr/bin/env node
// Reads public reports on the war in Ukraine and writes europe/front.json, strikes-on-ukraine.json, strikes-on-russia.json, losses.json, confirmed.json and status.json.
// Usage: node recorder/europe/collect.mjs --state _live/state/europe.json --out _live/europe [--force]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { steadyFetch, UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import * as P from './parse.mjs';
import { airForceReport, interceptReport } from './strikes.mjs';

const HOUR = 3600e3, KEEP_REPORTS = 60, KEEP_STRIKES = 150;
const STAFF = 'https://t.me/s/GeneralStaffZSU'; // the public web page of the General Staff's own channel
// These channels post all day, so ask their public page only for the summaries.
const AIR_FORCE = `https://t.me/s/kpszsu?q=${encodeURIComponent('подавлено')}`;
const RUSSIAN_MOD = `https://t.me/s/mod_russia?q=${encodeURIComponent('дежурными силами ПВО')}`;
const LOSSES = 'https://raw.githubusercontent.com/PetroIvaniuk/2022-Ukraine-Russia-War-Dataset/main/data/russia_losses_equipment.json';

const AGENT = `${UA}/1.0 (automated, open source; every few hours)`;
async function load(fetchImpl, retry, url, as = 'json') {
  const r = await steadyFetch(url, { headers: { 'User-Agent': AGENT } }, { fetchImpl, ...retry });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r[as]();
}

/** The summaries on a channel page, newest first, added to those already kept. One bad post is skipped, but not all of them. */
async function posts(get, url, read, now, old) {
  const kept = Object.fromEntries((old?.reports || []).map((r) => [r.url, r]));
  let found = 0, why = 'no report on the page';
  for (const p of P.channelPosts(await get(url, 'text'))) {
    try { const r = read(p.text); if (r) { kept[p.url] = { published: new Date(p.time).toISOString(), url: p.url, ...r }; found++; } } catch (e) { why = e.message; }
  }
  if (!found) throw new Error(why);
  const list = Object.values(kept).sort((a, b) => b.published.localeCompare(a.published)).slice(0, KEEP_STRIKES);
  if (now - Date.parse(list[0].published) > 5 * 24 * HOUR) throw new Error(`newest report is from ${list[0].published}`);
  return list;
}

const SOURCES = {
  front: { every: HOUR, async read(get, now, old) {
    const reports = Object.fromEntries((old?.reports || []).map((r) => [r.published, r]));
    let read = 0, why = 'no morning report on the page';
    for (const url of [STAFF, `${STAFF}?q=${encodeURIComponent('станом на 08:00')}`]) {
      const posts = P.channelPosts(await get(url, 'text'));
      for (const [i, p] of posts.entries()) {
        if (!P.isMorningReport(p.text.trim().slice(0, 200))) continue;
        // A long report is split over several posts sent together.
        const parts = posts.slice(i).filter((q) => q.time - p.time < 10 * 60e3);
        const published = new Date(p.time).toISOString();
        try { reports[published] = { published, url: p.url, ...P.frontReport(parts.map((q) => q.text).join('\n')) }; read++; } catch (e) { why = e.message; }
      }
      if (read) break;
    }
    if (!read) throw new Error(why);
    const list = Object.values(reports).sort((a, b) => b.published.localeCompare(a.published)).slice(0, KEEP_REPORTS);
    if (now - Date.parse(list[0].published) > 4 * 24 * HOUR) throw new Error(`newest report is from ${list[0].published}`);
    return { claimedBy: 'Ukraine', source: "General Staff of the Armed Forces of Ukraine", covers: 'the day before publication',
      note: 'Russian attacks counted by Ukraine, a party to the war. Circles show roughly where each named sector is. They are not a front line or troop positions. A sector without a number is one the report named without counting.', reports: list };
  } },
  'strikes-on-ukraine': { every: HOUR, async read(get, now, old) {
    return { claimedBy: 'Ukraine', attacker: 'RU', source: 'Air Force of the Armed Forces of Ukraine',
      note: 'Russian missiles and drones as counted by Ukraine, a party to the war. Early figures, usually given while the attack was still going on. "from" is the area named in the report, not a launcher position. null means no number was given.',
      reports: await posts(get, AIR_FORCE, airForceReport, now, old) };
  } },
  'strikes-on-russia': { every: HOUR, async read(get, now, old) {
    return { claimedBy: 'Russia', attacker: 'UA', source: 'Ministry of Defence of the Russian Federation',
      note: 'Ukrainian drones Russia says it shot down, as counted by Russia, a party to the war. It does not say how many got through. "over" is whole regions. Regions in "unread" could not be placed.',
      reports: await posts(get, RUSSIAN_MOD, interceptReport, now, old) };
  } },
  losses: { every: 6 * HOUR, async read(get, now) {
    return { claimedBy: 'Ukraine', side: 'Russia', source: "Ukraine's General Staff, collected by Petro Ivaniuk (MIT licence)", url: 'https://github.com/PetroIvaniuk/2022-Ukraine-Russia-War-Dataset',
      note: 'Russian equipment losses as claimed by Ukraine, a party to the war. Not independently confirmed.', ...P.losses(await get(LOSSES), now) };
  } },
  confirmed: { every: 6 * HOUR, async read(get, now) {
    // One file a day. The newest can be a day or more behind.
    for (let back = 0; back < 8; back++) {
      const day = new Date(now - back * 24 * HOUR).toISOString().slice(0, 10);
      const csv = await get(`https://raw.githubusercontent.com/leedrake5/Russia-Ukraine/main/data/byType/${day}.csv`, 'text').catch((e) => { if (e.message === 'HTTP 404') return ''; throw e; });
      const data = P.photoLosses(csv, day);
      if (data) return { source: 'Oryx, collected by Lee Drake (MIT licence)', url: 'https://github.com/leedrake5/Russia-Ukraine', note: 'Only losses with a photo or video. Real losses on both sides are higher.', ...data };
    }
    throw new Error('no file for the last 8 days');
  } },
};

export async function run({ stateFile, out, force = false, now = Date.now(), fetchImpl = fetch, retry = {} }) {
  const st = readJson(stateFile, { sources: {} });
  for (const k of Object.keys(st.sources)) if (!SOURCES[k]) delete st.sources[k]; // a source that was dropped
  const get = (u, as) => load(fetchImpl, retry, u, as);
  await Promise.all(Object.entries(SOURCES).map(async ([name, { every, read }]) => {
    const s = (st.sources[name] ||= { lastTry: 0, lastOk: null, error: null });
    // After a failure, try again in half an hour whatever the usual wait is.
    if (!force && now - s.lastTry < (s.error ? HOUR / 2 : every) - 5 * 60e3) return;
    s.lastTry = now;
    const file = path.join(out, name + '.json');
    try {
      const data = await read(get, now, readJson(file, null));
      writeJson(file, { v: 1, generated: new Date(now).toISOString(), ...data });
      Object.assign(s, { lastOk: now, error: null });
    } catch (e) {
      s.error = String(e.message || e).slice(0, 200); // the last good file stays, with its own older time
      console.log(`::warning::europe source "${name}" failed: ${s.error}`);
    }
  }));
  writeJson(path.join(out, 'status.json'), { generated: new Date(now).toISOString(), sources: Object.fromEntries(Object.entries(st.sources).map(([k, s]) => [k, { lastOk: s.lastOk && new Date(s.lastOk).toISOString(), error: s.error }])) });
  writeJson(stateFile, st);
  return st;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!arg('state') || !arg('out')) { console.error('Usage: collect.mjs --state <file> --out <dir> [--force]'); process.exit(2); }
  await run({ stateFile: arg('state'), out: arg('out'), force: process.argv.includes('--force') });
}
