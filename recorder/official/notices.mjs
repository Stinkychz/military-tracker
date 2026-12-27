// Air traffic, airspace, port and flight-ban notices: what each source says, then one record per clue.
// How each one did against past operations is in NOTICES-TEST.md. Read it before letting any of them count towards odds.
import { hoursBooked } from '../lib/us-airspace.mjs';
import { decode, plain } from './parse.mjs';
import { SITUATIONS, CENTRE } from './places.mjs';
import { usual } from './signals.mjs';
const DAY = 86400e3, H = 3600e3;
const iso = (ms) => new Date(ms).toISOString();
const FAA = 'US Federal Aviation Administration';
export const ADVISORIES = 'https://www.fly.faa.gov';
export const dayList = (ms) => `${ADVISORIES}/adv/adv_list?whichAdvisories=ATCSCC&advisoryCategory=All&date=${iso(ms).slice(0, 10)}&airflow=true&ctop=true&gStop=true&gDelay=true&route=true&other=true`;

/** "TO 270200" (day, hour, minute, UTC) in an advisory's validity line, as the first such moment after it was sent. */
export function validUntil(title, sent) {
  const m = title.match(/VALID: .*? TO (\d\d)(\d\d)(\d\d)\b/);
  if (!m) return null;
  for (let i = 0; i < 35; i++) {
    const d = new Date(sent + i * DAY), t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +m[2], +m[3]);
    if (d.getUTCDate() === +m[1] && t > sent) return t;
  }
  return null;
}
/** Still in force: until its stated end, or for a day where none is given. Judging by age alone drops reroutes while they still run. */
export const inForce = (r, now) => (r.until ? r.until > now : now - r.sent < DAY);

/** One day of FAA command center advisories: [{ id, url, title, name, area, sent, until }], newest first. */
export function advisoryList(html) {
  if (!/ATCSCC ADVISORIES FOR/.test(html)) throw new Error('unexpected FAA advisory list');
  return [...html.matchAll(/href="([^"]*adv_date=(\d{8})&(?:amp;)?advn=(\d+)[^"]*)">[\s\S]*?<td>[\s\S]*?<\/td>\s*<td>[\s\S]*?<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>(\d\d)\/(\d\d)\/(\d\d) (\d\d):(\d\d)<\/td>/g)].map((m) => {
    const title = plain(m[4].replace(/<br>/gi, ' | ')), sent = Date.UTC(2000 + +m[7], m[5] - 1, +m[6], +m[8], +m[9]);
    return { id: `${m[2]}-${+m[3]}`, url: new URL(decode(m[1]), ADVISORIES).href, title, name: title.match(/NAME: (?:FCA\w+:)?([\w-]+)/)?.[1]?.replace(/_RQD$/, '') || null, area: title.match(/CONSTRAINED AREA: ([A-Z/ ]+?) \|/)?.[1] || '',
      sent, until: validUntil(title, sent) };
  });
}
/** The advisory's own words, and why it was issued. Weather, crowding and launches cause most of them, and those return null. */
export function advisoryReason(html) {
  const text = plain((html.match(/<PRE>([\s\S]*?)<\/PRE>/i) || [])[1] || '');
  if (!text) throw new Error('no text in the FAA advisory');
  const remarks = text.match(/REMARKS: ([\s\S]*?)(?:ASSOCIATED RESTRICTIONS:|$)/)?.[1] || text;
  const reason = /\bSPECIAL OP(?:S|ERATIONS?)\b/.test(remarks) ? 'special' : /\bMILITARY\b|\bNATIONAL SECURITY\b|\bACTIVE SUA\b|\bWARNING AREA\b/.test(remarks) ? 'military' : null;
  return { reason, remarks: remarks.trim().slice(0, 300) };
}

// FAA control centers whose airspace touches a situation: Miami and San Juan for Cuba, Guam for Taiwan.
export const CENTERS = { cuba: ['ZMA', 'ZSU'], taiwan: ['ZUA'] };
export const situationsOf = (area) => Object.keys(CENTERS).filter((s) => CENTERS[s].some((c) => area.split(/[ /]+/).includes(c)));
/**
 * Reroutes the FAA puts down to special or military operations. `rows` are advisories with their reason.
 * `vip` = a protected person's flight restriction is up in Florida. That explains the Miami reroutes: over 2025 and 2026 they ran on days the president was in South Florida.
 */
