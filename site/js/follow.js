// Conflicts the visitor follows, and when each was last opened. Kept in this browser only: nothing is sent anywhere, and there is no account.
import {el} from './util.js';
const KEY = 'mt-follow';
const read = () => { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } };
const write = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch { return false; } };
/** A buildup and the conflict it belongs to are followed as one. */
export const keyOf = x => x.isBuildup && x.conflictId || x.id.replace('buildup-', '');
export const follows = x => Number.isFinite(read()[keyOf(x)]);
/** Following starts from now, so old news isn't counted as new. */
export function follow(x, on, t = Date.now()) { const o = read(); if (on) o[keyOf(x)] = t; else delete o[keyOf(x)]; return write(o); }
export function opened(x, t = Date.now()) { if (follows(x)) follow(x, true, t); }
/** How many attacks, moves and headlines came in since the visitor last opened it. */
export function fresh(x, events, news) {
  const k = keyOf(x), since = read()[k]; if (!Number.isFinite(since)) return 0;
  return events.filter(e => e.conflictId === k && !e.signal && !e.quiet && e.t > since && e.t <= Date.now()).length + news.filter(n => n.conflictId === k && n.t > since).length;
}
export function followButton(x, changed) {
  const on = follows(x);
  return el('button', {class: 'btn', type: 'button', style: 'margin-top:12px', 'aria-pressed': String(on), text: on ? 'Following' : 'Follow', onclick: () => changed(follow(x, !on), !on)});
}
