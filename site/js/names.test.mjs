import test from 'node:test';
import assert from 'node:assert/strict';
import {condense, core, identify, imoOf, isHidden, isShared, lists, namer} from '../ships/names.mjs';
import {db, nameHiddenShips, setShips, moveShip} from './data.js';

const rows = lists([['DK', 'Rota', 'P525', 'Diana-class', 'sh-rota', '', '', '', ''], ['DK', 'Nymfen', 'P254', 'Diana-class', 'sh-nymfen', '', '', '', ''],
  ['US', 'USS Abraham Lincoln', 'CVN-72', 'Nimitz-class', 'sh-us-cvn-72', '', 'NABE', '', ''], ['US', 'USS Mahan', 'DDG-72', '', 'sh-us-ddg-72', '', '', '', ''],
  ['US', 'USS Jackson', 'LCS-6', '', 'sh-us-lcs-6', '', '', '', ''], ['ES', 'Navarra', 'F85', '', 'sh-es-f85', '', '', '', '']]);
const reg = (mmsi, ...r) => condense(r.map(([name, callSign, y, imoNumber]) => ({mmsi, name, callSign, imoNumber, validFrom: `${y}-01-01T00:00:00`})))[mmsi];
const ship = (mmsi, country, name, call, imo) => ({mmsi, country, name, call, imo});

test('only broadcasts that say what a ship is, not which, count as hidden', () => {
  for (const n of ['US GOV VESSEL', 'US_GOVT_VSL_1000', 'NATO WARSHIP M864', 'DNK NAVY PATROL P523', 'FRENCH WARSHIP', 'US WARSHIP 14', 'IDN-WARSHIP362']) assert.ok(isHidden(n), n);
  for (const n of ['WARSHIP SETUBAL', 'USS JACKSON', 'HMS SUTHERLAND', 'MERLIN', '']) assert.ok(!isHidden(n), n);
  assert.equal(core('HDMS ROTA'), 'ROTA'); assert.ok(isShared('227000000') && isShared('227999999') && !isShared('220436000'));
  assert.equal(imoOf(9145449), '9145449'); assert.equal(imoOf(1234560), ''); assert.equal(imoOf(1073741823), '');
});
test('two facts that agree make a name certain, one makes it probable', () => {
  const a = identify(ship('220436000', 'DK', 'DANISH WARSHIP P525', 'OVFF'), reg('220436000', ['HDMS ROTA', 'OVFF', 2016], ['ROBERTA', 'OVFF', 2020], ['HDMS ROTA', 'OVFF', 2025]), rows);
  assert.deepEqual([a.name, a.sure, a.id], ['Rota', true, 'sh-rota']);
  const b = identify(ship('369970885', 'US', 'US GOVERNMENT VESSEL', 'NJCK'), reg('369970885', ['USS JACKSON', '', 2016]), rows);
  assert.deepEqual([b.name, b.sure], ['USS Jackson', false]);
  const c = identify(ship('369970406', 'US', 'US GOV VESSEL 72', 'NABE'), [], rows); // two US ships are number 72, the call sign settles it
  assert.deepEqual([c.name, c.sure], ['USS Abraham Lincoln', true]);
  assert.equal(identify(ship('225988522', 'ES', 'SPANISH WARSHIP F-85', ''), [], rows).sure, false);
});
test('a hull number mistake in the ship list does not hand the name to a one-off entry', () => {
  const n = identify(ship('220435000', 'DK', 'DANISH WARSHIP P524', 'OVFE'), reg('220435000', ['HDMS NYMFEN', 'OVFE', 2016], ['HDMS NYMFEN', 'OVFE', 2020], ['ALBATROS', 'OVFE', 2019]), rows);
  assert.deepEqual([n.name, n.sure], ['Nymfen', true]);
});
test('shared numbers, equal rivals and unknown ships get no name', () => {
  assert.equal(identify(ship('227000000', 'FR', 'FRENCH WARSHIP', '0000'), reg('227000000', ['FS FLAMANT', '', 2017]), rows), null);
  assert.equal(identify(ship('232002833', 'GB', 'WARSHIP', ''), reg('232002833', ['HMS CLYDE', '', 2016], ['HMS DIAMOND', '', 2016]), rows), null);
  assert.equal(identify(ship('303891000', 'US', 'US GOV VESSEL'), [], rows), null);
  assert.equal(identify(ship('1', 'US', 'MERLIN', 'NABE'), [], rows), null);
});
test('the register is asked once a week about hidden ships only, and a failure keeps older answers', async () => {
  const kept = {}, asked = []; let t = Date.parse('2026-12-27T00:00:00Z'), fail = false;
  const find = namer({loadRows: async () => [['US', 'USS Jackson', 'LCS-6', '', 'sh-us-lcs-6', '', '', '', '']], now: () => t, store: {getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }},
    fetch: async u => { asked.push(u); if (fail) throw new Error('down'); return {ok: true, json: async () => ({data: [{mmsi: 369970885, name: 'USS JACKSON', callSign: 'NJCK', validFrom: '2016-01-01'}]})}; }});
  const list = [ship(369970885, 'US', 'US GOV VESSEL', 'NJCK'), ship(227000000, 'FR', 'FRENCH WARSHIP'), ship(367409000, 'US', 'MERLIN')];
  assert.equal((await find(list))[369970885].sure, true); await find(list);
  assert.equal(asked.length, 1); assert.match(asked[0], /end=2026-12-01&mmsi=369970885$/);
  t += 8 * 864e5; fail = true; assert.equal((await find(list))[369970885].name, 'USS Jackson'); await find(list); assert.equal(asked.length, 2);
});
test('a found name reaches the marker, says when it is unsure, and keeps the newest position', async () => {
  const s = {id: 'ms-5', mmsi: 5, name: 'US GOV VESSEL', country: 'US', category: 'government', lat: 1, lon: 2, t: 990};
  setShips([s], 1000e3); moveShip({...s, lat: 3, t: 995}, 1000e3);
  await nameHiddenShips(async () => ({5: {name: 'USS Jackson', hull: 'LCS-6', country: 'US', id: 'sh-us-lcs-6', sure: false, facts: ['radio number']}}));
  const m = db.ships.get('ms-5'); assert.deepEqual([m.name, m.broadcast, m.unit, m.lat], ['Probably USS Jackson', 'US GOV VESSEL', 'sh-us-lcs-6', 3]);
  db.shipFound = {}; setShips([], 0);
});
