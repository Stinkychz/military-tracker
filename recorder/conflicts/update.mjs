// Keeps the conflict layer current without anyone editing it. Fixed rules lay the collected reports (latest.json) over the
// reviewed files in data/: conflicts.json and conflict-events.json. Same input, same output; nothing is remembered between runs.
// Everything a rule adds carries `auto`, and `reviewed` says when the rest was last checked.
import { km } from '../lib/geo.mjs';
import { NOT_YET } from '../alerts/rules.mjs';

export const RULES = {
  risePeriodDays: 7, riseDays: 2, riseOutlets: 2, // tension or ceasefire turns active: reports of force on 2 days, from 2 outlets, within a week
  fallDays: 30,                                   // and goes back to the reviewed status after this long without one
  zoneDays: 14, zoneReports: 2, zoneKm: 40,       // reports close together, outside every known zone, add a zone
  newDays: 14, newReports: 3,                     // reports of military force on a topic nobody listed add a conflict
  quietDays: 7,                                   // no report and no review for this long: `quiet`. Silence is never read as peace.
};
const DAY = 864e5;
const FORCE = /\b(air ?strikes?|drone strikes?|strikes? (on|in|against|at|near|kills?)|struck|attack(s|ed)?|bomb(s|ed|ings?)|missiles?|shell(s|ed|ing)|invad(es|ed)|invasion|raid(s|ed)?|shoots? down|shot down|sinks?|sank|open(s|ed) fire|storm(s|ed)?|clash(es|ed)?)\b/i;
const MILITARY = /\b(air ?strikes?|missiles?|artillery|shelling|troops|soldiers|army|armed forces|military|navy|air force|warships?|warplanes)\b/i;
const at = (day) => Date.parse(day + 'T00:00:00Z');
const outlet = (r) => { try { return new URL(r.sources[0].url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const placed = (r) => Number.isFinite(r.lat) && Number.isFinite(r.lon) && r.radiusKm > 0;
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const brief = (s, n = 70) => (s.length <= n ? s.replace(/\.$/, '') : s.slice(0, n).replace(/\s+\S*$/, '').replace(/[\s,;:–-]+$/, '') + '…');
const cite = (r) => ({ source: r.sources[0].source, url: r.sources[0].url, date: r.date });

export const isForce = (r) => FORCE.test(r.text) && !NOT_YET.test(r.text);

/** True if some week holds reports of force on enough days and from enough outlets. */
function risen(force, R) {
  return force.some((first) => {
    const week = force.filter((r) => at(r.date) >= at(first.date) && at(r.date) < at(first.date) + R.risePeriodDays * DAY);
    return new Set(week.map((r) => r.date)).size >= R.riseDays && new Set(week.map(outlet)).size >= R.riseOutlets;
  });
}

/** Groups of nearby reports, each around its best-placed one. */
function clusters(reports, R) {
  const out = [];
  for (const r of [...reports].sort((a, b) => a.radiusKm - b.radiusKm)) {
    const c = out.find((x) => km(x.r.lat, x.r.lon, r.lat, r.lon) <= R.zoneKm);
    if (c) c.n++; else out.push({ r, n: 1 });
  }
  return out;
}
const zone = ({ r }, last) => ({ name: r.place, lat: r.lat, lon: r.lon, radiusKm: Math.max(15, r.radiusKm), status: 'active', auto: true, lastReport: last });

export function update(conflicts, events, reports, now = Date.now(), R = RULES) {
  const age = (day) => (now - at(day)) / DAY;
  const all = reports.filter((r) => r.sources?.length).sort((a, b) => b.date.localeCompare(a.date));
  const out = conflicts.map((c) => {
    const mine = all.filter((r) => r.conflictId === c.id), force = mine.filter(isForce);
    const last = mine[0];
    const res = { ...c, reviewed: c.asOf, auto: [], quiet: age(c.asOf) > R.quietDays && !(last && age(last.date) <= R.quietDays) };
    if (last) res.latest = { text: last.text, ...cite(last) };
    // Reports up to the review were already weighed in it.
    const since = force.filter((r) => r.date > c.asOf);
    if (['tension', 'ceasefire'].includes(c.status) && since.length && age(since[0].date) <= R.fallDays && risen(since, R)) {
      Object.assign(res, { status: 'active', reviewedStatus: c.status, ...cite(since[0]), asOf: since[0].date });
      delete res.date;
      res.summary = `Changed automatically from ${c.status} to active because several news outlets reported force. Latest: ${since[0].text} Before that, as reviewed on ${c.asOf}: ${c.summary}`;
      res.auto.push('status');
    }
    const outside = force.filter((r) => placed(r) && age(r.date) <= R.zoneDays && !c.zones.some((z) => km(z.lat, z.lon, r.lat, r.lon) <= z.radiusKm + r.radiusKm));
    const added = clusters(outside, R).filter((x) => x.n >= R.zoneReports).map((x) => zone(x, outside[0].date));
    if (added.length) { res.zones = [...c.zones, ...added]; res.auto.push('zones'); }
    return res;
  });

  const topics = new Map();
  for (const r of all) {
    const t = r.topic?.at(-1);
    if (r.conflictId || !t || age(r.date) > R.newDays || !isForce(r) || !MILITARY.test(r.text)) continue;
    topics.set(t, [...(topics.get(t) || []), r]);
  }
  const newId = new Map();
  for (const [name, rs] of topics) {
    const spots = clusters(rs.filter(placed), R);
    if (rs.length < R.newReports || !risen(rs, R) || !spots.length) continue;
    const id = 'auto-' + slug(name);
    newId.set(name, id);
    out.push({
      id, name, status: 'active', parties: [], countries: [], lat: spots[0].r.lat, lon: spots[0].r.lon, zones: spots.map((x) => zone(x, rs[0].date)),
      summary: `Added automatically because several news outlets reported military force. Nobody has reviewed it. Latest: ${rs[0].text}`,
      asOf: rs[0].date, reviewed: null, confidence: 'low', source: cite(rs[0]).source, url: cite(rs[0]).url, sources: rs.slice(0, 3).map(cite),
      latest: { text: rs[0].text, ...cite(rs[0]) }, auto: ['conflict'], quiet: false,
    });
  }

  const from = events.reduce((m, e) => (e.date > m ? e.date : m), '');
  const known = events.map((e) => ({ ...e, reviewed: true }));
  const extra = [];
  for (const r of all) {
    const conflictId = r.conflictId || newId.get(r.topic?.at(-1));
    if (!conflictId || r.date < from || !placed(r) || !isForce(r)) continue;
    // A reviewed event nearby on the same or the next day is most likely the same one.
    if (events.some((e) => e.conflictId === conflictId && Math.abs(at(e.date) - at(r.date)) <= DAY && km(e.lat, e.lon, r.lat, r.lon) < 100)) continue;
    extra.push({
      id: 'auto-' + r.id, conflictId, date: r.date, time: '', type: 'report', title: brief(r.text), note: r.text, lat: r.lat, lon: r.lon,
      precision: r.radiusKm <= 15 ? 'reported' : 'area', radiusKm: r.radiusKm, place: r.place, claimedBy: '', confidence: 'low',
      source: r.sources[0].source, url: r.sources[0].url, auto: true, reviewed: false, credit: 'Wikipedia contributors, CC BY-SA 4.0', creditUrl: r.page,
    });
  }
  return { conflicts: out, events: [...known, ...extra].sort((a, b) => b.date.localeCompare(a.date)) };
}
