// Turns bits of HTML into plain text.
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', minus: '−', times: '×', thinsp: ' ' };
export const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
export const text = (h) => decode(h.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '').replace(/<sup\b[^>]*class="[^"]*(reference|noprint)[\s\S]*?<\/sup>/gi, '')
  .replace(/<br\s*\/?>|<\/(p|li|div)>|<li\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
