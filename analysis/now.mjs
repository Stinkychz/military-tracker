// "Where things stand now": the part of each conflict page that rewrites itself after every recording, by fixed rules.
// It only repeats what was recorded, with its date. It never judges what a side intends; that is the dated, written part.
import { attacks } from '../buildup/outlook/gravity.mjs';
import { km } from '../recorder/lib/geo.mjs';

export const RULES = {
  weekDays: 7, changeDays: 14,
  airKm: 300, airDays: 28, airMin: 3, airFreshDays: 4, // aircraft are compared only between complete days from the archive
  shipKm: 500, shipDays: 14, keepDays: 60,
};
const DAY = 864e5, iso = (t) => new Date(t).toISOString(), key = (t) => iso(t).slice(0, 10), at = (d) => Date.parse(String(d).slice(0, 10) + 'T00:00:00Z');
const short = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), regions = new Intl.DisplayNames('en', { type: 'region' });
export const day = (d) => short.format(at(d));
const name = (c) => { try { return regions.of(c); } catch { return c; } }, n = (x) => Math.round(x).toLocaleString('en-US');
const plural = (k, one, many = one + 's') => `${n(k)} ${k === 1 ? one : many}`, list = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const cap = (s) => s.replace(/^./, (c) => c.toUpperCase()), low = (s) => s.replace(/^[A-Z](?=[a-z ])/, (c) => c.toLowerCase());
const first = (s) => { const x = s.replace(/\b(\d{4}-\d\d-\d\d)\b/g, (d) => day(d)).split(/(?<=(?:\w{2}|\d)[.!?])\s+(?=[A-Z])/)[0].replace(/\.$/, ''); return x.length > 220 ? `${x.slice(0, 220).replace(/\s+\S*$/, '')}…` : x; };
const LANDLOCKED = new Set(['AF', 'BF', 'ET', 'ML', 'NE', 'SS', 'TD']);
const FIGHTING = new Set(['war', 'active']);
const FORCES = { tanker: 'refueling tankers', airlift: 'cargo planes', bomber: 'bombers', fighter: 'fighters', carrier: 'aircraft carriers', amphib: 'landing ships', warship: 'warships', sub: 'submarines' };

/** How many of the last 7 days had a report of force, beside the 7 before once reports were collected for both. */
export function pace(c, reports, since, now, R = RULES) {
  const days = [...new Set(attacks(c.id, reports, now).map((e) => e.date))].filter((d) => d <= key(now)).sort(), edge = key(now - R.weekDays * DAY), edge2 = key(now - 2 * R.weekDays * DAY);
  const week = days.filter((d) => d > edge).length, before = days.filter((d) => d > edge2 && d <= edge).length, fighting = FIGHTING.has(c.status);
  const known = since && since <= edge2;
  if (week) return { week, before: known ? before : null, last: days.at(-1), text: `Collected reports show ${fighting ? 'attacks' : 'weapons fired or other force'} on ${week} of the last ${R.weekDays} days${known ? `, and on ${before} of the ${R.weekDays} before` : ''}.${fighting && week < 4 ? ' Many attacks are missed.' : ''}` };
  return { week, before: known ? before : null, last: days.at(-1) || null, text: `No report of ${fighting ? 'an attack' : 'weapons fired or other force'} was collected in the last ${R.weekDays} days${days.length ? `. The latest was on ${day(days.at(-1))}` : ''}. That does not prove it is calm.` };
}

/** Newest dated events, newest first. A reviewed entry comes before an automatic one of the same day. */
export function latest(c, events, now, R = RULES) {
  const own = c.latest?.date && c.latest.text ? [{ kind: 'event', date: c.latest.date, text: first(c.latest.text), source: c.latest.source, url: c.latest.url, by: null, unreviewed: true }] : [];
  const dated = events.filter((e) => e.conflictId === c.id && e.title && at(e.date) <= now && now - at(e.date) < R.changeDays * DAY)
    .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')) || !!a.auto - !!b.auto)
    .map((e) => ({ kind: 'event', date: e.date, text: e.title, source: e.source, url: e.url, by: e.claimedBy || null, unreviewed: e.reviewed === false }));
  // The newest collected report leads only when nothing on the timeline is as new.
  return own.length && at(own[0].date) <= now && now - at(own[0].date) < R.changeDays * DAY && !(dated[0]?.date >= own[0].date) ? [...own, ...dated] : dated;
}

