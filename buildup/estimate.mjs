// Turns "what we saw" into an estimated full number with an 80% range. Fixed rules, no outside services.
import { km } from '../recorder/lib/geo.mjs';
import { looksLanded } from '../recorder/lib/signals.mjs';

const DAY = 86400, Z = 1.2816; // 80%
const FORWARD_KM = 300, FLYING_DAYS = 3;
export const FORCE_TYPES = {
  tanker: { heard: true }, airlift: { heard: true },
  // Fighters and bombers seldom broadcast a position, so a catch rate can't be measured and no full number is given.
  bomber: { heard: false, type: /^(B1|B1B|B2|B52|B52H|B21|TU95|T160|TU22|H6)$/i }, fighter: { heard: false, type: /^(F14|F15|F16|F18|F18S|F22|F35|F35[ABC]|EUFI|RFAL|MG29|MG31|SU[2357]\d|J10|J11|J15|J16|J20)$/i },
};

/** Wilson interval: how often something is caught, given k of n known cases. */
export function rate(k, n) {
  const p = k / n, d = 1 + Z * Z / n, c = (p + Z * Z / 2 / n) / d, h = Z * Math.sqrt(p * (1 - p) / n + Z * Z / 4 / n / n) / d;
  return { p, low: c - h, high: c + h };
}
/** Seen divided by the catch rate. Never below what was seen. A second measure of the rate can only widen the range. */
export function fullNumber(seen, k, n, other) {
  const r = rate(k, n);
  if (other) { const o = rate(other.k, other.n); r.low = Math.min(r.low, o.low); r.high = Math.max(r.high, o.high); }
  if (!seen) return { estimate: 0, low: 0, high: Math.max(0, Math.round(1 / r.low - 1)) };
  return { estimate: seen / r.p, low: Math.max(seen, seen / r.high), high: seen / r.low };
}
/** Independent parts, each with its own range. */
export function add(a, b) {
  const e = a.estimate + b.estimate;
  return { estimate: e, low: e - Math.hypot(a.estimate - a.low, b.estimate - b.low), high: e + Math.hypot(a.high - a.estimate, b.high - b.estimate) };
}
const round = (x) => ({ estimate: Math.round(x.estimate), low: Math.round(x.low), high: Math.round(x.high) });

/** When a takeoff is heard, was the landing that brought the aircraft there heard too? It misses aircraft that are never heard at all. */
export function landingsHeard(assets, isType) {
  let k = 0, n = 0;
  for (const [, a] of assets) {
    if (!isType(a)) continue;
    for (let i = 1; i < a.p.length; i++) {
      const x = a.p[i - 1], y = a.p[i];
      if (y[0] - x[0] < 3600 || y[3] == null || y[3] > 3500) continue;
      n++; if (km(x[1], x[2], y[1], y[2]) < 100) k++;
    }
  }
  return { k, n };
}

const inBox = ([s, w, n, e], p) => p[1] >= s && p[1] <= n && p[2] >= w && p[2] <= e;
const low = (p) => p[3] != null && p[3] < 3500;
/** Was it seen flying low in the box on at least as many days as around any other airfield? One earlier visit does not make it based here. */
function basedIn(p, box) {
  const near = p.filter((q) => q[3] != null && q[3] < 10000), days = (list) => new Set(list.map((q) => Math.floor(q[0] / DAY))).size;
  const here = days(near.filter((q) => inBox(box, q)));
  if (!here) return false;
  const fields = [];                                                  // one point for each airfield it used elsewhere
  for (const q of near) if (!inBox(box, q) && !fields.some((f) => km(f[1], f[2], q[1], q[2]) < 100)) fields.push(q);
  return fields.every((f) => days(near.filter((q) => km(f[1], f[2], q[1], q[2]) < 150)) <= here);
}
/** Aircraft whose last record is a landing in the box, split into those based there and those that came from elsewhere. */
export function landedIn(assets, isType, box, homeRegs, now, days) {
  const forward = [], home = [], unclear = [], flying = [];
  for (const [id, a] of assets) {
    const p = a.p.at(-1);
    if (!isType(a) || !p || now - p[0] > days * DAY || !inBox(box, p)) continue;
    const b = a.p.at(-2), dt = b ? p[0] - b[0] : 0;
    const drop = dt > 0 && dt <= 600 && b[3] != null && p[3] != null ? (p[3] - b[3]) / (dt / 60) : null;
    if (!looksLanded({ alt: p[3], kt: p[4], flag: p[6] || '' }, drop)) { if (now - p[0] <= FLYING_DAYS * DAY) flying.push(a.reg || id); continue; }
    const name = a.reg || id;
    if (homeRegs.has(a.reg)) { home.push(name); continue; }
    // The visit began after its last record far away.
    const away = a.p.findLastIndex((q) => !inBox(box, q) && km(q[1], q[2], p[1], p[2]) > FORWARD_KM);
    if (away < 0) unclear.push(name);
    else if (basedIn(a.p.slice(0, away + 1), box)) home.push(name);
    else forward.push(name);
  }
  return { forward, home, unclear, flying };
}

