// Finds dated places of named warships in China's military news, in Chinese and in English.
// Chinese reports rarely name the water: "recently, the frigates A and B of the Southern Theater navy trained at sea". That still says the ship was
// out with its own fleet that week, so it is kept with the whole home sea as its area, and `vague` says no place was named.
import fs from 'node:fs';
import { slug } from './names.mjs';

const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const GAZ = read('./places.json'), NAMES = read('./china-names.json');
const PLACES = Object.entries(read('./places-zh.json')).map(([name, zh]) => {
  const port = GAZ.ports[name], at = port || GAZ.seas[name]; if (!at) throw new Error(`places-zh.json names ${name}, which places.json does not have`);
  return { name, zh, lat: at[0], lon: at[1], radiusKm: port ? 8 : at[2] };
});
/** Where each fleet usually trains. Wide on purpose. */
export const WATERS = {
  Northern: { place: 'Training with the Northern fleet, no place named', lat: 36.8, lon: 122.5, radiusKm: 500 },
  Eastern: { place: 'Training with the Eastern fleet, no place named', lat: 28.5, lon: 123.5, radiusKm: 600 },
  Southern: { place: 'Training with the Southern fleet, no place named', lat: 16.5, lon: 112.5, radiusKm: 900 },
};
export const fleetOf = (s) => (/north/i.test(s || '') ? 'Northern' : /east/i.test(s || '') ? 'Eastern' : /south/i.test(s || '') ? 'Southern' : null);
const key = (s) => slug(s).replace(/\blake\b/g, 'hu').replace(/-/g, '');
/** Finds one ship by its number and name, or by a name that only one ship has. */
export function chinaShips(units) {
  const by = new Map(), hull = new Map(), add = (m, k, u) => m.set(k, m.has(k) && m.get(k) !== u ? null : u);
  for (const u of units) if (u.country === 'CN' && u.status !== 'building' && !/coast guard/i.test(u.operator)) { for (const n of u.name.split('/')) if (key(n).length > 3) add(by, key(n), u); if (/^\d{2,3}$/.test(u.hull)) add(hull, u.hull, u); }
  return (name, number) => { const n = by.get(key(name)); if (!number) return n || null; const h = hull.get(number); return h && (h === n || key(h.name).slice(0, 4) === key(name).slice(0, 4)) ? h : n && !n.hull ? n : null; };
}
const row = (u, t, at, status, source, url, vague) => ({ country: 'CN', name: u.name, hull: u.hull, t, place: at.place, lat: at.lat, lon: at.lon, radiusKm: at.radiusKm, status, source, url, ...(vague ? { vague: true } : {}) });

const OLD = /资料图|曾经?|去年|前年|历史上|退役|首舰|年前|当年|下水|即将|计划|将于|将赴|预计/;
const FAR = /远海|远洋|大洋|护航|访问|西太平洋|印度洋|亚丁湾|环球/;
const RECENT = /近日|日前|连日来|前不久|今天|今日|当天|本月|初冬|冬日|隆冬/;
const ARRIVE = /抵达|靠泊|停靠|返回|到达|进驻|开放|参观|码头/, LEAVE = /启航|起航|离开|驶离|解缆|出发/;
/** Day a Chinese sentence names: 12月18日, or 18日 on its own for the month of publication. */
export function zhDay(s, published) {
  const all = [...s.matchAll(/(?:(20\d\d)年)?(?:(\d{1,2})月)?(\d{1,2})日(?!报)/g)].map(([, y, m, d]) => {
    let t = `${y || published.slice(0, 4)}-${(m || published.slice(5, 7)).padStart(2, '0')}-${d.padStart(2, '0')}`;
    if (!y && t > published) t = m ? `${published.slice(0, 4) - 1}${t.slice(4)}` : new Date(Date.parse(published.slice(0, 7) + '-01') - 86400e3).toISOString().slice(0, 8) + d.padStart(2, '0');
    return Date.parse(t) && t <= published && Date.parse(published) - Date.parse(t) < 45 * 86400e3 ? t : null;
  });
  return new Set(all).size === 1 ? all[0] : all.length ? null : undefined;
}
const zhPlace = (s) => { const T = s.replace(/[\u4e00-\u9fff]{2,4}舰/g, '舰').replace(/(?:东|南|北)部战区|东海舰队|南海舰队|北海舰队|上海合作/g, ''), hit = PLACES.filter((p) => T.includes(p.zh) && !new RegExp(`${p.zh}(?:籍|人|海军|大学|路)`).test(T)), ports = hit.filter((p) => p.radiusKm <= 8), pick = ports.length ? ports : hit; return pick.length === 1 ? pick[0] : pick.length ? null : undefined; };

