// The part of a war's page about the ground: who holds how much, where the line moved, where it used to be, and a slider through time.
import {el, dayMs, DAY} from './util.js';
import {dateAt, drawWar, facing, tints, OLD} from './war-layer.js';

const F = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}), M = new Intl.DateTimeFormat('en-GB', {month: 'short', year: 'numeric', timeZone: 'UTC'}), full = d => F.format(dayMs(d));
const num = n => n.toLocaleString('en', {maximumFractionDigits: n < 10 ? 1 : 0}), km = n => `${num(n)} km²`, pct = n => `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10}%`;
const files = {};
/** Reads a file of the war's data once. A failed read is forgotten, so the next try asks again. */
export const read = path => files[path] ??= fetch(`data/control/${path}`).then(r => { if (!r.ok) throw new Error(path); return r.json(); }).catch(e => { delete files[path]; throw e; });

/** Older lines worth comparing with: the start, the widest reach of the side that attacked, and a year ago. */
export function oldLines(war, steps) {
  const side = facing(war)[0], last = war.dates.at(-1), out = [], add = (d, label) => { if (d && d !== last && !out.some(o => o.date === d)) out.push({date: d, label}); };
  add(war.dates[0], 'At the start'); if (steps?.length) { const top = steps.reduce((a, s) => s[side] > a[side] ? s : a); add(dateAt(war.dates, top.date), 'Widest'); }
  add(dateAt(war.dates, new Date(dayMs(last) - 365 * DAY).toISOString().slice(0, 10)), 'A year ago'); return out;
}
/** One sentence on how much the attacker holds. */
export function holds(war, share, day, now = Date.now()) {
  const [a, b] = facing(war), n = pct(share[a] || 0), last = war.dates.at(-1), old = day === last && now - dayMs(last) > OLD ? ` Newest map: ${M.format(dayMs(last))}.` : ''; // group names can be plural, so there the sentence has no verb
  return (war.precision === 'approx' ? `Held by ${war.sides[a].name}: about ${n}.` : `${war.sides[a].name} ${day === last && !old ? 'holds' : 'held'} ${n} of ${war.sides[b].name}.`) + old;
}
/** One sentence on who gained in a stretch of days. */
export function gained(war, moves, days) {
  const list = moves.filter(m => m.days === days);
  const sum = s => list.filter(m => m.side === s).reduce((n, m) => n + m.km2 - (m.patches || []).reduce((q, p) => q + (p.maybeRedrawn ? p.km2 : 0), 0), 0), [a, b] = facing(war), x = sum(a), y = sum(b), name = s => war.sides[s].name, near = n => war.precision === 'approx' && n >= 10 ? +n.toPrecision(2) : n;
  if (x + y < 1) return {list, text: `The line barely moved in ${days} days.`};
  const [win, w, lose, l] = x >= y ? [a, x, b, y] : [b, y, a, x]; return {list, text: `In ${days} days ${name(win)} gained about ${km(near(w))}${l >= 1 ? ` and ${name(lose)} ${km(near(l))}` : ''}.`};
}

