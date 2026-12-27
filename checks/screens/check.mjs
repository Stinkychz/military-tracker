#!/usr/bin/env node
// Checks the page at every screen size by reading the page and the map themselves. No screenshots.
//   node checks/screens/check.mjs                 all sizes, on the fixed test data; fails if anything is worse than limits.json
//   node checks/screens/check.mjs --size 390x844  one size (repeatable), --json <file> writes every number, --accept rewrites limits.json
// Needs playwright-core (or playwright) and a Chrome: npm install --no-save playwright-core@1.63.0
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import zlib from 'node:zlib'; import {createRequire} from 'node:module'; import {fileURLToPath} from 'node:url';
import {audit, drawn} from './in-page.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..'), args = process.argv.slice(2);
const opt = n => args.flatMap((a, i) => a === '--' + n ? [args[i + 1]] : []);
// The last one is a 390 px phone with everything enlarged to 200%.
const SIZES = [[3440, 1300], [2560, 1300], [1920, 1080], [1440, 810], [1390, 800], [1280, 720], [1024, 768], [900, 700], [844, 390], [740, 360], [390, 844], [360, 640], [320, 568], [195, 422]];
const sizes = opt('size').length ? opt('size').map(s => s.split('x').map(Number)) : SIZES;
const VIEWS = [['Cuba', [-80, 24]], ['Europe', [20, 48]], ['East Asia', [125, 28]]], ZOOMS = [1.2, 2.5, 4, 6];

