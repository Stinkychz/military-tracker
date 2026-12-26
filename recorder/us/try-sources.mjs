#!/usr/bin/env node
// Prints what each candidate US source answers, so its reader can be written against real replies. Saves nothing.
import { UA } from '../lib/http.mjs';
const LIST = `https://www.dvidshub.net/rss/news
https://www.dvidshub.net/rss/images
https://www.dvidshub.net/rss/video
https://www.dvidshub.net/robots.txt
https://www.war.gov/DesktopModules/ArticleCS/RSS.ashx?ContentType=9&Site=945&max=10
https://www.war.gov/DesktopModules/ArticleCS/RSS.ashx?ContentType=1&Site=945&max=10
https://www.af.mil/DesktopModules/ArticleCS/RSS.ashx?ContentType=1&Site=1&max=10
https://www.navy.mil/DesktopModules/ArticleCS/RSS.ashx?ContentType=1&Site=1067&max=10
https://www.marines.mil/DesktopModules/ArticleCS/RSS.ashx?ContentType=1&Site=481&max=10
https://www.centcom.mil/DesktopModules/ArticleCS/RSS.ashx?ContentType=2&Site=808&max=10
https://www.southcom.mil/News/PressReleases/
https://www.army.mil/rss/static/1.xml
https://www.army.mil/rss/2/
https://www.army.mil/news/
https://news.usni.org/category/fleet-tracker/feed
https://news.usni.org/robots.txt
https://www.nvr.navy.mil/NVRSHIPS/HULL_SPREADSHEET.HTML
https://dwp.dmdc.osd.mil/dwp/api/download?fileName=DMDC_Website_Location_Report_2609.xlsx&groupName=milRegionCountry
https://services7.arcgis.com/n1YM8pTrFmm7L4hs/ArcGIS/rest/services/mirta/FeatureServer/0?f=json
https://services7.arcgis.com/n1YM8pTrFmm7L4hs/ArcGIS/rest/services/mirta/FeatureServer/0/query?where=1%3D1&returnCountOnly=true&f=json
https://services7.arcgis.com/n1YM8pTrFmm7L4hs/ArcGIS/rest/services/mirta/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&resultRecordCount=2&f=json`.split('\n');
for (const u of LIST) {
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    const t = await r.text();
    console.log(`\n### ${r.status} ${t.length} ${r.headers.get('content-type')} ${u}\n${t.slice(0, /robots|FeatureServer/.test(u) ? 3500 : 1800)}`);
    if (u.endsWith('/rss/news') || u.endsWith('/rss/images')) {
      const link = t.match(/<item>[\s\S]*?<link>([^<]+)/)?.[1];
      const p = link && await (await fetch(link, { headers: { 'User-Agent': UA } })).text();
      const i = p ? p.search(/Location:/) : -1;
      console.log('--- item page', link, i, i > 0 ? p.slice(Math.max(0, i - 1500), i + 1200) : p?.slice(0, 500));
    }
  } catch (e) { console.log(`\n### FAILED ${u} ${e.message} ${e.cause?.code || ''}`); }
}