export function fromAdvisories(rows, vip, now) {
  const out = [];
  for (const situation of Object.keys(CENTERS)) for (const reason of ['special', 'military']) {
    const mine = rows.filter((r) => r.reason === reason && inForce(r, now) && situationsOf(r.area).includes(situation));
    if (!mine.length) continue;
    const names = [...new Set(mine.map((r) => r.name || r.title))], explained = situation === 'cuba' && vip, newest = mine.reduce((a, b) => (b.sent > a.sent ? b : a));
    out.push({ kind: 'air_reroute', situation, label: reason === 'special' ? 'Flights rerouted for "special operations"' : 'Flights rerouted around military airspace', place: situation === 'cuba' ? 'South Florida and Puerto Rico' : 'Around Guam',
      ...(situation === 'cuba' ? { lat: 25.79, lon: -80.29 } : { lat: 13.48, lon: 144.8 }), time: iso(newest.sent), value: `${names.length} ${names.length === 1 ? 'route' : 'routes'}: ${names.slice(0, 4).join(', ')}`,
      normal: reason === 'military' ? 'Common on training days' : situation === 'cuba' ? 'Used while the president stays in South Florida. In the 2025 and 2026 test it never ran more than a day past a stay' : 'Not measured here',
      supports: reason === 'special' && situation === 'cuba' && !explained, source: FAA, url: newest.url,
      falseAlarms: explained ? 'A flight restriction for the president or another protected person is up in Florida now, or ended within a day. That explains this.'
        : 'The FAA never says what the operation is. No such notice warned of the January 2026 raid on Venezuela: the reroutes then were for the president\'s stay in Palm Beach.' });
  }
  return out;
}
/** Is a protected person's flight restriction up in this state? The FAA lists it before the visit starts and drops it afterwards. */
export const vipIn = (restrictions, state) => restrictions.some((r) => r.state === state && r.type === 'VIP');

// US military airspace close to a situation: the Florida Straits for Cuba, the waters around Guam for Taiwan.
const NEAR = { cuba: { box: [22, -87, 25.3, -78], place: 'Florida Straits' }, taiwan: { box: [10, 140, 18, 149], place: 'Waters around Guam' } };
export function fromMilitaryAirspace(history, areas, now, url) {
  const out = [];
  for (const [situation, { box: [s, w, n, e], place }] of Object.entries(NEAR)) {
    const mine = areas.filter((a) => a.polygon.some(([y, x]) => y >= s && y <= n && x >= w && x <= e));
    const each = mine.map((a) => ({ ...a, hours: hoursBooked(a.windows, now, now + DAY) })).filter((a) => a.hours > 0);
    const hours = Math.round(each.reduce((sum, a) => sum + a.hours, 0));
    const u = usual(history, `sua:${situation}`, hours, now), p = each[0]?.polygon;
    out.push({ kind: 'military_airspace', situation, label: `Military airspace booked: ${place}`, place, lat: p ? +(p.reduce((a, c) => a + c[0], 0) / p.length).toFixed(3) : null, lon: p ? +(p.reduce((a, c) => a + c[1], 0) / p.length).toFixed(3) : null, time: iso(now),
      value: each.length ? `${hours} ${hours === 1 ? 'hour' : 'hours'} in the next 24: ${each.slice(0, 5).map((a) => a.id).join(', ')}` : 'None booked in the next 24 hours', normal: u.text, supports: u.above, source: FAA, url,
      falseAlarms: 'This is standing military training airspace, and the FAA gives no purpose. No record of past bookings is public, so this has not been tested on past operations.' });
  }
  return out;
}

// Airports that serve or sit beside US bases near a situation.
export const AIRPORTS = { cuba: { EYW: ['Key West', 24.556, -81.76], MIA: ['Miami', 25.793, -80.29], SJU: ['San Juan', 18.439, -66.002], BQN: ['Aguadilla', 18.495, -67.129], PSE: ['Ponce', 18.008, -66.563], STT: ['St. Thomas', 18.337, -64.973], STX: ['St. Croix', 17.702, -64.799] },
  taiwan: { GUM: ['Guam', 13.484, 144.797], SPN: ['Saipan', 15.119, 145.729] } };
/** Airports closed outright. Closures to one kind of aircraft ("CLSD TO NON SKED...") are routine and left out. */
export function airportClosures(xml) {
  if (!/<AIRPORT_STATUS_INFORMATION>/.test(xml)) throw new Error('unexpected FAA airport status');
  return [...xml.matchAll(/<Airport>\s*<ARPT>(\w+)<\/ARPT>\s*<Reason>([\s\S]*?)<\/Reason>([\s\S]*?)<\/Airport>/g)]
    .map((m) => ({ code: m[1], text: plain(m[2]), start: plain(m[3].match(/<Start>(.*?)<\/Start>/)?.[1] || ''), reopen: plain(m[3].match(/<Reopen>(.*?)<\/Reopen>/)?.[1] || '') }))
    .filter((c) => /\bAP CLSD\b(?! (?:TO|EXC)\b)/.test(c.text));
}
export function fromClosures(closed, now) {
  return Object.entries(AIRPORTS).flatMap(([situation, list]) => closed.filter((c) => list[c.code]).map((c) => ({ kind: 'airport_closed', situation, label: `${list[c.code][0]} airport closed`, place: list[c.code][0], lat: list[c.code][1], lon: list[c.code][2], time: iso(now),
    value: `${c.start} to ${c.reopen}`, normal: 'Rare for a whole airport', supports: false, source: FAA, url: 'https://nasstatus.faa.gov/', falseAlarms: 'Storms, runway work and accidents close airports far more often than military operations do.' })));
}

