// Turns the text of public reports into records. No network here, so all of it can be tested.

// The front sectors as Ukraine's General Staff names them. The centre and size are our own rough placement of
// the sector's name on the map: they are not a front line and not a unit position.
export const SECTORS = [
  ['northern-slobozhansky', 'Northern Slobozhansky (Sumy)', /північно[-\s]*слобожанськ/i, 51.15, 34.9, 45],
  ['southern-slobozhansky', 'Southern Slobozhansky (Kharkiv)', /південно[-\s]*слобожанськ/i, 50.2, 36.8, 40],
  ['kupiansk', 'Kupiansk', /куп.?янськ/i, 49.7, 37.65, 25],
  ['lyman', 'Lyman', /лиманськ/i, 49.1, 37.9, 25],
  ['sloviansk', 'Sloviansk', /слов.?янськ/i, 48.87, 37.95, 20],
  ['kramatorsk', 'Kramatorsk', /краматорськ/i, 48.68, 37.8, 15],
  ['kostiantynivka', 'Kostiantynivka', /костянтинівськ/i, 48.5, 37.72, 15],
  ['pokrovsk', 'Pokrovsk', /покровськ/i, 48.28, 37.18, 25],
  ['oleksandrivka', 'Oleksandrivka', /олександрівськ/i, 47.95, 36.35, 30],
  ['huliaipole', 'Huliaipole', /гуляйпільськ/i, 47.68, 36.25, 25],
  ['orikhiv', 'Orikhiv', /оріхівськ/i, 47.48, 35.75, 25],
  ['prydniprovske', 'Prydniprovske (Kherson)', /придніпровськ/i, 46.65, 32.65, 35],
];

