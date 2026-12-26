// How much of everything that exists has a place on the map. The full number comes first; the four states always add up to it.
export const FRESH = { air: 14, port: 14, sea: 30 }; // days a confirmed place stays good enough to call confirmed
const DAY = 86400e3;
export const EXISTS = new Set(['active', 'reserve', 'maintenance', 'unknown', undefined, null, '']);
/** `last.t` may be seconds, milliseconds or an ISO date. */
export const ms = (t) => (typeof t === 'number' ? (t > 1e12 ? t : t * 1000) : Date.parse(t));

export function stateOf(u, est, now, air = false) {
  const t = u.last ? ms(u.last.t ?? u.last.asOf ?? u.last.date) : NaN;
  const days = air ? FRESH.air : /port|maint/.test(u.last?.status || '') ? FRESH.port : FRESH.sea;
  if (now - t <= days * DAY) return 'confirmed';
  if (est) return 'estimated';
  return Number.isFinite(t) ? 'stale' : 'never';
}
const blank = (country) => ({ country, known: 0, confirmed: 0, estimated: 0, stale: 0, never: 0, minimum: false });
const KEYS = ['known', 'confirmed', 'estimated', 'stale', 'never'];
export function sum(rows) {
  const s = blank(undefined); delete s.country;
  for (const r of rows) { for (const k of KEYS) s[k] += r[k]; s.minimum ||= r.minimum; }
  return s;
}
const finish = (id, label, by, rest) => { const countries = [...by.values()].filter((r) => r.known).sort((a, b) => b.known - a.known); return { id, label, ...sum(countries), ...rest, countries }; };

/** Lists that name every unit: ships and submarines. `fleets` rows are classes known only by number, so they have no place. */
export function named(id, label, roster, estimates, now) {
  const by = new Map(), row = (c) => by.get(c) || by.set(c, blank(c)).get(c);
  for (const u of roster.units || []) {
    if (!EXISTS.has(u.status)) continue;
    const r = row(u.country); r.known++; r[stateOf(u, u.estimate || estimates.get(u.id), now)]++;
  }
  for (const f of roster.fleets || []) if (EXISTS.has(f.status) && f.count > 0) { const r = row(f.country); r.known += f.count; r.never += f.count; }
  return finish(id, label, by, { asOf: roster.generated ?? null });
}

/**
 * Aircraft: the full number is the published fleet count, because no public list names every airframe that is still in use.
 * Airframes never heard are left inside `never` and not counted from the lists, which keep retired ones.
 */
export function aircraft(coverage, unitsOf, estimates, now, generated) {
  const by = new Map(), over = [], unlisted = [];
  for (const c of coverage) {
    const r = blank(c.country); by.set(c.country, r);
    for (const u of unitsOf(c.country)) {
      const est = u.estimate || estimates.get(u.id);
      if (u.source === 'heard') unlisted.push({ id: u.id, country: c.country, type: u.class || u.type || '', t: u.last?.t ?? null });
      if (!u.last && !est) continue;
      r[stateOf(u, est, now, true)]++;
    }
    const placed = r.confirmed + r.estimated + r.stale;
    // `published` leaves out drones, while the airframes heard can include some.
    const published = c.published === null ? null : c.published + (c.drones || 0);
    r.known = Math.max(published ?? 0, placed); r.never = r.known - placed;
    r.minimum = published === null || c.uncounted > 0;
    if (published !== null && placed > published) over.push({ country: c.country, published, placed });
  }
  return finish('aircraft', 'Military aircraft', by, { asOf: generated ?? null, note: 'The full number is the published fleet count. It can be years old and counts of small drones are mostly missing.', moreSeenThanCounted: over, onNoList: unlisted });
}
