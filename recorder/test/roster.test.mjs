import test from 'node:test';
import assert from 'node:assert/strict';
import { count, fleetRows } from '../roster/wikitable.mjs';

test('counts: only plain present numbers', () => {
  assert.deepEqual(['1,204', '36 (+4)', '~20', '187', '', 'unknown', '4 on order', '10–12', 'F-16'].map(count), [1204, 36, 20, 187, null, null, null, null, null]);
});
test('fleet table: groups, links, refs, attributes and shared counts', () => {
  const t = `{| class="wikitable"
! Aircraft !! Origin !! Type !! Variant !! In service !! Notes
|-
! colspan="6" | Combat aircraft
|-
| [[F-16 Fighting Falcon|F-16]] || {{flag|US}} || [[Multirole combat aircraft|multirole]] || F-16C || 40<ref name="x">y | z</ref> || 5 on order
|-
| rowspan="2" | [[C-130 Hercules]]
| US
| transport
| C-130H
| rowspan="2" style="text-align:center;" | 12
|
|-
| US || transport || C-130J ||
|}`;
  const r = fleetRows(t);
  assert.deepEqual(r.map((x) => [x.group, x.type, x.variant, x.count]), [['Combat aircraft', 'F-16', 'F-16C', 40], ['Combat aircraft', 'C-130 Hercules', 'C-130H', 12], ['Combat aircraft', 'C-130 Hercules', 'C-130J', 0]]);
});
