// Reads headings, tables and footnotes out of a rendered Wikipedia page. No packages, no network.
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', minus: '−', times: '×', thinsp: ' ' };
export const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
export const text = (h) => decode(h.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '').replace(/<sup\b[^>]*class="[^"]*(reference|noprint)[\s\S]*?<\/sup>/gi, '')
  .replace(/<br\s*\/?>|<\/(p|li|div)>|<li\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();

const span = (tag, n) => Math.min(200, Math.max(1, +(new RegExp(`\\b${n}="?(\\d+)`, 'i').exec(tag)?.[1] || 1)));

/** Rows of cells with row and column spans filled in. A spanned cell is the same object everywhere it appears. */
export function grid(tableHtml) {
  const rows = [], carry = [];
  for (const tr of tableHtml.split(/<tr\b[^>]*>/i).slice(1)) {
    const row = [], cells = [...tr.matchAll(/<(t[hd])\b([^>]*)>([\s\S]*?)(?=<t[hd]\b|<\/tr>|<\/tbody>|<\/table>|$)/gi)];
    let col = 0;
    const fill = () => { while (carry[col]?.left > 0) { row[col] = carry[col].cell; carry[col].left--; col++; } };
    for (const [, tag, attrs, html] of cells) {
      fill();
      const cell = { th: tag.toLowerCase() === 'th', html, text: text(html), refs: [...html.matchAll(/href="[^"]*#(cite_note-[^"]+)"/g)].map((m) => decode(m[1])), wide: span(attrs, 'colspan') };
      for (let i = 0; i < cell.wide; i++) { row[col] = cell; carry[col] = { cell, left: span(attrs, 'rowspan') - 1 }; col++; }
    }
    fill();
    if (cells.length) rows.push(row);
  }
  return rows;
}

/** Every data table with the headings above it. */
export function tables(html) {
  const out = [], path = [];
  for (const m of html.matchAll(/<h([2-6])\b[^>]*>([\s\S]*?)<\/h\1>|<table\b([^>]*)>([\s\S]*?)<\/table>/gi)) {
    if (m[1]) { const l = +m[1]; path.length = Math.min(path.length, l - 2); path[l - 2] = text(m[2]).replace(/\[edit\]$/, '').trim(); }
    else if (/wikitable|sortable/.test(m[3])) out.push({ path: path.filter(Boolean), rows: grid(m[4]) });
  }
  return out;
}

export const notes = (html) => Object.fromEntries([...html.matchAll(/<li id="(cite_note-[^"]+)"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => [decode(m[1]), text(m[2].replace(/<\/cite>/g, ' '))]));
