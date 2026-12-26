// Turns official pages from Japan, Taiwan and China into plain records. Every parser throws when a page no longer looks as expected,
// so a changed or blocked page is reported as a failure and never as "nothing happening".

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', ensp: ' ', emsp: ' ', middot: '·', deg: '°', prime: '′', ndash: '–', mdash: '—' };
/** Full-width digits, letters and punctuation become ordinary ones. */
export const narrow = (s) => s.replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ');
export function text(html) {
  return html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|td|h\d|dd|dt)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n[\s]*/g, '\n').trim();
}
/** Links in page order, each with the text that follows it up to the next link. */
export function links(html, base) {
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m, prevEnd = 0;
  while ((m = re.exec(html))) {
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(m[1])?.[1];
    const before = html.slice(prevEnd, m.index);
    if (out.length) out.at(-1).after = text(before);
    prevEnd = re.lastIndex;
    if (!href) { out.push({ url: '', label: text(m[2]), title: '', before: text(before), after: '' }); continue; }
    let url = '';
    try { url = new URL(href.replace(/&amp;/g, '&'), base).href; } catch { /* not an address */ }
    out.push({ url, label: text(m[2]), title: text(/title\s*=\s*["']([^"']*)["']/i.exec(m[1])?.[1] || ''), before: text(before), after: '' });
  }
  if (out.length) out.at(-1).after = text(html.slice(prevEnd));
  return out;
}

