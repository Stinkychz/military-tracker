#!/usr/bin/env node
// Aircraft positions that reach the map within seconds of being read, in one small file on branch "live" that the browser reads from GitHub.
// After a recording:      node recorder/between.mjs --out DIR --from _live/live.json   passes that recording's aircraft on at once.
// Between two recordings: node recorder/between.mjs --out DIR                          takes one more reading; see between.yml.
// Writes DIR/aircraft.json, or nothing when the day's readings must be saved. These extra readings are for showing now; the history comes from the recordings.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { attribution, parseAdsb } from './feeds/adsblol.mjs';
import { describe, loadAirframes } from './lib/airframes.mjs';
import { point, readJson, writeJson } from './lib/store.mjs';
import { getJson } from './lib/http.mjs';

/** adsb.lol allows 500 requests a day for one address. All our position readings together stay below that, whichever machine makes them. */
export const DAILY = 480;
const dayOf = (t) => new Date(t * 1000).toISOString().slice(0, 10);
export const readsToday = (old, t) => (old?.reads?.day === dayOf(t) ? old.reads.n : 0);

/** Whether an extra reading fits: the day's readings are spread out, so the evening is not left without any. */
export const allowed = (old, t) => readsToday(old, t) < Math.min(DAILY - 1, 20 + (DAILY - 20) * (t % 86400) / 86400);

/** Seconds to wait so that the extra reading falls about halfway between two recordings, which are about 320 seconds apart.
 *  Each wait also moves the next extra reading, so a few rounds are enough to get there. */
export function wait(old, t) {
  const age = t - (old?.recorded ?? 0);
  return age > 400 || (age >= 130 && age <= 200) ? 0 : age < 130 ? Math.min(45, 160 - age) : 45;
}
/** A reading this soon after another would use up one of the day's readings and show nothing new. */
export const tooSoon = (old, t) => t - (old?.generated ?? 0) < 60;
export function build({ old, t, assets, recorded, requests = 1 }) {
  return { v: 1, generated: t, recorded: recorded ? t : old?.recorded ?? 0, reads: { day: dayOf(t), n: readsToday(old, t) + requests }, attribution, assets };
}
export const aircraftOf = (live) => Object.fromEntries(Object.entries(live.assets || {}).filter(([id]) => id.startsWith('ac-')));
/** Aircraft asked for by address are read only now and then, so an extra reading passes the last ones on, with their own older times. */
export const listed = (old, now) => Object.fromEntries(Object.entries(old?.assets || {}).filter(([, a]) => a.feed === 'registered' && now - a.asOf < 1800));
/** One reading in the same form as live.json. */
export function toAssets({ t, obs }, airframes) {
  return Object.fromEntries(obs.map((o) => [o, describe(o.meta, o.id.slice(3), airframes)]).filter(([, meta]) => meta).map(([o, meta]) => [o.id, { ...meta, heard: true, p: o.pos ? point(o.pos) : null, ...(o.rough && { rough: o.rough }), feed: 'adsblol', asOf: t }]));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : null; };
  const out = path.join(arg('out'), 'aircraft.json'), now = () => Math.floor(Date.now() / 1000);
  const newest = async () => {
    const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/contents/aircraft.json?ref=live`, { headers: { accept: 'application/vnd.github.raw+json', ...(process.env.GITHUB_TOKEN && { authorization: `Bearer ${process.env.GITHUB_TOKEN}` }) }, signal: AbortSignal.timeout(15000) });
    if (!r.ok && r.status !== 404) throw new Error(`GitHub answered ${r.status}`); // without the count of today's readings, reading more could pass the limit
    return r.ok ? r.json() : null;
  };
  let old = await newest(); const from = arg('from');
  if (from) {
    const live = readJson(from, null), feed = live?.feeds?.adsblol;
    if (!feed?.ok) console.log('The recording has no new aircraft reading.');
    else writeJson(out, build({ old, t: live.generated, assets: aircraftOf(live), recorded: true, requests: Math.abs((live.feeds.registered?.lastOk || 0) - live.generated) < 120 ? 2 : 1 }));
  } else {
    const s = wait(old, now()); console.log(`Last recording ${now() - (old?.recorded ?? 0)} s ago, waiting ${s} s, ${readsToday(old, now())} readings today`);
    await new Promise((ok) => setTimeout(ok, s * 1000));
    if (s) old = await newest(); // a recording may have come in meanwhile
    if (tooSoon(old, now())) console.log('Skipped, a reading was made moments ago.');
    else if (!allowed(old, now())) console.log('Skipped, to stay within the day\'s limit.');
    else {
      const read = parseAdsb(await getJson('https://api.adsb.lol/v2/mil'));
      if (!read.obs.length) throw new Error('adsb.lol listed no aircraft');
      writeJson(out, build({ old, t: now(), assets: { ...listed(old, now()), ...toAssets(read, await loadAirframes(path.join(process.env.RUNNER_TEMP || '/tmp', 'airframes.json'))) } }));
      console.log(`${read.obs.length} aircraft`);
    }
  }
}
