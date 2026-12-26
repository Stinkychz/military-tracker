#!/usr/bin/env node
// Reads public reports on the war in Ukraine and writes europe/front.json, europe/towns.json, europe/losses.json and europe/status.json.
// Usage: node recorder/europe/collect.mjs --state _live/state/europe.json --out _live/europe [--force]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import * as P from './parse.mjs';

const HOUR = 3600e3, KEEP_REPORTS = 60;
const WIKI = 'https://en.wikipedia.org/w/api.php', PAGE = 'Territorial control during the Russo-Ukrainian war';
const ARMY = 'https://armyinform.com.ua/wp-json/wp/v2/posts?per_page=20&_fields=id,date_gmt,link,title,content&search=' + encodeURIComponent('оперативна інформація Генштаб');
const LOSSES = 'https://raw.githubusercontent.com/PetroIvaniuk/2022-Ukraine-Russia-War-Dataset/main/data/russia_losses_equipment.json';

async function json(fetchImpl, url) {
  const r = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const wiki = (params) => `${WIKI}?${new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', ...params })}`;

const SOURCES = {
  front: { every: HOUR, async read(get, now, old) {
    const posts = await get(ARMY);
    if (!Array.isArray(posts)) throw new Error('unexpected answer');
    const reports = Object.fromEntries((old?.reports || []).map((r) => [r.published, r]));
    let read = 0, why = 'no morning report in the answer';
    for (const p of posts) {
      const title = P.text(p.title?.rendered || '');
      if (!P.isMorningReport(title) || !/^https:\/\//.test(p.link || '')) continue;
      try {
        reports[p.date_gmt + 'Z'] = { published: p.date_gmt + 'Z', url: p.link, ...P.frontReport(p.content?.rendered || '') };
        read++;
      } catch (e) { why = e.message; }
    }
    if (!read) throw new Error(why);
    const list = Object.values(reports).sort((a, b) => b.published.localeCompare(a.published)).slice(0, KEEP_REPORTS);
    if (now - Date.parse(list[0].published) > 4 * 24 * HOUR) throw new Error(`newest report is from ${list[0].published}`);
    return { claimedBy: 'Ukraine', source: "Ukraine's General Staff via ArmyInform", covers: 'the day before publication',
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
};

export async function run({ stateFile, out, force = false, now = Date.now(), fetchImpl = fetch }) {
  const st = readJson(stateFile, { sources: {} });
  const get = (u) => json(fetchImpl, u);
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
