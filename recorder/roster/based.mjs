// Shares each country's counted aircraft out over the home bases of its squadrons, so that every counted aircraft is shown once:
// at the base its unit belongs to, or in the country's number with no known base. The shares are worked out, not published.

const NAMES = ['Boeing 737', 'Typhoon', 'Rafale', 'Gripen', 'Tornado', 'Hawk', 'Merlin', 'Wildcat', 'Voyager', 'A400M', 'Chinook', 'Apache', 'Black Hawk', 'Tejas', 'Jaguar', 'Reaper', 'Heron', 'Dhruv', 'Cheetah', 'Chetak', 'Rudra', 'Prachand', 'Cougar', 'Puma', 'Panther', 'Dauphin', 'Lynx', 'Oryx', 'Wedgetail', 'Poseidon', 'Tutor', 'Juno', 'Prefect', 'Phenom', 'Mushshak', 'Kiran', 'Ching-kuo', 'Tucano', 'Alouette', 'Gazelle', 'Caravan', 'Hermes', 'Eitan', 'Alpha Jet', 'Shadow', 'Globemaster', 'King Air', 'Xingu', 'Mirage III', 'Mirage 5', 'Mirage F1', 'Mirage 2000'];
/** Names that lists use for a type that other lists call by its number. */
const SAME = [['Poseidon', 'P8'], ['AS[- ]?532\\w*', 'Cougar'], ['Hercules', 'C130']];
/** The aircraft types named in a text: { "F16": Set of variant letters }. "F-16C/D" and "F-16CJ" both name F16. */
export function typesIn(text) {
  const out = new Map(), add = (k, letters = []) => { if (!out.has(k)) out.set(k, new Set()); for (const l of letters) out.get(k).add(l); };
  const t = text.replace(/F\/A-?(?=\d)/g, 'FA-').replace(/\b(?:AH|UH|CH|MH|HH|SH)\/(?=[A-Z]{2}-)/g, '');
  for (const m of t.matchAll(/(?<![A-Za-z\d])([A-Za-z]{1,4})[- ]?(\d{1,3})(?!\d)([A-Z]{0,3}(?:\/[A-Z]{1,3}(?![\w-]))*)/g)) {
    if (/^(?:No|Mk|Blk|and|of|x|the|on|to|with|for|Det|Mil)$/i.test(m[1])) continue;
    add((m[1] + m[2]).toUpperCase(), m[3].replace(/[^A-Z]/g, ''));
  }
  for (const [name, code] of SAME) if (new RegExp(`\\b${name}\\b`, 'i').test(t)) add(code);
  for (const n of NAMES) if (new RegExp(`\\b${n}\\b`, 'i').test(t)) add(n);
  return out;
}
/** True when both name a type and don't clearly mean different variants, as with C-130H and C-130J. */
export function sameType(a, b) {
  for (const [k, x] of a) { const y = b.get(k); if (y && (!x.size || !y.size || [...x].some((l) => y.has(l)))) return true; }
  return false;
}
/** The most aircraft one unit is given. What is left over has no known base: many counted aircraft are stored or in units nobody lists. */
export function room(u) {
  if (u.most) return u.most;
  const size = /\b(?:wing|base|command|units at)\b/i.test(u.name) ? 75 : /brigade|regiment/i.test(u.name) ? 45 : 30;
  return u.kind === 'trainer' ? size * 3 : size;
}
/** What a unit may still take of one row: its room, or for a brigade whose holdings are published, that type's share of them. */
function space(x, row) {
  if (!x.holds) return x.left;
  const h = x.holds.find((k) => sameType(k.types, row.types));
  return h ? h.left : 0;
}
const service = (s) => (s || '').replace('Air National Guard', 'Air Force');
const add = (o, k, n) => { o[k] = (o[k] || 0) + n; };