/** New naval or security notices from the Coast Guard near a situation. `prev` holds the notice numbers already seen. */
export function fromSeaNotices(prev, notices, now, url) {
  const next = {}, out = [];
  const boxes = { cuba: SITUATIONS.cuba.box, taiwan: NEAR.taiwan.box };
  for (const n of notices) {
    const seen = next[n.id] = prev ? (n.id in prev ? prev[n.id] : now) : null; // on the first run every notice is old news, and null marks it
    if (!seen || now - seen >= 7 * DAY) continue;
    for (const [situation, [s, w, no, e]] of Object.entries(boxes)) {
      const p = n.polygon.find(([y, x]) => y >= s && y <= no && x >= w && x <= e);
      if (p) out.push({ kind: 'sea_notice', situation, label: `New Coast Guard notice: ${n.type.toLowerCase() || 'closed waters'}`, place: n.where || SITUATIONS[situation].main, lat: p[0], lon: p[1], time: iso(seen), value: n.text.slice(0, 200), normal: 'Most are renewals of standing practice areas', supports: false,
        source: 'US Coast Guard', url, falseAlarms: 'Practice areas are renewed each year under a new number. Read the notice before drawing anything from it.' });
    }
  }
  return { out, next };
}

/** The European Union's airspace warnings now in force. */
export function euBulletins(j) {
  if (!Array.isArray(j?.conflict_zones) || j.conflict_zones.length < 5) throw new Error('unexpected EU airspace warning list');
  return j.conflict_zones.filter((z) => z.status === 'Active').map((z) => ({ id: z.Nid, name: plain(z.name).replace(/^Airspace of (the )?/, ''), countries: plain(z.country || '').split(/,\s*/).filter(Boolean),
    issued: z.issued_date.slice(0, 10), updated: (z.updated || '').match(/\d{4}-\d\d-\d\dT[\d:]+[+-]\d\d:?\d\d/)?.[0].replace(/([+-]\d\d)(\d\d)$/, '$1:$2') || null, until: z.valid_until_date.split('/').reverse().join('-') }));
}
// The conflict on the map that each country's warning belongs to, by ISO code, and where to put the record.
const ZONE = { Syria: ['syria', 35, 38.5], Iran: ['iran'], Iraq: ['iran'], Bahrain: ['iran'], Lebanon: ['lebanon'], Jordan: ['iran'], 'Saudi Arabia': ['yemen-saudi'], Somalia: ['somalia', 5.2, 46.2], Mali: ['sahel', 17.6, -4], Yemen: ['yemen-saudi', 15.6, 47.6], Libya: [null, 27, 17], Afghanistan: ['afghanistan-pakistan', 33.9, 67.7],
  Pakistan: ['afghanistan-pakistan', 30.4, 69.4], Ukraine: ['ukraine', 48.4, 31.2], Sudan: ['sudan', 15.6, 30.2], Russia: ['ukraine', 55.8, 37.6], 'South Sudan': ['south-sudan', 7.3, 30.3], Ethiopia: ['ethiopia', 9.1, 40.5], Israel: ['gaza'], Egypt: ['gaza', 30.6, 33.6], India: [null, 22.9, 79.6], Niger: ['sahel', 17.6, 8.1], Myanmar: ['myanmar', 21.2, 96.5],
  Venezuela: [null, 7.1, -66.2], Cuba: ['cuba'], Taiwan: ['taiwan'], Kenya: ['somalia', 0.5, 37.9], 'Democratic Republic of the Congo': ['drc', -2.9, 23.7], "Democratic People's Republic of Korea": ['korea', 40.2, 127.2] };
export function fromEuBulletins(prev, list, now) {
  const next = {}, out = [];
  for (const b of list) {
    next[b.id] = prev ? (b.id in prev ? prev[b.id] : now) : null; // null: already there on the first run
    const country = b.countries.find((c) => ZONE[c]), z = ZONE[country] || [null], c = CENTRE[country], isNew = next[b.id] && now - next[b.id] < 14 * DAY;
    const situation = Object.keys(SITUATIONS).find((s) => b.countries.some((x) => SITUATIONS[s].countries.includes(x))) || null;
    out.push({ kind: 'flight_ban', situation, conflictId: z[0], label: `${isNew ? 'New EU' : 'EU'} warning to airlines: ${b.name}`, place: b.name, lat: z[1] ?? c?.[0] ?? null, lon: z[2] ?? c?.[1] ?? null, time: iso(now), value: `In force since ${b.issued}, valid until ${b.until}`,
      normal: `${list.length} are in force worldwide`, supports: false, source: 'European Union Aviation Safety Agency', url: 'https://www.easa.europa.eu/en/domains/air-operations/czibs',
      falseAlarms: 'These usually follow the first strikes. Of eight tied to an outbreak since 2022, seven came the same day or later. One came first: the January 2026 warning on Iran, 43 days before the war.' });
  }
  return { out, next };
}
