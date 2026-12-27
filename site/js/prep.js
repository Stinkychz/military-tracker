// Signs of preparation shown with each conflict: the coming nights, military purchase requests, hired airliners.
import {el, link, fmtDay, fmtTime, fmtLocal, dayMs, agoDays, DAY} from './util.js';
import {opt} from './data.js';
export const P = {nights: null, buys: null, flights: null};
export async function loadPrep() {
  const [n, b, f] = await Promise.all(['nights.json', 'purchases.json', 'charters.json'].map(p => opt(p, true, true)));
  Object.assign(P, {nights: n?.places ? n : null, buys: Array.isArray(b?.items) ? b : null, flights: f?.areas ? f : null});
}
const p = (text, cls = '') => el('p', {class: cls, text});
const moon = n => n.darkHours === 0 ? 'moonlit all night' : n.darkHours >= n.hours - 0.5 ? 'dark all night' : `${Math.round(n.darkHours)} of ${Math.round(n.hours)} hours without moonlight`;
const cloud = c => c == null ? 'cloud not known' : c < 25 ? 'clear' : c < 60 ? 'partly cloudy' : c < 90 ? 'mostly cloudy' : 'overcast';
/** One night in words. Nothing is said about a value the forecast didn't give. */
export const nightText = n => [moon(n), cloud(n.cloud), n.waveMax == null ? null : `waves up to ${n.waveMax} m`].filter(Boolean).join(', ');
export function nightsFor(id, now = Date.now()) {
  const x = P.nights?.places[id], old = now - Date.parse(P.nights?.generated) > 2 * DAY;
  return x && !old ? {place: x.place, nights: x.nights.filter(n => Date.parse(n.to) > now)} : null;
}
export const buysFor = id => (P.buys?.items || []).filter(b => b.near?.includes(id));
export function hiredText(id) {
  const a = P.flights?.areas[id];
  if (!a || a.last7 == null) return null;
  return `${a.last7} in the week to ${fmtDay(dayMs(P.flights.until))}. ${a.usual == null ? 'What is usual is not known yet.' : `Usual: ${a.usual} a week, and up to ${a.busy} in a busy one.`}`;
}
/** The folds added to a conflict's page. */
export function preparation(id) {
  const n = nightsFor(id), buys = buysFor(id), hired = hiredText(id), out = [];
  if (n?.nights.length) out.push(el('details', {}, el('summary', {text: 'The next nights: moon, cloud and waves'}), p(`${n.place}. Forecast.`, 'small dim'),
    el('ul', {class: 'past-list'}, n.nights.map(x => { const t = Date.parse(x.from), l = fmtLocal(t); return el('li', {}, el('b', {text: `Night from ${fmtDay(t)}, ${fmtTime(t)}`}), l ? el('div', {class: 'small dim', text: `Starts ${l}`}) : null, el('div', {text: nightText(x).replace(/^./, c => c.toUpperCase())})); })),
    p('These are conditions, not a warning. In 21 past operations the moon did not tell when force was used, so this is left out of the odds.', 'small dim'),
    el('p', {class: 'small'}, 'Sources: ', ...P.nights.sources.flatMap((s, i) => [i ? '; ' : '', link(s.url, s.name)]))));
  if (hired) out.push(el('details', {}, el('summary', {text: 'Airliners hired by the US military'}), p(`${P.flights.areaNames[id].replace(/^./, c => c.toUpperCase())}: ${hired}`), p(P.flights.about, 'small dim'), el('p', {class: 'small'}, 'Source: ', link(P.flights.url, P.flights.source))));
  if (buys.length) out.push(el('details', {}, el('summary', {text: `US military purchase requests nearby, ${buys.length}`}), p(P.buys.about, 'small dim'),
    el('ul', {class: 'past-list'}, buys.map(b => el('li', {}, link(b.url, b.title), el('div', {class: 'small dim', text: `${b.ship ? 'Ship hire. ' : ''}${b.place ? `${b.place}. ` : ''}${b.type}, first posted ${fmtDay(dayMs(b.first))}${b.due ? `, answers due ${fmtDay(dayMs(b.due))}` : ''}.`})))), el('p', {class: 'small'}, 'Source: ', link(P.buys.url, P.buys.source))));
  return out.length ? [el('h3', {text: 'Signs of preparation'}), ...out] : [];
}
