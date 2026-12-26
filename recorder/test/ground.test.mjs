import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../ground/parse.mjs';

const n = (s) => { const c = P.count(s); return [c.n, c.stored]; };
test('reads quantity cells', () => {
  for (const [s, want] of [['1,200', [1200, null]], ['~200', [200, null]], ['200–250', [225, null]], ['340 (120 in storage)', [340, 120]], ['Unknown', [null, null]], ['', [null, null]],
    ['M1A1: 500\nM1A2: 1,000', [1500, null]], ['45 (as of 2023)', [45, null]], ['100+', [100, null]], ['60 T-72B3', [60, null]], ['Total 900: 300 T-80, 600 T-72', [900, null]], ['24 (12 on order)', [24, null]], ['300 in storage', [0, 300]]]) assert.deepEqual(n(s), want, s);
  assert.equal(P.count('120 + 40 or 60').n, null, 'unclear sums are unknown, not guessed');
});
test('tells countries apart', () => {
  for (const [s, k] of [['Republic of China Army', 'TW'], ["People's Republic of China", 'CN'], ['South Sudan', 'SS'], ['Nigerian Army', 'NG'], ['Niger Armed Forces', 'NE'], ['Equipment of the Hellenic Army', 'GR'], ['Democratic Republic of the Congo', 'CD'], ['North Korea', 'KP'], ['Equatorial Guinea', 'GQ'], ['Papua New Guinea', 'PG'], ['Atlantis', null]]) assert.equal(P.countryIn(s), k, s);
});
const TABLE = `<h2>Armour</h2><h3>Tanks</h3><table class="wikitable"><tr><th>Name</th><th>Type</th><th>Origin</th><th>Quantity</th><th>Notes</th></tr>
<tr><td>Leopard 2A4</td><td rowspan="2">Main battle tank</td><td>Germany</td><td rowspan="2">200<sup class="reference"><a href="#cite_note-a-1">[1]</a></sup></td><td></td></tr>
<tr><td>Leopard 2A6</td><td>Germany</td><td></td></tr><tr><td>T-72</td><td>Main battle tank</td><td>USSR</td><td>Unknown</td><td></td></tr>
<tr><td>M60</td><td>Main battle tank</td><td>US</td><td>90</td><td>Retired in 2010</td></tr></table>
<h2>Retired equipment</h2><table class="wikitable"><tr><th>Name</th><th>Type</th><th>Quantity</th></tr><tr><td>T-55</td><td>Main battle tank</td><td>500</td></tr></table>
<ol><li id="cite_note-a-1"><cite>IISS. The Military Balance 2024. Routledge. 2024. Retrieved 3 May 2025.</cite></li></ol>`;
test('counts a shared number once, leaves retired types out and keeps unknown as unknown', () => {
  const { items } = P.equipment(TABLE, Date.parse('2026-12-26')), t = P.totals(items).tank;
  assert.deepEqual([t.n, t.types, t.unknown, t.newest], [200, 3, 1, 2024]);
  assert.equal(items[0].by, 'IISS Military Balance');
});
test('keeps units that still exist, with their present country and home', () => {
  const src = `{{Infobox military unit\n| unit_name = 4th Tank Division\n| dates = 1942–present\n| country = {{flag|Soviet Union}} (1942–1991)<br>{{flag|Russia}} (1991–present)\n| branch = [[Russian Ground Forces]]\n| type = Armoured\n| garrison = [[Naro-Fominsk]]<ref>x</ref>\n| size = Division\n}} text`;
  const u = P.unit('4th Guards Tank Division', P.infobox(src)); P.place(u, { 'Naro-Fominsk': { lat: 55.38, lon: 36.73, type: 'city', country: 'RU' } });
  assert.deepEqual([u.country, u.home, u.lat, u.precision], ['RU', 'Naro-Fominsk', 55.38, 'town']);
  assert.equal(P.unit('X', P.infobox(src.replace('1942–present', '1942–1950'))).out, 'ended');
});
test('reads the Factbook wording', () => {
  const f = P.factbook({ Government: { 'Country name': { 'conventional short form': { text: 'Testland' } } }, 'Military and Security': { 'Military and security forces': { text: 'Army, Navy' }, 'Military and security service personnel strengths': { text: 'approximately 1.3 million active-duty personnel (450,000 Army) (2025)' }, 'Military deployments': { text: '850 Lebanon (UNIFIL); up to 200 Iraq (NATO) (2024)' } } });
  assert.deepEqual([f.people.lo, f.people.year, f.people.army, f.none], [1300000, 2025, 450000, false]);
  assert.deepEqual(f.abroad.map((d) => [d.n, d.where]), [[850, 'LB'], [200, 'IQ']]);
});
test('uses only the newest month of peacekeepers and leaves police out', () => {
  const r = P.peacekeepers(P.csv('ISOCode3,Contributing_Country,Mission_Acronym,Personnel_Type,Personnel_Count,Last_Reporting_Date\nNPL,Nepal,UNMISS,Troops,100,2026-09-30\nNPL,Nepal,UNMISS,Troops,120,2026-10-31\nNPL,Nepal,UNMISS,Individual Police,9,2026-10-31\n'));
  assert.deepEqual([r.asOf, r.rows], ['2026-10-31', [{ country: 'NP', where: 'SS', mission: 'UNMISS', n: 120 }]]);
});
