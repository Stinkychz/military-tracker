#!/usr/bin/env node
// Fills the live parts of every written analysis: counts, warning signs, and whether the text has gone stale.
// The judgment is written by hand and dated; this only adds what fixed rules can read. No person or AI is needed to keep it running.
// Runs last, on the published folder: node analysis/build.mjs --data _site/data [--book FILE]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { heard, remember, standing } from './now.mjs';

const DAY = 864e5, ms = (t) => (typeof t === 'number' ? (t < 1e12 ? t * 1000 : t) : Date.parse(t)), iso = (t) => new Date(t).toISOString(), day = (t) => iso(t).slice(0, 10);
const old = (t, now, days) => !Number.isFinite(ms(t)) || now - ms(t) > days * DAY;
const none = (text) => ({ state: 'no data', text });
const BLIND = 'These aircraft seldom broadcast, so seeing none does not mean none are there.';
const WORDS = { tanker: ['tanker', 'tankers'], airlift: ['cargo plane', 'cargo planes'], bomber: ['bomber', 'bombers'], fighter: ['fighter', 'fighters'], carrier: ['carrier', 'carriers'], amphib: ['landing ship', 'landing ships'], warship: ['warship', 'warships'], sub: ['submarine', 'submarines'] };

/** Each rule reads one collected file and returns a state ("seen", "not seen" or "no data"), the figure in words, its time and its source. */
export const RULES = {
  // Aircraft and ships counted by buildup/detect.mjs. The estimated full number decides, when there is one.
  force(r, d, now) {
    const rows = (d.checks?.forces || []).filter((x) => x.situation === r.situation && x.kind === r.kind && (!r.place || x.place === r.place));
    // A row that found no ship has no date of its own, so the time of the check counts.
    const size = (x) => Math.max(x.count, x.estimate || 0), f = rows.sort((a, b) => size(b) - size(a))[0], at = f?.asOf || d.checks.generated;
    if (!f || old(d.checks.generated, now, 2)) return none('No recent count.');
    const many = WORDS[r.kind][1], w = WORDS[r.kind][f.count === 1 ? 0 : 1], ship = /^within /.test(f.place), places = rows.map((x) => x.place).join(' or '), src = { at, source: f.source, url: f.url };
    const where = ship ? f.place : `in ${f.count ? f.place : places}`;
    if (!Number.isFinite(f.estimate) && f.count < (r.atLeast ?? 1)) return { ...none(ship ? `${f.count || 'No'} ${f.count ? w : many} placed ${where}, and the full number can't be worked out.` : `${f.count || 'No'} ${f.count ? w : many} heard ${where}. ${BLIND}`), ...src };
    const full = !Number.isFinite(f.estimate) ? '' : f.estimate < f.count ? `; allowing for the age of the reports, about ${f.estimate} are likely still that close (${f.low} to ${f.high})` : `, about ${f.estimate} in full (${f.low} to ${f.high})`;
    return { state: size(f) >= (r.atLeast ?? 1) ? 'seen' : 'not seen', text: `${f.count || 'No'} ${f.count ? w : many} ${ship ? 'last reported' : 'confirmed'} ${where}${f.count || f.estimate ? full : ''}.`, ...src };
  },
  // Collected news reports about this conflict. Words are matched, so a hit is a lead and says so.
  report(r, d, now, id) {
    if (!d.reports || old(d.reports.lastOk, now, 2)) return none('News collection is not up to date.');
    const re = new RegExp(r.match, 'i'), not = r.not && new RegExp(r.not, 'i');
    const hits = d.reports.reports.filter((x) => (r.any || x.conflictId === id) && now - ms(x.date) < (r.days || 7) * DAY && re.test(x.text) && !not?.test(x.text)).sort((a, b) => b.date.localeCompare(a.date));
    if (hits.length < (r.atLeast || 1)) return { state: 'not seen', text: `${hits.length ? `Only ${hits.length}` : 'No'} matching report${hits.length === 1 ? '' : 's'} collected in ${r.days || 7} days. Not every event gets collected.`, at: iso(ms(d.reports.lastOk)) };
    return { state: 'seen', text: `Matched ${hits.length === 1 ? 'a news report' : `${hits.length} news reports`}, not reviewed: ${hits[0].text}`, at: hits[0].date, source: hits[0].sources?.[0]?.source, url: hits[0].sources?.[0]?.url };
  },
  // Travel advice, ship warnings, airspace notices and flight restrictions.
  notice(r, d, now) {
    const all = (d.notices || []).filter((x) => x.kind === r.kind && (!r.situation || x.situation === r.situation) && (!r.label || x.label.includes(r.label)) && !old(x.time, now, 3));
    if (!all.length) return none('This notice is not being read right now.');
    const hit = all.find((x) => (r.match ? new RegExp(r.match, 'i').test(x.value) : x.supports)), x = hit || all[0];
    return { state: hit ? 'seen' : 'not seen', text: `${x.label}: ${x.value}.`, at: x.time, source: x.source, url: x.url };
  },
  gps(r, d, now) {
    const x = (d.sensors || []).find((s) => s.id === r.id || (s.kind === 'gps' && s.label.includes(r.label))), n = x && /^(\d+)% of (\d+)/.exec(x.value);
    if (!n || old(x.time, now, 2)) return none('No recent GPS reading.');
    return { state: +n[2] < 10 ? 'no data' : +n[1] >= r.atLeast ? 'seen' : 'not seen', text: `${x.label}: ${x.value}.`, at: x.time, source: x.source, url: x.url };
  },
  // Taiwan's daily count of Chinese aircraft and ships: the highest day in the window decides.
  taiwan(r, d, now) {
    const key = r.of || 'aircraft', rows = (d.asia?.taiwan || []).filter((x) => Number.isFinite(x[key]) && !old(x.date, now, r.days || 7)).sort((a, b) => b[key] - a[key]);
    if (!rows.length) return none('No recent daily count.');
    const newest = rows.reduce((a, b) => (b.date > a.date ? b : a));
    return { state: rows[0][key] >= r.atLeast ? 'seen' : 'not seen', text: `Highest day in ${r.days || 7}: ${rows[0][key]} ${key} on ${rows[0].date}. Newest: ${newest[key]} on ${newest.date}.`, at: newest.date, source: 'Taiwan’s defence ministry, copied by PLA Tracker', url: newest.url };
  },
  senkaku(r, d, now) {
    const rows = (d.asia?.senkaku || []).filter((x) => !old(x.date, now, r.days || 7));
    if (!rows.length) return none('No recent daily count.');
    const top = rows.reduce((a, b) => (b.territorialWaters > a.territorialWaters ? b : a));
    return { state: top.territorialWaters >= r.atLeast ? 'seen' : 'not seen', text: `Chinese ships inside Japan's claimed waters at the Senkaku Islands: at most ${top.territorialWaters} on one day in ${r.days || 7}.`, at: rows[0].date, source: 'Japan Coast Guard', url: rows[0].url };
  },
  // Russian ground attacks in a day, by Ukraine's count.
  groundAttacks(r, d, now) {
    const x = (d.front?.reports || []).filter((y) => Number.isFinite(y.total) && !old(y.published, now, 3)).sort((a, b) => b.published.localeCompare(a.published))[0];
    if (!x) return none('No recent daily count.');
    return { state: x.total >= r.atLeast ? 'seen' : 'not seen', text: `${x.total} Russian ground attacks in a day, by Ukraine's count.`, at: x.published, source: d.front.source, url: x.url };
  },
  drones(r, d, now) {
    const rows = (d.air?.reports || []).filter((y) => Number.isFinite(y.drones) && !old(y.published, now, r.days || 7)).sort((a, b) => b.published.localeCompare(a.published));
    if (!rows.length) return none('No recent count.');
    const top = rows.reduce((a, b) => (b.drones > a.drones ? b : a));
    return { state: top.drones >= r.atLeast ? 'seen' : 'not seen', text: `Newest Russian air attack: ${rows[0].drones} drones. Largest in ${r.days || 7} days: ${top.drones}. Counts by Ukraine.`, at: rows[0].published, source: d.air.source, url: rows[0].url };
  },
  shipAttacks(r, d, now) {
    if (!d.shipStatus || old(d.shipStatus.generated, now, 2) || !d.attacks) return none('Ship reports are not up to date.');
    const rows = [...d.attacks, ...(d.shipStatus.reports || [])].filter((x) => x.date && !old(x.date, now, r.days || 7)).sort((a, b) => b.date.localeCompare(a.date));
    return { state: rows.length >= r.atLeast ? 'seen' : 'not seen', text: `${rows.length} attacks or boardings of ships collected in ${r.days || 7} days, from the Gulf to the Gulf of Aden.${rows[0] ? ` Newest: ${rows[0].title}.` : ''}`, at: rows[0]?.date || d.shipStatus.generated, source: rows[0]?.source, url: rows[0]?.url };
  },
  // The conflict list's own status, which a rule can raise when several outlets report force.
  raised(r, d) {
    const c = d.conflict;
    if (!c) return none('This conflict is not in the published list.');
    const up = c.auto?.includes?.('status');
    return { state: up ? 'seen' : 'not seen', text: up ? `Raised to ${c.status} by fixed rules, because several outlets reported force.` : `Listed as ${c.status}. No rule has raised it since it was last reviewed.`, at: c.asOf, source: c.source, url: c.url };
  },
  // Ready-made signs from buildup/signs.mjs: one row per sign with id, state, text, limits, time, source, url.
  sign(r, d, now) {
    const x = (d.signs || []).find((s) => s.id === r.id), t = x?.time;
    if (!x || old(t, now, r.days || 3)) return none('This sign is not being read right now.');
    return { state: { seen: 'seen', not_seen: 'not seen' }[x.state] || 'no data', text: x.text, limits: x.limits, at: t, source: x.source, url: x.url };
  },
};

