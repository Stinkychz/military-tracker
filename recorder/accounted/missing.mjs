// Finds what has gone missing against its own past. Pure functions: recorded days in, findings out.
// Silence alone means little. A holiday empties the sky, a receiver drops out, one aircraft goes into the workshop.
// So each aircraft is compared with how often it used to be heard, corrected for days off and for how busy everything else was.
// Replayed on 45 real days, silence in one aircraft turned out to be common, so a single one needs a far longer silence than a group.
import { km } from '../lib/geo.mjs';

export const RULES = {
  minDays: 21,        // recorded days needed before anything can be called unusual
  window: 3,          // a group is judged over the last three recorded days
  groupMin: 5,        // a group must have been expected to show at least this many aircraft
  groupShare: 0.4,    // show at most this share of them
  groupChance: 1e-4,  // and be this unlikely by luck alone
  regular: 0.15,      // heard on at least this share of days to count as a regular
  soloHeard: 12,      // a single aircraft needs this many earlier days heard
  soloRate: 0.6,      // on at least this share of them, so it flew nearly every working day
  soloMinSilent: 15,
  soloGap: 3,         // silent this many times longer than ever before
  holiday: 0.65,      // a day this far below a normal one of its kind is a holiday, and is left out
  maxPause: 4,        // days in a row of holiday before judging stops until flying is back to normal
};
const ORDINARY = {
  group: ['Bad weather or a stand-down kept them on the ground', 'A volunteer receiver near their base has stopped', 'The unit or school is on leave, or its aircraft are grounded for a check', 'They are flying with transponders off for training', 'They moved somewhere no receiver reaches'],
  solo: ['It is in maintenance or storage', 'It moved somewhere no receiver reaches', 'Its transponder address changed'],
};
const mean = (l) => l.reduce((s, x) => s + x, 0) / Math.max(1, l.length);
const top = (l) => { const n = new Map(); for (const x of l) if (x) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };

