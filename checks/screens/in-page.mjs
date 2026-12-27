// These two functions run inside the page. They must not use anything from outside themselves.

/** Page elements: cut off, off the screen, too small to tap or read, or covered by something else. */
export const audit = () => {
  const out = new Map(), W = document.documentElement.clientWidth, H = innerHeight, touch = matchMedia('(pointer:coarse)').matches, sheet = document.querySelector('#panel.open'); // on a phone the open sheet is meant to cover the map and the timeline
  const label = e => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''} "${(e.getAttribute('aria-label') || e.textContent || e.placeholder || '').trim().replace(/\d+/g, 'N').slice(0, 32)}"`, say = (g, t) => out.set(g + t, [g, t]);
  if (document.documentElement.scrollWidth > W + 1) say('Runs off the side', `${document.documentElement.scrollWidth - W}px too wide`);
  for (const e of document.body.querySelectorAll('*')) {
    if (e.closest('svg,script,style,.sr,canvas')) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (r.width <= 1 || r.height <= 1 || !e.checkVisibility({visibilityProperty: true, opacityProperty: true})) continue;
    const text = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim());
    if (text) {
      if (e.scrollWidth > e.clientWidth + 1 && s.overflowX !== 'visible' && s.display !== 'inline') say('Text cut off', label(e));
      const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(); if (t.left < -1 || t.right > W + 1) say('Text off the screen', label(e));
      if (parseFloat(s.fontSize) < 12) say('Text too small', `${label(e)} ${s.fontSize}`);
    }
    if (!e.matches('a,button,input,textarea,select,summary,[role=slider]')) continue;
    if (touch && s.display !== 'inline' && (r.width < 43.5 || r.height < 43.5)) say('Too small to tap', `${label(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    let box = {left: 0, top: 0, right: W, bottom: H}; for (let q = e.parentElement; q; q = q.parentElement) if (getComputedStyle(q).overflowY !== 'visible') { const b = q.getBoundingClientRect(); box = {left: Math.max(box.left, b.left), top: Math.max(box.top, b.top), right: Math.min(box.right, b.right), bottom: Math.min(box.bottom, b.bottom)}; }
    // Three points across the control: one covered end is enough to make it look broken.
    for (const k of [0.15, 0.5, 0.85]) { const x = r.left + r.width * k, y = r.top + r.height / 2; if (x < box.left || x > box.right || y < box.top + 46 && e.closest('#body') || y < box.top || y > box.bottom) continue; const h = document.elementFromPoint(x, y); if (s.display !== 'inline' && h && h !== e && !e.contains(h) && !h.contains(e) && !(sheet?.contains(h) && !sheet.contains(e))) { say('Covered by something else', `${label(e)} under ${label(h)}`); break; } }
  }
  return [...out.values()];
};

/** What the map really drew, read from the boxes MapLibre placed: overlapping, off the globe, too small, too close to tap apart. */
export const drawn = () => {
  const m = tracker.map, pl = m.style.placement, W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight, frame = m.getCanvas().getBoundingClientRect(), problems = [], touch = matchMedia('(pointer:coarse)').matches;
  const items = [];
  for (const grid of [pl.collisionIndex.grid, pl.collisionIndex.ignoredGrid]) grid.boxKeys.forEach((k, i) => {
    const b = grid.bboxes.slice(i * 4, i * 4 + 4).map(v => v - 100), q = pl.retainedQueryData[k.bucketInstanceId]; if (!q) return; // the grid starts 100 px outside the screen
    const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; if (x < 0 || y < 0 || x > W || y > H) return;
    const layer = q.featureIndex.bucketLayerIDs[q.bucketIndex][0], source = m.getLayer(layer).source, fi = q.featureIndex, id = m.getSource(source).type === 'geojson' ? fi.loadVTLayers()[fi.sourceLayerCoder.decode(q.sourceLayerIndex)]?.feature(k.featureIndex).id : null;
    const edge = id != null && m.getFeatureState({source, id}).edge;
    if (edge) return; // the page has made this one invisible, because it is too near the globe's rim
    if (edge === undefined && layer.endsWith('-many') && m.getZoom() < 4.5) return problems.push(['Map groups left invisible', layer]); // the page shows a group only once it has checked where it is
    items.push({layer, b, x, y, key: k.bucketInstanceId + ':' + k.featureIndex});
  });
  const QUIET = new Set(['names', 'seas', 'o-place']), marks = items.filter(i => !QUIET.has(i.layer));
  const cut = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 3 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 3;
  for (let i = 0; i < items.length; i++) for (let j = 0; j < i; j++) if (items[i].key !== items[j].key && items[i].layer !== 'sel' && items[j].layer !== 'sel' && cut(items[i].b, items[j].b)) problems.push(['Map marks overlap', [items[i].layer, items[j].layer].sort().join(' on ')]);
  // The globe's edge, found by walking out from the middle until the map says a place is hidden behind it.
  const c = m.getCenter(), mid = m.project(c), R = Math.PI / 180; let edge = 0;
  if (m.getProjection()?.type === 'globe' && m.transform.isLocationOccluded) for (let d = 1; d < 90; d++) { const la = Math.asin(Math.sin(c.lat * R) * Math.cos(d * R)) / R, dx = Math.atan2(Math.sin(d * R) * Math.cos(c.lat * R), Math.cos(d * R) - Math.sin(c.lat * R) * Math.sin(la * R)) / R, at = {lng: c.lng + dx, lat: la}; if (m.transform.isLocationOccluded(at)) break; const q = m.project(at); edge = Math.max(edge, Math.hypot(q.x - mid.x, q.y - mid.y)); }
  if (edge && m.getZoom() < 4) for (const i of marks) if (Math.hypot(i.x - mid.x, i.y - mid.y) > edge + 12) problems.push(['Marks beside the globe', i.layer]);
  for (const i of marks) {
    if (Math.max(i.b[2] - i.b[0], i.b[3] - i.b[1]) < 12) problems.push(['Map marks too small to see', i.layer]);
    if (i.x > W / 6 && i.x < W * 5 / 6 && (i.b[0] < -4 || i.b[2] > W + 4)) problems.push(['Map names cut at the edge', i.layer]);
    const h = document.elementFromPoint(i.x + frame.x, i.y + frame.y); if (h && h.tagName !== 'CANVAS') i.under = h.closest('[id]')?.id || h.tagName;
  }
  for (const i of marks) if (i.under) problems.push(['Map marks under a panel', `${i.layer} under ${i.under}`]);
  if (touch) { const one = [...new Map(marks.filter(i => !/name/.test(i.layer)).map(i => [i.key, i])).values()]; for (let i = 0; i < one.length; i++) if (one.some((o, j) => j < i && Math.hypot(o.x - one[i].x, o.y - one[i].y) < 24)) problems.push(['Map marks too close to tap apart', one[i].layer]); }
  return {problems, count: new Set(marks.map(i => i.key)).size};
};
