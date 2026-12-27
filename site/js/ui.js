// Shared pieces for every panel. Use these before inventing a new one; docs/DESIGN.md says which one fits what.
import {el} from './util.js';

/** A level on a fixed scale, such as seriousness. Steps, not a bar, so nobody reads it as a chance. */
export function meter(level, of, label) {
  return el('span', {class: 'meter', role: 'img', 'aria-label': `${level} of ${of}${label ? ', ' + label : ''}`}, el('span', {class: 'pips', 'data-level': level >= of * 0.7 ? 'high' : level >= of * 0.5 ? 'mid' : 'low'}, Array.from({length: of}, (_, i) => el('i', {class: i < level ? 'on' : null}))), el('b', {text: label || `${level} of ${of}`}));
}

const opened = new Map(), PLAIN = 2;
const counted = kids => { let n = 0; for (const k of kids) { if (k.matches?.('ul.past-list,ul.watch,ol.steps,ul.tally')) n += k.children.length; else if (k.matches?.('button.row')) n++; else if (k.matches?.('div.many')) n += +k.dataset.n; } return n; };
/**
 * Long panels fold by themselves. Everything after an h3 belongs to that h3, and once there are more than two topics each becomes a
 * section that opens on a tap, the first one open. A closed section still says something: data-note on the h3, or how many items it holds.
 */
export function folded(nodes, id) {
  nodes = nodes.flat().filter(n => n != null && n !== false);
  const heads = nodes.filter(n => n.tagName === 'H3'); if (heads.length <= PLAIN) return nodes;
  const out = []; let kids = null, first = true;
  const end = () => { if (!kids) return; const {head, list} = kids, key = `${id}/${head.textContent}`, open = opened.get(key) ?? (first || 'open' in head.dataset), note = head.dataset.note || (counted(list) || '');
    out.push(el('details', {class: 'sec', open, ontoggle: e => opened.set(key, e.currentTarget.open)}, el('summary', {}, el('h3', {text: head.textContent}), note !== '' ? el('span', {class: 'note', text: note}) : null), el('div', {class: 'in'}, list))); first = false; kids = null; };
  for (const n of nodes) { if (n.tagName === 'H3') { end(); kids = {head: n, list: []}; } else (kids ? kids.list : out).push(n); }
  end(); return out;
}