/** One row per staging area and aircraft type. */
export function aircraftRows(assets, situation, now, { classes, known, enough, days, hand = [] }) {
  const rows = [], asOf = new Date(now * 1000).toISOString();
  for (const st of situation.staging) for (const [kind, f] of Object.entries(FORCE_TYPES)) {
    const re = f.type || classes[kind], isType = (a) => re.test(a.type || '') && (!a.country || situation.attackers.includes(a.country));
    const base = st.home?.[kind], got = landedIn(assets, isType, st.box, new Set(base?.regs || []), now, days);
    // A count made by hand stands in until the full record of that day has loaded.
    const h = hand.find((x) => x.situation === situation.id && x.kind === kind && x.place === st.name);
    if (h && h.aircraft.length > got.forward.length) got.forward = h.aircraft;
    const row = { situation: situation.id, country: situation.attackers, kind, place: st.name, count: got.forward.length, estimate: null, low: null, high: null, asOf, how: '', source: 'adsb.lol recorded tracks', url: 'https://www.adsb.lol/', aircraft: got.forward, basedThere: { count: got.home.length, aircraft: got.home }, unclear: got.unclear, flying: got.flying, total: null };
    rows.push(row);
    if (!f.heard) { row.how = 'No full number: these aircraft seldom broadcast their position, so seeing none does not mean none are there.'; continue; }
    if (!enough) { row.how = 'No full number yet: too few recorded days to tell visitors from aircraft based there.'; continue; }
    // Many fell silent high over the area. There the usual share of heard landings doesn't hold, and a corrected zero would be a false zero.
    if (got.flying.length >= 3 && got.flying.length > got.forward.length + got.home.length) { row.how = `${row.count} seen landing. Another ${got.flying.length} were last heard in flight over the area in the past ${FLYING_DAYS} days. Their landings were not heard, so no full number is given.`; continue; }
    const bench = known.filter((x) => x.kinds.includes(kind)).reduce((s, x) => ({ k: s.k + x.caught, n: s.n + x.known }), { k: 0, n: 0 });
    const self = landingsHeard(assets, isType);
    const [use, other] = [bench, self].filter((x) => x.n >= 10).sort((a, b) => a.k / a.n - b.k / b.n);
    if (!use || !use.k) { row.how = 'No full number: too few known landings to measure how many are missed.'; continue; }
    const full = fullNumber(row.count, use.k, use.n, other);
    Object.assign(row, round(full), { catchRate: { caught: use.k, known: use.n } });
    row.how = `${row.count} seen. Our signals caught ${use.k} of ${use.n} ${use === bench ? 'landings known from other lists' : 'landings known from a later takeoff'}, so the count is corrected for that share of misses.`;
    if (base) {
      const lo = Math.min(got.home.length, base.assigned), span = base.assigned - lo;
      const there = { estimate: lo + span / 2, low: lo + span * 0.1, high: lo + span * 0.9 };
      row.basedThere = { ...row.basedThere, ...round(there), assigned: base.assigned, url: base.url };
      row.total = { count: row.count + got.home.length, ...round(add(full, there)) };
      row.how += ` ${base.name} has ${base.assigned} of its own. ${lo} were heard there; parked aircraft are silent, so the middle between the two is used.`;
    }
  }
  return rows;
}

const SHIP = { carrier: 'carrier', amphib: 'amphib', surface: 'warship', sub: 'sub' };
/** Ships near the target. estimates.json gives all three numbers when it has a row, so they agree with each other; `reported` is how many dated reports placed there in the last days, some of which have since left. */
export function shipRows(ships, situation, now, freshDays, estimates) {
  const [lat, lon] = situation.target;
  return Object.entries(SHIP).map(([from, kind]) => {
    const near = ships.filter((s) => s.kind === from && situation.attackers.includes(s.country) && now - Date.parse(s.asOf) / 1000 <= freshDays * DAY && (s.radiusKm || 0) <= situation.nearKm && km(lat, lon, s.lat, s.lon) <= situation.nearKm);
    const e = estimates.find((x) => x.situation === situation.id && x.kind === kind && [x.estimate, x.low, x.high].every(Number.isFinite));
    return { situation: situation.id, country: situation.attackers, kind, place: `within ${situation.nearKm} km of ${situation.name}`, count: Number.isFinite(e?.confirmed) ? e.confirmed : near.length, reported: near.length, estimate: e?.estimate ?? null, low: e?.low ?? null, high: e?.high ?? null,
      asOf: near.map((s) => s.asOf).sort().at(-1) || null, how: e?.how || 'No full number yet: counted from dated reports only, and ships that nobody reported are missing.', source: 'Dated ship reports', url: 'https://news.usni.org/category/fleet-tracker', ships: near.map((s) => s.name) };
  });
}

/** The line shown on the map. Only tankers: the history test found that they matter, and has no rule for cargo aircraft. */
export function asSignal(r) {
  if (r.kind !== 'tanker' || r.estimate === null || !r.count) return null;
  const t = r.total;
  return { label: `Refueling tankers sent to ${r.place}`, observed: `${r.count} confirmed from raw signals. The full number is probably about ${r.estimate} (${r.low} to ${r.high}).${t ? ` With aircraft based there: ${t.count} confirmed, probably about ${t.estimate} (${t.low} to ${t.high}).` : ''} ${r.how}`,
    baseline: 'Fewer than 10. The history test counts 10 or more as a buildup.', supports: r.count >= 10, lat: null, lon: null, asOf: r.asOf, source: r.source, url: r.url };
}

/** Hand-checked evidence shows its age, then drops out, so nothing needs a person to keep it honest. */
export function ageEvidence(buildups, now, { old = 14, drop = 60 } = {}) {
  return buildups.map((b) => ({ ...b, signals: b.signals.filter((s) => now - Date.parse(s.asOf) / 1000 <= drop * DAY && !s.hand).map((s) => {
    const days = Math.floor((now - Date.parse(s.asOf) / 1000) / DAY);
    return days > old ? { ...s, old: true, label: `${s.label} (${days} days old, not rechecked)` } : s;
  }) }));
}

/** Hand counts still waiting for the full record of their day. */
export const handCounts = (buildups, archived) => buildups.flatMap((b) => b.signals.filter((s) => s.hand && !archived.has(s.asOf)).map((s) => ({ ...s.hand, situation: b.id.replace('buildup-', '') })));
