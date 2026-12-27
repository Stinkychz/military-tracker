// "Is my area at risk?": one page for people who live where attacks happen or may happen. The map shades regions only while this page is open.
import {el, link, fmtDay, dayMs} from './util.js';
import {db, opt} from './data.js';
import {folded} from './ui.js';
export const R = {areas: null, places: null, id: null, tried: false};
try { R.id = localStorage.getItem('mt-area'); } catch {}
const p = (text, c) => el('p', {class: c, text}), src = s => el('p', {class: 'small'}, 'Source: ', link(s.url, s.source || s.name));
const month = m => new Date(m + '-15T00:00:00Z').toLocaleDateString('en-US', {month: 'long', year: 'numeric', timeZone: 'UTC'});
export async function loadRisk() { [R.areas, R.places] = await Promise.all(['warnings/areas.json', 'warnings/places.json'].map(f => opt(f, true, true))); R.tried = true; }

/** Never "0%" or "100%": the record is not good enough to be that sure. */
export const chanceText = q => q < 0.05 ? 'Under 5%' : q > 0.95 ? 'Over 95%' : `About ${Math.round(q * 20) * 5}%`;
const WORDS = [[0.05, 'Unlikely'], [0.2, 'Not likely, but possible'], [0.5, 'Possible'], [0.8, 'Likely'], [0.95, 'Very likely'], [2, 'Almost certain']];
export const wordFor = q => WORDS.find(([top]) => q < top)[1];
/** Steps of the shading, 0 to 4. Cuba's provinces have a level and no percentage; US areas are never shaded, because there is nothing to base it on. */
export const stepOf = a => a.level ? a.level : a.p == null ? 0 : a.p < 0.05 ? 0 : a.p < 0.2 ? 1 : a.p < 0.5 ? 2 : a.p < 0.95 ? 3 : 4;
const GROUPS = [['CU', 'Cuba'], ['UA', 'Ukraine'], ['RU', 'Russia'], ['US', 'United States']];
export function areaList(areas = R.areas, places = R.places) {
  const cu = (places?.cuba.areas || []).map(a => ({...a, country: 'CU'})), us = (places?.us.areas || []).map(a => ({...a, country: 'US'}));
  return [...[...cu, ...(areas?.regions || [])].sort((a, b) => a.name.localeCompare(b.name)), ...us]; // the US ones stay in order of nearness to Cuba
}
export const kindOf = (a, kinds) => Object.entries(kinds).find(([, k]) => k.ids?.includes(a.id))?.[1].text || kinds[a.country]?.text;
/** Data that stopped arriving must not look like calm. */
export const staleDays = (generated, now = Date.now()) => { const d = (now - Date.parse(generated)) / 864e5; return d > 2 ? Math.round(d) : 0; };

