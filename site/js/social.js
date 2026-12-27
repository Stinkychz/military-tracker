// Unverified reports from the public for the map: live posts while the page is open, the recorder's files for the rest.
// Loaded only when the layer is on, so nothing here can stop the map from opening.
const DAY = 864e5, HOUR = 36e5, EVERY = 5 * 6e4;
const file = async name => { try { const r = await fetch('data/social/' + name, {cache: 'no-cache', signal: AbortSignal.timeout(15000)}); const v = r.ok ? await r.json() : null; return v?.version === 1 ? v : null; } catch { return null; } };
const usable = i => i?.id && Number.isFinite(i.lat) && Number.isFinite(i.lon) && Array.isArray(i.posts) && i.posts.length > 0;

/** Live incidents win. A recorded one is dropped when it is the same incident seen again. */
export function merge(live, recorded, {km, FAMILY}) {
  const uris = new Set(live.flatMap(i => i.posts.map(p => p.uri)));
  const same = (a, b) => FAMILY[a.type] === FAMILY[b.type] && km(a, b) < Math.max(40, Math.min(150, Math.max(a.radiusKm, b.radiusKm))) && Date.parse(a.firstSeen) - Date.parse(b.lastSeen) < 10 * HOUR && Date.parse(b.firstSeen) - Date.parse(a.lastSeen) < 10 * HOUR;
  return [...live, ...recorded.filter(r => !r.posts.some(p => uris.has(p.uri)) && !live.some(l => same(l, r)))];
}
/** What had been posted in the day before t. */
export const during = (list, t) => list.filter(i => Date.parse(i.firstSeen) <= t && Date.parse(i.lastSeen) > t - DAY).sort((a, b) => a.lastSeen < b.lastSeen ? 1 : -1);

export function createReports(onChange) {
  const seen = new Map(), days = new Map(); let lib, panel, layer, on = false, state = 'off', recorded = null, readAt = 0;
  const decorate = i => { const title = panel.reportTitle(i); return {...i, isSocial: true, title, name: title}; };
  const readLatest = async () => { if (Date.now() - readAt < EVERY) return; readAt = Date.now(); const v = await file('latest.json'); if (v) recorded = {...v, incidents: v.incidents.filter(usable)}; };
  const day = async d => { if (!days.has(d) || Date.now() - days.get(d).at > EVERY) { days.set(d, {at: Date.now(), p: file(d + '.json')}); if (days.size > 12) days.delete(days.keys().next().value); } return (await days.get(d).p)?.incidents?.filter(usable) || []; };
  return {
    /** With live false only the recorded reports are shown. Live posts need a big list of place names, so they wait until someone looks closer. */
    async set(want, live = true) {
      on = want;
      if (!on) { layer?.stop(); layer = null; seen.clear(); state = 'off'; return; }
      try { [lib, panel] = await Promise.all([import('../social/social-layer.js'), import('../social/social-panel.js')]); } catch { state = 'failed'; onChange(); return; }
      if (!on) return;
      if (live && !layer) layer = lib.start({onIncident: i => { seen.set(i.id, i); onChange(); }, onRemove: id => { seen.delete(id); onChange(); }, onStatus: s => { if (state !== s) { state = s; onChange(); } }});
      await readLatest(); onChange();
    },
    /** Reports to show for time t, newest first. */
    async at(t, isNow) {
      if (!on || !panel) return [];
      if (isNow) { await readLatest(); return during(merge([...seen.values()], recorded?.incidents || [], lib), t).map(decorate); }
      const d = ms => new Date(ms).toISOString().slice(0, 10), lists = await Promise.all([2, 1, 0].map(n => day(d(t - n * DAY))));
      return during([...new Map(lists.flat().map(i => [i.id, i])).values()], t).map(decorate);
    },
    show: (box, i) => panel.showReport(box, i),
    get note() {
      if (state === 'failed') return 'Could not be loaded. Turn off and on to retry';
      if (state === 'live') return layer?.mode === 'poll' ? 'Unverified posts, checked every minute' : 'Unverified posts, arriving live';
      if (state === 'connecting') return 'Unverified posts, connecting to live ones';
      return recorded ? 'Unverified. Recorded posts, not live now' : 'Unverified posts, connecting';
    },
    get since() { return recorded?.recordingSince; },
  };
}
