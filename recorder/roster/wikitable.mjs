// Reads the "in service" tables that Wikipedia's air arm articles share.
const strip = (s) => s
  .replace(/<!--.*?-->/gs, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref.*?<\/ref>/gis, '')
  .replace(/\{\{(?:efn|refn|sfn|cn|citation needed|cite)[^{}]*(?:\{\{[^{}]*\}\}[^{}]*)*\}\}/gi, '')
  .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
  .replace(/\[https?:\S+ ([^\]]*)\]/g, '$1').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/\{\{(?:nowrap|small|nobold|center)\|([^{}]*)\}\}/gi, '$1').replace(/\{\{[^{}]*\}\}/g, '').replace(/'{2,}/g, '')
  .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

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
    const attr = bits.length > 1 && /^\s*[\w-]+\s*=/.test(bits[0]) ? bits.shift() : '';
    const span = (n) => Math.min(60, +(attr.match(new RegExp(n + '\\s*=\\s*"?\\s*(\\d+)', 'i'))?.[1] || 1));
    return { head: mark === '!', text: bits.join('|'), col: span('colspan'), row: span('rowspan') };
  });
}
/** Every wikitable as a grid of cells, with spans filled in. */
export function tables(wikitext) {
  const text = wikitext.replace(/<!--.*?-->/gs, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref.*?<\/ref>/gis, '');
  const out = [];
  for (const block of text.match(/^[ :]*\{\|[\s\S]*?^\s*\|\}/gm) || []) {
    const rows = [[]];
    for (const line of block.split('\n').slice(1, -1)) {
      const l = line.trim();
      if (l.startsWith('|-')) rows.push([]);
      else if (l.startsWith('|+')) continue;
      else if (l[0] === '|' || l[0] === '!') rows.at(-1).push(...cells(l, l[0]));
      else if (rows.at(-1).length) rows.at(-1).at(-1).text += '\n' + l;
    }
    const grid = [], held = [];
    for (const r of rows.filter((x) => x.length)) {
      const g = []; let c = 0;
      const fill = () => { while (held[c]?.left > 0) { held[c].left--; g[c] = { ...held[c].cell, carried: true }; c++; } };
      for (const x of r) { fill(); for (let k = 0; k < x.col; k++) { const cell = { head: x.head, text: strip(x.text), wide: x.col }; g[c] = cell; held[c] = { left: x.row - 1, cell }; c++; } }
      fill(); grid.push(g);
    }
    out.push(grid);
  }
  return out;
}
/** "1,204", "36 (+4)", "~20" give a number; "unknown", "", "4 on order" and ranges give null. */
export function count(s) {
  const t = s.replace(/(\d),(\d{3})/g, '$1$2').trim();
  if (/^\D{0,3}\d+\s*(?:on order|ordered|planned)/i.test(t) || /^\d+\s*[-–]\s*\d/.test(t)) return null;
  const m = t.match(/^[~≈c.+\s]{0,3}(\d{1,5})(?!\d|[a-z])/i);
  return m ? +m[1] : null;
}
/** Rows of { group, type, role, variant, count, note } from tables with an "in service" column. */
export function fleetRows(wikitext) {
  const out = [];
  for (const g of tables(wikitext)) {
    const h = g.findIndex((r) => r.some((c) => c && /^(?:number )?in (?:active )?(?:service|inventory)/i.test(c.text)));
    if (h < 0) continue;
    const names = g[h].map((c) => c?.text.toLowerCase() || '');
    const col = (re) => names.findIndex((n) => re.test(n));
    const at = { type: col(/^(aircraft|name|type|model|system)/), role: col(/role|^type/), variant: col(/variant|version/), n: col(/in (?:active )?(?:service|inventory)/), note: col(/note|comment|remark/) };
    if (at.type < 0) continue;
    let group = '';
    for (const r of g.slice(h + 1)) {
      if (r[0] && r[0].wide >= names.length - 1) { group = r[0].text; continue; }
      const v = (i) => (i >= 0 && r[i] ? r[i].text : '');
      if (!v(at.type)) continue;
      // A count that spans several variant rows belongs to them together, so it is counted once.
      out.push({ group, type: v(at.type), role: at.role === at.type ? '' : v(at.role), variant: v(at.variant), count: r[at.n]?.carried ? 0 : count(v(at.n)), raw: v(at.n).slice(0, 40), note: v(at.note).slice(0, 160) });
    }
  }
  return out;
}
