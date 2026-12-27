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
