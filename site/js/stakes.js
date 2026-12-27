// What a conflict is fought over: what each side wants, the places that matter, and what is at stake that isn't a place.
// Written by hand in data/stakes/, one file for each conflict, each holder with the date it was true. The rules are in data/stakes/README.md.
import {el, link, fmtDay, dayMs, DAY} from './util.js';
import {db, opt} from './data.js';

const got = new Map(), asked = new Map(), day = d => `${fmtDay(dayMs(d))}${+d.slice(0, 4) === new Date().getFullYear() ? '' : ` ${d.slice(0, 4)}`}`, OLD_DAYS = 90;
/** A place as the page uses it, with an id of its own so that it can be chosen and linked to. */
export const placesOf = s => s.places.map(p => ({...p, x: 'stake', id: `stake-${s.conflictId}-${p.id}`, conflictId: s.conflictId}));
/** Asks for a conflict's file once, and calls `then` when it arrives. A conflict nobody has written about has no file. */
export function stakesOf(id, then) {
  if (!got.has(id)) {
    got.set(id, null);
    asked.set(id, opt(`stakes/${id}.json`, true, true).then(s => { db.missing.delete(`stakes/${id}.json`); if (s?.conflictId === id) { got.set(id, {...s, places: placesOf(s)}); then(); } return got.get(id); }));
  }
  return got.get(id);
}
export const stakesReady = id => asked.get(id) || Promise.resolve(null);
export function findStake(id) { for (const s of got.values()) { const p = s?.places.find(p => p.id === id); if (p) return p; } return null; }
/** The conflict that a linked place belongs to, before its file has loaded. */
export const conflictOf = (id, conflicts) => conflicts.find(c => id.startsWith(`stake-${c.id}-`))?.id || null;

export const isOld = (p, now = Date.now()) => now - dayMs(p.asOf) > OLD_DAYS * DAY;
/** Who holds it and since when that was known, so that an old answer can't be read as today's. */
const NAMELESS = /^(contested|not confirmed|open sea|split|claimed|shared|mixed|mostly)/i;
export const heldBy = (p, now) => `${NAMELESS.test(p.holder) ? '' : 'Held by: '}${p.holder}, as of ${day(p.asOf)}${isOld(p, now) ? '. This may have changed' : ''}`;
const src = x => el('div', {class: 'small dim'}, ...[x, ...(x.more || [])].flatMap((s, i) => [i ? ', ' : '', link(s.url, s.source)]), x.asOf ? `, ${day(x.asOf)}` : '');
const sub = text => el('p', {style: 'margin-top:16px'}, el('b', {text}));

/** The section on a conflict's page. `row` is the page's own list row. */
export function stakesSection(s, row) {
  if (!s) return [];
  const n = s.places.length;
  return [el('h3', {text: 'What they’re fighting over', 'data-note': `${n} key place${n === 1 ? '' : 's'}`}),
    el('p', {text: s.lead}),
    sub('Key places, shown on the map'), ...s.places.map(p => { const b = row(p); b.lastChild.append(el('small', {text: heldBy(p)})); return b; }),
    sub('What each side wants'), el('ul', {class: 'past-list'}, s.sides.map(x => el('li', {}, el('b', {text: x.who}), el('div', {text: x.wants}), src(x)))),
    ...(s.beyond.length ? [sub('More than places'), el('ul', {class: 'past-list'}, s.beyond.map(x => el('li', {}, el('b', {text: x.name}), el('div', {text: x.text}), src(x))))] : []),
    el('p', {class: 'small dim', text: `Written by Claude, an AI, from the sources named, and checked on ${day(s.checked)}. It does not update by itself.`})];
}
export function viewStake(p, conflict, row) {
  return [el('h2', {text: p.name}), el('p', {class: 'dim', text: p.line}),
    el('div', {class: 'fresh'}, el('b', {text: p.holder}), el('span', {text: `${NAMELESS.test(p.holder) ? 'State of control' : 'Who holds it'}, as of ${day(p.asOf)}. `}), isOld(p) ? el('span', {class: 'dim', text: 'This may have changed since.'}) : null),
    el('p', {class: 'gap'}, el('b', {text: 'Why it matters. '}), p.why), el('p', {class: 'gap'}, el('b', {text: 'What has happened. '}), p.changed),
    p.radiusKm ? el('p', {class: 'small dim', text: 'The circle shows roughly the area meant. It is not a border or a front line.'}) : null, src({...p, asOf: null}),
    conflict ? el('h3', {text: 'Part of'}) : null, conflict ? row(conflict) : null];
}
