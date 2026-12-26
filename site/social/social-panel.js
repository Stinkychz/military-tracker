// The detail panel for one unverified report. Plain DOM, no map library needed.
//   const panel = showReport(box, incident); panel.update(newer); panel.close();
// Colours follow the page through --sr-text, --sr-dim, --sr-line, --sr-accent and --sr-warn.
import { loadPosts, showX } from './social-layer.js';

const KIND = { strike: 'Strike', explosion: 'Explosion', 'air-defence': 'Air defence', siren: 'Siren', aircraft: 'Military aircraft', ship: 'Warship', troops: 'Troop movement', other: 'Activity' };
const FIRST = 4;
const CSS = `.report{color:var(--sr-text,#e6edf3);font-size:15px;line-height:1.5;overflow-wrap:anywhere}
.report h2{font-size:20px;line-height:1.25;margin:0 0 4px;font-weight:600;text-wrap:balance}
.report p{margin:0 0 8px}.report .sr-dim{color:var(--sr-dim,#9fb0c0);font-size:13px}
.report .sr-warn{color:var(--sr-warn,#f0b429)}
.report ul{list-style:none;margin:16px 0 0;padding:0}.report li{border-top:1px solid var(--sr-line,#2b3947);padding:12px 0 4px}
.report li p{white-space:pre-line}
.report a,.report button{display:inline-flex;align-items:center;min-height:44px;font:inherit;font-size:15px;color:var(--sr-accent,#6cc4ff);background:none;border:0;padding:0;cursor:pointer;text-decoration:underline;text-underline-offset:3px;touch-action:manipulation}
.report a:hover,.report button:hover{text-decoration-thickness:2px}.report button:active{opacity:.7}.report button:disabled{cursor:default;opacity:.6}
.report a:focus-visible,.report button:focus-visible{outline:2px solid currentColor;outline-offset:2px;border-radius:4px}
.report .sr-wait{height:64px;border-radius:4px;background:var(--sr-line,#2b3947);opacity:.5}`;

const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

export function ago(iso, now = Date.now()) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60e3));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}
/** Short label for the map or a list: "Siren reported, Kyiv" */
export const reportTitle = i => `${KIND[i.type] || KIND.other} reported, ${i.place.replace(/^(Off|Wider) /, m => m.toLowerCase())}`;

/** The sentences that say how far to trust a report. Exported so tests and lists use the same words. */
export function reportNotes(i) {
  const f = i.flags || [], out = [];
  out.push(i.firsthand ? `${many(i.authors, 'account', 'separate accounts')}. ${i.firsthand} ${i.firsthand === 1 ? 'seems' : 'seem'} to have seen or heard it.` : `${many(i.authors, 'account', 'separate accounts')}, passing on news. No eyewitness.`);
  out.push(f.includes('widened') ? 'Shown as a wide area because it could give away where soldiers are now.' : `Placed from the words in the posts, somewhere within about ${i.radiusKm} km.`);
  if (f.includes('drill')) out.push('The posts describe a drill or exercise.');
  if (f.includes('old-footage')) out.push('May be about an older event.');
  if (f.includes('place-ambiguous')) out.push('The place is uncertain. The posts could mean somewhere else.');
  if (f.includes('time-mismatch')) out.push('The time on the post does not match when it appeared.');
  return out;
}

