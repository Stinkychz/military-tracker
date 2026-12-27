// The analysis of one conflict, in two parts that never mix: what analysis/build.mjs reads from recorded data after every recording,
// and the judgment, which is written by hand, dated, and folded away as a whole once it is out of date.
import {el, link, fmtDay, fmtBoth, dayMs} from './util.js';
import {db, opt} from './data.js';

const got = new Map(), day = d => fmtDay(dayMs(String(d).slice(0, 10)));
/** A copy saved on the device, or one that stopped updating, must not keep calling its judgment in date. */
export const outdated = (a, now = Date.now()) => a.stale || !a.written || now - dayMs(a.written) <= (a.goodForDays || 14) * 864e5 ? a : {...a, stale: `It was written to last about ${a.goodForDays || 14} days.`};
/** Asks for a conflict's analysis once, and calls `then` when it arrives. Conflicts nobody has written about have no file. */
export function analysisOf(id, then) {
  const kept = got.get(id);
  // Rewritten after every recording, so a page left open asks again every ten minutes.
  if (!kept || Date.now() - kept.asked > 6e5) { got.set(id, {asked: Date.now(), a: kept?.a || null}); opt(`analysis/${id}.json`, true, true).then(a => { db.missing.delete(`analysis/${id}.json`); if (a?.conflictId === id) { got.get(id).a = outdated(a); then(); } }); }
  return kept?.a || null;
}
const src = x => x.url ? el('div', {class: 'small dim'}, ...[x, ...(x.more || [])].flatMap((s, i) => [i ? ', ' : '', link(s.url, s.source)]), x.asOf || x.at ? `, ${day(x.asOf || x.at)}` : '') : null;
// One heading per topic: the panel folds each into a section of its own, with `note` as the result shown while closed.
const part = (title, note, ...kids) => [el('h3', {text: title, 'data-note': note}), ...kids];
const sub = text => el('p', {style: 'margin-top:12px'}, el('b', {text}));
const lines = l => el('ul', {class: 'past-list'}, l.map(t => el('li', {}, el('div', {text: t.text || t}), src(t))));
const opened = new Map();
/** A smaller fold inside a section. It stays open when the page redraws itself. */
const fold = (key, title, ...kids) => el('details', {open: opened.get(key) || false, ontoggle: e => opened.set(key, e.currentTarget.open)}, el('summary', {text: title}), ...kids);
export const STATE = {seen: 'Seen', 'not seen': 'Not seen', 'no data': 'Can’t tell'};
/** Signs that have happened come first, then the ones that would matter most. */
export const order = signs => [...signs].sort((a, b) => (b.state === 'seen') - (a.state === 'seen') || !!b.major - !!a.major);

