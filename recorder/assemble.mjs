#!/usr/bin/env node
// Builds the published folder: the map, the live recording, and archive days laid over it.
// Usage: node recorder/assemble.mjs --site site --static data --live _live --archive _archive --satellite _satellite --roster _roster --ground _ground --out _site
import fs from 'node:fs';
import path from 'node:path';
import { writeLastKnown } from './lib/lastknown.mjs';
import { countryOf } from './lib/country.mjs';
import { ported } from './roster/ships/ported.mjs';
import { byRadio, nameRows } from './lib/ship-radio.mjs';
import { listDays, readJson, writeJson } from './lib/store.mjs';

const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
const [site, fixed, data, arch, sat, roster, ground, out] = ['site', 'static', 'live', 'archive', 'satellite', 'roster', 'ground', 'out'].map(arg);
// The map is copied as it is. Nothing here builds or changes it, and a map without its page is never published.
if (fs.existsSync(site) && !fs.existsSync(path.join(site, 'index.html')) && fs.readdirSync(site).some((n) => n.endsWith('.html'))) throw new Error('site/ has no index.html');
if (fs.existsSync(site)) fs.cpSync(site, out, { recursive: true });
const dst = path.join(out, 'data');
if (fs.existsSync(fixed)) fs.cpSync(fixed, dst, { recursive: true });
if (fs.existsSync(data)) fs.cpSync(data, dst, { recursive: true, filter: (s) => !/(^|\/)(state|\.git)(\/|$)/.test(path.relative(data, s)) });
if (sat && fs.existsSync(sat)) fs.cpSync(sat, path.join(dst, 'satellite'), { recursive: true, filter: (s) => !['.git', 'state.json'].includes(path.basename(s)) }); // made by satellite.yml
if (roster && fs.existsSync(roster)) fs.cpSync(roster, path.join(dst, 'roster'), { recursive: true, filter: (s) => !['.git', 'state.json'].includes(path.basename(s)) }); // made by roster.yml
if (ground && fs.existsSync(ground)) fs.cpSync(ground, path.join(dst, 'ground'), { recursive: true, filter: (s) => path.basename(s) !== '.git' }); // made by ground.yml
// The full ship list is large, so the map looks live ships up in this small one.
const shipList = readJson(path.join(dst, 'roster', 'ships.json'), null);
if (shipList?.units) writeJson(path.join(dst, 'roster', 'ship-radio.json'), { v: 1, generated: shipList.generated, ships: byRadio(shipList.units) });
if (shipList?.units) writeJson(path.join(dst, 'roster', 'ship-names.json'), { v: 1, generated: shipList.generated, fields: ['country', 'name', 'hull', 'type', 'id', 'article', 'call', 'homePort', 'operator'], ships: nameRows(shipList.units) });
// Every counted ship and submarine at its home port, or in its country's number.
if (shipList?.units) try { writeJson(path.join(dst, 'roster', 'ported.json'), ported(shipList, readJson(path.join(dst, 'roster', 'submarines.json'), null), readJson(new URL('./roster/centres.json', import.meta.url), {}))); }
catch (e) { console.log(`::warning::Ships by home port not updated: ${e.message}`); }

const isAir = (id) => id?.startsWith('ac-');
const oldest = new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
const archived = listDays(arch).filter((d) => d >= oldest);
for (const d of archived) {
  // The archive holds every reading, so it replaces the 5-minute aircraft samples. Ships only exist in the live recording.
  for (let i = 0; i < 24; i++) {
    const h = String(i).padStart(2, '0') + '.json', f = path.join(dst, 'tracks', d, h);
    const a = readJson(path.join(arch, 'tracks', d, h), null), l = readJson(f, null);
    if (!a) continue;
    for (const [id, x] of Object.entries(a.assets)) x.country ||= countryOf(id.slice(3)); // days built before a country was known here
    writeJson(f, { ...a, assets: { ...Object.fromEntries(Object.entries(l?.assets || {}).filter(([id]) => !isAir(id))), ...a.assets } });
  }
  const f = path.join(dst, 'events', d + '.json');
  const final = readJson(path.join(arch, 'events', d + '.json'), []);
  writeJson(f, readJson(f, []).filter((e) => !isAir(e.asset) && e.type !== 'group_lost').concat(final).sort((x, y) => x.t - y.t));
}
try { console.log(`${writeLastKnown(dst, Math.floor(Date.now() / 1000))} aircraft with a last known position`); }
catch (e) { console.log(`::warning::Last known positions not updated: ${e.message}`); }
// Point each loss at its return, which may be in a later day's file.
const days = listDays(dst, 'events').map((d) => [path.join(dst, 'events', d + '.json'), null]);
for (const d of days) d[1] = readJson(d[0], []);
const backOf = new Map(days.flatMap(([, ev]) => ev.filter((e) => e.type === 'signal_returned').map((e) => [e.pair, e])));
for (const [f, ev] of days) {
  let changed = false;
  for (const e of ev) { const b = e.type === 'signal_lost' && backOf.get(e.id); if (b) { e.pair = b.id; e.gapSec = b.gapSec; changed = true; } }
  if (changed) writeJson(f, ev);
}
const idx = path.join(dst, 'index.json');
writeJson(idx, { ...readJson(idx, { v: 1, generated: 0, feeds: {} }), days: listDays(dst), archived, coverage: listDays(dst, 'coverage') });
writeJson(path.join(dst, 'LICENSE.json'), { aircraft: 'Contains data from adsb.lol, available under the Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/). This derived database is offered under the same licence.', airframes: 'Operators and some registrations: plane-alert-db, SDR-Enthusiasts and contributors, Open Database License 1.0. Military owners of civil registrations: FAA Aircraft Registry, public domain.', ships: 'Source: Fintraffic / digitraffic.fi, license CC 4.0 BY. Open Waters AIS volunteer receivers, CC0. Norwegian Coastal Administration and BarentsWatch, NLOD 2.0.', roster: 'Airframes: Mictronics Aircraft Database, Open Data Commons Attribution License 1.0; plane-alert-db, Open Database License 1.0. Aircraft fleet counts and squadron home bases: Wikipedia contributors, CC BY-SA 4.0, articles linked in roster/fleets.json and roster/squadrons.json; roster/based.json is worked out from both. Ships: Wikipedia contributors, CC BY-SA 4.0, articles linked in roster/ships.json; radio numbers, call signs and IMO numbers from Wikidata, CC0.', submarines: 'Fleet lists: Wikipedia contributors, CC BY-SA 4.0. Russian and Chinese sightings: Japan Joint Staff, Public Data License 1.0.', groundForces: 'Equipment, units and strength: Wikipedia contributors, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/); each file links the exact version used. UN peacekeepers: CC BY-IGO. World Bank: CC BY 4.0. CIA World Factbook: public domain.', preparation: 'Hired airliners: adsb.lol, Open Database License 1.0. Internet use: Tor Metrics, CC0. Cloud: NOAA. Waves: PacIOOS, University of Hawaii. Purchase requests: SAM.gov, US government.', satellite: 'Contains modified Copernicus Sentinel data. Land mask: ESA WorldCover 2021, CC BY 4.0.' });
