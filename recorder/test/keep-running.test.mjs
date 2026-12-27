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
  assert.deepEqual(r.started, ['record.yml', 'between.yml', 'backfill.yml']);
  assert.equal(r.failed.length, 1);
});

test('only timer.yml has a timer, so the 60-day switch-off cannot reach a job, and it can start every job', () => {
  const dir = new URL('../../.github/workflows/', import.meta.url), text = (f) => fs.readFileSync(new URL(f, dir), 'utf8');
  assert.deepEqual(fs.readdirSync(dir).filter((f) => /^\s*schedule:/m.test(text(f))), ['timer.yml']);
  for (const f of ['timer.yml', 'next.yml', 'satellite.yml', 'between.yml']) assert.match(text(f), /keep-running\.mjs/);
  for (const f of Object.keys(JOBS)) assert.match(text(f), /^\s+workflow_dispatch:/m, f);
});
