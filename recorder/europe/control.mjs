#!/usr/bin/env node
// Who holds each populated place in Ukraine, from VIINA (Georgetown University, ODbL), a daily majority vote of five control maps.
// The source file has a row per place per day (over a gigabyte), so it is read as a stream and only changes are kept.
// With --history and --areas it also keeps the whole war's history and writes the areas each side held at past dates (recorder/control/ukraine.mjs).
// Usage: node recorder/europe/control.mjs --state _live/state/europe-control.json --out _live/europe [--history _live/state/control-ukraine.json --areas _live/control] [--force]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { steadyFetch } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import { outline } from '../control/shapes.mjs';
import { build, FIRST_YEAR, pack, timeline, write } from '../control/ukraine.mjs';

const BASE = 'https://raw.githubusercontent.com/zhukovyuri/VIINA/master/Data/';
const STORE = 'https://github.com/zhukovyuri/VIINA.git/info/lfs/objects/batch';
const AGENT = 'open-source-military-tracker/1.0 (automated, open source; twice a day)';
const DAY = 864e5, MAX_AGE = 10, NEAR_KM = 30;
const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

/** Splits one CSV line; these files quote only text fields. */
export const cells = (line) => (line.includes('"') ? [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1] ?? m[2]) : line.split(','));

/** Reads rows one at a time. Keeps, per place, its newest row and the days its status changed. */
export function reader() {
  const places = new Map();
  let col = null, rows = 0;
  return {
    line(l) {
      if (!l) return;
      const c = cells(l);
      if (!col) {
        col = Object.fromEntries(['geonameid', 'date', 'status', 'distfront_ucm', 'status_wiki', 'status_boost', 'status_dsm', 'status_isw', 'status_ucm'].map((k) => [k, c.indexOf(k)]));
        for (const k of ['geonameid', 'date', 'status']) if (col[k] < 0) throw new Error(`the file has no "${k}" column`);
        return;
      }
      const date = c[col.date].replace(/\D/g, '').slice(0, 8), status = c[col.status];
      if (date.length !== 8 || !/^(UA|RU|CONTESTED)$/.test(status)) return;
      rows++;
      const id = String(Math.trunc(+c[col.geonameid]));
      let p = places.get(id);
      if (!p) places.set(id, (p = { days: [] }));
      p.days.push(date + status[0]);
      if (!p.date || date > p.date) {
        p.date = date; p.status = status;
        const votes = ['wiki', 'boost', 'dsm', 'isw', 'ucm'].map((k) => c[col['status_' + k]]).filter((v) => /^(UA|RU|CONTESTED)$/.test(v || ''));
        p.agree = votes.filter((v) => v === status).length; p.votes = votes.length;
        p.km = col.distfront_ucm >= 0 && c[col.distfront_ucm] !== '' && Number.isFinite(+c[col.distfront_ucm]) ? Math.abs(+c[col.distfront_ucm]) : null;
      }
      if (p.days.length > 60) p.days = compact(p.days);
    },
    done() {
      if (rows < 1000) throw new Error(`only ${rows} rows could be read`);
      for (const p of places.values()) p.days = compact(p.days);
      return places;
    },
  };
}
/** Keeps only the first day of each run of the same status. The last known day is in `date`. */
function compact(days) {
  days.sort();
  return days.filter((d, i) => i === 0 || d[8] !== days[i - 1][8]);
}

const NAME = { U: 'UA', R: 'RU', C: 'contested' };
export function summarise(places, geo, now) {
  const last = [...places.values()].reduce((m, p) => (p.date > m ? p.date : m), '');
  if (now - Date.parse(iso(last)) > MAX_AGE * DAY) throw new Error(`newest control data is from ${iso(last)}`);
  const since = new Date(Date.parse(iso(last)) - 30 * DAY).toISOString().slice(0, 10).replaceAll('-', '');
  const groups = { RU: [], contested: [] }, near = [], changes = [], counts = { UA: 0, RU: 0, contested: 0 };
  let matched = 0;
  for (const f of geo.features) {
    const a = f.properties, p = places.get(String(Math.trunc(a.geonameid)));
    if (!p) continue;
    matched++;
    const holder = NAME[p.status[0]], at = { name: a.asciiname || a.name, lat: +(+a.latitude).toFixed(4), lon: +(+a.longitude).toFixed(4) };
    counts[holder]++;
    if (groups[holder] && f.geometry) groups[holder].push(...(f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]));
    const d = p.days.at(-1), before = p.days.at(-2);
    const changed = before ? iso(d) : null;
    if (before && d.slice(0, 8) >= since) changes.push({ ...at, from: NAME[before[8]], to: holder, date: changed });
    if (holder === 'contested' || (p.km !== null && p.km <= NEAR_KM)) near.push({ ...at, holder, agree: p.agree, votes: p.votes, km: p.km === null ? null : Math.round(p.km), since: changed, population: +a.population || null });
  }
  if (matched < 0.9 * geo.features.length) throw new Error(`only ${matched} of ${geo.features.length} places matched`);
  changes.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
  return { asOf: iso(last), counts, changes, places: near, areas: { RU: outline(groups.RU), contested: outline(groups.contested) } };
}