const big = (title, text, q, range) => el('div', {class: 'fresh'}, el('b', {text: title}), el('span', {class: 'dim', text}), q == null ? null : el('span', {class: 'bar', style: 'display:block;margin-top:10px'}, el('u', {style: `width:${q * 100}%`}), range ? el('s', {style: `left:${range.low * 100}%;width:${(range.high - range.low) * 100}%`}) : null));
function advice(a) {
  const v = R.places.advice[a.country], mine = v.links.filter(l => !l.only || l.only.includes(a.id));
  return [el('h3', {text: 'What to do', 'data-open': '', 'data-note': 'Official alerts'}), el('ol', {class: 'steps'}, v.steps.map(s => el('li', {text: s}))),
    v.local ? el('blockquote', {lang: v.local.lang, class: 'small'}, v.local.text) : null, v.local ? src(v.local) : null,
    ...mine.map(l => el('p', {}, link(l.url, l.text)))];
}
function warRegion(a) {
  const rec = R.areas.record[a.country], late = a.country === 'RU' ? 'Russia’s record is filled in months late, so this rests on older attacks.' : '', y = a.year;
  const changed = a.red ? [{more: 'More red alerts than usual this week.', fewer: 'Fewer red alerts than usual this week.', same: 'About as many red alerts as usual this week.'}[a.red.change], el('ul', {class: 'tally'},
    [['Days with a red alert, last 7', `${a.red.week} of 7`], ['Usual week, three weeks before', `${a.red.before} of 7`], ['Chance of a red alert in the next day', chanceText(a.red.next)]].map(([k, v]) => el('li', {}, el('span', {text: k}), el('b', {text: v}))))] : a.named ? [`Russia named this region on ${a.named} of the last 7 days in its reports of drones shot down. It does not say what got through.`] : a.country === 'RU' ? ['Russia has not named this region in the last 7 days in its reports of drones shot down.'] : ['Alerts here are not in the public list, because one has been on without a break for years.'];
  const t = R.areas.tested?.[a.country], band = a.p == null ? null : t?.bands.find(b => a.p >= b.from && a.p < b.to);
  return [a.p == null ? big('No estimate right now', 'The public record is too far behind. That does not mean the area is safe.') : big(`${wordFor(a.p)}: ${chanceText(a.p).replace(/^./, c => c.toLowerCase())}`, `Chance that an attack somewhere in this region kills civilians in the next 30 days. It is for the whole region, not for your street. ${late}`, a.p),
    ...advice(a),
    el('h3', {text: 'What changed', 'data-note': a.red ? {more: 'More alerts', fewer: 'Fewer alerts', same: 'As usual'}[a.red.change] : a.named ? `Named on ${a.named} days` : ''}), ...changed.map(c => typeof c === 'string' ? p(c) : c), R.areas.sirensTo && a.red ? p(`Alerts up to ${fmtDay(Date.parse(R.areas.sirensTo))}. This page is not live. For live alerts use the official ones above.`, 'small dim') : null,
    el('h3', {text: 'What kind of attack', 'data-note': ''}), p(kindOf(a, R.places.kinds)),
    el('h3', {text: 'How sure is this', 'data-note': `Record to ${month(rec.dataTo)}`}), p(`In the 12 months to ${month(rec.dataTo)}, ${y.attacks ? `${y.attacks} recorded ${y.attacks === 1 ? 'attack' : 'attacks'} here killed ${y.killed} civilians, in ${y.months} of the 12 months. The true number is higher.` : 'no recorded attack here killed civilians. The record misses some.'}`),
    p('The chance comes from how often that happened before. It knows nothing about anyone’s plans.'), band?.n ? p(`Tested on ${t.months} past months: when it said ${Math.round(band.from * 100)} to ${Math.min(100, Math.round(band.to * 100))}%, it happened ${Math.round(band.happened * 100)}% of the time.`) : null, ...R.areas.sources.filter(s => !s.only || (a.named ? s.only === 'RU' : s.only === a.country)).map(src)];
}
function cubaProvince(a) {
  const q = db.assessments.find(x => x.id === 'assess-cuba'), f = q?.outcomes.find(o => o.id === 'force'), c = R.places.cuba, by = q && fmtDay(dayMs(q.windowEnds));
  return [f ? big(`${Math.round(f.p * 100)}% chance the US uses force at all`, `Anywhere in Cuba, by ${by}. The range is ${Math.round(q.range.low * 100)} to ${Math.round(q.range.high * 100)}%.${q.stale ? ' This has not been updated lately.' : ''}`, f.p, q.range) : big('No estimate right now', 'That does not mean the area is safe.'),
    p(`If it happens, ${a.name} would be ${['', 'less exposed than most provinces, but not safe', 'more exposed than most provinces', 'among the most exposed provinces'][a.level]}. ${a.why || c.lowWhy}`, 'gap'),
    ...advice(a), ...signs(), el('h3', {text: 'What kind of attack', 'data-note': ''}), p(c.kind),
    el('h3', {text: 'How sure is this', 'data-note': 'Not very'}), p(c.why), p('Nobody outside the US government knows whether an attack is planned.'), src(c), src(c.bases)];
}
let signList = [];
/** Cuba's warning signs, which the recording already checks. */
function signs() {
  const l = signList.filter(s => s.situation === 'cuba'); if (!l.length) return [];
  const on = l.filter(s => s.state === 'seen');
  return [el('h3', {text: 'What changed', 'data-note': `${on.length} of ${l.length} signs seen`}), el('ul', {class: 'watch'}, l.map(s => el('li', {class: s.state === 'seen' ? 'on' : null}, `${s.label}: ${s.state === 'seen' ? 'seen' : s.state === 'not_seen' ? 'not seen' : 'not known'}`))), p('An attack can come with none of these seen first.', 'small dim')];
}
export const loadSigns = async () => { signList = (await opt('warning-signs.json', true, true))?.signs || []; };
function usArea(a) {
  const u = R.places.us;
  return [big(a.say, 'No percentage, because nothing like it has happened to base one on.'), p(a.why, 'gap'), ...advice(a), ...signs(), el('h3', {text: 'What kind of attack', 'data-note': ''}), p(u.kind),
    el('h3', {text: 'What this rests on', 'data-note': `${u.facts.length} facts`}), ...u.facts.flatMap(f => [p(f.text), src(f)])];
}
/** One line for the phone's strip. */
export function riskStrip() {
  const a = areaList().find(x => x.id === R.id), f = db.assessments.find(x => x.id === 'assess-cuba')?.outcomes.find(o => o.id === 'force');
  if (!a) return ['Is my area at risk?', 'Tap a shaded region to see it.'];
  return [a.name, a.country === 'US' ? a.say : a.country === 'CU' ? `${f ? `${Math.round(f.p * 100)}% chance the US uses force at all. ` : ''}If so, ${['', 'less exposed than most provinces, but not safe', 'more exposed than most provinces', 'among the most exposed provinces'][a.level]}.` : a.p == null ? 'No estimate right now. That does not mean safe.' : `${chanceText(a.p)} chance of an attack that kills civilians in the region in 30 days`];
}
/** The page. `pick(id)` is called when another area is chosen, `toMap` when someone on a phone wants to see the map. */
export function riskPage(pick, toMap, now = Date.now()) {
  const head = el('h2', {text: 'Is my area at risk?'});
  if (!R.places) return [head, p(R.tried ? 'This page could not be loaded. Follow your official alerts.' : 'Loading', 'dim')];
  const list = areaList(), a = list.find(x => x.id === R.id), old = a && ['UA', 'RU'].includes(a.country) ? staleDays(R.areas.generated, now) : 0;
  const choose = el('select', {class: 'pick', 'aria-label': 'Your area', onchange: e => pick(e.currentTarget.value)}, el('option', {value: '', text: 'Choose your area', selected: a ? null : ''}),
    GROUPS.map(([c, n]) => { const l = list.filter(x => x.country === c); return l.length ? el('optgroup', {label: n}, l.map(x => el('option', {value: x.id, text: x.name, selected: x.id === a?.id ? '' : null}))) : null; }));
  const see = el('button', {class: 'btn only-phone', type: 'button', text: 'See the map', onclick: toMap});
  if (!a) return [head, choose, see, p('Choose where you live, or tap a shaded region on the map.', 'gap'), p('A quiet map does not mean safe. Follow your official alerts first.', 'warn'), key()];
  const body = a.country === 'CU' ? cubaProvince(a) : a.country === 'US' ? usArea(a) : warRegion(a);
  return [head, choose, see, old ? p(`This has not been updated for ${old} days. Don’t rely on it.`, 'warn') : null, body[0], p('A quiet map does not mean safe. An attack can come without any warning here. Follow your official alerts first.', 'warn small'), ...folded(body.slice(1), 'risk-' + a.id), key()];
}
const OTHERS = ['war-ground', 'war-edge', 'war-gain', 'war-gain-edge', 'war-past', 'area-fill', 'area-line', 'area-dash', 'zone-fill', 'zone-glow', 'buildup-fill', 'buildup-glow'];
const SHADE = [0, 0.12, 0.24, 0.42, 0.62];
const key = () => el('p', {class: 'small dim', text: 'On the map, a stronger color means more likely in Ukraine and Russia, and more exposed if the US attacks in Cuba. The two can’t be compared. No shading means under 5% or no estimate, not safe.'});

