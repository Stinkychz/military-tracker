import test from 'node:test'; import assert from 'node:assert/strict';
import {readAir, withSignal, pause, startAir} from './live-air.js';
const ac = {hex: 'ae0001', lat: 10, lon: 20, alt_baro: 30000, gs: 400, track: 90, seen_pos: 2};
const known = {id: 'ac-ae0001', layer: 'aircraft', live: true, name: 'RCH1', lat: 10, lon: 19.5, seen: 1e12 - 3e5, kt: 390, hdg: 88, old: true};
test('keeps only recent, usable positions, each with its own time', () => {
  const l = readAir({now: 1e12, ac: [ac, {...ac, hex: '~ae002'}, {...ac, hex: 'ae0003', lat: undefined}, {...ac, hex: 'ae0004', seen_pos: 90}, {...ac, hex: 'ae0005', alt_baro: 'ground'}]});
  assert.deepEqual(l.map(x => [x.id, x.seen, x.alt]), [['ac-ae0001', 1e12 - 2000, 30000], ['ac-ae0005', 1e12 - 2000, 0]]); assert.deepEqual(readAir({ac: [ac]}), []); assert.deepEqual(readAir(null), []);
});
test('a newer signal moves a known aircraft and keeps what is known about it', () => {
  const s = readAir({now: 1e12, ac: [ac]})[0], x = withSignal(known, s); assert.deepEqual([x.name, x.lon, x.seen, x.old, x.via], ['RCH1', 20, 1e12 - 2000, false, 'AvioADSB']);
  assert.equal(withSignal({...known, seen: 1e12}, s).lon, 19.5); assert.equal(withSignal({...known, lon: -100}, s).lon, -100); // older, and too far to be true
  const n = withSignal({...known, lon: 22, near: true, radiusKm: 450}, s); assert.equal(n.near, undefined); assert.equal(n.lon, 20);
});
test('the pace follows the limits the service gives', () => {
  const p = (focus, status, left, reset, retry) => pause(focus, {status, left, reset, retry});
  assert.equal(p(1, 200, 0, 7200), 7200e3); assert.equal(p(2, 429, 40, 7200, 9), 60e3); assert.equal(p(2, 429, 0, 7200, 9), 7200e3); assert.equal(p(2, 500), 300e3);
  for (const left of [90, 40, 9]) assert.ok(p(2, 200, left) >= 10e3 && p(2, 200, left) < p(1, 200, left) && p(1, 200, left) < p(0, 200, left)); // fastest for the one being watched
  assert.ok(p(1, 200, 90) < p(1, 200, 40) && p(1, 200, 40) < p(1, 200, 9));
});
test('asks only while wanted, and not again before the wait is over', async () => {
  let n = 0, on = false, got = 0; const a = startAir({wanted: () => on, onAir: l => { got += l.length; }, fetch: async () => { n++; return {ok: true, status: 200, headers: new Map([['x-ratelimit-remaining', '3']]), json: async () => ({now: 1e12, ac: [ac]})}; }});
  a.stop(); assert.equal(n, 0); on = true; const b = startAir({wanted: () => on, onAir: l => { got += l.length; }, fetch: async () => { n++; return {ok: true, status: 200, headers: new Map(), json: async () => ({now: 1e12, ac: [ac]})}; }}); await new Promise(r => setTimeout(r, 2500)); b.stop(); assert.deepEqual([n, got], [1, 1]);
});
