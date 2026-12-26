// Reads headings, tables and footnotes out of a Wikipedia article's source text. No packages, no network.
// The source comes 20 articles to a request; rendered pages are limited to a few a minute.
import { text } from './html.mjs';

const args = (t) => { const out = ['']; let depth = 0; for (let i = 0; i < t.length; i++) { const two = t.slice(i, i + 2); if (two === '[[') depth++; if (two === ']]') depth--; if (t[i] === '|' && depth <= 0) out.push(''); else out[out.length - 1] += t[i]; } return out; };
const GONE = /^(flagicon|flag ?icon|cn|citation needed|refn|efn|when|clarify|dubious|update|better source|unreliable|verify|failed|dead link|increase|decrease|steady|anchor|small image|clear|reflist|notelist|main|see also|further|as of\?|webarchive|rp$|ref$|note$|notetag|nbhyph|css image crop|toc)/i;
/** One template without its braces, as plain words. */
function template(t) {
  const [head, ...rest] = args(t), n = head.trim().toLowerCase().replace(/_/g, ' ');
  if (/^(hr|br|break|crlf|pb|clear)$/.test(n)) return '\n';
  if (n === '!') return '|'; if (n === '=') return '=';
  if (n.startsWith('formatnum:')) return n.slice(10);
  if (GONE.test(n) || n.startsWith('#')) return ' ';
  const a = rest.filter((x) => !/^\s*[a-z][\w -]*=/i.test(x)).map((x) => x.replace(/^\s*\d+\s*=/, '').trim());
  if (/^(ubl|ublist|unbulleted list|plainlist|flatlist|hlist|bulleted list|vunblist|unbulleted)/.test(n)) return a.join('\n');
  if (/^(convert|cvt)$/.test(n)) return `${a[0]} ${a[1] || ''}`;
  if (/^(sort|sortname|hs|hidden sort key)$/.test(n)) return n === 'sort' ? a[1] || a[0] || '' : n === 'sortname' ? `${a[0]} ${a[1]}` : '';
  if (/^(circa|c\.|ca\.?|approx)$/.test(n)) return `c. ${a[0] || ''}`;
  if (/^(unknown|dunno|\?)$/.test(n)) return a[0] || 'Unknown';
  if (/^(abbr|abbrlink|tooltip|flagdeco|lang-?\w*|ill|interlanguage link|nowrap|nobr|small|smaller|big|center|resize)$/.test(n)) return (n === 'lang' ? a[1] : n === 'resize' ? a.at(-1) : a[0]) || '';
  if (/^(flag|flagu|flagcountry|flag country|flagcat|flaglist|army|navy|air force|military)$/.test(n)) return a[0] || '';
  if (n === 'nbsp') return ' ';
  if (/^(n\/a|na|tba|tbd|yes|no|partial|maybe|some|active|operational|good|bad)$/.test(n)) return a[0] || n;
  if (/^cite|^citation/.test(n)) return rest.filter((x) => /^\s*(title|publisher|date|year|author|last|work|website|journal|newspaper)\s*=/i.test(x)).map((x) => x.replace(/^[^=]*=/, '')).join('. ');
  if (!a.length && /^[A-Z]{3}$/.test(head.trim())) return head.trim(); // {{USA}}
  return a.join(' ') || (/^[A-Z][a-z]+$/.test(head.trim()) ? head.trim() : '');
}
const expand = (s) => { for (let i = 0; i < 12 && /\{\{/.test(s); i++) { const n = s.replace(/\{\{((?:(?!\{\{|\}\})[\s\S])*)\}\}/g, (_, t) => template(t)); if (n === s) break; s = n; } return s; };
const links = (s) => { s = s.replace(/<hr\b[^>]*>/gi, '<br>'); for (let i = 0; i < 4; i++) s = s.replace(/\[\[(?:File|Image)\s*:(?:(?!\[\[|\]\])[\s\S])*\]\]/gi, '').replace(/\[\[(?!File|Image)(?:[^\]|[]*\|)?([^\][]*)\]\]/gi, '$1'); return s.replace(/\[https?:\S+ ?([^\]]*)\]/g, '$1').replace(/'{2,}/g, ''); };
const clean = (s) => text(s.replace(/^\s*\|/, '').replace(/&shy;/g, '').replace(/^\s*[*#:]+\s*/gm, ''));

/** Footnotes become short marks in the text, and their words are kept by mark. */
function footnotes(src) {
  const foot = {}, ids = new Map(); let next = 0;
  const id = (name) => { const k = name?.trim(); if (k && ids.has(k)) return ids.get(k); const n = 'r' + next++; if (k) ids.set(k, n); return n; };
  const mark = (n) => `\u0001${n}\u0001`, name = (a) => /name\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+))/i.exec(a)?.slice(1).find(Boolean);
  let s = src.replace(/<!--[\s\S]*?-->/g, '').replace(/<nowiki\s*\/>|<\/?(?:nowiki|noinclude|onlyinclude|includeonly)>/gi, '')
    .replace(/<ref\b([^>]*?)\/>|<ref\b([^>]*)>([\s\S]*?)<\/ref>/gi, (_, a, b, body) => { const n = id(name(a ?? b)); if (body?.trim()) foot[n] = text(links(expand(body))); return mark(n); })
    .replace(/\{\{\s*(?:sfnp?|harvnb|harv|sfnm)\s*\|([^{}]*)\}\}/gi, (_, t) => { const n = id('sfn ' + t); foot[n] = t.replace(/\|/g, ' '); return mark(n); })
    .replace(/\{\{\s*r\s*\|([^{}]*)\}\}/gi, (_, t) => t.split('|').filter((x) => !/=/.test(x)).map((x) => mark(id(x))).join(''));
  return { s, foot };
}

const span = (attrs, n) => Math.min(200, Math.max(1, +(new RegExp(`\\b${n}\\s*=\\s*["']?(\\d+)`, 'i').exec(attrs)?.[1] || 1)));
function cell(raw, th) {
  // "style=... | text": what stands before a lone bar is layout.
  const m = /^([^|\n]*?=[^|\n]*?)\|(?!\|)([\s\S]*)$/.exec(raw), attrs = m ? m[1] : '', body = m ? m[2] : raw;
  return { th, attrs, text: clean(body.replace(/\u0001[^\u0001]*\u0001/g, '')), refs: [...body.matchAll(/\u0001([^\u0001]*)\u0001/g)].map((x) => x[1]), wide: span(attrs, 'colspan') };
}
/** Rows with row and column spans filled in. A spanned cell is the same object everywhere it appears. */
function lay(rows) {
  const out = [], carry = [];
  for (const cells of rows) {
    if (!cells.length) continue;
    const row = []; let col = 0;
    const fill = () => { while (carry[col]?.left > 0) { row[col] = carry[col].cell; carry[col].left--; col++; } };
    for (const c of cells) { fill(); for (let i = 0; i < c.wide; i++) { row[col] = c; carry[col] = { cell: c, left: span(c.attrs, 'rowspan') - 1 }; col++; } }
    fill(); out.push(row);
  }
  return out;
}
/** Every data table with the headings above it, and the footnotes: {tables: [{path, rows}], foot}. */
export function article(src) {
  const { s, foot } = footnotes(src), out = [], path = [], open = [];
  for (const line of links(expand(s)).split('\n')) {
    const l = line.trim(), t = open.at(-1);
    const h = !t && /^(={2,6})\s*(.*?)\s*\1/.exec(l);
    if (h) { const n = h[1].length - 2; path.length = Math.min(path.length, n); path[n] = clean(h[2].replace(/\u0001[^\u0001]*\u0001/g, '')); continue; }
    if (/^:*\{\|/.test(l)) { open.push({ data: /wikitable|sortable/.test(l), path: path.filter(Boolean), rows: [[]], raw: [] }); continue; }
    if (!t) continue;
    if (/^\|\}/.test(l)) { open.pop(); if (!open.length && t.data) out.push({ path: t.path, rows: lay(t.rows.map((r) => r.map((c) => cell(c.raw, c.th)))) }); continue; }
    if (/^\|\+/.test(l)) { t.caption = true; continue; }
    if (/^\|-/.test(l)) { t.rows.push([]); t.caption = false; continue; }
    if (/^[|!]/.test(l)) { t.caption = false; const th = l[0] === '!'; for (const c of l.slice(1).split(th ? /!!|\|\|/ : /\|\|/)) t.rows.at(-1).push({ raw: c, th }); continue; }
    if (!t.caption && t.rows.at(-1).length) t.rows.at(-1).at(-1).raw += '\n' + line;
  }
  return { tables: out, foot };
}
