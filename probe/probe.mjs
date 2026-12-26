import { start } from '../site/ships/live-ships.mjs';
const H = { 'User-Agent': 'open-source-military-tracker' }; let n = 0; const T = Date.now(), bad = {};
const s = start({ fetch: async (u, o) => { n++; const r = await fetch(u, { ...o, headers: H }); if (!r.ok) bad[r.status + ' ' + (await r.clone().text()).slice(0, 80)] = u; return r; }, onStatus: (x) => console.log('status', x), onShips: (l) => {
  const a = Date.now() / 1000, c = (f) => l.filter(f).length;
  console.log('ships', l.length, 'requests', n, (Date.now() - T) / 1000, 's; <10min', c((x) => a - x.t < 600), '<30min', c((x) => a - x.t < 1800), 'moving', c((x) => x.kt > 1), JSON.stringify(bad));
  console.log(JSON.stringify(l.filter((x) => x.lengthM > 90).slice(0, 12)));
  console.log(l.map((x) => x.name + '|' + x.country + '|' + x.category + '|' + x.lengthM + '|' + x.lat.toFixed(2) + ',' + x.lon.toFixed(2)).join(' ; ')); s.stop(); process.exit(0); } });
