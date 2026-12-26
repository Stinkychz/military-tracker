// Reads which countries operate a missile or air defense system from the "Operators" section of its Wikipedia page.
// No network here, so it can be tested offline.
import fs from 'node:fs';

const NAMES = new Map(Object.entries(JSON.parse(fs.readFileSync(new URL('../us/countries.json', import.meta.url), 'utf8'))).map(([c, [n]]) => [n.toLowerCase(), c]));
const ALIAS = {
  ALG: 'DZ', ARM: 'AM', AUS: 'AU', AUT: 'AT', AZE: 'AZ', BEL: 'BE', BGD: 'BD', BAN: 'BD', BHR: 'BH', BLR: 'BY', BRA: 'BR', BUL: 'BG', BGR: 'BG', CAN: 'CA', CHL: 'CL', CHI: 'CL', CHN: 'CN', PRC: 'CN', COL: 'CO', CRO: 'HR', HRV: 'HR', CUB: 'CU', CYP: 'CY', CZE: 'CZ', DEN: 'DK', DNK: 'DK', DPRK: 'KP', PRK: 'KP', ECU: 'EC', EGY: 'EG', ESP: 'ES', EST: 'EE', ETH: 'ET', FIN: 'FI', FRA: 'FR', GBR: 'GB', UK: 'GB', GEO: 'GE', GER: 'DE', DEU: 'DE', GRC: 'GR', GRE: 'GR', HUN: 'HU', IDN: 'ID', INA: 'ID', IND: 'IN', IRI: 'IR', IRN: 'IR', IRQ: 'IQ', ISR: 'IL', ITA: 'IT', JOR: 'JO', JPN: 'JP', KAZ: 'KZ', KEN: 'KE', KGZ: 'KG', KOR: 'KR', ROK: 'KR', KSA: 'SA', SAU: 'SA', KUW: 'KW', KWT: 'KW', LAO: 'LA', LBY: 'LY', LTU: 'LT', LVA: 'LV', MAR: 'MA', MOR: 'MA', MDA: 'MD', MMR: 'MM', MYA: 'MM', MNG: 'MN', MYS: 'MY', MAS: 'MY', NED: 'NL', NLD: 'NL', NOR: 'NO', OMA: 'OM', OMN: 'OM', PAK: 'PK', PER: 'PE', PHI: 'PH', PHL: 'PH', POL: 'PL', POR: 'PT', PRT: 'PT', QAT: 'QA', ROM: 'RO', ROU: 'RO', RUS: 'RU', SGP: 'SG', SIN: 'SG', SRB: 'RS', SVK: 'SK', SVN: 'SI', SWE: 'SE', SUI: 'CH', SDN: 'SD', SYR: 'SY', THA: 'TH', TJK: 'TJ', TKM: 'TM', TUN: 'TN', TUR: 'TR', TWN: 'TW', 'TWN-ROC': 'TW', ROC: 'TW', UAE: 'AE', ARE: 'AE', UKR: 'UA', USA: 'US', US: 'US', UZB: 'UZ', VEN: 'VE', VIE: 'VN', VNM: 'VN', YEM: 'YE', ZAF: 'ZA', RSA: 'ZA', BFA: 'BF', AGO: 'AO', ANG: 'AO',
  BIH: 'BA', CHA: 'TD', TCD: 'TD', TZA: 'TZ', TAN: 'TZ', SSD: 'SS', ZAM: 'ZM', SUD: 'SD', MKD: 'MK', NZ: 'NZ', NZL: 'NZ', ARG: 'AR', BRN: 'BN', BRU: 'BN', CMR: 'CM', URY: 'UY', URU: 'UY', COD: 'CD', DRC: 'CD', RWA: 'RW', BOT: 'BW', BWA: 'BW', CAM: 'KH', KHM: 'KH', LBN: 'LB', LKA: 'LK', SRI: 'LK', NGA: 'NG', NGR: 'NG', MOZ: 'MZ', MLI: 'ML', GHA: 'GH', UGA: 'UG', ZIM: 'ZW', ZWE: 'ZW', ERI: 'ER', MNE: 'ME', ALB: 'AL', IRL: 'IE', LUX: 'LU', ISL: 'IS', TLS: 'TL', NPL: 'NP',
  'REPUBLIC OF KOREA': 'KR', 'DEMOCRATIC REPUBLIC OF THE CONGO': 'CD', 'UNITED STATES MARINE CORPS': 'US', 'UNITED STATES ARMY': 'US', 'IVORY COAST': 'CI', MACEDONIA: 'MK', 'NORTH MACEDONIA': 'MK',
  "PEOPLE'S REPUBLIC OF CHINA": 'CN', 'REPUBLIC OF CHINA': 'TW', TAIWAN: 'TW', RUSSIA: 'RU', IRAN: 'IR', SYRIA: 'SY', VIETNAM: 'VN', VENEZUELA: 'VE', TURKEY: 'TR', 'TÜRKIYE': 'TR', 'SOUTH KOREA': 'KR', 'NORTH KOREA': 'KP', 'CZECH REPUBLIC': 'CZ', 'UNITED STATES': 'US', 'UNITED STATES OF AMERICA': 'US', 'UNITED KINGDOM': 'GB', LAOS: 'LA', MOLDOVA: 'MD', TANZANIA: 'TZ', BOLIVIA: 'BO',
};
export const codeOf = (s) => { const t = s.trim(); return ALIAS[t.toUpperCase()] || NAMES.get(t.toLowerCase()) || null; };

