#!/usr/bin/env node
// Posts new alerts as GitHub issues that mention one person, which GitHub turns into a phone notification or an email.
// Usage: GITHUB_TOKEN=… node recorder/alerts/send.mjs --alerts _alerts/alerts.json --repo owner/name --mention login [--map URL] [--test]
import { pathToFileURL } from 'node:url';
import { readJson } from '../lib/store.mjs';
import { body, marker, title } from './format.mjs';

const MAX_AGE = 6 * 3600; // after a long failure, old alerts stay on the map instead of arriving late
export async function send({ alerts, now, api, mention, map }) {
  const due = alerts.filter((a) => now - a.t < MAX_AGE);
  if (!due.length) return [];
  // GitHub itself is the record of what was sent, so a re-run cannot send twice.
  const have = (await api('GET', '/issues?labels=alert&state=all&per_page=100')).map((i) => i.body || '').join('\n');
  const sent = [];
  for (const a of due) {
    if (have.includes(marker(a.id))) continue;
    await api('POST', '/issues', { title: title(a), body: body(a, { mention, map }), labels: ['alert'] });
    sent.push(a.id);
  }
  return sent;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
  const api = async (method, p, data) => {
    const r = await fetch(`https://api.github.com/repos/${arg('repo')}${p}`, { method, body: data && JSON.stringify(data), signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'open-source-military-tracker' } });
    if (!r.ok) throw new Error(`GitHub answered ${r.status} to ${method} ${p}`);
    return r.json();
  };
  const { alerts } = readJson(arg('alerts'), { alerts: [] });
  const now = Math.floor(Date.now() / 1000);
  if (process.argv.includes('--test')) alerts.push({ id: `test-${now}`, t: now, title: 'Test alert: nothing has happened', items: [{ title: 'This is only a test', what: 'It checks that alerts reach your phone. No military change was found.', label: 'test', source: 'Tracker test', url: '', asOf: new Date(now * 1000).toISOString().slice(0, 10), found: now }] });
  const sent = await send({ alerts, now, api, mention: arg('mention', ''), map: arg('map', '') });
  console.log(`${sent.length} alerts sent`);
}
