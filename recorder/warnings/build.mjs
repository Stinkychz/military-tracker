// Puts the history, the sirens and the reports together into what the page shows. No network here.
import { REGIONS } from './regions.mjs';
import { SETTINGS, addMonths, monthsBetween, monthList, forecast, lastUsable, redTomorrow } from './model.mjs';
import { namedDays } from './read.mjs';

export const START = '2022-03', LATE = 8; // after this many months without usable data there is no estimate
const round = (p) => Math.round(p * 100) / 100;

export function build({ history, sirens, reports, now }) {
  const today = new Date(now).toISOString().slice(0, 7), target = new Date(now + 15 * 86400e3).toISOString().slice(0, 7), out = [], record = {};
  const named = namedDays(reports, now);
  for (const country of ['UA', 'RU']) {
    const list = REGIONS.filter((r) => r.country === country), months = monthList(START, history.dataTo);
    const counts = months.map((m) => list.reduce((n, r) => n + (history.regions[r.id]?.[m]?.[0] || 0), 0));
    const used = months.slice(0, lastUsable(counts)), dataTo = used.at(-1);
    const lag = Math.max(0, monthsBetween(dataTo, target) - 1), rows = list.map((r) => used.map((m) => (history.regions[r.id]?.[m] ? 1 : 0)));
    const p = lag <= LATE ? forecast(rows, lag, SETTINGS[country]) : null, year = monthList(addMonths(dataTo, -11), dataTo);
    record[country] = { dataTo, monthsBehind: monthsBetween(dataTo, today), usable: !!p };
    const red = country === 'UA' && sirens?.enough ? sirens : null, mean = red ? Object.values(red.regions).flat().reduce((a, b) => a + b, 0) / (24 * red.days) : 0;
    list.forEach((r, i) => {
      const y = year.map((m) => history.regions[r.id]?.[m]).filter(Boolean), d = red?.regions[r.id];
      const x = { id: r.id, name: r.name, country, p: p ? round(p[i]) : null, year: { months: y.length, attacks: y.reduce((a, c) => a + c[0], 0), killed: y.reduce((a, c) => a + c[1], 0) } };
      // Luhansk and Crimea have been under one unbroken alert for years, so the list leaves them out.
      if (red && !['UA-09', 'UA-40', 'UA-43'].includes(r.id)) {
        const l = d || Array(red.days).fill(0), week = l.slice(-7).reduce((a, b) => a + b, 0), before = l.slice(0, -7).reduce((a, b) => a + b, 0) / 3;
        x.red = { next: round(redTomorrow(l, mean)), week, before: Math.round(before * 10) / 10, change: week - before >= 2 ? 'more' : before - week >= 2 ? 'fewer' : 'same' };
      }
      const n = named[`${country}|${r.plainName}`]; if (n) x.named = n;
      out.push(x);
    });
  }
  return { v: 1, generated: new Date(now).toISOString(), windowDays: 30, record, sirensTo: sirens ? new Date(sirens.newest).toISOString() : null, regions: out };
}
