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

/**
 * Troops, tanks and ground units. No source says where they are today, so these have a full number and no confirmed or missing share.
 * `known` is the low end of the published range, and a country with no figure at all makes it a minimum.
 */
export function ground(cover, units) {
  const all = Object.entries(cover.countries).filter(([, c]) => c.forces);
  const ranged = (id, label, pick, note, open = () => false) => {
    const have = all.map(([country, c]) => ({ country, r: pick(c), open: open(c) })).filter((x) => x.r), add = (k) => have.reduce((n, x) => n + x.r[k], 0);
    const missing = all.length - have.length;
    return { id, label, known: add('lo'), high: add('hi'), minimum: missing > 0 || have.some((x) => x.open), withoutFigure: missing, asOf: cover.generated ?? null, note,
      countries: have.map((x) => ({ country: x.country, known: x.r.lo, high: x.r.hi, minimum: x.open })).sort((a, b) => b.known - a.known) };
  };
  const by = new Map();
  for (const u of units?.units || []) { const r = by.get(u.country) || by.set(u.country, { country: u.country, known: 0, homeKnown: 0 }).get(u.country); r.known++; if (Number.isFinite(u.lat) && !['parent', 'area'].includes(u.precision)) r.homeKnown++; }
  const rows = [...by.values()].sort((a, b) => b.known - a.known), forces = new Set(all.map(([k]) => k));
  return [
    ranged('troops', 'Active troops, all services', (c) => c.active, 'Published figures for whole armed forces, not only the army. Where they are today is not published.'),
    ranged('tanks', 'Tanks', (c) => c.tanks, 'Published counts, some several years old. Where they are today is not published.', (c) => c.tanks?.unknownTypes > 0),
    ...(rows.length ? [{ id: 'ground-units', label: 'Named ground units', known: rows.reduce((n, r) => n + r.known, 0), homeKnown: rows.reduce((n, r) => n + r.homeKnown, 0), minimum: true, withoutFigure: [...forces].filter((k) => !by.has(k)).length, asOf: units.generated ?? null,
      note: 'Units with an article of their own, plus units named in the lists of 31 articles for China, Russia, North Korea, Syria, Libya and Palestine. Not a full list for other countries. `homeKnown` have a home base, which is not where they are now.', countries: rows }] : []),
  ];
}
