#!/usr/bin/env node
// Reads public reports on the war in Ukraine and writes europe/front.json, europe/towns.json, europe/losses.json, europe/confirmed.json and europe/status.json.
// Usage: node recorder/europe/collect.mjs --state _live/state/europe.json --out _live/europe [--force]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import * as P from './parse.mjs';

const HOUR = 3600e3, KEEP_REPORTS = 60;
const WIKI = 'https://en.wikipedia.org/w/api.php', PAGE = 'Territorial control during the Russo-Ukrainian war';
const STAFF = 'https://t.me/s/GeneralStaffZSU'; // the public web page of the General Staff's own channel
const LOSSES = 'https://raw.githubusercontent.com/PetroIvaniuk/2022-Ukraine-Russia-War-Dataset/main/data/russia_losses_equipment.json';

// Wikipedia slows down programs that only give a bare name, so say what this is.
const AGENT = `${UA}/1.0 (automated, open source; every few hours)`;
async function load(fetchImpl, url, as = 'json') {
  const r = await fetchImpl(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r[as]();
}
const wiki = (params) => `${WIKI}?${new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', ...params })}`;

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
      note: 'Russian attacks counted by Ukraine, a party to the war. Circles show roughly where each named sector is. They are not a front line or troop positions. attacks: null means the report did not give a number.', reports: list };
  } },
  towns: { every: 6 * HOUR, async read(get, now, old, memory) {
    const j = await get(wiki({ action: 'parse', page: PAGE, prop: 'text|revid' }));
    if (!j.parse) throw new Error(j.error?.code || 'no page');
    const rows = P.townRows(j.parse.text), places = (memory.places ||= {});
    const need = [...new Set(rows.map((r) => r.title))].filter((t) => !(t in places));
    for (let i = 0; i < need.length; i += 50) {
      const batch = need.slice(i, i + 50);
      const { query = {} } = await get(wiki({ action: 'query', prop: 'coordinates', colimit: '500', titles: batch.join('|') }));
      const to = Object.fromEntries([...(query.normalized || []), ...(query.redirects || [])].map((x) => [x.from, x.to]));
      const at = Object.fromEntries((query.pages || []).map((p) => [p.title, p.coordinates?.[0]]));
      for (const t of batch) {
        let k = t;
        for (let n = 0; n < 4 && to[k]; n++) k = to[k];
        const c = at[k];
        places[t] = c && c.lat > 44 && c.lat < 53 && c.lon > 22 && c.lon < 41 ? [+c.lat.toFixed(3), +c.lon.toFixed(3)] : null;
      }
    }
    const url = `https://en.wikipedia.org/w/index.php?oldid=${+j.parse.revid}`;
    const seen = new Set();
    const towns = rows.flatMap(({ title, ...r }) => {
      const c = places[title];
      if (!c || seen.has(title)) return [];
      seen.add(title);
      return [{ ...r, lat: c[0], lon: c[1] }];
    });
    return { source: 'Wikipedia contributors', url, license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', reviewed: false,
      note: 'Who holds each town, as last recorded by Wikipedia editors on its asOf date. Many dates are old, and the holder may have changed since.', towns };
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

export async function run({ stateFile, out, force = false, now = Date.now(), fetchImpl = fetch }) {
  const st = readJson(stateFile, { sources: {} });
  const get = (u, as) => load(fetchImpl, u, as);
  await Promise.all(Object.entries(SOURCES).map(async ([name, { every, read }]) => {
    const s = (st.sources[name] ||= { lastTry: 0, lastOk: null, error: null, memory: {} });
    // After a failure, try again in an hour whatever the usual wait is.
    if (!force && now - s.lastTry < (s.error ? HOUR : every) - 5 * 60e3) return;
    s.lastTry = now;
    const file = path.join(out, name + '.json');
    try {
      const data = await read(get, now, readJson(file, null), s.memory);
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
