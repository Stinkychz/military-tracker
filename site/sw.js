// Lets the page open without internet. It keeps the page's own files; the page keeps its data itself (site/js/data.js).
// Data requests are never answered from here, so nothing old can pass for new.
const CACHE = 'military-tracker-page-1', HOME = new URL('./', self.location).href;
const ALSO = ['vendor/archivo-latin.woff2', 'vendor/archivo-latin-more.woff2', 'vendor/archivo-latin-map.woff2', 'vendor/flags.webp', 'geo/countries-light.json', 'geo/countries-50m.json', 'geo/names.json', 'ships/live-ships.mjs', 'ships/classify.mjs', 'ships/names.mjs', 'earth/0/0/0.webp', 'earth/1/0/0.webp', 'earth/1/0/1.webp', 'earth/1/1/0.webp', 'earth/1/1/1.webp'];
const stamped = url => new URL(url).searchParams.has('v'), path = url => new URL(url).pathname, picture = url => path(url).startsWith(path(HOME) + 'earth/'); // the Earth's pictures never change

/** Keeps this version of the page with every file it names, then drops files only an older version used. */
async function keepPage(answer) {
  const cache = await caches.open(CACHE), html = await answer.clone().text(), map = html.match(/<script type="importmap">(.*?)<\/script>/s);
  if (!map) return;
  const named = [...Object.values(JSON.parse(map[1]).imports), ...[...html.matchAll(/(?:href|src)="([^":]+\?v=\w+)"/g)].map(m => m[1])].map(f => new URL(f, HOME).href);
  const want = new Set([...named, ...ALSO.map(f => new URL(f, HOME).href)]), have = new Set((await cache.keys()).map(r => r.url));
  // The new page is kept last, and only when all its files are, so the kept page is never half of one version.
  await Promise.all([...want].filter(u => !have.has(u)).map(u => cache.add(u)));
  await cache.put(HOME, answer);
  for (const u of have) if (stamped(u) && !want.has(u)) await cache.delete(u);
}
self.addEventListener('install', e => e.waitUntil(fetch(HOME).then(r => { if (!r.ok) throw new Error('page ' + r.status); return keepPage(r); }).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('military-tracker-page-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

const page = async e => {
  try {
    const r = await fetch(e.request.url, {cache: 'no-cache', signal: AbortSignal.timeout(6000)}); // ask for the newest page, not a copy the browser kept
    if (r.ok) { const copy = r.clone(); e.waitUntil(keepPage(copy).catch(() => {})); return r; }
    if (r.status < 500) return r;
  } catch {}
  return await caches.match(HOME) || Response.error();
};
const file = async e => {
  const cache = await caches.open(CACHE), kept = await cache.match(e.request.url);
  if (kept && (stamped(e.request.url) || picture(e.request.url))) return kept; // the name changes whenever the file does
  try { const r = await fetch(e.request); if (r.ok && (kept || stamped(e.request.url) || picture(e.request.url))) e.waitUntil(cache.put(e.request.url, r.clone())); return r; } catch (err) { if (kept) return kept; throw err; }
};
self.addEventListener('fetch', e => {
  const u = e.request.url;
  if (e.request.method !== 'GET' || !u.startsWith(HOME) || path(u).startsWith(path(HOME) + 'data/')) return;
  if (e.request.mode === 'navigate') { if (path(u) === path(HOME) || path(u) === path(HOME) + 'index.html') e.respondWith(page(e)); return; }
  e.respondWith(file(e));
});
