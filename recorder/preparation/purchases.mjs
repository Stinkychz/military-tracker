// Public requests by the US military to hire ships or buy fuel, water, lodging, food and port services near a conflict.
// Source: SAM.gov's public daily file of contract opportunities (US government work, no account needed). It arrives the next morning.
// Tried on October 2023 to December 2026 (RESULTS.md): the number of such requests did not rise dependably before US operations.
// So this is a list to read, and it never feeds the odds. Contact names, emails and phone numbers in the file are never kept.
const DAY = 86400e3;
export const FILE = 'https://falextracts.s3.amazonaws.com/Contract%20Opportunities/datagov/ContractOpportunitiesFullCSV.csv';
export const KEEP_DAYS = 45;
// Countries, as SAM.gov codes them, where support for each situation would be bought.
export const NEAR = {
  cuba: 'CUB BHS JAM DOM HTI', iran: 'QAT KWT BHR SAU ARE OMN JOR IRQ ISR', 'yemen-saudi': 'DJI SAU YEM', taiwan: 'TWN PHL JPN GUM PLW MNP', 'south-china-sea': 'PHL', korea: 'KOR JPN',
  'nato-russia': 'POL LTU LVA EST FIN SWE NOR ROU BGR', ukraine: 'POL ROU SVK HUN MDA', 'us-boat-strikes': 'TTO PAN COL CUW BRB GRD ATG HND SLV ECU', somalia: 'SOM KEN DJI', syria: 'SYR JOR CYP TUR', lebanon: 'LBN CYP ISR', gaza: 'ISR EGY CYP', haiti: 'HTI DOM',
};
const PLACES = { cuba: /guant[aá]namo|key west|homestead|\bnsgb\b/i, 'us-boat-strikes': /puerto rico|ceiba|roosevelt roads/i };
const STATES = { 'us-boat-strikes': ['PR', 'VI'] };
const SUPPORT = /husband|\bport services?\b|berthing|life support|base operat|\btent(s|age)?\b|billeting|lodging|hotel|bottled water|potable water|bulk water|latrine|\bfuels?\b|\bfood\b|\bmeals?\b|dining|catering|base camp|stevedor|line ?haul|vehicle rental|\bbus(es)? (service|rental|transport)|generator (rental|lease)|charter/i;
const NOT = /basic life support|advanced life support|furniture|equipment repair|spare|renovat|repair of|replace|construct|\bpump\b|fuel (cell|filter|injector|tank|control)|academy|airshow|air show/i;
const SHIP = /charter|dry cargo|\btugcon\b/i, NOT_SHIP = /training|industry day|vertrep/i;
const CLOSED = /award|justification/i;

/** Calls onRow with each record of a CSV that arrives in pieces. Quoted fields may hold commas, quotes and line breaks. */
export function csvReader(onRow) {
  let row = [], field = '', quoted = false, held = false; // held: a quote was the last character seen inside a quoted field
  return {
    push(s) {
      let i = 0;
      while (i < s.length) {
        if (quoted) {
          if (held) { held = false; if (s[i] === '"') { field += '"'; i++; } else quoted = false; continue; }
          const q = s.indexOf('"', i);
          if (q < 0) { field += s.slice(i); return; }
          field += s.slice(i, q); held = true; i = q + 1; continue;
        }
        const c = s[i];
        if (c === '"' && field === '') { quoted = true; i++; }
        else if (c === ',') { row.push(field); field = ''; i++; }
        else if (c === '\n') { row.push(field); field = ''; onRow(row); row = []; i++; }
        else if (c === '\r') i++;
        else { let j = i + 1; while (j < s.length && s[j] !== ',' && s[j] !== '\n' && s[j] !== '\r') j++; field += s.slice(i, j); i = j; }
      }
    },
    end() { if (quoted && !held) throw new Error('the file ends in the middle of a record'); if (field || row.length) onRow([...row, field]); },
  };
}
const COLS = ['Title', 'Sol#', 'Department/Ind.Agency', 'Office', 'PostedDate', 'Type', 'PopCity', 'PopState', 'PopCountry', 'ResponseDeadLine', 'Link'];
/** Picks what matters from the records as they stream past. */
export function sorter(now) {
  let at = null, total = 0; const kept = new Map();
  return {
    row(r) {
      if (!at) { at = COLS.map((c) => r.indexOf(c)); const gone = COLS.filter((_, i) => at[i] < 0); if (gone.length) throw new Error(`columns missing from the file: ${gone.join(', ')}`); return; }
      total++;
      const [title, sol, dept, office, posted, type, city, state, country, due, url] = at.map((i) => (r[i] || '').trim());
      const t = Date.parse(posted.slice(0, 10));
      if (!(now - t < KEEP_DAYS * DAY) || t > now + DAY || CLOSED.test(type) || !/DEFENSE|\bWAR\b/i.test(dept) || !/^https:\/\/sam\.gov\//.test(url)) return;
      const ship = /MSC|SEALIFT/i.test(office) && SHIP.test(title) && !NOT_SHIP.test(title);
      const near = ship || (SUPPORT.test(title) && !NOT.test(title)) ? Object.keys(NEAR).filter((id) => NEAR[id].split(' ').includes(country) || STATES[id]?.includes(state) || PLACES[id]?.test(`${title} ${city}`)) : [];
      if (!ship && !near.length) return;
      const key = sol.toUpperCase() || title.toLowerCase(), old = kept.get(key), day = new Date(t).toISOString().slice(0, 10);
      if (old && old.posted >= day) { old.first = old.first < day ? old.first : day; return; }
      kept.set(key, { title: title.slice(0, 160), office: office.slice(0, 60), type, place: [city.replace(/,\s*$/, ''), country].filter(Boolean).join(', '), first: old && old.first < day ? old.first : day, posted: day, due: /^\d{4}-\d\d-\d\d/.test(due) ? due.slice(0, 10) : null, ship, near, url });
    },
    done() {
      if (total < 20000) throw new Error(`only ${total} notices in the file`);
      const all = [...kept.values()].sort((a, b) => b.posted.localeCompare(a.posted) || a.title.localeCompare(b.title));
      if (!all.length) throw new Error('no recent notices in the file');
      return all;
    },
  };
}
// Ship-hire requests first posted in any 30 days, October 2023 to December 2026: about 16 in the middle, 21 or fewer nine times in ten.
export const SHIP_USUAL = { middle: 16, busy: 21 };
export function report(items, now, fileTime) {
  const ships30 = items.filter((x) => x.ship && now - Date.parse(x.first) < 30 * DAY).length;
  return { v: 1, generated: new Date(now).toISOString(), fileTime, source: 'SAM.gov contract opportunities, US General Services Administration', url: 'https://sam.gov/data-services/Contract%20Opportunities/datagov?privacy=Public',
    about: `US military requests posted in the last ${KEEP_DAYS} days. Most are routine. On past operations their number did not rise dependably beforehand, so they do not count toward any odds.`,
    shipHire: { last30: ships30, usual: SHIP_USUAL.middle, busy: SHIP_USUAL.busy }, items };
}
export async function collect(now, fetchImpl = fetch) {
  const r = await fetchImpl(FILE, { signal: AbortSignal.timeout(110e3) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const made = Date.parse(r.headers.get('last-modified'));
  if (!(now - made < 6 * DAY)) throw new Error(`the file is dated ${r.headers.get('last-modified')}`);
  const s = sorter(now), csv = csvReader(s.row), text = new TextDecoder('windows-1252');
  for await (const chunk of r.body) csv.push(text.decode(chunk, { stream: true }));
  csv.end();
  return report(s.done(), now, new Date(made).toISOString());
}
