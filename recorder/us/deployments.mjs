// Keeps the hand-checked deployments in data/us-units.json honest once nobody is editing them: a later official sighting
// abroad moves a unit's last known place, and a record that nothing has confirmed for a while is marked old, then dropped.
const DAY = 86400e3;
export const OLD_DAYS = 45, DROP_DAYS = 120;
const key = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** sightings: [{name, latest}] from units.json. seen: remembered between runs, {recordId: latest}. */
export function deployments(records, sightings, seen, now) {
  const by = new Map(sightings.map((u) => [key(u.name), u.latest])), out = [];
  for (const r of records) {
    const found = (r.dvids || []).map((n) => by.get(key(n))).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (found && found.date > (seen[r.id]?.date || r.asOf)) seen[r.id] = found;
    const later = seen[r.id]?.date > r.asOf ? seen[r.id] : null, last = later?.date || r.asOf;
    const age = Math.floor((now - Date.parse(last)) / DAY), over = r.endsBy && now > Date.parse(r.endsBy) + DAY;
    if (over || age > DROP_DAYS) continue;
    const { dvids: _, ...rest } = r;
    out.push({ ...rest, lastSeen: last, state: age > OLD_DAYS ? 'old' : 'recent', later });
  }
  const ids = new Set(records.map((r) => r.id));
  for (const id of Object.keys(seen)) if (!ids.has(id)) delete seen[id];
  return out;
}
