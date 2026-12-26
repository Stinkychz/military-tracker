// Turns each official source's reply into plain facts. No network here, so all of it can be tested offline.
// Every parser throws when the reply isn't what it expects: a changed page must look like a failure, never like "nothing happening".
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'" };
export const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
});
export const plain = (html) => decode(decode(html.replace(/<!\[CDATA\[|\]\]>/g, '')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export function rss(xml) {
  const items = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map(([x]) => {
    const get = (tag) => plain(x.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] || '');
    return { title: get('title'), link: get('link'), date: get('pubDate'), text: get('description') };
  });
  if (!items.length) throw new Error('no items in feed');
  return items;
}

const OVER = /\b(lifted|ended|terminated|rescinded|no longer|resum\w+|return\w*)\b/i;
/** 'ordered' | 'authorized' | null: whether the advisory says US staff or families were told, or allowed, to leave. */
export function staffDeparture(text) {
  let found = null;
  for (const s of text.replace(/\bU\.\s?S\./g, 'US').split(/(?<=[.!?])\s+/)) {
    if (OVER.test(s) || !/\b(employees|personnel|staff|family members)\b/i.test(s)) continue;
    if (/\border(ed|ing)\b.{0,220}\b(to (leave|depart)|departure)\b/i.test(s)) return 'ordered';
    if (/\bauthoriz(ed|ing)\b.{0,220}\b(to (leave|depart)|departure)\b/i.test(s)) found = 'authorized';
  }
  return found;
}
export function stateAdvisories(xml) {
  const out = {};
  for (const i of rss(xml)) {
    const m = i.title.match(/^(.*?)\s*[-–:]\s*Level\s*([1-4])/i);
    if (m) out[m[1].trim()] = { level: +m[2], departure: staffDeparture(i.text), date: i.date, url: i.link };
  }
  if (Object.keys(out).length < 100) throw new Error('fewer than 100 countries in the State Department feed');
  return out;
}

const UK = { avoid_all_travel_to_whole_country: 4, avoid_all_but_essential_travel_to_whole_country: 3, avoid_all_travel_to_parts: 2, avoid_all_but_essential_travel_to_parts: 1 };
export function ukIndex(j) {
  const list = j?.links?.children;
  if (!Array.isArray(list) || list.length < 100) throw new Error('unexpected GOV.UK index');
  return Object.fromEntries(list.map((c) => [c.details.country.name, { slug: c.details.country.slug, updated: c.public_updated_at }]));
}
export function ukCountry(j) {
  if (!j?.details) throw new Error('unexpected GOV.UK country page');
  const a = [].concat(j.details.alert_status || []);
  return { rank: Math.max(0, ...a.map((s) => UK[s] ?? 0)), updated: j.public_updated_at, change: plain(j.details.change_description || '') };
}

const MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const zulu = (d, mon, yy) => Date.UTC(2000 + +yy, MON.indexOf(mon), +d.slice(0, 2), +d.slice(2, 4), +d.slice(4, 6));
/** NGA's daily list of ship warnings in force. `now` is needed because the header sometimes leaves out the year. */
export function shipWarnings(text, now) {
  const t = text.replace(/\r/g, '');
  const h = t.match(/IN FORCE AS OF (\d{6})Z ([A-Z]{3})(?: (\d\d))?/);
  if (!h) throw new Error('no "in force as of" line');
  let asOf = zulu(h[1], h[2], h[3] ?? new Date(now).getUTCFullYear() % 100);
  if (!h[3] && asOf > now + 86400e3) asOf = zulu(h[1], h[2], (new Date(now).getUTCFullYear() - 1) % 100);
  if (!(now - asOf < 4 * 86400e3)) throw new Error(`list is out of date (${new Date(asOf).toISOString()})`);
  const heads = [...t.matchAll(/^(\d{6})Z ([A-Z]{3}) (\d\d)\s*\n\s*((?:NAVAREA (?:IV|XII)|HYDROLANT|HYDROPAC|HYDROARC) \d+\/\d\d)/gm)];
  if (!heads.length) throw new Error('no warnings found in list');
  return { asOf, warnings: heads.map((m, i) => {
    const body = t.slice(m.index, heads[i + 1]?.index).replace(/\s+/g, ' ').trim();
    const points = [...body.matchAll(/(\d\d)-(\d\d(?:\.\d+)?)([NS]) (\d{3})-(\d\d(?:\.\d+)?)([EW])/g)]
      .map((p) => [(+p[1] + p[2] / 60) * (p[3] === 'S' ? -1 : 1), (+p[4] + p[5] / 60) * (p[6] === 'W' ? -1 : 1)]);
    const kind = /ROCKET LAUNCH|SPACE DEBRIS|SPACE VEHICLE/.test(body) ? 'space'
      : /GUNNERY|MISSILE|LIVE[- ]FIR|\bFIRING|NAVAL EXERCISE|MILITARY EXERCISE|MILITARY OPERATIONS|BOMBING/.test(body) ? 'military'
      : /HAZARDOUS OPERATIONS/.test(body) ? 'hazard'
      : /\bMINES? (?:HAS BEEN |HAVE BEEN )?(?:REPORTED|SIGHTED)|\b(?:DRIFTING|FLOATING) MINES?\b/.test(body) ? 'mine' : 'other';
    return { id: m[4], issued: zulu(m[1], m[2], m[3]), kind, points, text: body };
  }) };
}

export function flightRestrictions(j) {
  if (!Array.isArray(j) || !j.length || !j[0].notam_id) throw new Error('unexpected FAA restriction list');
  return j.map((r) => {
    const m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(r.mod_date || '');
    return { id: r.notam_id, type: r.type, state: r.state, text: String(r.description || ''), day: m ? `${m[3]}-${m[1]}-${m[2]}` : null };
  });
}

/** FAA warnings about foreign airspace: { 'A0057/26': { url, words } }. words is the link and its text, to match countries. */
export function foreignAirspace(html, base) {
  const out = {};
  for (const [, href, label] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const m = decode(href).replace(/%20/g, ' ').match(/kicz[^/]*?[ _-](a\d{4})[ _-](\d\d)(?!\d)/i) || plain(label).match(/\b(a\d{4})\/(\d\d)\b/i);
    if (m) out[`${m[1].toUpperCase()}/${m[2]}`] = { url: new URL(decode(href), base).href, words: decodeURIComponent(`${href} ${plain(label)}`.replace(/%(?![0-9a-f]{2})/gi, '')).toLowerCase() };
  }
  if (Object.keys(out).length < 5) throw new Error('fewer than 5 notices on the FAA page');
  return out;
}
