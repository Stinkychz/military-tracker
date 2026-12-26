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
const TABLE = `== Armour ==
=== Tanks ===
{| class="wikitable"
! Name !! Type !! Origin !! Quantity !! Notes
|-
| [[Leopard 2|Leopard 2A4]] || rowspan="2" | [[Main battle tank]] || {{flag|Germany}} || rowspan="2" | 200<ref name="mb">{{cite book |author=IISS |title=The Military Balance 2024 |date=2024 |access-date=3 May 2025}}</ref> ||
|-
| Leopard 2A6 || {{GER}} ||
|-
| T-72
| style="text-align:center" | Main battle tank
| USSR
| Unknown
|
|-
| T-90 || Main battle tank || {{flag|Russia}} || {{circa|1,050}}<ref name="mb" /> || [[File:T-90.jpg|80px]]
|-
| M60 || Main battle tank || US || 90 || Retired in 2010
|}
== Retired equipment ==
{| class="wikitable"
! Name !! Type !! Quantity
|-
| T-55 || Main battle tank || 500
|}`;
test('counts a shared number once, leaves retired types out and keeps unknown as unknown', () => {
  const { items } = P.equipment(TABLE, Date.parse('2026-12-26')), t = P.totals(items).tank;
  assert.deepEqual([t.n, t.types, t.unknown, t.newest], [1250, 4, 1, 2024]);
  assert.equal(items[0].by, 'IISS Military Balance');
  assert.deepEqual([items[0].name, items[1].withRowAbove, items[3].approx, items[3].year], ['Leopard 2A4', true, true, 2024]);
});
test('keeps units that still exist, with their present country and home', () => {
  const src = `{{Infobox military unit\n| unit_name = 4th Tank Division\n| dates = 1942–present\n| country = {{flag|Soviet Union}} (1942–1991)<br>{{flag|Russia}} (1991–present)\n| branch = [[Russian Ground Forces]]\n| type = Armoured\n| garrison = [[Naro-Fominsk]]<ref>x</ref>\n| size = Division\n}} text`;
  const u = P.unit('4th Guards Tank Division', P.infobox(src)); P.place(u, { 'Naro-Fominsk': { lat: 55.38, lon: 36.73, type: 'city', country: 'RU' } });
  assert.deepEqual([u.country, u.home, u.lat, u.precision], ['RU', 'Naro-Fominsk', 55.38, 'town']);
  assert.equal(P.unit('X', P.infobox(src.replace('1942–present', '1942–1950'))).out, 'ended');
});
test('reads the Factbook wording', () => {
  const f = P.factbook({ Government: { 'Country name': { 'conventional short form': { text: 'Testland' } } }, 'Military and Security': { 'Military and security forces': { text: 'Army, Navy' }, 'Military and security service personnel strengths': { text: 'approximately 1.3 million active-duty personnel (450,000 Army) (2025)' }, 'Military deployments': { text: '850 Lebanon (UNIFIL); up to 200 Iraq (NATO) (2024)' } } });
  assert.deepEqual([f.people.lo, f.people.year, f.people.army, f.none], [1300000, 2025, { lo: 450000, hi: 450000 }, false]);
  assert.deepEqual(f.abroad.map((d) => [d.n, d.where]), [[850, 'LB'], [200, 'IQ']]);
});
test('reads ranges the way the Factbook writes them, and not years', () => {
  const a = (s) => P.amounts(s).map((x) => [x.lo, x.hi]);
  assert.deepEqual(a('approximately 40-50,000 active'), [[40000, 50000]]);
  assert.deepEqual(a('1.1-1.2 million active'), [[1100000, 1200000]]);
  assert.deepEqual(a('950,000-1 million Ground'), [[950000, 1000000]]);
  assert.deepEqual(a('in 2023, up to 200,000 SAF'), [[200000, 200000]]);
});
test('reads deployments in every wording, and skips places that only contain a country name', () => {
  const d = (s) => P.factAbroad(s).map((x) => `${x.n} ${x.where}`);
  assert.deepEqual(d('including Djibouti (1,500); French Guyana (2,600); UAE (800) other deployments (2025)'), ['1500 DJ', '800 AE']);
  assert.deepEqual(d('approximately 1,000 in Brunei, approximately 2,500 in Cyprus (includes 250 for UNFICYP), approximately 900-1,000 in Estonia (NATO)'), ['1000 BN', '2500 CY', '1000 EE']);
  assert.deepEqual(d('estimated 3,000 Democratic Republic of Congo; 1,750 (plus about 200 police) South Sudan (UNMISS)'), ['3000 CD', '1750 SS']);
  assert.deepEqual(d('note: prior to the invasion in 2022, Ukraine had about 500 troops in Poland'), []);
});
test('takes strength with its own edition and treats zero as no figure', () => {
  const s = P.strengthTable('{{Number of soldiers| country=Mali| active=21000| reserve=0| paramilitary=20000| references=<ref name="a">[[#IISS2024|IISS 2024]], p. 503</ref>}}\n{{Number of soldiers| country=Malawi| active=10700| reserve=0| paramilitary=0| references=<ref name="a"/>}}');
  assert.deepEqual([s.ML.active, s.ML.reserve, s.ML.year, s.MW.year], [21000, null, 2024, 2024]);
});
test('uses only the newest month of peacekeepers and leaves police out', () => {
  const r = P.peacekeepers(P.csv('ISOCode3,Contributing_Country,Mission_Acronym,Personnel_Type,Personnel_Count,Last_Reporting_Date\nNPL,Nepal,UNMISS,Troops,100,2026-09-30\nNPL,Nepal,UNMISS,Troops,120,2026-10-31\nNPL,Nepal,UNMISS,Individual Police,9,2026-10-31\n'));
  const both = P.peacekeepers(P.csv('isocode3,contributing_country,mission_acronym,personnel_type,male_personnel,female_personnel,last_reporting_date\nNPL,Nepal,UNMISS,Troops,100.0,20.0,2026-10-31\n'));
  assert.equal(both.rows[0].n, 120, 'men and women are added');
  assert.deepEqual([r.asOf, r.rows], ['2026-10-31', [{ country: 'NP', where: 'SS', mission: 'UNMISS', n: 120 }]]);
});
test('reads the counts real lists use', () => {
  for (const [s, want] of [['1,200 M3A2/A3 estimated active; 800 M3 estimated in storage', [1200, 800]], ['2,100 M2A2/A3 and 210 M2A4 estimated active', [2310, null]], ['300 (in reserve)', [0, 300]], ['~575 (2023); 700+ (2024)', [700, null]],
    ['59 (on order)', [null, null]], ["5'500", [5500, null]], ['~ 2,500 built\n(About 370 in active army service)', [370, null]], ['250 (T-80BV/U)\n350 (T-80BVM)', [600, null]]]) assert.deepEqual(n(s), want, s);
});
test('is not fooled by headings, years, merged lines and delivered-against-ordered cells', () => {
  const t = (rows) => P.equipment('== Vehicles ==\n{| class="wikitable"\n' + rows + '\n|}').items.map((i) => [i.name, i.n]);
  assert.deepEqual(t('! colspan="4" | Main battle tanks (4,034)\n|-\n! Name !! Type !! In service since !! Quantity\n|-\n| Leopard || MBT || 1987 || 134{{rp|31}}\n|-\n| M-84<hr>M-84AS || MBT || 1984 || 186{{hr}}26+'), [['Leopard', 134], ['M-84', 212]]);
  assert.deepEqual(t('! Name !! Type !! Number\n|-\n| K2 || Main battle tank || 238/296\n|-\n| K9 || Self-propelled gun || 0/54'), [['K2', 238]]);
});
test('finds a home from plain words, but only in the right country', () => {
  const box = (g) => P.infobox(`{{Infobox military unit\n| dates = 2000–present\n| country = {{flag|Poland}}\n| branch = Army\n| garrison = ${g}\n}}`);
  const at = { 'Vilnius': { lat: 54.7, lon: 25.3, type: 'city' }, 'Ciechanów': { lat: 52.9, lon: 20.6, type: 'city' }, 'Lublin': { lat: 40, lon: -90, type: 'city' } };
  const home = (g) => { const u = P.unit('1st Infantry Division', box(g)); P.place(u, at); return u.lat; };
  assert.equal(home('[[Vilnius]] (1919–1939), [[Ciechanów]] (2022–present)'), 52.9);
  assert.equal(home('Ciechanów'), 52.9);
  assert.equal(home('Lublin'), null);
});
