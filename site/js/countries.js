// One page per country: everything it is known to have, then how much of that has a place. Big files load only when a country is opened.
import {el, link, fmtDay, dayMs, country} from './util.js';
import {db, opt, shipNameRows} from './data.js'; import {matcher} from './find.js';
import {X, num} from './extra.js'; import {gap} from './extra-views.js';
const p = (text, cls = '') => text ? el('p', {class: cls, text}) : null;
const tally = rows => el('ul', {class: 'tally'}, rows.map(([a, b, c]) => el('li', {}, el('span', {text: a}), el('b', {text: b ?? ''}), c ? el('small', {text: c}) : null)));
const cap = s => s.replace(/^./, c => c.toUpperCase()), fold = (title, n, rows) => rows.length ? el('details', {}, el('summary', {text: `${title}${n ? `, ${n}` : ''}`}), tally(rows)) : null;
const FILES = {fleets: 'roster/fleets.json', subs: 'roster/submarines.json', ships: 'roster/ships.json', missiles: 'missile-systems.json', people: 'ground/people.json', equipment: 'ground/equipment.json', china: 'china-navy.json', squads: 'roster/squadrons.json', cover: 'ground/coverage.json', abroad: 'ground/abroad.json'};
export const PLURAL = {fighter: 'Fighters', helicopter: 'Helicopters', trainer: 'Trainers', bomber: 'Bombers', drone: 'Drones', tanker: 'Tankers', attack: 'Attack aircraft', transport: 'Transport aircraft', reconnaissance: 'Reconnaissance aircraft', 'early warning': 'Early warning aircraft', 'maritime patrol': 'Maritime patrol aircraft', 'search and rescue': 'Search and rescue aircraft', other: 'Other aircraft'};
const F = {}, loading = {};
/** Resolves once every file a country page can use has answered, with or without data. */
export const loadCountries = () => loading.all ||= Promise.all(Object.entries(FILES).map(async ([k, f]) => { F[k] = await opt(f, true, true); if (!F[k]) db.missing.delete(f); })).then(() => { loading.done = true; setTimeout(() => loading.all = null, 36e5); });

const cat = id => X.accounted?.categories?.find(c => c.id === id), of = (id, c) => cat(id)?.countries?.find(q => q.country === c);
/** "2,987 placed recently, 1,739 too long ago, 53,701 never" from the four states that add up to the full number. */
export const split = c => [[c.confirmed, 'placed recently'], [c.estimated, 'in a likely area only'], [c.stale, 'placed too long ago'], [c.never, 'never placed']].filter(q => q[0]).map(([n, t]) => `${num(n)} ${t}`).join(', ');
export const count = c => `${c.minimum ? 'at least ' : ''}${num(c.known)}${c.high > c.known ? `–${num(c.high)}` : ''}`;
/** Kinds without a placed or missing split say what else is known: home bases, and how many countries publish no figure. */
export const restOf = c => split(c) || [c.homeKnown ? `${num(c.homeKnown)} with a known home base` : '', c.withoutFigure ? `no figure for ${num(c.withoutFigure)} countries` : ''].filter(Boolean).join(', ').replace(/^./, q => q.toUpperCase());

/** Every country named in any file, largest known force of aircraft first, warhead holders on top. */
export function countryList() {
  const codes = new Set([...X.forces.map(f => f.country), ...(X.accounted?.categories || []).flatMap(c => (c.countries || []).map(q => q.country))]);
  return [...codes].filter(c => /^[A-Z]{2}$/.test(c) && c !== 'XX').map(c => ({id: 'country-' + c, x: 'country', code: c, country: c, operator: c, name: country(c), planes: of('aircraft', c)?.known || 0, heads: X.forces.find(f => f.country === c)?.total || 0})).sort((a, b) => b.heads - a.heads || b.planes - a.planes);
}
export const subCountry = c => [c.heads ? `${num(c.heads)} warheads` : '', c.planes ? `${count(of('aircraft', c.code))} aircraft` : '', of('submarines', c.code) ? `${num(of('submarines', c.code).known)} submarines` : ''].filter(Boolean).join(', ');

