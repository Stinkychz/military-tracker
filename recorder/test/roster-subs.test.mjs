import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tables } from '../subs/wikitable.mjs';
import { build, readList, run, sightings, statusFrom } from '../subs/roster.mjs';

const PAGE = `== Submarines ==
=== Attack ===
{| class="wikitable"
! Class !! Boat !! {{Tooltip|No.|Pennant number}} !! Commissioned !! Homeport !! Note
|-
! colspan="6" | (3 active) + (1 on order)
|-
| rowspan="2" | {{sclass|Akula|submarine|4}} || [[Russian submarine Magadan|''Magadan'']] || {{hs|K-0331}}K-331 || 1990 || rowspan="3" | [[Clyde]] || Undergoing refit<ref>a | b</ref>
|-
| {{ship|Russian submarine|Pantera||2}} || K-317 || 1990 || In reserve
|-
| Kilo-class || ''Magadan'' || B-602 || {{dts|2021|10|12}} || Active; another boat was decommissioned
|-
! colspan="6" | On order (1)
|-
| Kilo-class || ''Mozhaysk'' || || 2030 || || Under construction
|-
| Romeo || || || || || 
|}
{| class="wikitable"
! Class !! Number in service
|-
! colspan="2" | In reserve
|-
| Type 035G || Up to 10
|}`;
const NAVY = { country: 'RU', page: 'Boats', tables: [{ in: '^Submarines' }] };

test('merged cells, templates, links and references read as plain cells', () => {
  const rows = tables(PAGE)[0].rows;
  assert.deepEqual(rows[0].cells.slice(0, 3), ['Class', 'Boat', 'No.']);
  assert.deepEqual(rows[2].cells, ['Akula-class submarine', 'Magadan', 'K-331', '1990', 'Clyde', 'Undergoing refit']);
  assert.deepEqual(rows[3].cells.slice(0, 5), ['Akula-class submarine', 'Pantera', 'K-317', '1990', 'Clyde']);
});

test('boats keep their state, and a class with only a number is a count, not a boat', () => {
  const { units, fleets } = readList(NAVY, PAGE);
  assert.deepEqual(units.map((u) => [u.name, u.hull, u.status, u.commissioned]), [['Magadan', 'K-331', 'active', '1990'], ['Pantera', 'K-317', 'reserve', '1990'], ['Magadan', 'B-602', 'active', '2021'], ['Mozhaysk', '', 'building', null]]);
  assert.deepEqual(fleets.map((f) => [f.class, f.count, f.countText, f.status]), [['Type 035G', 10, 'Up to 10', 'reserve']]);
  assert.equal(units[0].homePort.lat, 56.0661);
  assert.equal(statusFrom('Planned to be decommissioned by 2027', 'active'), 'active');
  assert.equal(statusFrom('Hit and heavily damaged', 'active'), 'unknown');
});

test('a sighting goes to the right boat, and never to one of two with the same name', () => {
  const part = { source: 'x', url: 'https://en.wikipedia.org/x', asOf: '2026-12-01', ...readList(NAVY, PAGE) };
  const at = { country: 'RU', type: 'sub', lat: 50, lon: 150, radiusKm: 5, place: 'p', status: 'port', source: 's', url: 'https://a.b/c' };
  const seen = sightings({ checked: [{ ...at, name: 'Magadan', hull: 'B-602', asOf: '2026-10-01', track: [{ lat: 51, lon: 151, place: 'q', date: '2026-09-01', url: 'https://a.b/d' }] }, { ...at, name: 'Magadan', hull: '', asOf: '2026-12-01' }] });
  const { units, coverage } = build({ RU: { parts: [part] } }, seen, 'now');
  assert.deepEqual(units.map((u) => u.last?.t || null), [null, null, '2026-10-01', null]);
  assert.equal(units[2].id, 'sh-ru-b-602');
  assert.equal(new Set(units.map((u) => u.id)).size, units.length);
  assert.deepEqual([coverage[0].listed, coverage[0].building, coverage[0].located], [13, 1, 1]);
});

