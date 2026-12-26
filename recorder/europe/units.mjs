#!/usr/bin/env node
// Which Russian units are reported to be fighting in which direction, from the daily assessments of the Institute for the
// Study of War, published by the Critical Threats Project. Only facts are kept (unit, area, date, who said so) with a link
// to the day's page. Areas are whole front sectors or regions, never a unit's position.
// Usage: node recorder/europe/units.mjs --state _live/state/europe-units.json --out _live/europe [--force]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { SECTORS } from './parse.mjs';

const HOUR = 3600e3, DAY = 24 * HOUR, KEEP_DAYS = 90, PAGES_PER_RUN = 4;
const REGIONS = JSON.parse(fs.readFileSync(new URL('./regions.json', import.meta.url), 'utf8'));
const sector = (id) => { const [, name, , lat, lon, radiusKm] = SECTORS.find((s) => s[0] === id); return { name, lat, lon, radiusKm }; };
const region = (id, name) => { const r = REGIONS.find((x) => x.id === id); return { name, lat: r.lat, lon: r.lon, radiusKm: r.radiusKm }; };
// Longer names first: "northern Kharkiv Oblast" is not all of Kharkiv Oblast.
const AREAS = [
  [/northern Sumy Oblast|Sumy direction/i, sector('northern-slobozhansky')], [/northern Kharkiv Oblast|Kharkiv(?: City)? direction|Vovchansk direction/i, sector('southern-slobozhansky')],
  [/Kup[iy]+ansk direction/i, sector('kupiansk')], [/Borova direction/i, { name: 'Borova', lat: 49.38, lon: 37.62, radiusKm: 25 }], [/Lyman direction/i, sector('lyman')],
  [/Slov[iy]+ansk direction/i, sector('sloviansk')], [/Kramatorsk direction/i, sector('kramatorsk')], [/Kost[iy]+antyn[iy]vka direction|Kostyantynivka-Druzhkivka/i, sector('kostiantynivka')],
  [/Pokrovsk direction|Dobropil+[iy]*a (?:direction|tactical area)/i, sector('pokrovsk')], [/Oleksandrivka direction/i, sector('oleksandrivka')], [/Hul[iy]+aipole direction/i, sector('huliaipole')],
  [/Orikhiv (?:direction|tactical area)|Mala Tokmachka|western Zaporizh[iz]*h?ia Oblast/i, sector('orikhiv')], [/Kherson direction|Kherson Oblast/i, sector('prydniprovske')],
  [/Kaliningrad Oblast/i, region('RU-KGD', 'Kaliningrad region')], [/Belgorod Oblast/i, region('RU-BEL', 'Belgorod region')], [/Kursk Oblast/i, region('RU-KRS', 'Kursk region')], [/Bryansk Oblast/i, region('RU-BRY', 'Bryansk region')],
];
const KIND = '(?:Brigade|Division|Regiment|Army Corps|Battalion)';
const ONE = new RegExp(`(\\d+(?:st|nd|rd|th)) ((?:[A-Z][\\w'’-]*(?: \\([A-Z]+\\))? )*?${KIND})s?\\b`, 'g');
const SEVERAL = /((?:\d+(?:st|nd|rd|th),? (?:and )?){2,})([a-z][a-z ]*?) (regiment|brigade|division)s\b/g;
const cap = (s) => s.replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase());