export function showReport(box, incident) {
  if (!document.getElementById('sr-css')) { const s = el('style', CSS); s.id = 'sr-css'; document.head.append(s); }
  const root = el('div', '', 'report'), head = el('div'), list = el('ul'), foot = el('div'); foot.setAttribute('aria-live', 'polite');
  root.append(head, list, foot); box.replaceChildren(root);
  let i = incident, closed = false, busy = false, shown = FIRST;
  const got = new Map(), rows = new Set(); // post address -> post, or null when it was deleted

  const drawHead = () => {
    const when = el('p', '', 'sr-dim'), t = el('time', ago(i.lastSeen)); t.dateTime = i.lastSeen; t.title = new Date(i.lastSeen).toLocaleString();
    when.append('Last posted ', t); if (Date.parse(i.lastSeen) - Date.parse(i.firstSeen) > 10 * 60e3) when.append(`, first ${ago(i.firstSeen)}`);
    const [who, where, ...warn] = reportNotes(i);
    head.replaceChildren(el('h2', reportTitle(i)), el('p', 'Unverified', 'sr-warn'), when, el('p', who), el('p', where, 'sr-dim'), ...warn.map(w => el('p', w, 'sr-warn')));
  };
  const link = (p, words) => { const a = el('a', words); a.href = p.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  const row = p => {
    const li = el('li'), t = el('p', `${p.source}, ${ago(p.time)}`, 'sr-dim'); t.title = new Date(p.time).toLocaleString();
    if (p.source === 'X') {
      const b = el('button', 'Show the post from X'), spot = el('div'); b.type = 'button';
      b.onclick = async () => { b.disabled = true; b.textContent = 'Loading from X…'; try { await showX(p.url, spot); b.remove(); } catch { spot.replaceChildren(); b.disabled = false; b.textContent = 'X did not show it. Try again'; } };
      li.append(t, spot, b, ' ', link(p, 'Open on X')); return li;
    }
    const text = el('p', p.text || 'No words, only a picture or video.'); text.dir = 'auto';
    if (p.graphic) { const b = el('button', 'Marked as graphic. Show the text'); b.type = 'button'; b.onclick = () => b.replaceWith(text); li.append(t, b); } else li.append(t, text);
    li.append(link(p, p.hasMedia ? 'Open on Bluesky, with its picture or video' : 'Open on Bluesky')); return li;
  };
  const draw = async () => {
    if (closed || busy) return;
    const want = i.posts.slice(0, shown), bare = i.flags?.includes('widened');
    if (bare) { list.replaceChildren(...want.map((p, n) => { const li = el('li'); li.append(link(p, `Open post ${n + 1}, ${ago(p.time)}`)); return li; })); }
    else {
      const need = want.map(p => p.uri).filter(u => !got.has(u));
      if (need.length) {
        busy = true; const wait = el('li'); wait.append(el('div', '', 'sr-wait')); list.append(wait); foot.replaceChildren(el('p', 'Loading posts…', 'sr-dim'));
        // X links need no request, so they show even when Bluesky cannot be reached.
        for (const p of await loadPosts(need.filter(u => !u.startsWith('at://')))) { got.set(p.uri, p); if (!rows.has(p.uri)) { rows.add(p.uri); wait.before(row(p)); } }
        try { const bsky = need.filter(u => !got.has(u)), ps = await loadPosts(bsky); for (const u of bsky) got.set(u, ps.find(p => p.uri === u) || null); }
        catch {
          wait.remove(); busy = false; if (closed) return;
          const b = el('button', 'Try again'); b.type = 'button'; b.onclick = draw;
          foot.replaceChildren(el('p', 'The posts could not be loaded. Check the connection.'), b); return;
        }
        wait.remove(); busy = false; if (closed) return;
      }
      for (const p of want) if (got.get(p.uri) && !rows.has(p.uri)) { rows.add(p.uri); list.append(row(got.get(p.uri))); }
    }
    foot.replaceChildren();
    const gone = bare ? 0 : want.filter(p => got.get(p.uri) === null).length;
    if (gone) foot.append(el('p', gone === want.length ? 'These posts were deleted or are hidden from signed-out readers.' : `${many(gone, 'post was', 'posts were')} deleted or hidden by the author.`, 'sr-dim'));
    const rest = i.posts.length - want.length;
    if (rest > 0) { const b = el('button', `Show ${rest} more`); b.type = 'button'; b.onclick = () => { shown = i.posts.length; draw(); }; foot.append(b); }
  };
  drawHead(); draw();
  const tick = setInterval(drawHead, 60e3);
  return { update(n) { if (closed) return; i = n; drawHead(); draw(); }, close() { closed = true; clearInterval(tick); root.remove(); } };
}