export function chinesePage(html) {
  const t = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ').replace(/<\/(?:p|div|h\d|li|td)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;|&emsp;|\u3000/g, ' ').replace(/[\u200b\u200c]/g, '');
  const published = t.match(/发布：?\s*(20\d\d-\d\d-\d\d)/)?.[1], body = t.slice(Math.max(0, t.search(/发布：?\s*20\d\d/))).replace(/(?:纠错\/举报|互联网新闻信息服务许可证)[\s\S]*$/, '');
  return published ? { published, text: body } : null;
}
/** Ships in one article of the People's Liberation Army's own news site, 81.cn. */
export function fromChinese({ text, published, url, source = 'China Military Online (Chinese)' }, find) {
  const list = text.split(/(?<=[。！？])|\n+/).map((s) => s.replace(/\s+/g, '')).filter((s) => s.length > 5), out = new Map();
  const theater = list.map((s) => s.match(/(东|南|北)部战区(?:海军)?/)?.[1]).find(Boolean), dated = list.slice(0, 6).some((s) => RECENT.test(s)), far = list.some((s) => FAR.test(s));
  for (const [i, s] of list.entries()) {
    if (OLD.test(s)) continue;
    const ships = [...s.matchAll(/([\u4e00-\u9fff]{2,5})舰(?!队|艇|长|员|载|岛|桥|机|炮|首|尾|体|面|号|种|型|名)/g)].map((m) => { for (let n = Math.min(5, m[1].length); n > 1; n--) { const z = NAMES[m[1].slice(-n)]; if (z) return find(z, z === 'Taiyuan' ? '131' : ''); } return null; }).filter(Boolean);
    if (!ships.length) continue;
    const said = zhDay(s, published); if (said === null) continue;
    const at = zhPlace(s); if (at === null) continue;
    const t = said || (RECENT.test(s) || dated || /某海域/.test(s) ? published : null); if (!t) continue;
    if (at && (at.radiusKm > 8 || ARRIVE.test(s) || LEAVE.test(s))) for (const u of ships) out.set(u.id, row(u, t, { ...at, place: said ? at.name : `${at.name} (day of the report)` }, at.radiusKm > 8 || LEAVE.test(s) ? 'underway' : 'port', source, url));
    else if (!at && !far && /训练|演练|演习|考核|巡逻|海域/.test(s + (list[i + 1] || ''))) for (const u of ships) {
      const f = theater ? { 东: 'Eastern', 南: 'Southern', 北: 'Northern' }[theater] : fleetOf(u.fleet || u.homePort); if (f && !out.has(u.id)) out.set(u.id, row(u, t, WATERS[f], 'underway', source, url, true));
    }
  }
  return [...out.values()];
}
const ENGLISH = /\b(?:frigates?|destroyers?|corvettes?|(?:hospital|supply|replenishment|training|landing|assault|rescue|naval|navy|support) (?:ships?|vessels?)|(?:transport|landing) docks?|ships?|vessels?)\s+((?:[A-Z][\p{L}’']+ ?){1,3})(?:\(Hull (\d{1,3})\))?((?:\s*(?:,|and|, and)\s*(?:the )?(?:[A-Z][\p{L}’']+ ?){1,2}\(Hull \d{1,3}\))*)/gu;
/** Chinese ships an English sentence names, with or without a hull number. */
export function shipsNamed(s, find) {
  const out = new Set(), take = (name, h) => { const w = name.trim().split(' '); for (let n = w.length; n; n--) { const u = find(w.slice(0, n).join(' '), h); if (u) return out.add(u); } };
  for (const m of s.matchAll(ENGLISH)) { take(m[1], m[2]); for (const x of (m[3] || '').matchAll(/((?:[A-Z][\p{L}’']+ ?){1,2})\(Hull (\d{1,3})\)/gu)) take(x[1], x[2]); }
  for (const m of s.matchAll(/((?:[A-Z][\p{L}’']+ ){1,3})\(Hull (\d{1,3})\)/gu)) { const w = m[1].trim().split(' '); for (let n = 0; n < w.length; n++) { const u = find(w.slice(n).join(' '), m[2]); if (u) { out.add(u); break; } } }
  return [...out];
}
/** A photo caption of training that names the ship, not the water. */
export function training(s, u, t, source, url, article = s) {
  if (!/\btraining|exercise|\bdrill/i.test(s) || /far[- ]sea|escort task ?force|goodwill|\bGulf\b|port call|airshow|exhibition/i.test(article)) return null;
  const f = fleetOf(s.match(/(Northern|Eastern|Southern) Theater/)?.[1] || u.fleet || u.homePort); return f ? row(u, t, WATERS[f], 'underway', source, url, true) : null;
}
