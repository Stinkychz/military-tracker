// Reads the two sides' daily reports on air attacks: Ukraine's Air Force on Russian missiles and drones, and Russia's
// defence ministry on Ukrainian drones. No network here, so all of it can be tested.
import fs from 'node:fs';
import { word } from './parse.mjs';

// Regions from Natural Earth (public domain). The circle has the region's area and is not its outline.
const REGIONS = JSON.parse(fs.readFileSync(new URL('./regions.json', import.meta.url), 'utf8'));
// Places the Air Force names as directions drones came from. The circle only says "around here", never a launcher's position.
const TOWNS = [['Oryol', /Ор[еє]л/, 52.97, 36.07], ['Kursk', /Курськ(?!\p{L})/u, 51.74, 36.19], ['Bryansk', /Брянськ(?!\p{L})/u, 53.26, 34.43], ['Millerovo', /Мілл?ерово/, 48.96, 40.3], ['Shatalovo', /Шатал/, 54.34, 32.47],
  ['Primorsko-Akhtarsk', /Приморсько-Ахтарськ/, 46.06, 38.24], ['Donetsk', /Донецьк(?!\p{L})/u, 48, 37.83], ['Hvardiiske, Crimea', /Гвард[іе]йськ/, 45.12, 33.98], ['Cape Chauda, Crimea', /Чауд/, 45.0, 35.84], ['Yeysk', /Є[йи]ськ/, 46.68, 38.21]];
const TYPES = [['Iskander-M', /Іскандер[- ]М/i], ['Iskander-K', /Іскандер[- ]К/i], ['S-300', /С-300/], ['S-400', /С-400/], ['KN-23', /KN-23/i], ['Zircon', /Циркон/i], ['Oniks', /Онікс/i], ['Kinzhal', /Кинджал/i], ['Kalibr', /Калібр/i], ['Oreshnik', /Орєшнік|Орешник/i],
  ['Kh-101', /[ХX]-101/i], ['Kh-22/32', /[ХX]-(22|32)/i], ['Kh-59/69', /[ХX]-(59|69)/i], ['Kh-31', /[ХX]-31/i], ['Kh-35', /[ХX]-35/i], ['Kh-47', /[ХX]-47/i]];
const DASH = '[-\\u2013\\u2014]';

const stem = (name) => name.replace(/(ая|ий|ый|а|ий) (автономн\S+ )?(область|край|округ)$/u, '');
// Republics are written in too many ways for one rule.
const OTHER = { 'RU-AD': 'Адыге', 'RU-BA': 'Башкортостан|Башкир', 'RU-TA': 'Татарстан', 'RU-MO': 'Мордови', 'RU-ME': 'Марий Эл', 'RU-CU': 'Чуваш', 'RU-UD': 'Удмурт', 'RU-KL': 'Калмык', 'RU-DA': 'Дагестан', 'RU-CE': 'Чечен|Чечн', 'RU-IN': 'Ингуш', 'RU-KB': 'Кабардино', 'RU-KC': 'Карачаево', 'RU-SE': 'Северн\\S+ Осети\\S*',
  'RU-KO': 'Коми(?!\\p{L})', 'RU-KR': 'Карели', 'RU-SPE': 'Санкт-Петербург', 'UA-43': 'Крым', 'UA-40': 'Севастопол', 'RU-MOW': 'Московск', 'RU-MOS': 'Москв', 'RU-KHM': 'Ханты-Мансийск', 'RU-YAN': 'Ямало-Ненецк', 'RU-NEN': 'Ненецк' };
const RU = REGIONS.map((r) => [r, new RegExp(`(?<![\\p{L}-])(?:${OTHER[r.id] || stem(r.ru) + '(?:ой|ая|ого|ий)'})(?:\\p{L})*(?:-\\p{L}+)?`, 'u')]);
const UK = REGIONS.filter((r) => /область$/.test(r.uk)).map((r) => [r, new RegExp(`(?<!\\p{L})${stem(r.uk)}ої(?!\\p{L})`, 'u')]);
const spot = (r) => ({ name: r.name, country: r.country, lat: r.lat, lon: r.lon, radiusKm: r.radiusKm });
const number = (w) => (/^\d+$/.test(w || '') ? +w : w ? word(w.toLowerCase()) : null);

