// Turns the two sources into counts for each region. No network here, so all of it can be tested.
import { regionId } from './regions.mjs';

const WAR = /Government of (Russia|Ukraine)/;
/** Recorded attacks of the Russia-Ukraine war that killed civilians: region, month, how many. Rows as UCDP publishes them. */
export function attacks(rows) {
  const out = [];
  for (const r of rows) {
    const country = r.country === 'Ukraine' ? 'UA' : /^Russia/.test(r.country) ? 'RU' : null;
    if (!country || !(+r.deaths_civilians > 0) || +r.date_prec > 2) continue; // a date known only to the month or worse can't be placed
    if (r.type_of_violence === '1' ? !/Russia.*Ukraine|Ukraine.*Russia/.test(r.dyad_name) : r.type_of_violence !== '3' || !WAR.test(r.dyad_name)) continue;
    const id = regionId(r.adm_1, country); if (id) out.push({ id, month: r.date_end.slice(0, 7), killed: +r.deaths_civilians });
  }
  return out;
}
/** Puts the months one file covers into the history, replacing what was there, so a corrected file never counts anyone twice. */
export function merge(history, list, from, to) {
  for (const r of Object.values(history.regions)) for (const m of Object.keys(r)) if (m >= from && m <= to) delete r[m];
  for (const a of list) if (a.month >= from && a.month <= to) { const c = (history.regions[a.id] ??= {})[a.month] ??= [0, 0]; c[0]++; c[1] += a.killed; }
  if (to > history.dataTo) history.dataTo = to;
  return history;
}

const DAY = 86400e3, when = (s) => Date.parse(s.trim().replace(' ', 'T'));
/** The end of the siren list: for each region, on which of the last `days` whole UTC days a red alert was on. The first line may be cut in half. */
export function redDays(text, days = 28) {
  const list = [];
  let newest = 0;
  for (const line of text.split('\n').slice(1)) {
    const c = line.split(','); if (c.length < 8) continue;
    const from = when(c[4]), to = when(c[5]); if (!Number.isFinite(from) || !Number.isFinite(to)) continue;
    newest = Math.max(newest, from);
    const id = c[7] === 'red' ? regionId(c[0], 'UA') : null; if (id) list.push({ id, from, to });
  }
  const first = Math.floor(newest / DAY) * DAY - days * DAY, regions = {}; // the newest day is still going on
  for (const a of list) for (let i = Math.max(0, Math.floor((a.from - first) / DAY)); i < days && first + i * DAY < a.to; i++) (regions[a.id] ??= Array(days).fill(0))[i] = 1;
  const start = Math.min(...text.split('\n').slice(1, 40).map((l) => when(l.split(',')[4] || '')).filter(Number.isFinite));
  return { newest, first, days, enough: start <= first, regions };
}
/** How often Russia named each region in its reports of the last `days` days. It reports what it shot down, not what got through. */
export function namedDays(reports, now, days = 7) {
  const seen = {};
  for (const r of reports || []) { const t = Date.parse(r.published); if (t > now - days * DAY && t <= now) for (const o of r.over || []) (seen[`${o.country}|${o.name}`] ??= new Set()).add(r.published.slice(0, 10)); }
  return Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.size]));
}
