// Small helpers. Everything that comes from data is set as text, never as HTML.
export function el(tag, props = {}, ...kids) {
  const n = tag === 'svg' || props.svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false || k === 'svg') continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else if (k === 'style') n.style.cssText = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter(k => k != null && k !== false));
  return n;
}
export const link = (url, text) => /^https:\/\//.test(url || '') ? el('a', {href: url, target: '_blank', rel: 'noopener noreferrer', text}) : el('span', {text});
export const DAY = 864e5;
export const dayMs = d => Date.parse(d + 'T00:00:00Z');
export const dayOf = ms => new Date(ms).toISOString().slice(0, 10);
const fD = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'});
const fT = new Intl.DateTimeFormat('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'UTC'});
export const fmtDay = ms => fD.format(ms);
export const fmtTime = ms => fT.format(ms) + ' UTC';
export const fmtUtc = ms => `${fmtDay(ms)}, ${fmtTime(ms)}`;
/** The viewer's own clock, with the day only when it differs from the UTC day. Empty when their clock is on UTC. */
export function fmtLocal(ms, zone) {
  const f = o => new Intl.DateTimeFormat('en-GB', {...o, timeZone: zone}).format(ms), day = f({day: 'numeric', month: 'short'}), time = f({hour: '2-digit', minute: '2-digit'});
  return day === fmtDay(ms) && time === fT.format(ms) ? '' : `${day === fmtDay(ms) ? '' : day + ', '}${time} your time`;
}
export const fmtBoth = ms => { const l = fmtLocal(ms); return fmtUtc(ms) + (l ? ` (${l})` : ''); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function ageDays(day, now) { return Math.max(0, Math.round((dayMs(dayOf(now)) - dayMs(day)) / DAY)); }
export const agoDays = n => n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
export function agoMin(ms, now) {
  const m = Math.max(0, Math.round((now - ms) / 6e4));
  return m < 1 ? 'just now' : m < 90 ? plural(m, 'minute') + ' ago' : m < 2880 ? plural(Math.round(m / 60), 'hour') + ' ago' : plural(Math.round(m / 1440), 'day') + ' ago';
}
const names = new Intl.DisplayNames('en', {type: 'region'});
export function country(c) { if (!c) return 'Country not stated'; if (c === 'XX') return 'Disputed territory'; if (c === 'XK') return 'Kosovo'; try { return names.of(c); } catch { return c; } }
export const nation = c => c === 'US' ? 'us' : c === 'CN' ? 'cn' : c === 'RU' ? 'ru' : 'other';
export function circle(lon, lat, km, n = 72) {
  const R = 6371, d = km / R, f = lat * Math.PI / 180, l = lon * Math.PI / 180, out = [];
  for (let i = 0; i <= n; i++) {
    const b = i / n * 2 * Math.PI, la = Math.asin(Math.sin(f) * Math.cos(d) + Math.cos(f) * Math.sin(d) * Math.cos(b));
    out.push([(l + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(f), Math.cos(d) - Math.sin(f) * Math.sin(la))) * 180 / Math.PI, la * 180 / Math.PI]);
  }
  return out;
}
export const fc = features => ({type: 'FeatureCollection', features});
export const pt = (lon, lat, properties) => ({type: 'Feature', geometry: {type: 'Point', coordinates: [lon, lat]}, properties});
export const poly = (ring, properties = {}) => ({type: 'Feature', geometry: {type: 'Polygon', coordinates: [ring]}, properties});
export const lineF = (coordinates, properties = {}) => ({type: 'Feature', geometry: {type: 'LineString', coordinates}, properties});
