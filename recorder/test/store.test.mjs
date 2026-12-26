import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appendTracks, noteHeard, prune, readJson } from '../lib/store.mjs';

test('positions are split by hour, repeats are dropped, unplaced assets are still noted', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-'));
  const o = (id, t, pos = true) => ({ id, heardT: t, meta: { name: id }, pos: pos ? { t, lat: 1, lon: 2, alt: 3, kt: 4, hdg: 5, flag: '' } : null });
  const T = 1798315200; // 2026-12-26T20:00Z
  assert.equal(appendTracks(d, [o('a', T), o('a', T + 3600)]), 2);
  assert.equal(appendTracks(d, [o('a', T)]), 0);
  assert.deepEqual(readJson(path.join(d, 'tracks/2026-12-26/21.json')).assets.a.p, [[T + 3600, 1, 2, 3, 4, 5]]);
  noteHeard(d, [o('a', T), o('b', T, false)]); noteHeard(d, [o('b', T + 300, false)]);
  const h = readJson(path.join(d, 'heard/2026-12-26.json'));
  assert.equal(h.b.readings, 2); assert.equal(h.b.withPosition, 0); assert.equal(h.b.last, T + 300);
  prune(d, 60, 365, T + 61 * 86400);
  assert.ok(!fs.existsSync(path.join(d, 'tracks/2026-12-26'))); assert.ok(fs.existsSync(path.join(d, 'heard/2026-12-26.json')));
});