test('Japanese releases give unnamed sightings, once each; US reports count only when a boat arrived or left', () => {
  const url = 'https://www.mod.go.jp/js/pdf/2026/p20260814_04.pdf';
  const base = { published: '2026-08-14', country: 'RU', what: ['Kilo-class submarine'], strait: { place: 'Strait', lat: 24.4, lon: 123.4, radiusKm: 35 }, sightings: null };
  const s = sightings({ checked: [{ country: 'RU', name: 'Kilo', lat: 1, lon: 1, asOf: '2026-08-13', url: url.replace('.pdf', 'e.pdf') }], japan: [{ ...base, url }, { ...base, url: 'https://x.jp/2.pdf' }, { ...base, url: 'https://x.jp/3.pdf', what: ['Submarine rescue ship'] }],
    us: [{ lat: 1, lon: 2, precision: 'port', move: 'arrived', date: '2026-12-01', ships: [{ hull: 'SSN-776', name: 'USS Hawaii' }, { hull: 'DDG-1', name: 'x' }] }, { lat: 1, lon: 2, move: null, date: '2026-12-01', ships: [{ hull: 'SSN-1' }] }] });
  assert.deepEqual(s.map((x) => [x.t, x.hull]), [['2026-12-01', 'SSN-776'], ['2026-08-14', null], ['2026-08-13', null]]);
});

test('a release published days after a checked arrival does not replace its date', () => {
  const s = sightings({ checked: [{ country: 'US', name: 'USS Oregon', hull: 'SSN-793', lat: 36.945, lon: -76.313, asOf: '2026-12-18', url: 'https://a.b/1' }], us: [{ lat: 36.95, lon: -76.33, move: 'arrived', date: '2026-12-21', ships: [{ hull: 'SSN-793' }] }, { lat: 56, lon: -4.8, move: 'arrived', date: '2026-12-22', ships: [{ hull: 'SSN-793' }] }] });
  assert.deepEqual(s.map((x) => x.t), ['2026-12-22', '2026-12-18']);
});

test('a damaged page or a failed download keeps the last good list', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subs-')), o = { stateFile: path.join(dir, 's.json'), fixed: dir, live: dir, out: dir, navies: [NAVY], force: true };
  const page = (text) => async () => ({ ok: true, json: async () => ({ query: { pages: [{ title: 'Boats', revisions: [{ revid: 7, timestamp: '2026-12-01T00:00:00Z', slots: { main: { content: text } } }] }] } }) });
  assert.equal((await run({ ...o, fetchImpl: page(PAGE) })).roster.units.length, 4);
  const cut = await run({ ...o, fetchImpl: page(PAGE.slice(0, PAGE.indexOf('|-\n| {{ship')) + '\n|}') });
  assert.equal(cut.roster.units.length, 4);
  assert.match(Object.values(cut.roster.errors)[0], /older list is kept/);
  const down = await run({ ...o, fetchImpl: async () => ({ ok: false, status: 429 }) });
  assert.equal(down.roster.units.length, 4);
  assert.equal(down.roster.errors.all, 'HTTP 429');
});

test('a Status column decides, even beside a Service column', () => {
  const page = `== Units ==\n{| class="wikitable"\n! Ship name !! Commissioned !! Service !! Status\n|-\n| Östergötland || 1989 || 1st Flotilla || Refitted 2004, Decommissioned 2021\n|-\n| Leased || 1989 || 1st Flotilla || Refitted 2003, Active and to be leased while new boats are ordered\n|}`;
  assert.deepEqual(readList({ country: 'SE', tables: [{ in: 'Units', class: 'A17' }] }, page).units.map((u) => [u.name, u.status]), [['Leased', 'active']]);
});

test('every navy in the settings has a page or a checked list, and every rule is a valid pattern', () => {
  for (const n of JSON.parse(fs.readFileSync(new URL('../subs/navies.json', import.meta.url)))) {
    assert.match(n.country, /^[A-Z]{2}$/);
    if (n.fixed) assert.ok(n.url.startsWith('https://') && n.asOf && n.units.length + n.fleets.length);
    else for (const t of n.tables) for (const k of ['in', 'only', 'skip']) if (t[k]) new RegExp(t[k], 'i');
  }
});
