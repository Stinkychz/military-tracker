import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, loadAirframes, parseAirframes } from '../lib/airframes.mjs';
import { addPoints, finish, newLastKnown } from '../lib/lastknown.mjs';
import { newState, step } from '../lib/signals.mjs';
import { parseAdsb } from '../feeds/adsblol.mjs';

const head = 'ICAO,Registration,Operator,Type,ICAO Type,#CMPG,$Tag 1,$#Tag 2,$#Tag 3,Category,$#Link\n';
test('airframe list: quoted commas, bad rows, and the feed keeps priority', () => {
  const l = parseAirframes(head + 'AE04AA,61-0293,"Air Force, US",Boeing KC-135R,K35R,Mil,a,b,c,USAF,x\r\nnothex,1,2,3,4\n');
  assert.deepEqual(l, { ae04aa: ['61-0293', 'Air Force, US', 'Boeing KC-135R', 'K35R', 'USAF', 'Mil', 'a, b, c'] });
  assert.deepEqual(describe({ reg: '', op: '', type: 'K35E' }, 'ae04aa', l), { reg: '61-0293', op: 'Air Force, US', type: 'K35E', cat: 'USAF' });
  assert.throws(() => parseAirframes('a,b\n1,2\n'));
});
test('airframe list: a failed or short download keeps the saved copy', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'af-')), 'a.json');
  assert.deepEqual(await loadAirframes(f, 1e6, async () => { throw new Error('down'); }), {});
  const big = head + Array.from({ length: 11000 }, (_, i) => (0xae0000 + i).toString(16) + ',r,op,t,T').join('\n');
  assert.equal(Object.keys(await loadAirframes(f, 1e6, async (u) => (/registry/.test(u) ? '{"aircraft":{"a00001":["N1","USAF","X",0]}}' : big))).length, 11001);
  assert.equal(Object.keys(await loadAirframes(f, 1e6 + 9e4, async () => head)).length, 11001);
});
test('an older fix keeps its own time, and a receiver location is never a position', () => {
  const { t, obs } = parseAdsb({ now: 1798316240, ac: [
    { hex: 'ae04aa', type: 'mode_s', seen: 1, lastPosition: { lat: 27.85, lon: -82.5, seen_pos: 900 } },
    { hex: 'ae04ab', type: 'mode_s', seen: 1, rr_lat: 27.84, rr_lon: -82.52 }] });
  assert.equal(obs[0].pos.t, t - 900); assert.equal(obs[0].pos.lat, 27.85);
  assert.equal(obs[1].pos, null); assert.deepEqual(obs[1].rough, [27.8, -82.5]);
});
test('an older fix neither replaces a full one nor explains a silence', () => {
  const s = newState(), meta = { name: 'X' }, pos = { t: 1000, lat: 27, lon: -82, alt: 30000, kt: 400, hdg: 0, flag: '' };
  const near = (t) => ({ id: 'ac-2', heardT: t, meta, pos: { ...pos, t, lat: 27.1 } });
  const go = (t, obs) => step(s, { feed: 'f', kind: 'air', t, ok: true, obs: [...obs, near(t)] }).events;
  go(1000, [{ id: 'ac-1', heardT: 1000, meta, pos }]);
  go(1300, [{ id: 'ac-1', heardT: 1300, meta, pos: { ...pos, t: 1001, alt: null, flag: 'o' } }]);
  assert.equal(s.assets['ac-1'].pos.alt, 30000);
  assert.deepEqual(go(2000, [{ id: 'ac-1', heardT: 2000, meta, pos: { ...pos, t: 1100, alt: null, flag: 'o' } }]), []);
  const e = [2400, 2800, 3200].flatMap((t) => go(t, []));
  assert.equal(e.length, 1); assert.equal(e[0].reading, 'cannot_tell');
});
test('last known: a parked aircraft stays where it landed, with where it came from', () => {
  const all = newLastKnown(), now = 1e6;
  addPoints(all, 'ac-1', { name: 'HIFI50', p: [] }, [[now - 9000, 47.6, -117.6, 9000, 300, 90], [now - 700, 27.9, -82.5, 2600, 180, 0], [now - 600, 27.85, -82.5, 0, 20, 0, 'g']]);
  addPoints(all, 'ac-1', { name: '' }, [[now - 700, 1, 1, 0, 0, 0]]); // older than what is known
  addPoints(all, 'ac-2', {}, [[now - 500, 25, -80, 30000, 400, 0]]);
  addPoints(all, 'ac-3', {}, [[now - 20 * 86400, 25, -80, 30000, 400, 0]]);
  const a = finish(all, now);
  assert.equal(a['ac-1'].landed, true); assert.equal(a['ac-1'].name, 'HIFI50'); assert.equal(a['ac-1'].p[1], 27.85);
  assert.deepEqual(a['ac-1'].from, [now - 9000, 47.6, -117.6]);
  assert.equal(a['ac-2'].landed, false); assert.equal(a['ac-2'].from, null); assert.equal(a['ac-3'], undefined);
});