// ---- Japan Joint Staff Office: which foreign ships and aircraft passed Japan, one release each ----
// Middle of each strait, on water, with a radius that spans it. The releases give exact points only inside their PDFs.
export const STRAITS = [
  [/対馬海峡/, 'Tsushima Strait', 34.2, 129.9, 90],
  [/大隅海峡/, 'Osumi Strait', 30.87, 130.75, 35],
  [/津軽海峡/, 'Tsugaru Strait', 41.33, 140.3, 45],
  [/宗谷海峡/, 'La Pérouse (Soya) Strait', 45.75, 142.0, 40],
  [/奄美大島.*横当島/, 'Between Amami Oshima and Yokoate Island', 28.65, 129.2, 35],
  [/沖縄本島.*宮古島/, 'Miyako Strait, between Okinawa and Miyako Island', 25.5, 126.4, 110],
  [/与那国島.*西表島/, 'Between Yonaguni and Iriomote islands', 24.42, 123.4, 35],
  [/与那国島.*台湾/, 'Between Yonaguni Island and Taiwan', 24.4, 122.4, 50],
];
const HEADING = { 北東: 'northeast', 北西: 'northwest', 南東: 'southeast', 南西: 'southwest', 北: 'north', 南: 'south', 東: 'east', 西: 'west' };
const CLASSES = [
  ['レンハイ', 'Renhai-class (Type 055) destroyer'], ['ルーヤンⅢ', 'Luyang III-class (Type 052D) destroyer'], ['ルーヤンⅡ', 'Luyang II-class (Type 052C) destroyer'],
  ['ソブレメンヌイ', 'Sovremenny-class destroyer'], ['ジャンカイⅡ', 'Jiangkai II-class (Type 054A) frigate'], ['ジャンカイⅢ', 'Jiangkai III-class (Type 054B) frigate'],
  ['ジャンウェイⅡ', 'Jiangwei II-class frigate'], ['ジャンダオ', 'Jiangdao-class corvette'], ['ドンディアオ', 'Dongdiao-class intelligence ship'],
  ['フユ', 'Fuyu-class (Type 901) replenishment ship'], ['フチ', 'Fuchi-class (Type 903) replenishment ship'], ['ユージャオ', 'Yuzhao-class (Type 071) landing ship'],
  ['ユーシェン', 'Yushen-class (Type 075) landing ship'], ['シュパン', 'Shupang-class survey ship'], ['ダラオ', 'Dalao-class submarine rescue ship'],
  ['ウダロイⅢ', 'modernised Udaloy-class frigate (Udaloy III)'], ['ウダロイⅠ', 'Udaloy I-class destroyer'], ['ステレグシチーⅢ', 'Steregushchiy III-class (Gremyashchiy) frigate'], ['ウダロイ', 'Udaloy-class destroyer'], ['ステレグシチー', 'Steregushchiy-class corvette'], ['スラバ', 'Slava-class cruiser'],
  ['グリシャ', 'Grisha-class corvette'], ['ヴィシニャ', 'Vishnya-class intelligence ship'], ['キロ', 'Kilo-class submarine'], ['アリゲーター', 'Alligator-class landing ship'], ['ロプチャ', 'Ropucha-class landing ship'],
  ['タランタルⅢ', 'Tarantul III-class missile corvette'], ['アムガ', 'Amga-class missile support ship'], ['バルク', 'ocean-going tug (バルク class)'], ['イゴリ・ベロウソフ', 'Igor Belousov-class submarine rescue ship'], ['アルタイ改', 'Altay-class tanker'], ['マルシャル・ネデリン', 'Marshal Nedelin-class missile range ship'],
  ['バルザム', 'Balzam-class intelligence ship'], ['バクラザン', 'Baklazan-class tug'], ['ドゥブナ', 'Dubna-class tanker'], ['ボリス・チリキン', 'Boris Chilikin-class tanker'], ['ナンチャク', 'Nanuchka-class corvette'],
];
const CARRIERS = { 遼寧: 'Liaoning', 山東: 'Shandong', 福建: 'Fujian' };
const isoDate = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export function japanTitle(title) {
  const t = narrow(title).replace(/[‐‑‒–—―ー−-](?=[^ァ-ヶ])/g, (c) => (c === 'ー' ? c : '-')); // keep the long-vowel mark inside words
  const country = /ロシア/.test(t) ? 'RU' : /中国/.test(t) ? 'CN' : /北朝鮮/.test(t) ? 'KP' : null;
  if (!country) return null;
  const air = /軍機|中国機|無人機|ヘリ|航空機/.test(t), ship = /艦艇|潜水艦|船舶/.test(t);
  if (!air && !ship) return null;
  const joint = /ロシア/.test(t) && /中国/.test(t);
  const strait = STRAITS.find(([re]) => re.test(t));
  const h = /(北東|北西|南東|南西|北|南|東|西)[進上下]/.exec(t)?.[1];
  const inner = [...t.matchAll(/\(([^()]*)\)/g)].map((m) => m[1].split('/')[0]).join('、');
  const what = [];
  const carrier = /空母「([^」]+)」/.exec(t)?.[1];
  if (carrier) what.push(`aircraft carrier ${CARRIERS[carrier] || carrier}`);
  for (const [ja, en] of CLASSES) if (new RegExp(narrow(ja).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![ⅠⅡⅢ])').test(t)) what.push(en);
  if (!ship) for (const m of inner.matchAll(/\b(?:Y|H|J|KJ|Z|TB|BZK|WZ|GJ|Tu|Il|Su|MiG|Ka)-?\d+\w*/g)) if (!what.includes(m[0])) what.push(m[0]);
  if (/無人機/.test(t) && !what.some((w) => /^(TB|BZK|WZ|GJ)/.test(w))) what.push('suspected drone');
  if (/ヘリ/.test(t)) what.push('ship-borne helicopter');
  // Two straits in one title mean two groups of ships, so no single point is right.
  const places = STRAITS.filter(([re]) => t.split(/[()]/).some((part) => re.test(part)));
  return { country, joint, kind: ship ? 'ships' : 'aircraft', presumed: /推定/.test(t), what: [...new Set(what)], heading: h ? HEADING[h] : null,
    strait: ship && places.length === 1 ? { place: strait[1], lat: strait[2], lon: strait[3], radiusKm: strait[4] } : null };
}
export function japanReleases(html, base) {
  const all = links(html, base).filter((l) => /\/js\/pdf\/\d{4}\/p\d{8}_\d+\.pdf$/.test(l.url));
  if (all.length < 20) throw new Error('Japan release list not recognised');
  const seen = new Set(), out = [];
  for (const l of all) {
    if (seen.has(l.url)) continue;
    seen.add(l.url);
    const [, y, m, d, n] = /p(\d{4})(\d\d)(\d\d)_(\d+)\.pdf$/.exec(l.url);
    const title = [l.label, l.title, l.before.split('\n').at(-1), l.after.split('\n')[0]].find((s) => /動向/.test(s || ''));
    const p = title && japanTitle(title);
    if (p) out.push({ id: `jp-jso-${y}${m}${d}-${n}`, published: isoDate(y, m, d), title: title.replace(/\s+/g, ' ').trim(), url: l.url, ...p });
  }
  return out;
}

// Named points the releases measure from.
const LANDMARKS = {
  宗谷岬: ['Cape Soya', 45.52, 141.94], 礼文島: ['Rebun Island', 45.37, 141.03], 知床岬: ['Cape Shiretoko', 44.34, 145.33], 納沙布岬: ['Cape Nosappu', 43.39, 145.82], 襟裳岬: ['Cape Erimo', 41.92, 143.25],
  竜飛崎: ['Cape Tappi', 41.26, 140.34], 龍飛崎: ['Cape Tappi', 41.26, 140.34], 犬吠埼: ['Cape Inubo', 35.71, 140.87], 御蔵島: ['Mikura Island', 33.87, 139.6], 尻屋崎: ['Cape Shiriya', 41.43, 141.46], 奥尻島: ['Okushiri Island', 42.16, 139.45], 隠岐諸島: ['the Oki Islands', 36.2, 133.2], 上対馬: ['northern Tsushima', 34.6, 129.4], 下対馬: ['southern Tsushima', 34.2, 129.25], 対馬: ['Tsushima Island', 34.4, 129.33],
  五島列島: ['the Goto Islands', 32.86, 128.97], 草垣群島: ['the Kusagaki Islands', 30.85, 129.44], 都井岬: ['Cape Toi', 31.36, 131.35], 南硫黄島: ['Minami Iwo Jima', 24.23, 141.46],
  福江島: ['Fukue Island', 32.7, 128.75], 男女群島: ['the Danjo Islands', 32.02, 128.38], 佐多岬: ['Cape Sata', 30.99, 130.66], 種子島: ['Tanegashima', 30.6, 130.98], 屋久島: ['Yakushima', 30.34, 130.51], 口永良部島: ['Kuchinoerabu Island', 30.45, 130.22], 口之島: ['Kuchinoshima', 29.97, 129.92], 諏訪之瀬島: ['Suwanose Island', 29.64, 129.71],
  奄美大島: ['Amami Oshima', 28.3, 129.4], 横当島: ['Yokoate Island', 28.8, 129.0], 喜界島: ['Kikai Island', 28.32, 129.97], 徳之島: ['Tokunoshima', 27.78, 128.95], 沖永良部島: ['Okinoerabu Island', 27.37, 128.6], 沖縄本島: ['Okinawa', 26.5, 127.95], 沖縄島: ['Okinawa', 26.5, 127.95], 久米島: ['Kume Island', 26.35, 126.77],
  宮古島: ['Miyako Island', 24.78, 125.32], 石垣島: ['Ishigaki Island', 24.42, 124.19], 西表島: ['Iriomote Island', 24.33, 123.82], 波照間島: ['Hateruma Island', 24.06, 123.79], 与那国島: ['Yonaguni Island', 24.45, 122.99], 魚釣島: ['Uotsuri Island', 25.74, 123.47], 大正島: ['Taisho Island', 25.92, 124.56],
  北大東島: ['Kitadaito Island', 25.95, 131.3], 南大東島: ['Minamidaito Island', 25.83, 131.24], 沖大東島: ['Okidaito Island', 24.47, 131.19], 沖ノ鳥島: ['Okinotorishima', 20.42, 136.08], 硫黄島: ['Iwo Jima', 24.78, 141.32], 南鳥島: ['Minamitorishima', 24.29, 153.98], 父島: ['Chichijima', 27.07, 142.21], 八丈島: ['Hachijo Island', 33.1, 139.79],
};
const BEARING = { 北北東: 22.5, 東北東: 67.5, 東南東: 112.5, 南南東: 157.5, 南南西: 202.5, 西南西: 247.5, 西北西: 292.5, 北北西: 337.5, 北東: 45, 南東: 135, 南西: 225, 北西: 315, 北: 0, 東: 90, 南: 180, 西: 270 };
const COMPASS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast', 'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
export function offset(lat, lon, km, bearing) {
  const R = 6371, r = Math.PI / 180, d = km / R, a = lat * r, b = bearing * r;
  const la = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(b));
  const lo = lon * r + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(la));
  return [+(la / r).toFixed(3), +(lo / r).toFixed(3)];
}
const PASSAGES = [
  [/沖縄本島(?:\([^)]*\))?と宮古島/, STRAITS[5]], [/与那国島(?:\([^)]*\))?と台湾/, STRAITS[7]], [/奄美大島(?:\([^)]*\))?と横当島/, STRAITS[4]],
  [/与那国島(?:\([^)]*\))?と西表島/, STRAITS[6]], [/対馬海峡/, STRAITS[0]], [/大隅海峡/, STRAITS[1]], [/津軽海峡/, STRAITS[2]], [/宗谷海峡/, STRAITS[3]],
];
/** Ships named in a sentence, each with its class and hull number where one was read. */
function shipsIn(s) {
  const at = [];
  for (const [ja, en] of CLASSES) for (let i = s.indexOf(narrow(ja) + '級'); i >= 0; i = s.indexOf(narrow(ja) + '級', i + 1)) at.push([i, en]);
  for (const m of s.matchAll(/空母「([^」]+)」/g)) at.push([m.index, `aircraft carrier ${CARRIERS[m[1]] || m[1]}`]);
  at.sort((a, b) => a[0] - b[0]);
  return at.flatMap(([i, name], n) => {
    const own = s.slice(i, at[n + 1]?.[0]);
    const hulls = [...own.matchAll(/艦番号((?:「\d+」(?:、|,|・|及び|と)*)+)/g)].flatMap((m) => m[1].match(/\d+/g));
    return hulls.length ? hulls.map((hull) => ({ class: name, hull })) : [{ class: name, hull: null }];
  });
}
/** What a release's text says: where and when ships were seen, which ships, and which straits aircraft flew through. */
export function japanSightings(raw, published) {
  // Only the announcement itself. After it come earlier sightings of the same ships, the Japanese units involved, and map labels.
  const t = narrow(raw).replace(/\s+/g, '').split('行動概要')[0].split(/なお、|防衛省・自衛隊は|これ(?:ら)?に対し/)[0];
  const names = Object.keys(LANDMARKS).sort((a, b) => b.length - a.length).join('|');
  const dirs = Object.keys(BEARING).sort((a, b) => b.length - a.length).join('|');
  const spot = new RegExp(`(${names})(?:\\([^)]*\\))?(?:の|から)?(${dirs})(?:の|へ|に|方)?(?:約)?([\\d,]+)(km|キロメートル|キロ|㎞|海里)`, 'gi');
  const y = +published.slice(0, 4), pm = +published.slice(5, 7), pd = +published.slice(8, 10);
  // A later sentence may say only "the same day" or leave the month out, so each time carries on from the one before.
  let month = pm, day = null;
  const times = [...t.matchAll(/(?:(?:(\d{1,2})月)?(\d{1,2})日(?:\([月火水木金土日]\))?|同日),?、?(?:(午前|午後)?(\d{1,2})時(?:(\d{1,2})分)?)?/g)].map((x) => {
    if (x[2]) { month = +(x[1] || month); day = +x[2]; }
    return { index: x.index, month, day, hour: x[4] === undefined ? null : x[3] ? +x[4] % 12 + (x[3] === '午後' ? 12 : 0) : +x[4], min: +(x[5] || 0) };
  });
  const out = [], spots = [...t.matchAll(spot)];
  spots.forEach((m, n) => {
    const [name, lat, lon] = LANDMARKS[m[1]], km = +m[3].replace(/,/g, '') * (m[4] === '海里' ? 1.852 : 1), b = BEARING[m[2]];
    let when = null;
    const x = times.findLast((z) => z.index < m.index && m.index - z.index < 160);
    if (x?.day) {
      const year = x.month > pm || (x.month === pm && x.day > pd) ? y - 1 : y; // never after publication
      when = x.hour === null ? isoDate(year, x.month, x.day) : new Date(Date.UTC(year, x.month - 1, x.day, x.hour - 9, x.min)).toISOString().slice(0, 16) + 'Z'; // Japan is UTC+9
    }
    const [la, lo] = offset(lat, lon, km, b);
    const rest = t.slice(m.index + m[0].length, spots[n + 1]?.index), said = rest.slice(0, rest.search(/確認した|。/) + 1 || undefined);
    const h = /(北東|北西|南東|南西|北|南|東|西)[進上下]/.exec(said)?.[1];
    // Rounded distances measured from an island's shore, so the circle grows with distance.
    out.push({ at: when, lat: la, lon: lo, radiusKm: Math.max(15, Math.round(km * 0.2)), from: `about ${Math.round(km)} km ${COMPASS[Math.round(b / 22.5)]} of ${name}`, heading: h ? HEADING[h] : null, ships: shipsIn(said) });
  });
  return { sightings: out, hulls: [...new Set(out.flatMap((o) => o.ships.map((x) => x.hull)).filter(Boolean))],
    passed: PASSAGES.filter(([re]) => re.test(t)).map(([, [, place, lat, lon, radiusKm]]) => ({ place, lat, lon, radiusKm })) };
}

