// The written analysis of one conflict: the bottom line, then sections that open one by one.
// Each file in data/analysis is written by hand and dated; analysis/build.mjs fills in counts and warning signs by fixed rules.
import {el, link, fmtDay, dayMs} from './util.js';
import {db, opt} from './data.js';

const got = new Map(), day = d => fmtDay(dayMs(String(d).slice(0, 10)));
/** Asks for a conflict's analysis once, and calls `then` when it arrives. Conflicts nobody has written about have no file. */
export function analysisOf(id, then) {
  if (!got.has(id)) { got.set(id, null); opt(`analysis/${id}.json`, true, true).then(a => { db.missing.delete(`analysis/${id}.json`); if (a?.conflictId === id) { got.set(id, a); then(); } }); }
  return got.get(id);
}
const src = x => x.url ? el('div', {class: 'small dim'}, ...[x, ...(x.more || [])].flatMap((s, i) => [i ? ', ' : '', link(s.url, s.source)]), x.asOf || x.at ? `, ${day(x.asOf || x.at)}` : '') : null;
// One heading per topic: the panel folds each into a section of its own, with `note` as the result shown while closed.
const part = (title, note, ...kids) => [el('h3', {text: title, 'data-note': note}), ...kids];
const sub = text => el('p', {style: 'margin-top:12px'}, el('b', {text}));
const lines = l => el('ul', {class: 'past-list'}, l.map(t => el('li', {}, el('div', {text: t.text || t}), src(t))));
const live = x => x?.text ? el('div', {class: 'small'}, el('b', {text: 'Counted now: '}), x.text) : null;
export const STATE = {seen: 'Seen', 'not seen': 'Not seen', 'no data': 'Can’t tell'};
/** Signs that have happened come first, then the ones that would matter most. */
export const order = signs => [...signs].sort((a, b) => (b.state === 'seen') - (a.state === 'seen') || !!b.major - !!a.major);

export function analysisLead(a) {
  if (!a) return [];
  return [el('p', {class: 'lead', text: a.bottomLine}),
    el('p', {class: 'small dim', text: `Our read, written ${day(a.written)} by Claude, an AI. Confidence: ${a.confidence}. ${a.confidenceWhy}`}),
    a.stale ? el('p', {class: 'warn small', text: `This reading may be out of date. ${a.stale} The counts and signs below still update.`}) : null];
}
export function analysisMore(a) {
  if (!a) return [];
  const signs = order(a.signs || []), seen = signs.filter(s => s.state === 'seen').length;
  return [
    ...part('Warning signs', `${seen} of ${signs.length} seen`, el('p', {class: 'small dim', text: 'Checked by fixed rules each time the map updates, unless marked as checked by hand.'}),
      el('ul', {class: 'past-list watch'}, signs.map(s => el('li', {class: s.state === 'seen' ? 'on' : null}, el('div', {}, el('b', {text: s.label}), ` ${STATE[s.state]}`), el('div', {class: 'small', text: s.means}), el('div', {class: 'small dim', text: s.byHand ? `Checked by hand on ${day(s.asOf || a.written)}. ${s.text || ''}` : [s.text, s.limits].filter(Boolean).join(' ')}), src(s))))),
    ...a.forces.flatMap(g => part(`Forces: ${g.side}`, null, el('ul', {class: 'past-list'}, g.items.map(i => el('li', {}, el('b', {text: i.name}), el('div', {text: i.text}), live(i.live), el('div', {class: 'small'}, el('b', {text: 'What it means: '}), i.means), src(i)))))),
    ...part('What they can and can’t do', null, sub('Within reach'), lines(a.can), sub('Out of reach'), lines(a.cannot)),
    ...part('What is missing', null, lines(a.missing)),
    ...part('How each side is reacting', null, el('ul', {class: 'past-list'}, a.reactions.map(r => el('li', {}, el('b', {text: r.who}), el('div', {text: r.text}), src(r))))),
    ...part('Likely steps, in order', null, el('ol', {class: 'past-list steps'}, a.steps.map(s => el('li', {}, el('b', {text: s.now ? `${s.title} (now)` : s.title}), el('div', {text: s.text}))))),
    ...part('Other ways to read it', null, lines(a.other), sub('What nobody outside knows'), lines(a.unknown)),
    el('p', {class: 'small dim', text: 'Facts carry a source and date. What they mean, what is within reach and the likely steps are our reasoning, not reports. No odds here are tested; tested odds are shown separately.'})];
}
