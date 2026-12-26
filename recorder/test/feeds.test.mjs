import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAdsb } from '../feeds/adsblol.mjs';
import { parseAis } from '../feeds/digitraffic.mjs';

test('aircraft: position time, ground, missing position, towers and anonymous addresses', () => {
  const { t, obs } = parseAdsb({ now: 1798316240500, ac: [
    { hex: 'aedac1', flight: 'C6070 ', t: 'H60', r: '6070', type: 'adsb_icao', alt_baro: 3550, gs: 50, track: 0, lat: 57.687836, lon: -152.706699, seen: 3.4, seen_pos: 14.276 },
    { hex: '06a27c', type: 'mode_s', alt_baro: 5975, seen: 2.4 }, { hex: '3b0000', alt_baro: 'ground', gs: 3, lat: 48, lon: 2, seen: 0, seen_pos: 0, type: 'mlat' },
    { hex: 'adfb92', t: 'TWR', lat: 33, lon: -111 }, { hex: '~2a0000', lat: 1, lon: 1 }] });
  assert.equal(obs.length, 3);
  assert.equal(obs[0].pos.t, t - 14 + 0); assert.equal(obs[0].meta.country, 'US'); assert.equal(obs[0].meta.name, 'C6070');
  assert.equal(obs[1].pos, null); assert.equal(obs[1].meta.country, 'QA');
  assert.equal(obs[2].pos.flag, 'gm'); assert.equal(obs[2].pos.alt, 0); assert.equal(obs[2].meta.country, 'FR');
});
test('ships: only military, only recently heard', () => {
  const f = (mmsi, ago) => ({ mmsi, geometry: { coordinates: [22.13, 60.44] }, properties: { sog: 0, cog: 360, timestampExternal: (1e9 - ago) * 1000 } });
  const { obs } = parseAis([{ mmsi: 230117940, name: 'U614', shipType: 35 }, { mmsi: 230000001, shipType: 70 }, { mmsi: 230000002, shipType: 35 }],
    { features: [f(230117940, 60), f(230000001, 60), f(230000002, 9999)] }, 1e9);
  assert.deepEqual(obs.map((o) => o.id), ['ms-230117940']); assert.equal(obs[0].pos.hdg, null); assert.equal(obs[0].meta.country, 'FI');
});
