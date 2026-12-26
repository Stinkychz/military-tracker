import net from 'node:net';
const B = 'https://ais.openwaters.io', H = { 'User-Agent': 'open-source-military-tracker' };
const get = async (p) => { const r = await fetch(B + p, { headers: H, signal: AbortSignal.timeout(20000) }); const t = await r.text(); console.log('\n##', p, r.status, t.length); return t; };
const show = async (p, n = 1500) => { try { console.log((await get(p)).slice(0, n)); } catch (e) { console.log(p, e.message); } };
try {
  const o = JSON.parse(await get('/openapi.json'));
  for (const [p, v] of Object.entries(o.paths)) for (const [m, d] of Object.entries(v)) console.log(m, p, (d.parameters || []).map((q) => q.name + (q.required ? '*' : '')).join(','), '|', (d.description || d.summary || '').slice(0, 400));
  console.log(JSON.stringify(o.components?.schemas?.Vessel || Object.keys(o.components?.schemas || {})).slice(0, 2500));
} catch (e) { console.log('openapi', e.message); }
await show('/v1/stats', 3500);
await show('/health');
await show('/v1/vessels?bbox=-77,36.5,-75.5,37.5', 1800);
await show('/v1/vessels?bbox=35.0,-7.5,38,-4.5', 1200); // same box if order is lat,lon
await new Promise((done) => {
  const s = net.connect(5631, '153.44.253.27'); let b = '', n = 0, types = {};
  s.on('data', (d) => { b += d; }); s.on('error', (e) => { console.log('kystverket', e.message); done(); });
  setTimeout(() => { s.destroy(); for (const l of b.split('\n')) { const f = l.split(','); if (/VDM/.test(l) && f[2] === '1') { n++; const t = f[5]?.charCodeAt(0); types[t - 48 - (t > 95 ? 8 : 0)] = (types[t - 48 - (t > 95 ? 8 : 0)] || 0) + 1; } } console.log('\nkystverket 30 s:', n, 'messages', types, b.slice(0, 200)); done(); }, 30000);
});
process.exit(0);