/** Builds the page part. `show` takes a drawWar() result to put on the map, or null for the ordinary picture. */
export function warPanel(war, {show, onDate = () => {}}) {
  const [a, b] = facing(war), order = [a, ...Object.keys(war.sides).filter(k => k !== a && k !== b), b], tint = tints(war), tone = s => tint[s], soft = war.precision === 'approx', first = dayMs(war.dates[0]), last = dayMs(war.dates.at(-1));
  let day = war.dates.at(-1), span = 30, against = null, steps = [], moves = [], ask = 0, timer = 0;
  const bar = el('div', {class: 'held', role: 'img'}), says = el('p', {class: 'lead'}), sides = el('div', {class: 'sides'}), when = el('output', {class: 'when'}), moved = el('p', {class: 'gap'}), chart = el('div', {class: 'reach'}), note = el('p', {class: 'small dim'});
  const slide = el('input', {type: 'range', min: 0, max: Math.round((last - first) / DAY), step: 1, value: Math.round((last - first) / DAY), 'aria-label': 'Date shown on the map', oninput: e => { stop(); go(dateAt(war.dates, new Date(first + e.target.value * DAY).toISOString().slice(0, 10)), false); }});
  const pick = (label, list, now, set) => { const box = el('div', {class: 'seg', role: 'group', 'aria-label': label}, list.map(([v, t]) => el('button', {type: 'button', 'aria-pressed': String(v === now), text: t, onclick: e => { for (const q of box.children) q.setAttribute('aria-pressed', String(q === e.currentTarget)); set(v); go(day); }}))); return box; };
  const play = el('button', {type: 'button', class: 'btn', text: 'Play', onclick: () => timer ? stop() : run()}), compare = el('div', {class: 'chips', role: 'group', 'aria-label': 'Older lines to compare with'});
  const stop = () => { clearTimeout(timer); timer = 0; play.textContent = 'Play'; };
  const run = () => { play.textContent = 'Stop'; let i = day === war.dates.at(-1) ? 0 : war.dates.indexOf(day); const next = async () => { await go(war.dates[i]); if (!timer || !node.isConnected) return stop(); if (++i >= war.dates.length) return stop(); timer = setTimeout(next, 450); }; timer = 1; next(); };
  const at = d => steps.find(s => s.date === d);

  function paint(file) {
    const s = file.share, held = [...order.filter(k => s[k] > 0).map(k => [war.sides[k].name, s[k], tone(k)])], rest = 100 - held.reduce((n, h) => n + h[1], 0); if (rest >= 0.5) held.splice(1, 0, ['Contested', rest, 'var(--tension)']);
    says.textContent = holds(war, s, day);
    bar.setAttribute('aria-label', held.map(([n, v]) => `${n} ${pct(v)}`).join(', ')); bar.replaceChildren(...held.map(([, v, c]) => el('i', {style: `flex:${v};background:${c}`})));
    sides.replaceChildren(...held.map(([n, v, c]) => el('span', {}, el('i', {style: `background:${c}`}), `${n} ${pct(v)}`)));
    when.replaceChildren(full(day), ...(file.label ? [el('small', {text: file.label})] : [])); slide.value = Math.round((dayMs(day) - first) / DAY); slide.setAttribute('aria-valuetext', `${full(day)}, ${war.sides[a].name} ${pct(s[a])}`);
    const now = day === war.dates.at(-1), g = gained(war, moves, span); moved.textContent = now ? g.text : ''; spans.hidden = !now || !moves.length;
    chart.querySelector('.cursor')?.setAttribute('style', `left:${(dayMs(day) - first) / (last - first) * 100}%`);
    return now ? g.list : [];
  }
  async function go(d) {
    const mine = ++ask; try {
      const [file, old] = await Promise.all([read(`${war.id}/${d}.json`), against ? read(`${war.id}/${against.date}.json`) : null]); if (mine !== ask) return; day = d;
      const list = paint(file); show(drawWar(war, file, {moves: list, past: old && against.date !== d ? [{front: old.front || []}] : []})); onDate(d); note.textContent = '';
    } catch { if (mine === ask) { note.textContent = `The map of ${full(d)} could not be loaded. Try again when you are online.`; stop(); } }
  }
  // How much the attacker held over time, on the same scale as the slider under it.
  function draw() {
    if (steps.length < 3) return; const top = Math.max(...steps.map(s => s.share)), peak = steps.find(s => s.share === top), x = s => (dayMs(s.date) - first) / (last - first) * 300, y = s => 64 - s.share / top * 56;
    const line = steps.map((s, i) => i ? `H${x(s).toFixed(1)}V${y(s).toFixed(1)}` : `M0 ${y(s).toFixed(1)}`).join('') + 'H300', px = x(peak) / 3;
    chart.replaceChildren(el('svg', {viewBox: '0 0 300 66', preserveAspectRatio: 'none', 'aria-hidden': 'true'}, el('path', {svg: true, d: `${line}V66H0Z`, style: `fill:${tone(a)};opacity:.22`}), el('path', {svg: true, d: line, 'vector-effect': 'non-scaling-stroke', style: `fill:none;stroke:${tone(a)};stroke-width:2`})), el('span', {class: 'cursor'}), el('span', {class: 'peak', style: px > 60 ? `right:${100 - px}%` : `left:${px}%`, text: `Most: ${pct(top)}, ${M.format(dayMs(peak.date))}`}));
  }
  const spans = pick('Gains in the past', [[7, '7 days'], [30, '30 days'], [90, '90 days']], span, v => { span = v; });
  const node = el('section', {class: 'ground'}, says, bar, sides, moved, spans, war.dates.length > 1 ? [el('div', {class: 'time'}, when, play), chart, slide] : el('p', {class: 'small dim', text: `From a map of ${full(war.dates[0])}.`}), compare, note, soft && war.note ? el('p', {class: 'small dim', text: war.note}) : null);
  read(`${war.id}/moves.json`).then(m => {
    moves = m.moves || []; steps = (m.steps || []).map(s => ({...s, share: s.share?.[a] ?? s[a] / (s[a] + (s[b] || 0) + (s.contested || 0)) * 100})); draw();
    const olds = oldLines(war, steps); if (olds.length && !soft) compare.replaceChildren(el('span', {class: 'small dim', text: 'Compare with the line'}), ...olds.map(o => el('button', {type: 'button', 'aria-pressed': 'false', text: `${o.label}, ${M.format(dayMs(o.date))}`, onclick: e => { const on = against?.date !== o.date; against = on ? o : null; for (const q of compare.querySelectorAll('button')) q.setAttribute('aria-pressed', String(on && q === e.currentTarget)); go(day); }})));
  }).catch(() => {}).then(() => go(day));
  return {node, close: () => { stop(); ask++; show(null); }};
}

/** Keeps every war's ground on the map: at the timeline's date as a rule, and as its page asks while that page is open. */
export function warGround(draw) {
  let wars = [], usual = {}, said = {}, open = null, turn = 0;
  const put = () => draw(Object.entries({...usual, ...(open?.drawn ? {[open.id]: open.drawn} : {})}).map(([, d]) => d));
  const find = id => wars.find(w => w.id === id);
  return {
    find, says: id => said[id] || '', credits: () => wars.map(w => [w.url, `${w.source} (${w.license})`]), load: () => read('index.json').then(i => { wars = i.wars || []; }).catch(() => {}),
    async at(day, on) {
      const mine = ++turn, next = {};
      if (on) await Promise.all(wars.map(async w => { const d = dateAt(w.dates, day); if (d) try { const f = await read(`${w.id}/${d}.json`); next[w.id] = drawWar(w, f); said[w.id] = f.share ? holds(w, f.share, d) : ''; } catch { if (usual[w.id]) next[w.id] = usual[w.id]; } }));
      if (mine === turn) { usual = next; put(); }
    },
    /** Puts the page part where the conflict's page left room for it, and takes it away with that page. The same part is kept while the page redraws. */
    mount(host, id) {
      const room = host?.querySelector('[data-ground]'), war = room && find(id);
      if (open && open.id !== war?.id) { const o = open; open = null; o.panel.close(); put(); }
      if (!war) return; if (!open) { const o = open = {id: war.id}; o.panel = warPanel(war, {show: d => { if (open === o) { o.drawn = d; put(); } }}); }
      if (open.panel.node.parentNode !== room) room.replaceChildren(open.panel.node);
    },
  };
}