/** Remembers when each sign was seen to change, and each day's force counts. "No data" is never a change. */
export function remember(book, id, signs, rows, now, R = RULES) {
  const today = key(now), s = { ...(book.signs?.[id] || {}) }, k = { ...(book.counts?.[id] || {}) };
  for (const x of signs) {
    if (x.byHand || x.state === 'no data') continue;
    const was = s[x.id];
    if (!was) s[x.id] = { state: x.state }; else if (was.state !== x.state) s[x.id] = { state: x.state, since: today };
  }
  for (const g of Object.keys(s)) if (!signs.some((x) => x.id === g)) delete s[g];
  for (const r of rows) if (Number.isFinite(r.estimate)) {
    const id2 = `${r.kind}, ${r.place}`, old = (k[id2] || []).filter((p) => p[0] !== today && now - at(p[0]) < R.keepDays * DAY);
    k[id2] = [...old, [today, r.estimate]];
  }
  return { ...book, v: 1, signs: { ...book.signs, [id]: s }, counts: Object.keys(k).length ? { ...book.counts, [id]: k } : book.counts || {} };
}

/** The recorded counts of forces for a watched situation, each with its count of a week ago once there is one. */
export function counted(rows, past = {}, now, R = RULES) {
  return rows.filter((r) => FORCES[r.kind] && (r.count > 0 || r.estimate > 0 || r.flying?.length >= 3)).map((r) => {
    const old = (past[`${r.kind}, ${r.place}`] || []).filter((p) => at(p[0]) <= at(key(now)) - R.weekDays * DAY).at(-1), full = Number.isFinite(r.estimate);
    const moved = old && full && Math.abs(old[1] - r.estimate) >= Math.max(2, 0.25 * Math.max(old[1], r.estimate));
    return { kind: r.kind, label: `${cap(FORCES[r.kind])}, ${r.place}`, text: `${full ? `About ${n(r.estimate)}${r.low !== r.high ? ` (${n(r.low)} to ${n(r.high)})` : ''}, ${n(r.count)} confirmed.` : `${n(r.count)} confirmed. The full number can't be worked out.`}${!full && r.flying?.length >= 3 ? ` Another ${n(r.flying.length)} were last heard flying over the area in the past 3 days, and where they landed was not heard.` : ''}${moved ? ` It was about ${n(old[1])} on ${day(old[0])}.` : ''}`,
      brief: full && r.estimate >= 3 ? `about ${n(r.estimate)} ${FORCES[r.kind]} ${/^within/.test(r.place) ? r.place : `in ${r.place}`}` : !full && r.flying?.length >= 3 ? `${n(r.flying.length)} ${FORCES[r.kind]} last heard flying over ${r.place}` : null, at: r.asOf, source: r.source, url: r.url };
  });
}

