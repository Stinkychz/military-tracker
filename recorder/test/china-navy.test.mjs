import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => JSON.parse(fs.readFileSync(new URL('../../data/' + f, import.meta.url), 'utf8'));
const navy = read('china-navy.json');

test('Chinese navy units add up to the counts in the report', () => {
  const n = {};
  for (const u of navy.units.rows) n[`${u.fleet.split(' ')[0]} ${u.kind}`] = (n[`${u.fleet.split(' ')[0]} ${u.kind}`] || 0) + u.count;
  // Pages 87, 89 and 95 of the 2025 report.
  assert.deepEqual(n, {
    'Northern carrier': 1, 'Northern destroyer flotilla': 2, 'Northern submarine flotilla': 2, 'Northern nuclear submarine base': 1, 'Northern frigate flotilla': 2,
    'Eastern landing ship flotilla': 1, 'Eastern destroyer flotilla': 2, 'Eastern submarine flotilla': 2, 'Eastern frigate flotilla': 4,
    'Southern carrier': 1, 'Southern submarine flotilla': 2, 'Southern destroyer flotilla': 2, 'Southern nuclear submarine base': 1, 'Southern landing ship flotilla': 1, 'Southern frigate flotilla': 3,
  });
});
test('every home base named exists', () => {
  const ids = new Set(['bases-china-navy.json', 'bases.json', 'sub-bases.json'].flatMap((f) => read(f).map((b) => b.id)));
  for (const u of navy.units.rows) assert.ok(u.baseId === null || ids.has(u.baseId), u.baseId);
});
