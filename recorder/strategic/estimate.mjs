#!/usr/bin/env node
// Works out a warhead range for nuclear sites where nobody publishes one, from the national totals and published counts
// of launchers. Runs on every recording after the site folder is built, so it follows the totals without anyone's help.
// Usage: node recorder/strategic/estimate.mjs --data _site/data
import path from 'node:path';
import { readJson, writeJson } from '../lib/store.mjs';
import { checkSites } from './check.mjs';

// A pool of warheads known to be spread over some sites is split by weight. The real split is unknown, so each site's
// range runs from a third to three times its share, never above the whole pool. recorder/test/strategic.test.mjs tries this on published counts.
export const SPREAD = 3;
export function share(pool, weight, all) {
  const likely = pool * weight / all;
  return { low: round(likely / SPREAD), likely: round(likely), high: round(Math.min(pool, likely * SPREAD)) };
}
// Two figures at most: anything finer would look more certain than it is.
const round = (n) => { const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(n, 1))) - 1); return Math.round(n / step) * step; };

// Fixed numbers below are from the FAS Nuclear Notebook on each country; `f` is that country's row in nuclear-forces.json.
const RU_STORES = { borisoglebsk: 1, chebsara: 1, dodonovo: 1, golovchino: 1, karabash: 1, korfovsky: 1, krasnoarmeyskoye: 1, mozhaysk: 1, olenegorsk: 1, rzhanitsa: 1, selikhino: 1, zalari: 1, lesnoy: 1, trekhgorny: 1, snezhinsk: 1, zaozyorsk: 0.5, severomorsk: 0.5, shchukozero: 0.5, chazhma: 0.5 };
const evenly = (...ids) => Object.fromEntries(ids.map((i) => [i, 1]));
const split = (country, sites, meaning, pool, how) => ({ country, sites, meaning, pool, how });
const POOLS = [
  split('RU', RU_STORES, 'present', (f) => f.stored + f.retired - 68, 'Russia\'s stored and retired warheads, split over the listed stores, with naval stores counted at half. The 68 kept for Moscow\'s missile defense are left out.'),
  split('RU', evenly('engels', 'ukrainka'), 'present', () => 200, 'About 200 bomber weapons are thought to be stored at Engels and Ukrainka together, split evenly.'),
  split('US', { 'swf-pacific': 8, 'swf-atlantic': 6 }, 'present', () => 950, 'About 950 spare submarine warheads (1,920 in all, less 970 on submarines), split by how many submarines each base has.'),
  split('FR', evenly('istres', 'avord', 'saint-dizier'), 'present', () => 50, 'About 50 air-launched warheads kept at three air bases, split evenly.'),
  split('CN', { 611: 1, 625: 1, 626: 1, 646: 1, 654: 1, 666: 1, 647: 0.5, 665: 0.5 }, 'assigned', () => 100, 'About 100 warheads for DF-26 missiles, split over the brigades that have them, with uncertain ones counted at half. They are probably kept in storage.'),
  split('CN', { hami: 110, yumen: 120, ordos: 90 }, 'assigned', () => 30, 'About 30 warheads thought to be loaded over three new silo fields, split by number of silos.'),
  split('IN', { jodhpur: 1, a: 1, b: 1, c: 1, d: 1 }, 'present', (f) => f.stockpile, 'India\'s warheads split over the five storage places in the 2014 list, most of them at unknown locations.'),
  split('IN', { jalandhar: 1, a: 1, b: 1, c: 1 }, 'assigned', () => 24, 'About 24 warheads for Prithvi missiles, split over four possible places. They are probably kept in storage.'),
  split('PK', { gujranwala: 1, khuzdar: 1, 'pano-aqil': 1, sargodha: 1, a: 1, b: 1, c: 1, d: 0.5 }, 'assigned', () => 114, 'About 114 warheads for land missiles, not counting those for Akro, split over the other seven or eight missile garrisons.'),
  split('PK', evenly('masroor', 'a'), 'assigned', () => 36, 'About 36 warheads for Mirage jets at two air bases, split evenly.'),
  split('PK', evenly('fatehjang', 'tarbela', 'a', 'b', 'c', 'd', 'e'), 'present', (f) => f.stockpile, 'Pakistan\'s warheads split over the seven possible storage places in the 2014 list.'),
  split('IL', evenly('nevatim', 'tel-nof'), 'assigned', (f) => f.stockpile - 38, 'Israel\'s warheads, less about 38 for Jericho missiles, split over two air bases.'),
];
// Sites whose number follows from what is left over, or from launchers that may or may not be ready. [low, high]
const REST = [
  ['us-kirtland', 'present', (f) => { const reserve = f.stored - 950; return [2 * reserve, reserve + f.retired]; }, 'What is left of US warheads once deployed ones and spare submarine warheads are taken off. The low figure follows from FAS saying most warheads here are retired.'],
  ['us-pantex', 'present', (f) => [0, f.retired - (f.stored - 950)], 'Retired US warheads that would not fit the estimate for Kirtland.'],
  ['gb-burghfield', 'present', (f) => [0, f.stored], 'Shares the warheads outside the ready force with Coulport.'],
  ['fr-valduc', 'present', (f) => [0, f.retired], 'French warheads that may still be waiting to be dismantled.'],
  ['fr-guenvenez', 'present', () => [0, 48], 'Up to one submarine\'s load: 16 missiles with about three warheads each. They are also counted at Île Longue.'],
  ['cn-baoji', 'present', (f) => [Math.round(f.stored / 2), f.stored], 'Half to all of China\'s warheads that are not deployed. FAS thinks the vast majority are in central storage.'],
  ['cn-612', 'assigned', () => [0, 12], 'Up to 12 launchers with one warhead each, if the brigade has the nuclear missile.'],
  ['cn-621', 'assigned', () => [0, 12], 'Up to 12 launchers with one warhead each, if the brigade has the nuclear missile.'],
  ['cn-645', 'assigned', () => [0, 36], 'Up to 12 launchers with three warheads each, if the brigade has the DF-41.'],
  ['cn-634', 'assigned', () => [0, 12], '12 silos with one large warhead each, once finished.'],
  ['cn-662', 'assigned', () => [0, 12], '12 silos with one large warhead each, once finished.'],
  ['cn-jianggezhuang', 'present', () => [0, 12], 'None normally; at most one visiting submarine\'s load.'],
  ['ru-vypolzovo', 'assigned', () => [0, 72], '18 Yars launchers with up to four warheads each, once the change of missiles is finished.'],
  ['in-gwalior', 'assigned', () => [0, 32], 'Up to 32 Mirage jets with one bomb each. The bombs are probably kept elsewhere.'],
  ['in-ambala', 'assigned', () => [0, 16], 'Up to 16 Jaguar jets, here and at Gorakhpur, with one bomb each. The bombs are probably kept elsewhere.'],
  ['in-gorakhpur', 'assigned', () => [0, 16], 'Up to 16 Jaguar jets, here and at Ambala, with one bomb each. The bombs are probably kept elsewhere.'],
  ['in-varsha', 'assigned', () => [0, 24], 'All 24 warheads for India\'s submarines, if they are based here once it is finished.'],
  ['gb-lakenheath', 'present', () => [0, 20], 'The 2026 FAS figure for US bombs in Europe is up to 20 higher than before the United Kingdom was added as a possible site.'],
];

