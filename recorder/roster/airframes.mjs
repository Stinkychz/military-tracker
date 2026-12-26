// Individual military aircraft that public lists know by registration and transponder address.
import zlib from 'node:zlib';
import { UA } from '../lib/http.mjs';
import { parseAirframes } from '../lib/airframes.mjs';

const RAW = 'https://raw.githubusercontent.com/';
export const LISTS = {
  mictronics: { name: 'Mictronics Aircraft Database', url: 'https://github.com/Mictronics/aircraft-database', licence: 'Open Data Commons Attribution License 1.0', file: RAW + 'Mictronics/aircraft-database/main/indexedDB_old.zip' },
  planealert: { name: 'plane-alert-db, SDR-Enthusiasts and contributors', url: 'https://github.com/sdr-enthusiasts/plane-alert-db', licence: 'Open Database License 1.0', file: RAW + 'sdr-enthusiasts/plane-alert-db/main/plane-alert-mil.csv' },
};
/** One file out of a zip, found through the zip's own index at its end. */
export function unzip(buf, name) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error('not a zip file');
  for (let i = 0, at = buf.readUInt32LE(end + 16); i < buf.readUInt16LE(end + 10); i++) {
    const [method, size, , n, extra, note] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 20), 0, buf.readUInt16LE(at + 28), buf.readUInt16LE(at + 30), buf.readUInt16LE(at + 32)];
    const head = buf.readUInt32LE(at + 42);
    if (buf.toString('utf8', at + 46, at + 46 + n) === name) {
      const from = head + 30 + buf.readUInt16LE(head + 26) + buf.readUInt16LE(head + 28), raw = buf.subarray(from, from + size);
      return method === 0 ? raw : zlib.inflateRawSync(raw);
    }
    at += 46 + n + extra + note;
  }
  throw new Error(`${name} is not in the zip`);
}
async function get(url) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (i === 3) throw e; await new Promise((s) => setTimeout(s, i * 3000)); }
  }
}
/** The first digit of `f` marks a military aircraft. */
export function fromMictronics(json) {
  const out = {};
  for (const [hex, a] of Object.entries(json)) if (a.f?.[0] === '1' && /^[0-9A-F]{6}$/i.test(hex)) out[hex.toLowerCase()] = { reg: a.r || '', op: '', type: a.d || '', code: a.t || '', from: 'mictronics' };
  return out;
}
export function merge(mic, alert) {
  const out = { ...mic };
  for (const [hex, [reg, op, type, code]] of Object.entries(alert)) {
    const m = out[hex];
    // plane-alert-db is curated by hand and names the operator, so it goes first; it writes "Tactical" where it has no registration.
    out[hex] = { reg: (/^tactical$/i.test(reg) ? '' : reg) || m?.reg || '', op, type: type || m?.type || '', code: code || m?.code || '', from: m ? 'both' : 'planealert' };
  }
  return out;
}
export async function loadLists() {
  const mic = fromMictronics(JSON.parse(unzip(await get(LISTS.mictronics.file), 'aircrafts.json').toString('utf8')));
  const alert = parseAirframes((await get(LISTS.planealert.file)).toString('utf8'));
  if (Object.keys(mic).length < 10000 || Object.keys(alert).length < 5000) throw new Error('an aircraft list came back much shorter than it should be');
  return merge(mic, alert);
}
