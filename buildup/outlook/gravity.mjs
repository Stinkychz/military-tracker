// How serious a situation is now, beside the odds and never mixed into them. Fixed rules, explained in SEVERITY.md.
const DAY = 86400e3, n0 = (x) => Math.round(x).toLocaleString('en-US');
export const day = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const BUILDUP = ['No unusual moves', 'Some moves', 'Serious', 'Very serious', 'War footing'], WAR = ['Almost quiet', 'Low-level fighting', 'Serious fighting', 'Severe fighting', 'Extreme fighting'];
const RAISED = ['Almost quiet', 'Attacks continue', 'Serious', 'Very serious', 'Extreme'];
const TENSION = ['No recent force', 'Force used in the past year', 'Force used in the past month'];
const KINDS = { air: 'Aircraft', naval: 'Ships', ground: 'Ground troops' }, MARK = { air: '10 tankers, 24 fighters or any bomber', naval: '2 carriers, or 1 with a landing group', ground: '3,000 troops placed to go in' };
const NAMES = { tanker: 'refueling tankers newly arrived', airlift: 'cargo planes newly arrived', bomber: 'bombers', fighter: 'fighters newly arrived', carrier: 'aircraft carriers', amphib: 'landing ships', warship: 'other warships' };

/** Three kinds of force can each reach the mark used in the history test. The level counts how many have. */
export function buildup(a, rows, signals, peers) {
  const on = Object.keys(KINDS).filter((k) => a.signals?.[k]), here = rows.filter((r) => (r.estimate ?? r.count) > 0 && NAMES[r.kind]);
  const level = a.signals?.recent && on.length ? 5 : on.length ? 2 + on.length : here.length || signals.some((s) => s.supports) ? 2 : 1;
  const facts = here.map((r) => `${r.estimate == null ? `${n0(r.count)} seen` : r.low === r.high ? n0(r.estimate) : `About ${n0(r.estimate)} (${n0(r.low)} to ${n0(r.high)}), ${n0(r.count)} confirmed`}: ${NAMES[r.kind]}, ${r.place}.`);
  for (const k of Object.keys(KINDS)) facts.push(`${KINDS[k]}: ${on.includes(k) ? 'at or above' : 'below'} the mark for a serious buildup (${MARK[k]}).`);
  const p = peers.byKinds[on.length], tankers = Math.max(0, ...rows.filter((r) => r.kind === 'tanker').map((r) => r.estimate ?? r.count));
  facts.push(`In ${p[1]} past US buildups that got this far, force followed within 90 days in ${p[0]}.`);
  if (tankers >= peers.manyTankers.mark) facts.push(peers.manyTankers.text);
  return { level, of: 5, word: BUILDUP[level - 1], facts, note: 'This describes what is in place, by fixed rules. It is not a chance of attack and does not change the odds.' };
}
// What the death records can't show yet: attacks recorded in the last 30 days, from every collected list.
const FORCE = /\b(fight|kill|attack|strik|struck|shell|bomb|missile|drone|clash|captur|raid|hit|mines?\b|intercept|fir(e|ed|ing) (at|on))/i, NOT = new Set(['diplomacy', 'declaration', 'deployment']);
const TOLL = [/(\d[\d,]*)\s+(?:[\p{L}’'-]+\s+){0,4}?(?:(?:were|are|was|is)\s+)?killed/iu, /\bkill(?:ed|s|ing)?\s+(?:(?:at least|more than|about|over|nearly)\s+)?(\d[\d,]*)/i, /(\d[\d,]*)\s+(?:people\s+|civilians\s+|soldiers\s+)?(?:died|dead)\b/i];
/** The most deaths any one report gives. Running totals ("since …") and claims are skipped. */
export const toll = (text) => Math.max(0, ...text.split(/(?<=[.!?])\s+/).filter((x) => !/\b(since|claim(s|ed|ing)?)\b/i.test(x)).flatMap((x) => TOLL.map((r) => +(x.match(r)?.[1] || '0').replace(/,/g, ''))));
const words = (e) => [e.title, e.note, e.text].filter(Boolean).join('. ');
/** The reports of force in one conflict from the last 30 days. */
export function attacks(id, reports, now) {
  const from = new Date(now - 30 * DAY).toISOString().slice(0, 10), to = new Date(now + DAY).toISOString().slice(0, 10);
  return reports.filter((e) => e.conflictId === id && e.date > from && e.date <= to && !NOT.has(e.type) && FORCE.test(words(e)));
}
export function recent(id, reports, now) {
  const list = attacks(id, reports, now);
  // One side's unchecked count is left out: it can neither raise a level nor be stated as a count.
  const unchecked = (e) => e.confidence === 'low' || /\b(un|not (yet )?(been )?(independently )?|n?either claim is )(verified|confirmed)\b/i.test(words(e));
  let most = 0, title = '';
  for (const e of list) { const n = unchecked(e) ? 0 : toll(words(e)); if (n > most) { most = n; title = (e.title || e.text || '').slice(0, 120); } }
  return { days: new Set(list.map((e) => e.date)).size, most, title, last: list.reduce((m, e) => (e.date > m ? e.date : m), '') };
}
/** The deadliest single day of the comparison months. One huge record, such as a massacre dated to its last day, would swamp an average. */
const peak = (end, ...lists) => { const d = {}; for (const l of lists) for (const [k, v] of Object.entries(l)) { const back = (end - Date.parse(k)) / DAY; if (back >= 90 && back < 365) d[k] = (d[k] || 0) + v; } return Object.entries(d).reduce((m, [k, v]) => (v > m.n ? { d: k, n: v } : m), { d: '', n: 0 }); };
export function war(days, dataTo, now, seen = { days: 0, most: 0 }, blockade = null, others = {}) {
  const end = Date.parse(dataTo), add = (src, a, b) => Object.entries(src).reduce((s, [d, v]) => { const back = (end - Date.parse(d)) / DAY; return s + (back >= a && back < b ? v : 0); }, 0), sum = (a, b) => add(days, a, b) + add(others, a, b);
  const d90 = sum(0, 90), state = add(days, 0, 90), big = peak(end, days, others), before = sum(90, 365), alone = big.n >= 1000 && big.n > before / 2 ? big : null, usual = ((before - (alone?.n || 0)) * 90) / 275, byDeaths = 1 + [25, 250, 1000, 10000].filter((x) => d90 >= x).length;
  const often = seen.days >= 8, shut = blockade && now - Date.parse(blockade.checked) < 60 * DAY, byNow = Math.max(seen.days ? 2 : 1, often || shut || seen.most >= 250 ? 3 : 1, often && shut ? 4 : 1), level = Math.max(byDeaths, byNow), raised = byNow > byDeaths;
  const turn = d90 + usual < 25 ? '' : d90 > usual * 1.5 ? ' Deaths had gone up by then.' : d90 < usual / 1.5 ? ' Deaths had fallen by then.' : ' That is about the usual pace.';
  const facts = [seen.days ? `Attacks were reported on at least ${seen.days} of the last 30 days, most recently ${seen.last}. The lists miss many, so the real number is probably higher.` : 'No attacks were collected in the last 30 days. That does not prove there were none.'];
  if (seen.most >= 25) facts.push(`The highest count in one report of that time, leaving out claims marked as unchecked: ${n0(seen.most)} killed ("${seen.title}").`);
  if (shut) facts.push(`${blockade.what}, checked ${blockade.checked}${blockade.source ? ` (${blockade.source})` : ''}.`);
  facts.push(raised ? `Deaths recorded up to ${dataTo} alone would give level ${byDeaths}. Newer events raise it.` : `Deaths recorded up to ${dataTo} set this level. Newer events can raise it but never lower it, so a truce since then would not show.`);
  return { gravity: { level, of: 5, word: raised ? RAISED[level - 1] : WAR[level - 1], setBy: raised ? 'recent events' : 'deaths', deathsTo: dataTo, facts, note: 'Fixed rules: 25, 250, 1,000 and 10,000 recorded deaths in 90 days are the steps. In the last 30 days, any attack means at least level 2; attacks on 8 days, 250 deaths in one report, or a blockade at least 3; a blockade with attacks on 8 days at least 4.' },
    compare: `${raised && seen.days ? `Attacks were reported on at least ${seen.days} of the last 30 days. ` : ''}${n0(d90)} deaths were recorded in the 90 days to ${dataTo}${d90 > state ? ` (${n0(state)} in fighting with government forces, ${n0(d90 - state)} between armed groups or among civilians attacked)` : ''}, against ${n0(usual)} in an average 90 days over the nine months before${alone ? `, leaving out one day with ${n0(alone.n)} on record (${alone.d})` : ''}.${turn}${raised ? ' Nothing after that date is counted yet.' : ''}` };
}
/** A situation without usable death records still gets a level from what was reported. */
export const unscored = (now, seen) => seen.days ? { level: seen.days >= 8 ? 3 : 2, of: 5, word: RAISED[seen.days >= 8 ? 2 : 1], setBy: 'recent events', facts: [`Attacks were reported on at least ${seen.days} of the last 30 days, most recently ${seen.last}.`], note: 'Set by reports of the last 30 days only: 8 days with attacks make level 3.' } : null;
export function tension(since) {
  const level = since <= 30 ? 3 : since <= 365 ? 2 : 1;
  return { level, of: 3, word: TENSION[level - 1], facts: [], note: 'Set only by how recently force was used. Drills and patrols are not counted.' };
}
/** Today's odds against an ordinary 90 days for the same two countries, and how they have moved. */
export function compare(a, now) {
  const f = a.outcomes.find((o) => o.id === 'force').p, last = a.because?.[0]?.date, pc = (p) => `${Math.round(p * 100)}%`;
  const spells = last ? Math.floor((now - Date.parse(last)) / DAY / 90) : 0, usual = spells >= 20 ? 1 / (spells + 2) : null;
  const h = (a.history || []).map((x) => ({ at: x.at, p: x.p.force })), before = h.filter((x) => x.p !== f).slice(-2);
  return [a.staleNote || null, usual ? `Normal for these two is ${usual < 0.01 ? 'under 1%' : `about ${pc(usual)}`} in any 90 days: the records show no US force there since ${last.slice(0, 4)}. It is ${pc(f)} now.` : null,
    before.length ? `The odds were ${before.map((x) => `${pc(x.p)} on ${day(x.at)}`).join(', then ')}.` : null].filter(Boolean).join(' ');
}
