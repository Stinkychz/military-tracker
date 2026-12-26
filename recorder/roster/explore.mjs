import { mkdir, writeFile } from 'node:fs/promises';
const out = process.argv[2]; await mkdir(out + '/html', { recursive: true });
const UA = 'open-source-military-tracker/1.0 (ship roster; automated)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function j(url, h = {}) {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': UA, ...h }, signal: AbortSignal.timeout(70000) });
      if (r.ok) return await r.json(); console.log(r.status, url.slice(0, 160), (await r.text()).slice(0, 200)); if (r.status === 429) await sleep(20000); } catch (e) { console.log(String(e), url.slice(0, 160)); }
    await sleep(3000);
  } return null; }
const W = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&';
const titles = new Set();
async function cat(name, depth) {
  let c = '';
  do { const d = await j(W + `action=query&list=categorymembers&cmlimit=500&cmtitle=${encodeURIComponent(name)}${c}`); if (!d) return;
    for (const m of d.query.categorymembers) { if (m.ns === 0) titles.add(m.title); else if (m.ns === 14 && depth && !/\d{4}s|World War|class|by name|sunk|lost/i.test(m.title)) await cat(m.title, depth - 1); }
    c = d.continue ? '&cmcontinue=' + encodeURIComponent(d.continue.cmcontinue) : ''; } while (c);
}
await cat('Category:Lists of ships by country', 2);
await cat('Category:Lists of currently active military equipment by country', 1);
await cat('Category:Navies by country', 1); await cat('Category:Coast guards by country', 1); await cat('Category:Coast guards', 1);
for (const q of ['intitle:active intitle:ships intitle:list', 'intitle:"list of equipment" navy', 'intitle:navy intitle:"list of" intitle:current', 'intitle:"coast guard" intitle:"list of"', 'intitle:"list of" intitle:submarines', 'intitle:"list of" intitle:"naval ships"', 'intitle:"list of" intitle:"in service"  ships navy'])
  for (let o = 0; o < 300; o += 100) { const d = await j(W + `action=query&list=search&srlimit=100&sroffset=${o}&srsearch=${encodeURIComponent(q)}`); d?.query?.search?.forEach((x) => titles.add(x.title)); if (!d?.continue) break; }
for (const p of ['List of navies', 'Lists of currently active military equipment by country', 'List of submarine operators', 'List of coast guards'])
  { const d = await j(W + `action=parse&page=${encodeURIComponent(p)}&prop=text|links&redirects=1`); if (d?.parse) { await writeFile(`${out}/html/${p}.html`, d.parse.text); await writeFile(`${out}/links-${p}.json`, JSON.stringify(d.parse.links.filter((l) => l.ns === 0).map((l) => l.title))); d.parse.links.forEach((l) => { if (l.ns === 0 && /navy|naval|coast ?guard|maritime|marine|ships/i.test(l.title)) titles.add(l.title); }); } }
await writeFile(out + '/titles.json', JSON.stringify([...titles].sort(), null, 0));
console.log('titles', titles.size);
const S = async (name, q) => { const d = await j('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { Accept: 'application/sparql-results+json' }); const rows = d?.results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value.replace('http://www.wikidata.org/entity/', '')]))) || []; console.log(name, rows.length); await writeFile(`${out}/wd-${name}.json`, JSON.stringify(rows)); };
await S('ops', `SELECT ?op ?opLabel ?c ?iso ?t (COUNT(?s) AS ?n) WHERE { ?s wdt:P137 ?op . ?op wdt:P31 ?t . ?t wdt:P279* wd:Q4508 . OPTIONAL{?op wdt:P17 ?c. ?c wdt:P297 ?iso} SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } GROUP BY ?op ?opLabel ?c ?iso ?t`);
await S('ships', `SELECT ?s ?op ?mmsi ?imo ?hull ?home ?class ?entry ?retire ?country WHERE { { SELECT DISTINCT ?op WHERE { ?op wdt:P31/wdt:P279* wd:Q4508 } } ?s wdt:P137 ?op . OPTIONAL{?s wdt:P587 ?mmsi} OPTIONAL{?s wdt:P458 ?imo} OPTIONAL{?s wdt:P879 ?hull} OPTIONAL{?s wdt:P504 ?home} OPTIONAL{?s wdt:P289 ?class} OPTIONAL{?s wdt:P729 ?entry} OPTIONAL{?s wdt:P730 ?retire} OPTIONAL{?s wdt:P17 ?country} }`);
await S('mmsi', `SELECT ?s ?sLabel ?mmsi ?imo ?hull ?op ?opLabel ?homeLabel ?class ?classLabel ?iso ?retire WHERE { ?s wdt:P587 ?mmsi . OPTIONAL{?s wdt:P458 ?imo} OPTIONAL{?s wdt:P879 ?hull} OPTIONAL{?s wdt:P137 ?op} OPTIONAL{?s wdt:P504 ?home} OPTIONAL{?s wdt:P289 ?class} OPTIONAL{?s wdt:P8047/wdt:P297 ?iso} OPTIONAL{?s wdt:P730 ?retire} SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". } }`);
