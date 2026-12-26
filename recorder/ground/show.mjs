#!/usr/bin/env node
// Prints a readable summary of what was collected, so a person can check it. Usage: node recorder/ground/show.mjs <dir>
import path from 'node:path';
import { readJson } from '../lib/store.mjs';
const dir = process.argv[2], load = (n) => readJson(path.join(dir, n + '.json'), null);
const [people, gear, units, abroad, cover, status] = ['people', 'equipment', 'units', 'abroad', 'coverage', 'status'].map(load);
console.log('STATUS', JSON.stringify(status?.sources));
for (const c of people?.countries || []) console.log('PEOPLE', c.country, c.noRegularForces ? 'no regular forces' : '', c.estimates.map((e) => `${e.kind} ${e.lo}${e.hi !== e.lo ? '-' + e.hi : ''} (${e.year}, ${e.source.split(/[ ,]/)[0]})`).join('; '));
for (const [k, e] of Object.entries(gear?.countries || {})) if (e) console.log('GEAR', k, Object.entries(e.totals).map(([c, t]) => `${c} ${t.n}${t.stored ? ` +${t.stored} stored` : ''} [${t.types} types, ${t.unknown} unknown, ${t.oldest}-${t.newest}]`).join('; '), e.tanksSecondSource ? `| tanks elsewhere ${e.tanksSecondSource.lo}-${e.tanksSecondSource.hi}, ${e.tanksSecondSource.unknown} unknown` : '');
for (const k of ['UA', 'RU', 'PL', 'US', 'IN']) for (const i of (readJson(path.join(dir, 'equipment', k + '.json'), null)?.items || []).filter((x) => ['tank', 'ifv', 'spg'].includes(x.kind))) console.log('ITEM', k, JSON.stringify(i));
for (const u of (units?.units || []).filter((_, n) => n % 40 === 0)) console.log('UNIT', u.country, u.name, '|', u.type, '|', u.size, '|', u.home, '|', u.lat, u.lon, u.precision, u.baseCountry);
console.log('UNITS LEFT OUT', units?.read, JSON.stringify(units?.leftOut));
for (const d of (abroad?.deployments || []).filter((x) => x.n >= 300)) console.log('ABROAD', d.country, d.n, d.where, d.mission, d.asOf, d.source);
console.log('MISSING', JSON.stringify(cover?.missing), 'NONE', JSON.stringify(cover?.noRegularForces));
console.log('COVERAGE', JSON.stringify(cover?.world));
