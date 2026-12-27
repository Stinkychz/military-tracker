// Reads ships out of Wikipedia's fleet tables and bullet lists. Every rule here answers something a real page does.

// Links are kept as <title␟text> between control characters, so a ship's own article can be matched to other lists.
const L = '\u0001', M = '\u0002', R = '\u0003';
const link = (title, text) => L + title.trim() + M + text.trim() + R;
// {{INS|Vikrant|R11}} and the like: a ship prefix used as a template name.
const isPrefix = (s) => /^(?:[A-ZÉ]{2,6}|HSwMS|HNoMS|NoCGV|USCGC|HMPNGS)$/.test(s) && !/^(?:IPA|IPAC|IMO|MMSI|ISBN|ISSN|OCLC|DANFS|NVR|GRT|DWT|GT|LOA|CN|FN|US|UK|USD|DOI|LCCN|SMS)$/.test(s);
const NATION_WORD = /^(?!His|Her)[A-Z][a-zé]+(?:-[A-Z][a-z]+)?(?: [A-Z][a-z]+)? [a-z -]+$/; // "French aircraft carrier"

function template(body) {
  const parts = body.split('|').map((s) => s.trim());
  const n = parts[0].toLowerCase(), named = {}, a = [];
  for (const p of parts.slice(1)) { const m = p.match(/^([a-z_ -]+\d*)\s*=\s*([\s\S]*)$/i); if (m) named[m[1].toLowerCase()] = m[2]; else a.push(p); }
  if (n === 'ship' && a[1]) { const title = [a[0], a[1]].filter(Boolean).join(' '); return link(title + (a[2] ? ` (${a[2]})` : ''), NATION_WORD.test(a[0]) ? a[1] : title); }
  if (isPrefix(parts[0]) && a[0]) return link(`${parts[0]} ${a[0]}${a[1] ? ` (${a[1]})` : ''}`, a[2] === '1' && a[1] ? a[1] : parts[0] === 'GS' ? a[0] : `${parts[0]} ${a[0]}`);
  if (/^(sclass-?2?|sclass2-|scls2?|warship class)$/.test(n)) return link(`${a[0]}-class ${a[1] || ''}`, `${a[0]}-class ${a[1] || ''}`);
  if (/^(ubl|unbulleted list|plainlist|flatlist|hlist|bulleted list|br separated entries|bulletlist)$/.test(n)) return '\n' + a.concat(Object.keys(named).filter((k) => /^\d+$/.test(k)).map((k) => named[k])).join('\n') + '\n';
  if (/^(nowrap|nobr|small|smaller|big|center|centre|nobold|resize|font|abbr|tooltip|nihongo2?|ill|interlanguage link|lang-?\w*|langx|transl|transliteration|em|strong|title|avoid wrap)$/.test(n)) {
    if (/^(lang|langx|transl|transliteration)$/.test(n)) return a[1] || '';
    if (/^(ill|interlanguage link)$/.test(n)) return link(a[0] || '', named.lt || a[0] || '');
    if (n === 'resize' || n === 'font') return a.at(-1) || named.text || '';
    return a[0] || '';
  }
  if (/^(dts|start date|date|dts2|start date and age|date table sorting)$/.test(n)) return a.filter((x) => /\d|[a-z]{3}/i.test(x)).join('-');
  if (n === 'sort' || n === 'sortname') return a[1] || a[0] || '';
  if (n === 'align' || n === 'color' || n === 'font color') return a.at(-1) || '';
  if (n === 'circa' || n === 'c.') return 'c. ' + (a[0] || '');
  if (n === '·' || n === 'br' || n === 'break' || n === 'clear') return '\n';
  if (n === 'ndash' || n === 'snd' || n === 'spnd') return ' – ';
  if (n === '!') return '|';
  return ''; // flags, references, measurements, footnotes
}
/** Resolves templates and links, and turns line breaks into new lines. */
export function clean(s) {
  s = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '').replace(/<(gallery|math|timeline)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\s*\/?\s*[bh]r[^>]*>/gi, '\n').replace(/<\/?(li|p|div)[^>]*>/gi, '\n').replace(/<span[^>]*display:\s*none[^>]*>[^<]*<\/span>/gi, '').replace(/<[^<>]*>/g, '').replace(/&nbsp;|&thinsp;|&#160;/g, ' ').replace(/&ndash;/g, '–').replace(/&amp;/g, '&');
  s = s.replace(/\[\[(?:File|Image):(?:[^\[\]]|\[\[[^\]]*\]\])*\]\]/gi, '').replace(/\[\[([^\]|]*)\|?([^\]]*)\]\]/g, (_, t, x) => (/^:?(category|file|image):/i.test(t) ? '' : link(t.replace(/^:/, '').replace(/#.*/, ''), x || t)));
  for (let i = 0; i < 12 && s.includes('{{'); i++) { const b = s; s = s.replace(/\{\{([^{}]*)\}\}/g, (_, x) => template(x)); if (b === s) break; }
  return s.replace(/\{\{[\s\S]*?(\}\}|$)/g, '').replace(/\[https?:\S+ ?([^\]]*)\]/g, '$1').replace(/'{2,}/g, '').replace(/[ \t]+/g, ' ');
}
/** Two links with only a space between them are two ships. */
const apart = (s) => s.replace(new RegExp(`${R}\\s*${L}`, 'g'), `${R}\n${L}`);
export const plain = (s) => s.replace(new RegExp(`${L}[^${M}]*${M}([^${R}]*)${R}`, 'g'), '$1').replace(/[\u0001-\u0003]/g, '').replace(/\s+/g, ' ').trim();
const firstLink = (s) => { const m = s.match(new RegExp(`${L}([^${M}]*)${M}([^${R}]*)${R}`)); return m ? { title: m[1], text: m[2] } : null; };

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
  const parts = split(line.slice(1), '||').flatMap((p) => (mark === '!' ? split(p, '!!') : [p]));
  return parts.map((raw) => {
    const bits = split(raw, '|');
    const attr = bits.length > 1 && /^[^\[{]*[\w-]+\s*=/.test(bits[0]) ? bits.shift() : '';
    const span = (n) => Math.min(80, +(attr.match(new RegExp(n + '\\s*=\\s*["\']?\\s*(\\d+)', 'i'))?.[1] || 1));
    return { head: mark === '!', text: bits.join('|'), col: span('colspan'), row: span('rowspan') };
  });
}
/** One table as a grid of cleaned cells with spans filled in. A cell carried down from a row above has `carried`. */
export function grid(block) {
  const rows = [[]]; let depth = 0;
  for (const line of block.split('\n').slice(1)) {
    const l = line.trim();
    const cur = rows.at(-1);
    if (depth > 0 || (/^\{\|/.test(l) && !/^\{\|\|/.test(l))) { depth += /^\{\|/.test(l) ? 1 : /^\|\}(?!\})/.test(l) ? -1 : 0; continue; } // a table inside a cell
    if (/^\|\}(?!\})/.test(l)) break;
    if (l.startsWith('|-')) rows.push([]);
    else if (l.startsWith('|+')) continue;
    else if ((l[0] === '|' && l[1] !== '}') || l[0] === '!') cur.push(...cells(l, l[0]));
    else if (cur.length) {
      const c = cur.at(-1), more = split(line, '||'); // cells can go on after a list
      c.text += '\n' + more[0]; for (const x of more.slice(1)) cur.push(...cells('|' + x, '|'));
    }
  }
  const out = [], held = [];
  for (const r of rows.filter((x) => x.length)) {
    const g = []; let c = 0;
    const fill = () => { while (held[c]?.left > 0) { held[c].left--; g[c] = { ...held[c].cell, carried: true }; c++; } };
    for (const x of r) { fill(); const text = clean(x.text); for (let k = 0; k < x.col; k++) { const cell = { head: x.head, text, wide: x.col }; g[c] = cell; held[c] = { left: x.row - 1, cell }; c++; } }
    fill(); out.push(g);
  }
  return out;
}
/** The page as a run of tables and bullet lists, each with the headings above it. */
export function blocks(text) {
  text = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  const out = [], trail = []; let table = null, depth = 0, list = null, nation = ''; // ";{{navy|BAN}}" above a table: these are Bangladesh's
  for (const line of text.split('\n')) {
    const l = line.trim();
    if (table) { table.push(line); if (/^[:*]*\{\|/.test(l)) depth++; if (/^\|\}(?!\})/.test(l) && --depth === 0) { out.push({ trail: trail.filter(Boolean), table: table.join('\n'), nation }); table = null; } continue; }
    const h = l.match(/^(=+)\s*(.*?)\s*=+$/);
    if (h) { nation = ''; trail.length = h[1].length; trail[h[1].length - 1] = plain(clean(h[2])); trail.fill('', 0, 0); list = null; continue; }
    const flag = l.match(/^;\s*\{\{navy\|([^|}]+)/i); if (flag) { nation = flag[1].trim(); continue; }
    if (/^[:*]*\{\|/.test(l)) { table = [line]; depth = 1; list = null; continue; }
    if (/^[*#]/.test(l)) { if (!list) out.push((list = { trail: trail.filter(Boolean), items: [] })); list.items.push({ depth: l.match(/^[*#:]+/)[0].length, text: clean(l.replace(/^[*#:]+/, '')) }); }
    else if (l) list = null;
  }
  return out;
}

const SKIP = /\b(future|planned|procurement|under construction|on order|ordered|former|decommission\w*|retired|histor\w*|past|preserved|heritage|aircraft(?! carrier)|aviation|helicopters?|aeronautic\w*|air (?:arm|wing|force|assets)|missiles?(?! (?:boat|corvette|craft|frigate|destroyer|ship|vessel|patrol|gunboat|cruiser|range))|weapon\w*|small arms|radars?|unmanned aerial.*|uavs?|drones?|vehicles|artillery(?! (?:corvette|ship|boat))|proposed|cancelled|projects|modernis\w*|moderniz\w*|museum|sunk|lost|losses|infantry|marines?(?! (?:unit|police|gendarmerie|corps landing))|army|special forces|gallery|see also|references|notes|external links|ranks?|bases|commanders|armou?r\w*|land(?! ?craft)|fleet totals|world war|cold war|operations|training(?! (?:ship|vessel|boat|role))|personnel|insignia|firearms?|circa|1[89]\d\ds?|incidents)\b/i;
const NOW = /\b(current|active|present|vessels?|ships?|boats?|craft)\b/i;
const THEN = /\b(planned|under construction|on order|ordered|former|decommission\w*|retired|histor\w*|past|preserved|heritage|proposed|cancelled|sunk|lost|losses|museum|circa|world war|cold war|1[89]\d\ds?|procurement|operations|land|incidents|see also|unmanned aerial.*)\b/i;
export const skipped = (x, t = x.replace(/\([^)]*\)|\+.*$|\bsince \d{4}/g, '')) => SKIP.test(t) && !(NOW.test(t) && !THEN.test(t) && !/^(?!.*\bcurrent\b).*\bfuture\b/i.test(t));
const SUB = /submarine|\bssn\b|\bssbn\b|\bssk\b|\bu-boot|midget sub|submersible/i;
const NOT_SUB = /anti-?submarine|submarine[ -](rescue|tender|support|chaser|hunter)|deep[- ]submergence|submarine and|and submarine/i;
export const isSub = (s) => SUB.test(s) && !NOT_SUB.test(s);
const GONE = /\b(decommissioned|retired|sunk|scrapped|stricken|destroyed|lost|wrecked|written off|sold|museum|broken up|foundered|laid up for disposal|under construction|on order|ordered|planned|fitting[- ]out|(?<!refit )sea trials?|launched|building|laid down|transferred to|out of service|no longer|expended|hulk(?:ed)?|cancelled)\b/i;
const SOON = /\b(to be|will be|planned|expected|scheduled|due|before|until|being|replac|plans?|was to)\b|\breplac/i;
/** True when a note says the ship is gone or not in service yet, and not that this may happen later or happened to another ship. */
export function gone(note) { const n = plain(note); if (n.length > 160) return /^(decommissioned|retired|sunk|scrapped|destroyed)\b/i.test(n); const m = n.match(GONE); return !!m && !SOON.test(n.slice(Math.max(0, m.index - 60), m.index)) && !/\b(sister|replac\w*|ex-|formerly|from|class)\b/i.test(n.slice(0, m.index)); }

const num = (s) => { const t = plain(s).replace(/(\d),(\d{3})/g, '$1$2'); if (/^\D{0,3}\d+\s*(?:on order|ordered|planned|under)/i.test(t)) return null; const m = t.match(/^(?:at least |about |approx\S* |up to )?[~≈c.+×x\s]{0,4}(\d{1,4})(?:\+|\b)(?!\s*(?:–|-)|\s?(?:t|tons?|m|ft)\b)/i); return m && !(m[1] >= 1900 && m[1] <= 2100) ? +m[1] : null; };
const HULL = /^(?:[A-ZÅÄÖČŠĐÉ]{0,5}[- .]?\d{1,5}[A-Z]{0,2}|[A-Z]{1,5}[- ][A-Z]?\d{1,4}(?:[-/]\d+)?|№ ?\d+)$/;
const CLASSY = /(?:^|\W)class\b|^type \d|^project \d|patrol (boat|craft|vessel)s?$|^\d+ ?(m|ft|tons?|tonnes?)\b/i;
const BAD_NAME = /^(?:[-–—?.\s\d]*|n\/?a|tb[acd].*|unknown.*|unnamed.*|various.*|none.*|total.*|yes|no|active|in service.*|ships?|boats?|vessels?|names?|class|and|note.*|see .*|image|unnamed|(?:\d+ )?(?:units?|boats?|ships?|vessels?|hulls?|craft))$/i;
const digits = (s) => (s.match(/\d/g) || []).length;

/** Splits a cell that names one or more ships into {name, hull, article}. */
export function shipsIn(cell) {
  const out = [];
  const bits = apart(cell).split('\n').flatMap((x) => { const n = (x.match(new RegExp(R, 'g')) || []).length; return n > 1 || (/[,;•·]/.test(x) && x.split(/[,;•·]/).length > 2) ? splitOutside(x) : [x]; });
  for (let b of bits) {
    b = b.replace(/^[\s*#:•·–-]+/, ''); const ln = firstLink(b); let t = plain(b);
    if (!t) continue;
    t = t.replace(/^[^\p{Script=Latin}\d]+[／/]\s*(?=\p{Script=Latin})/u, ''); // "南昌／Nanchang"
    let hull = '';
    t = t.replace(/\(([^()]*)\)/g, (_, x) => { const h = x.trim().replace(/^(?:hull |pennant |no\.? ?|№ ?|#)/i, ''); if (!hull && HULL.test(h.split(/[,;/ ] ?/)[0]) && !/^(19|20)\d\d$/.test(h)) hull = h.split(/[,;/] ?/)[0]; return ' '; }).replace(/\([^)]*$/, '');
    t = t.replace(/^\d+[.)]\s+/, '').replace(/\s+/g, ' ').trim();
    let m;
    if ((m = t.match(/^([A-Z]{1,4}[- ]?\d{1,5}[A-Z]?|\d{2,4})\s*[-–:.]?\s+(?=[^\d\W])(.+)$/u)) && !/^(?:type|class|m\b|t\b)/i.test(m[2])) { hull ||= m[1]; t = m[2]; }
    else if ((m = t.match(/^(.+?)\s*[-–:,]?\s+((?:[A-Z]{1,4}[- ]?)\d{1,5}[A-Z]?)$/)) && m[1].length > 2) { hull ||= m[2]; t = m[1]; }
    t = t.replace(/\s+[-–:]\s.*$/, '').replace(/[\s,;:*†‡^.-]+$/, '').trim();
    if (!t && hull) t = hull;
    if (BAD_NAME.test(t) && !(hull && HULL.test(t) && digits(t))) { if (!HULL.test(t) || !digits(t) || t.length < 2 || BAD_NAME.test(t)) continue; }
    if (t.length > 48 || t.split(' ').length > 7) continue;
    const art = ln && plain(ln.text) && t.includes(plain(ln.text).replace(/\s*\(.*/, '').slice(0, 6)) ? ln.title : '';
    if (!hull) { const h = art.match(/ \(([^()]+)\)$/)?.[1] || ''; if (HULL.test(h) && !/^(?:1[5-9]|20)\d\d$/.test(h)) hull = h; } // "USCGC Elm (WLB-204)"
    out.push({ name: t, hull, article: art, at: b });
  }
  return out;
}
function splitOutside(s) { // commas, semicolons and dots that are not in brackets or links
  const out = []; let d = 0, f = 0;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '(' || c === L) d++; else if (c === ')' || c === R) d--; else if (d <= 0 && /[,;•·]/.test(c)) { out.push(s.slice(f, i)); f = i + 1; } }
  return [...out, s.slice(f)];
}
const COL = {
  cls: /^(?:ship |boat |type ?\/ ?)?class\b|^class|^model|^series/, ship: /^(?:active )?(?:ship|boat|vessel|craft|cutter)s?(?: ?names?)?$|^names?\b|^(?:ship|vessel|boat)'?s? ?(?:names?|\/)|^list of ships|^individual (?:ships|boats)|^boats?\/ships?|^ships? in class|^name\/|^number\/name|^vessel/,
  hull: /pennant|hull|^no\.?$|^number$|^pn$|^#$|serial number|^numbers?$|^№|^side n/, type: /^(?:vessel |ship )?type|^role|classification/, comm: /comm|entered service|year|in service since|introduced/, port: /home ?port|^base|berth|^fleet|home base/,
  n: /in service|quantity|^qty|^in use|number in|^active$|^units$|^no\. of|^total|number of|inventory$/, note: /note|comment|remark|status|detail|fate/, origin: /^origin|country/,
};
const NAVAL = /nav(?:y|al)|watercraft|combatants|coast ?guard|marine|maritime|ships?\b|vessel|boat|fleet|afloat/i;
/** Ships and class counts from one article. `naval` is for articles about a whole armed force. */
export function readFleet(text, { bullets = false, only = null, not = null, naval = false } = {}) {
  const units = [], counts = [], heads = [];
  for (const b of blocks(text)) {
    const above = b.trail.join(' > ');
    if (b.trail.some((x) => skipped(x)) || /^(?:structure|organi[sz]ation)(?!.*\bfleet)/i.test(b.trail.at(-1) || '') || (only && !only.test(above)) || (not && not.test(above)) || (naval && !only && !NAVAL.test(above))) { heads.push(['skipped', above]); continue; }
    const sect = b.trail.at(-1) || '';
    if (b.items) for (const it of b.items) { const u = laidUp(it.text); if (u) units.push({ ...u, group: sect }); }
    if (b.items) { if (bullets && /fleet|ship|vessel|boat|craft|tender|icebreaker|barque|equipment|patrol|inventory|frigate|corvette|cutter|auxiliar|support|tug|naval|navy|landing|mine/i.test(above)) bulletShips(b, sect, units, counts); continue; }
    const g = grid(b.table);
    const score = (r) => { const t = r.map((c) => plain(c?.text || '').toLowerCase()); return Object.entries(COL).filter(([k, re]) => k !== 'origin' && t.some((x) => re.test(x) && x.length < 40)).length; };
    let h = -1, best = 1; for (let i = 0; i < Math.min(6, g.length); i++) { const s = new Set(g[i].map((c) => c?.text)).size > 1 ? score(g[i]) : 0; if (s > best) { best = s; h = i; } }
    if (h < 0) {
      // A fact sheet about one class: "Ships | Manta Ray (PT20), Eagle Ray (PT30)"
      const row = g.find((r) => /^(?:ships?|vessels?|boats?|names?)$/i.test(plain(r[0]?.text || '')) && r[1]);
      if (row && !isSub(sect)) for (const s of shipsIn(row[1].text)) units.push({ cls: sect.replace(/\s*\(.*$/, ''), type: '', group: sect, port: '', portLink: '', name: s.name, hull: s.hull, article: s.article, comm: '', note: '' });
      heads.push([row ? 'fact sheet' : 'no header', above]); continue;
    }
    let band = g.slice(0, h).map((r) => plain(r[0]?.text || '')).join(' '), at = null;
    const readHead = (r) => {
      const names = r.map((c) => plain(c?.text || '').toLowerCase());
      if (!names.some((x) => COL.ship.test(x))) names.forEach((x, i) => { if (/^units?$/.test(x) && /[^\W\d]{3}/u.test(g.slice(h + 1).map((q) => plain(q[i]?.text || '')).join(' '))) names[i] = 'ship'; });
      if (names.some((x) => /planned comm|estimated comm|on order|quantity ordered|projected|decommission|date retired|expected|acquired from|under construction|caliber|^range$|cartridge|^fate$|planned units|financed/.test(x) && x.length < 40)) return null;
      const a = {}; for (const [k, re] of Object.entries(COL)) a[k] = names.findIndex((x, i) => re.test(x) && x.length < 40 && !Object.values(a).includes(i));
      // "# | Pennant number | Name": the first column only counts the rows.
      if (a.hull >= 0 && /^(?:#|no\.?|№)$/.test(names[a.hull])) { const real = names.findIndex((x, i) => /pennant|hull/.test(x) && x.length < 40 && i !== a.hull); if (real >= 0) a.hull = real; }
      const col = (i) => g.slice(h + 1).filter((q) => !(q[0]?.wide > 2)).map((q) => plain(q[i]?.text || '')).filter(Boolean);
      const mostly = (i, re) => { const c = col(i); return c.length > 0 && c.filter((x) => re.test(x)).length > c.length / 2; };
      if (a.n >= 0 && mostly(a.n, /^(?:c\. ?|\w+ )?(?:19|20)\d\d/)) { if (a.comm < 0) a.comm = a.n; a.n = names.findIndex((x, i) => i !== a.n && /quantity|^number|^no\.?$|^units?$/.test(x)); if (a.n === a.hull) a.hull = -1; } // "In service: 2004"
      if (a.n < 0 && a.ship < 0 && a.hull >= 0 && mostly(a.hull, /^\d{1,2}(?: (?:in|ordered|active)\b.*)?$/)) { a.n = a.hull; a.hull = -1; } // "Number: 3" is how many
      if (a.ship < 0 && a.cls < 0) a.cls = names.findIndex((x, i) => ![a.type, a.n, a.comm, a.note].includes(i) && x && !/image|photo|picture|origin|country/.test(x));
      if (a.ship < 0 && a.cls < 0) a.cls = a.type;
      // "Name" beside a count is a class; "Name" beside a hull number is a ship.
      if (a.cls < 0 && a.ship >= 0 && a.n >= 0 && a.hull < 0 && !/since/.test(names[a.n]) && names[a.ship] !== 'ships') { a.cls = a.ship; a.ship = -1; }
      if (a.ship < 0 && a.cls >= 0 && a.n >= 0 && a.hull >= 0) a.numbered = true;
      return a;
    };
    at = readHead(g[h]);
    heads.push([at ? 'read' : 'other table', above, g[h].map((c) => plain(c?.text || '')).join(' | ')]);
    let lastKey = '';
    for (const r of g.slice(h + 1)) {
      const txt = r.map((c) => c?.text ?? ''), uniq = new Set(txt.filter((x) => plain(x)));
      if (uniq.size <= 1 && (r[0]?.wide > 2 || r.length <= 2)) { band = plain(txt[0] || ''); continue; }
      if (r.filter((c) => c?.head && !c.carried).length > 2 && score(r) >= 2) { at = readHead(r); continue; }
      if (!at || skipped(band)) continue;
      const v = (k) => (at[k] >= 0 ? txt[at[k]] ?? '' : '');
      const cls = plain(v('cls').split('\n').find((x) => plain(x)) || '').replace(/^[-–—|/\s]+/, '').replace(/\s*\((?:\d+|[^)]*\d{4})\)$/, ''), type = plain(v('type').split('\n').filter((x) => plain(x)).slice(0, 2).join(' '));
      const what = [cls, type, sect, band].join(' ~ '), note = v('note');
      if (isSub([cls, type].join(' ')) || (isSub(sect + ' ' + band) && !NOT_SUB.test(what) && !/surface|and /i.test(sect + band))) continue;
      if (/helicopter|aircraft(?! carrier)|uav|(?<!guided[- ])missile$|torpedo$/i.test(type) && !/ship|vessel|dock|carrier|craft|boat/i.test(type)) continue;
      // China's list links to the class's own article instead of naming the ships.
      const goto = at.ship >= 0 && /^list of\b/i.test(plain(v('ship'))) ? firstLink(v('ship'))?.title : '';
      const base = { cls, type, group: /^(?:active|in service|in commission|current|commissioned|reserve|inactive)\b/i.test(band) ? `${sect} (${band})` : band && band.length < 80 ? band : sect, port: plain(v('port').split('\n')[0] || ''), portLink: firstLink(v('port'))?.title || '' };
      let ships = goto ? [] : at.ship >= 0 && !(r[at.ship]?.carried && lastKey === txt[at.ship] && !plain(v('hull'))) ? shipsIn(v('ship')) : [];
      const hulls = at.hull >= 0 ? v('hull').split(/\n|, ?|;/).map((x) => plain(x).replace(/\(.*?\)/g, '').trim()).filter(Boolean) : [];
      if (!ships.length && at.ship < 0 && hulls.length > 0 && at.cls >= 0) ships = hulls.filter((x) => HULL.test(x) && x.length > 1 && !/^(19|20)\d\d$/.test(x)).map((x) => ({ name: x, hull: x, article: '', at: '' }));
      if (ships.length === 1 && CLASSY.test(ships[0].name) && at.n >= 0 && !hulls.length) ships = [];
      const comms = v('comm').split('\n').map(plain).filter(Boolean);
      let n = at.n >= 0 && !r[at.n]?.carried ? num(v('n')) : null;
      if (n === null && at.n < 0 && !ships.length && /^\d{1,3}$/.test(plain(v('ship')))) n = +plain(v('ship')); // the "Vessels" column holds a number
      // One hull under an old and a new name, "Baoding, now Haijing 1108", with a status that says the navy gave it away.
      const left = /^(?:transferred to|decommissioned|retired|sunk|scrapped)\b/i.test(plain(note)) && hulls.length <= 2;
      const kept = left ? [] : ships.filter((s) => !gone(plain(s.at).replace(s.name, '')) && !(ships.length === 1 && gone(note)));
      kept.forEach((s) => {
        const i = ships.indexOf(s);
        units.push({ ...base, ...(b.nation ? { nation: b.nation } : {}), name: s.name, hull: s.hull || (hulls.length === ships.length ? hulls[i] : ''), article: s.article, comm: comms.length === ships.length ? comms[i] : comms.length === 1 ? comms[0] : '' , note: ships.length === 1 ? plain(note).slice(0, 200) : '' });
      });
      if (!ships.length && n && (cls || type) && !gone(note)) counts.push({ ...base, count: n, ...(goto ? { goto } : {}) });
      else if (ships.length && n && n > ships.length && !r[at.ship]?.carried && !(at.hull >= 0) && ships.length > 1) counts.push({ ...base, count: n - kept.length, unnamed: true });
      if (at.ship >= 0) lastKey = txt[at.ship];
    }
  }
  // Bullets are a poorer record, so they count only where the tables say next to nothing.
  const tabled = units.filter((u) => !u.bullet).length + counts.filter((c) => !c.bullet).length;
  return tabled >= 3 ? { units: units.filter((u) => !u.bullet), counts: counts.filter((c) => !c.bullet), heads } : { units, counts, heads };
}
/** "The aircraft carrier Admiral Kuznetsov formally remains in commission; however, she has not sailed since 2017": a ship that no table lists. */
export function laidUp(text) {
  const t = plain(text), m = t.match(/^The ([a-z][a-z -]{3,30}?) (?=\p{Lu})(.{3,40}?) (?:formally|officially|nominally) remains in (?:commission|service)\b/u);
  return m && { cls: '', type: m[1].replace(/^./, (c) => c.toUpperCase()), port: '', portLink: '', name: m[2], hull: '', article: firstLink(text)?.title || '', comm: '', note: `laid up. ${t}`.slice(0, 200) };
}
function bulletShips(b, sect, units, counts) {
  let cls = '', cdepth = 0;
  for (const it of b.items) {
    // "Corvettes: 2 – Project 1241.2" and "c. 30 – Project 10410": the number comes first.
    const raw = it.text.split('\n')[0];
    it.text = raw.replace(/^\s*[^:\d]{3,40}:\s*(?=\d+ [–-] )/, '').replace(/^\s*(?:c\. ?)?(\d{1,3})\+? [–-] /, (_, n) => `${n} x `);
    const many = it.text !== raw;
    const t = plain(it.text); if (!t || gone(t)) continue;
    if (it.depth <= cdepth) cls = '';
    if (isSub(sect) || isSub(t.split(':')[0])) continue;
    if (/helicopter|aircraft(?! carrier)|^rank|\bcommand\b|squadron|battalion|admiral|captain/i.test(t.slice(0, 60))) continue;
    const c = t.match(/^(\d{1,3})\s*(?:x|×)?\s+(?!(?:t|tons?|m|ft)\b)(.*?(?:class|patrol|boats?|craft|vessels?|ships?|type|cutters?|rhibs?|frigates?|corvettes?|tugs?|project).*)$/i) || t.match(/^(.*?(?:class|patrol|boats?|craft|vessels?).*?)\s*[-–:(x×]\s*(\d{1,3})\)?$/i)?.map((x, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : x));
    const [head, ...rest] = it.text.split(/:|\s[–-]\s/);
    if (/class|type \d|project \d/i.test(plain(head)) || c) {
      cls = plain(head).replace(/^\d+\s*(?:x|×)?\s*/i, '').replace(/\s*\((?:[^()]*|[^)]*$)\)?\s*$/, '').replace(/\s*\(\d+\)$/, '').slice(0, 80); cdepth = it.depth;
      const s = rest.length && !many ? shipsIn(rest.join(' ')) : [];
      const base = { cls, type: '', group: sect, port: '', portLink: '' };
      if (s.length) for (const x of s) units.push({ ...base, name: x.name, hull: x.hull, article: x.article, comm: '', note: '', bullet: true });
      else if (c) counts.push({ ...base, count: +c[1], bullet: true });
      continue;
    }
    const s = shipsIn(splitOutside(it.text)[0]).filter((x) => !/\b(rifle|pistol|gun|\d ?mm|helmet|tanks?|rover|base|headquarters|school|group|squadron|command|port)\b/i.test(x.name));
    if (/^\p{Ll}/u.test(plain(it.text))) continue;
    if (s.length && s.length <= 12 && (s[0].hull || s[0].article || cls)) for (const x of s) units.push({ cls, type: '', group: sect, port: '', portLink: '', name: x.name, hull: x.hull, article: x.article, comm: '', note: '', bullet: true });
  }
}