/** Returns the sites with a modelled range wherever no better number exists. Published and derived numbers stay. */
export function estimate(sites, forces) {
  const force = new Map(forces.map((f) => [f.country, f])), model = new Map();
  for (const p of POOLS) {
    const f = force.get(p.country); if (!f) continue;
    const pool = p.pool(f), all = Object.values(p.sites).reduce((a, b) => a + b, 0);
    if (pool > 0) for (const [id, w] of Object.entries(p.sites)) model.set(`nuc-${p.country.toLowerCase()}-${id}`, [share(pool, w, all), p.meaning, p.how, f]);
  }
  for (const [id, meaning, fn, how] of REST) {
    const f = force.get(id.slice(0, 2).toUpperCase()); if (!f) continue;
    const [low, high] = fn(f).map(round);
    if (low >= 0 && high >= low) model.set(id === 'gb-lakenheath' ? 'nuc-lakenheath' : 'nuc-' + id, [{ low, high }, meaning, how, f]);
  }
  return sites.map((s) => {
    const m = model.get(s.id);
    if (!m || (s.warheads && s.warheads.high !== null)) return s; // "at least" is the one published form a range improves on
    const [n, meaning, how, f] = m;
    return { ...s, warheads: { ...n, basis: 'modelled', meaning, how: `Our estimate, not a published number. ${how}`, asOf: f.asOf, source: 'Tracker estimate from FAS figures', url: f.url } };
  });
}

if (import.meta.url === 'file://' + path.resolve(process.argv[1] || '')) {
  const dir = process.argv[process.argv.indexOf('--data') + 1], file = path.join(dir, 'nuclear-sites.json');
  const sites = readJson(file, null), forces = readJson(path.join(dir, 'nuclear-forces.json'), null);
  if (!sites || !forces) throw new Error('nuclear-sites.json or nuclear-forces.json is missing');
  const out = estimate(sites, forces), bad = checkSites(out);
  if (bad.length) { console.log(`::warning::Warhead estimates left out: ${bad.slice(0, 3).join('; ')}`); process.exit(1); }
  writeJson(file, out);
  console.log(`Nuclear sites: ${out.filter((s) => s.warheads).length} of ${out.length} with a number, ${out.filter((s) => s.warheads?.basis === 'modelled').length} of them estimated here`);
}