// --- the page on fixed data and a fixed clock
const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(here, 'snapshot.json.gz')))), TYPE = {html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2'};
// One NASA picture (public domain, 17 KB) stands in for every picture the map asks other servers for. They used to be refused here, and so their cost went unseen.
const served = {bytes: 0, pictures: 0}, picture = fs.readFileSync(path.join(here, 'tile.jpg'));
const server = http.createServer((q, s) => {
  if (served.down) return q.socket.destroy();
  if (q.url.startsWith('/_picture/')) { served.bytes += picture.length; served.pictures++; return s.writeHead(200, {'content-type': 'image/jpeg', 'cache-control': 'no-store'}).end(picture); }
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1) || 'index.html', f = path.join(root, p.startsWith('data/') ? '' : 'site', path.normalize('/' + p));
  const kept = p.startsWith('data/') && snap.files[p.slice(5)], b = kept ? Buffer.from(kept) : fs.existsSync(f) && fs.statSync(f).isFile() ? fs.readFileSync(f) : null; // a data file newer than the saved ones comes from data/
  if (!b) return s.writeHead(404).end();
  const z = /woff2$/.test(p) ? b : zlib.gzipSync(b, {level: 6}); served.bytes += z.length;
  s.writeHead(200, {'content-type': TYPE[p.split('.').pop()] || 'application/octet-stream', ...(z === b ? {} : {'content-encoding': 'gzip'}), 'cache-control': 'no-store'}).end(z);
});
await new Promise(r => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}/`;
// The live ship service must not be called by a test. These are made-up ships, about as many as the real service returns.
const PORTS = [[-76.3, 36.9], [-117.2, 32.7], [-1.1, 50.8], [5.9, 43.1], [24.9, 59.4], [139.7, 35.3], [129.7, 33.2], [10.7, 59.4], [-81.4, 30.4], [28.9, 41], [121.6, 25.1], [103.9, 1.3]];
const ships = Array.from({length: 240}, (_, i) => { const [x, y] = PORTS[i % PORTS.length]; return {type: 'Feature', geometry: {type: 'Point', coordinates: [x + Math.sin(i * 7) * 3, y + Math.cos(i * 5) * 2]}, properties: {mmsi: 230100000 + i, name: 'TEST SHIP ' + i, flag: 'FI', type: 35, sog: 8, heading: i * 13 % 360, length: 80, seen: new Date(snap.at - 6e5).toISOString()}}; });

const req = createRequire(import.meta.url); let pw; for (const n of [process.env.PLAYWRIGHT, 'playwright-core', 'playwright'].filter(Boolean)) { try { pw = req(n); break; } catch {} }
if (!pw) { console.error('Install playwright-core first.'); process.exit(2); }
const browser = await pw.chromium.launch({...(process.env.CHROME ? {executablePath: process.env.CHROME} : process.env.CI ? {channel: 'chrome'} : {}), args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']});
async function open([width, height], motion, offline) {
  const touch = Math.min(width, height) <= 500, c = await browser.newContext({viewport: {width, height}, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1, reducedMotion: motion ? 'no-preference' : 'reduce', timezoneId: 'America/Phoenix', serviceWorkers: offline ? 'allow' : 'block'}), p = await c.newPage(), errors = []; p.setDefaultTimeout(15000);
  p.on('pageerror', e => errors.push(e.message));
  // The page's clock starts a minute after the data was saved, so ages and the timeline are the same on every run.
  await p.addInitScript(at => { const D = Date, gap = at - D.now(); globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + gap); } static now() { return D.now() + gap; } }; }, snap.at + 6e4);
  await p.addInitScript(() => { const ask = globalThis.fetch; globalThis.fetch = (what, ...more) => { const u = String(what?.url || what); return /^https?:.*\/\d+\/\d+\/\d+\.jpe?g/.test(u) && !u.startsWith(location.origin) ? ask('/_picture/' + encodeURIComponent(u), {signal: what?.signal}) : ask(what, ...more); }; });
  // Nothing looks at the picture, so the graphics calls that would paint it are skipped. Placing marks is ordinary script and still runs in full.
  await p.addInitScript(() => { for (const G of [globalThis.WebGL2RenderingContext, globalThis.WebGLRenderingContext]) if (G) for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear']) if (G.prototype[f]) G.prototype[f] = () => {}; });
  await c.route(u => !u.href.startsWith(url), (r, q) => q.url().startsWith('https://ais.openwaters.io/v1/vessels?q=23&') ? r.fulfill({json: {features: ships.slice(0, 49)}}) : /ais\.openwaters\.io\/v1\/vessels\?q=/.test(q.url()) ? r.fulfill({json: {features: ships.slice(49).filter((_, i) => i % 58 === (q.url().match(/q=(\d\d)/)?.[1] ?? 99) - 20)}}) : r.abort());
  // Wikipedia's answer about a photo, in the shape it gives, with a long credit line.
  await c.route('https://en.wikipedia.org/**', (r, q) => r.fulfill({headers: {'access-control-allow-origin': '*'}, json: {query: {pages: [q.url().includes('pageimages') ? {pageimage: 'A.jpg'} : {imageinfo: [{thumburl: 'https://thumb.wikimedia.org/a.jpg', thumbwidth: 640, thumbheight: 400, mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:A.jpg', extmetadata: {Artist: {value: '<p>United States Navy</p>U.S. Navy photo by Mass Communication Specialist Seaman Kaylianna Genier'}, LicenseShortName: {value: 'Public domain'}}}]}]}}}));
  await c.route('https://thumb.wikimedia.org/**', r => r.fulfill({contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#567"/></svg>'}));
  return {c, p, errors, touch};
}
const ready = p => p.waitForFunction(() => globalThis.tracker?.state.full && tracker.state.tried && tracker.db.byId.size, null, {timeout: 60000});
// Settled: every file drawn and the marks placed twice over with nothing left to load. Answers whether the map also came to rest, which means it stopped redrawing.
// A map that never rests redraws the same picture 60 times a second, which heats a phone and drains its battery.
const still = (p, patience = 900) => p.evaluate(patience => new Promise(r => { const m = tracker.map, t0 = performance.now(), placed = new Set(); let calm = 0, t; const look = () => {
  const now = performance.now(), busy = !m.loaded() || m.isMoving(); if (busy) { t = now; placed.clear(); } placed.add(m.style.placement); calm = !busy && !m._placementDirty ? calm + 1 : 0;
  if (calm > 5) r(true); else if ((now - t > patience && placed.size > 2) || now - t0 > 9000) r(false); else requestAnimationFrame(look); }; t = t0; m.triggerRepaint(); requestAnimationFrame(look); }), patience);

// --- what is measured
const found = {}, count = {}, info = {}, t0 = Date.now(), clock = args.includes('--times') ? t => console.error(((Date.now() - t0) / 1000).toFixed(1), t) : () => {};
const add = (group, text, at) => { (found[group] ??= {})[text] ??= []; found[group][text].push(at); count[at.split(' ')[0]] ??= {}; const k = count[at.split(' ')[0]]; k[group] = (k[group] || 0) + 1; };
async function one(size) {
  const at = size.join('x'), {c, p, errors, touch} = await open(size); count[at] ??= {};
  await p.goto(url); await ready(p); await p.waitForTimeout(1500); await still(p);
  const look = async view => { for (const [g, t] of await p.evaluate(audit)) add(g, t, `${at} ${view}`); clock(`${at} ${view}`); };
  const map = async view => { const r = await p.evaluate(drawn); for (const [g, t] of r.problems) if (view === 'first screen' || g !== 'Map marks under a panel') add(g, t, `${at} ${view}`); (info[at] ??= {})[view] = r.count; clock(`${at} ${view} map`); };
  await look('first screen'); await map('first screen');
  for (const t of ['layers', 'events', 'situations']) { await p.click(`[data-tab=${t}]`); await p.waitForTimeout(350); await look(t); }
  // The warning page, with an area chosen.
  await p.click('[data-tab=layers]'); await p.waitForTimeout(200); await p.getByText('Is my area at risk?').first().click(); await p.waitForSelector('select.pick'); await p.selectOption('select.pick', 'CU-03'); await p.waitForTimeout(500); await look('area at risk'); await p.click('[data-tab=situations]'); await p.waitForTimeout(350);
  await p.evaluate(() => { const b = tracker.db.buildups[0]; document.querySelectorAll('#body .row').forEach(r => { if (b && r.textContent.includes(b.title)) r.click(); }); }); await p.waitForTimeout(500); await still(p); await look('details');
  if (touch) { const r = await p.evaluate(() => { const x = tracker.state.sel && tracker.db.byId.get(tracker.state.sel), q = x && tracker.map.project([x.lon, x.lat]), o = tracker.map.getCanvas().getBoundingClientRect(), e = q && document.elementFromPoint(q.x + o.x, q.y + o.y); return !q || e?.tagName === 'CANVAS'; }); if (!r) add('Hidden selection', 'The place just opened is behind the panel', `${at} details`); }
  await p.evaluate(() => (document.querySelector('#shut')?.offsetParent ? document.querySelector('#shut') : document.querySelector('.back'))?.click()); await p.waitForTimeout(400);
  // Tapping something on the map must leave the map in view: on a phone it opens as a strip, and its area shows above it.
  if (touch && size[0] <= 760 && size[0] > 300) {
    await p.evaluate(() => { const b = tracker.db.buildups[0]; if (b) tracker.tap(b.id); }); await p.waitForTimeout(700); await still(p); await look('strip');
    const r = await p.evaluate(() => { const b = tracker.db.buildups[0], e = document.querySelector('#panel'), top = e.getBoundingClientRect().top; if (!b) return null; const k = b.radiusKm / 111.2, low = tracker.map.project([b.lon, b.lat - k]).y, high = tracker.map.project([b.lon, b.lat + k]).y; return {covers: Math.round(100 * (innerHeight - top) / innerHeight), seen: low < top && high > 0, strip: e.classList.contains('peek')}; });
    if (r && (!r.strip || !r.seen || (size[1] > 440 && r.covers > 40))) add('Tapped item hides the map', JSON.stringify(r), `${at} strip`);
    await p.click('#shut'); await p.waitForTimeout(400);
  }
  const plot = await p.locator('.plot').boundingBox(); await p.mouse.click(plot.x + plot.width / 2, plot.y + plot.height - 5); await p.waitForTimeout(400); await look('looking back');
  if (await p.locator('#now').isVisible()) await p.click('#now', {timeout: 4000}).catch(() => add('Too small to tap', 'Back to now can not be tapped', `${at} looking back`));
  await p.waitForFunction(() => tracker.state.closer); // the big files, which load once someone looks closer
  let restless = false; // once per size: which view it happens at is luck
  for (const [name, center] of VIEWS) for (const zoom of ZOOMS) { await p.evaluate(v => { tracker.map.jumpTo({...v, padding: {top: 0, bottom: 0, left: 0, right: 0}}); }, {center, zoom}); if (!await still(p) && !restless && !await still(p, 7000)) { restless = true; add('Map never stops redrawing', 'Nothing moves, but the same picture is drawn again without end', `${at} ${name} zoom ${zoom}`); } await map(`${name} zoom ${zoom}`); }
  for (const e of errors) add('Page error', e.slice(0, 160), at); await c.close();
}
// GitHub's machines differ in speed by half and more. So a fixed piece of work is timed first, under the same slowdown, and every time below is given as it would be on a machine that needs 100 ms for it.
const yardstick = p => p.evaluate(() => { const times = []; for (let k = 0; k < 9; k++) { const t = performance.now(), all = []; let x = 1; for (let i = 0; i < 9000; i++) { x = (x * 16807) % 2147483647; all.push({id: 'a' + x, at: [x % 360, x % 90], name: String(x)}); } all.sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]); const m = new Map(JSON.parse(JSON.stringify(all)).map(a => [a.id, a])); let n = 0; for (const a of all) n += Math.hypot(Math.sin(m.get(a.id).at[0]), Math.cos(a.at[1])); times.push(performance.now() - t + n * 0); } return times.sort((a, b) => a - b)[4]; });
// Speed on a mid-range phone: 4 times slower processor, slow mobile data. Painting is skipped, so this is the script's own work; a real phone's graphics chip adds to it.
async function speed(size) {
  const {c, p} = await open(size, true), s = await c.newCDPSession(p); await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', {offline: false, latency: 150, downloadThroughput: 2e5, uploadThroughput: 1e5}); await s.send('Emulation.setCPUThrottlingRate', {rate: 4});
  await p.addInitScript(() => { globalThis.long = []; new PerformanceObserver(l => long.push(...l.getEntries().map(e => e.duration))).observe({type: 'longtask', buffered: true}); });
  const pace = 100 / await yardstick(p), t = performance.now(); served.bytes = served.pictures = 0; await p.goto(url, {waitUntil: 'commit'});
  await p.waitForFunction(() => globalThis.tracker?.state.ready, null, {timeout: 60000, polling: 50}); const lists = performance.now() - t; await p.waitForFunction(() => tracker.state.mapped, null, {timeout: 60000, polling: 50}); const first = performance.now() - t, kb = served.bytes / 1024; await ready(p); const all = performance.now() - t; await p.waitForTimeout(8000); const total = served.bytes / 1024, load = await p.evaluate(() => { const l = long.splice(0); return [l.reduce((a, b) => a + b, 0), Math.max(0, ...l)]; });
  const move = await p.evaluate(async () => { const m = tracker.map, r = m._render.bind(m), work = []; m._render = (...a) => { const t = performance.now(), v = r(...a); work.push(performance.now() - t); return v; };
    for (const [center, zoom] of [[[-60, 30], 2.5], [[10, 45], 3.5], [[30, 40], 5], [[60, 30], 1.5]]) await new Promise(done => { m.easeTo({center, zoom, duration: 1200}); m.once('moveend', done); }); m._render = r; work.sort((a, b) => a - b); return {frames: work.length, middle: work[work.length >> 1], slow: work[Math.floor(work.length * 0.95)]}; });
  // One pinch from the whole world to a city and back, with a rest between the steps, as fingers do it. What counts is the time from one drawn frame to the next, and the frames that stand out.
  const pinch = await p.evaluate(async () => { const m = tracker.map, gaps = []; let last = 0; const frame = () => { const t = performance.now(); if (last) gaps.push(t - last); last = t; }; await new Promise(r => setTimeout(r, 1500)); m.on('render', frame);
    for (const zoom of [4.2, 7.5, 10, 5, 1.5]) { last = 0; await new Promise(done => { m.easeTo({center: [37.6, 48], zoom, duration: 900, easing: t => t}); m.once('moveend', done); }); last = 0; await new Promise(r => setTimeout(r, 700)); }
    m.off('render', frame); gaps.sort((a, b) => a - b); return {middle: gaps[gaps.length >> 1], slow: gaps[Math.floor(gaps.length * 0.95)]}; });
  await c.close(); const n = Math.round, ms = v => n(v * pace); return {'headline and lists, seconds': +(lists / 1000).toFixed(1), 'map with land and reports, seconds': +(first / 1000).toFixed(1), 'everything loaded, seconds': +(all / 1000).toFixed(1), 'downloaded before the first map, KB': n(kb), 'downloaded in all, KB': n(total), 'pictures from other servers': served.pictures, 'page frozen while loading, ms in all': ms(load[0]), 'longest freeze while loading, ms': ms(load[1]), 'work per frame while moving, ms': ms(move.middle), 'slowest frames while moving, ms': ms(move.slow), 'frames in 5 seconds of moving': move.frames, 'time between frames in a pinch, ms': ms(pinch.middle), 'slowest frames in a pinch, ms': ms(pinch.slow), 'this machine, ms for the fixed work': n(100 / pace)};
}
// After one visit the page must open with no internet, with the saved reports on the map.
async function offline(size) {
  const {c, p} = await open(size, false, true), at = size.join('x'); await p.goto(url); await ready(p); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500);
  served.down = true; await c.setOffline(true); await p.reload({timeout: 20000}).catch(() => {});
  const ok = await p.waitForFunction(() => globalThis.tracker?.state.full && tracker.state.mapped, null, {timeout: 20000}).then(() => still(p)).then(() => p.evaluate(drawn)).then(r => r.count > 5, () => false);
  served.down = false; if (!ok) add('Does not open offline', 'After one visit, the page and its map should open without internet', at); await c.close();
}
// Downloads are the same on every run and get a tenth to spare. Times vary even on one machine, so they get more.
const JUDGED = {'map with land and reports, seconds': 1.25, 'downloaded before the first map, KB': 1.1, 'downloaded in all, KB': 1.1, 'page frozen while loading, ms in all': 1.6, 'work per frame while moving, ms': 1.6, 'time between frames in a pinch, ms': 1.6, 'slowest frames in a pinch, ms': 1.8};
const file = path.join(here, 'limits.json'), lim = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {sizes: {}, speed: {}}, over = v => Object.keys(lim.speed).filter(k => v[k] > lim.speed[k]);
let fast; try {
  if (!args.includes('--no-speed')) {
    fast = await speed([390, 844]); // alone, so nothing else slows it
    // Something else on the machine can slow one run. A page that is really slower stays slower, so it gets two more tries and each number counts at its best.
    for (let i = 0; i < 2 && !args.includes('--accept') && over(fast).length; i++) { const again = await speed([390, 844]); for (const k in JUDGED) fast[k] = Math.min(fast[k], again[k]); }
  }
  if (sizes.some(s => s[0] === 390)) await offline([390, 844]).catch(e => add('Does not open offline', e.message.split('\n')[0], '390x844'));
  const queue = [...sizes]; await Promise.all(Array.from({length: 3}, async () => { while (queue.length) { const s = queue.shift(); try { await one(s); } catch (e) { add('Check could not finish', e.message.split('\n')[0], s.join('x')); } } }));
} finally { await browser.close(); server.close(); }

// --- report, and compare with the accepted limits
for (const g in found) { console.log(`\n${g}`); for (const [t, w] of Object.entries(found[g]).sort((a, b) => b[1].length - a[1].length).slice(0, 25)) console.log(`  ${t}  [${w.slice(0, 5).join(', ')}${w.length > 5 ? `, and ${w.length - 5} more` : ''}]`); }
console.log('\nMarkers and names drawn'); for (const s of sizes) console.log(' ', s.join('x').padEnd(10), Object.entries(info[s.join('x')] || {}).map(([k, v]) => `${k} ${v}`).join(', '));
if (fast) { console.log('\nSpeed, 390x844, slow phone and slow mobile data'); for (const k in fast) console.log(`  ${k}: ${fast[k]}`); }
const worse = [];
if (opt('json')[0]) fs.writeFileSync(opt('json')[0], JSON.stringify({found, count, info, speed: fast}, null, 1));
// Marks get two to spare, because a group near a panel can fall either way between runs.
if (args.includes('--accept')) { for (const s in count) lim.sizes[s] = Object.fromEntries(Object.entries(count[s]).map(([g, n]) => [g, n + (/^(Map m|M)arks/.test(g) ? 2 : 0)])); if (fast) for (const k in JUDGED) lim.speed[k] = +(fast[k] * JUDGED[k]).toFixed(fast[k] < 20 && k.includes('seconds') ? 1 : 0); fs.writeFileSync(file, JSON.stringify(lim, null, 1) + '\n'); console.log('\nAccepted as the new limits.'); process.exit(0); }
for (const s in count) for (const g in count[s]) if (count[s][g] > (lim.sizes[s]?.[g] || 0)) worse.push(`${s}: ${g}, ${count[s][g]} now, ${lim.sizes[s]?.[g] || 0} allowed`);
if (fast) for (const k of over(fast)) worse.push(`${k}: ${fast[k]} now, ${lim.speed[k]} allowed`);
console.log(worse.length ? '\nWorse than allowed:\n  ' + worse.join('\n  ') : '\nNothing is worse than allowed.'); process.exit(worse.length ? 1 : 0);