/** One Air Force report. Returns null when the post is something else, and throws when a report can't be read. */
export function airForceReport(text) {
  const t = text.replace(/\s+/g, ' ');
  if (!/збито\s*\/\s*подавлено/i.test(t) || !/(противник|ворог)\s+(атакував|завдав)/i.test(t)) return null;
  const attack = /(?:противник|ворог)\s+(?:атакував|завдав)(.*?)(?=Повітряний напад|Основний напрямок|За попередніми|У вказаний|[Сс]таном на|$)/i.exec(t)[1];
  const drones = /(\d+)\s+ударн\S+\s+БпЛА/i.exec(attack)?.[1];
  if (!drones) throw new Error('an Air Force report gives no number of drones');
  const jets = /усі\s*[-\u2013\u2014]\s*реактивн/i.test(attack) ? drones : new RegExp(`\\((\\d+)\\s+із них\\s*${DASH}\\s*реактивн`, 'i').exec(attack)?.[1];
  const missiles = [];
  for (const part of attack.replace(/БпЛА.*$/, '').split(/[;:,]|\sа також\s/)) {
    if (!/ракет/i.test(part)) continue;
    const types = TYPES.filter(([, re]) => re.test(part)).map(([n]) => n);
    if (!types.length && /баліст/i.test(part)) types.push('Ballistic, type not named');
    if (!types.length) continue;
    const n = /(\d+|\p{L}+)\s+(?:крилат|баліст|керован|протикораб|аеробал)/iu.exec(part);
    missiles.push({ types, count: number(n?.[1]) });
  }
  const from = [...TOWNS.filter(([, re]) => re.test(attack.replace(/^.*?напрямк/i, (m) => ' '.repeat(m.length)))).map(([name, , lat, lon]) => ({ name, country: /Crimea|Donetsk/.test(name) ? 'UA' : 'RU', lat, lon, radiusKm: 25, launched: 'drones' })),
    ...UK.filter(([, re]) => re.test(attack)).map(([r]) => ({ ...spot(r), launched: 'missiles' }))];
  const result = t.slice(t.search(/За попередніми|У вказаний|Станом на/));
  return { drones: +drones, jetDrones: jets ? +jets : null, dronesStopped: num(/(\d+)\s+(?:ворож\S+\s+)?БпЛА/i.exec(result)?.[1]), missiles,
    placesHit: number(/влучання.*?\sна\s+([\p{L}'\d]+)\s+локаці/iu.exec(result.replace(/[\u2019\u02bc]/g, "'"))?.[1]), from };
}
const num = (s) => (s === undefined ? null : +s);

/** One Russian report of drones shot down. Returns null when the post is something else. */
export function interceptReport(text) {
  const t = text.replace(/\s+/g, ' ');
  if (!/дежурными\s+(силами|средствами) ПВО/i.test(t) || !/уничтожен/i.test(t)) return null;
  const n = /уничтожен\S*\s+(\d+|\p{L}+)\s+украинск/iu.exec(t)?.[1];
  const drones = /^\d+$/.test(n || '') ? +n : NUMBER_RU.find(([re]) => re.test(n || ''))?.[1];
  if (!drones) throw new Error('a Russian report gives no number of drones');
  const list = /над (?:территори|акватори).*?(?=перехвачен|уничтожен|\.|$)/i.exec(t)?.[0] || '';
  let rest = list;
  const over = RU.flatMap(([r, re]) => { if (!re.test(rest)) return []; rest = rest.replace(re, ''); return [spot(r)]; });
  // Names no rule knows are listed, so a gap can be seen instead of guessed.
  const unread = [...rest.matchAll(/(?<!\p{L})\p{Lu}[\p{L}-]+/gu)].map((m) => m[0]).filter((w) => !/^(Республик|Черн|Азовск|Каспийск|Балтийск|Белого|Алани)/.test(w));
  if (!over.length && !/акватори/i.test(list)) throw new Error('a Russian report names no region that could be read');
  const seas = [['Black Sea', /Черн/], ['Sea of Azov', /Азовск/], ['Caspian Sea', /Каспийск/], ['Baltic Sea', /Балтийск/], ['White Sea', /Белого/]].filter(([, re]) => re.test(list)).map(([s]) => s);
  return { dronesClaimedShotDown: drones, over, seas, unread };
}
const NUMBER_RU = [[/^один$|^одна$/i, 1], [/^дв/i, 2], [/^три$|^трех|^трёх/i, 3], [/^четыре/i, 4], [/^пять$/i, 5], [/^шесть$/i, 6], [/^семь$/i, 7], [/^восемь$/i, 8], [/^девять$/i, 9], [/^десять$/i, 10]];
