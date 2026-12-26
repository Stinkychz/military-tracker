#!/usr/bin/env node
// Reads official Japanese, Taiwanese and Chinese notices about once an hour and writes asia/latest.json.
// Usage: node recorder/asia/collect.mjs --state _live/state/asia.json --out _live/asia [--force]
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { UA } from '../lib/http.mjs';
import { readJson, writeJson } from '../lib/store.mjs';
import * as P from './parse.mjs';

const DAY = 86400e3, GAP = 55 * 60e3;
const JAPAN = 'https://www.mod.go.jp/js/press/index.html', TAIWAN = 'https://pla-tracker.skyfaring.net/data/records.csv';
// The script is what the ministry's front page shows and has the newest releases; the list page goes further back.
const MISSILES = ['https://www.mod.go.jp/j/press/news/news_ja.js', 'https://www.mod.go.jp/j/press/news/index.html'];
// Coastal offices only. The river offices don't cover the sea.
export const OFFICES = {
  Liaoning: 'c8896863b1014c438705536a03eb46ff', Hebei: '93b73989d22045f9bc3270a6eba35180', Tianjin: 'bdba5fad6e5d48679f970fcf8efb8636',
  Shandong: '36ea3354c8f84953aba082d6d989c750', Lianyungang: 'fa4501f3dbe44f70bc726f27132d4e04', Jiangsu: 'b5b0f3c7630d4967b1e6b06208575d15',
  Shanghai: '94df14ce1110415da44e67593e76619f', Zhejiang: '8e10ea74eb9e4c9690f8f891968add80', Fujian: '7b08405760384570a0fb44e9204c4b1d',
  Guangdong: '1e478d409e854918bf12478b8a19f4a8', Shenzhen: '325fdc0892b44313a63ee5c165be98ec', Guangxi: '86de2fffff2c47f98359fd1f20d6508f', Hainan: 'd3340711057b494b8fa09eedc4c5ead9',
};
export const CREDITS = [
  { source: 'Japan Ministry of Defense, Joint Staff', url: JAPAN, license: 'Public Data License 1.0', licenseUrl: 'https://www.digital.go.jp/resources/open_data/public_data_license_v1.0', changed: 'Titles translated, and positions worked out from the distances and directions given, by this project.' },
  { source: 'Japan Ministry of Defense, North Korean missile releases', url: MISSILES[1], license: 'Public Data License 1.0', licenseUrl: 'https://www.digital.go.jp/resources/open_data/public_data_license_v1.0', changed: 'Translated and summarised by this project. The circle covers the named part of North Korea, not a launch site.' },
  { source: 'Japan Coast Guard, Senkaku Islands counts', url: 'https://www.kaiho.mlit.go.jp/mission/senkaku/senkaku.html', license: 'Public Data License 1.0', licenseUrl: 'https://www.digital.go.jp/resources/open_data/public_data_license_v1.0', changed: 'Daily counts extracted from the monthly tables by this project.' },
  { source: 'Taiwan (ROC) Ministry of National Defense daily counts, compiled by Adam Pan (PLA tracker)', url: 'https://pla-tracker.skyfaring.net/en/', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', changed: 'Second-hand copy of the ministry\'s figures. Zones translated, and unclear crossing counts left out, by this project.' },
  { source: 'China Maritime Safety Administration', url: `https://www.msa.gov.cn/${OFFICES.Guangdong}/index.jhtml`, license: 'No reuse terms found; only the facts of each public safety notice are kept, with a link', licenseUrl: null, changed: 'Areas and dates extracted by this project.' },
];

const PDFS_PER_RUN = 40;
let reader; // whether pdftotext is there; looked up once
export function pdfText(buf) {
  const read = () => execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', '-', '-'], { input: buf, encoding: 'utf8', timeout: 15000, maxBuffer: 8e6 });
  if (reader) return read();
  try { const t = read(); reader = true; return t; } catch (e) {
    // GitHub's runner may not carry the tool. Installing it here means it is fetched only when there is a new release to read.
    if (e.code !== 'ENOENT' || reader === false || !process.env.GITHUB_ACTIONS) throw e;
    reader = false;
    execFileSync('sudo', ['apt-get', 'install', '-yq', 'poppler-utils'], { stdio: 'ignore', timeout: 60000 });
    reader = true;
    return read();
  }
}

