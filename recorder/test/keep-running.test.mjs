import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { due, JOBS, keepRunning } from '../keep-running.mjs';

const now = Date.parse('2026-12-26T21:00:00Z');
const run = (minutesAgo, status = 'completed') => ({ created_at: new Date(now - minutesAgo * 60000).toISOString(), status });
const answer = (status, body) => ({ ok: status < 300, status, json: async () => body });

test('a job is due once its newest run is old enough, or if it never ran', () => {
  assert.equal(due(null, 65, now), true);
  assert.equal(due(run(64), 65, now), false);
  assert.equal(due(run(66), 65, now), true);
});

test('a long job still going is left alone, but one that hangs is not waited for forever', () => {
  assert.equal(due(run(70, 'in_progress'), 65, now), false);
  assert.equal(due(run(400, 'in_progress'), 65, now), true);
  assert.equal(due(run(6, 'in_progress'), JOBS['record.yml'], now), true);
});

test('without a wait nothing starts, so runs cannot start each other nonstop', async () => {
  const calls = [];
  const fetcher = async (url, o) => { calls.push(o.method); return answer(200, { workflow_runs: [run(0.5)] }); };
  assert.deepEqual(await keepRunning({ repo: 'a/b', token: 't', now, fetcher }), { started: [], failed: [] });
  assert.ok(!calls.includes('POST'));
});

test('due jobs start, and one failing job does not stop the others', async () => {
  const fetcher = async (url, o) => {
    if (url.includes('satellite.yml')) return answer(500);
    return o.method === 'POST' ? answer(204) : answer(200, { workflow_runs: [run(1000)] });
  };
  const r = await keepRunning({ repo: 'a/b', token: 't', now, fetcher, waits: [0] });
  assert.deepEqual(r.started, ['record.yml', 'backfill.yml']);
  assert.equal(r.failed.length, 1);
});

test('every workflow with a timer has a backup and can be started by it', () => {
  const dir = new URL('../../.github/workflows/', import.meta.url);
  const timed = fs.readdirSync(dir).filter((f) => /^\s+schedule:/m.test(fs.readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(timed.sort(), Object.keys(JOBS).sort());
  for (const f of timed) assert.match(fs.readFileSync(new URL(f, dir), 'utf8'), /^\s+workflow_dispatch:/m);
});
