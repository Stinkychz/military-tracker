// Reads the dated carrier logs that GONAVY (gonavy.jp) keeps for every US carrier: each departure, arrival and sea area with its days.
import { placesIn, fold } from './places.mjs';

export const PAGE = 'http://www.gonavy.jp/CVLocation.html';
const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], DAY = 86400e3;
const ENTRY = /^(\d{2})?([A-Z][a-z]{2})(\d{4})?(?:-(\d{2})([A-Z][a-z]{2})(\d{4}))?,? ?(.*)$/, FULL = /^([A-Z][a-z]{2})\. ?(\d{1,2}), ?(\d{4})$/;
const iso = (y, m, d) => { const i = M.indexOf(m.toLowerCase()); return i < 0 ? null : `${y}-${String(i + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
const lines = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(?:p|tr|td|div|li|h\d)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

const words = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** One log line as a place, or null when it names none or more than one. */
function placeOf(text) {
  const t = fold(text).replace(/\bUSS [^,]*?\(CVN ?\d+\)/g, ' ').replace(/\bfrom .*? to /, ' to '), hits = placesIn(t.replace(/\b(?:toward|to join|en route to|on way to|and way to|home ?port(?:ed)? (?:shift|at|to)|for homeport shift to) .*$/i, ''));
  const names = new Set(hits.map((h) => h.place)); return names.size === 1 ? hits[0] : null;
}
/** Sightings from the page: arrivals, departures and named waters. A carrier in port with nothing after it is taken to be there still on the day the page was last updated. */
export function fromGonavy(html, now) {
  const all = lines(html), updated = (() => { const m = /Last update on ([A-Z][a-z]{2})\. ?(\d{1,2}), ?(\d{4})/.exec(all.join(' ')); return m ? iso(m[3], m[1], m[2]) : null; })();
  if (!updated) throw new Error('no update date on the carrier page');
  const today = new Date(now).toISOString().slice(0, 10), until = updated < today ? updated : today, ships = new Map(); let ship = null, log = null;
  for (const l of all) {
    if (/Aircraft Carrier Locations \(Retired\)/.test(l)) break;
    const h = /(?:^|\) )(?:USS )?([A-Z][\w. ]+?) \(CVN ?(\d+)\)/.exec(l);
    if (h && /^(?:USS|Pre-Commissioning)/.test(l) && !/^\S.*\b(?:departed|returned)\b/.test(l) && !log?.open) { ship = `CVN-${h[2]}`; log = null; if (!ships.has(ship)) ships.set(ship, []); }
    if (!ship) continue;
    if (/^-{3,} ?\[/.test(l)) { log = null; continue; }
    if (FULL.test(l)) { ship = null; log = null; continue; } // the day this ship's row was last changed ends the row
    const e = ENTRY.exec(l);
    if (e && e[1] && (e[3] || e[6])) { const y = e[6] || e[3], from = iso(e[3] || (M.indexOf(e[2].toLowerCase()) > M.indexOf((e[5] || e[2]).toLowerCase()) ? y - 1 : y), e[2], e[1]), to = e[4] ? iso(y, e[5], e[4]) : from; log = { from, to, text: e[7], get open() { return /,$/.test(this.text) || !this.text; } }; ships.get(ship).push(log); }
    else if (log) log.text += ' ' + l;
  }
  const out = [];
  for (const [hull, list] of ships) {
    const good = list.filter((x) => x.from && x.to && x.to >= x.from && x.from <= until).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
    good.forEach((x, i) => {
      const at = placeOf(x.text); if (!at) return;
      const left = /^\W*(?:unexpectedly )?departed\b/i.test(x.text), docked = at.port && !left && (/\b(?:returned|arrived|moved|pulled|anchored|moored|visit|homeport|availability|shipyard)\b/i.test(x.text) || x.text.trim().length < 60);
      if (at.port && !left && !docked) return;
      const yard = docked && (/\b(?:availability|overhaul|PIA|RCOH)\b/i.test(x.text) || /Shipyard|Newport News/.test(at.place)), old = (t) => Date.parse(until) - Date.parse(t) > 400 * DAY;
      const base = { country: 'US', hull, name: '', lat: at.lat, lon: at.lon, radiusKm: at.radiusKm, status: yard ? 'maintenance' : docked ? 'port' : 'underway', source: 'GONAVY carrier log', url: PAGE }, end = x.to < until ? x.to : until;
      if (!old(x.from)) out.push({ ...base, t: x.from, place: at.place }); if (end !== x.from && !old(end)) out.push({ ...base, t: end, place: at.place });
      // Nothing listed after it: still there when the page was last changed. The words say what that rests on.
      if (docked && i === good.length - 1 && end < until) out.push({ ...base, t: until, place: `${at.place} (there since ${words(x.from)}, no departure listed)` });
    });
  }
  return { updated, sightings: out };
}
