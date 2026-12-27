import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, mayStore } from '../../site/ships/classify.mjs';
import { moved, start, toFollow, toShip } from '../../site/ships/live-ships.mjs';
import { parseShips } from '../feeds/openwaters.mjs';

const cat = (name, type, mmsi = 366000001, length = 100) => classify({ mmsi, name, type, length })?.category ?? null;
test('which ships count as military', () => {
  assert.equal(cat('US WARSHIP 14', 90), 'navy');
  assert.equal(cat('JS SAZANAMI', 90, 431999679), 'navy');
  assert.equal(cat('IDN-WARSHIP362', 35), 'navy');
  assert.equal(cat('BOWDITCH', 35), 'military');
  assert.equal(cat('US GOV VESSEL 72', 90), 'government');
  assert.equal(cat('USNS MERCY', 58), 'support');
  for (const n of ['CG STORIS', 'USCGC ELM', 'CG29145', 'KV MOB 2219']) assert.equal(cat(n, 35), 'coastguard', n);
  for (const [n, t] of [['JS FALCON', 70], ['HMS JUSTICE', 31], ['HMS SURPRISE', 37], ['USS CONSTITUTION', 36], ['NAVY ROSE', 37], ['FRENCH WARSHIP', 37], ['POLICE 5', 35], ['INDIANA', 79], ['CGM MARCO POLO', 70]]) assert.equal(cat(n, t), null, n);
  assert.equal(cat('FRENCH WARSHIP', 31, 228888888), 'doubtful');
  for (const [t, id] of [[35, 228000000], [52, 227999999], [31, 228711700]]) assert.equal(cat('FRENCH WARSHIP', t, id), 'navy', String(id));
  assert.equal(toShip({ mmsi: 228888888, name: 'FRENCH WARSHIP', type: 31, flag: 'FR' }, 114.4, 22.2, 1).country, '');
  assert.equal(cat('ROCKFISH RACHEL', 35, 338924343, 12), null);
  assert.equal(cat('NAVY BUOY', 35, 993660001), null);
});
const f = (mmsi, source, ago = 60, more = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [-76.3, 36.9] }, properties: { mmsi, name: 'US WARSHIP 1', type: 35, flag: 'US', sog: 0, source, seen: new Date(1.79e12 - ago * 1000).toISOString(), ...more } });
test('only openly licensed and recent positions are recorded', () => {
  assert.equal(mayStore('aishub'), false); assert.equal(mayStore('aisstream'), false); assert.equal(mayStore(undefined), false);
  const obs = parseShips([f(366000001, 'aishub'), f(366000002, 'aisstream'), f(366000003, 'station:ed25519:x'), f(366000004, 'barentswatch', 4000), f(366000005, 'udp:1', 90), f(366000005, 'udp:1', 30)], 1.79e9);
  assert.deepEqual(obs.map((o) => o.id), ['ms-366000003', 'ms-366000005']);
  assert.equal(obs[1].heardT, 1.79e9 - 30);
});
test('live layer: splits full answers, keeps the newest position, drops old ships, reports failure', async () => {
  let ships, status = []; const asked = [];
  const reply = (features) => ({ ok: true, json: async () => ({ features }) });
  const get = async (u) => { const q = new URL(u).searchParams.get('q'); asked.push(q);
    if (q === '36') return reply(Array.from({ length: 50 }, (_, i) => f(366000100 + i, 'aishub')));
    if (q === '366') return reply([f(366000001, 'aishub', 600), f(366000009, 'aishub', 2 * 86400)]);
    if (q === 'US WARSHIP') return reply([f(366000001, 'aishub', 20, { sog: 12 })]);
    return reply([]); };
  const run = (fetch) => new Promise((done) => { status = []; const h = start({ fetch, now: () => 1.79e12, onShips: (l) => { ships = l; }, onStatus: (s) => { status.push(s); if (s !== 'connecting') { h.stop(); done(); } } }); });
  await run(get);
  assert.ok(asked.includes('366') && asked.includes('77'));
  assert.deepEqual(ships.map((s) => [s.mmsi, s.kt, s.t]), [[366000001, 12, 1.79e9 - 20]]);
  assert.deepEqual(status, ['connecting', 'live']);
  await run(async () => ({ ok: false, status: 503 }));
  assert.deepEqual(status, ['connecting', 'off']);
});
test('the stream follows the watched ship first, then moving ships heard last', () => {
  const s = (mmsi, kt, t) => ({ mmsi, kt, t });
  assert.deepEqual(toFollow([s(1, 0, 90), s(2, 9, 10), s(3, 5, 50), s(4, null, 99)], 1, 2), [1, 3]);
});
test('a stream signal moves a ship only when it is newer and possible', () => {
  const ship = { mmsi: 1, lat: 10, lon: 20, t: 1.79e9, kt: 5 }, e = (more, ago = -60) => ({ type: 'event', msg_type: 'PositionReport', time: new Date(1.79e12 - ago * 1000).toISOString(), lat: 10.01, lon: 20, source: 'udp:x', message: { Sog: 12, Cog: 90, TrueHeading: 511 }, ...more });
  const m = moved(ship, e()); assert.deepEqual([m.lat, m.kt, m.cog, m.hdg, m.source, m.t], [10.01, 12, 90, 90, 'udp', 1.79e9 + 60]);
  for (const bad of [e({}, 60), e({ lat: 12 }), e({ msg_type: 'ShipStaticData' }), e({ lat: undefined })]) assert.equal(moved(ship, bad), null);
  assert.equal(moved(undefined, e()), null);
});
test('the stream subscribes to moving ships, passes signals on, and closes on stop', async () => {
  let sock; class Fake { constructor() { sock = this; this.readyState = 1; this.sent = []; setTimeout(() => this.onopen()); } send(x) { this.sent.push(JSON.parse(x)); } close() { this.closed = true; this.onclose?.(); } }
  const reply = async (u) => ({ ok: true, json: async () => ({ features: new URL(u).searchParams.get('q') === '36' ? [f(366000001, 'udp:1', 60, { sog: 8 }), f(366000002, 'udp:1', 60)] : [] }) });
  const got = await new Promise((done) => { const h = start({ fetch: reply, WebSocket: Fake, now: () => 1.79e12, onShips: () => setTimeout(() => sock.onmessage({ data: JSON.stringify({ type: 'event', msg_type: 'PositionReport', mmsi: 366000001, time: new Date(1.79e12).toISOString(), lat: 36.901, lon: -76.3, message: { Sog: 9, Cog: 1 } }) }), 20), onMove: (s) => { h.stop(); done(s); } }); });
  assert.deepEqual(sock.sent, [{ type: 'subscribe', mmsi: [366000001], snapshot: true }]);
  assert.deepEqual([got.id, got.kt, got.lat], ['ms-366000001', 9, 36.901]); assert.equal(sock.closed, true);
});
