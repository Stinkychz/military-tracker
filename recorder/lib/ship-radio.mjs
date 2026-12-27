// A small lookup from a ship's radio number (MMSI) to who it is, so the map can name ships that broadcast only "US GOV VESSEL".
// Holds no positions. A number two ships share, or a ship still being built, is left out: a wrong name is worse than none.
export function byRadio(units) {
  const out = {}, shared = new Set();
  for (const u of units) {
    if (!/^[2-7]\d{8}$/.test(u.mmsi || '') || u.status === 'building') continue;
    if (out[u.mmsi]) shared.add(u.mmsi);
    out[u.mmsi] = { id: u.id, name: u.name, hull: u.hull || undefined, type: u.class || u.type || undefined, op: u.operator || undefined, country: u.country, homePort: u.homePort || undefined, article: u.article || undefined, report: u.reportId };
  }
  for (const m of shared) delete out[m];
  return out;
}

/** Every named ship as a short row, so the map can check a name found by other means (site/ships/names.mjs). Holds no positions. */
export const nameRows = (units) => units.filter((u) => u.status !== 'building' && /\p{L}{3}/u.test(u.name)).map((u) => [u.country, u.name, u.hull || '', u.class || u.type || '', u.id, u.article || '', u.call || '', u.homePort || '', u.operator || '']);
