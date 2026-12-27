// How likely a region is to see a recorded attack that kills civilians within a month, from how often it did before.
// No network and no AI here. What was tested, and how well it did: README.md in this folder.
export const addMonths = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const monthsBetween = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + +b.slice(5) - +a.slice(5);
export const monthList = (from, to) => Array.from({ length: Math.max(0, monthsBetween(from, to) + 1) }, (_, i) => addMonths(from, i));

/** Chosen on the months before July 2025 only. `half` is how many months it takes for a month to count half, `prior` how strongly regions are pulled towards the average. */
export const SETTINGS = { UA: { half: 30, prior: 0.5 }, RU: { half: 4, prior: 0.25 } };
const RECENT = 12, clip = (p) => Math.min(0.996, Math.max(0.004, p));
const logit = (p) => Math.log(clip(p) / (1 - clip(p))), sigmoid = (z) => 1 / (1 + Math.exp(-z));

/** Weighted share of past months with an attack. `rows` holds one list of 0 and 1 for each region, oldest month first. */
export function frequency(rows, { half, prior }) {
  const n = rows[0].length, w = Array.from({ length: n }, (_, i) => 0.5 ** ((n - 1 - i) / half)), sum = w.reduce((a, b) => a + b, 0);
  const hits = rows.map((r) => r.reduce((a, x, i) => a + x * w[i], 0)), mean = hits.reduce((a, b) => a + b, 0) / (sum * rows.length);
  return hits.map((h) => (h + prior * mean) / (sum + prior));
}
/** The one step up or down that makes recent forecasts add up to what then happened. Few cases keep it near zero. */
export function correction(said, happened) {
  let b = 0;
  for (let i = 0; i < 30; i++) {
    let gap = -b, slope = 1;
    said.forEach((p, k) => { const q = sigmoid(logit(p) + b); gap += happened[k] - q; slope += q * (1 - q); });
    b += gap / slope;
  }
  return b;
}
/** Chances for the month that starts `lag` full months after the last known one. Uses nothing that was not known by then. */
export function forecast(rows, lag, settings) {
  const n = rows[0].length, said = [], happened = [];
  for (let t = Math.max(n - RECENT, 8 + lag); t < n; t++) { said.push(...frequency(rows.map((r) => r.slice(0, t - lag)), settings)); happened.push(...rows.map((r) => r[t])); }
  const b = correction(said, happened);
  return frequency(rows, settings).map((p) => sigmoid(logit(p) + b));
}
/** The record of civilian deaths fills up late, for Russia by months. Months at the end with under 40% of the usual count, by the best half year of the year before, are left out. */
export function lastUsable(counts) {
  let n = counts.length;
  const usual = (i) => { let best = 0; for (let k = Math.max(0, i - 12); k + 6 <= i; k++) best = Math.max(best, counts.slice(k, k + 6).reduce((a, b) => a + b, 0) / 6); return best; };
  while (n > 6 && counts[n - 1] < 0.4 * usual(n - 1)) n--;
  return n;
}
/** Chance of a red alert on the next day, from the share of the last 28 days that had one. */
export const redTomorrow = (days, mean) => (days.reduce((a, b) => a + b, 0) + 0.5 * mean) / (days.length + 0.5);
