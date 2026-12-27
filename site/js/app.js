import {dayOf, el, link, agoDays, agoMin, ageDays, fmtDay, fmtBoth, dayMs, country, nation, circle, DAY} from './util.js';
import {db, loadStatic, loadBases, loadLive, loadBetween, loadCoverage, loadLastSeen, liveStatus, movingAt, assetsAt, tooOld, outdated, fixAt, setShips, moveShip, setAir, loadShipNames, nameHiddenShips, shipNameRows, pathOf} from './data.js';
import {leave} from './first-globe.js';
import {createMap, breathe, CLOSER, SHAPE} from './map.js';
import {preparation, loadPrep} from './prep.js';
import {X, loadExtra, loadTroops, loadSites, loadHomes, loadArmies, loadLikely, likelyNow, extraAt, finish} from './extra.js';
import {viewExtra, subExtra, pageExtra, weak, conflictExtra, basePicture} from './extra-views.js';
import {viewCountries, viewCountry, countryList, subCountry, fleetHits, shipHits} from './countries.js';
import {loadRadar, radarAt, radarPage, findRadar, subRadar, viewRadar, viewRadarArea, basePhoto} from './radar.js';
import {createTimeline} from './timeline.js';
import {iconPath, iconDetail, drawIcon, COLOR, TONE, ICON_RATIO} from './icons.js';
import {createReports} from './social.js';
import {folded, meter} from './ui.js';
import {flagPlace} from './flags.js';
import {loadNews, newsAt, newsList, headlineFor, when} from './news.js';
import {placed, ageText} from './motion.js';
import {earthCredits} from './basemap.js';
import {keepCurrent} from './update.js';
import {lastDay, lastDayList, oddsPast, loadStraits, straitFor} from './recent.js';
import {photo, airType, whose} from './photo.js';
import {search, matcher} from './find.js';
import {shareButton} from './share.js';
import {keyOf, follows, fresh, opened, followButton} from './follow.js';
import {startAir, CREDIT as AIR_CREDIT} from './live-air.js';
import {R as risk, loadRisk, loadSigns, riskPage, riskStrip, riskLink, shade, aside, areaAt, boxOf, choose} from './risk.js';
import {analysisOf, analysisLead, analysisMore} from './analysis.js';
import {stakesOf, stakesReady, findStake, conflictOf, heldBy, stakesSection, viewStake} from './stakes.js';

const $ = id => document.getElementById(id), body = $('body'), panel = $('panel'), phone = matchMedia('(max-width:760px)'), wide = matchMedia('(min-width:1500px)');
// id, name, icon, note, on in the simple view. The simple view answers "where is the fighting, and what is moving" with five shapes. Anything new starts off.
const GROUPS = [
  ['forces', 'Forces', [
    ['carrier', 'Aircraft carriers', 'carrier', 'Dated reports', true], ['ship', 'Other ships', 'surface', 'Dated reports and live signals', true],
    ['radar', 'Ships seen by radar', 'contact', 'Unidentified, satellite passes of the past 2 days', false],
    ['sub', 'Submarines', 'sub', 'Last public sighting only', true], ['est', 'Estimated ships and subs', 'sub', 'Where ones not seen lately probably are', true], ['aircraft', 'Aircraft', 'aircraft', 'Recorded signals', true],
    ['parked', 'Aircraft last seen', 'aircraft', 'Not heard now, past 14 days', false], ['estair', 'Estimated aircraft', 'aircraft', 'Where silent ones probably landed', false], ['unit', 'Air and ground units', 'ground', 'Dated reports', false],
    ['sight', 'Warships seen near Japan', 'surface', 'Reported by Japan, past 7 days', true], ['patrol', 'Submarine hunts', 'patrol', 'Patrol aircraft, past week', false],
    ['sat', 'Military satellites', 'sat', 'Calculated from published orbits', false]]],
  ['conflict', 'Conflict', [
    ['zones', 'Conflicts and buildups', null, 'Fighting, tension, assessments', true], ['front', 'Front line in Ukraine', null, 'Who holds what, attacks per sector', true],
    ['event', 'Events', 'event', 'The 3 days before the time shown', true], ['social', 'Social media reports', 'report', 'Unverified posts, past day', false], ['signal', 'Signals lost and returned', 'event', 'Unexplained ones, past day', false]]],
  ['signs', 'Warning signs', [
    ['clue', 'Unusual readings', 'event', 'Heat, GPS jamming, official notices', false], ['firing', 'Announced firing areas', null, 'Firing, launches and hazards at sea', false],
    ['exercise', 'Exercises', null, 'While they run', false]]],
  ['places', 'Places', [
    ['nuke', 'Nuclear sites', 'nuke', 'With estimated warheads', false], ['missile', 'Missile and air defense sites', 'missile', 'Zoom in for names and circles', false], ['base', 'Bases', 'base', 'Worldwide. Zoom in for more US sites', false], ['home', 'Home bases and ports', 'home', 'Where planes and ships belong, not where they are', true], ['army', 'Ground unit home bases', 'ground', 'Where units belong, not where they are', false], ['troops', 'Troops abroad', null, 'US and others, by country', false]]],
];
const LAYERS = GROUPS.flatMap(g => g[2]);
const SIMPLE = LAYERS.filter(l => l[4]).map(l => l[0]), DETAILED = [...SIMPLE, 'nuke', 'missile', 'social', 'clue', 'patrol', 'exercise'];
const saved = (() => { try { return JSON.parse(localStorage.getItem('mt-view')) || {}; } catch { return {}; } })();
// The map used to start with twice as many layers on. Everyone gets the simple view once, and can add layers back.
if (saved.on && !(saved.v >= 3)) saved.on = SIMPLE;
// Homes now count every aircraft and ship and show only close in, so they are switched on once for everyone.
if (saved.on && !(saved.v >= 4)) saved.on = [...new Set([...saved.on, 'home'])];
// Layers a returning visitor has already had the chance to switch off. Anything newer starts in its own default state.
const OLD = ['carrier', 'ship', 'sub', 'aircraft', 'zones', 'event', 'signal', 'unit', 'parked', 'base', 'sat'];
const S = {social: [], peek: false, strip: false, flat: false, on: new Set([...(saved.on || []), ...LAYERS.filter(l => l[4] && !(saved.on && (saved.known || OLD).includes(l[0]))).map(l => l[0])]), open: new Set(saved.open || ['forces']), page: null, nat: new Set(saved.nat || ['us', 'cn', 'ru', 'other']), tab: 'situations', sel: null, list: null, q: '', shown: {}, items: {}, moving: [], sats: [], ships: 'connecting', ready: false, raw: {}, drawn: {}};
const remember = () => { try { localStorage.setItem('mt-view', JSON.stringify({v: 4, on: [...S.on], nat: [...S.nat], open: [...S.open], known: LAYERS.map(l => l[0])})); } catch {} };
const NAT = {us: 'United States', cn: 'China', ru: 'Russia', other: 'Everyone else'};
let M, T, post = null; // post: the open social report, kept so that a refresh doesn't reload its posts
const reports = createReports(() => { clearTimeout(reports.wait); reports.wait = setTimeout(drawReports, 1500); });
const now = () => T?.time ?? Date.now(), isNow = () => !T?.time;

