#!/usr/bin/env node
// Lists military airfields from OurAirports (public domain) for the countries given. Run by hand; the result is checked in.
// Usage: node recorder/bases/from-ourairports.mjs --csv airports.csv --runways runways.csv --countries IR,IL,... --known bases.json --skip skip.json [--add add.json] --out data/bases-x.json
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

const countries = new Set(arg('countries').split(',')), known = read(arg('known')), skip = read(arg('skip'));
// Airfields the name rule misses, and corrections: {ident: {name, type, operator, note}}, every field optional.
const add = process.argv.includes('--add') ? read(arg('add')) : {};
// Length says what can operate there: loaded tankers and airlifters need far more than a trainer.
const longest = {};
for (const r of parseCsv(fs.readFileSync(arg('runways'), 'utf8'))) if (r.closed !== '1') longest[r.airport_ident] = Math.max(longest[r.airport_ident] || 0, Math.round(r.length_ft * 0.3048));
const out = [];
for (const r of parseCsv(fs.readFileSync(arg('csv'), 'utf8'))) {
  if (!countries.has(r.iso_country) || !/_airport$/.test(r.type) || skip[r.ident]) continue;
  // A bare local code with no article is often an abandoned strip, so it needs one or the other.
  const fix = add[r.ident];
  if (!fix && !r.wikipedia_link && ![r.icao_code, r.gps_code, r.ident].some((c) => /^[A-Z]{4}$/.test(c))) continue;
  const alias = MIL.test(r.name) ? null : r.keywords.split(',').map((k) => k.trim()).find((k) => /\w+ .*(air ?base|air force|naval|navy)/i.test(k) && !/^RAF /.test(k));
  if (!fix && !MIL.test(r.name) && !alias) continue;
  const name = alias ? `${alias} (${r.name})` : r.name.replace(/ {2,}/g, " ");
  const b = { id: `oa-${r.ident.toLowerCase()}`, name, country: r.iso_country, operator: r.iso_country, type: /naval|navy|\bINS\b/i.test(alias || r.name) ? 'naval' : /\barmy/i.test(alias || r.name) ? 'army' : 'air', lat: +(+r.latitude_deg).toFixed(4), lon: +(+r.longitude_deg).toFixed(4) };
  if (known.some((k) => km(k, b) < 5)) continue;
  b.note = r.scheduled_service === 'yes' ? 'Military airfield that shares its runway with a civil airport.' : 'Listed as a military airfield. The list does not say how busy it is or who uses it today.';
  Object.assign(b, fix);
  if (longest[r.ident] > 0) { b.runwayM = longest[r.ident]; b.note += ` Longest runway about ${b.runwayM.toLocaleString('en-US')} m.`; }
  out.push({ ...b, source: 'OurAirports', url: `https://ourairports.com/airports/${encodeURIComponent(r.ident)}/` });
}
out.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
fs.writeFileSync(arg('out'), '[\n' + out.map((b) => JSON.stringify(b)).join(',\n') + '\n]\n');
console.log(`${out.length} airfields`);
