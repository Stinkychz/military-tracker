// Made-up readings only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { warningSigns } from '../signs.mjs';
import { collect } from '../../recorder/signs/collect.mjs';
const watch = JSON.parse(fs.readFileSync(new URL('../watch.json', import.meta.url))).situations, now = Date.parse('2026-12-31T00:00:00Z') / 1000, DAY = 86400, iso = (t) => new Date(t * 1000).toISOString();
const ok = { now, forces: [{ situation: 'cuba', kind: 'bomber', count: 0 }, { situation: 'cuba', kind: 'fighter', count: 0 }], assets: new Map(), ships: [], clues: [], sensors: { sources: { airports: { ok: now - 600 } } }, official: { sources: { airspace: { lastOk: iso(now - 600) } } },
  readings: { internet: { readings: [{ t: now - 7200, share: 1, addresses: 190464 }] } } };
const state = (id, c = {}) => warningSigns(watch, { ...ok, ...c }).find((s) => s.id === id)?.state;
test('jets: a bomber nearby or four new fighters', () => {
  assert.equal(state('cuba-jets'), 'not_seen');
  assert.equal(state('cuba-jets', { assets: new Map([['ac-1', { type: 'B52', country: 'US', p: [[now - 3600, 23.5, -81, 30000]] }]]) }), 'seen');
  assert.equal(state('cuba-jets', { assets: new Map([['ac-1', { type: 'B52', country: 'US', p: [[now - 3600, 48, -101, 30000]] }]]) }), 'not_seen');
  assert.equal(state('cuba-jets', { forces: [ok.forces[0], { situation: 'cuba', kind: 'fighter', count: 4 }] }), 'seen');
});
test('airspace: a new notice, silent airports, fewer flights, or no answer', () => {
  const clue = (o) => [{ supports: true, time: iso(now - DAY), label: 'l', value: 'v', source: 's', url: 'https://a', ...o }];
  assert.equal(state('cuba-airspace'), 'not_seen');
  assert.equal(state('cuba-airspace', { clues: clue({ kind: 'airspace_warning', situation: 'cuba' }) }), 'seen');
  assert.equal(state('cuba-airspace', { clues: clue({ kind: 'airports', place: 'Iran' }) }), 'not_seen');
  assert.equal(state('cuba-airspace', { clues: clue({ kind: 'airports', place: 'Cuba' }) }), 'seen');
  const eu = (label) => ({ clues: clue({ kind: 'flight_ban', situation: 'cuba', supports: false, label }) });
  assert.equal(state('cuba-airspace', eu('New EU warning to airlines: Cuba')), 'seen'); assert.equal(state('cuba-airspace', eu('EU warning to airlines: Cuba')), 'not_seen');
  assert.equal(state('cuba-airspace', { sensors: {} }), 'no_data');
  const f = (last) => ({ ...ok.readings, flights: { readings: Array.from({ length: 24 * 15 }, (_, i) => ({ t: now - (24 * 15 - i) * 3600 + 60, heard: i >= 24 * 14 ? last : 10 })) } });
  assert.equal(state('cuba-airspace', { readings: f(2) }), 'seen'); assert.equal(state('cuba-airspace', { readings: f(8) }), 'not_seen');
});
test('internet: a cut, a normal reading, an old reading', () => {
  const r = (o) => ({ readings: { internet: { readings: [{ t: now - 7200, share: 1, addresses: 190464, ...o }] } } });
  assert.equal(state('cuba-internet'), 'not_seen'); assert.equal(state('cuba-internet', r({ share: 0.1 })), 'seen');
  assert.equal(state('cuba-internet', r({ addresses: 50000 })), 'seen'); assert.equal(state('cuba-internet', r({ t: now - 2 * DAY })), 'no_data');
});
test('Comfort: staying near Cuba after it should have passed, and the sign ends', () => {
  const at = (lat, lon, t = now - 3600) => ({ ships: [{ id: 'us-t-ah-20', lat, lon, place: 'p', asOf: iso(t), source: 's', url: 'https://a' }] });
  assert.equal(state('cuba-comfort'), 'no_data'); assert.equal(state('cuba-comfort', at(22.8, -78.5)), 'seen');
  assert.equal(state('cuba-comfort', at(8.9, -79.5)), 'not_seen'); assert.equal(state('cuba-comfort', { ...at(22.8, -78.5, now - 3 * DAY) }), 'not_seen');
  assert.equal(state('cuba-comfort', { now: now + 20 * DAY }), undefined);
  const news = (title, country) => ({ ...at(25.5, -79.8, now - 6 * DAY), reports: [{ title, country, place: 'Panama', date: '2026-12-30', ships: [{ hull: 'T-AH-20' }], source: 'DVIDS', url: 'https://a' }] });
  assert.equal(state('cuba-comfort', news('USNS Comfort (T-AH 20) arrives in Panama', 'PA')), 'not_seen');
  assert.equal(state('cuba-comfort', news('USNS Comfort (T-AH 20) to visit Panama', 'PA')), 'no_data');
  assert.equal(state('cuba-comfort', news('USNS Comfort (T-AH 20) arrives in Miami', 'US')), 'no_data');
});
test('a failed source keeps its old readings and is asked once an hour', async () => {
  let n = 0; const st = await collect({ internet: { ok: 1, tried: 0, readings: [{ t: now - 9 }] } }, now, { internet: async () => { n++; throw new Error('down'); } });
  assert.equal(st.internet.readings.length, 1); assert.equal(st.internet.error, 'down'); await collect(st, now + 600, { internet: async () => { n++; } }); assert.equal(n, 1);
});
