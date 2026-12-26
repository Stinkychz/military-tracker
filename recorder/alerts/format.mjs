import { LABEL, RULES } from './rules.mjs';
// Some of this text comes from pages anybody can edit. Nothing in it may become a mention, link, image or HTML.
export const plain = (s, max = 600) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').replace(/https?:\/\/\S+/gi, '').replace(/@/g, '').replace(/#(?=\d)/g, 'no. ').replace(/[<>`*_[\]|\\~]/g, '').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
};
const link = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href.replace(/[()<>\s@]/g, encodeURIComponent) : ''; } catch { return ''; } };
const when = (t) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: RULES.zone }).format(t * 1000);
const dated = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d : Date.parse(d) ? `${when(Date.parse(d) / 1000)} Phoenix time` : 'not given');

export const title = (a) => plain(a.title, 110);
/** The first line is what a phone notification shows, so it says how sure this is. */
export function body(a, { mention = '', map = '' } = {}) {
  const parts = a.items.map((i) => {
    const u = link(i.url), src = plain(i.source, 120) || 'Tracker';
    return `**${plain(i.title, 160)}**\n${LABEL[i.label]}\n\n${plain(i.what)}\n\nSource: ${u ? `[${src}](${u})` : src}. As of: ${dated(i.asOf)}. Noticed: ${when(i.found)} Phoenix time.`;
  });
  return `${LABEL[a.items[0].label]}. ${plain(a.items[0].what, 160)}\n\n---\n\n${parts.join('\n\n---\n\n')}\n\n---\n\n${map ? `[Open the map](${map}). ` : ''}Sent automatically by the tracker.${mention ? ` For @${mention}.` : ''}\n\n${marker(a.id)}`;
}
export const marker = (id) => `<!-- tracker-alert:${id} -->`;

/** The same alert for the ntfy app: plain text, tapping it opens the issue. */
export function phone(a, { url = '', map = '' } = {}) {
  const [i, ...more] = a.items;
  const message = [`${LABEL[i.label]}.`, plain(i.what, 500), ...more.slice(0, 5).map((m) => `Also: ${plain(m.title, 160)}`)].join('\n');
  return { title: title(a), message, priority: a.urgent ? 5 : 4, sequence_id: a.id.replace(/[^\w-]/g, '-').slice(-64), ...(link(url) && { click: link(url) }), ...(link(map) && { actions: [{ action: 'view', label: 'Open the map', url: link(map) }] }) };
}
