// Detail panels and layer pages for the layers in extra.js. `ui` carries the shared pieces from app.js.
import {el, link, fmtDay, fmtBoth, dayMs, dayOf, agoDays, agoMin, ageDays, country} from './util.js';
import {db} from './data.js';
import {X, ownHome, HELD, warheadText, num, loadPhotos} from './extra.js'; import {PLURAL} from './countries.js';

const p = (text, cls = '') => text ? el('p', {class: cls, text}) : null;
const src = x => x.url || x.source ? el('p', {class: 'small'}, 'Source: ', link(x.url, x.source || 'link')) : null;
const head = (name, line) => [el('h2', {text: name}), p(line, 'dim')];
const items = l => el('ul', {class: 'past-list'}, l);
/** Label, number and a second line; the pieces of every table here. */
const tally = rows => el('ul', {class: 'tally'}, rows.map(([a, b, c]) => el('li', {}, el('span', {text: a}), el('b', {text: b}), c ? el('small', {text: c}) : null)));
const creditsOf = re => el('p', {class: 'small dim'}, X.credits.asia?.filter(q => re.test(q.source)).flatMap(q => [link(q.url, q.source), ' (', link(q.licenseUrl, q.license || 'terms'), q.changed ? `). ${q.changed} ` : '). ']));
const days = d => `${fmtDay(dayMs(d))} ${d.slice(0, 4)}`;

const KIND = {'icbm-field': 'Missile silos', 'nuclear-missile-base': 'Nuclear missile base', 'missile-base': 'Missile base', 'nuclear-air-base': 'Air base with a nuclear role', 'nuclear-sub-base': 'Missile submarine base', 'nuclear-storage': 'Nuclear weapons storage', 'nuclear-production': 'Nuclear weapons production', 'missile-defense': 'Missile defense', 'nuclear-test-site': 'Nuclear test site'};
const SITE = {'missile-defense': 'Missile defense', 'air-defense': 'Air defense', 'warning-radar': 'Early warning radar', 'missile-base': 'Missile base', 'missile-production': 'Missile plant'};
const BASIS = {published: 'Published estimate for this site.', derived: 'Worked out from published launchers and warheads per missile.', modelled: 'Tracker’s own rough estimate. Nobody publishes a number for this site.'};
function force(f) { return [country(f.country), num(f.total), [`${num(f.deployed)} deployed`, `${num(f.stored)} stored`, f.retired ? `${num(f.retired)} retired, waiting to be taken apart` : ''].filter(Boolean).join(', ') + (f.sumNote ? `. ${f.sumNote}` : '')]; }
export function warheads(s) {
  const w = s.warheads;
  if (!w) return el('div', {class: 'fresh'}, el('b', {text: 'No warhead estimate'}), el('span', {class: 'dim', text: s.warheadsNote || (s.kind === 'missile-base' ? 'This base is not listed as holding nuclear weapons.' : 'No public source gives a number for this site.')}));
  return el('div', {class: 'fresh'}, el('b', {text: `${warheadText(w).replace(/^[a-z]/, c => c.toUpperCase())} warheads${w.meaning === 'assigned' ? ' assigned here' : ''}`}), el('span', {class: 'dim', text: `${w.meaning === 'assigned' ? 'They may be at sea or in storage elsewhere. ' : ''}${BASIS[w.basis] || ''} Estimate dated ${days(w.asOf)}.`}), w.likely ? el('p', {text: `Most likely around ${num(w.likely)}.`}) : null, el('p', {text: w.how}), el('p', {class: 'small'}, 'Source: ', link(w.url, w.source)));
}
function nuke(s, ui) {
  const f = X.forces.find(q => q.country === s.operator), base = s.base && db.byId.get(s.base), more = (base?.nuke || []).filter(i => i !== s.id).map(i => db.byId.get(i)).filter(Boolean);
  return [...head(s.name, `${KIND[s.kind] || 'Nuclear site'}, ${s.place}${s.operator !== s.country ? `. Weapons belong to ${country(s.operator)}` : ''}`), warheads(s), p(s.note, 'gap'),
    s.precision === 'area' ? p(`Only the surroundings are known. The site is within about ${s.radiusKm} km of the marker.`, 'small dim') : null,
    p(`Site last described ${days(s.asOf)}. Position from ${s.positionFrom}.`, 'small dim'), src(s),
    base || more.length ? el('h3', {text: 'Same place'}) : null, ...[base, ...more].filter(Boolean).map(ui.row), f ? el('h3', {text: `${country(f.country)} in total`}) : null, f ? tally([force(f)]) : null, f ? ui.row(ui.find(`country-${f.country}`)) : null, f ? p('Site estimates leave out most stored warheads, so they don’t add up to this.', 'small dim') : null];
}
const missile = s => [...head(s.name, `${SITE[s.kind] || 'Missile site'}, ${s.place}${s.operator !== s.country ? `. Run by ${country(s.operator)}` : ''}`), s.system ? el('div', {class: 'fresh'}, el('b', {text: s.system}), s.mobile ? el('span', {class: 'dim', text: 'These launchers move. The circle is around their home base, and they may be somewhere else now.'}) : null) : null, p(s.note, 'gap'),
  s.ring && !s.mobile ? p(`Only the surroundings are known. The site is within about ${s.radiusKm} km of the middle of the circle.`, 'small dim') : null, p(`Last described ${days(s.asOf)}. Position from ${s.positionFrom}.`, 'small dim'), src(s)];
