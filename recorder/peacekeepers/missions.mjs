// Turns the UN's monthly headcount per peacekeeping mission into map records. No network here, so it can be tested offline.
// Areas are the ground a mission covers, on purpose never a camp: the headcount does not say where anyone is.
export const MISSIONS = {
  MINUSCA: ['UN mission in the Central African Republic', 6.6, 20.9, 500, 'Central African Republic'],
  UNMISS: ['UN mission in South Sudan', 7.3, 30.3, 450, 'South Sudan'],
  MONUSCO: ['UN mission in the Democratic Republic of the Congo', -0.5, 28.5, 450, 'Eastern Democratic Republic of the Congo'],
  UNISFA: ['UN force in Abyei', 9.6, 28.4, 60, 'Abyei, between Sudan and South Sudan'],
  UNIFIL: ['UN force in Lebanon', 33.2, 35.35, 35, 'Southern Lebanon'],
  UNDOF: ['UN observer force on the Golan', 33.05, 35.87, 45, 'Golan, between Israel and Syria'],
  UNTSO: ['UN truce observers in the Middle East', 32.2, 35.3, 200, 'Israel and its neighbours'],
  UNFICYP: ['UN force in Cyprus', 35.1, 33.3, 90, 'Cyprus buffer zone'],
  MINURSO: ['UN mission in Western Sahara', 24.5, -13.5, 450, 'Western Sahara'],
  UNSMIL: ['UN support mission in Libya', 32.85, 13.2, 60, 'Libya, mainly Tripoli'],
  UNTMIS: ['UN transition mission in Somalia', 2.05, 45.3, 60, 'Somalia, mainly Mogadishu'],
  UNSOS: ['UN support office in Somalia', 2.05, 45.3, 60, 'Somalia, mainly Mogadishu'],
  UNMOGIP: ['UN observers in Jammu and Kashmir', 33.9, 74.5, 150, 'Line of Control, Jammu and Kashmir'],
  UNVMC: ['UN verification mission in Colombia', 4.6, -74.1, 500, 'Colombia'],
};
const SMALL = 10; // below this it is a handful of advisers, not a force
const back = (month, n) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7); };
const lastDay = (month) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const n = (x) => x.toLocaleString('en-US');

export function parse(csv, now) {
  const [head, ...rows] = csv.trim().split(/\r?\n/).map((l) => l.split(','));
  if (head.slice(0, 3).join() !== 'mission,month,total') throw new Error('unexpected columns');
  const count = new Map(rows.map(([m, month, total]) => [`${m} ${month}`, +total]));
  const latest = rows.map((r) => r[1]).sort().at(-1);
  if (!/^\d{4}-\d\d$/.test(latest || '')) throw new Error('no months found');
  // Mission lists only shrink slowly, so a few rows in the last month means a half-written file.
  const cur = rows.filter((r) => r[1] === latest);
  if (cur.length < 8) throw new Error(`only ${cur.length} missions in ${latest}`);
  if (now - Date.parse(lastDay(latest)) > 200 * 86400e3) throw new Error(`newest month is ${latest}`);
  const out = [], unplaced = [];
  for (const [id, , total] of cur) {
    if (+total < SMALL) continue;
    const m = MISSIONS[id];
    if (!m) { unplaced.push(id); continue; }
    const year = count.get(`${id} ${back(latest, 12)}`), d = year ? +total - year : null;
    const change = d === null ? '' : Math.abs(d) / year < 0.03 ? ' About the same as a year earlier.' : ` ${n(Math.abs(d))} ${d < 0 ? 'fewer' : 'more'} than a year earlier.`;
    out.push({ id: `un-${id.toLowerCase()}`, name: `${id}: ${m[0]}`, hull: '', type: 'UN peacekeeping mission', kind: 'ground', country: 'XX', lat: m[1], lon: m[2], precision: 'area', radiusKm: m[3],
      place: m[4], status: 'deployed', note: `${n(+total)} troops, police and military observers.${change}`, group: 'United Nations', strength: +total, strengthYearAgo: year ?? null, asOf: lastDay(latest),
      source: 'UN Department of Peace Operations, via the Humanitarian Data Exchange', url: 'https://data.humdata.org/dataset/76d1790e-1303-4284-a245-e9093419e357', track: [] });
  }
  return { records: out.sort((a, b) => b.strength - a.strength), unplaced };
}
