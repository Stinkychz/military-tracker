import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {placesOf, conflictOf, isOld, heldBy} from './stakes.js';

const dir = new URL('../../data/stakes/', import.meta.url), conflicts = JSON.parse(fs.readFileSync(new URL('../../data/conflicts.json', import.meta.url)));
const list = Array.isArray(conflicts) ? conflicts : conflicts.conflicts, day = /^\d{4}-\d\d-\d\d$/;
const all = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => [f, JSON.parse(fs.readFileSync(new URL(f, dir)))]);

test('every conflict says what it is fought over', () => assert.deepEqual(all.map(([, s]) => s.conflictId).sort(), list.map(c => c.id).sort()));
for (const [f, s] of all) test(`${f} is complete, and every fact has a source and a date`, () => {
  assert.equal(f, s.conflictId + '.json'); assert.match(s.checked, day); assert.ok(s.lead.length > 80 && s.lead.length < 420, `lead is ${s.lead.length} characters`);
  assert.ok(s.sides.length >= 2 && s.places.length >= 1 && s.places.length <= 8);
  for (const x of [...s.sides, ...s.places, ...s.beyond]) {
    assert.match(x.asOf, day); assert.ok(x.asOf <= s.checked, `${x.asOf} is after it was checked`);
    for (const l of [x, ...(x.more || [])]) { assert.match(l.url, /^https:\/\//); assert.ok(l.source); }
  }
  for (const x of s.sides) assert.ok(x.who && x.wants);
  for (const x of s.beyond) assert.ok(x.name && x.text);
  for (const p of s.places) {
    assert.ok(p.name && p.holder && p.why && p.changed); assert.ok(p.line && p.line.length <= 74, `${p.id}: the line is too long for the strip`);
    assert.ok(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180);
  }
  assert.equal(new Set(s.places.map(p => p.id)).size, s.places.length);
  assert.doesNotMatch(JSON.stringify(s), /\u2014|\u2013\s|\u200b/, 'plain punctuation');
});
test('a place has its own link, and the link leads back to its conflict', () => {
  for (const [, s] of all) for (const p of placesOf(s)) assert.equal(conflictOf(p.id, list), s.conflictId, p.id);
  assert.equal(conflictOf('stake-nowhere-x', list), null);
});
test('an old answer to who holds a place says so', () => {
  const p = {holder: 'Ukraine', asOf: '2026-08-11'}, at = Date.parse('2026-12-27T12:00:00Z');
  assert.ok(isOld(p, at)); assert.match(heldBy(p, at), /^Held by: Ukraine, as of .*may have changed$/);
  assert.ok(!isOld({asOf: '2026-12-01'}, at)); assert.match(heldBy({holder: 'Contested', asOf: '2026-12-01'}, at), /^Contested, as of/);
});
