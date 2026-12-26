import {el, link, agoDays, agoMin, fmtDay, fmtBoth, dayMs, country, nation, DAY} from './util.js';
import {db, loadStatic, loadLive, loadLastSeen, liveStatus, movingAt, assetsAt, fixAt, search, setShips, pathOf} from './data.js';
import {createMap} from './map.js';
import {createTimeline} from './timeline.js';
import {iconPath, COLOR} from './icons.js';
import {createReports} from './social.js';

const $ = id => document.getElementById(id), body = $('body'), panel = $('panel'), phone = matchMedia('(max-width:760px)');
const LAYERS = [
  ['carrier', 'Aircraft carriers', 'carrier', 'Dated reports', true], ['ship', 'Other ships', 'surface', 'Dated reports and live signals', true],
  ['sub', 'Submarines', 'sub', 'Last public sighting only', true], ['aircraft', 'Aircraft', 'aircraft', 'Recorded signals', true],
  ['zones', 'Conflicts and buildups', null, 'Fighting, tension, assessments', true], ['event', 'Events', 'event', 'The week before the time shown', true],
  ['social', 'Social media reports', 'report', 'Unverified posts, past day', true],
  ['signal', 'Signals lost and returned', 'event', 'Unexplained ones, past day', false],
  ['unit', 'Air and ground units', 'ground', 'Dated reports', false], ['parked', 'Aircraft last seen', 'aircraft', 'Not heard now, past 14 days', false],
  ['base', 'Bases', 'base', 'Worldwide', false], ['sat', 'Military satellites', 'sat', 'Calculated from published orbits', false],
];
const saved = (() => { try { return JSON.parse(localStorage.getItem('mt-view')) || {}; } catch { return {}; } })();
// A layer added since someone's last visit starts at its own default, not off.
const KNOWN = saved.known || ['carrier', 'ship', 'sub', 'aircraft', 'zones', 'event', 'signal', 'unit', 'parked', 'base', 'sat'];
const S = {social: [], on: new Set(saved.on ? [...saved.on, ...LAYERS.filter(l => l[4] && !KNOWN.includes(l[0])).map(l => l[0])] : LAYERS.filter(l => l[4]).map(l => l[0])), nat: new Set(saved.nat || ['us', 'cn', 'ru', 'other']), tab: 'layers', sel: null, list: null, q: '', shown: {}, moving: [], sats: [], ships: 'connecting', ready: false};
const remember = () => { try { localStorage.setItem('mt-view', JSON.stringify({on: [...S.on], nat: [...S.nat], known: LAYERS.map(l => l[0])})); } catch {} };
const NAT = {us: 'United States', cn: 'China', ru: 'Russia', other: 'Everyone else'};
let M, T, post = null; // post: the open social report, kept so that a refresh doesn't reload its posts
const reports = createReports(() => { clearTimeout(reports.wait); reports.wait = setTimeout(drawReports, 1500); });
const now = () => T?.time ?? Date.now(), isNow = () => !T?.time;

function glyph(kind, tone, open) {
  const s = el('svg', {viewBox: '-22 -22 44 44', 'aria-hidden': 'true'});
  s.append(el('path', {svg: true, d: iconPath(kind), fill: open ? 'none' : COLOR[tone], stroke: COLOR[tone], 'stroke-width': open ? 2.4 : 1, 'stroke-linejoin': 'round'})); return s;
}
function zoneGlyph(kind) {
  const s = el('svg', {viewBox: '-22 -22 44 44', 'aria-hidden': 'true'});
  s.append(el('circle', {svg: true, r: 15, fill: kind === 'fight' ? COLOR.fight : 'none', 'fill-opacity': 0.35, stroke: kind === 'fight' ? COLOR.fight : kind === 'tension' ? COLOR.tension : COLOR.ink, 'stroke-width': 3, 'stroke-dasharray': kind === 'fight' ? null : kind === 'tension' ? '7 5' : '0.1 6', 'stroke-linecap': kind === 'dots' ? 'round' : 'butt'})); return s;
}
const mark = x => x.isSocial ? glyph('report', 'ink', true) : x.isConflict ? zoneGlyph(fighting(x) ? 'fight' : 'tension') : x.isBuildup ? zoneGlyph('dots') : x.isSat ? glyph('sat', 'ink', true) : x.isBase ? glyph('base', nation(x.operator)) : x.isEvent ? glyph('event', x.cls === 'fight' ? 'fight' : x.cls === 'signal' ? 'tension' : 'ink', x.precision === 'area' || x.quiet) : glyph(x.live && x.layer !== 'ship' ? 'aircraft' : x.kind, nation(x.country), x.lastSeen || (!x.live && x.fix?.precision === 'area'));
const fighting = c => ['war', 'active'].includes(c.status);
const STATE = {war: 'War', active: 'Active fighting', ceasefire: 'Ceasefire', tension: 'Tension, no fighting'};
const STATUS = {deployed: 'Deployed', underway: 'At sea', port: 'In port', maintenance: 'In maintenance', transit: 'In transit'};

