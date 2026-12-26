// Reads the aircraft inventory tables that Wikipedia's air arm articles share.
const CITE = /\{\{(?:efn|refn|sfn|cn|citation needed|cite|ref|r|dubious|clarify|when|update inline|better source needed|unreliable source)\b[^{}]*(?:\{\{[^{}]*\}\}[^{}]*)*\}\}/gi;
export const strip = (s) => s
  .replace(CITE, '')
  .replace(/\[\[(?:File|Image|Datei):(?:[^\[\]]|\[\[[^\]]*\]\])*\]\]/gi, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
  .replace(/\[https?:\S+ ([^\]]*)\]/g, '$1').replace(/<sup>[\s\S]*?<\/sup>/gi, '').replace(/<hr\s*\/?>|-{4,}/gi, ' ¦ ').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/\{\{(?:nowrap|nobr|small|nobold|center|sort|sortname|flatlist|plainlist|ubl)\|(?:[^{}|]*\|)?([^{}|]*)\}\}/gi, '$1')
  .replace(/\{\{(?:nts|number table sorting|formatnum:?)\|?([\d,]+)[^{}]*\}\}/gi, '$1')
  .replace(/\{\{(?:flag|flagu|flagcountry)\|([^{}|]*)[^{}]*\}\}/gi, '$1').replace(/\{\{[^{}]*\}\}/g, '').replace(/\{\{[^{}]*\}\}/g, '').replace(/'{2,}/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&ndash;/g, '–').replace(/&amp;/g, '&').replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim();

/** The article titles a piece of wikitext links to. */
export const linksIn = (s) => [...s.matchAll(/\[\[(?!File:|Image:|Datei:|Category:)([^\]|#]+)/gi)].map((m) => m[1].trim().replace(/_/g, ' '));
/** Splits on a separator that is not inside [[ ]] or {{ }}. */
function split(s, sep) {
  const out = []; let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '[[' || two === '{{') { depth++; i++; } else if (two === ']]' || two === '}}') { depth--; i++; }
    else if (depth <= 0 && s.startsWith(sep, i)) { out.push(s.slice(from, i)); i += sep.length - 1; from = i + 1; }
  }
  return [...out, s.slice(from)];
}
function cells(line, mark) {
  const parts = split(line.slice(1), mark === '!' ? '!!' : '||').flatMap((p) => (mark === '!' ? split(p, '||') : [p]));
  return parts.map((raw) => {
    const bits = split(raw, '|');
    const attr = bits.length > 1 && /^\s*(?:[\w-]+\s*=|\{\{)/.test(bits[0]) ? bits.shift() : '';
    const span = (n) => Math.min(60, +(attr.match(new RegExp(n + '\\s*=\\s*[\'"]?\\s*(\\d+)', 'i'))?.[1] || 1));
    return { head: mark === '!', text: bits.join('|'), col: span('colspan'), row: span('rowspan') };
  });
}
function grid(block) {
  const rows = [[]];
  for (const line of block.split('\n').slice(1, -1)) {
    const l = line.trim();
    if (l.startsWith('|-')) rows.push([]);
    else if (l.startsWith('|+')) continue;
    else if (l[0] === '|' || l[0] === '!') rows.at(-1).push(...cells(l, l[0]));
    else if (rows.at(-1).length) rows.at(-1).at(-1).text += '\n' + l;
  }
  const out = [], held = [];
  for (const r of rows.filter((x) => x.length)) {
    const g = []; let c = 0;
    const fill = () => { while (held[c]?.left > 0) { held[c].left--; g[c] = { ...held[c].cell, carried: true }; c++; } };
    for (const x of r) { fill(); for (let k = 0; k < x.col; k++) { const cell = { head: x.head, text: strip(x.text).replace(MARK, '').replace(/\s+/g, ' ').trim(), year: Math.max(0, ...[...x.text.matchAll(MARK)].map((m) => +m[1])) || null, links: linksIn(x.text), wide: x.col }; g[c] = cell; held[c] = { left: x.row - 1, cell }; c++; } }
    fill(); out.push(g);
  }
  return out;
}
// Which year a reference dates from, so each count can say how old it is: its own date or year, or one in its title. Access dates don't count.
const MARK = /⟦(\d{4})⟧/g;
function refYear(body) {
  const b = body.replace(/\|\s*(?:access-?date|archive-?(?:date|url)|url)\s*=[^|}]*/gi, '');
  const y = (b.match(/\|\s*(?:date|year)\s*=[^|}]*/gi) || []).join(' ').match(/\b(?:19|20)\d\d\b/g) || b.match(/\b(?:19|20)\d\d\b/g);
  return y ? Math.max(...y.map(Number)) : null;
}
function markRefs(text) {
  const named = {}, nameOf = (a) => a.match(/name\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+))/i)?.slice(1).find(Boolean)?.trim();
  const yearIn = (n) => +(n?.match(/\b(20\d\d)\b/)?.[1] || 0) || null;
  const BODY = /<ref\b([^>/]*(?:\/(?!>)[^>/]*)*)>([\s\S]*?)<\/ref>/gi, SELF = /<ref\b([^>]*?)\/>/gi;
  for (const m of text.replace(SELF, '').matchAll(BODY)) { const n = nameOf(m[1]); if (n) named[n] = refYear(m[2]); }
  const mark = (y) => (y ? `⟦${y}⟧` : '');
  return text.replace(SELF, (_, a) => mark(named[nameOf(a)] ?? yearIn(nameOf(a)))).replace(BODY, (_, a, b) => mark(refYear(b) ?? yearIn(nameOf(a))))
    .replace(/\{\{sfn\w*\|([^{}]*)\}\}/gi, (_, a) => mark(+(a.match(/\|\s*(20\d\d)[a-z]?\b/)?.[1] || 0)));
}
/** Every wikitable with the headings it sits under, as a grid of cells with spans filled in. */
export function sections(wikitext) {
  const text = markRefs(wikitext.replace(/<!--[\s\S]*?-->/g, ''))
    .replace(/\{\{\s*avilisthead\s*\|\s*([\w-]*)[^}]*\}\}/gi, (_, kind) => (kind === 'mil-current' ? '{|\n|-\n! Type !! Origin !! Class !! Role !! Introduced !! In service !! Total !! Notes' : '{|\n|-'));
  const out = [], path = [];
  for (const m of text.matchAll(/^(={2,6})\s*(.*?)\s*\1\s*$|^[ :]*\{\|[\s\S]*?^\s*\|\}/gm)) {
    if (m[1]) { const d = m[1].length - 2; path.length = Math.min(path.length, d); path[d] = strip(m[2]); } else out.push({ path: [...path].filter(Boolean), grid: grid(m[0].trim()) });
  }
  return out;
}
export const tables = (wikitext) => sections(wikitext).map((s) => s.grid);

/** A cell split by a rule lists one count per variant; they are added up. */
export function count(s) {
  const parts = s.split('¦').map(one);
  return parts.every((x) => x === null) ? null : parts.reduce((a, b) => a + (b || 0), 0);
}
/** "1,204", "36 (+4)", "~20" give a number; "unknown", "", "4 on order", ranges and years of service give null. */
function one(s) {
  const t = s.replace(/^[\s|]+/, '').replace(/(\d)[,\s](\d{3})(?!\d)/g, '$1$2').trim();
  if (/^\D{0,3}\d+\s*(?:x\s*)?(?:on order|ordered|planned|stored|in storage|retired)/i.test(t) || /^\d+\s*\/\s*\d/.test(t) || /^(?:19|20)\d\d\s*[-–]/.test(t)) return null;
  const m = t.match(/^(?:approx\w*\.?|about|over|around|estimated|est\.?|at least|>|<)?[~≈c.+\s]{0,3}(\d{1,5})(?!\d|[a-z.])/i);
  const n = m ? +m[1] : null;
  return n >= 1900 && n <= 2100 ? null : n;
}
const GONE = /\b(?:former|formerly|retired|histor\w*|past|previous|future|planned|proposed|obsolete|withdrawn|cancelled|world war|museum|losses|accidents|on order|aircraft procurement|captured)\b/i;
const NOT_AIRCRAFT = /missile|armament|munition|\bbombs?\b|weapon|radars?\b|air[- ]defen[cs]e (?:system|artillery|equipment)|anti-aircraft|surface-to-air|\bSAMs?\b|artillery|vehicle|\bships?\b|vessel|boats?\b|small arms|firearms|\btanks?\b|rifle|pistol|mortar|rocket|torped|ordnance|\bguns?\b|\brank|satellite|space (?:system|asset)|\bpods?\b|targeting|loitering|kamikaze|simulator|parachute|engines?$|ground (?:force|equipment)|decoy|balloon|aerostat/i;
const AIR = /(?<!anti[- ]?)aircraft|aviation|helicopter|\bair (?:force|wing|arm|fleet)\b|aeroplane|rotorcraft/i;
const UAV = /\buavs?\b|\bucavs?\b|unmanned|uncrewed|drones?\b|remotely|\buas\b|quadcopter/i;
const COUNT = [/^(?:number |no\.? |quantity |total )?in (?:active )?(?:service|inventory|use)\b/, /^(?:active|operational|in operation)$/, /^inventory\b/, /^(?:quantity|number|numbers|no\.?|total|units|amount|#|qty\.?)$/, /^(?:quantity|number|total)\b/];
/**
 * Rows of { section, group, type, role, variant, count, note } from tables of aircraft now in use.
 * `only` limits it to headings that match, for articles that list a whole army's equipment.
 * `since` is for articles that file aircraft still flying under a heading such as "Previous": the heading is ignored and only rows with a reference from that year or later count.
 */
export function fleetRows(wikitext, only = null, skip = null, since = 0) {
  const out = [];
  for (const { path, grid: g } of sections(wikitext)) {
    const where = path.join(' / ');
    if ((!since && path.some((p) => GONE.test(p) && !/current/i.test(p))) || path.some((p) => NOT_AIRCRAFT.test(p) && !AIR.test(p))) continue;
    if ((only && !only.test(where)) || skip?.test(where)) continue;
    const h = g.findIndex((r) => new Set(r.map((c) => c?.text)).size > 2 && r.some((c) => c && COUNT.some((re) => re.test(c.text.toLowerCase()))));
    if (h < 0) continue;
    const names = g[h].map((c) => c?.text.toLowerCase() || '');
    const col = (re) => names.findIndex((n) => re.test(n));
    const n = COUNT.map(col).find((i) => i >= 0);
    const at = { type: [/^aircraft|^helicopter/, /^(?:name|model|system|designation|equipment)/, /^type|^uav|^vehicle/].map(col).find((i) => i >= 0) ?? -1, role: col(/role|mission|function/), variant: col(/variant|version/), note: col(/note|comment|remark|detail/), control: col(/^control/), other: col(/designation/) };
    if (at.role < 0) at.role = col(/^type/);
    if (at.type < 0 || at.type === n) continue;
    if (/^(?:weapon|missile|ship|vessel|vehicle|class|caliber)/.test(names[0])) continue;
    let group = '';
    for (const r of g.slice(h + 1)) {
      const texts = new Set(r.filter(Boolean).map((c) => c.text));
      if (r[0] && !r[0].carried && (r[0].wide >= names.length - 1 || (r.length === 1 && names.length > 2) || (texts.size === 1 && r[0].head))) { group = r[0].text; continue; }
      const v = (i) => (i >= 0 && r[i] ? r[i].text.replace(/\s*¦\s*/g, ' / ') : '');
      if (names[at.type + 1] === names[at.type] && !r[at.type]?.text && r[at.type + 1]) r[at.type] = r[at.type + 1]; // picture first
      let type = v(at.type).replace(/^\|\s*/, '');
      if (type && !/[a-z\d]/i.test(type)) type = v(at.other);
      const role = at.role === at.type ? '' : v(at.role);
      if (type && v(n) === type) { group = type; continue; } // a heading row without a colspan that covers the table
      if (!/[a-z\d]/i.test(type) || r[at.type].text.toLowerCase() === names[at.type] || /^total/i.test(type)) continue;
      if (GONE.test(group) || (NOT_AIRCRAFT.test(group) && !AIR.test(group)) || NOT_AIRCRAFT.test(role) && !/attack|patrol|fighter|warning|transport|reconn/i.test(role)) continue;
      if (since && !(r[n]?.year >= since)) continue;
      // A count that spans several variant rows belongs to them together, so it is counted once.
      const shared = !!r[n]?.carried;
      out.push({ section: where, group, type, links: r[at.type].links, role, variant: v(at.variant) === type ? '' : v(at.variant), uncrewed: /^un/i.test(v(at.control)) || UAV.test(`${group} ${role}`) || path.some((p) => UAV.test(p) && !/\band\b/i.test(p)), shared, count: shared ? null : count(r[n]?.text || ''), year: r[n]?.year || null, raw: v(n).slice(0, 60), note: v(at.note).slice(0, 200) });
    }
  }
  return out;
}