function glyph(kind, tone, open) {
  const s = el('svg', {viewBox: '-22 -22 44 44', 'aria-hidden': 'true'});
  s.append(el('path', {svg: true, d: iconPath(kind), fill: open ? 'none' : COLOR[tone], stroke: COLOR[tone], 'stroke-width': open ? 2.4 : 1, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': open === 'dots' ? '0.1 5' : null}));
  if (iconDetail(kind) && open !== 'dots') s.append(el('path', {svg: true, d: iconDetail(kind), fill: 'none', stroke: open ? COLOR[tone] : TONE.panel, 'stroke-width': 1.8, 'stroke-linecap': 'round'})); return s;
}
function groupGlyph(kind, tone, n) {
  const d = drawIcon(`grp|${kind}|${tone}|solid|${n}|`), c = el('canvas', {width: d.width, height: d.height, style: `width:${d.width / ICON_RATIO}px`, 'aria-hidden': 'true'}); c.getContext('2d').putImageData(d, 0, 0); return c;
}
function zoneGlyph(kind) {
  const s = el('svg', {viewBox: '-22 -22 44 44', 'aria-hidden': 'true'});
  s.append(el('circle', {svg: true, r: 15, fill: kind === 'fight' ? COLOR.fight : kind === 'us' ? COLOR.us : 'none', 'fill-opacity': 0.35, stroke: kind === 'fight' ? COLOR.fight : kind === 'tension' ? COLOR.tension : kind === 'us' ? COLOR.us : COLOR.ink, 'stroke-width': 3, 'stroke-dasharray': ['fight', 'held', 'us'].includes(kind) ? null : kind === 'dots' ? '0.1 6' : '7 5', 'stroke-linecap': kind === 'dots' ? 'round' : 'butt'})); return s;
}
const DOTS = {front: 'fight', firing: 'announced', exercise: 'announced', runit: 'held', troops: 'held', patrol: 'announced'};
const flagOf = x => x.x === 'stake' || x.isEvent || x.isSocial || x.isRadar || x.isRadarArea || x.isConflict || x.isBuildup ? null : x.x === 'country' ? x.code : x.operator || x.nat || x.country;
const flag = code => { const at = flagPlace(code); return at && el('i', {class: 'flag', style: `--at:${at}`, 'aria-hidden': 'true'}); };
const marked = x => { const f = flag(flagOf(x)); return f ? el('span', {class: 'mk'}, mark(x), f) : mark(x); };
const shape = k => SHAPE[k] || k;
const mark = x => x.x === 'stake' ? glyph('base', 'ink') : x.isRadar || x.isRadarArea ? glyph('contact', 'ink', true) : x.x === 'country' ? glyph('base', nation(x.code)) : x.isSocial ? glyph('report', 'ink', true) : x.x === 'nuke' ? glyph(x.plain ? 'base' : 'nuke', nation(x.operator), x.precision === 'area') : x.x === 'natl' ? glyph('home', nation(x.country), 'dots') : x.x === 'home' ? glyph(x.army ? 'ground' : 'home', nation(x.country)) : x.x === 'est' ? glyph(shape(x.kind), nation(x.country), 'dots') : x.x === 'missile' ? glyph('missile', nation(x.operator), x.ring) : x.x === 'sight' ? glyph('surface', nation(x.country), true) : x.x === 'clue' || x.x === 'anomaly' ? glyph('event', x.supports === false ? 'dim' : 'tension', true) : x.x && x.x !== 'site' ? zoneGlyph(DOTS[x.x] || 'announced') : x.isConflict ? zoneGlyph(fighting(x) ? 'fight' : 'tension') : x.isBuildup ? zoneGlyph('tension') : x.isSat ? glyph('sat', 'ink', true) : x.isBase ? glyph('base', nation(x.operator)) : x.isEvent ? glyph('event', x.cls === 'fight' ? 'fight' : x.cls === 'signal' ? 'tension' : 'ink', x.precision === 'area' || x.quiet) : glyph(x.live && x.layer !== 'ship' ? 'aircraft' : shape(x.kind), nation(x.country), x.lastSeen || x.near || (!x.live && x.fix?.precision === 'area'));
const fighting = c => ['war', 'active'].includes(c.status);
const STATE = {war: 'War', active: 'Active fighting', ceasefire: 'Ceasefire', tension: 'Tension, no fighting'};
const STATUS = {deployed: 'Deployed', underway: 'At sea', port: 'In port', maintenance: 'In maintenance', transit: 'In transit'};

// On a phone the panel is a sheet over the map, and the phone's Back button steps out of it: detail, then list, then map.
const hasList = () => !!(S.q || S.list || S.page || S.fromTab);
// Something tapped on the map opens as a strip at the bottom, so the map stays in view and can be moved. Pulling the strip up opens the rest, and that is one more step for Back.
const depth = () => !panel.classList.contains('open') ? 0 : 1 + !!S.page + !!(S.sel && hasList()) + !!(S.strip && !S.peek);
function peek(on) {
  S.peek = on && phone.matches; panel.classList.toggle('peek', S.peek); if (S.peek) { panel.classList.remove('tall'); panel.scrollTop = 0; }
}
function more() { const x = S.sel && find(S.sel); peek(false); if (x?.isConflict || x?.isBuildup) fitTo(x); render(); syncBack(); panel.scrollTop = 0; $('body').focus({preventScroll: true}); }
function openPanel(on) {
  if (on) lookCloser();
  if (!phone.matches) return;
  const was = panel.classList.contains('open'); panel.classList.toggle('open', on); if (!on) { panel.classList.remove('tall'); if (was && !S.peek) M?.settle(); peek(S.strip = false); }
  syncBack();
}
// Stepping back in history finishes later, so wait for it and then match the history to what is on screen by that time.
let stepping = false;
function syncBack() {
  if (stepping) return;
  const want = depth(), have = history.state?.sheet || 0;
  for (let i = have + 1; i <= want; i++) history.pushState({sheet: i}, '');
  if (want < have) { stepping = true; history.go(want - have); }
}
function shutSheet() { close(); S.list = null; S.page = null; openPanel(false); render(); }
addEventListener('popstate', e => {
  if (stepping) { stepping = false; syncBack(); return; }
  if (!phone.matches) { if (S.sel && !e.state?.item) { S.sel = null; S.path = null; S.live?.watch?.(null); M?.select(null); try { history.replaceState(null, '', location.pathname + location.search); } catch {} render(); } return; }
  if (!panel.classList.contains('open')) return;
  const at = e.state?.sheet || 0, part = S.sel && find(S.sel);
  // From a key place, Back goes to the conflict it is part of, opened as far as the place was.
  if (part?.x === 'stake' && db.byId.has(part.conflictId) && !(S.strip && !S.peek)) return pick(part.conflictId, !S.strip);
  if (!at) return shutSheet();
  if (depth() > at && S.strip && !S.peek) { peek(true); if (depth() <= at) return render(); }
  if (depth() > at && S.sel) close();
  if (depth() > at) S.page = null;
  if (!S.sel && !S.list) peek(S.strip = false);
  render();
});
// The map runs under the panels. This is how much of each side they cover, so that a chosen place lands in the free part.
function pad() {
  if (!phone.matches) return {top: 0, right: $('detail').hidden ? 0 : $('detail').offsetWidth + 12, left: panel.getBoundingClientRect().right, bottom: innerHeight - $('timeline').getBoundingClientRect().top};
  const open = panel.classList.contains('open'), sheet = Math.min($('tabs').offsetHeight + panel.offsetHeight, innerHeight - 200);
  if (open && !S.peek && panel.offsetWidth < innerWidth) return {top: 60, right: 0, left: panel.offsetWidth, bottom: innerHeight - $('timeline').getBoundingClientRect().top};
  return {top: open ? 60 : 130, right: 0, left: 0, bottom: open ? sheet : innerHeight - $('timeline').getBoundingClientRect().top};
}
function find(id) {
  const live = S.moving.find(x => x.id === id); if (live) return nowPlace(live);
  const m = S.sats.find(x => x.id === id) || db.lastSeen.find(x => x.id === id) || S.social.find(x => x.id === id) || (post?.x.id === id ? post.x : null) || findRadar(id); if (m) return m;
  if (id.startsWith('stake-')) return findStake(id);
  if (id.startsWith('est-')) return X.est.find(e => e.id === id) || null;
  if (id.startsWith('country-')) return countryList().find(c => c.id === id) || null;
  const x = db.byId.get(id); if (!x) return null;
  if (x.fixes) { const fix = fixAt(x, now()); return fix ? {...x, fix, lat: fix.lat, lon: fix.lon} : {...x, fix: null, lat: NaN, lon: NaN}; }
  return x;
}
// A moving asset as it is drawn: carried on from its last signal while the map shows now, exactly as recorded when looking back.
const nowPlace = x => isNow() && x.live ? placed(x.direct && db.ships.get(x.id) || x, Date.now()) : x;
async function pick(id, fly, linked) {
  const x = find(id); if (!x) return; if (!S.sel) S.from = {id, list: listKey(), top: panel.scrollTop}; S.sel = id; S.strip = !fly; peek(S.strip); S.path = null; if (x.isConflict || x.isBuildup) opened(x); S.live?.watch?.(x.direct ? +id.slice(3) : null); openPanel(true); render(); (wide.matches ? $('detail') : panel).scrollTop = 0;
  // Beside the map, an opened item is one step in the browser's history, so its Back button closes the item and not the site.
  const url = x.isSat || x.isSocial || x.isRadar ? '#' : '#' + encodeURIComponent(id), step = !phone.matches && !linked && !history.state?.item;
  try { step ? history.pushState({item: true}, '', url) : history.replaceState(history.state, '', url); } catch {}
  const still = !fly && !ground.find(x.id);
  drawSelection(x); fitTo(x, still); // a war with a drawn front opens close enough to see it
  // Its key places can arrive after the map has moved, and then a little more has to fit.
  if (!still && stakeKey(x) && !stakesOf(stakeKey(x), render)) stakesReady(stakeKey(x)).then(s => { if (s && S.sel === id) fitTo(x); });
  if (x.live && !x.direct && !x.lastSeen) { const p = await pathOf(x.id, now()); if (S.sel === id && p.length > 1) { S.path = p; M.select(find(id) || x, p); } }
}
const areaFor = x => x?.x === 'est' ? X.estView.area(x.listId) : undefined;
/** Brings an item into the free part of the map. A conflict brings its key places along. */
const fitTo = (x, tapped) => { if (Number.isFinite(x.lat)) M.fit(x, areaFor(x), tapped, tapped ? [] : (x.x !== 'stake' && stakesFor(x)?.places || []).map(p => [p.lon, p.lat])); };
function drawSelection(x) { if (x && ground.find(x.id)) return M.select(x, null, null); // its ground is drawn, so rough circles would only cover it
  if (x?.x === 'est') return M.select(x, null, areaFor(x)); M.select(x, x?.fixes && x.fix ? x.fixes.slice(0, x.fix.index + 1) : null); }
function close() { S.sel = null; S.path = null; S.live?.watch?.(null); M?.select(null); try { if (!phone.matches && history.state?.item) return history.back(); history.replaceState(history.state, '', location.pathname + location.search); } catch {} }

const sub = x => x.x === 'stake' ? x.line : x.isRadar || x.isRadarArea ? subRadar(x) : x.x === 'country' ? subCountry(x) : x.isSocial ? `Unverified. ${x.authors === 1 ? '1 account' : `${x.authors} accounts`}, posted ${agoMin(Math.min(Date.parse(x.lastSeen), now()), now())}` : x.x && x.x !== 'site' ? subExtra(x) : x.isSat ? 'Satellite' : x.isConflict ? [STATE[x.status] || x.status, ground.says(x.id)].filter(Boolean).join('. ') : x.isBuildup ? x.conflictId ? 'Found automatically, not reviewed' : 'Assessment' : x.isBase ? `Base, ${country(x.country)}` : x.isEvent ? `${x.hasTime ? fmtBoth(x.t) : fmtDay(x.t)}${x.place ? ', ' + x.place : ''}` : x.lastSeen ? `${[airType(x) || 'Aircraft', whose(x)].filter(Boolean).join(', ')}, last seen ${agoMin(x.seen, Date.now())}` : x.live ? `${[airType(x) || 'Aircraft', whose(x), country(x.country)].filter(Boolean).join(', ')}, heard ${agoMin(x.seen, now())}` : x.fix ? `${x.fix.place}, ${agoDays(x.fix.age)}` : `${x.place}, not reported yet at this time`;
const row = x => el('button', {class: 'row', type: 'button', 'data-id': x.id, 'aria-current': S.sel === x.id ? 'true' : null, onclick: () => pick(x.id, true)}, marked(x), el('span', {}, el('b', {text: x.title || x.name}), el('small', {text: sub(x)})));
const many = (list, max = 60) => { const box = el('div', {class: 'many', 'data-n': list.length}); const add = n => { box.append(...list.slice(box.childElementCount, n).map(row)); if (list.length > n) { const b = el('button', {class: 'btn', type: 'button', text: `Show ${Math.min(max, list.length - n)} more`, onclick: () => { b.remove(); add(n + max); }}); box.append(b); } }; add(max); return box; };
const dl = pairs => el('dl', {}, pairs.filter(p => p[1] != null && p[1] !== '').flatMap(([k, v]) => [el('dt', {text: k}), el('dd', {}, v instanceof Node ? v : String(v))]));
const source = x => el('p', {class: 'small'}, 'Source: ', link(x.url, x.source || 'link'));

const fold = (title, list) => list.length ? el('details', {}, el('summary', {text: `${title}, ${list.length}`}), many(list)) : null;
const ui = {row, many, fold, dl, find: id => find(id), again: () => { if (S.sel?.startsWith('country-')) render(); }};
function viewAsset(x) {
  const f = x.fix; if (!f) return [el('h2', {text: x.name}), el('p', {class: 'dim', text: 'Nothing had been reported about this yet at the time shown. Drag the timeline forward.'})];
  const certain = x.widened ? `Shown on purpose as a wide area, because the map doesn't pinpoint troops on the ground.` : x.group === 'United Nations' ? 'The mission works across this area. The marker is only its middle.' : x.regionOnly && f.latest ? 'Reports give only "the region". The marker is a stand-in for the whole circle, not a position.' : f.precision === 'area' ? `Only the area was reported. It was somewhere within about ${f.radiusKm || 300} km.` : f.precision === 'reported' ? `Placed from a described position, good to about ${f.radiusKm || 50} km.` : x.kind === 'sub' ? '' : 'Reported at this port or base.';
  return [
    el('h2', {text: x.name}), el('p', {class: 'dim', text: [x.hull, x.type, country(x.country)].filter(Boolean).join(', ')}),
    photo(x),
    el('div', {class: 'fresh'}, el('b', {text: f.place}), el('span', {text: `${x.kind === 'sub' ? 'Last public sighting' : 'Reported'} ${fmtDay(dayMs(f.date))}, ${agoDays(f.age)}. `}), el('span', {class: 'dim', text: certain}),
      x.kind === 'sub' ? el('p', {class: 'dim', text: 'Submarines on patrol are not public. Where it has been since is unknown.'}) : null),
    !Number.isFinite(x.lat) ? el('p', {class: 'dim', text: 'No place was given that could be put on the map.'}) : null, f.latest ? el('p', {text: x.note}) : el('p', {class: 'dim', text: 'An earlier report. Go back to now for the latest.'}),
    dl([[f.age > 14 ? 'Status then' : 'Status', f.latest ? STATUS[x.status] || x.status : null], ['Group', x.group]]), source(f.latest ? x : {url: f.url, source: 'report for this position'}),
    ...(isNow() && find('est-' + x.id) ? [el('h3', {text: 'Where it probably is now'}), row(find('est-' + x.id))] : []),
    x.fixes.length > 1 ? el('h3', {text: 'Reported movements'}) : null,
    x.fixes.length > 1 ? el('p', {class: 'small dim', text: 'The dashed line joins reports. It is not the route taken.'}) : null,
    x.fixes.length > 1 ? el('ul', {class: 'past-list'}, [...x.fixes].reverse().map(p => el('li', {}, link(p.url, p.place), el('div', {class: 'small dim', text: fmtDay(dayMs(p.date))})))) : null];
}
function viewLive(x) {
  const air = x.layer !== 'ship';
  return [el('h2', {text: x.name}), el('p', {class: 'dim', text: [airType(x) || (air ? 'Aircraft type not known' : ''), x.op, country(x.country)].filter(Boolean).join(', ')}),
    whose(x) ? el('p', {}, el('b', {text: `${whose(x)}.`}), x.maybe ? ` ${x.maybe}` : ' It is not counted as military.') : null,
    photo(x),
    el('div', {class: 'fresh'}, x.lastSeen || !isNow() ? el('b', {text: `${x.lastSeen ? 'Last seen' : 'Heard'} ${agoMin(x.seen, x.lastSeen ? Date.now() : now())}`}) : el('b', {}, 'Last signal ', el('span', {'data-heard': x.seen, text: ageText(Date.now() - x.seen)}), ' ago'),
      el('span', {class: 'dim', text: x.lastSeen ? `${x.why || 'No signal since.'} It may have left without being heard.` : x.near ? 'It is heard but gives no position. The marker is the receiver that hears it, so the aircraft is somewhere in the circle.' : x.projected ? 'The marker is projected from there, straight on at the last speed and heading. The dashed line is the projected part.' : x.ended ? 'It was moving, but that signal is too old to follow. The marker shows its last real position.' : 'This is the position it broadcast.'})),
    air && !x.lastSeen && !x.near && isNow() ? el('button', {class: 'btn', type: 'button', text: 'Watch it live, second by second', onclick: () => watchLive(x.name, `icao=${x.id.slice(3)}&zoom=8`)}) : null,
    dl([['Time', fmtBoth(x.seen)], ['Altitude', air && x.alt != null ? `${Math.round(x.alt).toLocaleString('en')} ft` : null], ['Speed', x.kt != null ? `${Math.round(x.kt)} knots` : null], ['Heading', x.hdg != null ? `${Math.round(x.hdg)}°` : null], ['Registration', x.reg], ['Length', x.lengthM ? `${x.lengthM} m` : null], ['Hull number', x.hull], ['Home port', x.homePort], x.broadcast ? ['Calls itself', x.broadcast] : ['Shown because', x.basis]]),
    x.broadcast ? el('p', {class: 'small'}, x.facts ? `Hides its name. ${x.unsure ? 'This is the likely match, from its' : 'Identified by its'} ${x.facts.join(', ').replace('same name in several years', 'name used in several earlier years')}. ` : 'Named by its radio number. ', x.article ? link(`https://en.wikipedia.org/wiki/${encodeURIComponent(x.article.replace(/ /g, '_'))}`, 'About this ship') : null) : null,
    ...(x.ref && find(x.ref) ? [el('h3', {text: 'Dated report'}), row(find(x.ref))] : []),
    el('p', {class: 'small'}, 'Source: ', air ? link('https://www.adsb.lol/', 'adsb.lol') : link('https://openwaters.io/ais/', 'Open Waters AIS'), ...(x.via ? ['. Last signal: ', ...AIR_CREDIT.flatMap(([u, t], i) => [i ? ', ' : '', link(u, t)])] : [])),
    x.direct ? el('p', {class: 'small dim', text: 'Ship signals can be wrong or faked, and a ship picks its own type.'}) : null];
}
// Every possible outcome of one situation, most likely first. Worked out by buildup/outlook.
const chance = p => p > 0 && p < 0.05 || p === 0 ? 'under 5%' : `${Math.round(p * 100)}%`;
function trackRecord() {
  const r = db.record; if (!r?.days) return null;
  const a = r.all, day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', {month: 'long', year: 'numeric', timeZone: 'UTC'});
  return el('p', {class: 'small dim'}, r.broken ? 'The saved forecasts have been altered or damaged, so no track record is shown. ' : a.scored ? `Track record: the likeliest outcome came true in ${a.right} of ${a.scored} forecasts, from about ${a.periods} separate 90-day tests. Error ${a.error.toFixed(2)}, against ${a.usualError.toFixed(2)} for quoting the usual shares. ` : `These odds are saved every day and checked once their 90 days are over. The first results are due around ${day(r.firstScores)}. `, link(r.url, 'Saved forecasts'), ', ', link(r.rules, 'scoring rules'));
}
/** The likeliest result in a few words, with its own chance. A headline like "No attack: 70% in all" adds several outcomes up, so its number is used, not that of the first one. */
function topOf(o) {
  if (o?.lead) return {text: o.lead.label, p: o.lead.p, ends: o.lead.ends};
  const t = o?.outcomes?.[0]; if (!t) return null;
  const text = o.headline || t.label, m = /^(.*?):? (\d+)% in all$/.exec(text); return m ? {text: m[1], p: m[2] / 100} : {text, p: t.p};
}
function likely(o) {
  if (!o) return [];
  const src = o.url ? [' ', link(o.url, o.source)] : [], g = o.gravity;
  return [g ? el('h3', {'data-note': `${g.word}, ${g.level} of ${g.of}`, text: 'How serious it is now'}) : null,
    g ? meter(g.level, g.of, g.word) : null, g ? el('p', {class: 'small dim', text: `Level ${g.level} of ${g.of}${g.setBy === 'deaths' ? `, from deaths recorded up to ${fmtDay(dayMs(g.deathsTo))}` : g.setBy ? ', from attacks and blockades in the last 30 days' : ''}`}) : null,
    o.compare ? el('p', {class: 'small', text: o.compare}) : null,
    g?.facts.length > 1 ? el('details', {}, el('summary', {text: 'Why this level'}), el('ul', {class: 'past-list'}, g.facts.map(f => el('li', {class: 'small', text: f}))), el('p', {class: 'small dim', text: g.note})) : g ? el('p', {class: 'small dim', text: [...g.facts, g.note].join(' ')}) : null,
    el('h3', {'data-note': topOf(o) ? `${topOf(o).text.length < 34 ? topOf(o).text.replace(/^./, c => c.toUpperCase()) : 'Likeliest'}, ${chance(topOf(o).p)}` : null, text: 'What is likely next'}), !o.outcomes.length ? el('p', {class: 'small dim', text: o.basisNote}) : null,
    o.attack ? el('div', {class: 'odds'}, el('div', {}, el('span', {text: `${o.attack.label}, by ${fmtDay(dayMs(o.attack.ends))}`}), el('b', {style: 'flex:none', text: o.attack.p >= 0.95 ? '95% or more' : chance(o.attack.p)})), el('span', {class: 'bar'}, el('u', {style: `width:${o.attack.p * 100}%`}))) : null,
    o.attack ? el('p', {class: 'small dim', text: o.attack.note}) : null,
    o.outcomes.length ? el('p', {class: 'small dim', text: `All outcomes by ${fmtDay(dayMs(o.windowEnds))}, most likely first. They add up to about 100%.`}) : null,
    o.outcomes.length ? el('div', {class: 'odds'}, o.outcomes.flatMap(x => [el('div', {}, el('span', {text: x.label}), el('b', {style: 'flex:none', text: chance(x.p)})), el('span', {class: 'bar'}, el('u', {style: `width:${x.p * 100}%`})), x.harm ? el('p', {class: 'small dim', style: 'margin:-6px 0 14px', text: x.harm.text}) : null])) : null,
    o.outcomes.length ? el('p', {class: 'small dim'}, o.how ? `${o.how} ` : '', o.basisNote, ...src) : null, o.outcomes.length ? trackRecord() : null];
}
function odds(a) {
  const r = a.range;
  return [el('h3', {text: a.title}), a.question ? el('p', {class: 'small dim', text: `Counts as force: ${a.question}. Within ${a.windowDays} days, by ${fmtDay(dayMs(a.windowEnds))}.`}) : null,
    el('div', {class: 'odds'}, a.outcomes.flatMap(o => { const mine = r?.outcome === o.id && r; return [el('div', {}, el('span', {text: o.label}), el('b', {text: `${Math.round(o.p * 100)}%${mine ? ` (${Math.round(r.low * 100)} to ${Math.round(r.high * 100)}%)` : ''}`})), el('span', {class: 'bar'}, el('u', {style: `width:${+o.p * 100}%`}), mine ? el('s', {style: `left:${r.low * 100}%;width:${(r.high - r.low) * 100}%`}) : null)]; })),
    a.staleNote ? el('p', {class: 'warn small', text: a.staleNote}) : a.evidenceChecked ? el('p', {class: 'small dim', text: `Evidence last checked ${fmtDay(dayMs(a.evidenceChecked))}.`}) : null,
    el('p', {class: 'warn small', text: a.tested ? a.testedNote : 'Untested estimate. The method has not been checked against past cases.'}),
    el('h3', {text: 'What it rests on'}), el('ul', {class: 'past-list'}, (a.because || []).map(b => el('li', {}, el('div', {text: b.text}), el('div', {class: 'small dim'}, link(b.url, b.source), b.date ? `, ${fmtDay(dayMs(b.date))}` : '')))),
    a.ifs?.length ? el('h3', {text: 'What would change it'}) : null,
    a.ifs?.length ? el('p', {class: 'small dim', text: 'None of these has been confirmed. Each shows the odds if only that changed.'}) : null,
    a.ifs?.length ? el('div', {class: 'odds'}, a.ifs.map(i => el('div', {}, el('span', {text: i.label}), el('b', {text: `${Math.round(i.p * 100)}%`})))) : null];
}
const today = () => isNow() ? null : el('p', {class: 'warn small', text: 'This describes today, not the time on the timeline.'});
const following = x => followButton(x, (kept, on) => { say(!kept ? 'This browser does not let the page remember what you follow.' : on ? 'Following. It now comes first under Situations, with a count of what is new.' : 'No longer following.'); render(); (wide.matches ? $('detail') : panel).querySelector('.btn[aria-pressed]')?.focus(); });
function viewBuildup(b) {
  // One the system found by itself has no written analysis or odds of its own, so it points to the conflict it belongs to.
  const about = b.conflictId && db.byId.get(b.conflictId), deep = b.id.startsWith('auto-') ? null : analysisOf(keyOf(b), render);
  // The odds of the one thing the buildup is about come first. What they rest on follows further down.
  const own = db.assessments.filter(a => a.buildupId === b.id).map(odds);
  return [el('h2', {text: b.title}), today(), el('p', {class: 'dim', text: `Assessment, not a confirmed event. Confidence: ${b.confidence}. As of ${fmtDay(dayMs(String(b.asOf).slice(0, 10)))}.`}), deep?.now ? null : el('p', {style: 'margin-top:12px', text: b.reading}), ...analysisLead(deep), ...(b.id.startsWith('auto-') && !about ? [] : [following(b), shareButton(b, say)]), about ? el('h3', {text: 'Part of'}) : null, about ? row(about) : null, ...(about ? [] : stakesSection(stakesFor(b), row)),
    ...own.flatMap(o => o.slice(0, 4)), ...newsList(newsAt(now(), keyOf(b)), now(), {open: true}), ...likely(db.outlook.find(o => o.buildupId === b.id)), ...own.flatMap(o => o.slice(4)), ...oddsPast(null, db.assessments.find(a => a.buildupId === b.id), Date.now()), ...analysisMore(deep),
    ...preparation(keyOf(b)), ...riskLink(b.id, openRisk),
    el('h3', {text: 'What has been seen so far', 'data-note': `As of ${fmtDay(dayMs(String(b.asOf).slice(0, 10)))}`}), deep?.now ? el('p', {text: b.reading}) : null, el('ul', {class: 'past-list'}, (b.signals || []).map(s => el('li', {}, el('b', {text: s.supports ? s.label : `${s.label}: points the other way`}), el('div', {text: s.observed}), s.baseline ? el('div', {class: 'small dim', text: `Normal: ${s.baseline}`}) : null, el('div', {class: 'small dim'}, link(s.url, s.source))))),
    b.alternatives?.length ? el('h3', {text: 'Other explanations'}) : null, el('ul', {class: 'past-list'}, (b.alternatives || []).map(t => el('li', {text: typeof t === 'string' ? t : t.text}))),
    b.notFound?.length ? el('h3', {text: 'Looked for, not confirmed'}) : null, el('ul', {class: 'past-list'}, (b.notFound || []).map(t => el('li', {text: typeof t === 'string' ? t : t.text})))];
}
/** The conflict whose key places belong on the map: the chosen one, or the one a chosen place is part of. */
const stakeKey = x => { const id = x?.x === 'stake' ? x.conflictId : x?.isConflict || x?.isBuildup ? keyOf(x) : null; return id && db.conflicts.some(c => c.id === id) ? id : null; };
const stakesFor = x => { const id = stakeKey(x); return id && stakesOf(id, render); };
/** Unusual movements the system noticed by itself around this conflict. */
const found = c => { const l = db.buildups.filter(b => b.conflictId === c.id).map(b => db.byId.get(b.id)); return l.length ? [el('h3', {text: 'Unusual movements', 'data-open': true}), ...l.map(row)] : []; };
function viewConflict(c) {
  const deep = analysisOf(c.id, render);
  const ev = db.allEvents.filter(e => e.conflictId === c.id && e.t <= now() + DAY / 2);
  return [el('h2', {text: c.name}), today(), el('p', {}, el('span', {class: 'state ' + (fighting(c) ? 'f' : 't'), text: STATE[c.status] || c.status})), ground.find(c.id) ? el('div', {'data-ground': c.id}) : null, deep?.now ? null : el('p', {style: 'margin-top:12px', text: c.summary}), ...analysisLead(deep), following(c), shareButton(c, say), ...stakesSection(stakesFor(c), row), ...found(c),
    c.id === 'ukraine' && X.front ? el('button', {class: 'btn', type: 'button', style: 'margin-top:12px', text: 'Attacks along the front', onclick: () => openPage('front')}) : null, ...newsList(newsAt(now(), c.id), now(), {open: true}), ...likely(db.outlook.find(o => o.conflictId === c.id)), ...oddsPast(db.past[c.id], db.assessments.find(a => a.conflictId === c.id && !a.buildupId), Date.now()), ...straitFor(c.id), ...analysisMore(deep),
    el('h3', {text: 'About this entry', 'data-note': c.reviewed || c.asOf ? `Reviewed ${fmtDay(dayMs(c.reviewed || c.asOf))}` : null}), deep?.now ? el('p', {text: c.summary}) : null, dl([['Between', (c.parties || []).join(', ')], ['Last reviewed', c.reviewed || c.asOf ? fmtDay(dayMs(c.reviewed || c.asOf)) : 'Not reviewed'], ['Confidence', c.confidence]]),
    c.quiet ? el('p', {class: 'warn small', text: 'No recent reports collected. That does not mean it is quiet.'}) : null,
    c.latest?.text ? el('p', {class: 'small'}, `Newest collected report, not reviewed: ${c.latest.text} `, link(c.latest.url, c.latest.source || 'source')) : null,
    el('p', {class: 'small dim', text: ground.find(c.id) ? 'The line is only as fine as the distance between villages. Coast and state border are approximate too.' : 'Shaded patches show where fighting or tension is reported. They are not front lines.'}), source(c),
    ...db.assessments.filter(a => a.conflictId === c.id && !a.buildupId).flatMap(odds),
    ...preparation(c.id), ...conflictExtra(c), ...riskLink(c.id, openRisk), ev.length ? el('h3', {text: 'Events'}) : null, ev.length ? many(ev, 20) : null];
}
function viewEvent(e) {
  const c = db.byId.get(e.conflictId);
  return [el('h2', {text: e.title}), el('p', {class: 'dim', text: `${e.hasTime ? fmtBoth(e.t) : fmtDay(e.t) + ', time not reported'}${e.place ? '. ' + e.place : ''}`}),
    e.auto ? el('p', {class: 'warn small'}, 'Added automatically, not reviewed. ', e.credit ? link(e.creditUrl, e.credit) : '') : null,
    e.claimedBy ? el('p', {class: 'warn small', text: `Claimed by ${e.claimedBy}. Not independently confirmed.`}) : null,
    el('p', {style: 'margin:12px 0', text: e.note}), e.radiusKm >= 8 ? el('p', {class: 'small dim', text: `Placed to within about ${e.radiusKm} km.`}) : null,
    e.signal ? el('p', {class: 'small dim', text: 'A lost signal never proves that a transmitter was switched off on purpose.'}) : source(e),
    el('button', {class: 'btn', type: 'button', text: 'Show the map at this time', onclick: () => T.set(Math.min(Date.now(), e.t + 6e4))}), c ? el('h3', {text: 'Part of'}) : null, c ? row(c) : null];
}
const viewBase = b => [el('h2', {text: b.name}), el('p', {class: 'dim', text: `${{naval: 'Naval base', air: 'Air base', army: 'Army base', space: 'Space base', joint: 'Joint base'}[b.type] || 'Base'} in ${country(b.country)}, run by ${country(b.operator)}`}), el('p', {style: 'margin:12px 0', text: b.note}), b.boats ? el('p', {style: 'margin:12px 0', text: `Submarines: ${b.boats}`}) : null, source(b), b.nuke?.length ? el('h3', {text: 'Nuclear weapons'}) : null, ...(b.nuke || []).map(find).filter(Boolean).map(row), b.x === 'site' ? null : basePhoto(b) || basePicture(b)];
const viewSat = s => [el('h2', {text: s.name}), el('p', {class: 'dim', text: 'Military satellite'}), el('div', {class: 'fresh'}, el('b', {text: `${Math.round(s.alt).toLocaleString('en')} km up`}), el('span', {class: 'dim', text: `Calculated from its published orbit of ${fmtBoth(s.epoch)}.`})), el('p', {class: 'small'}, 'Source: ', link('https://celestrak.org/', 'CelesTrak'))];

const inWeek = () => { const t = now(); return db.allEvents.filter(e => e.t <= t + DAY / 2 && e.t > t - (e.signal ? 1 : 7) * DAY); };
/** The warning page. Its shading is on the map only while the page is open. */
function openRisk() { S.tab = 'situations'; openPage('risk'); Promise.all([loadRisk(), loadSigns()]).then(() => { render(); if (risk.id) showArea(); }); }
function pickArea(id) { choose(id); render(); showArea(); }
const showArea = () => shade(M?.map, S.warn).then(() => {
  // An open sheet on a phone leaves too little map to fit a region in. "See the map" comes back here.
  const b = S.warn && (!phone.matches || S.peek) && boxOf(risk.id); if (!b) return; M.map.setPadding?.(pad());
  const to = M.map.cameraForBounds?.(b, {padding: 24, maxZoom: 6.5}); if (to) M.map.easeTo({...to, duration: M.calm ? 0 : 700});
});
function openPage(id) { close(); peek(S.strip = false); S.list = null; S.page = id; if (id === 'troops') loadTroops().then(() => { finish(); render(); }); if (id === 'home') loadHomes().then(refresh); if (id === 'army') loadArmies().then(refresh); if (id === 'radar') loadRadar(true).then(refresh).then(render); openPanel(true); render(); panel.scrollTop = 0; }
const PLAIN = {zones: 'fight', front: 'fight', firing: 'announced', exercise: 'announced', troops: 'us'};
const layerGlyph = ([id, , icon]) => PLAIN[id] ? zoneGlyph(PLAIN[id]) : glyph(icon, ['signal', 'clue'].includes(id) ? 'tension' : 'ink', id.startsWith('est') ? 'dots' : ['parked', 'sight', 'patrol', 'clue', 'social'].includes(id));
function layerNote(id) {
  const live = liveStatus(Date.now()), next = X.exercise.filter(e => e.start && Date.parse(e.start) > Date.now()).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!isNow() && ['front', 'clue'].includes(id) && Date.now() - now() >= 7 * DAY) return 'Drawn only for the past week';
  if (id === 'zones' && Date.now() - now() >= 7 * DAY) return 'Today’s areas. Buildups only for the past week';
  if (S.on.has(id) && isNow() && M.map.getZoom() < (CLOSER[id === 'social' ? 'social-dot' : id] || 0)) return 'Zoom in to see these';
  const all = X.accounted?.categories?.find(c => c.id === {aircraft: 'aircraft', ship: 'ships', sub: 'submarines'}[id]);
  if (all && isNow() && (id !== 'aircraft' || live.t)) return `${all.minimum ? 'At least ' : ''}${all.known.toLocaleString('en')} exist${id === 'aircraft' ? `, ${live.heard} heard now` : ''}`;
  if (id === 'aircraft') return !isNow() ? 'Recorded signals at this time' : !live.t ? 'Live feed not available' : `${live.placed} of ${live.heard} heard share a position`;
  if (id === 'ship' && S.ships === 'off') return 'Dated reports. Live signals are down';
  if (id === 'social') return isNow() ? reports.note : 'Unverified posts from the day before this time';
  if (id === 'exercise' && !S.shown.exercise && next) return `Next: ${next.name}, ${fmtDay(dayMs(next.start))}`;
  if (id.startsWith('est') && (!isNow() || !X.estView)) return isNow() ? 'Not available right now' : 'Only for now, not for past times';
  if (id === 'nuke' && X.forces.length) return `${Math.round(X.forces.reduce((n, f) => n + f.total, 0)).toLocaleString('en')} warheads exist worldwide`;
  return LAYERS.find(l => l[0] === id)[3];
}
function layerRow(l) {
  const [id, name] = l, on = S.on.has(id), n = id === 'social' ? S.social.length || null : id === 'aircraft' && isNow() && !liveStatus(Date.now()).t ? null : S.shown[id];
  return el('div', {class: 'layer' + (on ? '' : ' off')}, el('button', {class: 'open', type: 'button', onclick: () => openPage(id)}, layerGlyph(l), el('span', {}, el('b', {text: name}), el('small', {text: layerNote(id)})), n != null ? el('span', {class: 'n', text: n.toLocaleString('en')}) : null),
    el('button', {class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': `Show ${name.toLowerCase()} on the map`, onclick: () => toggle(id)}, el('i')));
}
function viewPage() {
  if (S.page === 'countries') return viewCountries(ui);
  if (S.page === 'risk') return riskPage(pickArea, () => { S.strip = true; peek(true); render(); syncBack(); showArea(); });
  const l = LAYERS.find(q => q[0] === S.page), [id, name] = l, on = S.on.has(id), list = id === 'social' ? S.social : S.items[id] || [];
  const order = id === 'nuke' ? [...list].sort((a, b) => (b.warheads?.high ?? b.warheads?.low ?? -1) - (a.warheads?.high ?? a.warheads?.low ?? -1)) : ['event', 'signal', 'sight', 'patrol'].includes(id) ? [...list].sort((a, b) => b.t - a.t) : list;
  return [el('h2', {text: name}), el('button', {class: 'btn', type: 'button', style: 'margin:12px 0 16px', 'aria-pressed': String(on), text: on ? 'Shown on the map' : 'Show on the map', onclick: () => toggle(id)}), ...(id === 'radar' ? radarPage(now(), ui) : pageExtra(id, ui)), S.old?.[id]?.length ? ui.fold('Not on the map, last report too old', S.old[id]) : null, id === 'est' && S.unseen?.length ? ui.fold('Not on the map, only the home port is known', S.unseen) : null,
    id === 'aircraft' && isNow() ? el('button', {class: 'btn', type: 'button', text: 'Watch all military aircraft live', onclick: () => { const c = M?.map.getCenter(); watchLive('Military aircraft', c ? `mil&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}&zoom=${Math.max(3, M.map.getZoom() + 1).toFixed(1)}` : 'mil&zoom=3'); }}) : null,
    ...(id === 'front' ? [] : [list.length ? el('h3', {text: isNow() ? `${list.length.toLocaleString('en')} on the map${on ? '' : ' when switched on'}` : `${list.length.toLocaleString('en')} at the time shown`}) : el('p', {class: 'dim gap', text: id === 'parked' && !on ? 'Switch this on to load it.' : id === 'sat' ? 'Switch this on to calculate positions.' : 'Nothing to show at this time.'}), many(order.map(q => q.id && find(q.id) || q))])];
}
function viewLayers() {
  const same = l => l.length === S.on.size && l.every(id => S.on.has(id)), view = (name, l) => el('button', {type: 'button', 'aria-pressed': String(same(l)), text: name, onclick: () => { S.on = new Set(l); remember(); refresh(); }});
  return [el('h2', {class: 'sr', text: 'Layers'}),
    el('div', {class: 'seg views', role: 'group', 'aria-label': 'How much the map shows'}, view('Simple', SIMPLE), view('Detailed', DETAILED)), el('p', {class: 'small dim', style: 'margin:8px 0 16px', text: same(SIMPLE) ? 'Conflicts, ships, aircraft and submarines, and their home bases when zoomed in. Detailed adds nuclear and missile sites, social media posts and warning signs.' : same(DETAILED) ? 'Everything in Simple, plus nuclear and missile sites, social media posts and warning signs.' : 'Your own choice of layers. Simple brings back the calm view.'}),
    ...GROUPS.map(([gid, title, list]) => { const open = S.open.has(gid), n = list.filter(l => S.on.has(l[0])).length;
      return el('section', {class: 'group'}, el('h3', {}, el('button', {type: 'button', 'aria-expanded': String(open), onclick: () => { open ? S.open.delete(gid) : S.open.add(gid); remember(); render(); }}, el('span', {text: title}), el('small', {text: `${n} of ${list.length} on`}), el('svg', {viewBox: '0 0 16 16', 'aria-hidden': 'true'}, el('path', {svg: true, d: 'M4 6 L8 10 L12 6', fill: 'none', stroke: 'currentColor', 'stroke-width': 2})))), open ? list.map(layerRow) : null); }),
    el('div', {class: 'layer'}, el('button', {class: 'open', type: 'button', onclick: openRisk}, zoneGlyph('tension'), el('span', {}, el('b', {text: 'Is my area at risk?'}), el('small', {text: 'Ukraine, Russia, Cuba and the US, by region'})))),
    el('div', {class: 'layer'}, el('button', {class: 'open', type: 'button', onclick: () => openPage('countries')}, glyph('base', 'ink', true), el('span', {}, el('b', {text: 'Countries and totals'}), el('small', {text: 'Everything known to exist, placed or not'})))),
    phone.matches ? el('div', {class: 'layer'}, el('span', {class: 'open'}, zoneGlyph('announced'), el('span', {}, el('b', {text: 'Flat map'}), el('small', {text: 'Instead of the globe'}))), el('button', {class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(S.flat), 'aria-label': 'Flat map instead of the globe', onclick: () => { flat(!S.flat); render(); }}, el('i'))) : null,
    el('h3', {text: 'Whose forces'}), el('div', {class: 'chips'}, Object.entries(NAT).map(([k, n]) => el('button', {type: 'button', 'aria-pressed': String(S.nat.has(k)), onclick: () => { S.nat.has(k) ? S.nat.delete(k) : S.nat.add(k); if (!S.nat.size) S.nat = new Set(Object.keys(NAT)); remember(); refresh(); }}, el('span', {class: 'dot', style: `background:var(--${k})`}), flag({us: 'US', cn: 'CN', ru: 'RU'}[k]), n))),
    el('h3', {text: 'Reading the map'}), el('div', {class: 'key'},
      zoneGlyph('fight'), 'Fighting', zoneGlyph('tension'), 'Tension, a ceasefire or forces gathering', glyph('surface', 'us'), 'Ship', glyph('carrier', 'us'), 'Aircraft carrier at sea', glyph('sub', 'us'), 'Submarine', glyph('aircraft', 'us'), 'Aircraft', glyph('event', 'fight'), 'Something that happened in the past 3 days', glyph('base', 'ink'), 'Shown when you open a conflict: a place it is fought over',
      groupGlyph('surface', 'us', 3), 'Several close together. Tap to see them. White when they are on different sides, with the flags of up to three countries',
      glyph('surface', 'us', true), 'Outline: only the area is known', glyph('surface', 'us', 'dots'), 'Dotted: estimated, nobody has seen it there', el('span', {style: 'opacity:.45;display:grid'}, glyph('surface', 'us')), 'Faded: an older report',
      ...(S.on.has('social') ? [glyph('report', 'ink', true), 'Unverified social media posts, somewhere in the striped circle'] : []), ...(S.on.has('home') ? [groupGlyph('home', 'us', 48), 'Planes and ships that belong at this base or port. Dotted house: nobody names where'] : []), ...(S.on.has('nuke') ? [glyph('nuke', 'other'), 'Nuclear site, with estimated warheads'] : []), ...(S.on.has('missile') ? [glyph('missile', 'other'), 'Missile or air defense site'] : []), ...(['patrol', 'firing', 'exercise', 'clue'].some(id => S.on.has(id)) ? [zoneGlyph('announced'), 'Announced, searched or approximate area'] : [])),
    el('p', {class: 'small dim', style: 'margin-top:12px', text: 'Moving ships and aircraft are carried on from their last signal, for up to 8 minutes for aircraft and 30 for ships. Zoom in for what did not fit.'}),
    el('h3', {text: 'About'}), el('p', {class: 'small dim', text: 'Everything here comes from public sources. Most ships are known only from dated reports, so check the age on each one. Missing from the map does not mean missing from the sea.'}),
    db.newer.size ? el('p', {class: 'warn small', text: 'Some data is in a newer format than this page. Reload to update.'}) : null,
    navigator.onLine === false ? el('p', {class: 'warn small', text: 'You are offline. This is what was saved on this device at your last visit.'}) : db.missing.size ? el('p', {class: 'small dim', text: `Not available right now: ${[...db.missing].filter(m => !/\//.test(m)).join(', ') || 'some recorded hours'}.`}) : null,
    el('p', {class: 'small'}, link('https://github.com/Stinkychz/military-tracker', 'Open source on GitHub'))];
}
function viewReports() {
  const none = !isNow() && reports.since && now() < Date.parse(reports.since) ? `Social media reports were first recorded on ${fmtDay(Date.parse(reports.since))}.` : 'No reports in the day before this time. That does not mean nothing happened.';
  return [el('h3', {text: 'Social media reports, unverified'}), S.social.length ? many(S.social, 3) : el('p', {class: 'dim', text: none}),
    el('p', {class: 'small', style: 'margin-top:12px'}, link('https://github.com/Stinkychz/military-tracker/issues/new?template=report.yml', 'Send in a post from X'), ' (needs a GitHub account)')];
}
function viewEvents() {
  const list = db.allEvents.filter(e => e.t <= now() + DAY / 2 && !e.quiet && (!e.signal || S.on.has('signal'))), out = [el('h2', {class: 'sr', text: 'Events'}), ...lastDayList(lastDay(now(), db.allEvents, newsAt(now()), db.conflicts), db.conflicts.length, id => pick(db.byId.has(`buildup-${id}`) ? `buildup-${id}` : id, true), isNow()), ...newsList(newsAt(now()), now(), {max: 3, about: i => db.byId.get(i.conflictId)?.name}), ...viewReports()];
  if (!list.length) return [...out, el('p', {class: 'dim', text: 'No events recorded up to this time.'}), el('button', {class: 'btn', type: 'button', text: 'Back to now', onclick: () => T.set(null)})];
  const max = 80; let day = '';
  for (const e of list.slice(0, max)) { if (e.day !== day) { day = e.day; out.push(el('h3', {text: fmtDay(dayMs(day))})); } out.push(row(e)); }
  if (list.length > max) out.push(el('p', {class: 'small dim', text: 'Drag the timeline back for earlier events.'})); return out;
}
// A situation in the list: what it is, and the tested or estimated odds that matter most for it.
function situationOdds(x) {
  const a = x.isBuildup && db.assessments.find(q => q.buildupId === x.id && q.range), o = a?.outcomes.find(o => o.id === a.range.outcome); if (o) return {text: `${o.label.replace(/ within \d+ days$/, '')} by ${fmtDay(dayMs(a.windowEnds))}`, p: o.p};
  const look = db.outlook.find(o => o.conflictId === x.id || o.buildupId === x.id), top = topOf(look); return top && {text: `Most likely by ${fmtDay(dayMs(top.ends || look.windowEnds))}: ${top.text.replace(/^[A-Z](?=[a-z ])/, c => c.toLowerCase())}`, p: top.p};
}
function situation(x) {
  const a = x.isBuildup && db.assessments.find(q => q.buildupId === x.id && q.range), look = db.outlook.find(o => o.conflictId === x.id || o.buildupId === x.id);
  const p = situationOdds(x), text = p?.text;
  const b = row(x); b.classList.add('sit');
  // The heading above already says whether it is fighting or tension, so this line carries the newest headline instead.
  const n = !(x.isBuildup && x.conflictId) && headlineFor(now(), keyOf(x)); if (n) b.lastChild.querySelector('small').textContent = `${when(n, now()).replace(/^./, c => c.toUpperCase())}: ${n.title}`;
  const k = fresh(x, db.allEvents, newsAt(now())); if (k) { const s = b.lastChild.querySelector('small'); s.prepend(el('strong', {class: 'new', text: `${k} new`}), ' '); }
  if (look?.gravity) b.lastChild.append(meter(look.gravity.level, look.gravity.of, look.gravity.word));
  if (p) b.lastChild.append(el('span', {class: 'next'}, el('span', {text}), el('strong', {text: chance(p.p)}), el('span', {class: 'bar'}, el('u', {style: `width:${p.p * 100}%`}), a ? el('s', {style: `left:${a.range.low * 100}%;width:${(a.range.high - a.range.low) * 100}%`}) : null)));
  return b;
}
function viewSituations() {
  const order = {war: 0, active: 1, tension: 2, ceasefire: 3}, c = [...db.conflicts].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9)).map(x => db.byId.get(x.id));
  const part = (t, l) => l.length ? [el('h3', {text: t}), ...l.map(situation)] : [];
  if (!c.length && !db.buildups.length) return [el('p', {class: 'dim', text: 'Conflict data is not available right now. It will appear when the file loads again.'})];
  const all = [...db.buildups.map(b => db.byId.get(b.id)), ...c], mine = all.filter(x => follows(x) && !(x.isBuildup && x.conflictId) && !(x.isConflict && db.byId.has('buildup-' + x.id))), rest = all.filter(x => !mine.includes(x)); // one card for each thing followed
  return [el('h2', {class: 'sr', text: 'Situations'}), !isNow() ? el('p', {class: 'warn small', text: 'These show today’s state, not the time on the timeline.'}) : null, ...part('Following', mine), ...part('Buildups to watch', rest.filter(x => x.isBuildup)), ...part('Fighting now', rest.filter(x => x.isConflict && fighting(x))), ...part('Tension', rest.filter(x => x.status === 'tension')), ...part('Ceasefire', rest.filter(x => x.status === 'ceasefire'))];
}
function listView() {
  let out;
  if (S.q) { const has = matcher(S.q), r = [...countryList().filter(c => has(c.name)), ...search(S.q, [...S.moving, ...S.social, ...X.est.filter(e => !e.air && !db.byId.has(e.unit) && !S.moving.some(m => m.unit === e.unit || m.ref === e.unit))])].map(y => find(y.id) || y); const more = () => { if (S.q) render(); }, fleets = fleetHits(S.q, more), others = shipHits(S.q, r, more), heads = newsAt(now()).filter(i => has(i.title)), n = r.length + fleets.length + others.length + heads.length;
    const byCountry = (title, kind, list) => list.length ? [el('h3', {text: list.length > 40 ? `${title}, first 40 of ${list.length}` : title}), el('div', {class: 'many'}, list.slice(0, 40).map(f => el('button', {class: 'row', type: 'button', onclick: () => pick('country-' + f.country, true)}, glyph(kind, nation(f.country)), el('span', {}, el('b', {text: f.title}), el('small', {text: f.note})))))] : [];
    out = [el('h2', {text: n ? `${n} found` : 'Nothing found'}), r.length ? many(r) : null, ...byCountry('Other ships', 'surface', others), ...byCountry('Who has this aircraft', 'aircraft', fleets), ...newsList(heads, now(), {title: 'In the news'}), n ? null : el('p', {class: 'dim', text: `Nothing matches "${S.q}". Try a ship, hull number, aircraft type, base or place.`})]; }
  else if (S.list) out = [el('button', {class: 'back', type: 'button', text: '‹ Back', onclick: () => { S.list = null; openPanel(false); render(); }}), el('h2', {text: `${S.list.length} here`}), many(S.list.map(find).filter(Boolean))];
  else if (S.page) out = [el('button', {class: 'back', type: 'button', text: S.page === 'risk' ? '‹ Back' : '‹ Layers', onclick: () => { S.page = null; openPanel(true); render(); }}), ...viewPage()];
  else out = ({layers: viewLayers, events: viewEvents, situations: viewSituations})[S.tab]();
  return out;
}
// What an outline on the map means, in one short line. Without it a circle reads as a range or a danger zone.
function outlineNote(x) {
  if (x.x === 'stake') return heldBy(x);
  if (x.isConflict || x.isBuildup) { const t = situationOdds(x); return t ? `${t.text}: ${chance(t.p)}` : ''; }
  if (x.x === 'est') return 'Nobody has seen it there. The outline is where it probably is.';
  if (x.near) return 'Somewhere inside the circle.';
  return x.fix?.precision === 'area' ? 'Only the area is known. It was somewhere inside the circle.' : '';
}
function stripView() {
  const x = S.sel && find(S.sel), l = x ? null : S.list?.map(find).filter(Boolean);
  const out = (icon, title, ...lines) => [el('button', {class: 'strip', type: 'button', 'aria-label': `${title}. Show more`, onclick: more}, icon, el('span', {}, el('b', {text: title}), ...lines.filter(Boolean).map(t => el('small', {text: t})), el('span', {class: 'up'}, l ? 'Show the list' : 'Details', el('svg', {viewBox: '0 0 16 16', 'aria-hidden': 'true'}, el('path', {svg: true, d: 'M4 10 L8 6 L12 10', fill: 'none', stroke: 'currentColor', 'stroke-width': 2})))))];
  if (x) { const n = x.x !== 'stake' && stakesFor(x)?.places.length;
    return out(marked(x), x.title || x.name, n ? `${sub(x).replace(/\.$/, '')}. ${n} key place${n === 1 ? '' : 's'} on the map` : sub(x), outlineNote(x)); }
  if (!l) return out(zoneGlyph('tension'), ...riskStrip());
  const names = l.slice(0, 2).map(q => q.title || q.name), rest = l.length - names.length;
  return out(mark(l[0]), `${l.length} here`, `${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`);
}
const detailView = x => {
  const parts = [...(x.isRadar ? viewRadar(x, ui) : x.isRadarArea ? viewRadarArea(x) : x.isSocial ? [post.box] : x.x === 'country' ? viewCountry(x, ui) : x.x === 'stake' ? [today(), ...viewStake(x, db.byId.get(x.conflictId), row)] : x.x && x.x !== 'site' ? viewExtra(x, ui) : x.isSat ? viewSat(x) : x.isConflict ? viewConflict(x) : x.isBuildup ? viewBuildup(x) : x.isEvent ? viewEvent(x) : x.isBase ? viewBase(x) : x.live ? viewLive(x) : viewAsset(x))];
  const head = parts.find(n => n?.tagName === 'H2'), f = flag(flagOf(x)); if (head && f) head.prepend(f);
  return [el('button', {class: 'back', type: 'button', text: wide.matches ? 'Close' : '‹ Back', onclick: () => { if (x.x === 'stake' && db.byId.has(x.conflictId)) return pick(x.conflictId, true); close(); openPanel(hasList()); render(); }}), ...folded(parts, x.id)];
};
// Live updates redraw this often. Leaving an unchanged panel alone keeps a tap, an opened section or a longer list from being lost.
function fill(host, nodes, fresh) {
  const out = nodes.flat().filter(n => n != null && n !== false), html = fresh ? null : out.map(n => n.outerHTML ?? n).join('').replaceAll(' open=""', '').replace(/(data-heard="\d+">)[^<]*/g, '$1');
  if (html && html === host.last) return;
  const at = document.activeElement, idx = host.contains(at) ? [...host.querySelectorAll('button,summary')].indexOf(at) : -1;
  host.replaceChildren(...out); host.last = html;
  if (idx >= 0) (host.querySelectorAll('button,summary')[host.of === S.sel ? idx : 0] || host).focus({preventScroll: true});
  host.of = S.sel;
}
// One column shows either a list or the chosen item. A wide screen has room for both, so the list stays while the item opens on the right.
const listKey = () => JSON.stringify([S.tab, S.q, S.list, S.page]);
/** Back from an opened item: the list stands where it was left, with the keyboard on the same row. */
function backToRow() {
  const f = S.from; S.from = null; if (f.list !== listKey() || phone.matches && !panel.classList.contains('open')) return;
  if (!wide.matches) panel.scrollTop = f.top;
  if (document.activeElement !== $('q')) body.querySelector(`[data-id="${CSS.escape(f.id)}"]`)?.focus({preventScroll: true});
}
function render() {
  if (!S.ready) return;
  topStory();
  const x = S.sel && find(S.sel); M?.set('stake', stakesFor(x)?.places || []);
  const split = wide.matches && !!x, side = $('detail'), host = split ? $('detail-body') : body, moved = side.hidden === split;
  side.hidden = !split; document.body.classList.toggle('split', split); if (moved) M?.settle();
  const warn = S.page === 'risk' && !x && !S.list && !S.q && (!phone.matches || panel.classList.contains('open')); if (warn !== S.warn) { S.warn = warn; shade(M?.map, warn); } else if (warn) aside(M?.map, true);
  if (S.peek && !x && !S.list && !warn) peek(false);
  if (S.peek) { post?.view.close(); post = null; return fill(body, stripView()), tabMarks(); }
  if (split || !x) fill(body, listView());
  const same = x?.isSocial && post?.x.id === x.id && host.contains(post.box);
  if (same) { if (JSON.stringify(x) !== JSON.stringify(post.x)) { post.x = x; post.view.update(x); } }
  else {
    post?.view.close(); post = null;
    if (x?.isSocial) { const box = el('div'); post = {x, box, view: reports.show(box, x)}; }
    if (x) fill(host, detailView(x), x.isSocial);
  }
  ground.mount(x?.isConflict ? host : null, x?.id);
  tabMarks();
  // The browser's tab and history name what is open, and a screen reader hears how many were found.
  document.title = x && (x.title || x.name) ? `${x.title || x.name}, Military Tracker` : 'Military Tracker';
  const heard = S.q && !x ? body.querySelector('h2')?.textContent || '' : ''; if ($('said').textContent !== heard) $('said').textContent = heard;
  if (!S.sel && S.from) backToRow();
}
function tabMarks() { for (const b of $('tabs').children) b.setAttribute('aria-current', String(b.dataset.tab === S.tab && !S.q && (!phone.matches || (panel.classList.contains('open') && !S.peek)))); }
function toggle(id) { S.on.has(id) ? S.on.delete(id) : S.on.add(id); remember(); if (id === 'social') { reports.set(true).then(drawReports); } if (id === 'signal') (S.on.has('signal') ? loadLive(true) : Promise.resolve()).then(() => { refresh(); T.draw(); }); if (id === 'sat' && S.on.has('sat')) startSats(); if (id === 'troops' && S.on.has(id)) loadTroops().then(() => { finish(); refresh(); }); if (id === 'home' && S.on.has(id)) loadHomes().then(refresh); if (id === 'army' && S.on.has(id)) loadArmies().then(refresh); if (id === 'radar' && S.on.has(id)) loadRadar(true).then(refresh); if (id === 'base' && S.on.has(id)) loadSites().then(refresh); if (id === 'parked' && S.on.has('parked') && !db.lastSeen.length) loadLastSeen().then(() => refresh()); refresh(); }

async function drawReports() {
  if (!S.ready) return;
  const t = now(), list = await reports.at(t, isNow()); if (t !== now() && !isNow()) return;
  S.social = list; M.social(S.on.has('social') ? list : []); if (!T.playing) render();
}
// The way things came. Loaded after everything else, and for a past date the hours before that date.
async function drawTrails(t, g, ok) {
  if (!M.trails || !S.full) return;
  const mine = turn, {flown, sailed} = await import('./trails.js'), air = S.on.has('aircraft') ? await flown(t, g.aircraft, ok).catch(() => []) : [];
  if (mine === turn) M.trails([...air, ...(S.on.has('carrier') ? sailed(g.carrier, t) : [])], t);
}
// Who holds the ground in a war. The code for it loads after the first map; until then no war has any.
let ground = {find: () => null, says: () => '', credits: () => [], at() {}, mount() {}};
const loadGround = async () => { if (!ground.load) ground = (await import('./war-view.js')).warGround(list => M?.wars?.(list)); await ground.load(); };
let turn = 0;
async function refresh() {
  if (!S.ready) return;
  const t = now(), mine = ++turn, moving = await movingAt(t, isNow()); if (mine !== turn) return;
  S.moving = moving; const refs = new Set(moving.flatMap(m => [m.ref, m.unit]).filter(Boolean)), ok = x => S.nat.has(nation(x.isBase ? x.operator : x.country));
  const g = {carrier: [], ship: [], sub: [], unit: []}; for (const a of assetsAt(t)) if (ok(a) && !refs.has(a.id) && !tooOld(a)) g[a.layer].push(a);
  g.ship.push(...moving.filter(m => m.layer === 'ship' && ok(m))); g.aircraft = moving.filter(m => m.layer === 'aircraft' && ok(m));
  const liveIds = new Set(moving.map(m => m.id)); g.parked = isNow() ? db.lastSeen.filter(m => !liveIds.has(m.id) && ok(m)) : [];
  const ev = inWeek().filter(e => !e.quiet && Number.isFinite(e.lat) && t - e.t < 3 * DAY); g.event = ev.filter(e => !e.signal); g.signal = ev.filter(e => e.signal); g.base = db.bases.filter(ok);
  const e = extraAt(t), who = x => S.nat.has(nation(x.operator || x.country));
  g.nuke = e.nuke.filter(who); g.sight = e.sight.filter(who); e.missile = e.missile.filter(who); g.missile = e.missile.filter(s => !s.ring); g.home = X.homes.filter(who).sort((a, b) => (b.n || 0) - (a.n || 0)); g.natl = X.natl.filter(who); g.army = X.armies.filter(who);
  const likely = isNow() ? likelyNow(X.est.filter(who), moving, assetsAt(t)) : []; g.estair = likely.filter(q => q.air);
  // Each ship is drawn once: a recent report where it was reported, or an estimate once that report has aged. Aged reports stay in the layer's list, in search and on past dates.
  const guess = new Set(likely.map(q => q.unit)), drawn = new Set(); S.old = {};
  if (isNow()) for (const k of ['carrier', 'ship', 'sub']) { const old = x => !x.live && outdated(x, guess.has(x.id)); S.old[k] = g[k].filter(old); g[k] = g[k].filter(x => !old(x)); }
  for (const k of ['carrier', 'ship', 'sub']) for (const x of g[k]) drawn.add(x.id);
  // Nobody has seen these this year. A dot at the home port says nothing new, so they are listed and not drawn.
  const sea = likely.filter(q => !q.air && !drawn.has(q.unit)), unseen = q => q.basis === 'home port'; g.est = sea.filter(q => !unseen(q)); S.unseen = sea.filter(unseen);
  for (const q of g.sight) q.age = Math.round((t - q.t) / DAY);
  // A nuclear site and its base share one marker while both layers are on.
  if (S.on.has('nuke')) g.base = g.base.filter(b => !b.nuke?.some(id => g.nuke.some(n => n.id === id && n.base === b.id)));
  S.raw = {aircraft: g.aircraft, ship: g.ship}; for (const k in S.raw) S.drawn[k] = g[k] = g[k].map(nowPlace);
  for (const k in g) { S.shown[k] = g[k].length; M.set(k, S.on.has(k === 'natl' ? 'home' : k) ? g[k] : []); }
  S.shown.base = db.bases.filter(ok).length; M.set('site', S.on.has('base') && S.nat.has('us') ? db.sites : []); M.troops(S.on.has('troops') ? [...X.troops?.countries || [], ...X.abroad].filter(c => who(c) && c.activeDuty >= 100 && Number.isFinite(c.lat)) : []);
  const ra = radarAt(t); M.radar(S.on.has('radar') ? ra : []);
  M.past(!isNow()); await breathe(); if (mine !== turn) return;
  Object.assign(e, {patrol: e.patrol.filter(who), units: e.units.filter(who)}); drawAreas(e);
  Object.assign(S.shown, {radar: ra.reduce((n, a) => n + a.found.length, 0) || null, home: X.homes.length ? [...g.home, ...g.natl].reduce((n, h) => n + (h.n ?? 1), 0) : null, army: X.armies.length ? g.army.length : null, missile: e.missile.length, social: null, zones: db.conflicts.length + db.buildups.length, front: null, clue: e.clue.length + e.anomaly.length, firing: e.firing.length, exercise: e.exercise.length, patrol: e.patrol.length, sat: S.sats.length || null, parked: db.lastSeen.length ? g.parked.length : null});
  S.items = {...g, radar: ra, missile: e.missile, base: db.bases.filter(ok), zones: [...db.buildups, ...db.conflicts], clue: [...e.anomaly.filter(a => !weak(a)), ...e.clue], firing: e.firing, exercise: e.exercise, patrol: e.patrol, sat: S.sats, troops: X.troops?.countries || []};
  await breathe(); if (mine !== turn) return;
  const z = S.on.has('zones'), week = Date.now() - t < 7 * DAY; M.zones(!z ? [] : week ? withFront(e) : db.conflicts.filter(fighting), c => !(week && db.byId.has('buildup-' + c.id))); if (z && !week && !S.told) { S.told = true; say('Conflict areas are drawn as they are today, not as they were then.'); } M.buildups(z && week ? db.buildups : []); M.night(t); M.show('sat', S.on.has('sat') && isNow());
  ground.at(dayOf(t), z); drawTrails(t, g, ok);
  if (S.sel) { const x = find(S.sel); if (x && !x.live) drawSelection(x); else if (x) M.select(x, S.path); }
  S.social = await reports.at(t, isNow()); if (mine !== turn) return; M.social(S.on.has('social') ? S.social : []);
  if (!T.playing) render(); status(); credit();
}
// Every second: ages count up, and markers move on from their last signal. The map is only redrawn when a marker in view would shift by a pixel, so a phone can rest.
function tick() {
  if (document.hidden || !S.ready || !isNow()) return;
  const t = Date.now(); for (const n of document.querySelectorAll('[data-heard]')) n.textContent = ageText(t - n.dataset.heard);
  if (!S.mapped || M.map.isMoving()) return;
  let seen = false;
  for (const k in S.raw) {
    if (!S.on.has(k)) continue;
    const next = S.raw[k].map(nowPlace), was = S.drawn[k];
    if (!next.some((x, i) => x.live && (x.ended !== was[i]?.ended || M.shifts(was[i], x)))) continue;
    S.drawn[k] = next; M.set(k, next); seen = true;
  }
  if (seen && S.sel) { const x = find(S.sel); if (x?.live && !x.lastSeen) M.select(x, S.path); }
}
// adsb.lol's own live map in a window over this one. Its aircraft feed can't be read by another web page, but its map can be shown, and that updates every second.
function watchLive(name, what) {
  const url = `https://adsb.lol/?${what}`, box = el('dialog', {id: 'watch', 'aria-label': `${name}, live`}, el('div', {}, el('b', {text: name}), link(url, 'Open on adsb.lol'), el('button', {class: 'btn', type: 'button', text: 'Close', onclick: () => box.close()})), el('iframe', {src: `${url}&hideSidebar&hideButtons`, title: `Live map from adsb.lol: ${name}`, referrerpolicy: 'no-referrer', sandbox: 'allow-scripts allow-same-origin'}));
  box.addEventListener('close', () => box.remove()); document.body.append(box); box.showModal();
}
// Where the front is drawn sector by sector, the rough circles for the same ground would only cover it.
function withFront(e) {
  const near = z => e.sectors.some(s => Math.hypot(s.lat - z.lat, (s.lon - z.lon) * 0.65) * 111 < s.radiusKm + z.radiusKm);
  return db.conflicts.map(c => ground.find(c.id) ? {...c, zones: []} : c.id === 'ukraine' && S.on.has('front') ? {...c, zones: (c.zones || []).filter(z => !near(z))} : c).map(c => c.zones && !c.zones.length ? {...c, mapped: true} : c);
}
const ring = x => [circle(x.lon, x.lat, x.radiusKm || 25)];
function drawAreas(e) {
  const on = id => S.on.has(id), out = [];
  if (on('missile')) out.push(...e.missile.filter(s => s.ring).map(s => ({...s, color: COLOR[nation(s.operator)], z: 5, op: 0.1, line: 'dash', size: s.radiusKm, rings: ring(s), name: ' ', long: s.name})));
  if (on('front')) {
    if (e.control && !ground.find('ukraine')) out.push({id: 'front-all', color: COLOR.ru, op: 0.3, size: 9e3, rings: e.control.areas.RU}, {id: 'front-all', color: COLOR.tension, op: 0.35, size: 8e3, rings: e.control.areas.contested});
    const top = Math.max(1, ...e.sectors.map(s => s.attacks || 0));
    const mapped = ground.find('ukraine');
    out.push(...e.sectors.map(s => ({...s, color: COLOR.fight, op: mapped ? 0 : 0.08 + 0.4 * (s.attacks || 0) / top, line: mapped ? '' : s.attacks == null ? 'dash' : 'solid', z: 4.5, size: s.radiusKm, rings: ring(s), name: s.attacks == null || mapped ? '' : String(s.attacks), long: `${s.name.replace(/ \(.*/, '')}\n${s.attacks == null ? 'No number' : `${s.attacks} attacks`}`})));
    out.push(...e.units.map(u => ({...u, color: COLOR.ru, op: 0, line: 'dash', z: 6, size: u.radiusKm, rings: ring(u), name: ' ', long: u.name})));
  }
  if (on('firing')) out.push(...e.firing.map(a => ({id: a.id, color: COLOR.ink, op: 0.05, line: 'dash', size: 200, rings: a.rings, lines: a.lines, lat: a.lat, lon: a.lon, name: ' ', long: 'Announced'})));
  if (on('patrol')) out.push(...e.patrol.map(q => ({id: q.id, color: COLOR[nation(q.country)], op: 0.06, line: 'dash', size: q.radiusKm, rings: ring(q), lat: q.lat, lon: q.lon, name: `${q.aircraft} search`})));
  if (on('exercise')) out.push(...e.exercise.map(q => ({id: q.id, color: COLOR.ink, op: 0.05, line: 'dash', size: q.radiusKm, rings: ring(q), lat: q.lat, lon: q.lon, name: q.name})));
  if (on('clue')) out.push(...[...e.clue, ...e.anomaly].map(c => ({id: c.id, color: COLOR.tension, op: 0.1, line: 'solid', z: (c.radiusKm || 25) < 100 ? 4 : 0, size: c.radiusKm || 25, rings: ring(c), lat: c.lat, lon: c.lon, name: c.kind === 'heat' ? 'Unusual heat' : c.kind === 'gps' ? 'GPS jamming' : c.x === 'anomaly' ? 'Unaccounted for' : 'Clue', long: c.name})));
  M.areas(out);
}
// One line on a phone's first screen saying what matters most, chosen by rule: the newest buildup, one with odds first, or else the newest fighting reported in the past two days.
function topStory() {
  const n = $('top-story'), day = x => dayMs(String(x.asOf || 0).slice(0, 10)) || 0;
  const tested = b => db.assessments.some(q => q.buildupId === b.id && q.range), b = [...db.buildups].filter(q => Date.now() - day(q) < 8 * DAY).sort((a, c) => tested(c) - tested(a) || day(c) - day(a))[0], x = b ? db.byId.get(b.id) : db.allEvents?.find(e => e.cls === 'fight' && !e.quiet && Date.now() - e.t < 2 * DAY);
  const a = x?.isBuildup && db.assessments.find(q => q.buildupId === x.id && q.range), force = a && a.outcomes.find(o => o.id === a.range.outcome), key = x && x.id + x.asOf + force?.p;
  n.hidden = !x || !isNow() || !!S.sel || panel.classList.contains('open'); if (n.hidden || topStory.id === key) return;
  topStory.id = key; n.replaceChildren(force ? '' : mark(x), el('span', {}, el('b', {text: x.title}), el('small', {text: force ? `Our estimate: ${force.label.replace(/ within \d+ days$/, '').toLowerCase()} by ${fmtDay(dayMs(a.windowEnds))}` : x.isBuildup ? `Assessment from ${agoDays(ageDays(String(x.asOf).slice(0, 10), Date.now()))}, not confirmed` : `Newest report, ${sub(x)}`})), force ? el('strong', {text: chance(force.p)}) : '');
  n.onclick = () => { S.fromTab = false; S.page = null; pick(x.id, true); };
}
function status() {
  const s = liveStatus(Date.now()), n = $('live');
  n.classList.toggle('on', isNow() && !!s.t && Date.now() - s.t < 15 * 6e4);
  n.textContent = !isNow() ? 'Looking back in time' : !S.tried ? 'Loading aircraft' : !s.t ? 'Live aircraft unavailable' : `${navigator.onLine === false ? 'Offline, saved' : 'Updated'} ${agoMin(s.t, Date.now()).replace(/ minutes?/, ' min')}`;
}
function credit() {
  const c = [['https://www.adsb.lol/', 'adsb.lol (ODbL)']]; if (S.on.has('aircraft') && db.air.size) c.push(...AIR_CREDIT); if (S.on.has('ship')) c.push(...(S.credits || []).map(x => [x.url, x.text])); if (M?.map.getZoom() >= 5) c.push(['https://www.openstreetmap.org/copyright', '© OpenStreetMap'], ['https://openfreemap.org', 'OpenFreeMap']);
  if (S.on.has('radar')) c.push(['https://sentinels.copernicus.eu/', `Contains modified Copernicus Sentinel data ${new Date().getUTCFullYear()}`]);
  if (M) c.push(...earthCredits(M.map.getZoom())); if (S.on.has('zones')) c.push(...ground.credits());
  if (S.on.has('sat')) c.push(['https://celestrak.org/', 'CelesTrak']); if (S.social.length) c.push(['https://bsky.app/', 'Bluesky'], ['https://www.geonames.org/', 'GeoNames (CC BY)']); const key = c.map(x => x[1]).join(); if (credit.key === key) return; credit.key = key;
  const open = $('credit').classList.contains('open');
  $('credit').replaceChildren(el('button', {type: 'button', 'aria-expanded': String(open), text: M?.map.getZoom() >= 5 && !phone.matches ? '© OpenStreetMap and other sources' : 'Data sources', onclick: e => e.currentTarget.setAttribute('aria-expanded', String($('credit').classList.toggle('open')))}), el('span', {}, ...c.flatMap(([u, t], i) => [i ? ', ' : 'Data: ', link(u, t.replace(/^Data: /, ''))])));
}
let satJob;
async function startSats() {
  if (satJob) return; satJob = true;
  try {
    if (!globalThis.satellite) await new Promise((r, j) => document.head.append(el('script', {src: 'vendor/satellite.min.js', onload: r, onerror: j})));
    const KEY = 'mt-orbits'; let d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch {}
    if (!d || Date.now() - d.at > 6 * 36e5) { const r = await fetch('https://celestrak.org/NORAD/elements/gp.php?GROUP=military&FORMAT=tle', {signal: AbortSignal.timeout(20000)}); if (!r.ok) throw 0; d = {at: Date.now(), tle: await r.text()}; try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} }
    const L = d.tle.trim().split(/\r?\n/), recs = []; for (let i = 0; i + 2 < L.length; i += 3) recs.push({name: L[i].trim(), rec: satellite.twoline2satrec(L[i + 1], L[i + 2])});
    const step = () => { if (!S.on.has('sat') || document.hidden) return; const at = new Date(), gm = satellite.gstime(at);
      S.sats = recs.flatMap(({name, rec}) => { const p = satellite.propagate(rec, at)?.position; if (!p) return []; const q = satellite.eciToGeodetic(p, gm); return [{id: 'sat-' + rec.satnum, isSat: true, name, lat: satellite.degreesLat(q.latitude), lon: satellite.degreesLong(q.longitude), alt: q.height, epoch: (rec.jdsatepoch + (rec.jdsatepochF || 0) - 2440587.5) * DAY}]; }); M.sats(S.sats); };
    step(); setInterval(step, 2000); render();
  } catch { satJob = null; S.on.delete('sat'); say('Satellite orbits could not be loaded. Turn the layer on again to retry.'); render(); }
}
function say(text) { const f = $('fail'); f.textContent = text; f.hidden = false; clearTimeout(say.t); say.t = setTimeout(() => f.hidden = true, 7000); }

// Stands in until the map is up, or for good where a browser can't draw one. The lists work without it.
const NO_MAP = {map: {getZoom: () => 0}, set() {}, areas() {}, troops() {}, past() {}, sats() {}, zones() {}, buildups() {}, radar() {}, social() {}, night() {}, select() {}, fit() {}, region() {}, show() {}, flat() {}, settle() {}};
const pause = () => new Promise(r => globalThis.requestIdleCallback ? requestIdleCallback(r, {timeout: 1200}) : setTimeout(r, 60));
// Files arrive in a burst. Drawing everything again for each one is what froze phones, so they share one redraw.
function soon() { soon.wait ??= setTimeout(async () => { await pause(); await M?.rest?.(); soon.wait = null; await refresh(); T.draw(); openLink(); }, 350); }
function openLink() { let h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch {} if (!h || S.sel) return; const c = h.startsWith('stake-') && !find(h) && conflictOf(h, db.conflicts); if (c && !stakesOf(c, openLink)) return; if (find(h)) pick(h, true, true); else if (S.full && !S.lost) { S.lost = true; say('The item in this link is no longer on the map.'); } }
// The big files: estimated positions, and the place names that live posts are matched to. A phone waits until someone zooms in or opens a list.
let closer = null;
function lookCloser() {
  return closer ??= (async () => { await started; await pause(); await loadLikely(); soon(); await pause(); await reports.set(true); S.closer = true; })();
}
let begin; const started = new Promise(r => begin = r);
async function main() {
  body.replaceChildren(...Array.from({length: 8}, () => el('div', {class: 'skel'})));
  history.replaceState(null, '', location.href);
  // The dated reports, the live aircraft and the map load side by side, and each is shown as soon as it is there.
  const dated = loadStatic().catch(() => {}), live = loadLive(S.on.has('signal')).catch(() => {}).then(() => { S.tried = true; }), news = loadNews().catch(() => {});
  M = NO_MAP;
  const map = createMap($('map'), {pad: () => pad(), onPick: id => { S.fromTab = false; S.page = S.list = null; S.q = $('q').value = ''; pick(id); }, onList: ids => { close(); S.page = null; S.q = $('q').value = ''; S.list = ids; S.strip = true; peek(true); openPanel(true); render(); panel.scrollTop = 0; }, onArea: e => { const id = S.warn && areaAt(M.map, e.point); if (id) pickArea(id); return !!id; }, onZoneless: () => { if (S.sel || S.list) { close(); S.list = null; render(); } openPanel(false); render(); }}).then(m => {
    M = m; const near = () => { document.body.classList.toggle('near', M.map.getZoom() > 3); if (M.map.getZoom() > 2) lookCloser(); if (M.map.getZoom() > 4 && S.on.has('home') && !X.based) loadHomes().then(refresh); }; M.map.on(phone.matches ? 'moveend' : 'zoom', near);
    // Moving the map while a chosen item or a map list is open means the map is what matters now, so the sheet steps down to its strip.
    M.map.on('dragstart', () => { if (!phone.matches || S.peek || !panel.classList.contains('open') || !(S.sel || S.list)) return; peek(true); render(); syncBack(); });
  }).catch(e => { console.error(e); say('This browser could not start the map (WebGL is needed). The lists still work.'); clearTimeout(say.t); });
  T = createTimeline($('timeline'), {events: () => (db.allEvents || []).filter(e => !e.signal || S.on.has('signal')), coverage: () => db.coverage, onEvent: id => { S.fromTab = false; S.page = null; pick(id, true); }, onTime: () => { if (main.wait) return; main.wait = setTimeout(() => { main.wait = 0; refresh(); }, 90); }});
  const draw = async () => { try { await refresh(); } catch (e) { console.error(e); say('Part of the map could not be drawn. The lists still work.'); render(); } };
  await dated; S.ready = true; await draw(); T.draw(); live.then(soon); news.then(soon);
  await map; await breathe(); await draw(); const x = S.sel && find(S.sel); if (x) { drawSelection(x); fitTo(x); } openLink();
  await M.outline; S.mapped = true;
  if (M.map.once) { M.map.once('render', leave); M.map.triggerRepaint(); } else leave(); // the picture shown meanwhile
  // Everything below waits until the map is on screen, and gives a tap or a drag the first turn.
  await pause(); begin(); const dressed = M.dress?.();
  reports.set(true, false).then(drawReports);
  loadShipNames().then(soon);
  let namer; import('../ships/names.mjs').then(m => { namer = m.namer({loadRows: shipNameRows}); }).catch(() => {}); // without it, hidden ships keep the name they broadcast
  import('../ships/live-ships.mjs').then(m => { S.credits = m.CREDITS; S.live = m.start({onShips: l => { setShips(l, Date.now()); if (isNow()) soon(); if (namer) nameHiddenShips(namer).then(() => { if (isNow()) soon(); }).catch(() => {}); }, onMove: s => moveShip(s, Date.now()), onStatus: s => { S.ships = s; status(); }}); }).catch(() => { S.ships = 'off'; });
  if (S.on.has('sat')) startSats(); if (S.on.has('parked')) loadLastSeen().then(soon);
  const more = async () => { await Promise.all([loadBases().then(loadExtra), loadPrep(), loadStraits(), loadGround().catch(() => {}), loadRadar(S.on.has('radar')), live.then(loadCoverage)]); if (S.on.has('troops')) { await loadTroops(); finish(); } if (S.on.has('base')) await loadSites(); if (S.on.has('army')) await loadArmies(); };
  await more(); await dressed; S.full = true; soon(); M.settled?.(); // one redraw for the models and the rest together, because each one holds a slow phone up
  if (!phone.matches || location.hash.length > 1) lookCloser().then(soon);
  // The recording is published every few minutes at no fixed moment, so look often; an unchanged file costs almost nothing.
  const look = async () => { if (document.hidden) return; const had = db.live?.generated; await Promise.all([loadLive(S.on.has('signal')), isNow() && loadBetween()]); if (db.live?.generated === had) return status(); await loadCoverage(); if (isNow()) soon(); };
  look(); setInterval(look, 2e4);
  setInterval(async () => { if (document.hidden) return; await loadNews(); if (isNow()) soon(); }, 6e4); setInterval(tick, 1000);
  const again = async () => { if (document.hidden) return; await loadStatic(); await more(); if (closer) await loadLikely(); soon(); };
  startAir({wanted: () => !document.hidden && isNow() && S.on.has('aircraft') && navigator.onLine !== false, focus: known => { if (S.sel && known.has(S.sel)) return 2; const b = M?.map.getBounds(); return S.moving.some(x => known.has(x.id) && (!b || b.contains([x.lon, x.lat]))) ? 1 : 0; }, onAir: l => { setAir(l); if (S.path && l.some(x => x.id === S.sel)) { const s = l.find(x => x.id === S.sel); S.path = [...S.path, {t: s.seen, lat: s.lat, lon: s.lon}]; } if (isNow()) soon(); }});
  setInterval(again, 15 * 6e4); addEventListener('online', async () => { await loadLive(S.on.has('signal')); await again(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  keepCurrent({busy: () => !isNow() || T.playing || !!S.sel || !!S.list || !!S.q || !!document.querySelector('dialog[open]') || phone.matches && panel.classList.contains('open')});
}
for (const b of $('tabs').children) b.addEventListener('click', () => { const again = phone.matches && panel.classList.contains('open') && S.tab === b.dataset.tab && !S.sel && !S.list && !S.q && !S.page; close(); S.list = null; S.page = null; S.q = $('q').value = ''; S.tab = b.dataset.tab; S.fromTab = true; peek(S.strip = false); openPanel(!again); render(); panel.scrollTop = 0; });
$('q').addEventListener('input', e => { S.q = e.target.value.trim(); close(); S.list = null; S.page = null; peek(S.strip = false); openPanel(!!S.q); render(); });
$('q').addEventListener('focus', () => { if (S.q && !panel.classList.contains('open')) { openPanel(true); render(); } });
$('shut').onclick = shutSheet;
// Drag the top of the sheet: up for the full list, down to shrink it, down again to close.
{ let y0 = null, held = false, moved = 0;
  // The strip is small, so all of it can be dragged. The finger is only taken over once it moves, or a plain tap would be lost.
  panel.addEventListener('pointerdown', e => { if (!phone.matches || e.target.closest('#shut') || !(S.peek || e.target.closest('#grip'))) return; y0 = e.clientY; held = false; });
  panel.addEventListener('pointermove', e => { if (y0 == null) return; const d = e.clientY - y0; if (!held && Math.abs(d) < 8) return; if (!held) { held = true; panel.setPointerCapture(e.pointerId); } panel.style.transition = 'none'; panel.style.transform = `translateY(${Math.max(0, d)}px)`; });
  const end = e => { if (y0 == null) return; const d = e.clientY - y0; y0 = null; panel.style.transition = panel.style.transform = ''; if (e.type === 'pointercancel' || !held) return; moved = e.timeStamp;
    if (d < -30) { S.peek ? more() : panel.classList.add('tall'); } else if (d > 60 || (S.peek && d > 30)) { if (S.peek) shutSheet(); else if (panel.classList.contains('tall')) panel.classList.remove('tall'); else if (S.sel || S.list) { peek(true); render(); syncBack(); } else shutSheet(); } };
  panel.addEventListener('pointerup', end); panel.addEventListener('pointercancel', end);
  panel.addEventListener('click', e => { if (e.timeStamp - moved < 80) { e.stopPropagation(); e.preventDefault(); } }, true); }
$('zin').onclick = () => M.map.zoomIn?.(); $('zout').onclick = () => M.map.zoomOut?.();
function flat(on) { S.flat = on; $('flat').textContent = on ? 'Globe' : 'Flat'; M.flat(on); }
$('flat').onclick = () => flat(!S.flat);
for (const q of [phone, wide]) q.addEventListener('change', () => { render(); M?.settle(); });
addEventListener('keydown', e => { if (e.key === '/' && !/INPUT/.test(document.activeElement.tagName)) { e.preventDefault(); $('q').focus(); } if (e.key === 'Escape') { if (S.sel) close(); else if (S.list) S.list = null; else if (S.q) S.q = $('q').value = ''; else if (S.page) S.page = null; else openPanel(false); render(); } });
globalThis.tracker = {db, state: S, get M() { return M; }, get map() { return M?.map; }, tap: id => pick(id)};
main();