const firing = a => [...head(a.name, a.place), el('div', {class: 'fresh'}, el('b', {text: a.windows?.length ? `${fmtBoth(Date.parse(a.windows[0].start))} to ${fmtBoth(Date.parse(a.windows.at(-1).end))}` : `In force until ${fmtBoth(a.until)}`}), el('span', {class: 'dim', text: a.kind === 'mine' ? `Reported ${fmtBoth(a.from)}. It may have been cleared since.` : a.kind === 'airspace' ? 'Booked times. A booking doesn’t show that anyone flew.' : `Announced ${fmtDay(a.from)}. A notice doesn’t show that anything was fired.`})), el('h3', {text: 'The notice'}), p(a.text, 'notice'), src(a)];
const clue = c => [...head(c.name, `${c.supports ? 'Unusual reading' : c.kind === 'launch' ? 'Planned launch' : 'Not shown to be unusual'}${c.place ? `, ${c.place}` : ''}`), el('div', {class: 'fresh'}, el('b', {text: c.value}), el('span', {class: 'dim', text: `${c.normal ? `Normal: ${c.normal}. ` : ''}${fmtBoth(c.t)}.`})), c.falseAlarms ? el('h3', {text: 'Ordinary causes'}) : null, p(c.falseAlarms), p('A clue on its own proves nothing.', 'small dim'), src(c)];
const sight = s => [...head(s.name, `Reported by Japan${s.joint ? ', sailing together with another navy' : ''}`), el('div', {class: 'fresh'}, el('b', {text: s.strait ? s.place : s.place?.replace(/^./, c => c.toUpperCase())}), el('span', {text: `${s.hasTime ? fmtBoth(s.t) : fmtDay(s.t)}, ${agoDays(s.age ?? 0)}. `}), el('span', {class: 'dim', text: s.strait ? 'They passed through this strait. The marker is only its middle.' : 'A past sighting. They have moved since.'})),
  s.ships?.length ? items(s.ships.map(q => el('li', {}, q.class, q.hull ? el('div', {class: 'small dim', text: `Hull number ${q.hull}`}) : null))) : null, s.heading ? p(`Heading ${s.heading}.`, 'gap') : null, s.presumed ? p('Japan says the nationality is presumed.', 'small dim') : null, src(s)];