const UNITS = [['дев.?ят', 9], ['вісім|восьми', 8], ['сім|семи', 7], ['шіст|шести', 6], ['п.?ят', 5], ['чотир', 4], ['три|трьох|трич', 3], ['дві|два|двох|двіч', 2], ['одн|один', 1]];
const TEENS = [['одинадцят', 11], ['дванадцят', 12], ['тринадцят', 13], ['чотирнадцят', 14], ['п.?ятнадцят', 15], ['шістнадцят', 16], ['сімнадцят', 17], ['вісімнадцят', 18], ['дев.?ятнадцят', 19], ['десят', 10]];
const TENS = [['двадцят', 20], ['тридцят', 30], ['сорок', 40], ['п.?ятдесят', 50], ['шістдесят', 60], ['сімдесят', 70], ['вісімдесят', 80], ['дев.?яност', 90]];
const starts = (w, list) => list.find(([re]) => new RegExp(`^(${re})`, 'i').test(w))?.[1] ?? null;
/** A single written-out number word, or null. Longer words are tried first: "п'ятнадцять" is 15 and not 5. */
function word(w) {
  return starts(w, TENS) ?? starts(w, TEENS) ?? starts(w, UNITS);
}
const clean = (s) => s.replace(/[\u2019\u02bc\u2018`´]/g, "'").replace(/\u00a0/g, ' ');

/** How many attacks a sentence reports: a number, 0 when it says there were none, or null when it does not say. */
export function attackCount(sentence) {
  const s = clean(sentence);
  const ATTACK = /^(атак|штурм|зіткнен|боєзіткнен|бо[їйює]|раз|спроб|наступальн)/i;
  const words = s.toLowerCase().match(/[\p{L}']+(?:-[\p{L}']+)*|\d+/gu) || [];
  for (let i = 0; i < words.length; i++) {
    const n = /^\d+$/.test(words[i]) ? +words[i] : word(words[i]);
    if (n === null) continue;
    let total = n, j = i + 1;
    if (n >= 20 && n % 10 === 0 && words[j] && !/^\d/.test(words[j])) { const u = starts(words[j], TEENS) === null ? starts(words[j], UNITS) : null; if (u) { total += u; j++; } }
    // The noun may follow within two words: "12 ворожих атак", "десять разів".
    for (const w of words.slice(j, j + 3)) {
      if (/^(обстріл|авіа|бомб|дрон|бпла|ракет|артилер|кілометр|населен|км)/.test(w)) break;
      if (ATTACK.test(w)) {
        if (/^раз/.test(w) && !/атак|штурм|наступ|прорват/i.test(s)) break;
        return total;
      }
    }
    if (/^(двічі|тричі|одного)/.test(words[i]) && /атак|штурм|наступ/i.test(s)) return total;
    i = j - 1;
  }
  if (/(наступальн\S* ді\S*|атак\S*|штурм\S*|зіткнен\S*)[^.]{0,60}\bне\b|не (проводи|здійсню|фіксу|зафіксо|відбу|атак|штурму)|без (атак|наступ)/iu.test(s.replace(/(^|\s)не(?=\s)/g, '$1не')) && !/артилер|обстріл/i.test(s)) return 0;
  return null;
}

export function text(html) {
  return clean(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ').replace(/&quot;|&laquo;|&raquo;/g, '"').replace(/&amp;/g, '&').replace(/&(ndash|mdash);/g, '-'));
}

/** One General Staff report. Throws when it can't be read, so a changed layout never looks like a quiet front. */
export function frontReport(body) {
  const t = text(body);
  const total = /(\d[\d ]*)\s+(?:бойов\S+\s+)?(?:зіткнен|боєзіткнен)/i.exec(t);
  const found = {};
  // Most reports name one sector per paragraph; the sentences after the name belong to it until the next name.
  let cur = [];
  for (const line of t.split(/\n+|(?<=[.!?])\s+(?=[А-ЯІЇЄҐ])/u)) {
    const heads = /напрямк/i.test(line) ? SECTORS.filter(([, , re]) => re.test(line.slice(0, line.search(/напрямк/i) + 8))) : [];
    if (heads.length) cur = heads.map((h) => h[0]);
    else if (/напрямк|загалом|втрат/i.test(line)) cur = [];
    if (!cur.length) continue;
    const n = attackCount(line);
    if (n === null) continue;
    // One number for several sectors at once can't be split between them, except when it is zero.
    if (cur.length > 1 && n > 0) continue;
    for (const id of cur) if (found[id] === undefined) found[id] = n;
  }
  const sectors = SECTORS.map(([id, name, , lat, lon, radiusKm]) => ({ id, name, lat, lon, radiusKm, attacks: found[id] ?? null }));
  if (sectors.filter((s) => s.attacks !== null).length < 5) throw new Error('fewer than 5 sectors could be read');
  return { total: total ? +total[1].replace(/ /g, '') : null, sectors };
}

/** The posts on a public Telegram channel page, oldest first. */
export function channelPosts(html) {
  const out = html.split(/data-post="/).slice(1).flatMap((part) => {
    const id = /^[\w/]+/.exec(part)?.[0], body = /js-message_text[^>]*>([\s\S]*?)<\/div>/.exec(part)?.[1], time = Date.parse(/<time[^>]*datetime="([^"]+)"/.exec(part)?.[1]);
    return id && body && time ? [{ url: `https://t.me/${id}`, time, text: text(body) }] : [];
  });
  if (!out.length) throw new Error('no posts could be read from the page');
  return out.sort((a, b) => a.time - b.time);
}

/** The morning report covers the whole day before; evening ones cover part of a day, so counts can't be compared. */
export const isMorningReport = (start) => /станом на 0?8[:.]00/i.test(clean(start));