/** Whether a site's robots.txt lets a general crawler read a path. The longest matching rule wins. */
export function allowed(robots, pathname) {
  let on = false, inAgents = false, best = [-1, true];
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*?)\s*(?:#.*)?$/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2];
    if (k === 'user-agent') { if (!inAgents) on = false; inAgents = true; if (v === '*') on = true; continue; }
    inAgents = false;
    if (!on || !v) continue;
    const re = new RegExp('^' + v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\?\$$/, '$'));
    if (re.test(pathname) && (v.length > best[0] || (v.length === best[0] && k === 'allow'))) best = [v.length, k === 'allow'];
  }
  return best[1];
}

export async function run({ stateFile, outDir, force = false, now = Date.now(), wait = 3000, fetchImpl = fetch, readPdf = pdfText, log = console.log }) {
  const st = readJson(stateFile, { last: 0, japan: {}, taiwan: {}, china: {}, seen: {}, sources: {} });
  if (!force && now - st.last < GAP) return { skipped: true };
  st.cancelled ||= {}; st.missiles ||= {}; st.senkaku ||= {};
  const robots = {};
  async function get(url, as = 'text') {
    const u = new URL(url);
    // One more try after a pause when a site is slow or broken. A refusal (4xx) is final.
    const ask = async (x) => {
      for (let i = 0; ; i++) {
        try {
          const r = await fetchImpl(x, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
          if (r.status < 500 || i) return r;
        } catch (e) { if (i) throw e; }
        await new Promise((ok) => setTimeout(ok, wait));
      }
    };
    robots[u.origin] ??= ask(u.origin + '/robots.txt').then(async (r) => {
      if (r.ok) { const t = await r.text(); return /^\s*</.test(t) ? '' : t; } // some sites answer with a web page when they have no such file
      if (r.status >= 500) throw new Error(`robots.txt HTTP ${r.status}`);
      return '';
    });
    if (!allowed(await robots[u.origin], u.pathname)) throw new Error(`the site's robots.txt does not allow ${u.pathname}`);
    const r = await ask(url);
    if (!r.ok) throw new Error(`HTTP ${r.status} from ${u.pathname}`);
    return r[as]();
  }
  const iso = (t) => new Date(t).toISOString();
  const source = async (name, read) => {
    const s = (st.sources[name] ||= { lastOk: null, error: null });
    try { await read(); s.lastOk = iso(now); s.error = null; } catch (e) { s.error = String(e.message || e).slice(0, 200); log(`::warning::asia source "${name}" failed: ${s.error}`); }
  };

  await Promise.all([
    source('japan', async () => { 
      const list = P.japanReleases(await get(JAPAN), JAPAN);
      for (const r of list) st.japan[r.id] = { sightings: null, hulls: [], ...st.japan[r.id], ...r };
      // Exact points are only inside the PDFs. Newest first, a few each hour until the backlog is read.
      let left = PDFS_PER_RUN;
      for (const r of list) {
        const rec = st.japan[r.id];
        if (rec.sightings || (rec.tries || 0) >= 3 || now - Date.parse(r.published) > 120 * DAY || left-- <= 0) continue;
        try { Object.assign(rec, P.japanSightings(readPdf(Buffer.from(await get(r.url, 'arrayBuffer'))), r.published)); }
        catch (e) { rec.tries = (rec.tries || 0) + 1; log(`::warning::asia: ${r.id} not read: ${String(e.message || e).slice(0, 120)}`); }
      }
    }),
    source('missiles', async () => {
      const list = new Map();
      const down = [];
      // Either list is enough to carry on; a list that fails is still reported below.
      for (const u of MISSILES) try { for (const l of P.missileList(await get(u), u)) list.set(l.id, l); } catch (e) { down.push(e.message); }
      let left = 20, bad = 0;
      for (const l of [...list.values()].sort((a, b) => b.id.localeCompare(a.id))) {
        if (st.missiles[l.id] || now - Date.parse(l.published) > 400 * DAY || left-- <= 0) continue;
        try { st.missiles[l.id] = { ...l, ...P.missileReport(await get(l.url), l.published) }; } catch (e) { bad++; log(`::warning::asia: ${l.id} not read: ${String(e.message || e).slice(0, 120)}`); }
      }
      if (bad) down.push(`${bad} missile releases could not be read`);
      if (down.length) throw new Error(down.join('; '));
    }),
    source('senkaku', async () => {
      const jst = new Date(now + 9 * 3600e3), bad = [];
      // This month and last month every time, since tables are filled in late; older months once.
      for (let i = 0; i < 13; i++) {
        const d = new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth() - i, 1)), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, k = `${y}-${String(m).padStart(2, '0')}`;
        if (i > 1 && st.senkaku[k]?.complete) continue;
        const u = P.senkakuUrl(y, m);
        try { st.senkaku[k] = P.senkakuMonth(readPdf(Buffer.from(await get(u, 'arrayBuffer'))), y, m, u); } catch (e) {
          if (i === 0 && jst.getUTCDate() <= 5 && /HTTP 404/.test(e.message)) continue; // the new month's table is not out yet
          bad.push(`${k}: ${e.message}`);
        }
      }
      if (bad.length) throw new Error(bad.join('; '));
    }),
    source('taiwan', async () => {
      for (const d of P.taiwanTable(await get(TAIWAN), 'https://pla-tracker.skyfaring.net/en/')) st.taiwan[d.date] = d;
    }),
    ...[0, 1, 2].map(async (lane) => { for (const [office, id] of Object.entries(OFFICES).filter((_, i) => i % 3 === lane)) await source(`china-${office}`, async () => { // three at a time, so one site isn't hit 13 times at once
      const url = `https://www.msa.gov.cn/${id}/index.jhtml`;
      const unread = [], page = await get(url);
      for (const no of P.cancelled(P.text(page))) st.cancelled[no] ??= iso(now).slice(0, 10);
      for (const item of P.chinaList(page, url)) {
        if (st.seen[item.url] || now - Date.parse(item.published) > 30 * DAY) continue;
        const html = await get(item.url);
        try { st.china[item.url] = { ...item, office, ...P.chinaNotice(html, item) }; } catch (e) { unread.push(`${item.title}: ${e.message}`); }
        st.seen[item.url] = item.published;
      }
      if (unread.length) st.unread = [...unread.map((u) => ({ at: iso(now), office, notice: u })), ...(st.unread || [])].slice(0, 50);
    }); }),
  ]);

  const before = (n) => iso(now - n * DAY).slice(0, 10);
  for (const [k, r] of Object.entries(st.japan)) if (r.published < before(400)) delete st.japan[k];
  for (const [k, r] of Object.entries(st.missiles)) if (r.published < before(400)) delete st.missiles[k];
  for (const k of Object.keys(st.senkaku)) if (k < before(400).slice(0, 7)) delete st.senkaku[k];
  for (const k of Object.keys(st.taiwan)) if (k < before(400)) delete st.taiwan[k];
  for (const [k, r] of Object.entries(st.china)) if (r.to < before(90)) delete st.china[k];
  for (const [k, d] of Object.entries(st.seen)) if (d < before(120)) delete st.seen[k];
  for (const [k, d] of Object.entries(st.cancelled)) if (d < before(120)) delete st.cancelled[k];
  st.last = now;

  // Notices give Beijing time, so "today" there decides whether one is in force.
  const today = iso(now + 8 * 3600e3).slice(0, 10);
  const status = (c) => {
    if (st.cancelled[c.number]) return 'cancelled';
    const from = c.windows?.length ? c.windows.map((w) => w.start).sort()[0] : null, to = c.windows?.length ? c.windows.map((w) => w.end).sort().at(-1) : null, t = iso(now).slice(0, 16) + 'Z';
    if (from) return to <= t ? 'ended' : from > t ? 'announced' : 'in force';
    return c.to < today ? 'ended' : c.from > today ? 'announced' : 'in force';
  };
  const taiwan = Object.values(st.taiwan).sort((a, b) => b.date.localeCompare(a.date));
  writeJson(path.join(outDir, 'latest.json'), {
    v: 1, generated: iso(now), reviewed: false, credits: CREDITS, sources: st.sources, unread: st.unread || [],
    japan: Object.values(st.japan).map(({ tries, ...r }) => r).sort((a, b) => b.id.localeCompare(a.id)),
    missiles: Object.values(st.missiles).sort((a, b) => b.id.localeCompare(a.id)),
    senkaku: Object.values(st.senkaku).flatMap((x) => x.days).sort((a, b) => b.date.localeCompare(a.date)),
    taiwan,
    closures: Object.values(st.china).map((c) => ({ ...c, status: status(c) })).sort((a, b) => b.from.localeCompare(a.from)),
  });
  writeJson(stateFile, st);
  return { skipped: false, ok: Object.values(st.sources).filter((s) => !s.error).length, total: Object.keys(st.sources).length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!arg('state') || !arg('out')) { console.error('Usage: collect.mjs --state <file> --out <dir> [--force]'); process.exit(2); }
  const r = await run({ stateFile: arg('state'), outDir: arg('out'), force: process.argv.includes('--force') });
  console.log(r.skipped ? 'asia: skipped, last run under an hour ago' : `asia: ${r.ok} of ${r.total} sources answered`);
  if (!r.skipped && !r.ok) process.exitCode = 1;
}