// On a phone the panel is a sheet over the map, and the phone's Back button steps out of it: detail, then list, then map.
const hasList = () => !!(S.q || S.list || S.fromTab);
function openPanel(on) {
  if (!phone.matches) return;
  panel.classList.toggle('open', on); if (!on) panel.classList.remove('tall');
  syncBack();
}
// Stepping back in history finishes later, so wait for it and then match the history to what is on screen by that time.
let stepping = false;
function syncBack() {
  if (stepping) return;
  const want = !panel.classList.contains('open') ? 0 : S.sel && hasList() ? 2 : 1, have = history.state?.sheet || 0;
  for (let i = have + 1; i <= want; i++) history.pushState({sheet: i}, '');
  if (want < have) { stepping = true; history.go(want - have); }
}
function shutSheet() { close(); S.list = null; openPanel(false); render(); }
addEventListener('popstate', e => {
  if (stepping) { stepping = false; syncBack(); return; }
  if (!phone.matches || !panel.classList.contains('open')) return;
  const at = e.state?.sheet || 0;
  if (!at) shutSheet(); else if (at === 1 && S.sel && hasList()) { close(); render(); }
});
function pad() { return phone.matches ? {top: 60, bottom: panel.classList.contains('open') ? Math.max(0, $('timeline').getBoundingClientRect().bottom - $('timeline').offsetHeight - innerHeight + $('tabs').offsetHeight + panel.offsetHeight) : 0, left: 0, right: 0} : {top: 0, bottom: 0, left: 0, right: 0}; }
function find(id) {
  const m = S.moving.find(x => x.id === id) || S.sats.find(x => x.id === id) || db.lastSeen.find(x => x.id === id) || S.social.find(x => x.id === id) || (post?.x.id === id ? post.x : null); if (m) return m;
  const x = db.byId.get(id); if (!x) return null;
  if (x.fixes) { const fix = fixAt(x, now()); return fix ? {...x, fix, lat: fix.lat, lon: fix.lon} : {...x, fix: null, lat: NaN, lon: NaN}; }
  return x;
}
async function pick(id, fly) {
  const x = find(id); if (!x) return; S.sel = id; openPanel(true); render(); panel.scrollTop = 0;
  try { history.replaceState(history.state, '', x.isSat || x.live || x.isSocial ? '#' : '#' + encodeURIComponent(id)); } catch {}
  drawSelection(x); if (fly && Number.isFinite(x.lat)) M.fly(x, pad());
  if (x.live && !x.direct && !x.lastSeen) { const p = await pathOf(x.id, now()); if (S.sel === id && p.length > 1) M.select(x, p); }
}
function drawSelection(x) { M.select(x, x?.fixes && x.fix ? x.fixes.slice(0, x.fix.index + 1) : null); }
function close() { S.sel = null; M?.select(null); try { history.replaceState(history.state, '', location.pathname + location.search); } catch {} }

const sub = x => x.isSocial ? `Unverified. ${x.authors === 1 ? '1 account' : `${x.authors} accounts`}, posted ${agoMin(Math.min(Date.parse(x.lastSeen), now()), now())}` : x.isSat ? 'Satellite' : x.isConflict ? STATE[x.status] || x.status : x.isBuildup ? 'Assessment' : x.isBase ? `Base, ${country(x.country)}` : x.isEvent ? `${x.hasTime ? fmtBoth(x.t) : fmtDay(x.t)}${x.place ? ', ' + x.place : ''}` : x.lastSeen ? `${x.type || 'Aircraft'}, last seen ${agoMin(x.seen, Date.now())}` : x.live ? `${x.type || 'Aircraft'}, ${country(x.country)}, heard ${agoMin(x.seen, now())}` : x.fix ? `${x.fix.place}, ${agoDays(x.fix.age)}` : `${x.place}, not reported yet at this time`;
const row = x => el('button', {class: 'row', type: 'button', onclick: () => pick(x.id, true)}, mark(x), el('span', {}, el('b', {text: x.title || x.name}), el('small', {text: sub(x)})));
const many = (list, max = 60) => { const box = el('div', {}); const add = n => { box.append(...list.slice(box.childElementCount, n).map(row)); if (list.length > n) { const b = el('button', {class: 'btn', type: 'button', text: `Show ${Math.min(max, list.length - n)} more`, onclick: () => { b.remove(); add(n + max); }}); box.append(b); } }; add(max); return box; };
const dl = pairs => el('dl', {}, pairs.filter(p => p[1] != null && p[1] !== '').flatMap(([k, v]) => [el('dt', {text: k}), el('dd', {}, v instanceof Node ? v : String(v))]));
const source = x => el('p', {class: 'small'}, 'Source: ', link(x.url, x.source || 'link'));