const patrol = q => [...head(q.name, `${q.aircraft}, ${country(q.country)}`), el('div', {class: 'fresh'}, el('b', {text: fmtBoth(Date.parse(q.start))}), el('span', {class: 'dim', text: `${q.lowMinutes} minutes low over open sea, ${q.circles} circles, until ${fmtBoth(Date.parse(q.end))}.`})), p(q.note), p('It does not mean a submarine was found.', 'small dim'), src(q)];
const exercise = e => [...head(e.name, `Exercise, ${e.place}`), el('div', {class: 'fresh'}, el('b', {text: e.start && e.end ? `${days(e.start)} to ${days(e.end)}` : e.end ? `Ends ${days(e.end)}` : e.dates.replace(/^./, c => c.toUpperCase())}), el('span', {class: 'dim', text: e.dates === 'announced' ? 'Announced dates.' : 'No exact dates announced.'})), p(e.who), p(e.note, 'gap'), src(e)];
const runit = u => [...head(u.name, 'Russian unit'), el('div', {class: 'fresh'}, el('b', {text: `Around ${u.area}`}), el('span', {class: 'dim', text: `Reported ${days(u.reported)} by ${u.by}. Shown on purpose as a wide area, because the map doesn’t pinpoint troops on the ground.`})), p(u.note), src(u)];
const anomaly = a => [...head(a.name, `Missing longer than usual, ${a.strength} evidence${a.place ? `, ${a.place}` : ''}`), a.since ? p(`Since ${typeof a.since === 'number' ? fmtDay(a.since * 1000) : days(String(a.since).slice(0, 10))}`) : null, el('h3', {text: 'What is unusual'}), items((a.evidence || []).map(t => el('li', {text: typeof t === 'string' ? t : t.text}))), el('h3', {text: 'Ordinary explanations'}), items((a.ordinary || []).map(t => el('li', {text: typeof t === 'string' ? t : t.text}))), p(X.anomaly?.note, 'small dim')];
const troops = c => c.mission ? [...head(c.name, c.mission), el('div', {class: 'fresh'}, el('b', {text: `${num(c.n)} troops`}), el('span', {class: 'dim', text: `Counted ${days(c.asOf.length > 7 ? c.asOf : c.asOf + '-01')}. Known only for the country, not a place in it.`})), src(c)] : [...head(c.name, 'US troops based here'), el('div', {class: 'fresh'}, el('b', {text: `${num(c.activeDuty)} on active duty`}), el('span', {class: 'dim', text: `Permanently assigned, ${days(X.troops.asOf)}.${c.change ? ` ${num(Math.abs(c.change))} ${c.change > 0 ? 'more' : 'fewer'} than ${days(X.troops.previousAsOf)}.` : ''}`})), tally(Object.entries(c.services || {}).filter(q => q[1]).map(([k, n]) => [k.toLowerCase().replace(/\b\w/g, q => q.toUpperCase()), num(n)])), p(X.troops.note, 'warn small'), src(X.troops)];

