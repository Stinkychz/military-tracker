// What changed: the "Last 24 hours" list on the Events tab, and the line showing how a situation's odds have moved.
import {when} from './news.js';
import {el, link, agoMin, fmtDay, dayMs, dayOf, DAY} from './util.js';
import {opt} from './data.js';

const cap = s => s.replace(/^./, c => c.toUpperCase()), pc = p => p > 0 && p < 0.05 || p === 0 ? 'under 5%' : `${Math.round(p * 100)}%`;
/** One line per conflict with something new, the biggest first: a recorded attack or move, or else the headline about force that most sites carried.
    An event that has only a date counts from the day that 24 hours ago fell on. */
export function lastDay(t, events, news, conflicts) {
  const from = t - DAY, byId = new Map();
  const at = id => { if (!byId.has(id)) byId.set(id, {id, events: [], news: []}); return byId.get(id); }, known = new Set(conflicts.map(c => c.id));
  for (const e of events) if (known.has(e.conflictId) && !e.signal && !e.quiet && ['fight', 'move'].includes(e.cls) && (e.hasTime ? e.t > from && e.t <= t : e.day >= dayOf(from) && e.day <= dayOf(t))) at(e.conflictId).events.push(e);
  for (const n of news) if (known.has(n.conflictId) && n.act && n.t > from && n.t <= t) at(n.conflictId).news.push(n);
  return [...byId.values()].map(c => {
    const n = c.news.sort((a, b) => b.sites - a.sites || b.t - a.t)[0], fights = c.events.filter(e => e.cls === 'fight'), e = (fights.length ? fights : c.events).sort((a, b) => b.t - a.t)[0];
    return {id: c.id, name: conflicts.find(x => x.id === c.id).name, title: (e || n).title, when: e && !e.hasTime ? fmtDay(dayMs(e.day)) : cap(e ? agoMin(e.t, t) : when(n, t)), sites: e ? 0 : n.sites, score: Math.log2(1 + (n?.sites || 0)) + Math.min(3, fights.length)};
  }).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}
