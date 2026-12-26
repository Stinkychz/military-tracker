#!/usr/bin/env node
// Prints a collected folder in short, to check a run by eye. Usage: node recorder/us/show.mjs <dir>
import path from 'node:path';
import { readJson } from '../lib/store.mjs';
const [r, u, t, i] = ['reports', 'units', 'troops', 'installations'].map((n) => readJson(path.join(process.argv[2], n + '.json'), {}));
console.log(JSON.stringify(r.sources));
const at = (x) => `${x.place} [${x.lat},${x.lon} r${x.radiusKm}]`;
for (const x of r.reports || []) console.log(['R', x.date, x.kind, x.title, at(x), x.units.join('+'), x.ships.map((s) => s.name + ' ' + s.hull).join('+'), x.source].join(' | '));
for (const x of u.units || []) console.log(['U', x.name, x.latest.date, at(x.latest), x.earlier.length].join(' | '));
if (t.countries) console.log('T', t.asOf, t.previousAsOf, t.total, t.previousTotal, [...t.countries].sort((a, b) => b.activeDuty - a.activeDuty).slice(0, 25).map((c) => `${c.name} ${c.activeDuty} (${c.change})`).join('; '), 'MOVES', [...t.countries].sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 12).map((c) => `${c.name} ${c.change}`).join('; '));
console.log('I', i.sites?.length, JSON.stringify(i.sites?.slice(0, 3)));