/** The hand-kept army units in the form homeBases() reads, each with its own article as the source. */
export function armyUnits({ country, service: s, asOf, units }) {
  return Object.fromEntries(units.map(({ article, ...u }) => [`${country}|${article}|${u.name}`, { country, service: s, link: { title: article, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(article.replace(/ /g, '_'))}`, asOf }, units: [{ kind: 'helicopter', ...u }] }]));
}
/** Units kept by hand with the sources they name, one group per source and service, in the form homeBases() reads. */
export function keptUnits({ country, service: usual, asOf, sources, units }) {
  const out = {};
  for (const { source, service: s = usual, ...u } of units) (out[`${country}|${source}|${s}`] ||= { country, service: s, link: { asOf, ...sources[source] }, units: [] }).units.push({ ...u, operator: s });
  return out;
}
/** { bases, countries } from fleets.json and squadrons.json. `centre` gives a point per country for the number that has no base. */
export function based(fleets, squadrons, centre = {}) {
  const bases = new Map(), countries = [];
  for (const f of fleets) {
    const units = squadrons.units.filter((u) => u.country === f.country).map((u) => ({ u, types: typesIn(u.aircraft || ''), left: room(u), holds: u.holds?.map(([type, most]) => ({ types: typesIn(type), left: most })), kinds: {}, count: 0 }));
    const rows = f.rows.filter((r) => r.count > 0).map((r) => ({ r, left: r.count, types: typesIn(`${r.type} ${r.variant}`) })), kinds = {};
    for (const { r } of rows) { kinds[r.kind] ||= { total: 0, based: 0 }; kinds[r.kind].total += r.count; }
    const share = (row, list) => {
      // Equal shares, one aircraft at a time, until the row or the room runs out.
      let open = list.filter((x) => space(x, row) > 0);
      while (row.left > 0 && open.length) {
        const each = Math.max(1, Math.floor(row.left / open.length));
        for (const x of open) { const n = Math.min(each, space(x, row), row.left); if (x.holds) x.holds.find((k) => sameType(k.types, row.types)).left -= n; else x.left -= n; row.left -= n; x.count += n; add(x.kinds, row.r.kind, n); if (x.u.homeBase.lat !== null) kinds[row.r.kind].based += n; }
        open = open.filter((x) => space(x, row) > 0);
      }
    };
    const mine = (row, x) => !row.r.operator || !x.u.operator || service(row.r.operator) === service(x.u.operator);
    for (const row of rows) share(row, units.filter((x) => mine(row, x) && sameType(row.types, x.types)));
    // Some lists name units without their aircraft. Those take what is left of the kind their name gives.
    for (const row of rows) share(row, units.filter((x) => !x.u.aircraft && mine(row, x) && x.u.kind === row.r.kind));
    for (const { u, count, kinds: k } of units) {
      if (u.homeBase.lat === null || !count) continue;
      const key = `${u.country}-${u.homeBase.lat.toFixed(2)}-${u.homeBase.lon.toFixed(2)}`, src = squadrons.sources[u.source];
      if (!bases.has(key)) bases.set(key, { id: `based-${key}`, name: u.homeBase.name, country: u.country, lat: u.homeBase.lat, lon: u.homeBase.lon, asOf: src?.asOf || null, count: 0, kinds: {}, units: [] });
      const b = bases.get(key);
      b.count += count; for (const [kind, n] of Object.entries(k)) add(b.kinds, kind, n);
      b.units.push({ id: u.id, name: u.name, kind: u.kind, aircraft: u.aircraft.slice(0, 60), count });
    }
    const total = rows.reduce((n, x) => n + x.r.count, 0), at = Object.values(kinds).reduce((n, k) => n + k.based, 0);
    if (total) countries.push({ country: f.country, lat: centre[f.country]?.[0] ?? null, lon: centre[f.country]?.[1] ?? null, total, based: at, noBase: total - at, kinds });
  }
  return { bases: [...bases.values()], countries };
}