async function get(url, init = {}) {
  const r = await steadyFetch(url, { ...init, headers: { 'User-Agent': AGENT, ...init.headers } }, { timeout: 60000 });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
  return Buffer.from(await r.arrayBuffer());
}
/** Large files are kept outside the repository: it holds a short pointer, and GitHub's large-file store gives the address. */
export function pointer(buf) {
  const m = buf.length < 1000 && String(buf).match(/^version https:\/\/git-lfs[^]*?\noid sha256:([0-9a-f]{64})\nsize (\d+)/);
  return m ? { oid: m[1], size: +m[2] } : null;
}
async function getLarge(url) {
  const buf = await get(url), object = pointer(buf);
  if (!object) return buf;
  const type = 'application/vnd.git-lfs+json';
  const answer = JSON.parse(await get(STORE, { method: 'POST', headers: { Accept: type, 'Content-Type': type }, body: JSON.stringify({ operation: 'download', transfers: ['basic'], objects: [object] }) }));
  const o = answer.objects?.[0], link = o?.actions?.download;
  if (!link) throw new Error(`large-file store: ${o?.error?.message || answer.message || 'no address given'}`);
  const file = await get(link.href, { headers: link.header });
  if (file.length !== object.size) throw new Error(`got ${file.length} of ${object.size} bytes`);
  return file;
}
async function readZip(file, onLine) {
  const p = spawn('unzip', ['-p', file], { stdio: ['ignore', 'pipe', 'ignore'] });
  const code = new Promise((ok, no) => { p.on('close', ok); p.on('error', no); });
  let rest = '';
  p.stdout.setEncoding('utf8');
  for await (const chunk of p.stdout) {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    for (const l of lines) onLine(l.trimEnd());
  }
  onLine(rest.trimEnd());
  if (await code) throw new Error('the archive could not be opened');
}

async function readYear(year) {
  const tmp = path.join(os.tmpdir(), `control-${process.pid}-${year}.zip`), r = reader();
  try {
    fs.writeFileSync(tmp, await getLarge(`${BASE}control_latest_${year}.zip`));
    await readZip(tmp, (l) => r.line(l));
  } finally { fs.rmSync(tmp, { force: true }); }
  return r.done();
}
/** Puts the changes of finished years in front of this year's, so that nothing is forgotten on 1 January. */
export function withEarlier(places, years) {
  const line = timeline(years, null);
  if (!line) return places;
  const days = new Map();
  for (const [day, id, s] of line.log) (days.get(String(id)) || days.set(String(id), [`${line.from.replaceAll('-', '')}U`]).get(String(id))).push(day + s);
  for (const [id, p] of places) {
    const d = days.get(id);
    if (!d) continue;
    // A place already held on the first day has that as its start, not as a change.
    if (d[1]?.slice(0, 8) === d[0].slice(0, 8)) d.shift();
    p.days = compact([...d, ...p.days]);
  }
  return places;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => (process.argv.includes('--' + n) ? process.argv[process.argv.indexOf('--' + n) + 1] : null);
  const st = readJson(arg('state'), { lastTry: 0, lastOk: null, error: null }), now = Date.now(), dir = arg('out');
  const history = arg('history'), past = history ? readJson(history, { v: 1, years: {} }) : null, thisYear = new Date(now).getUTCFullYear();
  const missing = () => (past ? Array.from({ length: thisYear - FIRST_YEAR }, (_, i) => FIRST_YEAR + i).filter((y) => !past.years[y]) : []);
  if (!missing().length && now - st.lastTry < (st.error ? 0.5 : 12) * 3600e3 - 5 * 60e3 && !process.argv.includes('--force')) process.exit(0);
  st.lastTry = now;
  try {
    // A finished year is read once. A year takes about 25 seconds, so a run that has used its time leaves the rest to the next one.
    for (const y of missing()) {
      if (Date.now() - now > (+arg('budget') || 45) * 1000) break;
      try { past.years[y] = pack(await readYear(y)); writeJson(history, past); console.log(`control: read ${y}`); } catch (e) { console.log(`::warning::control: ${y} could not be read: ${e.message}`); if (y !== thisYear - 1) break; }
    }
    const [current, geo] = await Promise.all([
      // The new year's file appears a few days into January. Until then the last year's is the newest there is.
      readYear(thisYear).catch((e) => { if (/HTTP 404/.test(e.message) && new Date(now).getUTCMonth() === 0) return readYear(thisYear - 1); throw e; }),
      get(`${BASE}gn_UA_tess.geojson`).then((b) => JSON.parse(b))]);
    const now1 = pack(current), year = now1.last.slice(0, 4), earlier = Object.fromEntries(Object.entries(past?.years || {}).filter(([y]) => y < year));
    writeJson(path.join(dir, 'control.json'), { v: 1, generated: new Date(now).toISOString(), source: 'VIINA 2.0, Zhukov and Ayers, Georgetown University', url: 'https://github.com/zhukovyuri/VIINA',
      license: 'ODbL 1.0', licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
      note: 'Majority vote of up to five control maps (DeepStateMap, the Institute for the Study of War, UAControlMap, Wikipedia, news reports). Areas are drawn from whole settlements, so edges are only as fine as the distance between villages. It shows who holds places, not where troops are.',
      ...summarise(withEarlier(current, earlier), geo, now) });
    if (past && arg('areas') && Object.keys(earlier).length === +year - FIRST_YEAR) {
      const before = readJson(new URL('../control/ukraine-before.json', import.meta.url), null);
      const made = build(timeline({ ...earlier, [year]: now1 }, before.places), geo);
      write(arg('areas'), made);
      console.log(`control: ${made.dates.length} dates, ${made.dates[0]} to ${made.dates.at(-1)}`);
    }
    Object.assign(st, { lastOk: now, error: null });
  } catch (e) {
    st.error = String(e.message || e).slice(0, 200);
    console.log(`::warning::europe source "control" failed: ${st.error}`);
  }
  writeJson(path.join(dir, 'control-status.json'), { lastOk: st.lastOk && new Date(st.lastOk).toISOString(), error: st.error });
  writeJson(arg('state'), st);
}