const run = (rule, d, now, id) => { try { return RULES[rule.kind](rule.of && ['force', 'notice'].includes(rule.kind) ? { ...rule, kind: rule.of } : rule, d, now, id); } catch { return none('This could not be read.'); } };

/** The written analysis with its live parts filled in. `d` holds the collected files. */
export function fill(a, d, now) {
  const forces = (a.forces || []).map((s) => ({ ...s, items: s.items.map(({ count, ...i }) => (count ? { ...i, live: { ...run(count, d, now, a.conflictId), rule: count.kind } } : i)) }));
  const signs = (a.signs || []).map(({ rule, ...s }) => {
    if (!rule) return { ...s, state: s.seen ? 'seen' : 'not seen', byHand: true };
    const r = run(rule, d, now, a.conflictId);
    return { ...s, ...r, byHand: false, changed: r.state === 'seen' && !s.seen };
  });
  const age = Math.floor((now - ms(a.written)) / DAY), why = [];
  if (age > a.goodForDays) why.push(`It was written ${age} days ago and was meant to hold for ${a.goodForDays}.`);
  if (d.conflict?.auto?.includes?.('status') && d.conflict.asOf > a.written) why.push(`The conflict's status changed on ${d.conflict.asOf}, after this was written.`);
  const flipped = signs.filter((s) => s.changed && s.major);
  if (flipped.length) why.push(`${flipped.length === 1 ? 'A major warning sign has' : `${flipped.length} major warning signs have`} appeared since: ${flipped.map((s) => s.label.toLowerCase()).join('; ')}.`);
  return { ...a, forces, signs, seen: signs.filter((s) => s.state === 'seen').length, watched: signs.filter((s) => !s.byHand).length, stale: why.length ? why.join(' ') : null, updated: iso(now) };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const dir = process.argv[process.argv.indexOf('--data') + 1], now = Date.now();
  const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } };
  const conflicts = read('conflicts.json') || [];
  const d = { checks: read('buildup-checks.json'), reports: read('conflicts/latest.json'), notices: read('official-signals.json'), sensors: read('sensor-signals.json'), asia: read('asia/latest.json'), front: read('europe/front.json'), air: read('europe/strikes-on-ukraine.json'), attacks: read('ship-attacks.json'), shipStatus: read('ship-reports.json'), signs: read('warning-signs.json')?.signs };
  // What earlier runs saw, so a page can say when a sign changed. Without it everything else still works.
  const at = process.argv.indexOf('--book'); let bookFile = at > 0 ? process.argv[at + 1] : null, book = {};
  const kept = bookFile && fs.existsSync(bookFile) ? fs.readFileSync(bookFile, 'utf8') : '{}';
  try { book = JSON.parse(kept); } catch { bookFile = null; console.log('::warning::The analysis book is damaged. It is left as it is, and this run goes on without it.'); }
  const index = read('index.json') || {}, reports = d.reports?.reports || [], events = read('conflict-events.json') || [], items = (f) => { const x = read(f); return Array.isArray(x) ? x : x?.items || []; };
  const raids = (d.air?.reports || []).filter((r) => r.published && r.drones > 0).map((r) => ({ conflictId: 'ukraine', date: r.published.slice(0, 10), text: `Attack with ${r.drones} drones` }));
  // Headlines tell of fighting that the hand-kept lists miss. Only for listed wars: elsewhere one odd headline would look like a shot fired.
  const news = read('news.json'), wars = new Set(conflicts.filter((c) => ['war', 'active'].includes(c.status)).map((c) => c.id));
  const told = Object.entries(news?.days || {}).filter(([id]) => wars.has(id)).flatMap(([conflictId, l]) => Object.entries(l).map(([date, v]) => ({ conflictId, date, text: v.title })));
  const oldest = (l) => l.reduce((m, x) => (!m || x.date < m ? x.date : m), '');
  const ships = new Map();
  for (const s of [...['reported.json', 'reported-mea.json', 'reported-europe.json'].flatMap(items).map((s) => ({ ...s, t: s.asOf })), ...['roster/ships.json', 'roster/submarines.json'].flatMap((f) => read(f)?.units || []).filter((u) => u.last?.lat != null).map((u) => ({ ...u, ...u.last, kind: u.kind || 'sub', id: u.reportId || u.id, t: Number.isFinite(u.last.t) ? iso(ms(u.last.t)) : u.last.t }))])
    if (s.t && s.lat != null && !(ships.get(s.id)?.t >= s.t)) ships.set(s.id, s);
  const tracks = (day) => { const td = path.join(dir, 'tracks', day); return fs.existsSync(td) ? fs.readdirSync(td).filter((f) => f.endsWith('.json')).map((f) => read(`tracks/${day}/${f}`)?.assets || {}) : []; };
  book.heard = heard(conflicts, index.archived || [], tracks, book.heard);
  const all = { outlook: items('outlook.json'), outlookAt: read('outlook.json')?.generated, events, reports: [...events, ...(d.attacks || []), ...reports, ...raids, ...told], since: [oldest(reports), news?.daysSince || ''].sort().at(-1), lastOk: ms(d.reports?.lastOk), ships: [...ships.values()], heard: book.heard, people: read('ground/people.json'), cover: read('ground/coverage.json'), fleets: read('roster/fleets.json') };
  const out = path.join(dir, 'analysis'); fs.mkdirSync(out, { recursive: true });
  for (const c of conflicts) {
    if (!/^[a-z0-9-]+$/.test(c.id || '')) continue;
    // A conflict nobody has written about still gets the part that writes itself.
    const written = read(`analysis/${c.id}.json`), a = written?.written ? fill(written, { ...d, conflict: c }, now) : { v: 1, conflictId: c.id, signs: [], updated: iso(now) };
    const rows = (d.checks && !old(d.checks.generated, now, 2) ? d.checks.forces : []).filter((r) => r.situation === (c.id === 'nato-russia' ? 'baltic' : c.id)).map((r) => ({ ...r, asOf: r.asOf || d.checks.generated }));
    const findings = (d.checks && !old(d.checks.generated, now, 2) ? d.checks.findings || [] : []).filter((f) => f.state === 'alert' && f.title && f.situation === (c.id === 'nato-russia' ? 'baltic' : c.id));
    try { book = remember(book, c.id, a.signs, rows, now); a.now = standing(c, { ...all, signs: a.signs, rows, findings, book }, now); } catch (e) { console.log(`::warning::${c.id}: ${e.message}`); }
    fs.writeFileSync(path.join(out, `${c.id}.json`), JSON.stringify(a));
    console.log(c.id.padEnd(22), a.now?.lead || '', a.stale ? '| STALE ' + a.stale : '');
  }
  if (bookFile && JSON.stringify(book) !== kept) fs.writeFileSync(bookFile, JSON.stringify(book));
}
