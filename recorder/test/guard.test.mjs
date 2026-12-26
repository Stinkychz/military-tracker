import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { guard, problem } from '../guard.mjs';

test('what counts as a bad update', () => {
  assert.equal(problem('{"a":1}', '{"a":2,"b":3}'), '');
  assert.equal(problem('[1]', '[]'), ''); // nothing to report is a valid answer
  assert.equal(problem(null, '{"a":1}'), '');
  assert.equal(problem('{"a":1}', null), 'missing');
  assert.equal(problem('{"a":1}', '{"a":'), 'unreadable');
  assert.equal(problem('{"a":1}', '{}'), 'emptied');
  assert.match(problem('[1]', '{"a":1}'), /was list, now object/);
  assert.match(problem('{"assets":{}}', '{"assets":[]}'), /"assets" was object/);
  assert.equal(problem('{"lastOk":null}', '{"lastOk":5}'), '');
});
test('bad files are put back, expired days stay deleted, good updates pass', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-'));
  const put = (r, s) => { const f = path.join(d, r); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  put('b/live.json', '{"v":1}'); put('a/live.json', '{"v":');
  put('b/conflicts/latest.json', '{"items":[]}');
  put('b/index.json', '{"v":1}'); put('a/index.json', '{"v":1,"days":[]}');
  put('b/tracks/2026-01-01/03.json', '{"v":1}');
  put('a/new.json', 'oops'); put('a/pic.jpg', 'x');
  const notes = guard(path.join(d, 'b'), path.join(d, 'a'));
  const read = (r) => fs.readFileSync(path.join(d, 'a', r), 'utf8');
  assert.equal(notes.length, 3);
  assert.equal(read('live.json'), '{"v":1}'); assert.equal(read('conflicts/latest.json'), '{"items":[]}'); assert.equal(read('index.json'), '{"v":1,"days":[]}');
  assert.ok(!fs.existsSync(path.join(d, 'a/new.json'))); assert.ok(!fs.existsSync(path.join(d, 'a/tracks'))); assert.ok(fs.existsSync(path.join(d, 'a/pic.jpg')));
});
