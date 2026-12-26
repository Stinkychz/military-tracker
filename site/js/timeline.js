// The scrubber. Events stick to their times; the strip underneath shows when live positions were really being recorded.
import {el, DAY, dayMs, dayOf, fmtDay, fmtUtc, fmtLocal, fmtBoth} from './util.js';
import {COLOR} from './icons.js';
export function createTimeline(root, {onTime, onEvent, events, coverage}) {
  let days = 30, t = null, w = 600, timer = null, raf = 0;
  const now = () => Date.now(), start = () => now() - days * DAY, svgNS = {svg: true};
  const plot = el('div', {class: 'plot', role: 'slider', tabindex: 0, 'aria-label': 'Time shown on the map', 'aria-valuemin': 0, 'aria-valuemax': 100});
  const label = el('output', {class: 'when'}), play = el('button', {class: 'btn', id: 'play', onclick: () => timer ? stop() : run()}), nowBtn = el('button', {class: 'btn', id: 'now', text: 'Back to now', type: 'button', onclick: () => set(null)});
  const ranges = el('div', {class: 'seg', role: 'group', 'aria-label': 'Timeline length'}, [7, 30, 90].map(d => el('button', {'aria-pressed': String(d === days), text: `${d} days`, onclick: e => { days = d; for (const b of ranges.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); if (t && t < start()) set(start()); else draw(); }})));
  root.append(el('div', {class: 'tl-head'}, play, label, nowBtn, ranges), plot);
  const x = ms => (ms - start()) / (now() - start()) * w, at = px => start() + Math.min(1, Math.max(0, px / w)) * (now() - start());
  function draw() {
    w = plot.clientWidth || 600; const H = plot.clientHeight || 64, base = H - 22, bins = {};
    const s = el('svg', {width: w, height: H, 'aria-hidden': 'true'}), add = (tag, p) => s.append(el(tag, {...svgNS, ...p}));
    const step = days > 45 ? (w < 600 ? 21 : 7) : days > 10 ? (w < 600 ? 7 : 3) : (w < 600 ? 2 : 1);
    for (let d = dayMs(dayOf(now())), i = 0; d > start(); d -= DAY, i++) {
      if (days <= 45) add('line', {x1: x(d), x2: x(d), y1: 0, y2: base, stroke: '#23424a', 'stroke-width': 1});
      if (i % step === 0 && x(d) > 18 && x(d) < w - 24) { const l = el('text', {...svgNS, x: x(d), y: H - 3, 'text-anchor': 'middle', fill: COLOR.dim, 'font-size': 13, text: fmtDay(d)}); s.append(l); }
    }
    // Recording strip: bright where a feed answered, plain where nothing was recorded.
    add('rect', {x: 0, y: base, width: w, height: 3, fill: '#23424a'});
    for (const c of coverage().values()) for (const [ts, , ok] of c) if (ok && ts * 1000 > start()) add('rect', {x: x(ts * 1000), y: base, width: Math.max(1.5, 6e5 / (now() - start()) * w), height: 3, fill: COLOR.ink});
    const col = Math.max(9, w / days / 2), r = 3.6, most = Math.floor((base - 6) / 9);
    for (const e of events()) {
      if (e.t < start() || e.t > now() + DAY || e.quiet) continue;
      const k = Math.round(Math.min(w - 5, x(Math.min(e.t, now()))) / col), n = bins[k] = (bins[k] || 0) + 1; if (n > most) continue;
      const cx = Math.min(w - 5, Math.max(5, k * col)), cy = base - 1 - n * 9 + 2, c = e.cls === 'fight' ? COLOR.fight : e.cls === 'signal' ? COLOR.tension : COLOR.dim;
      add('path', {d: `M${cx} ${cy - r - 0.8}L${cx + r + 0.8} ${cy}L${cx} ${cy + r + 0.8}L${cx - r - 0.8} ${cy}Z`, fill: n === most ? 'none' : c, stroke: c, 'stroke-width': 1.2, 'data-id': e.id});
    }
    const hx = t ? x(t) : w - 1; add('line', {x1: hx, x2: hx, y1: 0, y2: base + 3, stroke: COLOR.ink, 'stroke-width': 2}); add('circle', {cx: Math.min(w - 7, Math.max(7, hx)), cy: base + 1.5, r: 7, fill: COLOR.ink, stroke: '#071317', 'stroke-width': 2});
    plot.replaceChildren(s);
    const local = t ? fmtLocal(t) : ''; label.replaceChildren(t ? fmtUtc(t) : 'Now', ...(local ? [el('small', {text: local})] : [])); nowBtn.hidden = !t; root.classList.toggle('past', !!t);
    play.textContent = timer ? 'Pause' : 'Play'; plot.setAttribute('aria-valuenow', Math.round((t ? (t - start()) / (now() - start()) : 1) * 100)); plot.setAttribute('aria-valuetext', t ? fmtBoth(t) : 'Now');
  }
  function set(v, quiet) { t = v && now() - v > 6e4 * (days > 10 ? 60 : 10) ? v : null; if (!t) stop(true); cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); if (!quiet) onTime(t); }
  function stop(skip) { clearInterval(timer); timer = null; if (!skip) draw(); }
  function run() { if (!t) set(start()); timer = setInterval(() => set((t || now()) + days * DAY / 240), 125); draw(); }
  // A fingertip covers several marks, so a tap picks the nearest event within reach. A tap on the dates below sets the time.
  const eventAt = e => {
    const box = plot.getBoundingClientRect(), y = e.clientY - box.top; if (y > box.height - 18) return null;
    const reach = touch ? 16 : 7; let id = null, best = reach;
    for (const m of plot.querySelectorAll('[data-id]')) { const b = m.getBoundingClientRect(), d = Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY); if (d <= best) { best = d; id = m.dataset.id; } }
    return id;
  };
  let down = null, touch = false, dragged = false;
  plot.addEventListener('pointerdown', e => { stop(true); down = {moved: false}; touch = e.pointerType === 'touch'; dragged = false; plot.setPointerCapture(e.pointerId); });
  const px = e => e.clientX - plot.getBoundingClientRect().left;
  plot.addEventListener('pointermove', e => { if (!down) return; if (!down.moved && Math.abs(px(e) - (down.px ??= px(e))) < 4) return; down.moved = true; set(at(px(e))); });
  plot.addEventListener('pointerup', () => { dragged = !!down?.moved; down = null; });
  // Acting on the click, not on lifting the finger, stops the same tap from also landing on the sheet it opens.
  plot.addEventListener('click', e => { if (dragged) return; const id = eventAt(e); if (id) onEvent(id); else set(at(px(e))); });
  plot.addEventListener('pointercancel', () => down = null);
  plot.addEventListener('keydown', e => { const s = {ArrowLeft: -1, ArrowRight: 1, PageDown: -7, PageUp: 7}[e.key]; if (s) { e.preventDefault(); set(Math.max(start(), (t || now()) + s * DAY)); } if (e.key === 'End') { e.preventDefault(); set(null); } if (e.key === 'Home') { e.preventDefault(); set(start()); } });
  new ResizeObserver(draw).observe(plot);
  return {draw, set, get time() { return t; }, get playing() { return !!timer; }};
}
