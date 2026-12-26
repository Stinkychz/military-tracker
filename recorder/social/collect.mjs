// Records social reports while nobody has the map open.
//   node collect.mjs --state <file> --out <dir> [--places <places.json>] [--seconds 60]
// Reads the public stream from where the last run stopped, writes, exits. Keeps no post text and no usernames.
import { readFile, writeFile, rename, mkdir, readdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Gazetteer, Incidents, classify, parseEvent, publicView, streamUrl, STREAMS, xLink, xTime } from '../../site/social/social-layer.js';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const STATE = arg('state'), OUT = arg('out'), LIMIT = +arg('seconds', 60) * 1000;
if (!STATE || !OUT) { console.error('usage: collect.mjs --state <file> --out <dir>'); process.exit(2); }
const PLACES = arg('places', new URL('../../site/social/places.json', import.meta.url).pathname);
const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw e; } };
const save = async (f, v) => { await mkdir(dirname(f), { recursive: true }); await writeFile(f + '.tmp', JSON.stringify(v)); await rename(f + '.tmp', f); };

const state = await readJson(STATE, {});
const gaz = new Gazetteer(await readJson(PLACES)), inc = new Incidents(state), started = Date.now();
const startAt = state.seq || (started - 3600e3) * 1000; // first ever run: begin an hour back
let seq = state.seq || 0, seenTo = state.time || 0, posts = 0, matched = 0, firstTime = 0;
const deleted = new Set(), touched = new Set();

function read(host) {
  return new Promise((done, fail) => {
    const ws = new WebSocket(streamUrl(seq || startAt, host), ['xrpc.v1.json']); let got = false, idle;
    const finish = () => { clearTimeout(idle); clearTimeout(cap); ws.onclose = null; ws.close(); done(); };
    const cap = setTimeout(finish, Math.max(1000, LIMIT - (Date.now() - started)));
    const wait = () => { clearTimeout(idle); idle = setTimeout(() => { ws.close(); }, 15e3); }; wait();
    ws.onmessage = e => {
      wait(); got = true; const m = parseEvent(e.data); if (!m) return;
      firstTime ||= m.time; seq = m.seq; seenTo = m.time;
      if (m.deleted) { deleted.add(m.deleted); const id = inc.remove(m.deleted); if (id) touched.add(id); }
      else { posts++; const r = classify(m.post, gaz); const i = r && inc.add(r); if (i) { matched++; touched.add(i.id); } }
      if (Date.now() - m.time < 3000) finish(); // caught up with the present
    };
    ws.onclose = () => { clearTimeout(idle); clearTimeout(cap); fail(Object.assign(new Error('stream closed'), { got })); };
  });
}
for (let n = 0; ; n++) {
  try { await read(STREAMS[n % 2]); break; }
  catch (e) { if (Date.now() - started > LIMIT || n >= 5) { if (!posts) { console.error('social: could not read the stream, nothing changed'); process.exit(1); } break; } await new Promise(r => setTimeout(r, 1000 * 2 ** n)); }
}

// X posts people sent in: GitHub issues titled "Report: ...". The repository owner's count at once, anyone else's
// after the owner adds the label "accepted". Only the link and a known place name are read from an issue.
const done = new Set(state.submitted || []);
try {
  const repo = process.env.GITHUB_REPOSITORY, get = async (u, h) => { const r = await fetch(u, { headers: h, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`${new URL(u).host} ${r.status}`); return r.json(); };
  if (repo) for (const it of await get(`https://api.github.com/repos/${repo}/issues?state=open&per_page=50`, process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {})) {
    if (it.pull_request || !/^report:/i.test(it.title) || done.has(it.number)) continue;
    if (it.user.login.toLowerCase() !== repo.split('/')[0].toLowerCase() && !it.labels.some(l => l.name === 'accepted')) continue;
    const url = xLink(it.body || ''), hint = /### Place\s+([^\n#]{2,60})/.exec(it.body || '')?.[1] || '';
    if (!url || seenTo - xTime(url) > 24 * 3600e3) { done.add(it.number); continue; }
    const post = await get('https://publish.x.com/oembed?omit_script=1&dnt=true&url=' + encodeURIComponent(url)).catch(e => { if (/ 40[34]$/.test(e.message)) done.add(it.number); return null; });
    if (!post) continue;
    const text = (/<p[^>]*>([\s\S]*?)<\/p>/.exec(post.html)?.[1] || '').replace(/<br>/g, '\n').replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const t = xTime(url), rep = classify({ uri: url, did: 'x:' + url.split('/')[3].toLowerCase(), time: t, submitted: true, placeHint: hint, record: { text, createdAt: new Date(t).toISOString() } }, gaz);
    const i = rep && inc.add(rep); if (i) { matched++; touched.add(i.id); }
    done.add(it.number);
  }
} catch (e) { console.error('social: submitted posts not read this time:', e.message); }

// Stretches nobody recorded: the outage outlasted what the stream keeps (about a day and a half).
const gaps = (state.gaps || []).filter(g => Date.now() - Date.parse(g.to) < 90 * 864e5);
if (state.time && firstTime - state.time > 5 * 60e3) gaps.push({ from: new Date(state.time).toISOString(), to: new Date(firstTime).toISOString() });
const recordingSince = state.recordingSince || new Date(firstTime).toISOString();

// Day files, by the day an incident was first seen.
const live = new Map([...inc.open.values()].map(i => [i.id, publicView(i)]));
const files = new Set((await readdir(OUT).catch(() => [])).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)));
const days = new Set([...[...live.values()].map(i => i.firstSeen.slice(0, 10) + '.json'), ...files]);
const oldest = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10) + '.json';
for (const f of days) {
  if (f < oldest) { if (files.has(f)) await rm(join(OUT, f)); continue; }
  const day = await readJson(join(OUT, f), { version: 1, incidents: [] }), before = JSON.stringify(day.incidents);
  const byId = new Map();
  for (const i of day.incidents) {
    if (live.has(i.id) || touched.has(i.id)) continue; // rewritten below, or gone
    i.posts = i.posts.filter(p => !deleted.has(p.uri)); if (i.posts.length) byId.set(i.id, i);
  }
  for (const i of live.values()) if (i.firstSeen.slice(0, 10) + '.json' === f) byId.set(i.id, i);
  day.incidents = [...byId.values()].sort((a, b) => a.firstSeen < b.firstSeen ? -1 : 1);
  if (JSON.stringify(day.incidents) !== before) await save(join(OUT, f), day);
}
inc.expire(seenTo, 24);
await save(join(OUT, 'latest.json'), { version: 1, recordedTo: new Date(seenTo).toISOString(), recordingSince, gaps, incidents: inc.list() });
await save(STATE, { submitted: [...done].slice(-500), seq, time: seenTo, recordingSince, gaps, ...inc.toState() });
console.log(`social: read ${posts} posts, kept ${matched}, ${inc.open.size} incidents in the last day, ${Math.round((Date.now() - seenTo) / 1000)}s behind`);
process.exit(0);
