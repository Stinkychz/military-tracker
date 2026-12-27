#!/usr/bin/env node
// Replays the monthly chances on July 2025 and later, months that were not used to choose the settings. Usage: node recorder/warnings/backtest.mjs (writes tested.json, which the page quotes)
import fs from 'node:fs';
import { REGIONS } from './regions.mjs';
import { START } from './build.mjs';
import { SETTINGS, forecast, monthList } from './model.mjs';
const h = JSON.parse(fs.readFileSync(new URL('./history.json', import.meta.url), 'utf8')), BANDS = [0, 0.05, 0.2, 0.5, 0.8, 0.95, 1.01];
const score = (p, y) => (p.reduce((a, x, i) => a + (x - y[i]) ** 2, 0) / p.length).toFixed(3);
const tested = {};
for (const [country, end, lag] of [['UA', '2026-11', 1], ['RU', '2026-07', 5]]) {
  const months = monthList(START, end), rows = REGIONS.filter((r) => r.country === country).map((r) => months.map((m) => (h.regions[r.id]?.[m] ? 1 : 0)));
  const p = [], y = [], same = [], last = [];
  for (let t = months.indexOf('2025-07'); t < months.length; t++) {
    const past = rows.map((r) => r.slice(0, t - lag)), mean = past.flat().reduce((a, b) => a + b, 0) / past.flat().length;
    p.push(...forecast(past, lag, SETTINGS[country])); y.push(...rows.map((r) => r[t])); same.push(...rows.map(() => mean)); last.push(...past.map((r) => r.at(-1)));
  }
  const mean = (k, v) => +(k.reduce((a, j) => a + v[j], 0) / k.length).toFixed(2);
  const bands = BANDS.slice(0, -1).map((from, i) => { const to = BANDS[i + 1], k = p.map((_, j) => j).filter((j) => p[j] >= from && p[j] < to); return { from, to, n: k.length, said: k.length ? mean(k, p) : null, happened: k.length ? mean(k, y) : null }; });
  tested[country] = { from: '2025-07', to: end, months: months.length - months.indexOf('2025-07'), lag, forecasts: p.length, error: +score(p, y), sameEverywhere: +score(same, y), lastMonth: +score(last, y), bands };
}
fs.writeFileSync(new URL('./tested.json', import.meta.url), JSON.stringify(tested, null, 1) + '\n');
console.log(JSON.stringify(tested, null, 1));
