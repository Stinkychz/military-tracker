#!/usr/bin/env node
// Finds the base of each Chinese and Russian ship. English lists give only the fleet. The Russian Wikipedia's fleet list has a column for the base,
// and the Chinese Wikipedia's articles on the three fleets list every flotilla with its base and its ships' hull numbers.
// Run by a developer when a new copy of those pages is out, never by the recording. Writes bases.json, which homes.mjs reads.
// Usage: node recorder/roster/ships/bases.mjs --roster <ships.json> [--day 20261201]
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { findPages, latestDump, readPages } from './dump.mjs';
import { latin, plainName } from './russian.mjs';

const RU = 'Список кораблей Военно-морского флота Российской Федерации';
const ZH = { 中国人民解放军北部战区海军: 'North Sea Fleet', 中国人民解放军东部战区海军: 'East Sea Fleet', 中国人民解放军南部战区海军: 'South Sea Fleet' };
/** Town as the page writes it -> name on the map, latitude, longitude of its naval harbour. The first that fits counts. */
const RU_TOWN = { Севастополь: ['Sevastopol', 44.62, 33.53], Владивосток: ['Vladivostok', 43.11, 131.89], Балтийск: ['Baltiysk', 54.64, 19.89], 'Санкт-Петербург': ['St. Petersburg and Kronstadt', 59.98, 29.76], Североморск: ['Severomorsk', 69.075, 33.42], Мурманск: ['Murmansk', 68.98, 33.06], Новороссийск: ['Novorossiysk', 44.72, 37.8], Астрахань: ['Astrakhan', 46.34, 48.02], 'Оленья Губа': ['Olenya Guba', 69.215, 33.36], Полярный: ['Polyarny', 69.2, 33.47], 'Петропавловск-Камчатский': ['Petropavlovsk-Kamchatsky', 53.01, 158.65], Вилючинск: ['Vilyuchinsk', 52.92, 158.42], Фокино: ['Fokino', 42.97, 132.41], Гаджиево: ['Gadzhiyevo', 69.255, 33.33], Архангельск: ['Arkhangelsk', 64.54, 40.51], Махачкала: ['Kaspiysk', 42.87, 47.66], Каспийск: ['Kaspiysk', 42.87, 47.66], Северодвинск: ['Severodvinsk', 64.58, 39.8], 'Советская Гавань': ['Sovetskaya Gavan', 48.97, 140.29], Видяево: ['Vidyayevo', 69.32, 32.8], Заозёрск: ['Zapadnaya Litsa', 69.42, 32.42], Калининград: ['Kaliningrad', 54.7, 20.47], Завойко: ['Petropavlovsk-Kamchatsky', 53.01, 158.65], Выборг: ['Vyborg', 60.71, 28.73], Темрюк: ['Temryuk', 45.33, 37.38], Приморск: ['Primorsk', 60.36, 28.62], Сочи: ['Sochi', 43.58, 39.72], Феодосия: ['Feodosia', 45.03, 35.4], Магадан: ['Magadan', 59.55, 150.79], Находка: ['Nakhodka', 42.81, 132.88], Островной: ['Gremikha', 68.06, 39.5], Мишуково: ['Mishukovo', 69.04, 33.04] };
const ZH_TOWN = { 古镇口: ['Guzhenkou, Qingdao', 35.74, 119.93], 黄岛: ['Huangdao, Qingdao', 36.05, 120.17], 旅顺: ['Lüshun', 38.8, 121.25], 海洋岛: ['Haiyang Island', 39.06, 123.16], 刘公岛: ['Weihai', 37.5, 122.17], 定海: ['Dinghai, Zhoushan', 30.0106, 122.0656], 长涂: ['Changtu, Zhoushan', 30.24, 122.3], 连云港: ['Lianyungang', 34.75, 119.43], 吴淞: ['Wusong, Shanghai', 31.38, 121.5], 虬江: ['Qiujiang, Shanghai', 31.32, 121.56], 三都澳: ['Sandu Bay, Ningde', 26.65, 119.67], 厦门: ['Xiamen', 24.45, 118.07], 奉化: ['Fenghua, Ningbo', 29.52, 121.52], 舟山: ['Zhoushan', 30.0106, 122.0656], 青岛: ['Qingdao', 36.0958, 120.3132], 大连: ['Dalian', 38.92, 121.65], 麻斜: ['Zhanjiang', 21.2, 110.42], 赤坎: ['Zhanjiang', 21.2, 110.42], 湛江: ['Zhanjiang', 21.2, 110.42], 亚龙湾: ['Yalong Bay, Sanya', 18.225, 109.555], 榆林: ['Yulin, Sanya', 18.23, 109.55], 昂船洲: ['Stonecutters Island, Hong Kong', 22.32, 114.13], 黄埔: ['Huangpu, Guangzhou', 23.09, 113.42], 海珠: ['Guangzhou', 23.09, 113.3], 北海: ['Beihai', 21.48, 109.08], 新会: ['Xinhui, Jiangmen', 22.3, 113.08] };
/** Names the English list spells its own way. */
const SPELT = { Мытищи: 'Mytischchi', 'Великий Устюг': 'Velikiy Ustug', 'Лейтенант Римский-Корсаков': 'Lieutenant Rimskiy-Korsakov', 'Мичман Лермонтов': 'Midshipman Lermontov' };
/** Each fleet's own waters. A base outside them means the two lists disagree, and then no base is given. */
const HOME = { 'North Sea Fleet': (a, o) => o > 117 && a > 35.5, 'East Sea Fleet': (a, o) => o > 117 && a < 36, 'South Sea Fleet': (a, o) => o < 116, 'Northern Fleet': (a, o) => o < 45 && a > 64, 'Baltic Fleet': (a, o) => o < 31 && a < 61, 'Black Sea Fleet': (a, o) => o < 41 && a < 46, 'Caspian Flotilla': (a, o) => o > 46 && a < 47, 'Pacific Fleet': (a, o) => o > 130 };
const townIn = (s, towns) => Object.entries(towns).map(([k, v]) => [s.indexOf(k), v]).filter(([i]) => i >= 0);
const plain = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').replace(/\[\[(?:[^[\]|]*\|)?([^[\]]*)\]\]/g, '$1').replace(/'''/g, '');

