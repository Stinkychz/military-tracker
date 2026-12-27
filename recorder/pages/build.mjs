#!/usr/bin/env node
// Writes one plain web page per conflict, so a link to it can be shared, previewed in a chat and found by search engines.
// The map itself is one page drawn by scripts, which none of those can read. Each page holds only what the map already shows.
// Runs last, on the published folder: node recorder/pages/build.mjs --site _site
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HOME = 'https://stinkychz.github.io/military-tracker/', DAY = 864e5;
const STATE = { war: 'War', active: 'Active fighting', ceasefire: 'Ceasefire', tension: 'Tension, no fighting' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const when = (e) => Date.parse(`${e.date}T${/^\d\d:\d\d$/.test(e.time || '') ? e.time : '00:00'}:00Z`);
const link = (url, text) => /^https?:\/\//.test(url || '') ? `<a href="${esc(url)}" rel="noopener noreferrer">${esc(text)}</a>` : esc(text);
const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const clock = (t) => `${day(t)}, ${new Date(t).toISOString().slice(11, 16)} UTC`;
const chance = (p) => (p < 0.05 ? 'under 5%' : `${Math.round(p * 100)}%`); // the same words as the map
const short = (s, n) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`);

const CSS = `@font-face{font-family:Archivo;font-weight:400 700;font-display:swap;src:url(../vendor/archivo-latin.woff2) format("woff2");unicode-range:U+20-7E,U+A0,U+B0,U+B7,U+D7,U+2013-2014,U+2018-2019,U+201C-201D,U+2026,U+2212}
@font-face{font-family:Archivo;font-weight:400 700;font-display:swap;src:url(../vendor/archivo-latin-more.woff2) format("woff2");unicode-range:U+A1-AF,U+B1-B6,U+B8-D6,U+D8-131,U+152-153,U+2BC,U+2C6,U+2DA,U+2DC,U+300-323,U+2039-2044,U+20AC,U+2122,U+2191-2193,U+2215}
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#111924;color:#f1f5fa;font:400 16px/1.55 Archivo,"Segoe UI",Roboto,sans-serif}
main{max-width:680px;margin:0 auto;padding:24px 16px 64px}a{color:inherit;text-decoration-color:#6d8099;text-underline-offset:3px}a:hover{text-decoration-color:currentColor}:focus-visible{outline:2px solid #f1f5fa;outline-offset:2px;border-radius:6px}
h1{font-size:28px;line-height:1.2;margin:24px 0 4px;text-wrap:balance}h2{font-size:18px;margin:40px 0 8px}p{margin:8px 0}.dim{color:#9fafc2;font-size:14px}ul{list-style:none;margin:0;padding:0}li{padding:12px 0;border-bottom:1px solid #212c3a;overflow-wrap:anywhere}
.odds li{display:flex;justify-content:space-between;gap:16px}.odds b{flex:none}.open{display:inline-flex;align-items:center;min-height:48px;margin:16px 0 0;padding:0 20px;border-radius:10px;background:#f1f5fa;color:#111924;font-weight:600;text-decoration:none}.home{display:inline-flex;align-items:center;min-height:44px}.list a{display:block;padding:4px 0}`;

function shell({ title, about, file, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(about)}">
<link rel="canonical" href="${HOME}conflict/${file}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(about)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${HOME}conflict/${file}">
<meta property="og:image" content="${HOME}preview.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#111924">
<style>${CSS}</style>
</head>
<body><main>
${body}
</main></body>
</html>
`;
}

/** The page of one conflict. Any part whose data is missing or broken is left out. */
export function page(c, d, now) {
  const o = d.outlook.find((x) => x.conflictId === c.id), b = d.buildups.find((x) => x.id === o?.buildupId), a = d.analysis[c.id], g = o?.gravity;
  const news = d.news.filter((n) => n.conflictId === c.id && n.t <= now && now - n.t < 2 * DAY).slice(0, 8);
  const events = d.events.filter((e) => e.conflictId === c.id && when(e) <= now && now - when(e) < 14 * DAY).sort((x, y) => when(y) - when(x)).slice(0, 8);
  const top = o?.outcomes?.length ? [...o.outcomes].sort((x, y) => y.p - x.p) : [];
  const auto = a?.now?.lead && now - Date.parse(a.now.asOf) < 2 * DAY ? a.now : null, written = c.reviewed || c.asOf;
  const about = short([g ? `${g.word}, level ${g.level} of ${g.of}.` : '', auto?.lead || c.summary].filter(Boolean).join(' '), 200);
  const seen = d.buildups.filter((x) => x.conflictId === c.id);
  const reviewed = `<p>${esc(c.summary)}</p><p class="dim">Reviewed ${written ? day(Date.parse(written)) : 'date not known'}. Source: ${link(c.url, c.source || 'not given')}</p>`;
  const body = [`<a class="home" href="../">Military Tracker</a>`, `<h1>${esc(c.name)}</h1>`, `<p class="dim">${esc([STATE[c.status] || c.status, `page written ${clock(now)}`].join(', '))}</p>`,
    auto ? `<p>${esc(auto.lead)}</p><p class="dim">Written by fixed rules from recorded data, ${clock(Date.parse(auto.asOf))}. Nobody has checked it.</p>` : reviewed,
    `<a class="open" href="../#${encodeURIComponent(b ? b.id : c.id)}">Open it on the live map</a>`,
    seen.length ? `<h2>Unusual movements</h2><ul>${seen.map((x) => `<li>${esc(x.title)}<div class="dim">${esc(x.signals?.[0]?.observed || '')} Found automatically, not reviewed.</div></li>`).join('')}</ul>` : '',
    a?.bottomLine && !a.stale ? `<h2>Our read</h2><p>${esc(a.bottomLine)}</p><p class="dim">Written ${day(Date.parse(a.written))} by Claude, an AI. Confidence: ${esc(a.confidence)}.</p>` : '',
    g ? `<h2>How serious it is now</h2><p><b>${esc(g.word)}</b>, level ${g.level} of ${g.of}</p>${o.compare ? `<p class="dim">${esc(o.compare)}</p>` : ''}` : '',
    top.length ? `<h2>What is likely next</h2><p class="dim">All outcomes by ${day(Date.parse(o.windowEnds))}. They add up to about 100%.</p><ul class="odds">${top.map((x) => `<li><span>${esc(x.label)}</span><b>${esc(chance(x.p))}</b></li>`).join('')}</ul><p class="dim">${esc(o.basisNote)} ${o.url ? link(o.url, o.source) : ''}</p>` : '',
    events.length ? `<h2>Events in the past two weeks</h2><ul>${events.map((e) => `<li>${esc(e.title)}<div class="dim">${day(when(e))}, ${link(e.url, e.source || 'source')}${e.claimedBy ? `. Claimed by ${esc(e.claimedBy)}, not confirmed` : ''}${e.reviewed === false ? '. Added automatically, not reviewed' : ''}</div></li>`).join('')}</ul>` : '',
    news.length ? `<h2>Latest news</h2><ul>${news.map((n) => `<li>${link(n.url, n.title)}<div class="dim">${esc(n.site)}${n.state ? ', state media' : ''}, ${n.seen ? 'found ' : ''}${clock(n.t)}</div></li>`).join('')}</ul><p class="dim">Headlines as published, not checked by us. Collected by ${link('https://www.gdeltproject.org/', 'The GDELT Project')}.</p>` : '',
    auto ? `<h2>About this conflict</h2>${reviewed}` : '',
    `<p style="margin-top:40px"><a class="home" href="./">All conflicts</a></p>`].filter(Boolean).join('\n');
  return shell({ title: `${c.name}: ${g ? 'how serious it is and what is likely next' : 'the latest'}`, about, file: `${c.id}.html`, body });
}

export function build(d, now) {
  const list = d.conflicts.filter((c) => /^[a-z0-9-]+$/.test(c.id || '') && c.name && c.summary), out = {};
  for (const c of list) out[`conflict/${c.id}.html`] = page(c, d, now);
  const level = (c) => d.outlook.find((x) => x.conflictId === c.id)?.gravity;
  out['conflict/index.html'] = shell({ title: 'Every conflict on the Military Tracker', about: `${list.length} wars, conflicts and tensions, how serious each is now and what is likely next.`, file: '',
    body: `<a class="home" href="../">Military Tracker</a>\n<h1>Every conflict we follow</h1>\n<p class="dim">Most serious first, as of ${clock(now)}.</p>\n<ul class="list">${[...list].sort((a, b) => (level(b)?.level || 0) - (level(a)?.level || 0)).map((c) => `<li><a href="${c.id}.html">${esc(c.name)}</a><span class="dim">${esc([level(c) ? `${level(c).word}, level ${level(c).level} of ${level(c).of}` : STATE[c.status]].join(''))}</span></li>`).join('')}</ul>` });
  out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', 'conflict/', ...list.map((c) => `conflict/${c.id}.html`)].map((f) => `<url><loc>${HOME}${f}</loc><lastmod>${new Date(now).toISOString().slice(0, 10)}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = process.argv[process.argv.indexOf('--site') + 1], data = path.join(site, 'data');
  const read = (f, none) => { try { return JSON.parse(fs.readFileSync(path.join(data, f), 'utf8')); } catch { return none; } };
  const list = (x) => (Array.isArray(x) ? x : Array.isArray(x?.items) ? x.items : []);
  const conflicts = list(read('conflicts.json', []));
  const d = { conflicts, outlook: list(read('outlook.json')), buildups: list(read('buildups.json')), events: list(read('conflict-events.json')), news: list(read('news.json')), analysis: Object.fromEntries(conflicts.map((c) => [c.id, read(`analysis/${c.id}.json`, null)])) };
  if (!conflicts.length) throw new Error('no conflicts to write about');
  const out = build(d, Date.now()); fs.mkdirSync(path.join(site, 'conflict'), { recursive: true });
  for (const [f, text] of Object.entries(out)) fs.writeFileSync(path.join(site, f), text);
  console.log(`${Object.keys(out).length} files`);
}
