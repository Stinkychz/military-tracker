// Shares a conflict's own page (recorder/pages), which a chat can preview. The map's own address always previews as the whole map.
import {el} from './util.js';
import {keyOf} from './follow.js';
export const pageOf = (x, base) => new URL(`conflict/${keyOf(x)}.html`, base).href;
/** Opens the phone's share menu, or copies the link where there is none. `say` gets what happened in words. */
export function shareButton(x, say) {
  return el('button', {class: 'btn', type: 'button', style: 'margin:12px 0 0 8px', text: 'Share', onclick: async () => {
    const url = pageOf(x, document.baseURI), title = x.name || x.title;
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({title, url}); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); say('Link copied.'); } catch { say('Copy this link: ' + url); }
  }});
}