/** The page listing all countries. */
export function viewCountries(ui) {
  const cats = X.accounted?.categories || [];
  return [el('h2', {text: 'Countries and totals'}), p('What is known to exist worldwide, and how much of it public sources can place.', 'gap'), cats.length ? tally(cats.map(c => [c.label, cap(count(c)), restOf(c)])) : p('Totals are not available right now.', 'dim'),
    X.accounted?.waiting?.length ? p(`Not counted yet: ${X.accounted.waiting.join(', ').toLowerCase()}.`, 'small dim') : null,
    p('“Never placed” is a gap in public sources. It does not mean something is hidden.', 'small dim'), el('h3', {text: 'Countries'}), ui.many(countryList())];
}
export function viewCountry(x, ui) {
  const c = x.code, out = [el('h2', {text: x.name})], f = X.forces.find(q => q.country === c), sub = of('submarines', c), ship = of('ships', c), air = of('aircraft', c);
  if (!loading.done) loadCountries().then(ui.again);
  const top = [[f, 'Nuclear warheads', f && num(f.total), f && `${num(f.deployed)} deployed, ${num(f.stored)} stored${f.retired ? `, ${num(f.retired)} retired` : ''}`], [air, 'Military aircraft', air && cap(count(air)), air && split(air)], [ship, 'Ships', ship && cap(count(ship)), ship && split(ship)], [sub, 'Submarines', sub && cap(count(sub)), sub && split(sub)]];
  const man = F.people?.countries?.[c], people = Array.isArray(F.people?.countries) ? F.people.countries.find(q => q.country === c) : man;
  const parts = (people?.estimates || []).filter(e => e.kind === 'part' && e.who);
  if (people?.active) top.push([1, 'Active troops', people.active.lo === people.active.hi ? num(people.active.hi) : `${num(people.active.lo)}–${num(people.active.hi)}`, parts.length ? `Separate forces: ${parts.map(e => `${e.who}, ${num(e.hi)}`).join('; ')}` : people.active.lo === people.active.hi ? '' : 'Sources disagree']);
  const land = F.cover?.countries?.[c], tanks = land?.tanks;
  if (tanks && tanks.hi != null) top.push([1, 'Tanks', `${tanks.unknownTypes ? 'At least ' : ''}${tanks.lo === tanks.hi ? num(tanks.hi) : `${num(tanks.lo)}–${num(tanks.hi)}`}`, '']);
  if (land?.units) top.push([1, 'Named ground units', num(land.units), `${num(land.unitsPlaced)} with a known home base`]);
  out.push(tally(top.filter(q => q[0]).map(q => q.slice(1))));
  if (!loading.done) return [...out, el('div', {class: 'skel'}), el('div', {class: 'skel'})];
  const fleet = F.fleets?.fleets?.find(q => q.country === c);
  if (fleet?.rows?.length) {
    const kinds = new Map(); for (const r of fleet.rows) kinds.set(r.kind, [...(kinds.get(r.kind) || []), r]);
    out.push(el('h3', {text: 'Aircraft'}), ...[...kinds].map(([k, rows]) => [k, rows, rows.reduce((n, r) => n + (r.count || 0), 0)]).sort((a, b) => b[2] - a[2]).map(([k, rows, n]) => fold(PLURAL[k] || cap(k), `${rows.some(r => r.count == null) ? 'at least ' : ''}${num(n)}`, [...rows].sort((a, b) => (b.count || 0) - (a.count || 0)).map(r => [r.variant && !r.variant.includes(r.type) ? `${r.type}, ${r.variant}` : r.variant || r.type, r.count == null ? 'No number' : num(r.count), `${r.operator}${r.basis ? `, counted ${r.basis}` : ''}`]))),
      el('p', {class: 'small dim'}, 'Published counts, some years old. Source: ', ...fleet.sources.flatMap((s, i) => [i ? ', ' : '', link(s.url, `Wikipedia, ${s.title}`)]), ' (CC BY-SA 4.0).', fleet.held ? ' These are the last good figures; the newest could not be read.' : ''));
  }
  for (const [key, title] of [['ships', 'Ships'], ['subs', 'Submarines']]) {
    const units = (F[key]?.units || []).filter(u => u.country === c && !['retired', 'building'].includes(u.status)), groups = (F[key]?.fleets || []).filter(u => u.country === c && !['retired', 'building'].includes(u.status)), classes = new Map();
    for (const u of units) classes.set(u.class || u.type, [...(classes.get(u.class || u.type) || []), u]);
    if (!units.length && !groups.length) continue;
    out.push(el('h3', {text: title}), ...[...classes].sort((a, b) => b[1].length - a[1].length).map(([k, l]) => fold(k, num(l.length), l.map(u => [`${u.name}${u.hull ? ` (${u.hull})` : ''}`, '', u.last ? `Last placed ${fmtDay(typeof u.last.t === 'number' ? u.last.t * 1000 : Date.parse(u.last.t))}${u.last.place ? `, ${u.last.place}` : ''}` : `Never placed${u.homePort ? `. Based at ${u.homePort.name}` : ''}`]))),
      groups.length ? tally(groups.map(g => [g.class || g.type, g.count == null ? g.countText || 'No number' : num(g.count)])) : null, groups.length ? p('Classes without a list of names are known only as a number.', 'small dim') : null, src((units[0] || groups[0]), F[key].licence));
  }
  if (c === 'CN' && F.china) out.push(el('h3', {text: 'Navy, by kind of ship'}), tally(F.china.totals.rows.map(r => [r.kind, num(r.china)])), p(chinaNote(F), 'small dim'), src(F.china));
  const eq = F.equipment?.countries?.[c];
  if (eq?.totals && Object.keys(eq.totals).length) out.push(el('h3', {text: 'Ground weapons'}), tally(Object.entries(eq.totals).map(([k, t]) => [cap(F.equipment.categories?.[k]?.label || (typeof F.equipment.categories?.[k] === 'string' ? F.equipment.categories[k] : k.replace(/([A-Z])/g, ' $1').toLowerCase())), t.n == null ? 'No number' : `${t.unknown ? 'At least ' : ''}${num(t.n)}`, t.stored ? `${num(t.stored)} more in storage` : ''])), p(eq.caveat, 'warn small'), src({url: eq.url, source: 'Wikipedia'}, 'CC BY-SA 4.0'));
  const ms = (Array.isArray(F.missiles) ? F.missiles : []).filter(m => m.operators?.some(o => o.country === c)), kinds = new Map(); for (const m of ms) kinds.set(m.kind, [...(kinds.get(m.kind) || []), m]);
  if (ms.length) out.push(el('h3', {text: 'Missiles and air defense'}), ...[...kinds].map(([k, l]) => fold(systemKind(k), num(l.length), l.map(m => [m.name, '', m.operators.find(o => o.country === c).text || 'No number given']))), p('Counts how many kinds of system, not how many missiles.', 'small dim'), el('p', {class: 'small dim'}, 'Source: ', link('https://en.wikipedia.org/', 'Wikipedia'), ' (CC BY-SA 4.0), a page per system.'));
  const sites = X.nuke.filter(s => s.operator === c); if (sites.length) out.push(el('details', {}, el('summary', {text: `Nuclear sites, ${sites.length}`}), ui.many(sites)));
  const away = (F.abroad?.deployments || []).filter(d => d.country === c && d.n > 0).sort((a, b) => b.n - a.n);
  if (away.length) out.push(fold('Troops abroad', num(away.reduce((n, d) => n + d.n, 0)), away.map(d => [d.where ? country(d.where) : d.mission, num(d.n), [d.where && d.mission, d.asOf && `counted ${d.asOf.slice(0, 7)}`].filter(Boolean).join(', ')])));
  const squads = (F.squads?.units || []).filter(u => u.country === c);
  const from = F.squads?.sources?.[squads[0]?.source];
  if (squads.length) out.push(fold('Squadrons and their home bases', num(squads.length), squads.map(u => [u.name, '', [u.aircraft, u.homeBase?.name].filter(Boolean).join(', ')])), p(`Where they belong, not where their aircraft are now.${from?.asOf ? ` This list is from ${from.asOf}.` : ''}`, 'small dim'), from ? src({url: from.url, source: `Wikipedia, ${from.title}`}, 'CC BY-SA 4.0') : null);
  const posts = X.missile.filter(s => s.operator === c); if (posts.length) out.push(el('details', {}, el('summary', {text: `Missile and air defense sites, ${posts.length}`}), ui.many(posts)));
  const gaps = X.gaps.filter(g => g.country === c); if (gaps.length) out.push(el('h3', {text: 'Missile sites left out'}), el('ul', {class: 'past-list'}, gaps.map(gap)));
  const bases = db.bases.filter(b => b.operator === c); if (bases.length) out.push(el('details', {}, el('summary', {text: `Bases, ${bases.length}`}), ui.many(bases)));
  const seen = db.assets.filter(a => a.country === c); if (seen.length) out.push(el('details', {}, el('summary', {text: `On the map from dated reports, ${seen.length}`}), ui.many(seen.map(a => ui.find(a.id) || a))));
  return out;
}
const SYSTEMS = {'long-air-defense': 'Long-range air defense', 'medium-air-defense': 'Medium-range air defense', 'short-air-defense': 'Short-range air defense', 'anti-ship-missile': 'Anti-ship missiles', 'ballistic-missile': 'Ballistic missiles', 'cruise-missile': 'Cruise missiles'};
export const systemKind = k => SYSTEMS[k] || cap(k.replace(/-/g, ' '));
// The two sources for China's submarines disagree, so the page says so instead of leaving two totals side by side.
export function chinaNote(F) {
  const live = u => u.country === 'CN' && !['retired', 'building'].includes(u.status);
  const report = F.china.totals.rows.filter(r => /submarine/i.test(r.kind)).reduce((n, r) => n + r.china, 0);
  const list = (F.subs?.units || []).filter(live).length + (F.subs?.fleets || []).filter(live).reduce((n, g) => n + (g.count || 0), 0);
  const kept = 'This count leaves out minelayers, minesweepers and support ships.';
  return report && list && report !== list ? `The sources disagree on submarines: this US report counts ${num(report)}, and the class list from Wikipedia above counts ${num(list)}. ${kept}` : kept;
}
const src = (x, licence) => x?.url ? el('p', {class: 'small dim'}, 'Source: ', link(x.url, x.source || 'link'), licence ? ` (${licence})` : '', x.asOf ? `, ${fmtDay(dayMs(String(x.asOf).slice(0, 10)))} ${String(x.asOf).slice(0, 4)}` : '') : null;

