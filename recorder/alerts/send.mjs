#!/usr/bin/env node
// Posts new alerts as GitHub issues, the public record, and sends each to the ntfy phone app when NTFY_TOPIC is set.
// Usage: GITHUB_TOKEN=… NTFY_TOPIC=… node recorder/alerts/send.mjs --alerts _alerts/alerts.json --repo owner/name --mention login [--map URL] [--test]
import { pathToFileURL } from 'node:url';
import { readJson } from '../lib/store.mjs';
import { body, marker, phone, title } from './format.mjs';

const MAX_AGE = 6 * 3600; // after a long failure, old alerts stay on the map instead of arriving late
export const ON_PHONE = 'sent-to-phone';
export async function send({ alerts, now, api, mention, map, push = null }) {
  const due = alerts.filter((a) => now - a.t < MAX_AGE), sent = [], failed = [];
  if (!due.length) return { sent, failed };
  // GitHub itself is the record of what was sent, so a re-run cannot send twice.
  const have = await api('GET', '/issues?labels=alert&state=all&per_page=100');
  for (const a of due) {
    try {
      let issue = have.find((i) => (i.body || '').includes(marker(a.id)));
      if (!issue) { issue = await api('POST', '/issues', { title: title(a), body: body(a, { mention, map }), labels: ['alert'] }); sent.push(a.id); }
      if (!push || issue.labels?.some((l) => (l.name || l) === ON_PHONE)) continue;
      await push(phone(a, { url: issue.html_url, map }));
      await api('POST', `/issues/${issue.number}/labels`, { labels: [ON_PHONE] });
    } catch (e) { failed.push(`${a.id}: ${e.message}`); } // the next run tries again, from another machine
  }
  return { sent, failed };
}
/** Sends to the ntfy app. The channel name works like a password, so it is never printed: errors carry only the status. */
export const ntfy = (topic, post = fetch) => async (message) => {
  const r = await post('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic, ...message }), signal: AbortSignal.timeout(15000) }).catch(() => { throw new Error('ntfy could not be reached'); });
  if (!r.ok) throw new Error(`ntfy answered ${r.status}`);
};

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
  const topic = (process.env.NTFY_TOPIC || '').trim();
  if (!topic) console.log('No NTFY_TOPIC secret, so alerts are only posted on GitHub');
  const { sent, failed } = await send({ alerts, now, api, mention: arg('mention', ''), map: arg('map', ''), push: topic ? ntfy(topic) : null });
  console.log(`${sent.length} alerts sent`);
  for (const f of failed) console.log(`::warning::Alert not fully sent, ${f}`);
  if (failed.length) process.exitCode = 1;
}
