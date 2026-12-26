// The two newest clear Sentinel-2 pictures of each base. Only addresses are stored; the page cuts the picture out itself.
import { openCog, cut, toUtm } from '../../site/sensors/cog.mjs';

export const source = 'Contains modified Copernicus Sentinel data';
export const url = 'https://registry.opendata.aws/sentinel-2-l2a-cogs/';
const SEARCH = 'https://earth-search.aws.element84.com/v1/search';
export const RECHECK = 20 * 3600;

/** Share of the window hidden by cloud, cloud shadow or missing data, from the scene classification codes. */
export function hidden(data) {
  let n = 0;
  for (const v of data) if (v === 0 || v === 1 || v === 3 || v === 8 || v === 9 || v === 10) n++;
  return n / data.length;
}

export async function look(base, now) {
  const r = await fetch(SEARCH, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'open-source-military-tracker' }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ collections: ['sentinel-2-l2a'], intersects: { type: 'Point', coordinates: [base.lon, base.lat] }, limit: 12,
      datetime: `${new Date((now - 60 * 86400) * 1000).toISOString()}/${new Date(now * 1000).toISOString()}`,
      query: { 'eo:cloud_cover': { lt: 80 } }, sortby: [{ field: 'properties.datetime', direction: 'desc' }] }),
  });
  if (!r.ok) throw new Error(`image search HTTP ${r.status}`);
  const shots = [], days = new Set();
  for (const f of (await r.json()).features || []) {
    const day = f.properties.datetime.slice(0, 10), epsg = f.properties['proj:epsg'] ?? Number(String(f.properties['proj:code'] || '').replace('EPSG:', ''));
    if (days.has(day) || !f.assets?.visual || !f.assets?.scl || !epsg) continue; // neighbouring scenes overlap
    const p = toUtm(base.lat, base.lon, epsg);
    const cloud = hidden((await cut(await openCog(f.assets.scl.href), p.east, p.north, 200)).data);
    if (cloud > 0.2) continue;
    days.add(day);
    shots.push({ time: f.properties.datetime, image: f.assets.visual.href, epsg, hiddenPct: Math.round(cloud * 100) });
    if (shots.length === 2) break;
  }
  return shots;
}

/** Does the longest-unchecked bases first and stops when its time is up; the next run carries on. */
export async function update({ bases, old, now, budgetMs }) {
  const items = { ...old.items }, ids = new Set(bases.map((b) => b.id)), end = Date.now() + budgetMs;
  for (const id of Object.keys(items)) if (!ids.has(id)) delete items[id];
  const due = bases.filter((b) => now - (items[b.id]?.checked || 0) > RECHECK).sort((a, b) => (items[a.id]?.checked || 0) - (items[b.id]?.checked || 0));
  let done = 0, failed = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (due.length && Date.now() < end) {
      const b = due.shift();
      try { items[b.id] = { name: b.name, lat: b.lat, lon: b.lon, checked: now, shots: await look(b, now) }; done++; } catch { failed++; }
    }
  }));
  if (failed && !done) throw new Error('no image could be checked');
  return { v: 1, source, url, note: 'Shows only what is about 10 metres across or larger. New pictures come every few days, later under cloud.', items };
}
