// Finds dated places of named warships in Russian text: the Russian defence ministry's own public posts, which name ships and the port or sea they are in.
// Only a name in «quotes» that is one ship on the list, with one known place near it, counts. The day is the day of the post.
import fs from 'node:fs';
import { soft } from './names.mjs';

const GAZ = JSON.parse(fs.readFileSync(new URL('./places.json', import.meta.url)));
/** Stems of Russian place names, and the place in places.json they mean. Russian words change their endings, so only the start is matched. */
const STEMS = JSON.parse(fs.readFileSync(new URL('./places-ru.json', import.meta.url)));
const PLACES = Object.entries(STEMS).flatMap(([name, stems]) => stems.map((s) => {
  const port = GAZ.ports[name], at = port || GAZ.seas[name];
  if (!at) throw new Error(`places-ru.json names ${name}, which places.json does not have`);
  return { name: name.replace(/, .*/, ''), lat: at[0], lon: at[1], radiusKm: port ? 8 : at[2], re: new RegExp(`(?<![\\p{L}«-])${s}`, 'u') };
}));

const LETTERS = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
export const latin = (s) => [...s.toLowerCase()].map((c) => LETTERS[c] ?? c).join('');
/** One spelling for both sides: Pyotr and Petr, Aleksandr and Alexander, Nikolay and Nikolai, Vice-Admiral and Vitse-admiral. */
export const plainName = (s) => soft(s).replace(/vitse/g, 'vice').replace(/x/g, 'ks').replace(/ander\b/g, 'andr').replace(/yo/g, 'e').replace(/ye/g, 'e').replace(/shch|sch/g, 'sh').replace(/ai\b|ay\b/g, 'ai').replace(/ei\b|ey\b/g, 'ei').replace(/iya\b/g, 'ia').replace(/ya\b/g, 'ia').replace(/([a-z])\1/g, '$1').replace(/iy|ij/g, 'y').replace(/ts/g, 'c').trim();

export function russianShips(units) {
  const names = new Map();
  for (const u of units) if (u.country === 'RU' && /\p{L}{3}/u.test(u.name) && u.status !== 'building') { const k = plainName(u.name); names.set(k, names.has(k) ? null : u); }
  return names;
}

const sentences = (t) => t.split(/\n+|(?<=[.!?…])\s+(?=[«"\p{Lu}\p{So}▫◽])/u).map((s) => s.trim()).filter(Boolean);
const DIGEST = /Главное за (?:день|недел)|Главные события|ГЛАВНОЕ/i;
const NOT_THERE = /предстоит|планиру|будет|будут|намечен|заложен|закладк|построен|спущен на воду|в честь|имени|в прошлом году|годовщин|\b(?:19|20)[01]\d\b/i;
/** A ship's own trip, so a place reached or left counts, and the other places in the same sentence do not. */
const FROM = /(?:вышел|вышли|вышла|вышло|покинул\w*|отправил\w*|убыл\w*|завершил\w*[^.]{0,60}(?:заход|визит|пребывани)\w*)/iu;
const LEFT = /(?:вышел|вышли|вышла|покинул|убыл)/iu;
const SHIP_WORD = /фрегат|корвет|крейсер|эсминец|эсминц|кораб|БДК|БПК|МРК|МПК|тральщик|танкер|буксир|судн|суда|экипаж|катер|моряк/iu;

export function placesIn(s) {
  const hits = PLACES.map((p) => ({ ...p, at: s.search(p.re) })).filter((p) => p.at >= 0), out = [];
  for (const h of hits.sort((a, b) => a.radiusKm - b.radiusKm || a.at - b.at)) if (!out.some((o) => o.name === h.name)) out.push(h);
  return out;
}
/** One place for a sentence: a single port, or a single sea when no port is named. */
function only(s) {
  const all = placesIn(s), ports = all.filter((p) => p.radiusKm <= 8), pick = ports.length ? ports : all;
  return pick.length === 1 ? pick[0] : null;
}
/** [{ country, name, hull, t, place, lat, lon, radiusKm, status, source, url }] from one post. */
export function fromRussianPost({ text, published, url, source = 'Russian Ministry of Defence' }, names) {
  if (DIGEST.test(text)) return [];
  const list = sentences(text), out = new Map(), whole = [...new Map(list.filter((s) => !NOT_THERE.test(s)).flatMap(placesIn).map((p) => [p.name, p])).values()], ports = whole.filter((p) => p.radiusKm <= 8);
  const story = ports.length === 1 ? ports[0] : !ports.length && whole.length === 1 ? whole[0] : null;
  const clock = list.filter((s) => /^\d\d:\d\d/.test(s)).length > 1; // an hour-by-hour log jumps between fleets, so a neighbour's place means nothing
  list.forEach((s, i) => {
    if (NOT_THERE.test(s) || !SHIP_WORD.test(s)) return;
    for (const [, quoted] of s.matchAll(/[«"]([^»"]{3,40})[»"]/gu)) {
      const u = names.get(plainName(latin(quoted.replace(/^Герой Российской Федерации /, '')))); if (!u || out.has(u.id)) continue;
      const at = only(s) || (clock ? null : [list[i + 1], list[i - 1]].filter((x) => x && !NOT_THERE.test(x)).map(only).find(Boolean) || (placesIn(s).length ? null : story)); if (!at) continue;
      // "The ships arrived in Indonesia. They left Vladivostok in September": the port they left weeks ago is not where they are.
      if (LEFT.test(s) && list.some((x) => x !== s && /прибы(?:л|ва)/iu.test(x))) continue;
      const { name, lat, lon, radiusKm } = at, port = radiusKm <= 8;
      out.set(u.id, { country: 'RU', name: u.name, hull: u.hull, t: published, place: `${name} (day of the report)`, lat, lon, radiusKm, status: !port || FROM.test(s) ? 'underway' : 'port', source, url });
    }
  });
  return [...out.values()];
}

const unhtml = (s) => s.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** Posts on a channel's public web page: [{ id, url, published, text }]. */
export function postsIn(html) {
  return html.split('tgme_widget_message_wrap').slice(1).flatMap((b) => {
    const id = b.match(/data-post="([\w/]+)"/)?.[1], t = b.match(/<time datetime="([^"]+)"/)?.[1], x = b.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1];
    return id && t && x ? [{ id, url: `https://t.me/${id}`, published: new Date(t).toISOString().slice(0, 10), text: unhtml(x) }] : [];
  });
}