// ---- Japan Ministry of Defense: North Korean missile launches ----
// Releases name only a part of the country, so these are wide circles over it, never a launch site.
const NK_AREAS = [[/東岸/, 'near the east coast of North Korea', 39.8, 127.8, 170], [/西岸/, 'near the west coast of North Korea', 39.2, 125.4, 130], [/内陸/, 'inland North Korea', 40.2, 126.5, 150]];
/** Missile releases in the ministry's list page, or in the small script its front page uses, which is updated sooner. */
export function missileList(raw, base) {
  const found = [...raw.matchAll(/"link":"([^"]+)"[^}]*?"title":"([^"]+)"/g)].map((m) => ({ url: new URL(m[1], base).href, label: m[2] }));
  const all = (found.length ? found : links(raw, base)).filter((l) => /\/j\/press\/news\/\d{4}\/\d\d\/\w+\.html$/.test(l.url));
  if (!all.length) throw new Error('missile release list not recognised');
  return all.filter((l) => /ミサイル等関連情報/.test(l.label)).map((l) => {
    const [, y, m, d, n] = /news\/(\d{4})\/(\d\d)\/(\d\d)(\w*)\.html$/.exec(l.url) || [];
    return y && { id: `jp-mod-${y}${m}${d}-${n}`, published: isoDate(y, m, d), url: l.url, stage: /続報/.test(l.label) ? 'details' : /速報/.test(l.label) ? 'first alert' : null };
  }).filter((l) => l && l.stage);
}
export function missileReport(html, published) {
  const t = narrow(text(html)).replace(/\s+/g, '');
  const start = t.search(/(?:北朝鮮は)?、?(?:本日|昨日)|北朝鮮から弾道ミサイル/);
  if (start < 0 || !/ミサイル/.test(t)) throw new Error('missile release wording not recognised');
  const s = t.slice(start).split(/政府より|総理|これまでの弾道/)[0];
  const [y, m, d] = published.split('-').map(Number), back = /^(?:北朝鮮は)?、?昨日/.test(s) ? 1 : 0;
  const at = (h, min) => new Date(Date.UTC(y, m - 1, d - back, +h - 9, +min)).toISOString().slice(0, 16) + 'Z';
  const flight = '最高高度約?([\\d,]+)km(?:程度)?で、約?([\\d,]+)km';
  const km = (v) => +v.replace(/,/g, '');
  let launches = [...s.matchAll(new RegExp(`(\\d{1,2})時(\\d{1,2})分頃(?:に)?発射され、${flight}`, 'g'))].map((x) => ({ at: at(x[1], x[2]), apogeeKm: km(x[3]), rangeKm: km(x[4]) }));
  if (!launches.length) {
    const when = /(\d{1,2})時(\d{1,2})分頃/.exec(s), f = new RegExp(flight).exec(s);
    if (when || f) launches = [{ at: when && at(when[1], when[2]), apogeeKm: f && km(f[1]), rangeKm: f && km(f[2]) }];
  }
  const n = /(少なくとも)?(\d+)発の/.exec(s), dir = /((?:北|南)?(?:東|西)|北|南)(?:及び[北南東西]+)?方向/.exec(s);
  // Where it was fired from comes before "から"; the same words later on describe where it fell.
  const from = /(?:東岸|西岸|内陸)[^、。]{0,4}(?:から|より)/.exec(s)?.[0], area = from && NK_AREAS.find(([re]) => re.test(from));
  return { count: n ? +n[2] : null, atLeast: !!n?.[1] || /複数/.test(s), direction: dir ? HEADING[dir[1]] : null, launches,
    area: area ? { place: area[1], lat: area[2], lon: area[3], radiusKm: area[4] } : null };
}

