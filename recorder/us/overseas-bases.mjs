#!/usr/bin/env node
// Looks up US sites abroad on Wikipedia and prints them in the shared base format, to be checked and saved as data/bases-us.json.
// A site is printed only if its article has coordinates in the country expected. Usage: node recorder/us/overseas-bases.mjs
import { UA } from '../lib/http.mjs';
const LIST = `JP|ground|Camp Hansen;Camp Courtney;Camp Schwab;Camp Foster;Camp Kinser;Camp McTureous;Torii Station;Camp Zama;Sagami General Depot;Camp Gonsalves;Camp Fuji;White Beach Naval Facility=naval;Marine Corps Air Station Futenma=air;Naval Air Facility Atsugi=air
KR|ground|Camp Casey, South Korea;Camp Hovey;Camp Walker;Camp Carroll;Camp Henry;Camp Mujuk;Suwon Air Base=air;Daegu Air Base=air;Commander, Fleet Activities Chinhae=naval
DE|ground|Spangdahlem Air Base=air;Rose Barracks;Hohenfels Training Area;Katterbach Kaserne;United States Army Garrison Ansbach;Patch Barracks;Kelley Barracks;Panzer Kaserne;Smith Barracks;Lucius D. Clay Kaserne;Rhine Ordnance Barracks;Landstuhl Regional Medical Center;Miesau Army Depot;United States Army Garrison Wiesbaden;Coleman Army Airfield=air
IT|ground|Caserma Ederle;Camp Darby;Naval Support Activity Gaeta=naval
GB|air|RAF Croughton;RAF Alconbury;RAF Molesworth;RAF Menwith Hill;RAF Feltwell;RAF Welford
ES|air|Morón Air Base
PT|air|Lajes Field
GR|naval|Naval Support Activity Souda Bay;Larissa Air Base=air
PL|ground|Camp Kościuszko;Drawsko Pomorskie Training Ground;Żagań
RO|ground|Mihail Kogălniceanu Air Base=air;Novo Selo Range
BG|ground|Novo Selo Range;Bezmer Air Base=air
BE|ground|Chièvres Air Base=air;Kleine Brogel Air Base=air
NL|air|Volkel Air Base
HU|air|Pápa Air Base
KW|ground|Camp Buehring;Camp Patriot;Kuwait Naval Base=naval
QA|ground|Camp As Sayliyah
OM|air|RAFO Thumrait;RAFO Masirah;Duqm=naval
JO|ground|Tower 22
IQ|ground|Erbil Air Base=air;Victoria Base Complex
SY|ground|Al-Tanf garrison
IL|ground|Dimona Radar Facility
HN|air|Soto Cano Air Base
SV|air|Comalapa International Airport
BS|naval|Atlantic Undersea Test and Evaluation Center
AW|air|Queen Beatrix International Airport
AU|naval|Naval Communication Station Harold E. Holt;Pine Gap=ground;Robertson Barracks=ground;RAAF Base Tindal=air
SG|naval|Changi Naval Base;Paya Lebar Air Base=air
PH|ground|Antonio Bautista Air Base=air;Basa Air Base=air;Fort Magsaysay;Lumbia Airfield=air;Mactan–Benito Ebuen Air Base=air;Camilo Osias Naval Base=naval
KE|ground|Camp Simba
NE|air|Niger Air Base 201
MH|ground|Ronald Reagan Ballistic Missile Defense Test Site
GU|ground|Marine Corps Base Camp Blaz
MP|air|Tinian International Airport
PR|ground|Fort Buchanan, Puerto Rico;Camp Santiago;Muñiz Air National Guard Base=air;Roosevelt Roads Naval Station=naval;Borinquen Field=air
GL|air|Pituffik Space Base
IS|air|Naval Air Station Keflavik
UM|air|Wake Island Airfield`.split('\n').flatMap((l) => { const [country, type, names] = l.split('|'); return names.split(';').map((n) => { const [title, t] = n.split('='); return { country, type: t || type, title }; }); });
for (let i = 0; i < LIST.length; i += 20) {
  const part = LIST.slice(i, i + 20);
  const j = await (await fetch('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, redirects: 1, prop: 'coordinates|extracts', exintro: 1, explaintext: 1, exlimit: 20, coprop: 'country', colimit: 100, titles: part.map((p) => p.title).join('|') }), { headers: { 'User-Agent': UA } })).json();
  const to = Object.fromEntries([...(j.query.normalized || []), ...(j.query.redirects || [])].map((x) => [x.from, x.to])), pages = Object.fromEntries(j.query.pages.map((p) => [p.title, p]));
  for (const p of part) {
    let k = p.title; for (let n = 0; n < 4 && to[k]; n++) k = to[k];
    const g = pages[k], c = g?.coordinates?.[0];
    console.log('B ' + JSON.stringify({ ...p, article: k, at: c ? [+c.lat.toFixed(4), +c.lon.toFixed(4), c.country] : null, intro: (g?.extract || 'NO ARTICLE').replace(/\s+/g, ' ').slice(0, 330) }));
  }
}