/** Unit names in one sentence, in order. Words in brackets name the parent formation, not a unit seen there. */
export function unitNames(sentence) {
  const s = sentence.replace(/\((?:[^()]|\([^()]*\))*\)/g, ' ').replace(/under the operational command of.*?(?=\bin\b|$)/i, ' ').replace(/\s+/g, ' ');
  const out = [];
  for (const m of s.matchAll(SEVERAL)) for (const [n] of m[1].matchAll(/\d+(?:st|nd|rd|th)/g)) out.push([m.index, `${n} ${cap(m[2])} ${cap(m[3])}`]);
  for (const m of s.matchAll(ONE)) out.push([m.index, `${m[1]} ${m[2]}`]);
  return [...new Set(out.sort((a, b) => a[0] - b[0]).map((x) => x[1]))];
}
const strip = (h) => h.replace(/<a [^>]*>\s*\[\w+\]\s*<\/a>/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&(rsquo|#8217|#39);/g, "'").replace(/\[[lxvi\d]+\]/g, ' ').replace(/\s+/g, ' ').trim();
const MONTHS = 'January February March April May June July August September October November December'.split(' ');

/** Reports on one day's page. Throws when the page is not an assessment, so a changed layout is not read as "no units". */
export function unitReports(html, day) {
  const paras = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => strip(m[1]));
  if (paras.filter((p) => /Russian forces/.test(p)).length < 10) throw new Error(`the page for ${day} does not read like an assessment`);
  const out = [];
  for (const p of paras) for (const s of p.split(/(?<=[a-z)\]]{2})\.\s+(?=[A-Z])/)) {
    // Guesses, older sightings and plans are not reports of where a unit is.
    if (!/elements of/i.test(s) || !/\b(operating|attack(?:ed|ing)|advanc(?:ed|ing)|deployed|fighting)\b/i.test(s) || !/Russian/.test(s) || /possible|previously|likely|may be|will |intends?|plan(?:s|ning|ned)?\b|struck/i.test(s)) continue;
    const area = AREAS.find(([re]) => re.test(s))?.[1], units = unitNames(s);
    if (!area || !units.length) continue;
    const said = new RegExp(`\\bon (${MONTHS.join('|')}) (\\d{1,2})\\b`).exec(s);
    let date = day;
    if (said) {
      const at = (y) => `${y}-${String(MONTHS.indexOf(said[1]) + 1).padStart(2, '0')}-${said[2].padStart(2, '0')}`;
      date = at(+day.slice(0, 4)); if (date > day) date = at(day.slice(0, 4) - 1);
      if (Date.parse(day) - Date.parse(date) > 14 * DAY) continue;
    }
    const by = /milblogger|Russian M[oO]D|Russian source/i.test(s) ? 'a Russian source' : /Mashovets|Ukrainian/i.test(s) ? 'a Ukrainian source' : 'ISW';
    for (const unit of units) out.push({ unit, country: 'RU', area: area.name, lat: area.lat, lon: area.lon, radiusKm: area.radiusKm, reported: date, by });
  }
  return out;
}
export const pageUrl = (day) => { const [y, m, d] = day.split('-'); return `https://www.criticalthreats.org/analysis/russian-offensive-campaign-assessment-${MONTHS[m - 1].toLowerCase()}-${+d}-${y}`; };

export async function run({ stateFile, out, now = Date.now(), force = false, fetchImpl = fetch, pages = PAGES_PER_RUN }) {
  const st = readJson(stateFile, { lastTry: 0, lastOk: null, error: null, done: {} });
  if (!force && now - st.lastTry < HOUR - 5 * 60e3) return st;
  st.lastTry = now;
  const file = path.join(out, 'russian-units.json'), old = readJson(file, null);
  const iso = (t) => new Date(t).toISOString().slice(0, 10), oldest = iso(now - KEEP_DAYS * DAY);
  let reports = (old?.reports || []).filter((r) => r.reported >= oldest), left = pages, read = 0;
  try {
    for (let back = 0; back < KEEP_DAYS && left; back++) {
      const day = iso(now - back * DAY);
      if (st.done[day]) continue;
      left--;
      const url = pageUrl(day), r = await fetchImpl(url, { headers: { 'User-Agent': `${UA}/1.0 (automated, open source; once a day)` }, signal: AbortSignal.timeout(20000) });
      const page = r.ok ? await r.text() : '';
      if (r.status === 404 || /We can't find any record of that here/.test(page)) { if (back >= 3) st.done[day] = 'no page'; continue; } // holidays have none; new pages come late in the day
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const found = unitReports(page, day).map((x) => ({ ...x, url }));
      reports = reports.filter((x) => x.url !== url).concat(found);
      st.done[day] = found.length; read++;
    }
    for (const d of Object.keys(st.done)) if (d < oldest) delete st.done[d];
    const newest = Object.keys(st.done).filter((d) => st.done[d] !== 'no page').sort().at(-1);
    if (!newest || now - Date.parse(newest) > 7 * DAY) throw new Error(`newest page read is ${newest || 'none'}`);
    // The same unit in the same area is one entry, at its newest report.
    const seen = new Set();
    reports = reports.sort((a, b) => b.reported.localeCompare(a.reported) || a.unit.localeCompare(b.unit)).filter((r) => { const k = r.unit + r.area; return !seen.has(k) && seen.add(k); });
    if (read || !old) writeJson(file, { v: 1, generated: new Date(now).toISOString(), asOf: newest, source: "Institute for the Study of War and AEI's Critical Threats Project",
      note: 'Units reported to have parts in an area on that date. A unit may be split over several areas or have moved since. Circles are whole sectors or regions, not positions. Only units the assessment names, so most are missing.', reports });
    Object.assign(st, { lastOk: now, error: null });
  } catch (e) {
    st.error = String(e.message || e).slice(0, 200);
    console.log(`::warning::europe source "russian-units" failed: ${st.error}`);
  }
  writeJson(path.join(out, 'russian-units-status.json'), { lastOk: st.lastOk && new Date(st.lastOk).toISOString(), error: st.error });
  writeJson(stateFile, st);
  return st;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
  await run({ stateFile: arg('state'), out: arg('out'), force: process.argv.includes('--force') });
}