const NOT_NOW = /former|future|potential|evaluation|failed|cancel|see also|possible|bids|sales|planned/i;
const clean = (s) => s.replace(/\{\{\s*as of\s*\|([^{}]*)\}\}/gi, (_, a) => 'as of ' + a.split('|').filter((x) => !x.includes('=')).join('-'))
  .replace(/\{\{\s*convert\s*\|\s*([\d.,]+)\s*\|\s*(\w+)[^{}]*\}\}/gi, '$1 $2').replace(/\{\{\s*sclass2?-?\s*\|([^|{}]*)\|([^|{}]*)[^{}]*\}\}/gi, '$1-class $2').replace(/\{\{\s*ship\s*\|([^|{}]*)\|([^|{}]*)[^{}]*\}\}/gi, '$1 $2').replace(/\{\{\s*(INS|USS|HMS)\s*\|([^|{}]*)[^{}]*\}\}/g, '$1 $2')
  .replace(/\[\[(?:File|Image):(?:[^[\]]|\[\[[^\]]*\]\])*\]\]/gi, '').replace(/\{\{[^{}]*\}\}/g, '').replace(/\{\{[^{}]*\}\}/g, '')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+\s*([^\]]*)\]/g, '$1').replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/<[^>]*>/g, '')
  .replace(/\s+/g, ' ').replace(/\b(\w{4,}) \1\b/g, '$1').replace(/^[\s*:;#–—−-]+|[\s:–—−-]+$/g, '').replace(/\s+([.,])/g, '$1').trim();
/** Whole pieces only, so a number is never cut from the words that explain it. A first piece that is too long ends at a word, with "...". */
function shorten(parts, max = 260) {
  let out = '';
  for (const p of new Set(parts.flatMap((x) => x.split(/(?<=[a-z\d)]\.)(?<!\b\d{1,2}\.)\s+(?=[A-Z])/)))) {
    if ((out + '; ' + p).length > max) { if (!out) out = p.slice(0, max - 3).replace(/[\s,;(]+\S*$/, '') + '...'; break; }
    out += (out && (/\.$/.test(out) ? ' ' : '; ')) + p;
  }
  return out;
}

/** Returns {operators: [{country, text}], unknown: [names that are no known country]}. Throws when there is no such section. */
export function operators(wikitext) {
  const t = wikitext.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*?\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '');
  const head = /\n==\s*[^=\n]*operators[^=\n]*==\s*\n/i.exec('\n' + t);
  if (!head) throw new Error('no operators section');
  const rest = ('\n' + t).slice(head.index + head[0].length), end = rest.search(/(^|\n)==[^=]/);
  const found = new Map(), unknown = new Set();
  let on = true, cur = null, level = 0;
  for (const line of (end < 0 ? rest : rest.slice(0, end)).split('\n')) {
    const h = /^(={3,})\s*(.*?)\s*=+\s*$/.exec(line);
    // A heading for past or possible users covers the deeper headings under it too.
    if (h) { if (on || h[1].length <= level) { on = !NOT_NOW.test(h[2]); level = h[1].length; } cur = null; continue; }
    if (!on || !line.trim() || /^\s*(\[\[(File|Image):|\{\{(legend|maplink)|\|)/i.test(line)) continue;
    const m = /^[\s*;:']*(?:\{\{\s*(?:flag|flagcountry|flagicon|flaglist|flagu)\s*\|\s*([^|}]+)[^}]*\}\}|\{\{\s*([A-Z]{2,4}(?:-ROC)?)\s*\}\}|\[\[Flag of [^|\]]*\|([^\]]+)\]\])/i.exec(line);
    const depth = /^[*:]*/.exec(line.trim())[0].length;
    if (m && depth < 2) {
      const name = (m[1] || m[2] || m[3]).trim(), code = codeOf(name);
      if (!code) { unknown.add(name); cur = null; continue; }
      cur = found.get(code) || found.set(code, []).get(code);
      let own = clean(line.slice(line.indexOf(m[0]) + m[0].length));
      if (codeOf(own)) own = ''; // the country's name written out after its flag
      else for (const n of [name, new Intl.DisplayNames('en', { type: 'region' }).of(code)]) if (own.toLowerCase().startsWith(n.toLowerCase()) && !/^\p{L}/u.test(own.slice(n.length))) own = clean(own.slice(n.length));
      if (own) cur.push(own.replace(/^\((.*)\)$/, '$1'));
    } else if (cur) { const x = clean(line); if (x) cur.push(x); }
  }
  return { operators: [...found].map(([country, parts]) => ({ country, text: shorten(parts) })), unknown: [...unknown] };
}
