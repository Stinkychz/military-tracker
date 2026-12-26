#!/usr/bin/env node
// Two hourly readings for the Cuba warning signs. Usage: node recorder/signs/collect.mjs --state _live/state/signs.json --out _live
// 1. Whether Cuba's state network is still announced to the rest of the internet (RIPE NCC's RIPEstat). A full cut shows; a slow or filtered network does not.
// 2. How many aircraft are heard near Havana (adsb.lol), so airlines staying away would show once two weeks are known.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getJson } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';

const H = 3600, DAY = 86400, ASN = 'AS27725'; // ETECSA, the state telecom company
export const SOURCES = {
  internet: async () => {
    const d = (await getJson(`https://stat.ripe.net/data/routing-status/data.json?resource=${ASN}`)).data, v = d.visibility.v4;
    if (!(v.total_ris_peers > 50)) throw new Error('too few listening points answered');
    return { t: Date.parse(d.query_time + 'Z') / 1000, share: v.ris_peers_seeing / v.total_ris_peers, addresses: d.announced_space.v4.ips };
  },
  flights: async () => {
    const j = await getJson('https://api.adsb.lol/v2/point/22.99/-82.41/60');
    if (!Array.isArray(j.ac)) throw new Error('no aircraft list');
    return { t: Math.round(Date.now() / 1000), heard: j.ac.filter((a) => !((a.dbFlags || 0) & 1)).length };
  },
};
export async function collect(st, now, sources = SOURCES) {
  for (const [name, read] of Object.entries(sources)) {
    const s = (st[name] ||= { ok: 0, tried: 0, error: null, readings: [] });
    if (now - s.tried < 0.9 * H) continue;
    s.tried = now;
    try {
      const r = await read();
      s.readings = [...s.readings.filter((x) => now - x.t < 30 * DAY && x.t !== r.t), r];
      Object.assign(s, { ok: now, error: null });
    } catch (e) { s.error = String(e.message || e).slice(0, 200); console.log(`::warning::sign source "${name}" failed: ${s.error}`); }
  }
  return st;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1], now = Math.floor(Date.now() / 1000);
  const st = await collect(readJson(arg('state'), {}), now);
  writeJson(arg('state'), st);
  writeJson(path.join(arg('out'), 'sign-readings.json'), { v: 1, generated: now, credit: 'RIPE NCC RIPEstat; adsb.lol, ODbL 1.0', ...st });
}
