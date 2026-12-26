// What a ship's own article says in its info box: whether it still serves, its MMSI and IMO numbers, class and home port.
import { clean, plain } from './wiki.mjs';

const KEYS = 'status|decommissioned|out_of_service|struck|fate|homeport|home_port|identification|commissioned|in_service|recommissioned|class|country|type|launched|name';
const year = (s) => +(s.match(/\b(19|20)\d\d\b/g) || []).at(-1) || 0;
/** Fields of every career block, in both the old ("Ship status =") and the new ("|status=") style. */
export function careers(text) {
  const at = text.search(/\{\{\s*Infobox[ _]ship/i); if (at < 0) return [];
  let d = 0, end = at;
  for (; end < text.length; end++) { if (text.startsWith('{{', end)) { d++; end++; } else if (text.startsWith('}}', end)) { d--; end++; if (d <= 0 && !/^\s*\{\{\s*Infobox/i.test(text.slice(end + 1, end + 40))) break; } }
  const box = text.slice(at, end + 1).replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '');
  return box.split(/\{\{\s*Infobox[ _]ship[ /_]*(?=career|characteristics)/i).slice(1).map((part) => {
    const f = { career: /^career/i.test(part) };
    for (const m of part.matchAll(new RegExp(`\\n?\\s*\\|\\s*(?:Ship )?(${KEYS})\\s*=([\\s\\S]*?)(?=\\n\\s*\\||\\n\\s*\\}\\}|$)`, 'gi'))) { const k = m[1].toLowerCase().replace(' ', '_'), v = m[2]; if (v.trim()) f[k] = v; }
    return f;
  });
}
export function readArticle(text, today) {
  const c = careers(text), service = c.filter((x) => x.career);
  const ids = c.map((x) => x.identification || '').join('\n');
  const mmsi = [...ids.matchAll(/MMSI[^0-9\n]{0,60}?(\d{9})\b/gi)].map((m) => m[1]).at(0) || '', imo = ids.match(/IMO[^0-9\n]{0,60}?(\d{7})\b/i)?.[1] || '';
  const say = (x) => plain(clean(x || ''));
  let state = 'unknown', ended = 0, sure = false, as = '';
  if (service.length) {
    const st = service.map((x) => say(x.status)), now = +today.slice(0, 4);
    const ends = service.map((x) => Math.max(year(say(x.decommissioned)), year(say(x.out_of_service)), year(say(x.struck)), /scrap|sunk|sold|museum|broken up|foundered|dispos|artificial reef/i.test(say(x.fate)) ? year(say(x.fate)) || 1 : 0));
    const starts = service.map((x) => Math.max(year(say(x.commissioned)), year(say(x.in_service)), year(say(x.recommissioned))));
    const active = st.some((s) => /\b(active|in (?:active )?service|in commission|operational|commissioned|in use)\b/i.test(s) && !/\b(in|not |un)active|decommission|former|museum|retired|scrap|sunk\b/i.test(s));
    const over = (s) => /decommission|retired|scrap|museum|sunk|stricken|inactive|laid up|hulk|disposed|broken up|out of (?:service|commission)|awaiting disposal/i.test(s);
    sure = starts.some((y) => y >= 1960) || (active && !starts.some(Boolean));
    // A ship sold abroad serves under a new name there, which says nothing about the fleet that sold it.
    if (active && service.length > 1) as = say(service[st.findIndex((s) => /\b(active|in (?:active )?service|in commission|operational|commissioned|in use)\b/i.test(s))]?.name) || 'another name';
    if (st.some((s) => /under construction|on order|fitting out|planned|sea trials|launched|awaiting commission/i.test(s)) && !active && !starts.some((y) => y && y <= now)) state = 'building';
    else if (active) state = 'active';
    else if (service.every((x, i) => ends[i] && ends[i] <= now && !(starts[i] > ends[i]) || over(st[i]))) { state = 'retired'; ended = Math.max(...ends); }
    else if (starts.some((y, i) => y && !ends[i])) state = 'active';
  }
  const port = service.map((x) => say((clean(x.homeport || x.home_port || '')).split('\n').find((l) => plain(l)))).filter(Boolean).at(-1) || '';
  const chars = c.filter((x) => !x.career);
  return { state, ended, sure, as, mmsi, imo, port: port.length < 70 ? port : '', cls: say(chars.map((x) => x.class).find(Boolean)).slice(0, 80), type: say(chars.map((x) => x.type).find(Boolean)).slice(0, 80) };
}
