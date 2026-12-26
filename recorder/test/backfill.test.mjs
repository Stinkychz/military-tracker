import test from 'node:test';
import assert from 'node:assert/strict';
import { Coverage, dayEvents, parseTrace } from '../backfill.mjs';

const line = (from, to, lat, o = {}) => { const r = []; for (let t = from; t <= to; t += 60) r.push({ t, lat, lon: -80, alt: 30000, kt: 400, hdg: 0, rate: 0, flag: '', ...o }); return r; };
const meta = { name: 'TEST1' };

test('reads the archive format', () => {
  const r = parseTrace({ icao: 'ae1234', r: '10-0221', t: 'C17', dbFlags: 1, timestamp: 1000.4, trace: [
    [0, 25, -80, 30000, 400.2, 90, 0, -64, { flight: 'RCH451  ' }, 'adsb_icao', 31000, 0, null, null], [60.2, 25.1, -80, 'ground', 3, null, 1, null, null, 'mlat', null, null, null, null], [70, null, null, 1]] });
  assert.equal(r.mil, true); assert.equal(r.meta.name, 'RCH451'); assert.equal(r.pts.length, 2);
  assert.equal(r.pts[1].flag, 'gm'); assert.equal(r.pts[1].t, 1061); assert.equal(parseTrace({ icao: 'a00001', timestamp: 0 }).mil, false);
});
test('a gap counts as unexplained only if another aircraft was heard there', () => {
  const pts = [...line(0, 3600, 25), ...line(7200, 86390, 26)];
  const alone = new Coverage(0), busy = new Coverage(0);
  for (const c of [alone, busy]) for (const p of pts) c.add('ae1', p.t, p.lat, p.lon, p.alt);
  busy.add('a99', 4300, 25, -80, 20000); busy.add('a99', 4900, 25, -80, 20000);
  assert.equal(dayEvents('ae1', meta, pts, alone, 86400, null).events[0].reading, 'likely_coverage');
  const e = dayEvents('ae1', meta, pts, busy, 86400, null).events;
  assert.deepEqual(e.map((x) => x.type), ['signal_lost', 'signal_returned']);
  assert.equal(e[0].reading, 'unexplained'); assert.equal(e[1].pair, e[0].id); assert.equal(e[1].gapSec, 3600);
});
test('relayed positions and landings are not called unexplained', () => {
  const c = new Coverage(0);
  for (const t of [4300, 4900]) c.add('a99', t, 25, -80, 1000);
  const go = (a, b) => dayEvents('ae1', meta, [...line(0, 3600, 25, a), ...line(9000, 86390, 25, b)], c, 86400, null).events[0].reading;
  assert.equal(go({}, {}), 'unexplained'); assert.equal(go({ flag: 'm' }, {}), 'cannot_tell');
  assert.equal(go({}, { flag: 'g' }), 'likely_landed'); assert.equal(go({}, { alt: 1500 }), 'likely_landed');
});
test('a loss late in one day pairs with the return the next day', () => {
  const c = new Coverage(0);
  const d1 = dayEvents('ae1', meta, line(0, 80000, 25), c, 86400, null);
  assert.equal(d1.events.length, 1);
  const d2 = dayEvents('ae1', meta, line(90000, 172790, 25), new Coverage(86400), 172800, d1.open);
  assert.equal(d2.events[0].type, 'signal_returned'); assert.equal(d2.events[0].pair, d1.events[0].id);
});