function viewAsset(x) {
  const f = x.fix; if (!f) return [el('h2', {text: x.name}), el('p', {class: 'dim', text: 'Nothing had been reported about this yet at the time shown. Drag the timeline forward.'})];
  const certain = x.widened ? `Shown on purpose as a wide area, because the map doesn't pinpoint troops on the ground.` : x.regionOnly && f.latest ? 'Reports give only "the region". The marker is a stand-in for the whole circle, not a position.' : f.precision === 'area' ? `Only the area was reported. It could be anywhere within about ${f.radiusKm || 300} km.` : f.precision === 'reported' ? `Placed from a described position, good to about ${f.radiusKm || 50} km.` : x.kind === 'sub' ? '' : 'Reported at this port or base.';
  return [
    el('h2', {text: x.name}), el('p', {class: 'dim', text: [x.hull, x.type, country(x.country)].filter(Boolean).join(', ')}),
    el('div', {class: 'fresh'}, el('b', {text: f.place}), el('span', {text: `${x.kind === 'sub' ? 'Last public sighting' : 'Reported'} ${fmtDay(dayMs(f.date))}, ${agoDays(f.age)}. `}), el('span', {class: 'dim', text: certain}),
      x.kind === 'sub' ? el('p', {class: 'dim', text: 'Submarines on patrol are not public. Where it has been since is unknown.'}) : null),
    !Number.isFinite(x.lat) ? el('p', {class: 'dim', text: 'No place was given that could be put on the map.'}) : null, f.latest ? el('p', {text: x.note}) : el('p', {class: 'dim', text: 'An earlier report. Go back to now for the latest.'}),
    dl([['Status', f.latest ? STATUS[x.status] || x.status : null], ['Group', x.group]]), source(f.latest ? x : {url: f.url, source: 'report for this position'}),
    x.fixes.length > 1 ? el('h3', {text: 'Reported movements'}) : null,
    x.fixes.length > 1 ? el('p', {class: 'small dim', text: 'The dashed line joins reports. It is not the route taken.'}) : null,
    x.fixes.length > 1 ? el('ul', {class: 'past-list'}, [...x.fixes].reverse().map(p => el('li', {}, link(p.url, p.place), el('div', {class: 'small dim', text: fmtDay(dayMs(p.date))})))) : null];
}
function viewLive(x) {
  const air = x.layer !== 'ship';
  return [el('h2', {text: x.name}), el('p', {class: 'dim', text: [x.type || (air ? 'Aircraft type not known' : ''), x.op, country(x.country)].filter(Boolean).join(', ')}),
    el('div', {class: 'fresh'}, el('b', {text: `${x.lastSeen ? 'Last seen' : 'Heard'} ${agoMin(x.seen, x.lastSeen ? Date.now() : now())}`}), el('span', {class: 'dim', text: x.lastSeen ? `${x.why || 'No signal since.'} It may have left without being heard.` : 'This is the position it broadcast.'})),
    dl([['Time', fmtBoth(x.seen)], ['Altitude', air && x.alt != null ? `${Math.round(x.alt).toLocaleString('en')} ft` : null], ['Speed', x.kt != null ? `${Math.round(x.kt)} knots` : null], ['Heading', x.hdg != null ? `${Math.round(x.hdg)}°` : null], ['Registration', x.reg], ['Length', x.lengthM ? `${x.lengthM} m` : null], ['Shown because', x.basis]]),
    el('p', {class: 'small'}, 'Source: ', air ? link('https://www.adsb.lol/', 'adsb.lol') : link('https://openwaters.io/ais/', 'Open Waters AIS')),
    x.direct ? el('p', {class: 'small dim', text: 'Ship signals can be wrong or faked, and a ship picks its own type.'}) : null];
}
function odds(a) {
  const r = a.range;
  return [el('h3', {text: a.title}), a.question ? el('p', {class: 'small dim', text: `Counts as force: ${a.question}. Within ${a.windowDays} days, by ${fmtDay(dayMs(a.windowEnds))}.`}) : null,
    el('div', {class: 'odds'}, a.outcomes.flatMap(o => { const mine = r?.outcome === o.id && r; return [el('div', {}, el('span', {text: o.label}), el('b', {text: `${Math.round(o.p * 100)}%${mine ? ` (${Math.round(r.low * 100)} to ${Math.round(r.high * 100)}%)` : ''}`})), el('span', {class: 'bar'}, el('u', {style: `width:${+o.p * 100}%`}), mine ? el('s', {style: `left:${r.low * 100}%;width:${(r.high - r.low) * 100}%`}) : null)]; })),
    el('p', {class: 'warn small', text: a.tested ? a.testedNote : 'Untested estimate. The method has not been checked against past cases.'}),
    el('h3', {text: 'What it rests on'}), el('ul', {class: 'past-list'}, (a.because || []).map(b => el('li', {}, el('div', {text: b.text}), el('div', {class: 'small dim'}, link(b.url, b.source), b.date ? `, ${fmtDay(dayMs(b.date))}` : '')))),
    a.history?.length ? el('h3', {text: 'How the estimate changed'}) : null,
    a.history?.length ? el('ul', {class: 'past-list'}, [...a.history].reverse().map(h => el('li', {}, el('b', {text: `${fmtDay(Date.parse(h.at))}: ${Object.entries(h.p).map(([k, v]) => `${a.outcomes.find(o => o.id === k)?.label || k} ${Math.round(v * 100)}%`)[0]}`}), el('div', {class: 'small dim', text: h.why})))) : null];
}
function viewBuildup(b) {
  return [el('h2', {text: b.title}), el('p', {class: 'dim', text: `Assessment, not a confirmed event. Confidence: ${b.confidence}. As of ${fmtDay(dayMs(String(b.asOf).slice(0, 10)))}.`}), el('p', {style: 'margin-top:12px', text: b.reading}),
    ...db.assessments.filter(a => a.buildupId === b.id).flatMap(odds),
    el('h3', {text: 'Signs seen'}), el('ul', {class: 'past-list'}, (b.signals || []).map(s => el('li', {}, el('b', {text: s.supports ? s.label : `${s.label}: points the other way`}), el('div', {text: s.observed}), s.baseline ? el('div', {class: 'small dim', text: `Normal: ${s.baseline}`}) : null, el('div', {class: 'small dim'}, link(s.url, s.source))))),
    b.alternatives?.length ? el('h3', {text: 'Other explanations'}) : null, el('ul', {class: 'past-list'}, (b.alternatives || []).map(t => el('li', {text: typeof t === 'string' ? t : t.text}))),
    b.notFound?.length ? el('h3', {text: 'Looked for, not confirmed'}) : null, el('ul', {class: 'past-list'}, (b.notFound || []).map(t => el('li', {text: typeof t === 'string' ? t : t.text})))];
}
function viewConflict(c) {
  const ev = db.allEvents.filter(e => e.conflictId === c.id && e.t <= now() + DAY / 2);
  return [el('h2', {text: c.name}), el('p', {}, el('span', {class: 'state ' + (fighting(c) ? 'f' : 't'), text: STATE[c.status] || c.status})), el('p', {style: 'margin-top:12px', text: c.summary}),
    dl([['Between', (c.parties || []).join(', ')], ['Last reviewed', c.reviewed || c.asOf ? fmtDay(dayMs(c.reviewed || c.asOf)) : 'Not reviewed'], ['Confidence', c.confidence]]),
    c.quiet ? el('p', {class: 'warn small', text: 'No recent reports collected. That does not mean it is quiet.'}) : null,
    c.latest?.text ? el('p', {class: 'small'}, `Newest collected report, not reviewed: ${c.latest.text} `, link(c.latest.url, c.latest.source || 'source')) : null,
    el('p', {class: 'small dim', text: 'Circles show where fighting or tension is reported. They are not front lines.'}), source(c),
    ...db.assessments.filter(a => a.conflictId === c.id && !a.buildupId).flatMap(odds),
    ev.length ? el('h3', {text: 'Events'}) : null, ev.length ? many(ev, 20) : null];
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
const viewBase = b => [el('h2', {text: b.name}), el('p', {class: 'dim', text: `${{naval: 'Naval base', air: 'Air base', army: 'Army base', space: 'Space base', joint: 'Joint base'}[b.type] || 'Base'} in ${country(b.country)}, run by ${country(b.operator)}`}), el('p', {style: 'margin:12px 0', text: b.note}), b.boats ? el('p', {style: 'margin:12px 0', text: `Submarines: ${b.boats}`}) : null, source(b)];
const viewSat = s => [el('h2', {text: s.name}), el('p', {class: 'dim', text: 'Military satellite'}), el('div', {class: 'fresh'}, el('b', {text: `${Math.round(s.alt).toLocaleString('en')} km up`}), el('span', {class: 'dim', text: `Calculated from its published orbit of ${fmtBoth(s.epoch)}.`})), el('p', {class: 'small'}, 'Source: ', link('https://celestrak.org/', 'CelesTrak'))];

const inWeek = () => { const t = now(); return db.allEvents.filter(e => e.t <= t + DAY / 2 && e.t > t - (e.signal ? 1 : 7) * DAY); };
function viewLayers() {
  const count = {carrier: S.shown.carrier, ship: S.shown.ship, sub: S.shown.sub, aircraft: isNow() && !liveStatus(Date.now()).t ? null : S.shown.aircraft, unit: S.shown.unit, event: S.shown.event, signal: S.shown.signal, social: S.social.length, base: db.bases.length, zones: db.conflicts.length + db.buildups.length, parked: db.lastSeen.length || null, sat: S.sats.length || null};
  const live = liveStatus(Date.now());
  const note = id => id === 'social' && S.on.has(id) ? (isNow() ? reports.note : 'Unverified posts from the day before this time') : id === 'aircraft' ? !isNow() ? 'Recorded signals at this time' : !live.t ? 'Live feed not available' : `${live.placed} of ${live.heard} heard share a position` : id === 'ship' && S.ships === 'off' ? 'Dated reports. Live signals are down' : LAYERS.find(l => l[0] === id)[3];
  return [el('h2', {class: 'sr', text: 'Layers'}),
    ...LAYERS.map(([id, name, icon]) => el('button', {class: 'layer', type: 'button', role: 'switch', 'aria-checked': String(S.on.has(id)), onclick: () => toggle(id)}, id === 'zones' ? zoneGlyph('fight') : glyph(icon, id === 'signal' ? 'tension' : 'ink', id === 'parked' || id === 'social'), el('span', {}, el('b', {text: count[id] != null && S.on.has(id) ? `${name}, ${count[id].toLocaleString('en')}` : name}), el('small', {text: note(id)})), el('i'))),
    el('h3', {text: 'Whose forces'}), el('div', {class: 'chips'}, Object.entries(NAT).map(([k, n]) => el('button', {type: 'button', 'aria-pressed': String(S.nat.has(k)), onclick: () => { S.nat.has(k) ? S.nat.delete(k) : S.nat.add(k); if (!S.nat.size) S.nat = new Set(Object.keys(NAT)); remember(); refresh(); }}, el('span', {class: 'dot', style: `background:var(--${k})`}), n))),
    el('h3', {text: 'Reading the map'}), el('div', {class: 'key'},
      glyph('surface', 'us'), 'Filled: at a known port or position', glyph('surface', 'us', true), 'Outline: only the region is known, or several together', el('span', {style: 'opacity:.45;display:grid'}, glyph('surface', 'us')), 'Faded: an older report',
      glyph('report', 'ink', true), 'Unverified social media posts, somewhere in the striped area', zoneGlyph('fight'), 'Fighting', zoneGlyph('tension'), 'Tension or ceasefire', zoneGlyph('dots'), 'Assessment of a buildup'),
    el('h3', {text: 'About'}), el('p', {class: 'small dim', text: 'Everything here comes from public sources. Most ships are known only from dated reports, so check the age on each one. Missing from the map does not mean missing from the sea.'}),
    db.newer.size ? el('p', {class: 'warn small', text: 'Some data is in a newer format than this page. Reload to update.'}) : null,
    db.missing.size ? el('p', {class: 'small dim', text: `Not available right now: ${[...db.missing].filter(m => !/\//.test(m)).join(', ') || 'some recorded hours'}.`}) : null,
    el('p', {class: 'small'}, link('https://github.com/Stinkychz/military-tracker', 'Open source on GitHub'))];
}
function viewReports() {
  const none = !isNow() && reports.since && now() < Date.parse(reports.since) ? `Social media reports were first recorded on ${fmtDay(Date.parse(reports.since))}.` : 'No reports in the day before this time. That does not mean nothing happened.';
  return [el('h3', {style: 'margin-top:0', text: 'Social media reports, unverified'}), S.social.length ? many(S.social, 5) : el('p', {class: 'dim', text: none}),
    el('p', {class: 'small', style: 'margin-top:12px'}, link('https://github.com/Stinkychz/military-tracker/issues/new?template=report.yml', 'Send in a post from X'), ' (needs a GitHub account)')];
}
function viewEvents() {
  const list = db.allEvents.filter(e => e.t <= now() + DAY / 2 && !e.quiet && (!e.signal || S.on.has('signal'))), out = [el('h2', {class: 'sr', text: 'Events'}), ...(S.on.has('social') ? viewReports() : [])];
  if (!list.length) return [...out, el('p', {class: 'dim', text: 'No events recorded up to this time.'}), el('button', {class: 'btn', type: 'button', text: 'Back to now', onclick: () => T.set(null)})];
  const max = 80; let day = '';
  for (const e of list.slice(0, max)) { if (e.day !== day) { day = e.day; out.push(el('h3', {text: fmtDay(dayMs(day))})); } out.push(row(e)); }
  if (list.length > max) out.push(el('p', {class: 'small dim', text: 'Drag the timeline back for earlier events.'})); return out;
}
function viewSituations() {
  const order = {war: 0, active: 1, tension: 2, ceasefire: 3}, c = [...db.conflicts].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9)).map(x => db.byId.get(x.id));
  const part = (t, l) => l.length ? [el('h3', {text: t}), ...l.map(row)] : [];
  if (!c.length && !db.buildups.length) return [el('p', {class: 'dim', text: 'Conflict data is not available right now. It will appear when the file loads again.'})];
  return [el('h2', {class: 'sr', text: 'Situations'}), !isNow() ? el('p', {class: 'warn small', text: 'These show today’s state, not the time on the timeline.'}) : null, ...part('Buildups to watch', db.buildups.map(b => db.byId.get(b.id))), ...part('Fighting now', c.filter(fighting)), ...part('Tension', c.filter(x => x.status === 'tension')), ...part('Ceasefire', c.filter(x => x.status === 'ceasefire'))];
}
function render() {
  if (!S.ready) return;
  const focus = document.activeElement, idx = body.contains(focus) ? [...body.querySelectorAll('button')].indexOf(focus) : -1, wasSel = !!S.sel;
  let out;
  const x = S.sel && find(S.sel);
  if (x?.isSocial && post?.x.id === x.id && post.box.isConnected) { if (JSON.stringify(x) !== JSON.stringify(post.x)) { post.x = x; post.view.update(x); } return; }
  post?.view.close(); post = null;
  if (x?.isSocial) { const box = el('div'); post = {x, box, view: reports.show(box, x)}; }
  if (x) out = [el('button', {class: 'back', type: 'button', text: '‹ Back', onclick: () => { close(); openPanel(hasList()); render(); }}), ...(x.isSocial ? [post.box] : x.isSat ? viewSat(x) : x.isConflict ? viewConflict(x) : x.isBuildup ? viewBuildup(x) : x.isEvent ? viewEvent(x) : x.isBase ? viewBase(x) : x.live ? viewLive(x) : viewAsset(x))];
  else if (S.q) { const r = search(S.q, [...S.moving, ...S.social]).map(y => find(y.id) || y); out = [el('h2', {text: r.length ? `${r.length} found` : 'Nothing found'}), r.length ? many(r) : el('p', {class: 'dim', text: `Nothing matches "${S.q}". Try a ship name, hull number, base or place.`})]; }
  else if (S.list) out = [el('button', {class: 'back', type: 'button', text: '‹ Back', onclick: () => { S.list = null; openPanel(false); render(); }}), el('h2', {text: `${S.list.length} here`}), many(S.list.map(find).filter(Boolean))];
  else out = ({layers: viewLayers, events: viewEvents, situations: viewSituations})[S.tab]();
  body.replaceChildren(...out.flat().filter(n => n != null && n !== false));
  for (const b of $('tabs').children) b.setAttribute('aria-current', String(b.dataset.tab === S.tab && !S.q && (!phone.matches || panel.classList.contains('open'))));
  if (idx >= 0) (body.querySelectorAll('button')[wasSel ? 0 : idx] || body).focus({preventScroll: true});
}
function toggle(id) { S.on.has(id) ? S.on.delete(id) : S.on.add(id); remember(); if (id === 'social') reports.set(S.on.has(id)).then(drawReports); if (id === 'signal') (S.on.has('signal') ? loadLive(true) : Promise.resolve()).then(() => { refresh(); T.draw(); }); if (id === 'sat' && S.on.has('sat')) startSats(); if (id === 'parked' && S.on.has('parked') && !db.lastSeen.length) loadLastSeen().then(() => refresh()); refresh(); }