function front(s, ui, page) {
  const r = X.front?.reports[0], c = X.control, war = db.byId.get('ukraine'), hit = s?.sector && s;
  const other = X.front?.reports.slice(1).flatMap(q => q.sectors.filter(k => hit && k.id === hit.id).map(k => [fmtDay(Date.parse(q.published)), k.attacks == null ? 'No number' : num(k.attacks)])) || [];
  return [...(hit || !page ? head(hit ? hit.name : 'Front line in Ukraine', hit ? 'Sector of the front in Ukraine' : c ? `Control as of ${days(c.asOf)}` : 'Control map not available right now') : [p(c ? `Shaded ground is held by Russia, as of ${days(c.asOf)}.` : 'The control map is not available right now.')]),
    hit ? el('div', {class: 'fresh'}, el('b', {text: hit.attacks == null ? 'No number given' : `${num(hit.attacks)} Russian attacks`}), el('span', {class: 'dim', text: `Counted by Ukraine for the day before ${fmtDay(Date.parse(hit.published || r.published))}.`})) : null, other.length ? tally(other) : null,
    !hit && r ? el('h3', {text: `${num(r.total)} Russian attacks in a day`}) : null, !hit && r ? tally([...r.sectors].sort((a, b) => (b.attacks ?? -1) - (a.attacks ?? -1)).map(k => [k.name, k.attacks == null ? 'No number' : num(k.attacks)])) : null, p(X.front?.note, 'small dim'), r ? src({url: r.url, source: X.front.source}) : null,
    !hit && c?.changes?.length ? el('h3', {text: 'Places that changed hands, past 30 days'}) : null, !hit && c?.changes?.length ? tally(c.changes.slice(0, 25).map(q => [q.name, {RU: 'Russia', UA: 'Ukraine', contested: 'Contested'}[q.to] || q.to, `${fmtDay(dayMs(q.date))}, before that ${{RU: 'Russia', UA: 'Ukraine', contested: 'contested'}[q.from] || q.from}`])) : null, !hit && c ? p(c.note, 'small dim') : null, !hit && c ? src(c) : null,
    !hit && X.units.length ? el('h3', {text: 'Russian units reported'}) : null, ...(hit ? [] : X.units.map(ui.row)), war ? el('h3', {text: 'Part of'}) : null, war ? ui.row(war) : null];
}
const pct = p => `${Math.round(p * 100)}%`;
function est(e, ui) {
  const seen = e.from, unit = db.byId.get(e.unit), list = e.air ? e.fields : e.seas;
  return [...head(e.name, [e.hull !== e.name && e.hull, e.class, country(e.country)].filter(Boolean).join(', ')),
    el('div', {class: 'fresh'}, el('b', {text: 'Estimated, not seen here'}), el('span', {text: `Probably within ${num(e.radiusKm)} km of here, ${pct(e.p)} chance.`})),
    list?.length ? el('h3', {text: e.air ? 'Likely airfields' : 'Likely seas'}) : null, list?.length ? tally(list.map(s => [e.air ? s.name : s.sea, pct(s.p)])) : null,
    el('h3', {text: 'Based on'}), e.basis === 'home port' ? p('No sighting this year. Only its home port is known.') : null,
    seen ? p(`${e.basis === 'home port' ? 'Home port' : e.air ? 'Last signal' : 'Last sighting'}: ${e.air ? '' : seen.place}${seen.asOf ? `${e.air ? '' : ', '}${days(String(seen.asOf).slice(0, 10))}` : ''}`) : null, p(e.method, 'gap'), p(e.tested || 'Not tested.', 'small dim'), src(e),
    unit ? el('h3', {text: 'Last report'}) : null, unit ? ui.row(ui.find(e.unit)) : null];
}
/** One thing the missile list leaves out, and why. */
export const gap = g => el('li', {}, g.country ? el('b', {text: `${country(g.country)}. `}) : null, g.note.replace('missile-systems.json', 'the list of systems').replace('missile-sites.json', 'the list of sites'), g.url ? el('div', {class: 'small'}, link(g.url, g.source || 'link')) : null);
const CREW = {fighter: 'Fighters', helicopter: 'Helicopters', trainer: 'Training', other: 'Other', attack: 'Attack', drone: 'Drones', tanker: 'Tankers', bomber: 'Bombers'};
const squadrons = n => `${num(n)} ${n === 1 ? 'squadron or unit' : 'squadrons and units'}`;
const army = h => [...head(h.name, `Home base in ${country(h.country)}`), el('div', {class: 'fresh'}, el('b', {text: `${num(h.units.length)} ground ${h.units.length === 1 ? 'unit' : 'units'}`}), el('span', {class: 'dim', text: `They belong here. They may be deployed elsewhere. ${h.radiusKm > 5 ? 'Only the town is known.' : ''}`})),
  items(h.units.map(u => el('li', {}, link(u.url, u.name), el('div', {class: 'small dim', text: [u.type, u.size, u.partOf && `part of ${u.partOf}`, u.asOf && `list from ${u.asOf}`].filter(Boolean).join(', ')})))), p('Source: Wikipedia (CC BY-SA 4.0), a page per unit.', 'small dim')];
const SHIPS = {carrier: 'Aircraft carriers', amphib: 'Amphibious ships', mine: 'Mine warfare ships', support: 'Support ships', patrol: 'Patrol ships and boats', surface: 'Warships', ship: 'Other ships', sub: 'Submarines'};
const kindName = k => PLURAL[k] || SHIPS[k] || k.replace(/^./, c => c.toUpperCase());
const planes = n => `${num(n)} aircraft`, vessels = n => `${num(n)} ${n === 1 ? 'ship' : 'ships'}`;
const byKind = kinds => Object.entries(kinds || {}).filter(q => q[1] > 0).sort((a, b) => b[1] - a[1]).map(([k, n]) => [kindName(k), num(Math.round(n))]);
const belong = h => h.holds === 'sea' ? `${vessels(h.n)} ${h.n === 1 ? 'belongs' : 'belong'} here` : `About ${planes(h.n)} belong here`;
const homeOf = h => [...head(h.name, `Home ${h.holds === 'sea' ? 'port' : 'base'} in ${country(h.country)}`), el('div', {class: 'fresh'}, el('b', {text: belong(h)}), el('span', {class: 'dim', text: h.holds === 'sea' ? 'They may be at sea or in another port right now.' : 'They may be flying or deployed elsewhere right now.'})), tally(byKind(h.kinds)),
  h.units.length ? el('h3', {text: h.holds === 'sea' ? 'Ships' : 'Units'}) : null, h.units.length ? tally(h.units.map(u => h.holds === 'sea' ? [u.name || u.hull, u.name ? u.hull : '', ''] : [u.name, u.count ? `about ${num(Math.round(u.count))}` : '', u.aircraft || (u.kind && kindName(u.kind)) || ''])) : null,
  h.holds === 'sea' ? p('Home ports are from published ship lists.', 'small dim') : p('Worked out by sharing the country’s published fleet among its known squadrons, so these numbers are estimates.', 'small dim'), h.asOf ? p(`The ${h.holds === 'sea' ? 'oldest list used' : 'squadron list'} is from ${h.asOf}.`, 'small dim') : null];