export function lastDayList(rows, total, open, live = true) {
  if (!rows.length) return [];
  return [el('h3', {text: live ? 'Last 24 hours' : 'The 24 hours before this moment'}), el('p', {class: 'lead', text: `New attacks, military moves or other military news in ${rows.length} of the ${total} conflicts followed here.`}),
    el('div', {class: 'many'}, rows.slice(0, 5).map(r => el('button', {class: 'row', type: 'button', onclick: () => open(r.id)}, el('span', {}, el('b', {text: r.title}), el('small', {text: [r.when, r.name, r.sites ? `unchecked headline on ${r.sites} site${r.sites > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ')})))))];
}

const ASKS = {war: 'Chance the fighting goes on at this level or gets worse', tension: 'Chance of a deadly clash', buildup: 'Chance of force'};
/** Points as [day, chance]. Steps, not slopes: the odds stay put until they change. A day with nothing saved leaves a gap. */
export function steps(points, end, gaps) {
  const x0 = dayMs(points[0][0]), span = Math.max(DAY, end - x0), at = d => (dayMs(d) - x0) / span * 100, runs = [];
  points.forEach(([d, p], i) => {
    const next = points[i + 1], to = next ? gaps && dayMs(next[0]) - dayMs(d) > DAY * 1.5 ? at(d) + DAY / span * 100 : at(next[0]) : 100;
    const joined = i && !(gaps && dayMs(d) - dayMs(points[i - 1][0]) > DAY * 1.5); if (!joined) runs.push([]);
    runs.at(-1).push([at(d), p], [Math.min(100, to), p]);
  });
  return runs;
}
/** runs: lines of [x, value], x from 0 to 100. usual: a level to compare with, drawn dashed. */
function chart(runs, {max, top, from, to, says, usual}) {
  const y = p => 100 - p / max * 100, last = runs.at(-1).at(-1)[1];
  const path = runs.map(r => r.map(([x, p], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y(p).toFixed(2)}`).join('')).join('');
  return el('figure', {class: 'past', role: 'img', 'aria-label': says}, el('div', {class: 'y'}, el('span', {text: top}), el('span', {text: top.replace(/^[\d,]+/, '0')})),
    el('div', {class: 'in'}, el('svg', {viewBox: '0 0 100 100', preserveAspectRatio: 'none'}, el('path', {svg: true, class: 'grid', d: 'M0 0H100M0 50H100M0 100H100'}), usual ? el('path', {svg: true, class: 'usual', d: `M0 ${y(usual)}H100`}) : null, el('path', {svg: true, class: 'line', d: path})), el('i', {style: `top:${y(last)}%`})),
    el('div', {class: 'x'}, el('span', {text: from}), el('span', {text: to})));
}
/** How the odds have moved, or nothing when they never did. A buildup's own dated evidence is worked out again with today's method, so it
    is never joined to the odds that were saved on the day. */
export function oddsPast(saved, a, today) {
  const again = a?.history?.length > 1, points = again ? a.history.map(h => [h.at, h.p.force]) : saved?.days || [], kind = again ? 'buildup' : saved?.kind;
  if (new Set(points.map(p => p[1])).size < 2 || !points.every(p => Number.isFinite(p[1]))) return [];
  const changes = points.filter((p, i) => !i || p[1] !== points[i - 1][1]), first = points[0], last = points.at(-1), now = Math.max(today, dayMs(last[0]) + DAY), max = Math.max(...points.map(p => p[1])) <= 0.5 ? 0.5 : 1;
  const why = d => again && a.history.find(h => h.at === d)?.why, say = `${ASKS[kind]}: ${pc(first[1])} on ${fmtDay(dayMs(first[0]))}, ${pc(last[1])} now.`;
  return [el('h3', {'data-note': `${pc(changes.at(-2)[1])} to ${pc(last[1])}`, text: 'How the odds have changed'}), el('p', {class: 'small', text: say}), chart(steps(points, now, !again), {max, top: `${max * 100}%`, from: fmtDay(dayMs(first[0])), to: 'Now', says: say}),
    el('ul', {class: 'past-list'}, [...changes].reverse().slice(0, 6).map(([d, p]) => el('li', {}, el('b', {text: `${fmtDay(dayMs(d))}: ${pc(p)}`}), why(d) ? el('div', {class: 'small dim', text: why(d)}) : null))),
    el('p', {class: 'small dim', text: again ? 'Worked out afterwards from dated evidence with today’s method. It can differ from what this page said on the day.' : 'The odds as published each day. A step can come from new figures or a correction, so it does not mean something happened that day.'})];
}

let straits = null;
export async function loadStraits() { const f = await opt('straits.json', true, true); if (f?.straits) straits = f; }
/** Ships through the strait a conflict sits on: the newest week beside an ordinary year. */
export function straitFor(id, f = straits) {
  return (f?.straits || []).filter(s => s.conflicts.includes(id) && s.weeks?.length > 3).flatMap(s => {
    const last = s.weeks.at(-1)[1], n = x => x < 10 ? String(+x.toFixed(1)) : Math.round(x).toLocaleString('en'), high = Math.max(s.usual, ...s.weeks.map(w => w[1])), step = 10 ** Math.floor(Math.log10(high)), max = Math.ceil(high / step) * step;
    const x0 = dayMs(s.weeks[0][0]), span = dayMs(s.weeks.at(-1)[0]) - x0, month = d => `${fmtDay(dayMs(d))} ${d.slice(0, 4)}`;
    const says = `About ${n(last)} ship${n(last) === '1' ? '' : 's'} a day passed ${s.name} in the week to ${fmtDay(dayMs(s.weeks.at(-1)[0]))}. In ${s.usualYear} it was about ${n(s.usual)} a day.`;
    return [el('h3', {'data-note': `${n(last)} a day, ${n(s.usual)} in ${s.usualYear}`, text: `Ships through ${s.name}`}), el('p', {text: says}),
      chart([s.weeks.map(([d, v]) => [(dayMs(d) - x0) / span * 100, v])], {max, top: max.toLocaleString('en'), from: month(s.weeks[0][0]), to: month(s.weeks.at(-1)[0]), says, usual: s.usual}),
      el('p', {class: 'small dim'}, `Average for each week. The dashed line is ${s.usualYear}. Ships that switch their signal off are missed, so the real number can be higher. Source: `, link(f.url, f.source), '.')];
  });
}