/** Rows of the Russian list with every merged cell filled in: [{ names, hull, base, building }]. */
export function russianList(text) {
  const out = [];
  for (const [, table] of plain(text.split('== Средиземноморская оперативно')[0]).matchAll(/\n\{\| class=wide([\s\S]*?)\n\|\}/g)) {
    const head = (table.match(/\n!(.*?)\n/)?.[1] || '').split('!!'), at = head.findIndex((h) => h.includes('пункт базирования')); if (at < 0) continue;
    const span = new Map();
    for (const r of table.split(/\n\|-[^\n]*/).slice(1)) {
      const cells = r.split(/\n\|/).slice(1).flatMap((c) => c.split('||')); if (!cells.length) continue;
      const row = [];
      for (let col = 0; cells.length || span.get(col)?.left > 0;) {
        const up = span.get(col); if (up?.left > 0) { row.push(up.cell); up.left--; col++; continue; }
        const c = cells.shift(), m = c.match(/^\s*((?:[a-z]+\s*=\s*(?:"[^"]*"|[^|"]*?)\s*)+)\|([\s\S]*)$/), a = m?.[1] || '', cell = { a, v: (m ? m[2] : c).trim() };
        row.push(cell); const n = +(a.match(/rowspan="?(\d+)/)?.[1] || 1); if (n > 1) span.set(col, { left: n - 1, cell });
        const wide = +(a.match(/colspan="?(\d+)/)?.[1] || 1); for (let k = 1; k < wide; k++) row.push(cell); col += wide;
      }
      if (row.length > at + 1) out.push({ names: row[1].v, hull: row[2].v, base: (/ВМБ/.test(row[at].v) ? row[at] : row.find((c) => /^[^.]*ВМБ[^.]*\((?:г|пос|город)/.test(c.v)) || row[at]).v, building: /D0F0C0/i.test(row[1].a) });
    }
  }
  return out;
}
/** Ships under each Chinese flotilla: [{ hull, zh, town }]. A heading without a base takes none from its neighbour. */
export function chineseFlotillas(text) {
  const out = [], levels = [];
  for (const line of plain(text.slice(Math.max(0, text.search(/={2,}\s*作战序列/)))).replace(/<s>[\s\S]*?<\/s>/g, '').split('\n')) {
    const depth = line.match(/^\*+/)?.[0].length; if (!depth) continue;
    const ships = [...line.replace(/^.*?艘[:：]/, '').matchAll(/(?<![\d（(原])(\d{2,3})(?:（原[^）]*）)?\s*([\u4e00-\u9fff]{2,5})(?=（|、|，|。|\s|$)/g)];
    if (/艘[:：]/.test(line)) { const town = levels.slice(0, depth).filter(Boolean).at(-1); if (town) for (const [, hull, zh] of ships) out.push({ hull, zh, town }); continue; }
    levels.length = depth; const hit = townIn(line, ZH_TOWN); levels[depth] = hit[0]?.[1] || (/支队|基地/.test(line) ? null : undefined);
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
  const units = JSON.parse(fs.readFileSync(arg('roster'))).units.filter((u) => u.status !== 'building'), day = arg('day') || await latestDump(), asOf = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}`;
  const read = async (wiki, titles) => { const at = await findPages(day, (t) => titles.includes(t), '', wiki); return readPages(day, titles, at, wiki); };
  const [ru, zh] = await Promise.all([read('ruwiki', [RU]), read('zhwiki', Object.keys(ZH))]);
  const NAMES = JSON.parse(fs.readFileSync(new URL('./china-names.json', import.meta.url))), out = new Map(), odd = [];
  const put = (u, [port, lat, lon], url) => { if (u.fleet && !HOME[u.fleet](lat, lon)) { odd.push(`${u.name} is ${u.fleet}, not ${port}`); return; } const o = out.get(u.id); if (o && o.port !== port) { o.port = null; return; } if (!o) out.set(u.id, { country: u.country, name: u.name, hull: u.hull, port, lat, lon, asOf, url }); };

  const cn = units.filter((u) => u.country === 'CN' && !/coast guard/i.test(u.operator)), byHull = Map.groupBy(cn, (u) => u.hull);
  for (const t of Object.keys(ZH)) for (const s of chineseFlotillas(zh[t].text)) {
    // The number and the name must agree, or one of the two lists is out of date. Numbers change, so a name only one ship has will do.
    const same = (u) => NAMES[s.zh] && plainName(NAMES[s.zh]).slice(0, 4) === plainName(u.name).slice(0, 4), at = byHull.get(s.hull) || [], named = cn.filter((u) => NAMES[s.zh] && plainName(NAMES[s.zh]) === plainName(u.name));
    const us = at.length === 1 && (same(at[0]) || !NAMES[s.zh]) ? at : at.filter(same).length === 1 ? at.filter(same) : named; if (us.length !== 1) { odd.push(`${s.hull} ${s.zh}`); continue; }
    put(us[0], s.town, `https://zh.wikipedia.org/wiki/${encodeURI(t)}`);
  }
  const names = Map.groupBy(units.filter((u) => u.country === 'RU' && /navy/i.test(u.operator)), (u) => plainName(u.name).replace(/ /g, ''));
  for (const r of russianList(ru[RU].text)) {
    const town = townIn(r.base.replace(/^.*?\(/s, ''), RU_TOWN).sort((a, b) => a[0] - b[0])[0]?.[1]; if (!town || r.building) continue;
    const said = [...r.names.matchAll(/«([^»]+)»/g)].map((m) => m[1].replace(/^.*„|“.*$/g, '')); said.push(r.names.replace(/«[^»]*»/g, ''));
    for (const n of said) { let us = names.get(plainName(SPELT[n] || latin(n)).replace(/ /g, '')) || []; if (us.length > 1) us = us.filter((u) => u.hull && u.hull === r.hull); if (n.trim().length > 2 && us.length === 1) { put(us[0], town, `https://ru.wikipedia.org/wiki/${encodeURI(RU.replace(/ /g, '_'))}`); break; } }
  }
  const rows = [...out.values()].filter((x) => x.port).sort((a, b) => (a.country + a.name < b.country + b.name ? -1 : 1));
  fs.writeFileSync(new URL('./bases.json', import.meta.url), '[\n' + rows.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n');
  console.log(`${rows.length} ships with a base: China ${rows.filter((x) => x.country === 'CN').length}, Russia ${rows.filter((x) => x.country === 'RU').length}. Listed at two bases and left out: ${out.size - rows.length}`);
  console.log('Not matched:', odd.join(' | '));
}
