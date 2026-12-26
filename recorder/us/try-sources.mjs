#!/usr/bin/env node
// Prints what each candidate US source answers, so its reader can be written against real replies. Saves nothing.
import { UA } from '../lib/http.mjs';
import { rss } from '../official/parse.mjs';
import { sheets } from './xlsx.mjs';
const get = async (u, as = 'text') => { const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return as === 'buf' ? Buffer.from(await r.arrayBuffer()) : r[as](); };
const step = async (name, f) => { console.log('\n#### ' + name); try { await f(); } catch (e) { console.log('FAILED', e.message, e.cause?.code || ''); } };
const DM = (m) => `https://dwp.dmdc.osd.mil/dwp/api/download?fileName=DMDC_Website_Location_Report_${m}.xlsx&groupName=milRegionCountry`;
const M = 'https://services7.arcgis.com/n1YM8pTrFmm7L4hs/ArcGIS/rest/services/mirta/FeatureServer/0/query?f=json&where=1%3D1&outSR=4326&';
await step('dmdc 2612', async () => console.log((await get(DM(2612), 'buf')).subarray(0, 300).toString('latin1')));
await step('dmdc 2609', async () => { for (const s of sheets(await get(DM(2609), 'buf'))) { console.log('SHEET', s.length); s.forEach((r, i) => (i < 14 || i % 12 === 0 || i > s.length - 8) && console.log(i, JSON.stringify(r))); } });
await step('mirta', async () => {
  const j = await get(M + 'outFields=*&resultRecordCount=2', 'json');
  console.log(j.fields.map((f) => f.name).join(' '));
  console.log(JSON.stringify(j.features));
  for (const f of j.fields.filter((x) => x.domain?.codedValues && !/COUNTRY|STATE/i.test(x.name))) console.log(f.name, JSON.stringify(f.domain.codedValues).slice(0, 1200));
  for (const f of ['COUNTRYNAME', 'SITEREPORTINGCOMPONENT', 'SITEOPERATIONALSTATUS', 'ISJOINTBASE'])
    await step('count ' + f, async () => console.log(JSON.stringify((await get(M + `groupByFieldsForStatistics=${f}&outStatistics=${encodeURIComponent('[{"statisticType":"count","onStatisticField":"OBJECTID","outStatisticFieldName":"n"}]')}`, 'json')).features?.map((x) => Object.values(x.attributes)))));
});
for (const c of [1, 9, 2]) await step('centcom ' + c, async () => console.log((await get(`https://www.centcom.mil/DesktopModules/ArticleCS/RSS.ashx?ContentType=${c}&Site=808&max=10`)).match(/<title>[^<]*/g)?.join('\n')));
await step('dvids news', async () => {
  const items = rss(await get('https://www.dvidshub.net/rss/news'));
  const first = await get(items[0].link), i = first.search(/<h1/);
  console.log(first.slice(i, i + 3500));
  await Promise.all(items.map(async (x) => { const p = await get(x.link); const cell = (n) => p.match(new RegExp(`<td>${n}:</td>\\s*<td>([^<]*)`))?.[1].trim();
    console.log([cell('Date Taken'), cell('Location'), [...p.matchAll(/href="\/unit\/([^"]+)"[^>]*>([^<]*)/g)].map((m) => m[1] + '=' + m[2].trim()).slice(0, 4).join(';'), x.title].join(' | ')); }));
});
await step('dvids images', async () => {
  const items = rss(await get('https://www.dvidshub.net/rss/images')); console.log(items.length, items[0].date, items.at(-1).date);
  for (const x of items.slice(0, 60)) console.log(x.date.slice(5, 22), x.link.split('/').slice(3, 5).join('/'), x.title.slice(0, 90), '|', x.text.slice(0, 160));
});
