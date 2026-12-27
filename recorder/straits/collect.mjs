#!/usr/bin/env node
// Once a day, reads how many ships passed each strait that matters to a conflict, and writes straits.json with weekly averages.
// Source: IMF PortWatch. Its terms allow showing the numbers with credit but not bulk downloads, so this asks only for a few straits and the newest days.
// Usage: node recorder/straits/collect.mjs --state _live/state/straits.json --out _live [--force]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getJson } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';

const DAY = 86400e3, iso = (t) => new Date(t).toISOString().slice(0, 10), FROM = '2025-01-01', REFERENCE = '2025';
const URL_ = 'https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query';
/** The strait's number at PortWatch, its name in a sentence, and the conflicts whose pages show it. */
export const STRAITS = [['6', 'the Strait of Hormuz', ['iran']], ['4', 'the Bab el-Mandeb strait', ['yemen-saudi']], ['11', 'the Taiwan Strait', ['taiwan']], ['28', 'the Kerch Strait', ['ukraine']]];

export function ask(id, since) {
  return `${URL_}?${new URLSearchParams({ where: `portid='chokepoint${id}' AND date>=DATE '${since}'`, outFields: 'date,n_total,n_tanker', orderByFields: 'date', resultRecordCount: '2000', f: 'json' })}`;
}
/** Newest days replace what is kept: PortWatch corrects the last weeks. Rows that aren't a day and a count are dropped. */
export function merge(kept, answer) {
  if (!Array.isArray(answer?.features)) throw new Error(answer?.error?.message || 'no rows');
  const days = { ...kept };
  for (const { attributes: a } of answer.features) if (/^\d{4}-\d\d-\d\d$/.test(a?.date) && Number.isInteger(a.n_total) && a.n_total >= 0) days[a.date] = [a.n_total, a.n_tanker ?? null];
  return days;
}
/** Whole weeks counted back from the newest day, so the last point is never half a week. A week with fewer than 5 days is left out. */
export function weekly(days, weeks = 52) {
  const all = Object.keys(days).sort(), end = Date.parse(all.at(-1)), out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const from = iso(end - (w * 7 + 6) * DAY), to = iso(end - w * 7 * DAY), l = all.filter((d) => d >= from && d <= to);
    if (l.length >= 5) out.push([to, +(l.reduce((s, d) => s + days[d][0], 0) / l.length).toFixed(1)]);
  }
  return out;
}
export function strait([id, name, conflicts], days) {
  const ref = Object.entries(days).filter(([d]) => d.startsWith(REFERENCE)), weeks = weekly(days);
  if (ref.length < 300 || weeks.length < 4) return null;
  return { id: `chokepoint${id}`, name, conflicts, to: Object.keys(days).sort().at(-1), usual: Math.round(ref.reduce((s, [, v]) => s + v[0], 0) / ref.length), usualYear: REFERENCE, weeks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1], now = Date.now(), st = readJson(arg('state'), { lastOk: 0, lastTry: 0, days: {} });
  if (!process.argv.includes('--force') && (now - st.lastOk < 23 * 3600e3 || now - st.lastTry < 3 * 3600e3)) process.exit(0);
  st.lastTry = now; let bad = 0;
  for (const [id] of STRAITS) try {
    const have = Object.keys(st.days[id] || {}).sort().at(-1);
    st.days[id] = merge(st.days[id], await getJson(ask(id, have ? iso(Date.parse(have) - 42 * DAY) : FROM)));
  } catch (e) { bad++; console.log(`::warning::Strait ${id} failed: ${String(e.message || e).slice(0, 200)}`); }
  if (!bad) st.lastOk = now;
  // The reference year stays; between it and the last 13 months nothing is needed.
  const keep = iso(now - 400 * DAY); for (const d of Object.values(st.days)) for (const k of Object.keys(d)) if (k < keep && !k.startsWith(REFERENCE)) delete d[k];
  const straits = STRAITS.map((s) => (st.days[s[0]] ? strait(s, st.days[s[0]]) : null)).filter(Boolean);
  if (straits.length) writeJson(path.join(arg('out'), 'straits.json'), { v: 1, generated: now, lastOk: st.lastOk || null, source: 'International Monetary Fund, PortWatch, Daily Chokepoints Data', url: 'https://portwatch.imf.org/', note: 'Ships counted from the signals they send. Ships that switch their signal off are missed. Averages for each week are worked out here from the daily counts.', straits });
  writeJson(arg('state'), st);
  console.log(straits.map((s) => `${s.name}: ${s.weeks.at(-1)[1]} a day, ${s.usual} in ${s.usualYear}`).join('; '));
}
