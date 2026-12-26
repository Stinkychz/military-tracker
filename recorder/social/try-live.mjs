// Runs the page's own module for 50 seconds and prints how far behind real time it is.
import { readFileSync } from 'node:fs';
import { loadPosts, parseEvent, start, streamUrl } from '../../site/social/social-layer.js';
const mode = process.argv[2] || 'stream', places = JSON.parse(readFileSync(new URL('../../site/social/places.json', import.meta.url)));
const seen = new Map(), states = [], delays = [];
const layer = start({ places, mode, onIncident: i => seen.set(i.id, i), onRemove: id => seen.delete(id), onStatus: s => { if (states.at(-1) !== s) states.push(s); } });
const ws = new WebSocket(streamUrl(), ['xrpc.v1.json']);
ws.onmessage = e => { const m = parseEvent(e.data), d = m?.post && Date.now() - Date.parse(m.post.record.createdAt); if (d > -5000 && d < 36e5) delays.push(d); };
await new Promise(r => setTimeout(r, 50e3));
layer.stop(); ws.close();
delays.sort((a, b) => a - b); const at = q => (delays[Math.floor(delays.length * q)] / 1000).toFixed(1) + 's';
console.log(`${mode}: states ${states.join(' > ')}; ${seen.size} incidents; post to arrival: half within ${at(.5)}, 90% within ${at(.9)}, 95% within ${at(.95)} (${delays.length} posts)`);
const list = [...seen.values()], shown = await loadPosts(list.slice(0, 25).map(i => i.posts[0].uri));
console.log(`text came back for ${shown.length} of ${Math.min(25, list.length)}`);
for (const i of list) console.log([i.type, i.place, i.country, 'r' + i.radiusKm, 'a' + i.authors, 'f' + i.firsthand, i.flags.join('+'), i.lastSeen.slice(5, 16)].join('|'), i.posts[0].uri.slice(13).replace('/app.bsky.feed.post', ''));
if (!states.includes('live') || !seen.size) process.exit(1);
process.exit(0);
