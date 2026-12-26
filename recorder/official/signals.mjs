// Compares today's facts with what was recorded before, and writes one record per clue.
import { SITUATIONS, CENTRE, situationOf } from './places.mjs';
const DAY = 86400e3;
const iso = (ms) => new Date(ms).toISOString();
const dayStr = (ms) => iso(ms).slice(0, 10);
export const MIN_DAYS = 14; // days of history needed before anything can be called above normal

/** Remembers one number per day, and says what is usual. Today is never compared with itself. */
export function usual(history, key, value, now) {
  const h = (history[key] ||= {});
  const past = Object.entries(h).filter(([d]) => d < dayStr(now) && d >= dayStr(now - 60 * DAY)).map(([, v]) => v).sort((a, b) => a - b);
  h[dayStr(now)] = Math.max(value, h[dayStr(now)] ?? 0);
  for (const d of Object.keys(h)) if (d < dayStr(now - 60 * DAY)) delete h[d];
  if (past.length < MIN_DAYS) return { known: false, above: false, text: `Not known yet: ${past.length} of ${MIN_DAYS} days recorded` };
  const top = past[Math.ceil(past.length * 0.9) - 1];
  return { known: true, above: value > top, text: `${past[Math.floor(past.length / 2)]} on a typical day, ${top} on a busy one` };
}
const at = (country) => ({ lat: CENTRE[country][0], lon: CENTRE[country][1] });
const LEAVE = { ordered: 'staff ordered to leave', authorized: 'staff allowed to leave' };
const FA_ADVICE = 'Often follows crime, unrest or storms. In 63 past buildups, force followed 38% of the time with an evacuation or closure and 27% without.';

export function fromState(prev, cur, now) {
  const out = [], next = {};
  for (const [name, a] of Object.entries(cur)) {
    const situation = situationOf(name);
    if (!situation) continue;
    const p = prev?.[name];
    const say = (x) => `Level ${x.level}, ${LEAVE[x.departure] || 'no staff departure'}`;
    const rank = { authorized: 1, ordered: 2 };
    const up = !!p && (a.level > p.level || (rank[a.departure] || 0) > (rank[p.departure] || 0));
    const changed = !!p && (a.level !== p.level || a.departure !== p.departure);
    const since = changed ? now : p?.since ?? null;
    const was = changed ? say(p) : p?.was ?? null;
    const rose = changed ? up : p?.rose ?? false;
    next[name] = { level: a.level, departure: a.departure, since, was, rose };
    const recent = since && now - since < 7 * DAY;
    if (!recent && name !== SITUATIONS[situation].main) continue;
    out.push({ kind: 'travel_advice', situation, label: `US travel advice for ${name}`, place: name, ...at(name), time: iso(recent ? since : now), value: say(a),
      normal: recent ? `Was: ${was}` : p ? 'No change in the past week' : 'First reading, nothing to compare with yet', supports: !!(recent && rose),
      source: 'US State Department', url: a.url, falseAlarms: FA_ADVICE });
  }
  return { out, next };
}

const UKSAY = ['no advice against travel', 'avoid all but essential travel to parts', 'avoid all travel to parts', 'avoid all but essential travel', 'avoid all travel'];
export function fromUk(prev, cur, now) {
  const out = [], next = {};
  for (const [name, a] of Object.entries(cur)) {
    const situation = situationOf(name), p = prev?.[name];
    const changed = !!p && p.rank !== a.rank;
    const since = changed ? now : p?.since ?? null, was = changed ? p.rank : p?.was ?? null;
    next[name] = { ...a, since, was };
    if (!since || now - since >= 7 * DAY) continue;
    out.push({ kind: 'travel_advice', situation, label: `UK travel advice for ${name}`, place: name, ...at(name), time: iso(since), value: UKSAY[a.rank], normal: `Was: ${UKSAY[was]}`, supports: a.rank > was,
      source: 'UK Foreign Office (Open Government Licence v3.0)', url: `https://www.gov.uk/foreign-travel-advice/${a.slug}`, falseAlarms: FA_ADVICE });
  }
  return { out, next };
}