// ---- Japan Coast Guard: Chinese coast guard ships around the Senkaku Islands, by day ----
export const senkakuUrl = (y, m) => `https://www.kaiho.mlit.go.jp/mission/senkaku/data_R${y - 2018}_${m}.pdf`;
export function senkakuMonth(raw, y, m, url) {
  const t = narrow(raw), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (!new RegExp(`令和${y - 2018}年${m}月`).test(t.replace(/\s+/g, ''))) throw new Error('Senkaku table is for another month');
  const asOf = /\((\d+)\/(\d+)現在\)/.exec(t.replace(/\s+/g, '')), upTo = asOf && +asOf[1] === m ? Math.min(+asOf[2], last) : last; // a finished month can be dated the 1st of the next
  // Two halves side by side: day, ships in the contiguous zone, ships in territorial waters; then the same for the day 16 later.
  const days = new Map();
  for (const line of t.split('\n')) {
    let n = line.replace(/R\d+/, ' ').trim();
    if (!/^[\d\s]+$/.test(n)) continue;
    n = n.split(/\s+/).map(Number);
    if (/R\d+/.test(line) && n[0] === m) n.shift();
    const d = n[0];
    if (!(d >= 1 && d <= 16)) continue;
    const j = n.findIndex((v, i) => i > 0 && i <= 3 && v === d + 16);
    days.set(d, j < 0 ? n.slice(1) : n.slice(1, j));
    if (j > 0) days.set(d + 16, n.slice(j + 1));
  }
  const out = [];
  for (let d = 1; d <= upTo; d++) {
    if (!days.has(d)) throw new Error(`Senkaku table has no row for day ${d}`);
    const [zone = 0, waters = 0] = days.get(d);
    out.push({ date: isoDate(y, m, d), contiguousZone: zone, territorialWaters: waters, url });
  }
  // The table prints its own totals, so a misread row is caught here.
  const sums = [...t.replace(/\s+/g, '').matchAll(/のべ(\d+)隻/g)].map((x) => +x[1]);
  const got = [out.reduce((a, x) => a + x.contiguousZone, 0), out.reduce((a, x) => a + x.territorialWaters, 0)];
  if (sums.length < 2 || sums[0] !== got[0] || sums[1] !== got[1]) throw new Error(`Senkaku totals do not match (${got} read, ${sums} printed)`);
  return { days: out, complete: upTo === last };
}