async function drawReports() {
  if (!S.ready) return;
  const t = now(), list = S.on.has('social') ? await reports.at(t, isNow()) : []; if (t !== now() && !isNow()) return;
  S.social = list; M.social(list); if (!T.playing) render();
}
let turn = 0;
async function refresh() {
  if (!S.ready) return;
  const t = now(), mine = ++turn, moving = await movingAt(t, isNow()); if (mine !== turn) return;
  S.moving = moving; const refs = new Set(moving.map(m => m.ref).filter(Boolean)), ok = x => S.nat.has(nation(x.isBase ? x.operator : x.country));
  const g = {carrier: [], ship: [], sub: [], unit: []}; for (const a of assetsAt(t)) if (ok(a) && !refs.has(a.id)) g[a.layer].push(a);
  g.ship.push(...moving.filter(m => m.layer === 'ship' && ok(m))); g.aircraft = moving.filter(m => m.layer === 'aircraft' && ok(m));
  const liveIds = new Set(moving.map(m => m.id)); g.parked = isNow() ? db.lastSeen.filter(m => !liveIds.has(m.id) && ok(m)) : [];
  const ev = inWeek().filter(e => !e.quiet && Number.isFinite(e.lat)); g.event = ev.filter(e => !e.signal); g.signal = ev.filter(e => e.signal); g.base = db.bases.filter(ok);
  for (const k in g) { S.shown[k] = g[k].length; M.set(k, S.on.has(k) ? g[k] : []); }
  const z = S.on.has('zones') && Date.now() - t < 7 * DAY; M.zones(z ? db.conflicts : []); M.buildups(z ? db.buildups : []); M.night(t); M.show('sat', S.on.has('sat') && isNow());
  if (S.sel) { const x = find(S.sel); if (x && !x.live) drawSelection(x); }
  if (S.on.has('social')) S.social = await reports.at(t, isNow()); if (mine !== turn) return; M.social(S.on.has('social') ? S.social : []);
  if (!T.playing) render(); status(); credit();
}
function status() {
  const s = liveStatus(Date.now()), n = $('live');
  n.textContent = !isNow() ? 'Looking back in time' : !S.tried ? 'Loading aircraft' : !s.t ? 'Live aircraft not available, reports still shown' : `Aircraft updated ${agoMin(s.t, Date.now())}${S.ships === 'live' ? ', ships live' : ''}`;
}
function credit() {
  const c = [['https://www.adsb.lol/', 'adsb.lol (ODbL)']]; if (S.on.has('ship')) c.push(...(S.credits || []).map(x => [x.url, x.text])); if (M?.map.getZoom() >= 5) c.push(['https://www.openstreetmap.org/copyright', '© OpenStreetMap'], ['https://openfreemap.org', 'OpenFreeMap']);
  if (S.on.has('sat')) c.push(['https://celestrak.org/', 'CelesTrak']); if (S.on.has('social')) c.push(['https://bsky.app/', 'Bluesky'], ['https://www.geonames.org/', 'GeoNames (CC BY)']); const key = c.map(x => x[1]).join(); if (credit.key === key) return; credit.key = key;
  const open = $('credit').classList.contains('open');
  $('credit').replaceChildren(el('button', {type: 'button', 'aria-expanded': String(open), text: 'Data sources', onclick: e => e.currentTarget.setAttribute('aria-expanded', String($('credit').classList.toggle('open')))}), el('span', {}, ...c.flatMap(([u, t], i) => [i ? ', ' : 'Data: ', link(u, t.replace(/^Data: /, ''))])));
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

async function main() {
  body.replaceChildren(...Array.from({length: 8}, () => el('div', {class: 'skel'})));
  history.replaceState(null, '', location.href);
  // Reports come first and are drawn at once. Live aircraft join when they arrive.
  const dated = loadStatic().catch(() => {}), live = loadLive(S.on.has('signal')).catch(() => {}).then(() => { S.tried = true; });
  try {
    M = await createMap($('map'), {onPick: id => { S.fromTab = false; pick(id); }, onList: ids => { close(); S.q = $('q').value = ''; S.list = ids; openPanel(true); render(); panel.scrollTop = 0; }, onZoneless: () => { if (S.sel || S.list) { close(); S.list = null; render(); } openPanel(false); render(); }});
  } catch (e) { console.error(e); say('This browser could not start the map (WebGL is needed). The lists still work.'); M = {map: {getZoom: () => 0}, set() {}, sats() {}, zones() {}, buildups() {}, social() {}, night() {}, select() {}, fly() {}, show() {}, flat() {}}; clearTimeout(say.t); }
  T = createTimeline($('timeline'), {events: () => (db.allEvents || []).filter(e => !e.signal || S.on.has('signal')), coverage: () => db.coverage, onEvent: id => { S.fromTab = false; pick(id, true); }, onTime: () => { if (main.wait) return; main.wait = setTimeout(() => { main.wait = 0; refresh(); }, 90); }});
  await dated; S.ready = true;
  try { await refresh(); } catch (e) { console.error(e); say('Part of the map could not be drawn. The lists still work.'); render(); }
  T.draw();
  live.then(() => { refresh(); T.draw(); db.coverageReady?.then(() => T.draw()); });
  const id = decodeURIComponent(location.hash.slice(1)); if (id && db.byId.has(id)) pick(id, true);
  if (S.on.has('social')) reports.set(true).then(drawReports);
  if (S.on.has('sat')) startSats(); if (S.on.has('parked')) loadLastSeen().then(refresh);
  import('../ships/live-ships.mjs').then(m => { S.credits = m.CREDITS; m.start({onShips: l => { setShips(l, Date.now()); if (isNow()) { clearTimeout(main.s); main.s = setTimeout(refresh, 400); } }, onStatus: s => { S.ships = s; status(); }}); }).catch(() => { S.ships = 'off'; });
  setInterval(async () => { if (document.hidden) return; await loadLive(S.on.has('signal')); if (isNow()) refresh(); T.draw(); }, 6e4);
  setInterval(async () => { if (!document.hidden) { await loadStatic(); refresh(); } }, 15 * 6e4);
}
for (const b of $('tabs').children) b.addEventListener('click', () => { const again = phone.matches && panel.classList.contains('open') && S.tab === b.dataset.tab && !S.sel && !S.list && !S.q; close(); S.list = null; S.q = $('q').value = ''; S.tab = b.dataset.tab; S.fromTab = true; openPanel(!again); render(); panel.scrollTop = 0; });
$('q').addEventListener('input', e => { S.q = e.target.value.trim(); close(); S.list = null; openPanel(!!S.q); render(); });
$('q').addEventListener('focus', () => { if (S.q && !panel.classList.contains('open')) { openPanel(true); render(); } });
$('shut').onclick = shutSheet;
// Drag the top of the sheet: up for the full list, down to shrink it, down again to close.
{ const grip = $('grip'); let y0 = null;
  grip.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; y0 = e.clientY; grip.setPointerCapture(e.pointerId); });
  grip.addEventListener('pointermove', e => { if (y0 != null) { panel.style.transition = 'none'; panel.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; } });
  const end = e => { if (y0 == null) return; const d = e.clientY - y0; y0 = null; panel.style.transition = panel.style.transform = ''; if (e.type === 'pointercancel') return; if (d < -30) panel.classList.add('tall'); else if (d > 60) panel.classList.contains('tall') ? panel.classList.remove('tall') : shutSheet(); };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end); }
$('zin').onclick = () => M.map.zoomIn?.(); $('zout').onclick = () => M.map.zoomOut?.();
$('flat').onclick = e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); M.flat(on); };
addEventListener('keydown', e => { if (e.key === '/' && !/INPUT/.test(document.activeElement.tagName)) { e.preventDefault(); $('q').focus(); } if (e.key === 'Escape') { if (S.sel) close(); else if (S.list) S.list = null; else if (S.q) S.q = $('q').value = ''; else openPanel(false); render(); } });
globalThis.tracker = {db, state: S};
main();