const HOLDER = [['contested', /contested|gr[ae]y zone|disputed/i], ['RU', /russia/i], ['UA', /ukrain/i]];
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
export function day(s) {
  const a = /(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(20\d\d)/i.exec(s), b = /([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(20\d\d)/i.exec(s);
  const [d, m, y] = a ? [a[1], a[2], a[3]] : b ? [b[2], b[1], b[3]] : [];
  const i = m ? MONTHS.indexOf(m.toLowerCase()) : -1;
  return i < 0 ? null : `${y}-${String(i + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
}
const unesc = (s) => s.replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');

/** Town rows from the rendered Wikipedia page "Territorial control during the Russo-Ukrainian war". */
export function townRows(html) {
  const out = [];
  for (const [table] of html.matchAll(/<table[^>]*wikitable[\s\S]*?<\/table>/gi)) {
    const rows = [...table.matchAll(/<tr[\s\S]*?(?=<tr|<\/table>)/gi)].map(([r]) => [...r.matchAll(/<t[hd][^>]*>([\s\S]*?)(?=<t[hd][ >]|<\/tr>|$)/gi)].map((m) => m[1]));
    const strip = (c) => text((c || '').replace(/<sup[\s\S]*?<\/sup>/gi, '').replace(/<span[^>]*display:\s*none[^>]*>[\s\S]*?<\/span>/gi, '')).replace(/\s+/g, ' ').trim();
    const head = (rows[0] || []).map((c) => strip(c).toLowerCase());
    const iHeld = head.findIndex((h) => h.startsWith('held by')), iDate = head.findIndex((h) => h.startsWith('as of')), iName = head.findIndex((h) => h.startsWith('name'));
    if (iHeld < 0 || iDate < 0 || iName < 0) continue;
    for (const c of rows.slice(1)) {
      if (c.length !== head.length) continue; // merged cells: which column is which is not certain
      const held = strip(c[iHeld]), link = /<a [^>]*title="([^"]+)"/i.exec(c[iName]), asOf = day(strip(c[iDate]));
      const holder = HOLDER.find(([, re]) => re.test(held))?.[0];
      if (!holder || !asOf || !link || /page does not exist/.test(link[1])) continue;
      out.push({ name: strip(c[iName]), title: unesc(link[1]), holder, uncertain: /\?/.test(held), asOf });
    }
  }
  if (out.length < 100) throw new Error(`only ${out.length} towns could be read`);
  return out;
}

const LOSS = [['tank', 'Tanks'], ['APC', 'Armoured fighting vehicles'], ['field artillery', 'Artillery systems'], ['MRL', 'Rocket launchers'], ['anti-aircraft warfare', 'Air defence systems'], ['aircraft', 'Aircraft'], ['helicopter', 'Helicopters'], ['drone', 'Drones'], ['naval ship', 'Ships and boats'], ['submarines', 'Submarines']];
/** Running totals of Russian losses as Ukraine claims them, with the change over the last 7 and 30 days. */
export function losses(list, now) {
  const rows = list.filter((r) => /^20\d\d-\d\d-\d\d$/.test(r.date)).sort((a, b) => a.date.localeCompare(b.date));
  const last = rows.at(-1);
  if (!last) throw new Error('no dated records');
  if (now - Date.parse(last.date) > 7 * 864e5) throw new Error(`newest record is ${last.date}`);
  const back = (n) => { const d = new Date(Date.parse(last.date) - n * 864e5).toISOString().slice(0, 10); return rows.find((r) => r.date === d); };
  const num = (r, k) => (Number.isFinite(r?.[k]) ? r[k] : null);
  const diff = (k, n) => { const a = num(last, k), b = num(back(n), k); return a === null || b === null ? null : a - b; };
  return { asOf: last.date, items: LOSS.filter(([k]) => num(last, k) !== null).map(([k, label]) => ({ label, total: last[k], last7Days: diff(k, 7), last30Days: diff(k, 30) })) };
}

const PHOTO = [['Tanks', /^tanks?\b/i], ['Armoured fighting vehicles', /^armou?red fighting vehicles/i], ['Infantry fighting vehicles', /^infantry fighting vehicles/i], ['Armoured personnel carriers', /^armou?red personnel carriers/i], ['Self-propelled artillery', /^self-propelled artillery/i], ['Towed artillery', /^towed artillery/i], ['Rocket and missile artillery', /^rocket and missile artillery/i], ['Air defence missile systems', /^surface-to-air missile systems/i], ['Aircraft', /^aircraft/i], ['Helicopters', /^helicopters/i], ['Ships and boats', /^naval ships/i]];
/** Losses with a photo or video behind each one, for both sides. Returns null for a day that holds nothing usable. */
export function photoLosses(csv, date) {
  // Some names hold a line break inside their quotes.
  const rows = csv.replace(/"[^"]*"/g, (q) => q.replace(/\s+/g, ' ')).split('\n').map((l) => [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2]).trim()));
  const h = rows[0] || [], c = Object.fromEntries(['country', 'equipment_type', 'destroyed', 'abandoned', 'captured', 'damaged', 'type_total', 'Date'].map((k) => [k, h.indexOf(k)]));
  if (Object.values(c).some((i) => i < 0)) return null;
  const items = PHOTO.map(([label, re]) => {
    const side = (name) => { const r = rows.find((x) => x[c.country] === name && x[c.Date] === date && re.test(x[c.equipment_type])); return r ? Object.fromEntries([['total', 'type_total'], ['destroyed', 'destroyed'], ['damaged', 'damaged'], ['abandoned', 'abandoned'], ['captured', 'captured']].map(([k, f]) => [k, +r[c[f]] || 0])) : null; };
    return { label, RU: side('Russia'), UA: side('Ukraine') };
  }).filter((x) => x.RU || x.UA);
  return items.length >= 6 ? { asOf: date, items } : null;
}
