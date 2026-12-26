import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkForces, checkGaps, checkMissileSites, checkSites } from '../strategic/check.mjs';
import { estimate, share } from '../strategic/estimate.mjs';
import { parse } from '../strategic/totals.mjs';

const read = async (f) => JSON.parse(await readFile(new URL(`../../data/${f}`, import.meta.url), 'utf8'));
const src = { source: 'S', url: 'https://example.org/a', asOf: '2026-03-01' };
const w = { low: 100, high: 150, basis: 'published', meaning: 'present', how: 'Estimate.', ...src };
const site = { id: 'a', name: 'Base', country: 'US', operator: 'US', kind: 'nuclear-storage', lat: 48, lon: -101, radiusKm: 5, precision: 'site', place: 'P', note: 'N', positionFrom: 'Wikipedia', warheads: w, ...src };
const sites = (o) => checkSites([{ ...site, ...o }], '2026-12-26');

test('the published files pass every rule', async () => {
  const [s, f] = [await read('nuclear-sites.json'), await read('nuclear-forces.json')];
  assert.deepEqual(checkSites(s), []);
  assert.deepEqual(checkForces(f), []);
  // No country's sites may be given more warheads than its whole inventory.
  for (const { country, total } of f) {
    const low = s.filter((x) => x.operator === country).reduce((n, x) => n + (x.warheads?.low || 0), 0);
    assert.ok(low <= total, `${country}: ${low} of ${total}`);
  }
});

test('a nuclear site needs a dated, sourced number or a stated reason for none', () => {
  assert.deepEqual(sites({}), []);
  assert.match(sites({ warheads: null })[0], /warheadsNote/);
  assert.deepEqual(sites({ warheads: null, warheadsNote: 'Only a national total is published.' }), []);
  assert.deepEqual(sites({ warheads: { ...w, high: null } }), []);
  assert.match(sites({ warheads: { ...w, low: 200 } })[0], /low to high/);
  assert.match(sites({ warheads: { ...w, basis: 'guess' } })[0], /basis/);
  assert.match(sites({ warheads: { ...w, url: '' } })[0], /warheads url/);
});

test('records without a real date, place or unique id are refused', () => {
  assert.match(sites({ asOf: '2026-02-30' })[0], /real date/);
  assert.match(sites({ asOf: '2099-01-01' })[0], /future/);
  assert.match(sites({ lat: 0, lon: 0 })[0], /position/);
  assert.match(checkSites([site, site])[0], /twice/);
});

const row = (...c) => `<tr>${c.map((x) => `<td>${x}</td>`).join('')}</tr>`;
const names = ['Russia', 'United States', 'France', 'China', 'United Kingdom', 'Israel', 'Pakistan', 'North Korea'];
const page = (india, head = 'Deployed Strategic') => `<h2>Status of World Nuclear Forces, 2026</h2><table>${row('Country', head, 'Deployed Nonstrategic', 'Reserve/Nondeployed', 'Military Stockpile<sup>(a)</sup>', 'Total Inventory(b)')}
${names.map((n) => row(n, '1,000(c)', 'n.a.', '500', '1,500', '2,000(f)')).join('')}${india}</table>`;

test('the national table is read, and a sum that does not match is said so', () => {
  const got = parse(page(row('India', '0', 'n.a.', '178', '190', '190(q)')), '2026-12-26');
  assert.equal(got.length, 9);
  const { deployed, stored, stockpile, retired, total, asOf } = got[0];
  assert.deepEqual([deployed, stored, stockpile, retired, total, asOf], [1000, 500, 1500, 500, 2000, '2026-01-01']);
  assert.match(got[8].sumNote, /178, not 190/);
  assert.deepEqual(checkForces(got, '2026-12-26'), []);
});

test('a changed page stops the update instead of publishing wrong numbers', () => {
  const india = row('India', '0', 'n.a.', '178', '190', '190');
  assert.throws(() => parse(page(india, 'Warheads'), '2026-12-26'), /columns changed/);
  assert.throws(() => parse(page(''), '2026-12-26'), /8 of 9/);
  assert.throws(() => parse(page(row('India', 'many', 'n.a.', '1', '1', '1')), '2026-12-26'), /not a number/);
});

test('splitting a pool evenly covers every site whose count is published', () => {
  // Published in the FAS Nuclear Notebooks: US bombs in Europe, US bomber bases, Moscow's missile defense sites.
  const known = [[100, [[10, 15], [10, 15], [10, 15], [10, 15], [20, 30], [20, 30]]], [300, [[200, 200], [100, 100]]], [68, [[12, 12], [12, 12], [12, 12], [16, 16], [16, 16]]]];
  for (const [pool, counts] of known) for (const [low, high] of counts) {
    const s = share(pool, 1, counts.length);
    assert.ok(s.low <= low && high <= s.high, `${low}-${high} is outside ${s.low}-${s.high}`);
  }
});

test('estimates fill only the gaps, follow the totals and stay believable', async () => {
  const [sites, forces] = [await read('nuclear-sites.json'), await read('nuclear-forces.json')];
  const out = estimate(sites, forces);
  assert.deepEqual(checkSites(out), []);
  for (const [i, s] of sites.entries()) if (s.warheads && s.warheads.high !== null) assert.deepEqual(out[i], s);
  const filled = out.filter((s) => s.warheads?.basis === 'modelled');
  assert.ok(filled.length > 60);
  for (const { country, total } of forces) {
    const n = out.filter((s) => s.operator === country).reduce((a, s) => a + (s.warheads?.likely || s.warheads?.low || 0), 0);
    assert.ok(n <= total * 1.02, `${country}: ${n} of ${total}`);
  }
  const store = (f) => estimate(sites, f).find((s) => s.id === 'nuc-ru-mozhaysk').warheads.likely;
  assert.ok(store(forces.map((f) => ({ ...f, stored: f.stored * 2 }))) > store(forces));
});

test('missile sites pass every rule, and a unit that moves is never a point', async () => {
  const list = await read('missile-sites.json');
  assert.deepEqual(checkMissileSites(list), []);
  const one = list.find((x) => x.mobile);
  assert.match(checkMissileSites([{ ...one, radiusKm: 5 }])[0], /at least 25 km/);
  assert.match(checkMissileSites([{ ...one, precision: 'site' }])[0], /at least 25 km/);
  assert.match(checkMissileSites([{ ...one, asOf: undefined }])[0], /real date/);
});

test('gaps are stated, their counts match the list, and no Ukrainian unit is located', async () => {
  const gaps = await read('missile-gaps.json'), sites = await read('missile-sites.json');
  assert.deepEqual(checkGaps(gaps), []);
  assert.equal(gaps.find((g) => g.country === 'UA').why, 'withheld');
  assert.equal(sites.filter((s) => s.operator === 'UA').length, 0);
  const bases = (country, re = /./) => sites.filter((s) => s.operator === country && s.kind === 'missile-base' && re.test(s.system)).length;
  assert.equal(gaps.find((g) => g.id === 'gap-kp-bases').listed, bases('KP'));
  assert.equal(gaps.find((g) => g.id === 'gap-ru-iskander').listed, bases('RU', /Iskander/));
});
