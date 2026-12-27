// Aircraft on ordinary US civil registrations that the public registry says belong to the armed forces. Many are missing from the live feed's military list.
// The Federal Aviation Administration publishes its whole register every day; US government work, public domain.
import readline from 'node:readline';
import { Readable } from 'node:stream';
import { parseCsv } from '../lib/airframes.mjs';
import { UA } from '../lib/http.mjs';
import { CLUB } from '../lib/role.mjs';
import { unzip } from './airframes.mjs';

export const SOURCE = { name: 'FAA Aircraft Registry', url: 'https://registry.faa.gov/database/ReleasableAircraft.zip', licence: 'Public domain (US government)' };
const OWNER = /\b(?:u ?s|united states|dept|department)\b.*\b(?:army|navy|air ?force|marine corps|naval|special operations|defense)\b|\busaf|\bussocom|aeronautical systems group|naval test pilot/i;
/** Not armed forces, whatever the name says: engineers' survey drones and the like. */
const OTHER = /corps of engineers|geospatial|museum|salvation/i;

/** { hex: [registration, owner, type, 1 for a flying club] }. Only what a government body owns itself, so no private owner is ever listed. */
export function militaryOwned(lines, types = {}) {
  const [head, ...rows] = lines, names = head.replace(/^\uFEFF/, '').split(',').map((h) => h.trim()), at = (n) => names.indexOf(n);
  const [reg, kind, name, model, hex] = ['N-NUMBER', 'TYPE REGISTRANT', 'NAME', 'MFR MDL CODE', 'MODE S CODE HEX'].map(at), others = names.flatMap((n, i) => (n.startsWith('OTHER NAMES') ? [i] : []));
  if ([reg, kind, name, model, hex].includes(-1)) throw new Error('the registry has unexpected columns');
  const out = {};
  for (const line of rows) {
    if (!OWNER.test(line)) continue;
    const r = (line.includes('"') ? parseCsv(line)[0] : line.split(',')).map((x) => x.trim()), owner = [r[name], ...others.map((i) => r[i])].filter(Boolean).join(', ');
    if (r[kind] !== '5' || !OWNER.test(owner) || OTHER.test(owner) || !/^[0-9a-f]{6}$/i.test(r[hex])) continue; // 5 is a government owner
    out[r[hex].toLowerCase()] = ['N' + r[reg], ownerName(owner), types[r[model]] || '', CLUB.test(owner) ? 1 : 0];
  }
  return out;
}
/** Registry names are long and spelled many ways; the map needs only whose aircraft it is. */
export const ownerName = (o) => (/special operations|ussocom/i.test(o) ? 'US Special Operations Command' : /missile defense/i.test(o) ? 'US Missile Defense Agency' : /army/i.test(o) ? 'United States Army' : /navy|naval/i.test(o) ? 'United States Navy' : /marine corps/i.test(o) ? 'United States Marine Corps' : /air ?force|usaf|aeronautical systems/i.test(o) ? 'USAF' : 'US Department of Defense');

export async function loadRegistry() {
  const r = await fetch(SOURCE.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const zip = Buffer.from(await r.arrayBuffer()), lines = async (name) => { const out = []; for await (const l of readline.createInterface({ input: Readable.from([unzip(zip, name)]) })) out.push(l); return out; };
  const types = Object.fromEntries((await lines('ACFTREF.txt')).map((l) => l.split(',')).map((c) => [c[0].trim(), `${titled(c[1] || '')} ${(c[2] || '').trim()}`.trim()]));
  const found = militaryOwned(await lines('MASTER.txt'), types);
  if (Object.keys(found).length < 100) throw new Error(`only ${Object.keys(found).length} military-owned aircraft`);
  return found;
}
const titled = (s) => s.trim().toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** The addresses to ask the live feed for by name, because its military list leaves them out: what the registry shows, contractors
 *  that work for armed forces, and listed military aircraft that were heard before. The feed takes about 300 in one request. */
export function toAsk(registry, alert, heard, isHired, most = 300) {
  const own = Object.keys(registry).filter((h) => !registry[h][3]);
  const hired = Object.keys(alert).filter((h) => alert[h][5] === 'Civ' && isHired(h));
  const missed = Object.keys(heard).filter((h) => heard[h].src === 'list' && !registry[h]?.[3]);
  return [...new Set([...missed, ...own, ...hired])].slice(0, most);
}
