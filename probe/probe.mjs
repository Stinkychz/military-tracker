const B = 'https://ais.openwaters.io', H = { 'User-Agent': 'open-source-military-tracker' };
const raw = async (p, h = {}) => fetch(B + p, { headers: { ...H, ...h }, signal: AbortSignal.timeout(25000) });
const o = await (await raw('/openapi.json')).json();
const ref = (x) => x.$ref ? x.$ref.split('/').slice(1).reduce((a, k) => a[k], o) : x;
for (const p of ['/v1/vessels', '/v1/vessels/tiles.json']) { console.log('\n###', p, o.paths[p].get.description); for (const q of o.paths[p].get.parameters.map(ref)) console.log('-', q.name, JSON.stringify(q.schema), q.description); }
console.log('\n### info', o.info.description, JSON.stringify(o.info.license), o.info.termsOfService);
const boxes = { gibraltar: '33,-10,43,0', channel: '48,-6,54,4', baltic: '53,9,60,24', norway: '58,3,68,13', eastmed: '30,22,40,32', florida: '22,-85,31,-75', norfolk: '33,-80,41,-70', sandiego: '30,-122,38,-115', hawaii: '18,-161,23,-154', japan: '32,129,40,141', korea: '33,124,39,132', taiwan: '20,116,28,124', hormuz: '22,50,30,60', redsea: '10,40,18,50', blacksea: '41,27,47,41', singapore: '-2,98,6,108', philippines: '8,115,18,125', pugetsound: '46,-126,50,-121', kola: '66,30,72,42', scs: '15,107,23,116' };
const MIL = /warship|^(USS|HMS|HMCS|HMAS|HNLMS|HDMS|KNM|FNS|FGS|ITS|ESPS|TCG|JS|ROKS|INS|BNS|HS|RFS|USNS|USCGC|NRP|ORP|HSWMS|NATO|NAVY)\b|\bNAVY\b/i;
for (const [n, b] of Object.entries(boxes)) {
  const r = await raw('/v1/vessels?bbox=' + b); if (!r.ok) { console.log(n, r.status, (await r.text()).slice(0, 200)); continue; }
  const f = (await r.json()).features, src = {}; for (const x of f) src[x.properties.source] = (src[x.properties.source] || 0) + 1;
  const m = f.filter((x) => x.properties.type === 35 || MIL.test(x.properties.name || '') || /^3699/.test(x.properties.mmsi));
  console.log(n, f.length, JSON.stringify(src), 'mil', m.length, m.map((x) => [x.properties.mmsi, x.properties.name, x.properties.type, x.properties.length, x.properties.source, x.properties.seen.slice(11, 16)].join('/')).join(' ; ').slice(0, 2500));
  await new Promise((s) => setTimeout(s, 3100));
}
const t = await raw('/v1/vessels/tiles.json', { Origin: 'https://stinkychz.github.io' }); console.log('\ntiles', t.status, t.headers.get('access-control-allow-origin'), (await t.text()).slice(0, 2500));
const v = await raw('/v1/vessels?bbox=35,-7,36,-5', { Origin: 'https://stinkychz.github.io' }); console.log('vessels cors', v.headers.get('access-control-allow-origin'), [...v.headers].filter(([k]) => /rate|limit/i.test(k)));
process.exit(0);
