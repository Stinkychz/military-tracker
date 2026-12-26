import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { matchConflict, parseDay, placeFor, plain, run } from '../conflicts/collect.mjs';

// Shortened from the real page for 24 and 25 December 2026.
const DAY = `{{Current events|content=
'''Armed conflicts and attacks'''
*[[Middle Eastern crisis (2023–present)|Middle Eastern crisis]]
**[[Yemeni civil war (2014–present)|Yemeni civil war]]
***[[2026 Yemen offensives]], [[Siege of Taiz]]
****The [[Houthis]] attempt to storm [[Taiz]] after capturing a peak. [https://www.timesofisrael.com/x/ (''The Times of Israel'')]
*[[Aftermath of the Syrian civil war]]
**Three people are killed in a [[car bomb]]ing in [[Mezzeh]], [[Damascus]], [[Syria]]. [https://www.aljazeera.com/a (Al Jazeera)] [http://plain.example/x (Old)]
*Drones attack ships less than {{cvt|30|km|mi|abbr=on}} from [[Sulina]]. [https://www.aljazeera.com/b (Al Jazeera)]

'''Arts and culture'''
*Not a conflict. [https://example.org/ (X)]
}}`;
const COORDS = { Mezzeh: [33.503, 36.258, 'city'], Damascus: [33.513, 36.309, 'city'], Syria: [35, 38, 'country'], Taiz: [13.58, 44.02, 'city'], Sulina: [45.159, 29.653, 'city'] };
const NOW = Date.UTC(2026, 11, 26, 12);

function fake({ failDays = false } = {}) {
  return async (u) => {
    const p = new URL(u).searchParams;
    if (p.get('action') === 'parse') {
      if (failDays) return new Response('no', { status: 503 });
      const body = p.get('page').endsWith('December 24') ? { parse: { wikitext: DAY } } : { error: { code: 'missingtitle' } };
      return Response.json(body);
    }
    const pages = p.get('titles').split('|').map((title) => {
      const c = COORDS[title];
      return c ? { title, coordinates: [{ lat: c[0], lon: c[1], type: c[2] }] } : { title };
    });
    return Response.json({ query: { pages } });
  };
}

test('keeps only the conflict section, with topics and https sources', () => {
  const items = parseDay(DAY, '2026-12-24', 'https://en.wikipedia.org/x');
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((i) => i.conflictId), ['yemen-saudi', 'syria', null]);
  assert.deepEqual(items[0].topic, ['Middle Eastern crisis', 'Yemeni civil war', '2026 Yemen offensives, Siege of Taiz']);
  assert.deepEqual(items[1].sources, [{ source: 'Al Jazeera', url: 'https://www.aljazeera.com/a' }]);
  assert.equal(items[2].text, 'Drones attack ships less than 30 km from Sulina.');
});
test('topic headings from an earlier branch do not leak', () => {
  assert.deepEqual(parseDay(DAY, 'd', 'p')[1].topic, ['Aftermath of the Syrian civil war']);
});
test('South Sudan and Sudan stay apart', () => {
  assert.equal(matchConflict(['Ethnic violence in South Sudan'], ''), 'south-sudan');
  assert.equal(matchConflict(['Sudanese civil war (2023–present)'], ''), 'sudan');
});
test('markup is removed', () => assert.equal(plain("'''[[A|b]]'''<ref>x</ref> {{small|{{x}}}}c"), 'b c'));
test('no known place means no position, never a country centre', () => {
  assert.equal(placeFor(['Syria'], { Syria: { lat: 35, lon: 38, type: 'country' } }).lat, null);
});
test('nationalities, countries without a type and organisations are never pinned', () => {
  const at = (lat, lon, type = '') => ({ lat, lon, type });
  const c = { Egypt: at(27, 30), Syria: at(35, 38), Yemen: at(15.3, 44.2), Chad: at(15, 19), 'Lake Chad': at(13.1, 14.5, 'waterbody'), Riyadh: at(24.64, 46.72), 'Royal Saudi Air Force': at(24.7, 46.7, 'landmark') };
  assert.equal(placeFor(['Egypt', 'Syria', 'Riyadh', 'Saudi Arabia'], c).place, 'Riyadh');
  assert.equal(placeFor(['Chad', 'Lake Chad'], c).place, 'Lake Chad');
  assert.equal(placeFor(['Yemen', 'Royal Saudi Air Force'], c).lat, null);
  assert.equal(placeFor(['Houthis', 'Taiz', 'Yemen'], c).place, 'Taiz');
});
test('run writes, skips when recent, and keeps old data on failure', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'c-'));
  const o = { state: join(dir, 's/state.json'), out: join(dir, 'out') };
  assert.equal((await run({ ...o, now: NOW, fetchImpl: fake() })).reports, 3);
  const read = async () => JSON.parse(await readFile(join(o.out, 'latest.json'), 'utf8'));
  const first = await read();
  assert.equal(first.reports[1].place, 'Mezzeh');
  assert.deepEqual(first.lastReport.syria, { date: '2026-12-24', last7Days: 1 });
  assert.equal((await run({ ...o, now: NOW + 60e3, fetchImpl: fake() })).skipped, true);
  const bad = await run({ ...o, now: NOW + 2 * 36e5, fetchImpl: fake({ failDays: true }) });
  assert.equal(bad.errors.length, 4);
  const after = await read();
  assert.equal(after.reports.length, 3);
  assert.equal(after.lastOk, first.lastOk);
});

test('compiled conflict files are complete and consistent', async () => {
  const load = async (f) => JSON.parse(await readFile(new URL(`../../data/${f}`, import.meta.url), 'utf8'));
  const conflicts = await load('conflicts.json'), events = await load('conflict-events.json');
  const ids = new Set(conflicts.map((c) => c.id));
  assert.equal(ids.size, conflicts.length);
  assert.equal(new Set(events.map((e) => e.id)).size, events.length);
  const spot = (r, at) => assert.ok(Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180 && r.radiusKm > 0, at);
  for (const c of conflicts) {
    assert.ok(['war', 'active', 'ceasefire', 'tension'].includes(c.status), c.id);
    assert.ok(c.zones.length && c.sources.length && c.asOf, c.id);
    c.zones.forEach((z) => spot(z, c.id));
    c.sources.forEach((s) => assert.match(s.url, /^https:\/\//, c.id));
  }
  for (const e of events) {
    assert.ok(ids.has(e.conflictId), e.id);
    assert.match(e.date, /^\d{4}-\d\d-\d\d$/, e.id);
    assert.match(e.url, /^https:\/\//, e.id);
    spot(e, e.id);
  }
});
