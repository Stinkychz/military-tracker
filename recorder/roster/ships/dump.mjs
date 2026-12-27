// Reads single Wikipedia articles out of the monthly dump, so nothing here ever meets Wikipedia's limit on page requests.
// The dump is a chain of bzip2 blocks of 100 articles each. Its index says which block an article is in, and the server can send just that block.
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import readline from 'node:readline';
import { Readable } from 'node:stream';
import { UA } from '../../lib/http.mjs';

const ROOT = 'https://dumps.wikimedia.org/enwiki/', root = (wiki) => ROOT.replace('enwiki', wiki);
const get = async (url, headers = {}) => {
  let err;
  for (let i = 1; i <= 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(300e3) });
      if (r.ok) return r;
      err = new Error(`HTTP ${r.status} ${url}`);
      if (r.status === 404) break;
    } catch (e) { err = e; }
    await new Promise((s) => setTimeout(s, i * 5000));
  }
  throw err;
};
const name = (d, kind, wiki = 'enwiki') => `${root(wiki)}${d}/${wiki}-${d}-pages-articles-multistream${kind}.bz2`;

/** Newest dump day whose article file and index are both complete. */
export async function latestDump() {
  const days = [...(await (await get(ROOT)).text()).matchAll(/href="(\d{8})\/"/g)].map((m) => m[1]).sort().reverse();
  for (const d of days.slice(0, 5)) {
    const j = await get(`${ROOT}${d}/dumpstatus.json`).then((r) => r.json()).catch(() => null);
    if (j?.jobs?.articlesmultistreamdump?.status === 'done') return d;
  }
  throw new Error('no finished dump found');
}

// A piece cut from a string keeps the whole string in memory. Copying what is kept brings a full run from over 4 GB down to a few hundred MB.
const copy = (x) => JSON.parse(JSON.stringify(x));
/** Finds the block of every wanted title. `want(title)` decides. Returns Map title -> [start, end]. */
export async function findPages(day, want, localIndex = '', wiki = 'enwiki') {
  const un = spawn('bzip2', ['-dc'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const src = localIndex ? fs.createReadStream(localIndex) : Readable.fromWeb((await get(name(day, '-index.txt', wiki))).body);
  src.on('error', (e) => un.stdout.destroy(e));
  src.pipe(un.stdin);
  const hit = new Map(), open = []; let at = -1, n = 0;
  for await (const line of readline.createInterface({ input: un.stdout, crlfDelay: Infinity })) {
    n++;
    const i = line.indexOf(':'), start = +line.slice(0, i);
    if (start !== at) { for (const t of open.splice(0)) hit.get(t)[1] = start; at = start; }
    const title = line.slice(line.indexOf(':', i + 1) + 1).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");
    if (want(title)) { const own = copy(title); hit.set(own, [start, 0]); open.push(own); }
  }
  if (n < (wiki === 'enwiki' ? 10e6 : 3e6)) throw new Error(`the index ended early, after ${n} lines`);
  return hit;
}

const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
export function parseBlock(xml) {
  const out = {};
  for (const [, p] of xml.matchAll(/<page>([\s\S]*?)<\/page>/g)) {
    const f = (re) => p.match(re)?.[1] || '';
    out[unxml(f(/<title>([^<]*)/))] = { title: unxml(f(/<title>([^<]*)/)), redirect: unxml(f(/<redirect title="([^"]*)"/)), revid: +f(/<revision>\s*<id>(\d+)/), edited: f(/<timestamp>([^<]*)/), text: unxml(f(/<text[^>]*>([\s\S]*?)<\/text>/)) };
  }
  return out;
}
/** Text of each title that `where` knows, from its block. Four blocks at a time. */
export async function readPages(day, titles, where, wiki = 'enwiki') {
  const blocks = new Map(), out = {};
  for (const t of titles) if (where.has(t)) { const [a, b] = where.get(t); (blocks.get(a) || blocks.set(a, { end: b, titles: [] }).get(a)).titles.push(t); }
  const todo = [...blocks];
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let x; (x = todo.shift());) {
      const [start, { end, titles: ts }] = x;
      const buf = Buffer.from(await (await get(name(day, '.xml', wiki), { Range: `bytes=${start}-${end ? end - 1 : ''}` })).arrayBuffer());
      const r = spawnSync('bzip2', ['-dc'], { input: buf, maxBuffer: 1 << 30 });
      if (r.status !== 0) throw new Error('a dump block could not be unpacked');
      const pages = parseBlock(r.stdout.toString('utf8'));
      for (const t of ts) if (pages[t]) out[t] = copy(pages[t]);
    }
  }));
  return out;
}
