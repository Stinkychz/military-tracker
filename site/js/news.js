// The newest headlines per conflict, collected every 15 minutes by recorder/news. Nobody has checked them, and every list says so.
import {el, agoMin} from './util.js';
import {opt} from './data.js';
const HOUR = 36e5, EVERY = 5 * 6e4;
export const N = {items: [], readAt: 0, ok: null};

export async function loadNews() {
  if (Date.now() - N.readAt < EVERY) return false;
  N.readAt = Date.now(); const f = await opt('news.json', true, true); if (!f) return false;
  N.items = (Array.isArray(f.items) ? f.items : []).filter(i => i?.id && i.title && /^https:\/\//.test(i.url || '') && Number.isFinite(i.t)); N.ok = f.lastOk; return true;
}
/** Headlines first seen in the two days before t, newest first. With an id, only those about that conflict. */
export const newsAt = (t, id) => N.items.filter(i => i.t <= t && t - i.t < 48 * HOUR && (id === undefined || i.conflictId === id));
/** The one line a situation's card has room for: the newest headline about force itself, or else the newest of any kind. */
export function headlineFor(t, id) { const l = newsAt(t, id); return l.find(i => i.act) || l[0]; }
/** Some sites don't say when they published. Then only the time we found the headline is known, and the words say so. */
export const when = (i, t) => i.seen ? `found ${agoMin(i.t, t)}` : agoMin(i.t, t);
const from = i => `${i.site}${i.state ? ', state media' : ''}${i.sites > 1 ? ` and ${i.sites - 1} more site${i.sites > 2 ? 's' : ''}` : ''}`;
/** A headline opens the article itself, so it is a link and not a button. */
export const newsRow = (i, t, about) => el('a', {class: 'row news', href: i.url, target: '_blank', rel: 'noopener noreferrer'}, el('span', {}, el('b', {text: i.title}), el('small', {text: [when(i, t), about, from(i)].filter(Boolean).join(', ')})));
/** A titled list with a button for the rest. `about` names the conflict of a headline where the page doesn't already. */
export function newsList(list, t, {title = 'Latest news', max = 5, about = () => '', open = false} = {}) {
  if (!list.length) return [];
  const box = el('div', {class: 'many', 'data-n': list.length}), add = (a, b) => box.append(...list.slice(a, b).map(i => newsRow(i, t, about(i)))); add(0, max);
  if (list.length > max) { const b = el('button', {class: 'btn', style: 'margin:8px 0 4px', type: 'button', text: `Show ${list.length - max} more`, onclick: () => { b.remove(); add(max); }}); box.append(b); }
  return [el('h3', {'data-note': `Newest ${when(list[0], t)}`, 'data-open': open, text: title}), box, el('p', {class: 'small dim', text: 'Headlines as published, not checked by us. Sites often carry the same agency story.'})];
}
