// How well this device keeps up while the map moves. A slow phone gets a slightly coarser map instead of a jerky one, and other files can ask to be told.
const KEY = 'mt-pace', STEPS = [2, 1.5, 1.15], SLOW = 45, saved = (() => { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && Date.now() - s.at < 14 * 864e5 ? s.step : 0; } catch { return 0; } })();
let step = STEPS[saved] ? saved : 0; const told = [];
/** Pixels drawn per screen pixel. */
export const sharpness = () => Math.min(globalThis.devicePixelRatio || 1, STEPS[step]);
/** Runs f once this device has proved slow, at once if it did on an earlier visit. For anything heavy that the map can do without. */
export function whenSlow(f) { step ? f() : told.push(f); }
/** The usual time between frames of one movement, in ms, or null when it was too short to judge. The first frames are left out, because they also load what comes into view. */
export function usual(times) { const gaps = times.slice(1).map((t, i) => t - times[i]).slice(3).sort((a, b) => a - b); return gaps.length < 8 ? null : gaps[gaps.length >> 1]; }
/** Two slow movements in a row take the map down one step. */
export function watch(map) {
  let times = null, slow = 0;
  map.on('movestart', () => { times = []; }); map.on('render', () => { times?.push(performance.now()); });
  map.on('moveend', () => {
    const ms = times && usual(times); times = null; if (ms == null || document.hidden) return;
    slow = ms > SLOW ? slow + 1 : 0; if (slow < 2 || step === STEPS.length - 1) return;
    slow = 0; step++; map.setPixelRatio(sharpness()); try { localStorage.setItem(KEY, JSON.stringify({step, at: Date.now()})); } catch {}
    for (const f of told.splice(0)) f();
  });
}

/**
 * While fingers move the map, what is on screen is stretched and nothing is fetched or sorted: every layer keeps its map pieces until the fingers stop.
 * Without this each layer loads new pieces at every zoom level that is only passed through. New ones still come on the way when the map would run empty or go blurry.
 */
export function steady(map, on = () => true) {
  const style = map.style, real = style._updateSources?.bind(style); if (!real) return; // not a public part of MapLibre: when it is gone, zooming is only slower
  let zoom = 0, middle = null, at = 0, ended = 0, timer = 0;
  map.on('moveend', () => { ended = performance.now(); clearTimeout(timer); timer = setTimeout(() => map.triggerRepaint(), REST + 10); });
  style._updateSources = where => {
    const now = performance.now(), moving = map.isMoving() || now - ended < REST;
    if (on() && middle && moving) { const p = map.project(middle), c = map.project(map.getCenter()), {clientWidth: w, clientHeight: h} = map.getContainer(); if (now - at < 250 || !leaves(map.getZoom() - zoom, Math.hypot(p.x - c.x, p.y - c.y), Math.min(w, h))) { map._sourcesDirty = true; return; } }
    zoom = map.getZoom(); middle = map.getCenter(); at = now; real(where);
  };
}
const REST = 160;
/** Whether the pieces on screen no longer do, after this much zoom and this far a drag. */
export const leaves = (zoomed, dragged, screen) => zoomed < -0.9 || zoomed > 3 || dragged > screen * 0.45 * 2 ** Math.max(0, zoomed);
/** Resolves once the map has been at rest for a moment. */
export const atRest = map => new Promise(done => { const look = () => map.isMoving() ? map.once('moveend', () => setTimeout(look, 200)) : done(); look(); });
/** While the page loads, a dozen files change the map, and drawing it 60 times a second for that starves everything else. It draws about 8 times a second then, and at full speed as soon as someone touches it. Returns the function that ends this. */
export function quiet(map) {
  const draw = map.triggerRepaint, box = map.getContainer(); let wait = 0, on = true;
  const end = () => { if (!on) return; on = false; clearTimeout(wait); delete map.triggerRepaint; for (const e of TOUCH) box.removeEventListener(e, end, true); map.triggerRepaint(); };
  for (const e of TOUCH) box.addEventListener(e, end, {capture: true, passive: true});
  map.triggerRepaint = () => { if (map.isMoving()) return draw.call(map); wait ||= setTimeout(() => { wait = 0; draw.call(map); }, 120); };
  return end;
}
const TOUCH = ['pointerdown', 'touchstart', 'wheel', 'keydown'];
