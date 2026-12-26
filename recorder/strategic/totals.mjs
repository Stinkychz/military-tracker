// Reads the table of world nuclear forces on the Federation of American Scientists' status page.
// No network here, so it can be tested offline.
export const URL_FAS = 'https://fas.org/initiative/status-world-nuclear-forces/';
const COUNTRY = { Russia: 'RU', 'United States': 'US', France: 'FR', China: 'CN', 'United Kingdom': 'GB', Israel: 'IL', Pakistan: 'PK', India: 'IN', 'North Korea': 'KP' };
const COLUMNS = ['country', 'deployed strategic', 'deployed nonstrategic', 'reserve/nondeployed', 'military stockpile', 'total inventory'];

const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&#8211;/g, '-').replace(/\s+/g, ' ').trim();
const cells = (row) => [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => plain(m[1]).replace(/\s*\(\s*[a-z]\s*\)\s*$/i, '')); // drop footnote letters
const number = (s) => {
  if (/^n\.?\s*a\.?$/i.test(s)) return 0; // the page's own mark for "has none of these"
  if (!/^~?\d{1,3}(,?\d{3})*$/.test(s)) throw new Error(`not a number: ${s}`);
  return +s.replace(/[~,]/g, '');
};

/** checkedAt: when the page was read, YYYY-MM-DD. Throws rather than return a doubtful table. */
export function parse(html, checkedAt) {
  const table = [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map((m) => [...m[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) => cells(r[0])))
    .find((rows) => rows.some((r) => COLUMNS.every((c, i) => (r[i] || '').toLowerCase().startsWith(c))));
  if (!table) throw new Error('table not found, or its columns changed');
  const year = /Status of World Nuclear Forces,?\s*(20\d\d)/.exec(plain(html))?.[1];
  if (!year) throw new Error('no year on the page');
  const out = [];
  for (const r of table) {
    const country = COUNTRY[r[0]];
    if (!country) continue;
    const [strategic, tactical, stored, stockpile, total] = r.slice(1, 6).map(number);
    const deployed = strategic + tactical, retired = total - stockpile;
    if (retired < 0) throw new Error(`${r[0]}: total is below the stockpile`);
    const f = { id: `nuclear-${country.toLowerCase()}`, name: `${r[0]} nuclear forces`, country, deployed, stored, stockpile, retired, total };
    if (deployed + stored !== stockpile) f.sumNote = `The source's deployed and stored numbers add up to ${deployed + stored}, not ${stockpile}.${country === 'IN' ? ' SIPRI counts about 12 more as possibly deployed on a submarine, which may be the difference.' : ''}`;
    // The page gives only a year for the estimates, so they are dated to its first day.
    out.push({ ...f, asOf: `${year}-01-01`, checkedAt, source: 'Federation of American Scientists', url: URL_FAS });
  }
  if (out.length !== Object.keys(COUNTRY).length) throw new Error(`found ${out.length} of ${Object.keys(COUNTRY).length} countries`);
  return out;
}