/** What a country has whose base or port nobody names, beside its full count. */
const without = (c, what, word) => c ? [el('h3', {text: what}), p(`${num(c.total)} counted. ${c.based ? `${word === 'base' ? 'About ' : ''}${num(c.based)} are drawn at the ${word} they belong to. ` : ''}${num(c.noBase)} have no known ${word}.`),
  tally(Object.entries(c.kinds || {}).filter(q => q[1].total > 0).sort((a, b) => b[1].total - a[1].total).map(([k, v]) => [kindName(k), num(v.total), v.total > v.based ? `${num(Math.round(v.total - v.based))} with no known ${word}` : ''])),
  Object.keys(c.fleets || {}).length ? p(`Known only by fleet: ${Object.entries(c.fleets).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${num(n)}`).join(', ')}.`) : null] : [];
const natl = (c, ui) => [...head(country(c.country), 'Planes and ships with no known home'), el('div', {class: 'fresh'}, el('b', {text: lacking(c)}), el('span', {class: 'dim', text: 'They are in published counts, but no list we can use says where they belong. This marker stands for the whole country, not a place.'})),
  ...without(c.air, 'Military aircraft', 'base'), ...without(c.sea, 'Ships and submarines', 'port'), ui.find('country-' + c.country) ? el('h3', {text: 'All forces'}) : null, ui.find('country-' + c.country) ? ui.row(ui.find('country-' + c.country)) : null];
const lacking = c => [c.air?.noBase ? planes(c.air.noBase) : '', c.sea?.noBase ? vessels(c.sea.noBase) : ''].filter(Boolean).join(' and ');
const home = h => h.army ? army(h) : h.n ? homeOf(h) : [...head(h.name, `Home base in ${country(h.country)}`), el('div', {class: 'fresh'}, el('b', {text: squadrons(h.units.length)}), el('span', {class: 'dim', text: `They belong here. Their aircraft may be deployed elsewhere.${h.asOf ? ` This list is from ${h.asOf}.` : ''}`})),
  tally(h.units.map(u => [u.name, '', [u.aircraft, CREW[u.kind] || u.kind?.replace(/^./, c => c.toUpperCase()), u.operator].filter(Boolean).join(', ')])), h.url ? el('p', {class: 'small'}, 'Source: ', link(h.url, h.source), ' (CC BY-SA 4.0)') : null];
const VIEW = {natl, home, est, nuke, missile, firing, clue, sight, patrol, exercise, runit, anomaly, troops, front};
export const viewExtra = (x, ui) => VIEW[x.x](x, ui);
export function subExtra(x) {
  if (x.x === 'nuke') return x.count ? `${x.count} warheads, ${country(x.operator)}` : `${KIND[x.kind] || 'Nuclear site'}, ${country(x.operator)}`;
  if (x.x === 'natl') return `${lacking(x)}: no known base or port`;
  if (x.x === 'home' && x.n) return `${belong(x)}, ${country(x.country)}`;
  if (x.x === 'home') return `${x.army ? `${num(x.units.length)} ground ${x.units.length === 1 ? 'unit' : 'units'}` : squadrons(x.units.length)}, ${country(x.country)}`;
  if (x.x === 'est') return `Estimated, ${pct(x.p)} chance within ${num(x.radiusKm)} km`;
  if (x.x === 'missile') return `${SITE[x.kind] || 'Missile site'}${x.system ? `, ${x.system}` : ''}, ${country(x.operator)}`;
  if (x.x === 'firing') return `${x.place ? x.place + ', until' : 'Until'} ${fmtBoth(x.until)}`;
  if (x.x === 'clue') return `${x.value}${x.kind === 'launch' ? `, ${fmtBoth(x.t)}` : ''}`;
  if (x.x === 'sight') return `${x.place}, ${agoDays(x.age ?? 0)}`;
  if (x.x === 'patrol') return `${x.aircraft}, ${fmtDay(x.t)}`;
  if (x.x === 'exercise') return `${x.place}, ${x.start ? days(x.start) : x.dates}`;
  if (x.x === 'front') return x.attacks == null ? 'No number of attacks given' : `${num(x.attacks)} Russian attacks in a day, says Ukraine`;
  if (x.x === 'runit') return `Around ${x.area}, reported ${agoDays(ageDays(x.reported, Date.now()))}`;
  if (x.x === 'troops') return `${num(x.activeDuty)} ${x.mission ? '' : 'US '}troops${x.mission ? `, ${x.mission}` : ''}`;
  return x.place || '';
}

/** What a whole category looks like: everything that exists first, then how much of it is placed. */
function known(id) {
  const c = X.accounted?.categories?.find(q => q.id === id); if (!c) return [];
  const parts = [['confirmed', 'Placed recently'], ['estimated', 'Likely area only'], ['stale', 'Placed too long ago'], ['never', 'Never placed by a public source']].filter(([k]) => c[k]);
  return [el('div', {class: 'fresh'}, el('b', {text: `${c.minimum ? 'At least ' : ''}${num(c.known)} ${c.label.toLowerCase()} exist`}), parts.length ? tally(parts.map(([k, n]) => [n, num(c[k])])) : null, p(c.note, 'small dim'))];
}
/** An empty list must not read as "all is well" when the check itself is on hold. */
export const pausedText = codes => !codes?.length ? '' : `Aircraft check paused over the holidays for ${codes.length === 1 ? country(codes[0]) : `${codes.includes('US') ? 'the United States' : country(codes[0])} and ${num(codes.length - 1)} other ${codes.length === 2 ? 'country' : 'countries'}`}, because far fewer aircraft fly than normal. None is listed as missing there until flying picks up.`;
const paused = () => { const t = pausedText(X.anomaly?.aircraft?.holiday); return t ? p(t, 'warn small') : null; };
const learning = () => X.anomaly?.aircraft?.state === 'learning' ? p(`Learning what is normal for aircraft, ${X.anomaly.aircraft.days} of ${X.anomaly.aircraft.need} days recorded. Until then none is listed as missing.`, 'warn small') : null;
/** The page behind a layer's name: totals and notes that don't fit on the map. The list of what is drawn follows it. */
export const weak = a => a.x === 'anomaly' && a.strength === 'weak' && a.count === 1;
export function pageExtra(id, ui) {
  if (id === 'nuke') return [p(`Nine countries hold about ${num(X.forces.reduce((n, f) => n + f.total, 0))} warheads. All numbers are outside estimates. Governments don’t confirm them.`), X.forces.length ? tally(X.forces.map(force)) : null, X.forces[0] ? src(X.forces[0]) : null];
  if (id === 'army') {
    const f = X.armyFile; if (!f) return [p('The list of ground units is not available right now, or is still loading.')];
    const rest = f.units.filter(u => !ownHome(u) && !HELD.includes(u.country)), wide = rest.filter(u => u.lat != null), lost = rest.length - wide.length, held = f.units.filter(u => HELD.includes(u.country)).length;
    return [p(`${num(f.units.length)} ground units that Wikipedia describes as active, at their home bases. This is not where they are now.`), p(`${num(lost)} have no home base that could be placed.`, 'small dim'), wide.length ? el('details', {}, el('summary', {text: `Only a wide area known, ${wide.length}`}), p('Not on the map, because a marker would look more exact than it is. The distance is how far off the area can be.', 'small dim'), tally(wide.map(u => [u.name, `${num(u.radiusKm)} km`, [country(u.country), u.precision === 'parent' ? `known only from the unit above it${u.partOf ? `, ${u.partOf}` : ''}` : u.home].filter(Boolean).join(', ')]))) : null, held ? p(`Ukraine’s ${num(held)} units are left off the map on purpose, because of the war.`, 'warn small') : null];
  }
  if (id === 'home') {
    if (X.based) {
      const sum = f => (f?.countries || []).reduce((t, c) => [t[0] + c.total, t[1] + c.noBase], [0, 0]), air = sum(X.based.air), sea = sum(X.based.sea);
      return [p(`${num(air[0])} military aircraft are counted worldwide. About ${num(air[0] - air[1])} are drawn at the base they belong to, and ${num(air[1])} have no known base.`), sea[0] ? p(`${num(sea[0])} ships and submarines are counted. ${num(sea[0] - sea[1])} are drawn at their home port, and ${num(sea[1])} have no known port.`) : null, p('This is where they belong, not where they are now. Those seen flying or sailing are part of the same totals.', 'small dim'), ui.fold('No known base or port, by country', [...X.natl].sort((a, b) => b.n - a.n))];
    }
    const f = X.homeFile, lost = f?.units.filter(u => u.homeBase?.lat == null) || [];
    return f ? [p(`${squadrons(f.units.length)} at the bases they belong to. This is not where their aircraft are now.`), lost.length ? el('details', {}, el('summary', {text: `Base not placed on the map, ${lost.length}`}), tally(lost.map(u => [u.name, '', [u.aircraft, u.homeBase?.name, country(u.country)].filter(Boolean).join(', ')]))) : null] : [p('Squadron lists are not available right now, or are still loading.')];
  }
  if (id === 'est' || id === 'estair') return X.estView ? [p('Calculated, not seen. Nobody has reported these units at these places.'), p(id === 'est' ? X.estView.data.limits : 'Likely landing places of aircraft whose signal stopped in flight.', 'small dim'), el('p', {class: 'small dim'}, 'Based on: ', ...(X.estView.data.credits || []).flatMap((c, i) => [i ? ', ' : '', link(c.url, c.source), ` (${c.license})`]))] : [p('Estimates are not available right now, or are still loading.')];
  if (id === 'missile') return [p('Bases, fixed launch sites, warning radars and plants that public sources name. This is not every site. Each country’s page lists the systems it has.'), p('Circles are home bases of launchers that move. A list made by hand on the date shown at each site.', 'small dim'), X.gaps.length ? el('h3', {text: 'What is left out'}) : null, X.gaps.length ? items([...X.gaps].sort((a, b) => (b.why === 'withheld') - (a.why === 'withheld')).map(gap)) : null];
  if (id === 'clue') return [X.clue.length ? null : p('Nothing unusual was measured in the latest readings.'), learning(), paused(), ui.fold('Single aircraft not heard for longer than usual, weak evidence', (X.anomaly?.items || []).filter(weak)), ui.fold('Other readings, not shown to be unusual', X.other), ui.fold('Planned launches', X.planned)];
  if (id === 'firing') return [p('Areas that governments announced for firing, launches or other hazards. The notices are plans, not events.'), creditsOf(/Safety/)];
  if (id === 'patrol') return [p('Submarine-hunting aircraft that circled low over open sea in the past week. It does not mean a submarine was found.')];
  if (id === 'exercise') { const today = dayOf(Date.now()), next = X.exercise.filter(e => !(e.end && e.end < today) && !(e.start && e.start <= today)).sort((a, b) => (a.start || '9').localeCompare(b.start || '9')); return [p('Shown on the map only while they run.'), next.length ? el('h3', {text: 'Coming up'}) : null, ...next.map(ui.row)]; }
  if (id === 'sight') return [p('Warships that Japan’s military saw and reported in the past 30 days.'), creditsOf(/Joint Staff|Coast Guard/), ...(X.senkaku.length ? [el('h3', {text: 'Chinese coast guard near the Senkaku Islands'}), tally(X.senkaku.slice(0, 7).map(d => [fmtDay(dayMs(d.date)), `${d.contiguousZone} ships`, d.territorialWaters ? `${d.territorialWaters} of them in waters Japan claims` : ''])), src({url: X.senkaku[0].url, source: 'Japan Coast Guard'})] : [])];
  if (id === 'troops') return X.troops ? [p(`${num(X.troops.total)} US troops are based abroad and at sea, ${days(X.troops.asOf)}.`), p(X.troops.note, 'warn small'), src(X.troops), X.abroad.length ? el('h3', {text: 'Other countries, outside UN missions'}) : null, ...X.abroad.map(ui.row)] : [p('US troop numbers are not available right now.')];
  if (id === 'front') return front(null, ui, true);
  if (id === 'aircraft' || id === 'parked') return known('aircraft');
  if (id === 'ship' || id === 'carrier') return known('ships'); if (id === 'sub') return known('submarines');
  return [];
}
/** Extra sections for a conflict's own panel. */
export function conflictExtra(c) {
  if (c.id === 'taiwan' && X.taiwan.length) {
    const l = X.taiwan.slice(0, 14), top = Math.max(1, ...l.map(d => d.aircraft || 0));
    return [el('h3', {text: 'Chinese forces near Taiwan, by day'}), el('ul', {class: 'daybars'}, l.map(d => el('li', {}, el('span', {text: fmtDay(dayMs(d.date))}), el('u', {style: `width:${(d.aircraft || 0) / top * 100}%`}), el('b', {text: `${d.aircraft ?? '?'} aircraft, ${d.ships ?? '?'} ships`})))), p('Counted by Taiwan’s defence ministry.', 'small dim'), ...X.credits.asia.filter(q => /Taiwan/.test(q.source)).map(src)];
  }
  if (c.id !== 'ukraine') return [];
  const a = X.confirmed, b = X.losses;
  return [...(a?.items?.length ? [el('h3', {text: 'Losses with photo proof'}), el('table', {class: 'cmp'}, el('thead', {}, el('tr', {}, el('th', {scope: 'col', text: 'Since 2022'}), el('th', {scope: 'col', text: 'Russia'}), el('th', {scope: 'col', text: 'Ukraine'}))), el('tbody', {}, a.items.map(i => el('tr', {}, el('th', {scope: 'row', text: i.label}), el('td', {text: num(i.RU.total)}), el('td', {text: num(i.UA.total)}))))), p(`${a.note} As of ${days(a.asOf)}.`, 'small dim'), src(a)] : []),
    ...(b?.items?.length ? [el('h3', {text: 'Russian losses claimed by Ukraine'}), tally(b.items.map(i => [i.label, num(i.total), i.last7Days != null ? `${num(i.last7Days)} in the last 7 days` : ''])), p(b.note, 'small dim'), src(b)] : [])];
}
/** A satellite photo for bases that have no ready-made one. It is read straight from the public archive, so it loads only when a base is opened. */
export function basePicture(b) {
  const box = el('figure', {class: 'shot'}, p('Loading satellite photo', 'small dim'));
  (async () => {
    const all = await loadPhotos(), it = all?.items?.[b.id]; if (!it) return box.remove();
    const shots = it.shots || []; if (!shots.length) return box.replaceChildren(p('No clear satellite photo in the last 60 days.', 'small dim'));
    const show = async n => {
      const s = shots[n], c = el('canvas', {class: 'photo', role: 'img', 'aria-label': `Satellite photo of ${b.name}, ${fmtDay(Date.parse(s.time))}`});
      box.setAttribute('aria-busy', 'true');
      try { const {drawPhoto} = await import('../sensors/cog.mjs'); await drawPhoto(c, s, it.lat, it.lon); } catch { box.replaceChildren(p('The satellite photo could not be loaded.', 'small dim')); return; } finally { box.removeAttribute('aria-busy'); }
      const cap = el('figcaption', {class: 'small dim'}, `Satellite photo, ${agoMin(Date.parse(s.time), Date.now())}, ${fmtDay(Date.parse(s.time))}. ${s.hiddenPct ? `Cloud hides ${Math.round(s.hiddenPct)}% of it. ` : ''}The picture is 4 km across. `, link(all.url, all.source));
      box.replaceChildren(c, cap, ...(shots.length > 1 ? [el('button', {class: 'btn', type: 'button', text: n ? 'Show the newest photo' : 'Show the photo before', onclick: () => show(n ? 0 : 1)})] : []));
    };
    show(0);
  })();
  return box;
}
