#!/usr/bin/env node
// Reads the US Navy's own photo and story captions, ship by ship, and writes us/ship-sightings.json: which ship was where on which day.
// Usage: node recorder/estimates/ships.mjs --state _live/state/us-ships.json --out _live [--force]
import path from 'node:path';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { rss } from '../official/parse.mjs';
import { dvidsPage, dvidsUnitFeed } from '../us/parse.mjs';
import { fromCaption, hullsIn } from './sightings.mjs';

// DVIDS page names of ships, and of the fleets whose pages carry ships that have none.
export const PAGES = `USNF-7F USNF-5F TF70CSF-5 CG-64 CG59 CG62 CG65 CG70 CVN68 CVN70 CVN75 CVN76 CVN77 CVN78 USS-JCS-CNV74 USSAL-CVN72 USSDDE-CVN69 USSGW USSTR-CVN71 DDG-101 DDG-103 DDG-110 DDG-115 DDG-117 DDG-119 DDG-120
DDG-121 DDG-51 DDG-53 DDG-60 DDG-83 DDG-84 DDG-86 DDG-98 DDG100 DDG112 DDG72 DDG73 DDG74 DDG80 DDG81 DDG82 DDG85 DDG90 DDG96 USSBDDG65 USSJF USSGON-DDG66 USSM-DDG57 USSOA-DDG79 USSR-DDG59 USSWayneEMeyer RJN usspre ESB-3 ESB-5
KEAR-LHD3 LHA-7 LHD-2 LHD-4 LHD-8 LHD5 USSA USSWASP LPD-22 LPD-23 LPD-26 LPD-27 LPD17 USSN-LPD-18 USSARL LSD-45 USS-RM LCC-19 USSMWLCC-20 LCS-12 LCS-21 LCS27 LCS29 LCS38 USSC-MCM14 USSP-MCM7 USSP-MCM9 USSWARRIOR USSESL-AS39 USSFC SG-7`.split(/\s+/);
const DAY = 86400e3, FEEDS = 12, OPEN = 24; // an hour: DVIDS answers 429 to a computer that asks much more
const iso = (t) => new Date(t).toISOString();

export async function collect(st, now, get, wait = (ms) => new Promise((s) => setTimeout(s, ms))) {
  st.feeds ||= {}; st.seen ||= {}; st.sightings ||= []; st.turn ||= 0;
  let stop = '', ok = 0; const todo = new Map(), end = Date.now() + 60e3;
  const ask = async (url) => { await wait(300); const r = await get(url); if (r === null) { stop = 'DVIDS asked for a pause'; throw new Error(stop); } return r; };
  for (let i = 0; i < FEEDS && !stop && Date.now() < end; i++) {
    const page = PAGES[(st.turn + i) % PAGES.length];
    try {
      st.feeds[page] ||= dvidsUnitFeed(await ask(`https://www.dvidshub.net/unit/${page}`));
      const times = new Map();
      for (const x of rss(await ask(st.feeds[page]))) {
        const posted = Date.parse(x.date);
        if (st.seen[x.link] || now - posted > 30 * DAY || !/^https:\/\/www\.dvidshub\.net\/(news|image|video)\/\d+/.test(x.link)) continue;
        // Photos of one day repeat each other, so a few for each ship do. A fleet's page carries many ships. One that names no ship can't be used, so its page isn't opened.
        const who = hullsIn(`${x.title}. ${x.text}`).join(), n = times.get(who) || 0; times.set(who, n + 1);
        if (who && n < 4) todo.set(x.link, { ...x, posted }); else st.seen[x.link] = posted;
      }
      ok++;
    } catch (e) { st.error = `${page}: ${e.message}`; }
  }
  st.turn = (st.turn + FEEDS) % PAGES.length;
  for (const x of [...todo.values()].sort((a, b) => b.posted - a.posted).slice(0, OPEN)) {
    if (stop || Date.now() > end) break;
    try {
      const p = dvidsPage(await ask(x.link));
      for (const s of fromCaption({ title: x.title, text: x.text, place: [p.place, p.country].filter(Boolean).join(', '), date: p.date, url: x.link.match(/^https:\/\/[^/]+\/\w+\/\d+/)[0] })) // the full address can carry a sailor's name
        if (s.t <= now + DAY / 2 && !st.sightings.some((o) => o.id === s.id && o.t === iso(s.t) && o.place === s.place)) st.sightings.push({ ...s, t: iso(s.t) });
      st.seen[x.link] = x.posted;
    } catch (e) { if (!stop) st.seen[x.link] = x.posted; }
  }
  st.sightings = st.sightings.filter((s) => now - Date.parse(s.t) < 400 * DAY).sort((a, b) => b.t.localeCompare(a.t));
  for (const [k, t] of Object.entries(st.seen)) if (now - t > 60 * DAY) delete st.seen[k];
  if (ok) { st.lastOk = iso(now); if (!stop) st.error = null; }
  st.last = now;
  return ok;
}

if (process.argv[1] && import.meta.url === 'file://' + path.resolve(process.argv[1])) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1], now = Date.now(), st = readJson(arg('state'), {});
  // Half an hour away from the other DVIDS reader, so the two don't add up.
  if (!process.argv.includes('--force') && (now - (st.last || 0) < 55 * 60e3 || now - (readJson(path.join(path.dirname(arg('state')), 'us.json'), {}).last || 0) < 15 * 60e3)) process.exit(0);
  const get = async (url) => { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) }); if (r.status === 429 || r.status === 403) return null; if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); };
  const ok = await collect(st, now, get);
  writeJson(arg('state'), st);
  writeJson(path.join(arg('out'), 'us', 'ship-sightings.json'), { v: 1, generated: iso(now), reviewed: false, lastOk: st.lastOk || null, error: st.error || null, source: 'US Navy photo and story captions, DVIDS (public domain)', url: 'https://www.dvidshub.net/', note: 'Where a caption says a ship was on a day. A whole sea is named by `seas`, without a point.', sightings: st.sightings });
  console.log(`${ok} of ${FEEDS} feeds read, ${st.sightings.length} sightings kept${st.error ? `, ${st.error}` : ''}`);
}
