// Finds dated places in a ship's own article: "On 14 August 2025, INS Rana arrived at the Port of Colombo".
// Only sentences with one full date, a word for arriving or leaving, and a place straight after it. Anything vaguer is passed over.
import { clean, plain } from './wiki.mjs';
import { bare } from './names.mjs';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const M = 'January|February|March|April|May|June|July|August|September|October|November|December';
const DATE = new RegExp(`\\b(?:(\\d{1,2}) (${M})|(${M}) (\\d{1,2})),? (20\\d\\d)\\b`, 'g');
const IN = /\b(arriv(?:ed|ing) (?:at|in|to|off)|dock(?:ed|ing) (?:at|in)|moor(?:ed|ing) (?:at|in|off)|anchored (?:at|in|off)|berthed (?:at|in)|visit(?:ed|ing)|(?:port|goodwill|courtesy) (?:call|visit) (?:to|at|in)|made a port call (?:to|at|in)|called at|entered(?: the)? port (?:of|at)|return(?:ed|ing) (?:home )?to|(?:spotted|seen|photographed|observed|sighted) (?:at|in|off|near)|commissioned (?:at|in)|transit(?:ed|ing)(?: through)?|passed through|entered)\b/i;
const OUT = /\b(depart(?:ed|ing)(?: from)?|left|set sail from|sailed from)\b/i;
const MAYBE = /\b(?:will|would|plan(?:s|ned)?|expect(?:ed|s)?|scheduled|intend(?:s|ed)?|might|may (?:have|be)|could|due to|slated|cancel\w*|postpone\w*|was to|former(?:ly)?|unconfirmed|denied|did not|not)\b/i;

/** [{ t: 'YYYY-MM-DD', place, title, status }] from one article. `title` is the article of the place, `place` its words. */
export function visits(text, name, today, days = 400) {
  const out = [], own = bare(name).split(' ').filter((w) => w.length > 2);
  const body = text.replace(/\{\{\s*Infobox[\s\S]*?\n\}\}/gi, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '').replace(/\{\{(?:cite|efn|sfn)[^{}]*\}\}/gi, '');
  for (const line of body.split('\n')) {
    if (/^\s*[|!{}=]/.test(line)) continue;
    for (const raw of clean(line.replace(/^[*:#]+/, '')).split(/(?<=[a-z\d)\u0003”"][.!?])\s+(?=[\p{Lu}\u0001“"])/u)) {
      const s = plain(raw), dates = [...s.matchAll(DATE)];
      if (dates.length !== 1 || MAYBE.test(s)) continue;
      const [, d1, m1, m2, d2, y] = dates[0], t = `${y}-${String(MONTHS.indexOf((m1 || m2).toLowerCase()) + 1).padStart(2, '0')}-${(d1 || d2).padStart(2, '0')}`;
      const age = (Date.parse(today) - Date.parse(t)) / 86400e3; if (!(age >= -31 && age <= days)) continue;
      // The sentence has to be about this ship: it names the ship, or carries on with "she" or "the ship".
      if (!(own.length && own.every((w) => bare(s).includes(w))) && !/^(?:(?:On|In)\b[^,]*, )?(?:she|it|the (?:ship|vessel|frigate|destroyer|carrier|cruiser|corvette|cutter|submarine))\b/i.test(s)) continue;
      const line2 = raw.replace(DATE, ' ').replace(/\s+(?:on|in)\s+(?=[,\s])/gi, ' ').replace(/\s+/g, ' ');
      for (const [re, status] of [[IN, 'port'], [OUT, 'underway']]) {
        const hit = re.exec(line2); if (!hit) continue;
        const rest = line2.slice(hit.index + hit[0].length, hit.index + hit[0].length + 160), l = rest.match(/^[^\u0001.;]{0,28}\u0001([^\u0002]*)\u0002([^\u0003]*)\u0003/);
        const words = plain(rest).replace(/^(?:the|its|her|a|an)\s+/i, '');
        if (l && !/^(?:USS|HMS|INS|KRI|JS) |class |navy|exercise|\bflag\b/i.test(l[1])) out.push({ t, title: l[1], place: plain(l[2]), status, how: hit[1].toLowerCase() });
        else if (/^\p{Lu}/u.test(words)) out.push({ t, title: '', place: words.split(/[.,;]| (?:on|for|to|as|after|during|where|with|and|in) /)[0].slice(0, 60), status, how: hit[1].toLowerCase() });
        break;
      }
    }
  }
  return out;
}
