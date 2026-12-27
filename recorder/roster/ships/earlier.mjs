#!/usr/bin/env node
// Goes back through the archives for the newest dated place of every Chinese and Russian ship, so a ship not reported lately still has its last known place.
// Run by a developer when a reader improves, never by the recording. Writes earlier.json, the newest sightings of each ship.
// Usage: node recorder/roster/ships/earlier.mjs --roster <ships.json> [--cache <folder of pages already read>]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { finder } from './place.mjs';
import { chinaPage, feedItems, fromBlog, fromChina } from './reports.mjs';
import { chinaShips, chinesePage, fromChinese } from './chinese.mjs';
import { fromRussianPost, postsIn, russianShips } from './russian.mjs';
import { UA } from '../../lib/http.mjs';

const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
const units = JSON.parse(fs.readFileSync(arg('roster'))).units, cache = arg('cache'), KEEP = 4, find = finder(units), cn = chinaShips(units), ru = russianShips(units), out = [];
if (cache) fs.mkdirSync(cache, { recursive: true });
async function get(url) {
  const file = cache && path.join(cache, url.replace(/[^\p{L}\p{N}]+/gu, '_').slice(-120));
  if (file && fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60e3) }); if (r.status === 404) return ''; if (r.ok) { const t = await r.text(); if (file) fs.writeFileSync(file, t); return t; } } catch { /* tried again */ }
    await new Promise((ok) => setTimeout(ok, 2000 * (i + 1)));
  }
  console.log(`not read: ${url}`); return '';
}
const pool = async (list, n, f) => { const q = [...list]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await f(q.shift()); })); };
const said = {}, add = (from, list) => { said[from] = (said[from] || 0) + list.length; out.push(...list); };

// Japan's releases since 2022, already read for the estimates.
for (const x of JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('../../estimates/history.json.gz', import.meta.url))))) {
  if (!['CN', 'RU'].includes(x.navy) || x.lat == null) continue;
  const u = find.hull(x.navy, x.id.split('-')[1], x.cls, true); if (u) add('Japan', [{ country: x.navy, name: u.name, hull: u.hull, t: new Date(x.t).toISOString().slice(0, 10), place: x.place, lat: x.lat, lon: x.lon, radiusKm: x.radiusKm, status: 'underway', source: 'Japan Joint Staff', url: x.url }]);
}
// The weekly Russian fleet report, from December 2018 on.
for (const i of [1, 151, 301]) for (const x of feedItems(await get(`https://russianfleetanalysis.blogspot.com/feeds/posts/default?alt=rss&max-results=150&start-index=${i}`))) if (x.published) add('Russian Fleet Analysis', fromBlog(x, 'Russian Fleet Analysis', units));
// The Russian defence ministry's own posts, as far back as its public page's search goes.
await pool(['фрегат', 'корвет', 'БДК', 'большой десантный корабль', 'крейсер', 'ракетный корабль', 'противолодочный корабль', 'тральщик', 'отряд кораблей', 'патрульный корабль', 'разведывательный корабль', 'учебный корабль', 'Каспийской флотилии', 'Балтийского флота корабль', 'Черноморского флота корабль', 'Северного флота корабль', 'Тихоокеанского флота корабль'], 3, async (q) => {
  for (let page = 0, before = ''; page < 8; page++) {
    const posts = postsIn(await get(`https://t.me/s/mod_russia?q=${encodeURIComponent(q)}${before && `&before=${before}`}`)); if (!posts.length) break;
    for (const p of posts) add('Russian Ministry of Defence', fromRussianPost(p, ru));
    const next = String(Math.min(...posts.map((p) => +p.id.split('/')[1]))); if (next === before) break; before = next;
  }
});
// China Military Online, in English and in Chinese.
const EN = 'http://eng.chinamil.com.cn/', links = new Map(), pages = (base, n) => Array.from({ length: n }, (_, i) => `${base}/index${i ? `_${i + 1}` : ''}.html`);
const lists = [...['CHINA_209163/TopStories_209189', 'CHINA_209163/Features_209191', '2025xb/C_251453/TE', '2025xb/C_251453/EC', '2025xb/C_251453/M_251459', '2025xb/M_251449/P_251468', '2025xb/H_251454/L_251456', '2025xb/B'].flatMap((s) => pages(EN + s, 10)), ...['hj_208557', 'hj_208557/jdt_208558', 'tp_207717'].flatMap((s) => pages(`http://www.81.cn/${s}`, 10))];
await pool(lists, 5, async (l) => { for (const m of (await get(l)).matchAll(/<a[^>]+href="((?:[^"]*\/)?\d{8}\.html)"[^>]*>([\s\S]*?)<\/a>/g)) { const u = new URL(m[1], l).href; links.set(u, `${links.get(u) || ''} ${m[2].replace(/<[^>]+>/g, ' ')}`); } });
const wanted = [...links].filter(([u, t]) => (u.startsWith(EN) ? /nav(?:y|al)|ship|frigate|destroyer|corvette|escort|maritime|vessel|\bsea\b|fleet|hospital|carrier|port|visit|joint|exercise|training|landing|patrol/i.test(t) : /hj_208557|tp_207717/.test(u))).map(([u]) => u);
await pool(wanted, 6, async (url) => { const h = await get(url), en = url.startsWith(EN), p = en ? chinaPage(h) : chinesePage(h); if (p) add(en ? 'China Military Online' : 'China Military Online (Chinese)', en ? fromChina({ ...p, url }, cn) : fromChinese({ ...p, url }, cn)); });

const by = new Map(), today = new Date().toISOString().slice(0, 10);
for (const x of out.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : (a.radiusKm ?? 50) - (b.radiusKm ?? 50)))) { if (x.t > today) continue; const k = `${x.country}|${x.hull}|${x.name}`, l = by.get(k) || by.set(k, []).get(k); if (l.length < KEEP && !l.some((y) => y.t === x.t)) l.push(x); }
const rows = [...by.keys()].sort().flatMap((k) => by.get(k));
fs.writeFileSync(new URL('./earlier.json', import.meta.url), `[\n${rows.map((r) => ' ' + JSON.stringify(r)).join(',\n')}\n]\n`);
console.log(said, `${rows.length} kept, ${by.size} ships`);
