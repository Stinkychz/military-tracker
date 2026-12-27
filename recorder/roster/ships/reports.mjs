#!/usr/bin/env node
// Reads dated places of named warships out of military news: China Military Online, whose captions give hull numbers, and TASS for Russian ships.
// Only a named ship, a day and a known port or sea in the same report count. Needs no account and no AI.
// Usage: node recorder/roster/ships/reports.mjs --roster _roster --state _live/state/ship-visits.json --out _live
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { km } from '../../lib/geo.mjs';
import { UA, steadyFetch } from '../../lib/http.mjs';
import { readJson, writeJson } from '../../lib/store.mjs';
import { soft } from './names.mjs';
import { chinaShips, chinesePage, fromChinese, shipsNamed, training } from './chinese.mjs';
import { fromRussianPost, postsIn, russianShips } from './russian.mjs';
export { soft };

const GAZ = JSON.parse(fs.readFileSync(new URL('./places.json', import.meta.url)));
const fold = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o');
const WORDS = [...Object.entries(GAZ.ports).map(([name, [lat, lon]]) => ({ name, lat, lon, radiusKm: 8 })), ...Object.entries(GAZ.seas).map(([name, [lat, lon, radiusKm]]) => ({ name, lat, lon, radiusKm }))]
  .map((p) => ({ ...p, re: new RegExp(`(?<![\\p{L}-])${fold(p.name.replace(/, .*/, '')).replace(/[.]/g, '\\.')}(?![\\p{L}-])`, 'u') }));
/** The one known port or sea a text names. A port beats a sea; two different ports are no answer. */
export function placeIn(text) {
  const T = fold(text), hit = WORDS.filter((p) => p.re.test(T)), ports = hit.filter((p) => p.radiusKm <= 8), pick = ports.length ? ports : hit;
  // "North of Algeria, off Jijel" names one place twice: the smaller area is meant.
  pick.sort((a, b) => a.radiusKm - b.radiusKm);
  if (!pick.length || pick.some((p) => km(p.lat, p.lon, pick[0].lat, pick[0].lon) > (p === pick[0] || p.lat === pick[0].lat ? 1 : p.radiusKm > 8 ? p.radiusKm : 0)) || pick.some((p) => p.name.includes(', ') && !T.includes(fold(p.name.split(', ')[1])))) return null;
  const { name, lat, lon, radiusKm } = pick[0]; return { place: name.replace(/, .*/, ''), lat, lon, radiusKm };
}

