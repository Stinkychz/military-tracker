// An open page keeps itself current. A phone can keep a tab open for days, and it would go on running the version it started with.
// Every file name in index.html carries a stamp of its content, so a different set of stamps means a newer version.
const LOOK = 5 * 6e4, REST = 60e3;
export const stamps = html => [...html.matchAll(/(?:src|href)="([^":]+\?v=\w+)"/g)].map(m => m[1]).sort().join();

/** Whether to load the newer version now: at once when the page has just been brought back, otherwise only once nobody has touched it for a minute.
 *  Never while something is open or the timeline is set to another time, because that would be lost. */
export const mayReload = ({busy, back, idle}) => !busy && (back || idle >= REST);

export function keepCurrent({busy, reload = () => location.reload(), doc = document, get = (...a) => fetch(...a), now = Date.now}) {
  const mine = stamps(doc.documentElement.outerHTML); let newer = false, looked = now(), touched = now(), hiddenAt = 0, backAt = -Infinity;
  for (const e of ['pointerdown', 'keydown', 'wheel']) doc.addEventListener(e, () => { touched = now(); backAt = -Infinity; }, {passive: true, capture: true});
  const go = () => { if (newer && !doc.hidden && mayReload({busy: busy(), back: now() - backAt < 1e4, idle: now() - touched})) { newer = false; reload(); } };
  async function look() {
    if (doc.hidden) return; looked = now();
    try { const r = await get('./', {cache: 'no-cache', signal: AbortSignal.timeout(15000)}), s = r.ok ? stamps(await r.text()) : ''; if (s && s !== mine) newer = true; } catch {}
    go();
  }
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) hiddenAt = now(); else if (hiddenAt && now() - hiddenAt > 3e4) { backAt = now(); look(); } });
  const timer = setInterval(() => { if (now() - looked >= LOOK) look(); else go(); }, 15e3); timer.unref?.();
  return {look, stop: () => clearInterval(timer)};
}
