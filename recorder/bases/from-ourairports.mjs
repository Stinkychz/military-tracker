#!/usr/bin/env node
// Lists military airfields from OurAirports (public domain) for the countries given. Run by hand; the result is checked in.
// Usage: node recorder/bases/from-ourairports.mjs --csv airports.csv --countries IR,IL,... --known bases.json --skip skip.json [--include include.json] --out data/bases-x.json
// --include names airfields the filters below would miss, each with the fields to set. An entry must have a `note` when the list itself doesn't say the field is military.
import fs from 'node:fs';

const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const MIL = /air ?base|air force|\bAFB\b|naval|navy|\barmy|military|base a[ée]rienne|\bINS\b|\bPAF\b|cantonment/i;

function parseCsv(text) {
  const rows = [];
  for (const [line] of text.matchAll(/(?:"(?:[^"]|"")*"|[^\n"])+/g)) rows.push([...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2] ?? '').replaceAll('""', '"').trim()));
  const head = rows.shift();
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
const km = (a, b) => 111.2 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));

const countries = new Set(arg('countries').split(',')), known = read(arg('known')), skip = read(arg('skip')), include = process.argv.includes('--include') ? read(arg('include')) : {};
const out = [];
for (const r of parseCsv(fs.readFileSync(arg('csv'), 'utf8'))) {
  if (!countries.has(r.iso_country) || !/_airport$/.test(r.type) || skip[r.ident]) continue;
  const extra = include[r.ident];
  // A bare local code with no article is often an abandoned strip, so it needs one or the other.
  if (!extra && !r.wikipedia_link && ![r.icao_code, r.gps_code, r.ident].some((c) => /^[A-Z]{4}$/.test(c))) continue;
  const alias = MIL.test(r.name) ? null : r.keywords.split(',').map((k) => k.trim()).find((k) => /\w+ .*(air ?base|air force|naval|navy)/i.test(k) && !/^RAF /.test(k));
  if (!extra && !MIL.test(r.name) && !alias) continue;
  const name = alias ? `${alias} (${r.name})` : r.name;
  const b = { id: `oa-${r.ident.toLowerCase()}`, name, country: r.iso_country, operator: r.iso_country, type: /naval|navy|\bINS\b/i.test(alias || r.name) ? 'naval' : /\barmy/i.test(alias || r.name) ? 'army' : 'air', lat: +(+r.latitude_deg).toFixed(4), lon: +(+r.longitude_deg).toFixed(4) };
  Object.assign(b, extra);
  if (known.some((k) => km(k, b) < 5)) continue;
  b.note ??= r.scheduled_service === 'yes' ? 'Military airfield that shares its runway with a civil airport.' : 'Listed as a military airfield. The list does not say how busy it is or who uses it today.';
  out.push({ ...b, source: 'OurAirports', url: `https://ourairports.com/airports/${encodeURIComponent(r.ident)}/` });
}
out.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
fs.writeFileSync(arg('out'), '[\n' + out.map((b) => JSON.stringify(b)).join(',\n') + '\n]\n');
console.log(`${out.length} airfields`);