const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NAMES = `(${M.join('|')})[a-z]*\\.?,?`, DAY = new RegExp(`\\b(?:${NAMES} ?(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?|(\\d{1,2})(?:st|nd|rd|th)? ${NAMES})(?:,? ?(20\\d\\d))?(?!\\d)`, 'gi');
/** Days a text names. Without a year it is the last such day before publication. Null for a day that is later, or long before. */
export function daysIn(text, published) {
  return [...text.matchAll(DAY)].map((m) => {
    const month = (m[1] || m[4]).toLowerCase(), day = m[2] || m[3], y = +published.slice(0, 4);
    const at = (n) => `${n}-${String(M.indexOf(month) + 1).padStart(2, '0')}-${day.padStart(2, '0')}`, t = m[5] ? at(m[5]) : at(y) > published ? at(y - 1) : at(y);
    return Date.parse(t) && t <= published && Date.parse(published) - Date.parse(t) < 90 * 86400e3 ? t : null;
  });
}
const sentences = (t) => t.replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|St|Adm|No)\. ?/g, '$1 ').split(/(?<=[.!?])\s+(?=[“"\p{Lu}])/u);
const LEAVING = /\b(depart\w*|left|set sail|leaves|leaving|wrapped up|concluded|sailed (?:off|from))\b/i, ARRIVING = /\b(arriv\w+|berth\w*|dock\w*|moor\w*|return\w*|call(?:ed)? at|visit\w*|open day|open to (?:the )?public)\b/i;
const MAYBE = /\b(will|plans?|planned|expected|scheduled|would|decommission\w*|former|sunk|laid down|launched)\b/i;

const NOW = /\b(?:today|now|currently|at present)\b/i;
const DAYLIKE = /\b(?:19|20)\d\d\b|\b(?:last|previous|earlier|ago|since|months?|weeks?|days)\b/i;
/** The sentence with the ship, and the day and place it or its neighbour gives. */
function situate(list, i, published, same = false) {
  const near = [list[i], list[i + 1], list[i - 1]].filter(Boolean), s = list[i];
  if (MAYBE.test(s) && !ARRIVING.test(s)) return null;
  const at = placeIn(s) || near.slice(1).map(placeIn).find(Boolean); if (!at) return null;
  const named = near.map((x) => { const d = daysIn(x, published); return d.includes(null) || new Set(d).size > 1 ? null : d[0]; });
  // An escort force stays in its area for months, so there the day of publication is close enough. It says so.
  const duty = !named[0] && /escort|anti-piracy/i.test(s) && at.radiusKm > 8;
  // `same`: a source that writes on the day itself. Only when the sentence holds the place and no other date or year.
  const report = duty || ((same === true || (same === 'now' && NOW.test(s))) && !named[0] && !named[1] && placeIn(s) && !DAYLIKE.test(s)), t = named[0] || (duty ? published : named[1] || named[2] || (report ? published : null)); if (!t) return null;
  const status = at.radiusKm > 8 ? 'underway' : LEAVING.test(s) ? 'underway' : ARRIVING.test(near.join(' ')) || /\b(?:at|in) (?:the )?(?:[\w-]+ ){0,4}(?:port|base|harbou?r)\b/i.test(s) ? 'port' : null;
  if (!status) return null;
  return { t, ...at, place: duty ? `${at.place}, on escort duty (day of the report)` : t === published && report ? `${at.place} (day of the report)` : at.place, status };
}
/** China: "the guided-missile frigate Yueyang (Hull 575) ... arrives at the Port of Safaga, Egypt, on the morning of November 29, 2026". */
export function fromChina({ text, published, url }, find) {
  const list = sentences(text.replace(/[^.]*\bPhoto by\b[^)]*\)/g, (x) => x.replace(/\([^)]*$/, '.')).replace(/\s+/g, ' ')), out = [], source = 'China Military Online';
  list.forEach((s, i) => {
    const ships = shipsNamed(s, find); if (!ships.length) return;
    const at = situate(list, i, published);
    if (at) { for (const u of ships) out.push({ country: 'CN', name: u.name, hull: u.hull, ...at, source, url }); return; }
    // A caption that names a ship in training and no place: out with its own fleet that day.
    const days = daysIn(s, published), t = days.length === 1 && days[0] ? days[0] : !days.length && !/\b(?:last|previous|earlier|late|early|mid)\b/i.test(s) ? published : null;
    if (t && !placeIn(s) && !MAYBE.test(s)) for (const u of ships) { const r = training(s, u, t, source, url, text); if (r) out.push(r); }
  });
  return out;
}
/** Russia: "the frigate Marshal Shaposhnikov ... arrived in Da Nang on December 10". Names come from the ship list, after a word for a ship. */
export function fromRussia({ text, published, url, source = 'TASS' }, units, same = true) {
  const list = sentences(text.replace(/\s+/g, ' ')), out = [], names = new Map();
  for (const u of units) if (u.country === 'RU' && /navy/i.test(u.operator) && /\p{L}{4}/u.test(u.name)) { const k = soft(u.name); names.set(k, names.has(k) ? null : u); }
  list.forEach((s, i) => {
    const hits = [...s.matchAll(/\b(?:frigates?|corvettes?|destroyers?|cruisers?|warships?|(?:landing|anti-submarine|missile|patrol|intelligence|rescue|training|research) (?:ship|boat|vessel)s?|minesweepers?|tankers?|tugs?|flagship|oilers?|RFS|RFN)\s+[“"']?((?:\p{Lu}[\p{L}-]+ ?){1,4})/gu)];
    const words = hits.flatMap((h) => { const more = s.slice(h.index + h[0].length).match(/^(?:\s*(?:,|and|, and)\s+[“"']?(?:\p{Lu}[\p{L}-]+ ?){1,3})+/u)?.[0] || ''; return [h[1], ...more.split(/,| and /).slice(1), ...(/^and /.test(more) ? [more.slice(4).split(/,| and /)[0]] : [])]; });
    for (const x of new Set(words.map((y) => y.trim()).filter(Boolean))) {
      const w = x.split(' '); let u = null; for (let n = w.length; n && !u; n--) u = names.get(soft(w.slice(0, n).join(' ')));
      const at = u && situate(list, i, published, same); if (at) out.push({ country: 'RU', name: u.name, hull: u.hull, ...at, source, url });
    }
  });
  return out;
}

const strip = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ').replace(/<\/(?:p|div|h\d|li)>|<br[^>]*>/gi, '. ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&(?:quot|ldquo|rdquo);/g, '"').replace(/&(?:#39|#8217|rsquo);/g, "'").replace(/[\s.]*\. (?=\.)/g, ' ').replace(/\s+/g, ' ');
export function chinaPage(html) { const t = strip(html), published = t.match(/\b(20\d\d-\d\d-\d\d) \d\d:\d\d/)?.[1]; return published ? { published, text: t.slice(t.indexOf(published) + 19).replace(/About Us[\s\S]*$/, '').replace(/Related News[\s\S]*$/, '') } : null; }
const CHINESE = ['http://www.81.cn/hj_208557/index.html', 'http://www.81.cn/hj_208557/jdt_208558/index.html', 'http://www.81.cn/tp_207717/index.html'];
const MOD = 'https://t.me/s/mod_russia?q=', WORDS_RU = ['фрегат', 'корвет', 'БДК', 'крейсер', 'ракетный корабль', 'противолодочный корабль', 'тральщик', 'отряд кораблей', 'патрульный корабль', 'разведывательный корабль', 'учебный корабль', 'Каспийской флотилии', 'Балтийского флота корабль', 'Черноморского флота корабль'];
const SITE = 'http://eng.chinamil.com.cn/2025xb/', SECTIONS = ['C_251453/TE', 'C_251453/EC', 'C_251453/M_251459', 'M_251449/P_251468', 'H_251454/L_251456'];
const HOUR = 3600e3, EVERY = 2 * HOUR, KEEP = 400 * 24 * HOUR;

/** Weekly fleet reports that put a day on one line and what each ship did below it. */
export function dated(html, published) {
  let day = null; const out = [];
  for (const l of strip(html.replace(/<\/(?:p|div|li|h\d)>|<br[^>]*>/gi, '\u0001')).split('\u0001').map((x) => x.trim())) { if (/^[A-Z][a-z]+ \d{1,2}$/.test(l)) day = l; else if (day && l) out.push({ text: `On ${day}, ${l.replace(/\s*link\s*\.?$/, '')}`, published }); }
  return out;
}
const BLOGS = [['Russian Fleet Analysis', 'https://russianfleetanalysis.blogspot.com/feeds/posts/default?alt=rss&max-results=5']];
const uncode = (s) => s.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
export function feedItems(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => { const tag = (t) => uncode(x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] || ''), at = Date.parse(tag('pubDate')); return { url: tag('link').trim(), title: tag('title'), html: tag('content:encoded') || tag('description'), published: at ? new Date(at).toISOString().slice(0, 10) : '' }; });
}
/** Sightings in one blog post. */
export function fromBlog(item, source, units) {
  const days = dated(item.html, item.published);
  return days.length ? days.flatMap((d) => fromRussia({ ...d, url: item.url, source }, units, false)) : fromRussia({ text: `${strip(item.title)}. ${strip(item.html)}`, published: item.published, url: item.url, source }, units, 'now');
}

export async function collect(st, units, now, get, limit = 40) {
  st.seen ||= {}; st.sightings ||= []; st.errors = [];
  const add = (list) => { for (const x of list) if (!st.sightings.some((y) => y.country === x.country && y.hull === x.hull && y.name === x.name && y.t === x.t && y.lat === x.lat)) st.sightings.push(x); };
  const links = new Set(), find = chinaShips(units), names = russianShips(units);
  for (const s of SECTIONS) try { for (const m of (await get(`${SITE}${s}/index.html`)).matchAll(/href="((?:[^"]*\/)?\d{8}\.html)"/g)) links.add(new URL(m[1], `${SITE}${s}/`).href); } catch (e) { st.errors.push(`China Military Online ${s}: ${e.message}`); }
  for (const url of [...links].filter((u) => !st.seen[u]).slice(0, limit)) try { const p = chinaPage(await get(url)); st.seen[url] = now; if (p) add(fromChina({ ...p, url }, find)); } catch (e) { st.errors.push(`${url}: ${e.message}`); }
  // A few searches of the ministry's public channel page each time, in turn, so the whole set is read about twice a day.
  st.turn = (st.turn || 0) % WORDS_RU.length;
  for (let k = 0; k < 3; k++) { const q = WORDS_RU[st.turn]; st.turn = (st.turn + 1) % WORDS_RU.length; try { for (const p of postsIn(await get(MOD + encodeURIComponent(q)))) if (!st.seen[p.url]) { st.seen[p.url] = now; add(fromRussianPost(p, names)); } } catch (e) { st.errors.push(`Russian Ministry of Defence: ${e.message}`); } }
  const zh = new Set();
  for (const l of CHINESE) try { for (const m of (await get(l)).matchAll(/href="((?:[^"]*\/)?\d{8}\.html)"/g)) { const u = new URL(m[1], l).href; if (/hj_208557|tp_207717/.test(u)) zh.add(u); } } catch (e) { st.errors.push(`China Military Online (Chinese): ${e.message}`); }
  for (const url of [...zh].filter((u) => !st.seen[u]).slice(0, limit)) try { const p = chinesePage(await get(url)); st.seen[url] = now; if (p) add(fromChinese({ ...p, url }, find)); } catch (e) { st.errors.push(`${url}: ${e.message}`); }
  try {
    const items = [...(await get('https://tass.com/rss/v2.xml')).matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => ({ head: strip(m[1].match(/<title>([\s\S]*?)<\/title>/)?.[1] || '') + ' ' + strip(m[1].match(/<description>([\s\S]*?)<\/description>/)?.[1] || ''), url: m[1].match(/https:\/\/tass\.com\/[a-z-]+\/\d+/)?.[0] }));
    for (const x of items.filter((x) => x.url && !st.seen[x.url] && /\b(navy|naval|fleet|frigate|corvette|warship|cruiser|destroyer|ships?)\b/i.test(x.head)).slice(0, limit)) { const p = tassPage(await get(x.url)); st.seen[x.url] = now; if (p) add(fromRussia({ ...p, url: x.url }, units)); }
  } catch (e) { st.errors.push(`TASS: ${e.message}`); }
  for (const [source, url] of BLOGS) try { for (const x of feedItems(await get(url))) if (x.url && x.published) add(fromBlog(x, source, units)); } catch (e) { st.errors.push(`${source}: ${e.message}`); }
  for (const [u, t] of Object.entries(st.seen)) if (now - t > 60 * 24 * HOUR) delete st.seen[u];
  st.sightings = st.sightings.filter((x) => now - Date.parse(x.t) < KEEP);
  return st;
}
export function tassPage(html) {
  const published = html.match(/"datePublished"\s*:\s*"(20\d\d-\d\d-\d\d)/)?.[1] || html.match(/article:published_time"[^>]*content="(20\d\d-\d\d-\d\d)/)?.[1], body = html.match(/<div class="text-block">([\s\S]*?)<\/article|<div class="text-block">([\s\S]*?)<div class="(?:news-actions|news-topics)/);
  return published ? { published, text: strip(body?.[1] || body?.[2] || html.match(/<div class="text-content">([\s\S]*?)<\/div>\s*<\/div>/)?.[1] || '') } : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; }, now = Date.now(), st = readJson(arg('state'), {});
  if (now - (st.tried || 0) >= EVERY || process.argv.includes('--force')) {
    st.tried = now; const end = now + 70e3;
    const get = async (url) => { if (Date.now() > end) throw new Error('out of time, tried again next time'); const r = await steadyFetch(url, { headers: { 'User-Agent': UA } }, { timeout: 15000, waits: [2000] }); if (!r.ok) throw new Error(`HTTP ${r.status}`); await new Promise((ok) => setTimeout(ok, 300)); return r.text(); };
    await collect(st, readJson(path.join(arg('roster'), 'ships.json'), { units: [] }).units, now, get); writeJson(arg('state'), st);
    if (st.errors.length) console.log(`::warning::Ship news: ${st.errors.slice(0, 3).join('; ')}`);
  }
  console.log(`${(st.sightings || []).length} dated places from ship news`);
}
