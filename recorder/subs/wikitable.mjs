// Reads the tables in a Wikipedia page's source text into plain rows, with merged cells filled in.
const entity = { amp: '&', nbsp: ' ', ndash: '–', mdash: '—', quot: '"', lt: '<', gt: '>', thinsp: ' ' };

/** Drops references, comments and pictures, which hold bars and braces that look like table marks. */
export const tidy = (w) => w
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<span[^>]*display:\s*none[^>]*>[\s\S]*?<\/span>/gi, '')
  .replace(/<hr\s*\/?>/gi, '<br>')
  .replace(/<ref\b[^>]*\/\s*>/gi, '')
  .replace(/<ref\b[^>]*>[\s\S]*?<\/ref\s*>/gi, '')
  .replace(/\[\[(?:File|Image):(?:[^[\]]|\[\[[^[\]]*\]\]|\[[^[\]]*\])*\]\]/gi, '');

function template(body) {
  const [name, ...args] = body.split('|').map((s) => s.trim());
  const n = name.toLowerCase().replace(/_/g, ' ').trim(), plain = args.filter((a) => !/^[\w -]+=/.test(a));
  if (/^(sclass|ship class|sclass2)/.test(n)) return `${plain[0]}-class ${plain[1] || ''}`;
  if (/^(gs|scs|ss|sms)$/.test(n)) return plain[0] || '';
  if (/^(ill|interlanguage link|abbr|tooltip)$/.test(n)) return plain[0] || '';
  if (/^(uss|hms|hmas|hmcs|ins|rfs|hmnzs|jds|js|roks|pns|sas|hswms|hnlms|hnoms|tcg|kri|ns|arc|bap|orp|hs|nrp|rss|kd|bns|bae|hnoms)$/.test(n)) return `${name.toUpperCase()} ${plain[0] || ''}`;
  if (/^(ship|warship)$/.test(n)) return / (submarine|ship|corvette|frigate)$/i.test(plain[0] || '') ? plain[1] || '' : `${plain[0] || ''} ${plain[1] || ''}`;
  if (/^(start date|end date|start date and age|date|dts|dtsh?|dunno)$/.test(n)) return plain.filter((a) => !/^(df|mf|dmy|mdy)$/i.test(a)).join(plain.length > 1 ? '-' : ' ');
  if (/^(flag|flagcountry|flagu|flagdeco|flagicon|navy|naval)$/.test(n)) return plain[0] || '';
  if (/^(lang|langx|transliteration|translit)$/.test(n)) return plain[1] || '';
  if (/^(nowrap|nobr|small|center|sort|sortname|nihongo|zh|efn|hs|ubl|unbulleted list|plainlist|yes|no|partial|okay|active|operational|success|failure|pending|maybe|unknown|dropped|nihongo krt|hull)$/.test(n)) return n === 'efn' || n === 'hs' ? '' : n === 'sort' ? plain[1] || plain[0] || '' : plain.length ? plain.join(' ') : /^(yes|no|active|operational|unknown)$/.test(n) ? name : '';
  return '';
}

export function plain(s) {
  for (let i = 0; i < 6 && s.includes('{{'); i++) s = s.replace(/\{\{([^{}]*)\}\}/g, (_, b) => template(b));
  return s
    .replace(/\[\[(?:[^[\]|]*\|)?([^[\]]*)\]\]/g, '$1')
    .replace(/\[https?:\S+\s*([^\]]*)\]/g, '$1')
    .replace(/\[\[(?:[^[\]|]*\|)?/g, '')
    .replace(/<br\s*\/?>/gi, '; ').replace(/<[^>]*>/g, '')
    .replace(/'{2,}/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&(\w+);/g, (m, n) => entity[n] ?? m)
    .replace(/\s+/g, ' ').trim();
}

// Splits on a mark, but not inside a link or a template.
function split(s, marks) {
  const out = ['']; let deep = 0;
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '[[' || two === '{{') deep++;
    if (two === ']]' || two === '}}') deep = Math.max(0, deep - 1);
    if (!deep && marks.includes(two)) { out.push(''); i++; continue; }
    out[out.length - 1] += s[i];
  }
  return out;
}

function cell(raw, head) {
  // "attributes | text": the bar that ends the attributes is the first one outside links and templates.
  let deep = 0, at = -1;
  for (let i = 0; i < raw.length; i++) {
    const two = raw.slice(i, i + 2);
    if (two === '[[' || two === '{{') { deep++; i++; } else if (two === ']]' || two === '}}') { deep--; i++; } else if (raw[i] === '|' && !deep) { at = i; break; }
  }
  const attr = at >= 0 && (/=/.test(raw.slice(0, at)) || !raw.slice(0, at).trim()) ? raw.slice(0, at) : '';
  const n = (k) => Math.min(60, +(attr.match(new RegExp(`${k}\\s*=\\s*["']?\\s*(\\d+)`, 'i'))?.[1] || 1)) || 1;
  return { text: plain(attr || at === 0 ? raw.slice(at + 1) : raw), head, rows: n('rowspan'), cols: n('colspan') };
}

function rowsOf(body) {
  const grid = [], held = [];
  for (const part of body.split(/^\s*\|-.*$/m)) {
    const cells = [];
    for (const line of part.split('\n')) {
      const m = line.match(/^\s*([|!])(?![}+])(.*)$/);
      if (m) for (const c of split(m[2], m[1] === '!' ? ['||', '!!'] : ['||'])) cells.push([c, m[1] === '!']);
      else if (cells.length && !/^\s*\|\+/.test(line)) cells.at(-1)[0] += '\n' + line;
    }
    if (!cells.length) continue;
    const row = []; let heads = 0;
    const fill = () => { while (held[row.length]?.left > 0) { const h = held[row.length]; h.left--; row.push(h.text); } };
    for (const [raw, head] of cells) {
      fill();
      const c = cell(raw, head);
      if (head) heads++;
      for (let k = 0; k < c.cols; k++) { if (k) fill(); held[row.length] = { left: c.rows - 1, text: c.text }; row.push(c.text); }
    }
    fill();
    grid.push({ cells: row, head: heads === cells.length, own: cells.length });
  }
  return grid;
}

/** [{section, rows: [{cells, head, own}]}] for every table, innermost tables on their own. */
export function tables(wikitext) {
  const out = []; let s = tidy(wikitext);
  for (let n = 0; n < 400; n++) {
    const end = s.search(/^\s*:*\|\}/m); if (end < 0) break;
    const start = s.lastIndexOf('{|', end);
    const stop = end + s.slice(end).match(/^\s*:*\|\}/)[0].length;
    if (start < 0) { s = s.slice(0, end) + ' '.repeat(stop - end) + s.slice(stop); continue; }
    const heads = [...s.slice(0, start).matchAll(/^(={2,6})\s*(.*?)\s*\1\s*$/gm)];
    const trail = [];
    for (const h of heads) { while (trail.length && trail.at(-1)[0] >= h[1].length) trail.pop(); trail.push([h[1].length, plain(h[2])]); }
    const body = s.slice(start, end);
    out.push({ at: start, section: trail.map((t) => t[1]).join(' / '), rows: rowsOf(body.slice(body.indexOf('\n') + 1)) });
    s = s.slice(0, start) + s.slice(start, stop).replace(/[^\n]/g, ' ') + s.slice(stop);
  }
  return out.sort((a, b) => a.at - b.at);
}