// Aircraft types in national fleets, for the search. The file is only fetched once somebody searches for something with a number or three letters in it.
let fleetFile = null, fleetRows = null;
const plain = s => s.toLowerCase().replace(/[^\p{L}\d]/gu, '');
/** "f35", "F-35" and "f 35" all find the F-35, but "f 3" does not: a number has to match to its end. */
export function fleetMatch(q, rows) {
  const w = plain(q), has = matcher(q); if (w.length < (/\d/.test(w) ? 2 : 3)) return [];
  const re = new RegExp(`(?:^|[^\\p{L}])${[...w].map(c => c.replace(/[^\p{L}\d]/gu, '')).join('[^\\p{L}\\d]*')}${/\d$/.test(w) ? '(?!\\d)' : ''}`, 'iu'), by = new Map();
  for (const r of rows) {
    // "bomber" and "Russian bomber" go by the kind; "Russia" alone names no aircraft.
    const what = `${r.type} | ${r.kind || ''}`, whose = country(r.country);
    if (!re.test(` ${r.type} ${r.variant || ''}`) && !(has(`${what} | ${whose}`) && !has(whose))) continue;
    const k = `${r.country}|${r.type}`, o = by.get(k) || {country: r.country, type: r.type, count: 0, open: false};
    if (r.count == null) o.open = true; else o.count += r.count; by.set(k, o);
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}
let shipRows = null, shipFile = null;
/** Ships on the navies' lists that nothing on the map shows, because no recent report or signal places them. */
export function shipHits(q, shown, again) {
  if (plain(q).length < 3) return [];
  if (!shipRows) { shipFile ??= shipNameRows().then(r => { shipRows = r; again(); }, () => { shipFile = null; }); return []; }
  // A hull number counts only when it is the whole search: "E-3" is an aircraft to most people, and a small Turkish boat.
  const has = matcher(q), seen = new Set(shown.map(x => `${x.country}|${plain(x.name || '')}`)), ids = new Set(shown.flatMap(x => [x.id, x.unit]));
  return shipRows.filter(([c, name, hull, type, id]) => !ids.has(id) && !seen.has(`${c}|${plain(name)}`) && (plain(hull) === plain(q) || has(`${name} | ${type} | ${country(c)}`) && !has(country(c))))
    .map(([c, name, hull, type, , , , home]) => ({country: c, title: `${name}${hull && !name.includes(hull) ? ` (${hull})` : ''}`, note: [type.replace(/^\W+/, ''), country(c), home && `home port ${home}`, 'no recent report'].filter(Boolean).join(', ')}));
}
export function fleetHits(q, again) {
  if (plain(q).length < 3 && !(/\d/.test(q) && plain(q).length > 1)) return [];
  if (!fleetRows) { fleetFile ??= opt('roster/fleets.json', true, true).then(f => { if (!f) { fleetFile = null; db.missing.delete('roster/fleets.json'); return; } fleetRows = (f.fleets || []).flatMap(c => (c.rows || []).map(r => ({...r, country: c.country}))); again(); }); return []; }
  return fleetMatch(q, fleetRows).map(o => ({country: o.country, title: `${country(o.country)}: ${o.type}`, note: o.count ? `${o.open ? 'At least ' : ''}${num(o.count)} in published counts` : 'No number published'}));
}