const inBox = ([s, w, n, e], [lat, lon]) => lat >= s && lat <= n && lon >= w && lon <= e;
export function fromShipWarnings(history, lists, now, urls) {
  const out = [];
  const all = [...new Map(lists.flatMap((l) => l.warnings.map((w) => [w.id, w]))).values()];
  for (const [situation, s] of Object.entries(SITUATIONS)) {
    // Space launches use the same wording, so they are left out rather than counted as military.
    const hits = all.filter((w) => (w.kind === 'military' || w.kind === 'hazard') && now - w.issued < 7 * DAY && w.points.some((p) => inBox(s.box, p)));
    const u = usual(history, `ship:${situation}`, hits.length, now);
    const p = hits[0]?.points.find((x) => inBox(s.box, x));
    out.push({ kind: 'ship_warning', situation, label: `Ship warnings for firing or hazardous operations near ${s.main}`, place: `Waters around ${s.main}`, lat: p?.[0] ?? null, lon: p?.[1] ?? null,
      time: iso(Math.min(...lists.map((l) => l.asOf))), value: hits.length ? `${hits.length} issued in 7 days: ${hits.slice(0, 5).map((w) => w.id).join(', ')}` : 'None issued in 7 days',
      normal: u.text, supports: u.above, source: 'US National Geospatial-Intelligence Agency', url: urls[hits[0]?.id.replace(/ \d.*/, '')] || Object.values(urls)[0],
      falseAlarms: 'Routine gunnery practice is announced the same way. Real operations may never be announced.' });
  }
  return out;
}

export function fromRestrictions(history, rows, now) {
  const out = [];
  for (const [situation, s] of Object.entries(SITUATIONS)) {
    if (!s.usStates.length) continue;
    const near = rows.filter((r) => s.usStates.includes(r.state) && r.day && r.day > dayStr(now - 7 * DAY));
    const sec = near.filter((r) => r.type === 'SECURITY'), vip = near.some((r) => r.type === 'VIP') || rows.some((r) => s.usStates.includes(r.state) && r.type === 'VIP');
    const u = usual(history, `tfr:${situation}`, sec.length, now);
    out.push({ kind: 'flight_restriction', situation, label: `US security flight restrictions in ${s.usStates.join(', ')}`, place: s.usStates.join(', '), lat: null, lon: null, time: iso(now),
      value: sec.length ? `${sec.length} new or changed in 7 days: ${sec.slice(0, 5).map((r) => r.id).join(', ')}` : 'None new in 7 days', normal: u.text, supports: u.above && !vip,
      source: 'US Federal Aviation Administration', url: 'https://tfr.faa.gov/',
      falseAlarms: vip ? 'The president or another protected person has a flight restriction there now, which explains extra closures.' : 'Sports events, launches and VIP visits cause most of these.' });
  }
  return out;
}

export function fromForeignAirspace(prev, cur, now) {
  const out = [], next = {};
  for (const [id, n] of Object.entries(cur)) {
    const seen = prev ? (id in prev ? prev[id] : now) : null; // on the first run every notice is old news, and null marks it
    next[id] = seen;
    if (!seen || now - seen >= 7 * DAY) continue;
    for (const [situation, s] of Object.entries(SITUATIONS)) {
      const country = s.countries.find((c) => n.words.includes(c.toLowerCase()));
      if (!country && !s.codes.some((c) => n.words.includes(c))) continue;
      const where = country || s.main;
      out.push({ kind: 'airspace_warning', situation, label: `New US airspace warning: ${id}`, place: country || `Airspace near ${s.main}`, ...at(where), time: iso(seen), value: 'New notice to US airlines',
        normal: `${Object.keys(cur).length} such notices are in force worldwide`, supports: true, source: 'US Federal Aviation Administration', url: n.url,
        falseAlarms: 'A new number can be a renewal of an old warning. Open the notice to check.' });
    }
  }
  return { out, next };
}

export function fromPresident(items, now) {
  const out = [];
  for (const i of items) {
    const t = Date.parse(i.date);
    if (!(now - t < 7 * DAY)) continue;
    for (const [situation, s] of Object.entries(SITUATIONS)) {
      if (!s.countries.some((c) => new RegExp(`\\b${c}\\b`, 'i').test(`${i.title} ${i.text}`))) continue;
      out.push({ kind: 'presidential_action', situation, label: i.title.slice(0, 160), place: s.main, lat: null, lon: null, time: iso(t), value: 'Published by the White House', normal: 'Not measured', supports: false,
        source: 'The White House', url: i.link, falseAlarms: 'Matched by country name only. Someone must read it to tell whether it is about military force.' });
    }
  }
  return out;
}
