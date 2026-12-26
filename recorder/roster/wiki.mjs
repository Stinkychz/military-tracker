// Reads Wikipedia articles in as few requests as possible, and waits when it is asked to.
// Wikipedia asks automated readers to say who they are and gives those that do a higher limit. The owner agreed to this public address, for Wikipedia only.
const UA = 'open-source-military-tracker/1.0 (https://github.com/stinkychz/military-tracker)';
const wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
async function ask(params, lang = 'en', tries = 8) {
  const u = `https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: 2, action: 'query', maxlag: 5, ...params });
  for (let i = 1; ; i++) {
    let why, pause = i * 5;
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(40000) });
      pause = Math.min(120, (+r.headers.get('retry-after') || pause) + 2);
      const j = r.ok ? await r.json() : null;
      if (j && !j.error) return j;
      why = j ? j.error.code : `HTTP ${r.status}`;
    } catch (e) { why = e.message; }
    if (i === tries) throw new Error(`Wikipedia: ${why}`);
    await wait(pause);
  }
}
/** { asked title: { title, lang, text, edited, rev } }, following redirects. Missing articles are left out. "de:Title" asks the German Wikipedia. */
export async function articles(titles) {
  const out = {}, by = {};
  for (const t of new Set(titles)) (by[t.match(/^([a-z]{2}):/)?.[1] || 'en'] ||= []).push(t);
  for (const [lang, list] of Object.entries(by)) {
    const got = await read(list.map((t) => (lang === 'en' ? t : t.slice(3))), lang);
    for (const [t, p] of Object.entries(got)) out[lang === 'en' ? t : `${lang}:${t}`] = { ...p, lang };
  }
  return out;
}
async function read(all, lang) {
  const out = {};
  for (let i = 0; i < all.length; i += 50) {
    const batch = all.slice(i, i + 50), to = {}, got = {};
    for (let cont = {}; cont;) {
      const j = await ask({ prop: 'revisions', rvprop: 'content|timestamp|ids', rvslots: 'main', redirects: 1, titles: batch.join('|'), ...cont }, lang);
      for (const x of [...(j.query.normalized || []), ...(j.query.redirects || [])]) to[x.from] = x.to;
      for (const p of j.query.pages) if (p.revisions) got[p.title] = { title: p.title, text: p.revisions[0].slots.main.content, edited: p.revisions[0].timestamp.slice(0, 10), rev: p.revisions[0].revid };
      cont = j.continue;
    }
    for (const t of batch) { let k = t; for (let n = 0; n < 4 && to[k]; n++) k = to[k]; if (got[k]) out[t] = got[k]; }
  }
  return out;
}

/** The place an article is about: its marked position, or the only one it mentions. */
export function onePlace(coordinates = []) {
  const at = coordinates.find((c) => c.primary) || coordinates[0];
  if (!at || (!at.primary && coordinates.some((c) => Math.abs(c.lat - at.lat) + Math.abs(c.lon - at.lon) > 0.2))) return null;
  return [at.lat, at.lon].map((n) => Math.round(n * 1e4) / 1e4);
}
/** { asked title: [lat, lon] or null } for articles about places. Titles already in `known` are not asked again. */
export async function places(titles, known = {}) {
  const out = { ...known }, all = [...new Set(titles)].filter((t) => !(t in known));
  for (let i = 0; i < all.length; i += 50) {
    const batch = all.slice(i, i + 50), to = {}, got = {};
    for (let cont = {}; cont;) {
      const j = await ask({ prop: 'coordinates', coprimary: 'all', colimit: 'max', redirects: 1, titles: batch.join('|'), ...cont });
      for (const x of [...(j.query.normalized || []), ...(j.query.redirects || [])]) to[x.from] = x.to;
      for (const p of j.query.pages) if (p.coordinates) (got[p.title] ||= []).push(...p.coordinates);
      cont = j.continue;
    }
    for (const t of batch) { let k = t; for (let n = 0; n < 4 && to[k]; n++) k = to[k]; out[t] = onePlace(got[k]); }
  }
  return out;
}
