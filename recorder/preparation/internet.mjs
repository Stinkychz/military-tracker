// Sudden drops in how many people in a country reach the Tor network, a stand-in for internet cuts and power collapses.
// Tor Metrics publishes daily estimates per country, dedicated to the public domain (CC0), about two days late.
// Tried on January 2023 to December 2026 (RESULTS.md). It shows disruption after it starts and does not foretell an attack,
// so records never name a situation and can't raise any odds.
const DAY = 86400e3;
export const url = 'https://metrics.torproject.org/userstats-relay-country.html';
export const fileUrl = (now) => `https://metrics.torproject.org/userstats-relay-country.csv?start=${day(now - 75 * DAY)}&end=${day(now)}`;
export const DROP = 0.55, MIN_USERS = 300, STEADY = [0.8, 1.25];
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
// Left out: Afghanistan, Pakistan, Jordan, South Korea, Thailand and Cambodia, where drops came often with no known cause in the test; North Korea and South Sudan, too few users.
export const COUNTRIES = { cu: ['Cuba', 21.8, -79.5], ir: ['Iran', 32.4, 53.7], ve: ['Venezuela', 7.1, -66.2], ua: ['Ukraine', 49, 31.4], ru: ['Russia', 55.75, 37.6], il: ['Israel', 31.4, 35], iq: ['Iraq', 33.2, 43.7], lb: ['Lebanon', 33.9, 35.9],
  ye: ['Yemen', 15.6, 47.6], sa: ['Saudi Arabia', 24, 45], sd: ['Sudan', 15.6, 30.2], cd: ['DR Congo', -2.9, 23.7], et: ['Ethiopia', 9.1, 40.5], mm: ['Myanmar', 21.2, 96.5], ng: ['Nigeria', 9.1, 8.7], ml: ['Mali', 17.6, -4], bf: ['Burkina Faso', 12.2, -1.6],
  so: ['Somalia', 5.2, 46.2], mz: ['Mozambique', -18.7, 35.5], sy: ['Syria', 34.8, 38.5], ht: ['Haiti', 18.9, -72.3], co: ['Colombia', 4.6, -74.1], tw: ['Taiwan', 23.7, 121] };

export function parse(csv) {
  const l = csv.split('\n').filter((x) => x && x[0] !== '#');
  if (!l[0]?.startsWith('date,country,users')) throw new Error('unexpected Tor Metrics columns');
  const out = {};
  for (const x of l.slice(1)) { const [d, c, u] = x.split(','); if (c && Number.isFinite(+u) && u !== '') (out[c] ||= {})[Date.parse(d) / DAY] = +u; }
  if (Object.keys(out).length < 100) throw new Error('fewer than 100 countries in the Tor Metrics file');
  return out;
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
/** Two-day average against the median of the four weeks before, or null when too little is known. */
export function ratio(series, d) {
  if (!(d in series) || !(d - 1 in series)) return null;
  const past = []; for (let i = 3; i <= 30; i++) if (d - i in series) past.push(series[d - i]);
  if (past.length < 20) return null;
  const usual = median(past);
  return usual >= MIN_USERS ? { r: (series[d] + series[d - 1]) / 2 / usual, usual } : null;
}
/** The same for the middle country of the world. Tor's counting shifts everywhere at once now and then, and that is no country's outage. */
export function world(all, d) {
  const v = Object.values(all).map((s) => ratio(s, d)?.r).filter((x) => x != null);
  return v.length >= 40 ? median(v) : null;
}
/** 'drop' | 'normal' | 'unknown' for one country and day. `calm(d)` says whether the world count was steady over the past month. */
export function judge(all, c, d, w = (x) => world(all, x)) {
  const x = all[c] && ratio(all[c], d);
  if (!x) return { state: 'unknown' };
  for (let i = 0; i <= 30; i++) { const v = w(d - i); if (v != null && !(v >= STEADY[0] && v <= STEADY[1])) return { state: 'unknown' }; }
  const now = w(d); if (now == null) return { state: 'unknown' };
  return { state: x.r < DROP && x.r / now < DROP ? 'drop' : 'normal', share: x.r / now, usual: x.usual };
}
export function records(all, now) {
  let latest = 0; for (const s of Object.values(all)) for (const d of Object.keys(s)) if (+d > latest) latest = +d;
  if (now / DAY - latest > 6) throw new Error(`newest Tor Metrics day is ${day(latest * DAY)}`);
  const memo = new Map(), w = (x) => { if (!memo.has(x)) memo.set(x, world(all, x)); return memo.get(x); };
  const states = {}, out = [];
  for (const [c, [name, lat, lon]] of Object.entries(COUNTRIES)) {
    const j = judge(all, c, latest, w); states[name] = j.state;
    if (j.state !== 'drop') continue;
    out.push({ kind: 'internet_drop', situation: null, label: `Internet use in ${name} fell suddenly`, place: name, lat, lon, time: new Date((latest + 1) * DAY - 1000).toISOString(), value: `${Math.round(j.share * 100)}% of the usual number of Tor users`,
      normal: `About ${Math.round(j.usual).toLocaleString('en-US')} a day over the four weeks before`, supports: true, source: 'Tor Metrics (CC0)', url: `https://metrics.torproject.org/userstats-relay-country.html?country=${c}`,
      falseAlarms: 'Power cuts, protests, exams and new blocking of Tor look the same. In past wars it came after the first strikes, not before.' });
  }
  return { day: day(latest * DAY), states, records: out };
}