// ---- Taiwan: the defence ministry's daily count, from an openly licensed table ----
// The ministry's own site bars automated reading (robots.txt, 2026-12-26), so this is a second-hand copy and is labelled as one.
const AREAS = { 北部: 'northern', 中部: 'central', 西南: 'southwestern', 東部: 'eastern', 東南: 'southeastern', 西北: 'northwestern' };
export function taiwanTable(csv, url) {
  const [head, ...rows] = csv.replace(/^\ufeff/, '').trim().split(/\r?\n/).map((l) => l.split(','));
  const col = (n) => { const i = head.indexOf(n); if (i < 0) throw new Error(`Taiwan table has no ${n} column`); return i; };
  const [d, a, c, s, e] = ['date', 'aircraft_total', 'median_line_cross', 'ships_total', 'special_event'].map(col);
  const n = (v) => (/^\d+$/.test(v ?? '') ? +v : null);
  const out = rows.filter((r) => /^20\d\d-\d\d-\d\d$/.test(r[d]) && n(r[a]) !== null).map((r) => {
    const said = r.slice(e).join(',');
    // Some rows give a crossing count although the quoted report names only the zone entered. Those stay unknown.
    const crossed = n(r[c]);
    return { date: r[d], aircraft: n(r[a]), crossed: crossed && !/逾越/.test(said) ? null : crossed, ships: n(r[s]), areas: Object.entries(AREAS).filter(([k]) => said.includes(k)).map(([, v]) => v), url };
  });
  if (out.length < 100) throw new Error('Taiwan table not recognised');
  return out.sort((x, z) => z.date.localeCompare(x.date));
}