/** The first thing to read: the part that writes itself, then the judgment only while it is in date. */
export function analysisLead(a) {
  if (!a) return [];
  const read = a.bottomLine && !a.stale;
  return [...(a.now ? [el('p', {class: 'lead', text: a.now.lead}), el('p', {class: 'small dim', text: `Written by fixed rules from recorded data, ${fmtBoth(Date.parse(a.now.asOf))}. Nobody has checked it.`})] : []),
    ...(read ? [el('p', {class: a.now ? 'gap' : 'lead'}, a.now ? el('b', {text: 'Our read: '}) : null, a.bottomLine), el('p', {class: 'small dim', text: `Written ${day(a.written)} by Claude, an AI. Confidence: ${a.confidence}. ${a.confidenceWhy}`})] : [])];
}
const mark = {event: '', sign: 'Checked by rule', status: 'Changed by rule'};
export function analysisMore(a) {
  if (!a) return [];
  const n = a.now, all = order(a.signs || []), signs = all.filter(s => !s.byHand), hand = all.filter(s => s.byHand), seen = signs.filter(s => s.state === 'seen').length;
  // Counts of things with no row of their own above, such as flights around Taiwan.
  const near = [...(n?.near || []), ...(a.forces || []).flatMap(g => g.items).filter(i => i.live?.text && i.live.state !== 'no data' && !(i.live.rule === 'force' && n?.near.some(x => x.kind))).map(i => ({label: i.name, ...i.live}))];
  const item = s => el('li', {class: s.state === 'seen' ? 'on' : null}, el('div', {}, el('b', {text: s.label}), ` ${STATE[s.state]}`), el('div', {class: 'small', text: s.means}), el('div', {class: 'small dim', text: s.byHand ? `Checked by hand on ${day(s.asOf || a.written)}. ${s.text || ''}` : [s.text, s.limits].filter(Boolean).join(' ')}), src(s));
  return [
    ...(n?.changes.length ? part('What changed', `Latest ${day(n.changes[0].date)}`, el('ul', {class: 'past-list'}, n.changes.map(x => el('li', {}, el('div', {text: x.text}), el('div', {class: 'small dim'}, day(x.date), x.url ? [', ', link(x.url, x.source || 'source')] : '', x.by ? `. Claimed by ${x.by}, not confirmed` : '', x.unreviewed ? '. Not reviewed' : '', mark[x.kind] ? `. ${mark[x.kind]}` : ''))))) : []),
    ...(signs.length ? part('Warning signs', `${seen} of ${signs.length} seen${signs.some(s => s.state === 'no data') ? `, ${signs.filter(s => s.state === 'no data').length} unread` : ''}`, el('p', {class: 'small dim', text: `Checked by fixed rules each time the map updates. The list was chosen on ${day(a.written)}.`}), el('ul', {class: 'watch'}, signs.map(item))) : []),
    ...(near.length || n?.strength.length ? part('Forces counted', near.length ? null : 'Full strength only', near.length ? el('ul', {class: 'past-list'}, near.map(x => el('li', {}, el('b', {text: x.label}), el('div', {text: x.text}), src(x)))) : null,
      n?.strength.length ? fold(`${a.conflictId}/strength`, 'Full strength of the countries involved', el('p', {class: 'small dim', text: 'Published totals, some of them years old. This is everything each country has, not what it has sent here.'}), el('ul', {class: 'past-list'}, n.strength.map(x => el('li', {}, el('b', {text: x.label}), el('div', {text: x.text}))))) : null) : []),
    ...(a.bottomLine ? judgment(a, hand, item) : [])];
}
/** Everything that is Claude's reasoning, under one dated heading. It can't be mistaken for the part above, which is recorded. */
function judgment(a, hand, item) {
  const f = (title, ...kids) => fold(`${a.conflictId}/${title}`, title, ...kids);
  return part(`Claude’s judgment, ${day(a.written)}`, a.stale ? 'Out of date' : 'In date',
    a.stale ? el('p', {class: 'warn small', text: `Out of date. ${a.stale} Read it as what was thought on ${day(a.written)}, not as the situation now.`}) : null,
    a.stale ? el('p', {text: a.bottomLine}) : null,
    el('p', {class: 'small dim', text: `Written ${day(a.written)} by Claude, an AI. Facts carry a source and date. What they mean, what is within reach and the likely steps are reasoning, not reports. No odds here are tested.`}),
    ...a.forces.map(g => f(`Forces: ${g.side}`, el('ul', {class: 'past-list'}, g.items.map(i => el('li', {}, el('b', {text: i.name}), el('div', {text: i.text}), el('div', {class: 'small'}, el('b', {text: 'What it means: '}), i.means), src(i)))))),
    f('What they can and can’t do', sub('Within reach'), lines(a.can), sub('Out of reach'), lines(a.cannot)),
    f('What is missing', lines(a.missing)),
    f('How each side is reacting', el('ul', {class: 'past-list'}, a.reactions.map(r => el('li', {}, el('b', {text: r.who}), el('div', {text: r.text}), src(r))))),
    f('Likely steps, in order', el('ol', {class: 'steps'}, a.steps.map(s => el('li', {}, el('b', {text: s.now ? `${s.title} (${a.stale ? 'then' : 'now'})` : s.title}), el('div', {text: s.text}))))),
    hand.length ? f('Signs checked by hand', el('ul', {class: 'watch'}, hand.map(item))) : null,
    f('Other ways to read it', lines(a.other), sub('What nobody outside knows'), lines(a.unknown)));
}
