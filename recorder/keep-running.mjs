#!/usr/bin/env node
// Starts every repeating job that is due. Run after every recording by .github/workflows/next.yml, and by GitHub's own timer in
// timer.yml, which often starts late or not at all. The hourly satellite job runs it too, in case the chain of recordings broke meanwhile.
// Usage: GITHUB_TOKEN=... node recorder/keep-running.mjs --repo owner/name [--stopped]   (--stopped only restarts recording, and only if it has stopped)
import { pathToFileURL } from 'node:url';

/** Longest a job may go without a new run, in minutes. */
export const JOBS = {
  // Below the 5-minute wait, so a wait that ran its course always finds this due. Never lower it: if the wait
  // were missing or doubled, this is what stops runs from starting each other without a pause.
  'record.yml': 4,
  'between.yml': 12, // starts itself every 5 minutes; this is only for when it has stopped
  'satellite.yml': 58, // once an hour
  'satellite-fixed.yml': 30 * 24 * 60, // once a month
  'roster.yml': 24 * 60, // once a day
  'backfill.yml': 3 * 60, // looks for a new archive day; a look that finds none takes under a minute
  'ground.yml': 7 * 24 * 60, // once a week
};

/** Whether to start a job, given its newest run on main (null if it never ran). */
export function due(run, minutes, now) {
  if (!run) return true;
  const age = (now - Date.parse(run.created_at)) / 60000;
  if (age < minutes) return false;
  // A run still going gets time to finish. One that hangs past 6 hours, GitHub's own limit for a job, is not waited for.
  return run.status === 'completed' || minutes < 10 || age > Math.max(minutes, 360);
}

const pause = (s) => new Promise((ok) => setTimeout(ok, s * 1000));

/** Starts the jobs that are due. Returns { started, failed }. One job's failure doesn't stop the others.
 *  It keeps trying for 18 minutes: if GitHub is down when the wait ends, giving up would end the chain of recordings. */
export async function keepRunning({ repo, token, jobs = JOBS, now = Date.now(), fetcher = fetch, waits = [5, 15, 40, 120, 300, 600] }) {
  const call = async (path, body) => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetcher(`https://api.github.com/repos/${repo}/actions/workflows/${path}`, {
          method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
          headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
        });
        if (!r.ok) throw new Error(`${path}: GitHub answered ${r.status}`);
        return r.status === 204 ? null : await r.json();
      } catch (e) { if (i >= waits.length) throw e; await pause(waits[i]); }
    }
  };
  const started = [], failed = [];
  for (const [file, minutes] of Object.entries(jobs)) {
    try {
      const { workflow_runs: [run = null] } = await call(`${file}/runs?branch=main&per_page=1`);
      if (!due(run, minutes, now)) continue;
      await call(`${file}/dispatches`, { ref: 'main' });
      started.push(file);
    } catch (e) { failed.push(`${file}: ${e.message}`); }
  }
  return { started, failed };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const repo = process.argv[process.argv.indexOf('--repo') + 1];
  const { started, failed } = await keepRunning({ repo, token: process.env.GITHUB_TOKEN, jobs: process.argv.includes('--stopped') ? { 'record.yml': 10 } : JOBS });
  console.log(started.length ? `Started: ${started.join(', ')}` : 'Nothing was due.');
  for (const f of failed) console.log(`::warning::${f}`);
  if (failed.length) process.exitCode = 1;
}