// ---- China Maritime Safety Administration: sea areas closed for firing and other military activity ----
const MILITARY = /实弹|射击|军事|演习|演训|军演|导弹/, ROCKET = /火箭|航天|残骸|发射/;
export function chinaList(html, base) {
  const all = links(html, base).filter((l) => /\/hxaq\/article\/\d{4}\/[0-9a-f]+\.html$/.test(l.url));
  if (all.length < 5) throw new Error('China warning list not recognised');
  const out = [];
  for (const l of all) {
    const title = (l.title || l.label).replace(/\s+/g, ' ').trim();
    const day = /(20\d\d)-(\d\d)-(\d\d)/.exec([l.label, l.after, l.before].join(' '))?.[0];
    const kind = /^撤销|^取消/.test(title) ? null : MILITARY.test(title) ? 'military' : ROCKET.test(title) ? 'space' : null;
    if (kind && day && !out.some((o) => o.url === l.url)) out.push({ url: l.url, title, published: day, kind });
  }
  return out;
}
/** Notice numbers that a page of notices withdraws, such as "撤销粤航警403/26". */
export const cancelled = (s) => [...narrow(s).matchAll(/(?:撤销|取消)\s*([\u4e00-\u9fa5]{1,4}航警)\s*(\d+\/\d+)/g)].map((m) => m[1] + m[2]);
const COORD = /(\d{1,2})[-°](\d{1,2}(?:\.\d+)?)(?:[-′'](\d{1,2}(?:\.\d+)?))?[′'″"]*\s*N[\s/,，、]*(\d{2,3})[-°](\d{1,2}(?:\.\d+)?)(?:[-′'](\d{1,2}(?:\.\d+)?))?[′'″"]*\s*E/g;
const deg = (d, m, s) => +(+d + m / 60 + (s || 0) / 3600).toFixed(4);
export function chinaAreas(raw) {
  const t = narrow(raw), areas = [];
  let cur = null, end = 0;
  for (const m of t.matchAll(COORD)) {
    const gap = t.slice(end, m.index);
    // Points of one area are separated only by commas or spaces; any wording or numbering between them starts another area.
    if (!cur || /[^\s,，、和及;]/.test(gap)) areas.push((cur = { points: [], tail: 0 }));
    cur.points.push([deg(m[1], m[2], m[3]), deg(m[4], m[5], m[6])]);
    end = m.index + m[0].length; cur.tail = end;
  }
  // "(1) point; (2) point; ..." numbers the corners of one area, not separate areas.
  if (areas.length >= 3 && areas.every((a) => a.points.length === 1) && !/半径/.test(t)) areas.splice(0, areas.length, { points: areas.flatMap((a) => a.points), tail: end });
  return areas.map(({ points, tail }) => {
    const near = t.slice(tail, tail + 60);
    const r = points.length === 1 && (/半径(?:为)?\s*([\d.]+)\s*(海里|公里|千米|米)/.exec(near) || /([\d.]+)\s*(海里|公里|千米|米)为半径/.exec(near) || /半径(?:为)?\s*([\d.]+)\s*(海里|公里|千米|米)/.exec(t.slice(Math.max(0, tail - 80), tail)));
    return { points, radiusKm: r ? +(r[1] * { 海里: 1.852, 公里: 1, 千米: 1, 米: 0.001 }[r[2]]).toFixed(2) : null };
  }).filter((a) => a.points.length >= 3 || a.radiusKm).filter((a) => a.points.every(([la, lo]) => la > 0 && la < 45 && lo > 100 && lo < 135));
}
/** First and last day named in a notice. Notices leave the year out, so it comes from the day the notice was published. */
export function chinaDays(raw, published) {
  const t = narrow(raw).replace(/\s+/g, ''), y = +published.slice(0, 4), pubMonth = +published.slice(5, 7);
  const days = [];
  let month = null, year = y;
  for (const m of t.matchAll(/(?:(20\d\d)年)?(\d{1,2})月(\d{1,2})日|(?<=[日时至、,和])(\d{1,2})日/g)) {
    if (m[2]) { month = +m[2]; year = m[1] ? +m[1] : pubMonth >= 11 && month <= 2 ? y + 1 : pubMonth <= 2 && month >= 11 ? y - 1 : y; }
    const d = +(m[3] || m[4]);
    if (!month || month > 12 || d < 1 || d > 31) continue;
    days.push(isoDate(year, month, d));
  }
  days.sort();
  return days.length ? { from: days[0], to: days.at(-1) } : null;
}
/** Exact windows, for notices that give a start and an end time. Notices use Beijing time, UTC+8. */
export function chinaWindows(raw, published) {
  const t = narrow(raw).replace(/\s+/g, ''), y = +published.slice(0, 4), pubMonth = +published.slice(5, 7);
  if (/每日|每天/.test(t)) return [];
  const utc = (yr, mo, d, hm) => new Date(Date.UTC(yr, mo - 1, d, +hm.slice(0, 2) - 8, +hm.slice(-2))).toISOString().slice(0, 16) + 'Z';
  return [...t.matchAll(/(?:(20\d\d)年)?(\d{1,2})月(\d{1,2})日(\d\d:?\d\d)时?(?:至|-|~)?(?:(20\d\d)年)?(?:(\d{1,2})月)?(?:(\d{1,2})日)?(\d\d:?\d\d)时/g)].map((m) => {
    const y1 = m[1] ? +m[1] : pubMonth >= 11 && +m[2] <= 2 ? y + 1 : y, mo = +(m[6] || m[2]), y2 = m[5] ? +m[5] : mo < +m[2] ? y1 + 1 : y1;
    return { start: utc(y1, +m[2], +m[3], m[4]), end: utc(y2, mo, +(m[7] || m[3]), m[8]) };
  }).filter((w) => w.end > w.start);
}
export function chinaNotice(html, item) {
  const t = text(html);
  const no = /([\u4e00-\u9fa5]{1,4}航警\s*\d+\/\d+)/.exec(item.title)?.[1] || /([\u4e00-\u9fa5]{1,4}航警\s*\d+\/\d+)/.exec(t)?.[1] || '';
  const areas = chinaAreas(t), days = chinaDays(t.replace(/(发布时间|发布日期|日期)[::]?\s*[\d年月日:\- ]+/g, ''), item.published);
  if (!areas.length || !days) throw new Error('no area or date found');
  const windows = chinaWindows(t, item.published);
  // Daily hours only where the notice says the area is closed at the same hours each day.
  const hours = !/每日|每天/.test(t) ? [] : [...new Set([...narrow(t).matchAll(/(\d{2}):?(\d{2})时?\s*(?:至|-|~)\s*(?:\d{1,2}日)?(\d{2}):?(\d{2})时/g)].map((m) => `${m[1]}:${m[2]}-${m[3]}:${m[4]}`))];
  return { number: no.replace(/\s/g, ''), areas, ...days, windows, hours };
}
