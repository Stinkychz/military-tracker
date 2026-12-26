// Finds what has gone missing against its own past. Pure functions: recorded days in, findings out.
// Silence alone means little. A holiday empties the sky, a receiver drops out, one aircraft goes into the workshop.
// So each aircraft is compared with how often it used to be heard, corrected for how busy everything else was that day.
import { km } from '../lib/geo.mjs';

export const RULES = {
  minDays: 21,        // recorded days needed before anything can be called unusual
  window: 3,          // a group is judged over the last three recorded days
  groupMin: 5,        // a group must have been expected to show at least this many aircraft
  groupShare: 0.4,    // show at most this share of them
  groupChance: 1e-4,  // and be this unlikely by luck alone
  regular: 0.15,      // heard on at least this share of days to count as a regular
  soloHeard: 8,       // a single aircraft needs this many earlier days heard
  soloMinSilent: 7,
  soloGap: 1.5,       // silent this many times longer than ever before
  soloChance: 1e-5,   // and this unlikely if it were flying as usual
};
const ORDINARY = {
  group: ['A volunteer receiver near their base has stopped', 'The unit is on leave, or its aircraft are grounded for a check', 'They are flying with transponders off for training', 'They moved somewhere no receiver reaches'],
  solo: ['It is in maintenance or storage', 'It moved somewhere no receiver reaches', 'Its transponder address changed'],
};
const mean = (l) => l.reduce((s, x) => s + x, 0) / Math.max(1, l.length);
const top = (l) => { const n = new Map(); for (const x of l) if (x) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };

/** The chance that no more than k of these happen, when each has its own chance. */
export function atMost(chances, k) {
  let d = [1];
  for (const p of chances) { const e = new Array(Math.min(d.length + 1, k + 1)).fill(0); d.forEach((x, i) => { e[i] += x * (1 - p); if (i < k) e[i + 1] += x * p; }); d = e; }
  return d.reduce((s, x) => s + x, 0);
}
/**
 * days: [{day, seen: Map(id -> {country, type, name, lat, lon})}] complete recorded days, oldest first.
 * since: ids heard after the last of those days, so nothing already back is called missing.
 */
export function findMissing(days, since = new Set(), R = RULES) {
  const n = days.length;
  if (n < R.minDays) return { state: 'learning', days: n, need: R.minDays, items: [] };
  const units = new Map();
  days.forEach(({ seen }, i) => {
    for (const [id, m] of seen) {
      let u = units.get(id);
      if (!u) units.set(id, (u = { id, on: new Set(), spots: [] }));
      u.on.add(i); u.country = m.country || u.country || ''; u.type = m.type || u.type || ''; u.name = m.name || u.name || ''; u.last = m;
      if (Number.isFinite(m.lat)) u.spots.push(`${Math.round(m.lat)},${Math.round(m.lon)}`);
    }
  });
  for (const u of units.values()) u.home = top(u.spots);
  const size = (keep) => days.map(({ seen }) => { let c = 0; for (const [id, m] of seen) if (keep(id, m)) c++; return c; });
  const all = size(() => true), byCountry = new Map();
  /** How busy each day was compared with an ordinary one, leaving out the group being judged. Its own country if that is large enough. */
  const busy = (country, group) => {
    if (!byCountry.has(country)) byCountry.set(country, size((id) => units.get(id).country === country));
    const own = byCountry.get(country), out = (l) => l.map((c, i) => c - group.reduce((s, u) => s + u.on.has(i), 0));
    let l = out(own); if (mean(l) < 30) l = out(all);
    const base = mean(l); return l.map((c) => (base ? c / base : 1));
  };
  // Rates come from the days before the window, so the silence being judged doesn't hide itself.
  const chance = (u, act, from, to) => {
    let heard = 0, could = 0; for (let i = 0; i < n; i++) if (i < from || i > to) { heard += u.on.has(i); could += act[i]; }
    const r = could ? heard / could : 0; let none = 1;
    for (let i = from; i <= to; i++) none *= 1 - Math.min(0.98, r * act[i]);
    return none;
  };
  const judge = (group, act, from) => {
    const to = from + R.window - 1;
    const show = group.map((u) => 1 - chance(u, act, from, to));
    return { show, expected: show.reduce((s, p) => s + p, 0), seen: group.filter((u) => { for (let i = from; i <= to; i++) if (u.on.has(i)) return true; return false; }).length };
  };

  const start = n - R.window, items = [], taken = new Set();
  const regular = [...units.values()].filter((u) => { let h = 0; for (const i of u.on) if (i < start) h++; return h / start >= R.regular && h >= 4; });
  const groups = new Map();
  for (const u of regular) if (u.type) for (const k of [`home|${u.country}|${u.type}|${u.home}`, `type|${u.country}|${u.type}`]) groups.set(k, [...(groups.get(k) || []), u]);
  for (const [k, g] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) { // "home" sorts first: the narrower group is the better description
    if (g.length < R.groupMin) continue;
    const act = busy(g[0].country, g), now = judge(g, act, start);
    // Being heard since the window closed counts as seen.
    const back = g.filter((u) => since.has(u.id) && ![...u.on].some((i) => i >= start)).length; now.seen += back;
    const share = now.seen / now.expected;
    if (now.expected < R.groupMin || share > R.groupShare || atMost(now.show, now.seen) > R.groupChance) continue;
    const past = []; for (let f = 0; f + R.window <= start; f++) { const p = judge(g, act, f); if (p.expected >= R.groupMin / 2) past.push(p.seen / p.expected); }
    const worst = Math.min(...past);
    if (past.length < 10 || share >= worst) continue;
    const gone = g.filter((u) => !since.has(u.id) && ![...u.on].some((i) => i >= start));
    if (gone.filter((u) => taken.has(u.id)).length > gone.length / 2) continue;
    gone.forEach((u) => taken.add(u.id));
    const [kind, country, type, home] = k.split('|'), at = kind === 'home' && home ? home.split(',').map(Number) : null;
    items.push({ id: `group-${k.replace(/[^\w-]+/g, '_')}-${days[start].day}`, kind: 'group_missing', category: 'aircraft', country, type, count: gone.length, of: g.length, lat: at?.[0] ?? null, lon: at?.[1] ?? null, radiusKm: at ? 80 : null,
      strength: share < 0.2 && now.expected >= 8 ? 'strong' : 'moderate', since: days[start].day, ids: gone.map((u) => u.id),
      title: `${gone.length} of ${g.length} ${type} aircraft that usually fly are silent together`,
      evidence: [`About ${Math.round(now.expected)} should have been heard over the last ${R.window} recorded days, allowing for how busy other aircraft were. ${now.seen} ${now.seen === 1 ? 'was' : 'were'}.`, `The quietest earlier ${R.window} days still showed ${Math.round(worst * 100)}% of what was expected. This shows ${Math.round(share * 100)}%.`], ordinary: ORDINARY.group });
  }
  for (const u of units.values()) {
    const on = [...u.on].sort((a, b) => a - b), last = on.at(-1), silent = n - 1 - last;
    if (since.has(u.id) || taken.has(u.id) || on.length < R.soloHeard || silent < R.soloMinSilent) continue;
    let longest = 0; for (let i = 1; i < on.length; i++) longest = Math.max(longest, on[i] - on[i - 1] - 1);
    if (silent < longest * R.soloGap) continue;
    const act = busy(u.country, [u]);
    let could = 0; for (let i = on[0]; i <= last; i++) could += act[i];
    let none = 1; for (let i = last + 1; i < n; i++) none *= 1 - Math.min(0.98, (on.length / could) * act[i]);
    if (none > R.soloChance) continue;
    items.push({ id: `solo-${u.id}-${days[last].day}`, kind: 'unit_missing', category: 'aircraft', country: u.country, type: u.type, count: 1, of: 1, lat: u.last.lat ?? null, lon: u.last.lon ?? null, radiusKm: null, strength: 'weak', since: days[last].day, ids: [u.id],
      title: `${u.name || u.id} (${u.type || 'type unknown'}) has not been heard for ${silent} recorded days`,
      evidence: [`It was heard on ${on.length} of the ${last - on[0] + 1} recorded days before that, and was never silent for more than ${longest}.`], ordinary: ORDINARY.solo });
  }
  const rank = { strong: 0, moderate: 1, weak: 2 };
  return { state: 'working', days: n, need: R.minDays, items: items.sort((a, b) => rank[a.strength] - rank[b.strength] || b.count - a.count) };
}

