import test from 'node:test';
import assert from 'node:assert/strict';
import {outdated} from './analysis.js';
test('a saved copy goes out of date by itself on the reader’s device', () => {
  const a = {written: '2026-12-26', goodForDays: 7, stale: null}, at = d => Date.parse(d + 'T12:00:00Z');
  assert.equal(outdated(a, at('2026-12-30')).stale, null); assert.match(outdated(a, at('2027-01-05')).stale, /about 7 days/);
  assert.equal(outdated({stale: 'Because.', written: '2026-12-26'}, at('2027-03-01')).stale, 'Because.'); assert.equal(outdated({now: {}}, at('2027-03-01')).stale, undefined);
});