/** heardNear for the last complete days, reading only days not worked out before. A conflict whose zones changed starts again. */
export function heard(conflicts, dates, load, cache = {}, R = RULES) {
  const want = dates.slice(-R.airDays - 1), out = {}, todo = new Map();
  for (const c of conflicts) {
    const zones = JSON.stringify((c.zones || []).map((z) => [z.lat, z.lon, z.radiusKm])), kept = cache[c.id]?.zones === zones ? cache[c.id].days.filter((r) => want.includes(r[0])) : [];
    out[c.id] = { zones, days: kept };
    for (const d of want) if (!kept.some((r) => r[0] === d)) todo.set(d, [...(todo.get(d) || []), c]);
  }
  for (const [d, cs] of todo) { const files = load(d); if (files.length) for (const [id, rows] of Object.entries(heardNear(cs, [[d, files]], R))) out[id].days.push(...rows); }
  for (const x of Object.values(out)) x.days.sort((a, b) => a[0].localeCompare(b[0]));
  return out;
}
/** Per complete day, the military aircraft heard near each conflict. `days` is [[date, assets], ...] with assets as in the tracks files. */
export function heardNear(conflicts, days, R = RULES) {
  const areas = conflicts.map((c) => [c.id, (c.zones?.length ? c.zones : [c]).map((z) => { const r = (z.radiusKm || 0) + R.airKm; return [z.lat, z.lon, r, r / 111]; })]), out = Object.fromEntries(conflicts.map((c) => [c.id, []]));
  for (const [date, files] of days) {
    const seen = new Map(areas.map(([id]) => [id, new Map()]));
    for (const assets of files) for (const [id, a] of Object.entries(assets)) if (id.startsWith('ac-')) for (const [cid, zones] of areas) {
      const m = seen.get(cid);
      if (!m.has(id) && a.p.some((p) => p[1] != null && zones.some(([lat, lon, r, deg]) => Math.abs(p[1] - lat) < deg && km(p[1], p[2], lat, lon) <= r))) m.set(id, a.country || '');
    }
    for (const [cid, m] of seen) { const by = {}; for (const c of m.values()) if (c) by[c] = (by[c] || 0) + 1; out[cid].push([date, m.size, by]); }
  }
  return out;
}
export function aircraft(rows, now, R = RULES) {
  const l = rows?.at(-1), old = (rows || []).slice(0, -1).map((r) => r[1]).sort((a, b) => a - b), q = (p) => old[Math.round(p * (old.length - 1))];
  if (!l || old.length < 14 || now - at(l[0]) > R.airFreshDays * DAY) return null;
  if (q(0.5) < R.airMin) return { label: 'Military aircraft in the air', text: 'Too few can be heard here to count. That says nothing about how many are flying.', none: true };
  const [lo, hi] = [q(0.1), q(0.9)], word = l[1] > hi ? 'more than on most days' : l[1] < lo ? 'fewer than on most days' : 'an ordinary number', top = Object.entries(l[2]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return { label: 'Military aircraft in the air', text: `${n(l[1])} heard within about ${R.airKm} km on ${day(l[0])}, ${word}. Usual: ${n(lo)} to ${n(hi)} a day.${top.length ? ` Most: ${top.map(([c, k]) => `${name(c)} ${n(k)}`).join(', ')}.` : ''} Many fly without broadcasting.`, unusual: l[1] > hi || l[1] < lo, at: l[0], source: 'adsb.lol daily archive', url: 'https://www.adsb.lol/' };
}

/** Warships with a dated place near the conflict. Each ship counts once, at its newest place. */
export function warships(c, ships, now, R = RULES) {
  const zones = c.zones?.length ? c.zones : [c], near = ships.filter((s) => ['carrier', 'amphib', 'surface', 'sub'].includes(s.kind) && now - at(s.t) < R.shipDays * DAY && at(s.t) <= now && (s.radiusKm || 0) <= R.shipKm && zones.some((z) => km(z.lat, z.lon, s.lat, s.lon) <= (z.radiusKm || 0) + R.shipKm));
  if (!near.length || LANDLOCKED.has(c.countries?.[0])) return null;
  const by = {}; for (const s of near) by[s.country] = (by[s.country] || 0) + 1;
  const newest = near.reduce((a, b) => (b.t > a.t ? b : a));
  return { label: 'Warships reported nearby', text: `${plural(near.length, 'warship')} placed within about ${R.shipKm} km in the last ${R.shipDays} days: ${Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${name(k)} ${v}`).join(', ')}. Ships that nobody reported are missing.`, at: newest.t, source: newest.source, url: newest.url };
}

/** Published totals of the states involved, for scale. */
export function strength(c, { people, cover, fleets }) {
  const span = (x) => (x.lo === x.hi ? n(x.hi) : `${n(x.lo)} to ${n(x.hi)}`);
  return (c.countries || []).slice(0, 4).flatMap((k) => {
    const p = people?.countries?.find?.((x) => x.country === k), t = cover?.countries?.[k]?.tanks, f = fleets?.fleets?.find((x) => x.country === k)?.rows.filter((r) => ['fighter', 'attack', 'bomber'].includes(r.kind) && r.count > 0).reduce((s, r) => s + r.count, 0);
    const parts = [p?.active?.hi ? `${span(p.active)} active troops` : '', t?.hi ? `${span(t)} tanks` : '', f ? `${n(f)} combat aircraft` : ''].filter(Boolean);
    return parts.length ? [{ country: k, label: name(k), text: `${cap(list(parts))}.` }] : [];
  });
}

/** Everything above for one conflict. `lead` is the short read at the top, one sentence per fact. */
export function standing(c, d, now, R = RULES) {
  const o = d.outlook?.find((x) => x.conflictId === c.id), signs = (d.signs || []).filter((s) => !s.byHand), on = signs.filter((s) => s.state === 'seen'), mem = d.book?.signs?.[c.id] || {};
  const stopped = Number.isFinite(d.lastOk) && now - d.lastOk > 2 * DAY;
  const p = stopped ? { text: `Reports have not been collected since ${day(iso(d.lastOk))}, so newer attacks would not show here.` } : pace(c, d.reports, d.since, now, R), events = latest(c, d.events, now, R), rows = counted(d.rows || [], d.book?.counts?.[c.id], now, R), top = o && at(o.windowEnds) > now && !(now - Date.parse(d.outlookAt) > R.changeDays * DAY) ? o.lead || o.outcomes?.[0] : null, blind = signs.filter((s) => s.state === 'no data').length;
  const flips = signs.filter((s) => mem[s.id]?.since && now - at(mem[s.id].since) < R.changeDays * DAY).map((s) => ({ kind: 'sign', date: mem[s.id].since, text: mem[s.id].state === 'seen' ? `Warning sign seen: ${low(s.label)}` : `Warning sign no longer seen: ${low(s.label)}`, source: s.source || null, url: s.url || null }));
  const status = c.auto?.includes?.('status') && now - at(c.asOf) < R.changeDays * DAY ? [{ kind: 'status', date: c.asOf, text: 'Status raised to active fighting, because several outlets reported force', source: c.source, url: c.url }] : [];
  const changes = [...status, ...flips, ...events.slice(0, 8)].sort((a, b) => b.date.localeCompare(a.date)), fresh = flips.filter((f) => f.text.startsWith('Warning sign seen')).length;
  const brief = rows.map((r) => r.brief).filter(Boolean).slice(0, 2), air = aircraft(d.heard?.[c.id]?.days, now, R), sea = rows.some((r) => ['carrier', 'amphib', 'warship', 'sub'].includes(r.kind)) ? null : warships(c, d.ships || [], now, R);
  const newest = events[0] ? `Newest event, ${day(events[0].date)}: ${events[0].text}.`.replace(/([.!?…])\.$/, '$1') : '', nearby = brief.length ? `Counted nearby: ${list(brief)}.` : '';
  const odd = (d.findings || []).map((f) => `Unusual: ${low(f.title)}${Number.isFinite(f.normal) ? `, against a normal ${n(f.normal)}` : ''}.`).join(' ');
  // Steady fighting is the news by itself. Otherwise the newest event says more than a count of days.
  const lead = [...(stopped || p.week >= 4 ? [p.text, newest, odd, nearby] : [newest, odd, nearby, p.text]),
    signs.length && blind === signs.length ? 'No warning sign can be read right now.' : signs.length ? `${on.length ? `${on.length} of` : 'None of the'} ${signs.length} warning signs ${on.length > 1 ? 'are' : 'is'} seen${fresh ? `, ${fresh} of them new in the last two weeks` : ''}${blind ? `, but ${blind} can't be read right now` : ''}.` : '',
    top ? `Most likely by ${day(o.lead?.ends || o.windowEnds)}: ${low(top.label.replace(/: [\d,]+ to .*|: (under|over) .*/, ''))}, ${top.p < 0.05 ? 'under 5%' : `${Math.round(top.p * 100)}%`}.` : ''].filter(Boolean);
  return { asOf: iso(now), lead: lead.join(' '), changes, near: [...rows.map(({ brief: _, ...r }) => r), air, sea].filter(Boolean), strength: strength(c, d) };
}