const DAY = 86400e3;
/** Ships and submarines are only seen when somebody reports them, so each is judged against the gaps between its own dated reports. */
export function overdueShips(units, now) {
  const out = [];
  for (const u of units) {
    if (/^sub/i.test(u.type || '') || u.category === 'submarines') continue; // silence is what submarines do
    const t = [...new Set((u.dates || []).map((d) => Math.floor(Date.parse(d) / DAY)))].filter(Number.isFinite).sort((a, b) => a - b);
    if (t.length < 5) continue;
    let longest = 0; for (let i = 1; i < t.length; i++) longest = Math.max(longest, t[i] - t[i - 1]);
    const silent = Math.floor(now / DAY) - t.at(-1);
    if (silent < 30 || silent < longest * 2) continue;
    out.push({ ...u, silent, longest, seen: t.length, since: new Date(t.at(-1) * DAY).toISOString().slice(0, 10) });
  }
  const ordinary = ['It is in port and nobody has written about it', 'The source that used to report it has stopped or changed', 'It is on a normal patrol'];
  const by = new Map(); for (const u of out) { const k = `${u.country}|${u.home || u.type}`; by.set(k, [...(by.get(k) || []), u]); }
  const items = [];
  for (const [k, g] of by) {
    const near = g.filter((u) => Math.abs(Date.parse(u.since) - Date.parse(g[0].since)) <= 14 * DAY);
    if (near.length >= 3) items.push({ id: `ships-${k.replace(/[^\w-]+/g, '_')}-${near[0].since}`, kind: 'group_missing', category: 'ships', country: near[0].country, type: near[0].type, count: near.length, of: near.length, lat: null, lon: null, radiusKm: null, strength: 'moderate', since: near[0].since, ids: near.map((u) => u.id),
      title: `${near.length} ships from ${k.split('|')[1]} have dropped out of reports together`, evidence: near.map((u) => `${u.name}: last reported ${u.since}, never more than ${u.longest} days apart before.`), ordinary });
    for (const u of near.length >= 3 ? g.filter((x) => !near.includes(x)) : g) items.push({ id: `ship-${u.id}-${u.since}`, kind: 'unit_missing', category: 'ships', country: u.country, type: u.type, count: 1, of: 1, lat: u.lat ?? null, lon: u.lon ?? null, radiusKm: null, strength: 'weak', since: u.since, ids: [u.id],
      title: `${u.name} has not been reported for ${u.silent} days`, evidence: [`Reported ${u.seen} times before, never more than ${u.longest} days apart.`], ordinary });
  }
  return items;
}

/** The named base nearest to a point, if one is close. */
export const baseNear = (bases, lat, lon, max = 90) => bases.map((b) => [km(lat, lon, b.lat, b.lon), b]).filter(([d]) => d <= max).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
