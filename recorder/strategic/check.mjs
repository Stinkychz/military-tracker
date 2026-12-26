// Rules for data/nuclear-sites.json and data/nuclear-forces.json. The sites are compiled by hand from published
// estimates; this keeps a record without a source, a date or a plain statement of what its number means off the map.
export const SITE_KINDS = ['icbm-field', 'nuclear-missile-base', 'missile-base', 'nuclear-air-base', 'nuclear-sub-base', 'nuclear-storage', 'nuclear-production', 'missile-defense', 'nuclear-test-site'];
// Sites that hold, or are assigned, nuclear weapons. Each needs an estimate or a plain reason there is none.
const NEEDS_COUNT = new Set(['icbm-field', 'nuclear-missile-base', 'nuclear-air-base', 'nuclear-sub-base', 'nuclear-storage', 'nuclear-production']);
export const FORCE_KEYS = ['deployed', 'stored', 'stockpile', 'retired', 'total'];

const day = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const text = (s) => typeof s === 'string' && s.trim().length > 0;
const whole = (n) => Number.isInteger(n) && n >= 0;

function common(list, today, fn) {
  if (!Array.isArray(list)) return ['not a list'];
  const bad = [], ids = new Set();
  const sourced = (o, say, what = '') => {
    if (!text(o.source)) say(`${what}no source`);
    if (!/^https:\/\/\S+$/.test(o.url ?? '')) say(`${what}url must be https`);
    if (!day(o.asOf)) say(`${what}asOf must be a real date`);
    else if (o.asOf > today) say(`${what}asOf is in the future`);
  };
  list.forEach((r, i) => {
    const say = (m) => bad.push(`${r.id ?? i}: ${m}`);
    if (!text(r.id)) say('no id');
    else if (ids.has(r.id)) say('id used twice');
    ids.add(r.id);
    if (!/^[A-Z]{2}$/.test(r.country ?? '')) say('country must be a two-letter code');
    if (!text(r.name)) say('no name');
    sourced(r, say);
    fn(r, say, sourced);
  });
  return bad;
}
const now = () => new Date().toISOString().slice(0, 10);

/** Each returns a list of problems; empty means the data may be published. */
export const checkSites = (list, today = now()) => common(list, today, (r, say, sourced) => {
  if (!SITE_KINDS.includes(r.kind)) say(`unknown kind ${r.kind}`);
  if (!/^[A-Z]{2}$/.test(r.operator ?? '')) say('operator must be a two-letter code');
  if (!(Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180) || (r.lat === 0 && r.lon === 0)) say('bad position');
  if (!(r.radiusKm > 0)) say('radiusKm must be above 0');
  if (!['site', 'area'].includes(r.precision)) say('precision must be site or area');
  for (const k of ['place', 'note', 'positionFrom']) if (!text(r[k])) say(`no ${k}`);
  const w = r.warheads;
  if (!w) {
    if (NEEDS_COUNT.has(r.kind) && !text(r.warheadsNote)) say('needs warheads, or a warheadsNote saying why there is no estimate');
    return;
  }
  if (!whole(w.low) || (w.high !== null && !(whole(w.high) && w.low <= w.high))) say('warheads needs whole numbers, low to high (high may be null for "at least")');
  if (!['published', 'derived', 'modelled'].includes(w.basis)) say('warheads basis must be published, derived or modelled');
  if (w.likely !== undefined && !(whole(w.likely) && w.low <= w.likely && w.likely <= w.high)) say('warheads likely must lie in its range');
  if (!['present', 'assigned'].includes(w.meaning)) say('warheads meaning must be present or assigned');
  if (!text(w.how)) say('warheads needs how the number was reached');
  sourced(w, say, 'warheads ');
});

export const checkForces = (list, today = now()) => common(list, today, (r, say) => {
  for (const k of FORCE_KEYS) if (!whole(r[k])) say(`${k} must be a whole number`);
  // The published figures are rounded and don't always add up, so a gap is allowed but has to be explained.
  if ((r.deployed + r.stored !== r.stockpile || r.stockpile + r.retired !== r.total) && !text(r.sumNote)) say('parts do not add up and sumNote does not say so');
});

export const MISSILE_KINDS = ['missile-defense', 'air-defense', 'warning-radar', 'missile-base', 'missile-production'];
/** data/missile-sites.json. Units that move are shown as wide areas around their home, never as a point. */
export const checkMissileSites = (list, today = now()) => common(list, today, (r, say) => {
  if (!MISSILE_KINDS.includes(r.kind)) say(`unknown kind ${r.kind}`);
  if (!/^[A-Z]{2}$/.test(r.operator ?? '')) say('operator must be a two-letter code');
  if (!(Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180) || (r.lat === 0 && r.lon === 0)) say('bad position');
  if (!(r.radiusKm > 0)) say('radiusKm must be above 0');
  if (!['site', 'area'].includes(r.precision)) say('precision must be site or area');
  if (typeof r.mobile !== 'boolean') say('mobile must be true or false');
  if (r.mobile && (r.precision !== 'area' || r.radiusKm < 25)) say('a unit that moves needs an area of at least 25 km');
  for (const k of ['system', 'place', 'note', 'positionFrom']) if (!text(r[k])) say(`no ${k}`);
});

const WHY = ['withheld', 'not-published', 'not-collected'];
/** data/missile-gaps.json: what missile-sites.json does not cover, and why, so a gap is never mistaken for "none". */
export const checkGaps = (list) => list.flatMap((g) => {
  const bad = [];
  if (!text(g.id) || !text(g.what) || !text(g.note)) bad.push(`${g.id}: needs id, what and note`);
  if (!WHY.includes(g.why)) bad.push(`${g.id}: unknown why ${g.why}`);
  if (g.country !== null && !/^[A-Z]{2}$/.test(g.country ?? '')) bad.push(`${g.id}: country must be a two-letter code or null`);
  if (g.estimated !== undefined && !(whole(g.listed) && whole(g.estimated) && g.listed <= g.estimated && text(g.source) && day(g.asOf))) bad.push(`${g.id}: an estimate needs listed, source and date`);
  return bad;
});
