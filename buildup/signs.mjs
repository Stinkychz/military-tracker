// Warning signs named for a situation in watch.json. Each is seen, not_seen or no_data, by fixed rules. A sign is not a forecast.
import { km } from '../recorder/lib/geo.mjs';
import { FORCE_TYPES } from './estimate.mjs';

const H = 3600, DAY = 86400, iso = (t) => new Date(t * 1000).toISOString();
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

const RULES = {
  jets({ sit, forces, assets, now }) {
    const mine = forces.filter((r) => r.situation === sit.id), n = (k) => Math.max(0, ...mine.filter((r) => r.kind === k).map((r) => r.count));
    if (!mine.some((r) => r.kind === 'bomber')) return { state: 'no_data', time: iso(now), text: 'No staging area is watched here.' };
    const inAir = [...assets.values()].filter((a) => FORCE_TYPES.bomber.type.test(a.type || '') && (!a.country || sit.attackers.includes(a.country)) && a.p.some((p) => now - p[0] < DAY && km(p[1], p[2], ...sit.target) < 1000)).length;
    const b = Math.max(n('bomber'), inAir), f = n('fighter'), seen = b > 0 || f >= 4;
    return { state: seen ? 'seen' : 'not_seen', time: iso(now), text: seen ? `${b} bombers and ${f} fighter or jamming jets heard nearby or newly landed.` : `No bombers heard near ${sit.name}, and ${f} fighter or jamming jets newly landed.`, source: 'adsb.lol recorded tracks', url: 'https://www.adsb.lol/' };
  },
  airspace({ sit, sign, now, clues, sensors, official, readings }) {
    const hit = clues.find((c) => now - Date.parse(c.time) / 1000 < 7 * DAY && ((c.supports === true && ((c.kind === 'airspace_warning' && c.situation === sit.id) || (c.kind === 'airports' && c.place === sign.country)))
      || (c.kind === 'flight_ban' && c.situation === sit.id && /^New /.test(c.label))));      // an EU warning counts only while it is new
    if (hit) return { state: 'seen', time: hit.time, text: `${hit.label}. ${hit.value}.`, source: hit.source, url: hit.url };
    const airports = sensors.sources?.airports?.ok || 0, faa = Date.parse(official.sources?.airspace?.lastOk || 0) / 1000, last = Math.min(airports, faa);
    const f = (readings.flights?.readings || []), late = f.filter((r) => now - r.t < DAY), before = f.filter((r) => now - r.t >= DAY && now - r.t < 15 * DAY);
    const learned = late.length >= 12 && before.length >= 14 * 12, usual = learned ? before.reduce((s, r) => s + r.heard, 0) / before.length : 0, cur = learned ? late.reduce((s, r) => s + r.heard, 0) / late.length : 0;
    if (learned && usual >= 2 && cur < 0.4 * usual) return { state: 'seen', time: iso(late.at(-1).t), text: `Aircraft heard near ${sign.city} fell to ${cur.toFixed(1)} at a time over the last day, from ${usual.toFixed(1)} over two weeks.`, source: 'adsb.lol', url: 'https://www.adsb.lol/' };
    if (now - last > 6 * H) return { state: 'no_data', time: iso(Math.max(last, 0)), text: 'The airspace sources have not answered for 6 hours.' };
    return { state: 'not_seen', time: iso(last), text: `No new US or EU warning to airlines about ${sign.country}, and its airports are sending weather reports.${learned ? '' : ' Air traffic is not compared yet: two weeks of readings are needed.'}`, source: 'US Federal Aviation Administration and NOAA', url: 'https://www.faa.gov/air_traffic/publications/us_restrictions' };
  },
  internet({ sign, now, readings }) {
    const r = readings.internet?.readings || [], l = r.at(-1), src = { source: 'RIPE NCC RIPEstat', url: 'https://stat.ripe.net/AS27725' };
    if (!l || now - l.t > DAY) return { state: 'no_data', time: l ? iso(l.t) : null, text: 'No reading in the last day.', ...src };
    const usual = r.length >= 48 ? median(r.slice(0, -1).map((x) => x.addresses)) : sign.addresses, cut = l.share < 0.5 || l.addresses < 0.6 * usual;
    return { state: cut ? 'seen' : 'not_seen', time: iso(l.t), text: `${Math.round(l.share * 100)}% of listening points abroad can reach ${sign.country}'s state network, which announces ${Math.round((l.addresses / usual) * 100)}% of its usual addresses.`, ...src };
  },
  ship({ sign, now, ships, assets, reports = [] }) {
    // A Navy report that it reached another country settles the question, however old its last position is.
    const done = reports.find((r) => r.country && !['US', sign.countryCode].includes(r.country) && /\b(arriv(?:es|ed|al)|anchors|moors)\b/i.test(r.title) && r.ships?.some((s) => 'us-' + s.hull.toLowerCase() === sign.ship) && now - Date.parse(r.date) / 1000 < 30 * DAY && now >= Date.parse(r.date) / 1000);
    if (done) return { state: 'not_seen', time: iso(Date.parse(done.date) / 1000), text: `${sign.name} went on past ${sign.country}: the US Navy reports it in ${done.place}.`, source: done.source, url: done.url };
    const at = [];
    for (const s of ships) if (s.id === sign.ship) at.push({ t: Date.parse(s.asOf) / 1000, lat: s.lat, lon: s.lon, place: s.place, source: s.source, url: s.url });
    for (const [id, a] of assets) if (id.startsWith('ms-') && new RegExp(sign.radioName, 'i').test(a.name || '') && a.country === 'US') { const p = a.p.at(-1); if (p) at.push({ t: p[0], lat: p[1], lon: p[2], place: 'at sea', source: 'Open Waters AIS', url: 'https://openwaters.io/ais/' }); }
    const l = at.sort((x, y) => x.t - y.t).at(-1), src = l && { source: l.source, url: l.url };
    if (!l || now - l.t > sign.freshDays * DAY) return { state: 'no_data', time: l ? iso(l.t) : null, text: `No position for ${sign.name} in ${sign.freshDays} days.${l ? ` Last known: ${l.place}.` : ''}`, ...src };
    const [s, w, n, e] = sign.box, near = l.lat >= s && l.lat <= n && l.lon >= w && l.lon <= e, late = l.t >= Date.parse(sign.shouldHaveLeftBy) / 1000;
    return { state: near && late ? 'seen' : 'not_seen', time: iso(l.t), text: near && late ? `${sign.name} is still near ${sign.country} after the date it should have passed.` : `${sign.name}'s last known place is ${l.place}. ${sign.plan}`, ...src };
  },
};
export function warningSigns(watch, ctx) {
  return watch.flatMap((sit) => (sit.signs || []).filter((g) => !g.until || ctx.now < Date.parse(g.until) / 1000).map((sign) => {
    let r; try { r = RULES[sign.rule]({ ...ctx, sit, sign }); } catch (e) { r = { state: 'no_data', time: null, text: 'This sign could not be worked out.' }; console.log(`::warning::sign ${sign.id}: ${e.message}`); }
    return { id: sign.id, situation: sit.id, label: sign.label, ...r, limits: sign.limits, source: r.source || null, url: r.url || null };
  }));
}
