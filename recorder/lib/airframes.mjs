// Which airframes are military and who operates them, from the community-kept plane-alert-db.
// Database: Open Database License 1.0, contents: Database Contents License. https://github.com/sdr-enthusiasts/plane-alert-db
import { readJson, writeJson } from './store.mjs';
import { UA } from './http.mjs';

export const attribution = 'plane-alert-db (SDR-Enthusiasts and contributors), ODbL 1.0';
const URL_MIL = 'https://raw.githubusercontent.com/sdr-enthusiasts/plane-alert-db/main/plane-alert-mil.csv';
const MAX_AGE = 86400;

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Returns { hex: [registration, operator, type name, type code, category] }. Columns are found by name, so added ones don't shift them. */
export function parseAirframes(text) {
  const [head = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  const names = head.map((h) => h.replace(/^[$#]+/, '').trim().toLowerCase());
  const at = ['icao', 'registration', 'operator', 'type', 'icao type', 'category'].map((n) => names.indexOf(n));
  if (at.includes(-1)) throw new Error('airframe list has unexpected columns: ' + head.join(','));
  const out = {};
  for (const r of rows) {
    const [hex, ...rest] = at.map((i) => (r[i] || '').trim());
    if (/^[0-9a-f]{6}$/i.test(hex)) out[hex.toLowerCase()] = rest;
  }
  return out;
}

/** Reads the list at most once a day. If it can't be fetched the saved copy is used; with neither, an empty list. */
export async function loadAirframes(file, now = Date.now() / 1000, get = fetchText) {
  const saved = readJson(file, null);
  if (saved && now - saved.t < MAX_AGE) return saved.list;
  try {
    const list = parseAirframes(await get(URL_MIL));
    const n = Object.keys(list).length;
    if (n < 5000) throw new Error(`only ${n} airframes in the list`);
    writeJson(file, { t: Math.round(now), attribution, list });
    return list;
  } catch (e) { console.error(`airframe list: ${e.message}`); return saved?.list || {}; }
}
async function fetchText(url) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) { if (i === 3) throw e; }
    await new Promise((s) => setTimeout(s, i * 2000));
  }
}

/** Fills only what the feed left empty; what the aircraft or feed says itself is kept. */
export function describe(meta, hex, list) {
  const a = list[hex];
  return a ? { ...meta, reg: meta.reg || a[0], op: a[1] || meta.op, type: meta.type || a[3], cat: a[4] } : meta;
}
