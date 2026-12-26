// Reads two public US government lists: airspace booked for the military (FAA) and sea areas the Navy uses (Coast Guard).
// No network here. Each parser throws when the reply isn't what it expects, so a changed page never looks like an empty sky.
export const SCHEDULE = 'https://sua.faa.gov/sua/schedule.json?start=0&limit=1000';
export const SCHEDULE_PAGE = 'https://sua.faa.gov/sua/siteFrame.app';
const CG = 'https://navcen.uscg.gov/sites/default/files/msi/';
export const COAST_GUARD = { navalActPoly_1: CG + 'navalActPoly_1.geojson', safeZonePoly_1: CG + 'safeZonePoly_1.geojson' };
export const COAST_GUARD_PAGE = 'https://navcen.uscg.gov/msi';
const DAY = 86400e3;

const utc = (s) => { const m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)$/.exec(s || ''); return m ? Date.UTC(+m[3], m[1] - 1, +m[2], +m[4], +m[5]) : null; };
/** 24°14'37.000"N 82°29'44.000"W -> [24.2436, -82.4956]. The FAA's page writes the marks as HTML entities, and the degree sign isn't UTF-8. */
export function corners(text) {
  const t = String(text || '').replace(/&#0?39;/g, "'").replace(/&#0?34;/g, '"');
  return [...t.matchAll(/(\d+)\D{1,3}\s*(\d+)'\s*([\d.]+)"\s*([NS])\s+(\d+)\D{1,3}\s*(\d+)'\s*([\d.]+)"\s*([EW])/g)]
    .map((m) => [(+m[1] + m[2] / 60 + m[3] / 3600) * (m[4] === 'S' ? -1 : 1), (+m[5] + m[6] / 60 + m[7] / 3600) * (m[8] === 'W' ? -1 : 1)].map((x) => +x.toFixed(4)));
}
const feet = (hundreds) => (hundreds >= 999 ? 'no upper limit' : `${(hundreds * 100).toLocaleString('en-US')} feet`);

/** Warning areas (offshore military airspace) with a booked time, one record per area. Standing bookings longer than 3 days say nothing about today. */
export function warningAreas(text, now) {
  const j = JSON.parse(text);
  if (!Array.isArray(j?.schedule) || j.schedule.length < 20) throw new Error('unexpected FAA airspace schedule');
  if (+j.total > j.schedule.length) throw new Error(`FAA airspace schedule was cut short (${j.schedule.length} of ${j.total})`);
  const by = new Map();
  for (const r of j.schedule) {
    if (r.type !== 'W') continue;
    const start = utc(r.start_time), end = utc(r.end_time), polygon = corners(r.tfr_short);
    if (!start || !end || end <= now || start > now + 3 * DAY || end - start > 3 * DAY || polygon.length < 3) continue;
    const id = `W-${r.airspace_name.trim()}`;
    const a = by.get(id) || { id, center: r.CenterID, polygon, windows: [] };
    if (!a.windows.some((w) => w.start === start && w.end === end)) a.windows.push({ start, end, from: feet(r.min_alt).replace(/^0 feet$/, 'the surface'), to: feet(r.max_alt) });
    by.set(id, a);
  }
  return [...by.values()].map((a) => ({ ...a, windows: a.windows.sort((x, y) => x.start - y.start) }));
}

/** Hours booked between two moments, counting overlapping bookings once. */
export function hoursBooked(windows, from, to) {
  let sum = 0, reach = from;
  for (const w of [...windows].sort((a, b) => a.start - b.start)) {
    const s = Math.max(w.start, reach), e = Math.min(w.end, to);
    if (e > s) { sum += e - s; reach = e; }
  }
  return sum / 3600e3;
}

const NAVY = /\b(navy|naval|military|warships?|gunnery|gunex|live[- ]fire|missiles?|marine corps|security zone)\b/i;
/** Coast Guard notices about naval activity or closed waters, from one of its map files. */
export function seaNotices(text, now) {
  const j = JSON.parse(text);
  if (!Array.isArray(j?.features) || !j.features.length) throw new Error('unexpected Coast Guard map file');
  return j.features.filter((f) => f.geometry?.type === 'Polygon' && f.properties?.STATUS === 'Approved').map(({ geometry, properties: p }) => ({
    id: `uscg-${p.MSI_UID}`, district: p.ATU, type: p.TYPE || p.SUB_CATEGORY || '', naval: p.SUB_CATEGORY === 'Naval Activity' || NAVY.test(p.DESCRIPTION || ''),
    where: String(p.WATERWAY_NAME || '').trim(), created: p.CREATE_DATE, begin: p.BEGIN_DATE, end: p.END_DATE,
    text: String(p.DESCRIPTION || '').replace(/\s+/g, ' ').trim(), polygon: geometry.coordinates[0].map(([x, y]) => [+y.toFixed(4), +x.toFixed(4)]),
  })).filter((n) => n.naval && n.end > now);
}

const iso = (ms) => new Date(ms).toISOString();
/** Both lists in the shape firing-areas.json uses, so the map draws them with the other announced areas. */
export function asAreas(areas, notices, now) {
  return [
    ...areas.map((a) => ({ id: `faa-${a.id.replace(/\s+/g, '-')}`, kind: 'airspace', issued: iso(now), expires: iso(Math.max(...a.windows.map((w) => w.end))), asOf: iso(now), near: a.id, shapes: [{ polygon: a.polygon }],
      windows: a.windows.map((w) => ({ start: iso(w.start), end: iso(w.end) })),
      text: `${a.id}, offshore airspace booked for the military. ${a.windows.map((w) => `${iso(w.start).slice(0, 16).replace('T', ' ')} to ${iso(w.end).slice(0, 16).replace('T', ' ')} UTC, from ${w.from} to ${w.to}`).join('; ')}. The FAA gives no purpose, and other flights are not always kept out.`,
      source: 'US Federal Aviation Administration', url: SCHEDULE_PAGE })),
    ...notices.filter((n) => n.begin <= now).map((n) => ({ id: n.id, kind: /testing/i.test(n.type) ? 'hazard' : 'military', issued: iso(n.created), expires: iso(n.end), asOf: iso(now), near: n.where || null, shapes: [{ polygon: n.polygon }],
      text: n.text.slice(0, 1500), source: 'US Coast Guard', url: COAST_GUARD_PAGE })),
  ];
}