const median = (l) => { const a = [...l].sort((x, y) => x - y), m = a.length >> 1; return a.length ? (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) : 0; };
/** Learns which weekdays are days off and which dates are holidays from the counts alone, since both differ by country. counts: [[day, n]]. */
export function calendar(counts, R = RULES) {
  const week = counts.map(([d]) => new Date(d + 'T00:00:00Z').getUTCDay()), count = counts.map((c) => c[1]);
  const usual = [0, 1, 2, 3, 4, 5, 6].map((w) => median(count.filter((_, i) => week[i] === w))), top = Math.max(...usual);
  const off = week.map((w) => usual[w] < top * 0.6);
  const normal = [true, false].map((o) => median(count.filter((_, i) => off[i] === o)));
  return { count, off, ordinary: count.map((_, i) => i).filter((i) => count[i] >= R.holiday * normal[off[i] ? 0 : 1]) };
}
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
  if (n < R.minDays) return { state: 'learning', days: n, need: R.minDays, holiday: [], items: [] };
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
  const all = calendar(days.map(({ day, seen }) => [day, seen.size]), R), byCountry = new Map();
  /** The working rhythm of a country, or of everybody where too few aircraft are heard to tell. */
  const rhythm = (country) => {
    if (!byCountry.has(country)) {
      const own = days.map(({ day, seen }) => { let c = 0; for (const id of seen.keys()) c += units.get(id).country === country; return [day, c]; });
      byCountry.set(country, mean(own.map((x) => x[1])) < 30 ? all : calendar(own, R));
    }
    return byCountry.get(country);
  };
  /** Ordinary days only, each with how busy others were, corrected for how much this group itself flies on days off. */
  const setting = (group) => {
    const cal = rhythm(group[0].country), idx = cal.ordinary;
    const mine = idx.map((i) => group.reduce((s, u) => s + u.on.has(i), 0)), rest = idx.map((i, k) => Math.max(1, cal.count[i] - mine[k]));
    const base = mean(rest), act = rest.map((c) => c / base);
    for (const off of [true, false]) {
      const k = idx.map((i, x) => x).filter((x) => cal.off[idx[x]] === off), could = k.reduce((s, x) => s + act[x], 0);
      const rate = could ? k.reduce((s, x) => s + mine[x], 0) / could : 1;
      for (const x of k) act[x] *= Math.max(0.01, rate);
    }
    const m = mean(act); return { idx, act: act.map((x) => x / m) };
  };
  // Rates come from the days outside the window, so the silence being judged doesn't hide itself.
  const chance = (u, { idx, act }, from, to) => {
    let heard = 0, could = 0, none = 1;
    idx.forEach((i, k) => { if (k < from || k > to) { heard += u.on.has(i); could += act[k]; } });
    const r = could ? heard / could : 0;
    for (let k = from; k <= to; k++) none *= 1 - Math.min(0.98, r * act[k]);
    return none;
  };
  const judge = (group, set, from) => {
    const to = from + R.window - 1, show = group.map((u) => 1 - chance(u, set, from, to));
    return { show, expected: show.reduce((s, p) => s + p, 0), seen: group.filter((u) => { for (let k = from; k <= to; k++) if (u.on.has(set.idx[k])) return true; return false; }).length };
  };

  const items = [], taken = new Set(), holiday = new Set();
  const usable = (country) => {
    const { ordinary } = rhythm(country);
    if (ordinary.length < R.minDays - 5) return false;
    if (n - 1 - ordinary.at(-1) <= R.maxPause) return true;
    holiday.add(country); return false;
  };
  const groups = new Map();
  for (const u of units.values()) {
    const { ordinary } = rhythm(u.country), before = ordinary.slice(0, -R.window), h = before.filter((i) => u.on.has(i)).length;
    if (!u.type || h < 4 || h / before.length < R.regular) continue;
    for (const k of [`home|${u.country}|${u.type}|${u.home}`, `type|${u.country}|${u.type}`]) groups.set(k, [...(groups.get(k) || []), u]);
  }
  for (const [k, g] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) { // "home" sorts first: the narrower group is the better description
    if (g.length < R.groupMin || !usable(g[0].country)) continue;
    const set = setting(g), start = set.idx.length - R.window, first = set.idx[start], now = judge(g, set, start);
    const seenSince = (u) => since.has(u.id) || [...u.on].some((i) => i >= first); // heard on a holiday or since the last finished day still counts
    now.seen = g.filter(seenSince).length;
    const share = now.seen / now.expected;
    if (now.expected < R.groupMin || share > R.groupShare || atMost(now.show, now.seen) > R.groupChance) continue;
    const past = []; for (let f = 0; f + R.window <= start; f++) { const p = judge(g, set, f); if (p.expected >= R.groupMin / 2) past.push(p.seen / p.expected); }
    const worst = Math.min(...past);
    if (past.length < 10 || share >= worst) continue;
    const gone = g.filter((u) => !seenSince(u));
    if (gone.filter((u) => taken.has(u.id)).length > gone.length / 2) continue;
    gone.forEach((u) => taken.add(u.id));
    const [kind, country, type, home] = k.split('|'), at = kind === 'home' && home ? home.split(',').map(Number) : null;
    items.push({ id: `group-${k.replace(/[^\w-]+/g, '_')}-${days[first].day}`, kind: 'group_missing', category: 'aircraft', country, type, count: gone.length, of: g.length, lat: at?.[0] ?? null, lon: at?.[1] ?? null, radiusKm: at ? 80 : null,
      strength: share < 0.2 && now.expected >= 8 ? 'strong' : 'moderate', since: days[first].day, ids: gone.map((u) => u.id),
      title: `${gone.length} of ${g.length} ${type} aircraft that usually fly are silent together`,
      evidence: [`About ${Math.round(now.expected)} should have been heard over the last ${R.window} ordinary recorded days, allowing for days off and how busy other aircraft were. ${now.seen} ${now.seen === 1 ? 'was' : 'were'}.`, `The quietest earlier ${R.window} days still showed ${Math.round(worst * 100)}% of what was expected. This shows ${Math.round(share * 100)}%.`], ordinary: ORDINARY.group });
  }
  for (const u of units.values()) {
    if (since.has(u.id) || taken.has(u.id) || !usable(u.country)) continue;
    const { ordinary } = rhythm(u.country), on = ordinary.map((i, k) => (u.on.has(i) ? k : -1)).filter((k) => k >= 0), last = on.at(-1), silent = ordinary.length - 1 - last;
    if (on.length < R.soloHeard || silent < R.soloMinSilent || on.length / (last - on[0] + 1) < R.soloRate || [...u.on].some((i) => i > ordinary[last])) continue;
    let longest = 0; for (let i = 1; i < on.length; i++) longest = Math.max(longest, on[i] - on[i - 1] - 1);
    if (silent < longest * R.soloGap) continue;
    items.push({ id: `solo-${u.id}-${days[ordinary[last]].day}`, kind: 'unit_missing', category: 'aircraft', country: u.country, type: u.type, count: 1, of: 1, lat: u.last.lat ?? null, lon: u.last.lon ?? null, radiusKm: null, strength: 'weak', since: days[ordinary[last]].day, ids: [u.id],
      title: `${u.name || u.id} (${u.type || 'type unknown'}) has not been heard for ${silent} ordinary recorded days`,
      evidence: [`It was heard on ${on.length} of the ${last - on[0] + 1} ordinary days before that, and was never silent for more than ${longest}.`], ordinary: ORDINARY.solo });
  }
  const rank = { strong: 0, moderate: 1, weak: 2 };
  return { state: 'working', days: n, need: R.minDays, holiday: [...holiday].filter(Boolean).sort(), items: items.sort((a, b) => rank[a.strength] - rank[b.strength] || b.count - a.count) };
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