/** Shades the regions while the page is open, and takes the shading away when it closes. */
let shapes = null, shown = false;
/** Other colored areas mix with the amber: the green of land Ukraine holds would read as safe. They step aside while the page is open; the front line stays.
    Only what was hidden here comes back, because the map keeps empty layers off to stay fast. */
const put = new Set();
export function aside(map, on) {
  if (!map?.getLayer) return;
  if (on) { for (const l of OTHERS) if (map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none') { put.add(l); map.setLayoutProperty(l, 'visibility', 'none'); } }
  else { for (const l of put) map.setLayoutProperty(l, 'visibility', 'visible'); put.clear(); }
}
export async function shade(map, on) {
  shown = on; if (!map?.getSource) return;
  aside(map, on);
  if (!on) { for (const l of ['risk', 'risk-line', 'risk-mine']) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', 'none'); return; }
  if (!shapes) { const r = await fetch('geo/areas.json').catch(() => null); if (!r?.ok || !globalThis.topojson) return; const t = await r.json(); shapes = topojson.feature(t, t.objects.areas); }
  const by = new Map(areaList().map(a => [a.id, a])), data = {type: 'FeatureCollection', features: shapes.features.map(f => ({...f, properties: {id: f.properties.id, op: SHADE[by.has(f.properties.id) ? stepOf(by.get(f.properties.id)) : 0]}}))};
  if (!shown) return; // closed while the outlines were loading
  if (map.getSource('risk')) map.getSource('risk').setData(data);
  else {
    const under = map.getLayer('zone-fill') ? 'zone-fill' : undefined, amber = '#ff9a2b';
    map.addSource('risk', {type: 'geojson', data});
    map.addLayer({id: 'risk', type: 'fill', source: 'risk', paint: {'fill-color': amber, 'fill-opacity': ['get', 'op']}}, under);
    map.addLayer({id: 'risk-line', type: 'line', source: 'risk', paint: {'line-color': amber, 'line-width': 0.8, 'line-opacity': 0.45}}, under);
    map.addLayer({id: 'risk-mine', type: 'line', source: 'risk', paint: {'line-color': '#f1f5fa', 'line-width': 2.4}}, under);
  }
  for (const l of ['risk', 'risk-line', 'risk-mine']) map.setLayoutProperty(l, 'visibility', 'visible');
  map.setFilter('risk-mine', ['==', ['get', 'id'], R.id || '']);
}
/** The shaded region under a tap, if there is one. */
export const areaAt = (map, point) => shown && map.getLayer('risk') ? map.queryRenderedFeatures(point, {layers: ['risk']}).map(f => f.properties.id).find(id => areaList().some(a => a.id === id)) : null;
export function choose(id) { R.id = id || null; try { id ? localStorage.setItem('mt-area', id) : localStorage.removeItem('mt-area'); } catch {} }
/** Box around the chosen area, or around a country's areas, for the map to move to. */
export function boxOf(id) {
  const at = areaList().find(a => a.id === id), f = shapes?.features.find(x => x.properties.id === id); if (!f) return at?.lat != null ? [[at.lon - 2, at.lat - 2], [at.lon + 2, at.lat + 2]] : null;
  const c = f.geometry.coordinates.flat(f.geometry.type === 'MultiPolygon' ? 2 : 1); if (id === 'RU-CHU') return [[160, 62], [180, 70]]; // it crosses the date line
  return [[Math.min(...c.map(q => q[0])), Math.min(...c.map(q => q[1]))], [Math.max(...c.map(q => q[0])), Math.max(...c.map(q => q[1]))]];
}
/** The way in from a conflict's own page. */
export const riskLink = (id, open) => ['ukraine', 'cuba', 'buildup-cuba'].includes(id) ? [el('h3', {text: 'Is my area at risk?'}), p(id === 'ukraine' ? 'See the chance of an attack for each region of Ukraine and Russia, and what to do.' : 'See how exposed each part of Cuba, Guantánamo Bay and Florida would be, and what to do.'), el('button', {class: 'btn', type: 'button', text: 'Check my area', onclick: open})] : [];
