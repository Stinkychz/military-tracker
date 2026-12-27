// Which airframes are military and who operates them, from the community-kept plane-alert-db.
// Database: Open Database License 1.0, contents: Database Contents License. https://github.com/sdr-enthusiasts/plane-alert-db
import { readJson, writeJson } from './store.mjs';
import { UA } from './http.mjs';
import { civilReg, classify } from './role.mjs';

export const attribution = 'plane-alert-db (SDR-Enthusiasts and contributors), ODbL 1.0';
const RAW = 'https://raw.githubusercontent.com/';
// The whole list, not only its military part: it also says which aircraft are police, government or civilian.
const URL_ALL = RAW + 'sdr-enthusiasts/plane-alert-db/main/plane-alert-db.csv';
/** Aircraft that a public registry says belong to armed forces, made daily by recorder/roster/registry.mjs. */
const URL_REGISTRY = RAW + 'stinkychz/military-tracker/roster/registry.json';
const MAX_AGE = 86400, FORMAT = 2;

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

/** Returns { hex: [registration, operator, type name, type code, category, group, tags] }; the group is Mil, Gov, Pol or Civ, where the list has one. Columns are found by name, so added ones don't shift them. */
export function parseAirframes(text) {
  const [head = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  const names = head.map((h) => h.replace(/^[$#]+/, '').trim().toLowerCase());
  const at = ['icao', 'registration', 'operator', 'type', 'icao type', 'category'].map((n) => names.indexOf(n));
  const extra = ['cmpg', 'tag 1', 'tag 2', 'tag 3'].map((n) => names.indexOf(n)), cell = (r, i) => (i < 0 ? '' : (r[i] || '').trim());
  if (at.includes(-1)) throw new Error('airframe list has unexpected columns: ' + head.join(','));
  const out = {};
  for (const r of rows) {
    const [hex, ...rest] = at.map((i) => (r[i] || '').trim());
    if (/^[0-9a-f]{6}$/i.test(hex)) out[hex.toLowerCase()] = [...rest, ...(extra[0] < 0 ? [] : [cell(r, extra[0]), extra.slice(1).map((i) => cell(r, i)).filter(Boolean).join(', ')])];
  }
  return out;
}

/** Reads the list at most once a day. If it can't be fetched the saved copy is used; with neither, an empty list. */
export async function loadAirframes(file, now = Date.now() / 1000, get = fetchText) {
  const saved = readJson(file, null);
  if (saved?.v === FORMAT && now - saved.t < MAX_AGE) return saved.list;
  try {
    const list = parseAirframes(await get(URL_ALL));
    const n = Object.keys(list).length;
    if (n < 10000) throw new Error(`only ${n} airframes in the list`);
    let t = Math.round(now);
    try { addRegistry(list, JSON.parse(await get(URL_REGISTRY))); } catch (e) { console.error(`registry: ${e.message}`); t -= MAX_AGE - 3600; /* asked again in an hour */ if (saved?.v === FORMAT) for (const [hex, a] of Object.entries(saved.list)) if (['Registry', 'Club'].includes(a[5])) list[hex] = a; }
    writeJson(file, { v: FORMAT, t, attribution, list });
    return list;
  } catch (e) { console.error(`airframe list: ${e.message}`); return saved?.list || {}; }
}
/** Registry entries go over plane-alert-db's, which calls some flying clubs' aircraft military; its better type names are kept. */
export function addRegistry(list, registry) {
  for (const [hex, [reg, owner, type, club]] of Object.entries(registry.aircraft)) { const a = list[hex]; list[hex] = [reg, a?.[1] && a[5] === 'Mil' && !club ? a[1] : owner, a?.[2] || type, a?.[3] || '', a?.[4] || '', club ? 'Club' : 'Registry', a?.[6] || '']; }
  return list;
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

/** Fills what the feed left empty and says whose aircraft it is; null for a civilian one, which is not kept. */
export function describe(meta, hex, list) {
  const a = list[hex];
  if (!a) return classify(meta, hex, list);
  // Armed forces buy airliners whose old civil registration stays in some lists: the military serial says more.
  const serial = a[5] === 'Mil' && a[0] && !/^tactical$/i.test(a[0]) && civilReg(meta.reg) && !civilReg(a[0]) ? a[0] : '';
  return classify({ ...meta, reg: serial || meta.reg || a[0], op: a[1] || meta.op, type: meta.type || a[3], cat: a[4] }, hex, list);
}
