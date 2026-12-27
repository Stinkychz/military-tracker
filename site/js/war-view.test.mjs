import test from 'node:test'; import assert from 'node:assert/strict';
import {dateAt, drawWar, middle, facing} from './war-layer.js'; import {gained, oldLines} from './war-view.js';
const war = {id: 'w', defender: 'B', sides: {B: {name: 'Bee', tone: 'other'}, A: {name: 'Ay', tone: 'ru'}}, dates: ['2022-02-23', '2022-03-25', '2025-12-20', '2026-12-23']}, sq = [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]];
test('a past date uses the newest map made by then, and none before the war', () => { assert.equal(dateAt(war.dates, '2022-04-01'), '2022-03-25'); assert.equal(dateAt(war.dates, '2021-01-01'), null); });
test('the attacker is on the left, whatever order the file has', () => assert.deepEqual(facing(war), ['A', 'B']));
test('ground, front and arrows are drawn, and an approximate war gets no sharp front', () => {
  const day = {areas: {A: [[sq]], B: [[sq]], contested: []}, front: [[[0, 0], [1, 1]]]}, moves = [{side: 'A', patches: [{km2: 40, toward: 90, polygons: [[sq]]}, {km2: 40, toward: null, polygons: [[sq]]}]}];
  const d = drawWar(war, day, {moves}); assert.equal(d.ground.length, 2); assert.equal(d.lines.length, 1); assert.equal(d.gains.length, 2); assert.equal(d.arrows.length, 1, 'no arrow without a direction'); assert.deepEqual(middle(sq), [1, 1]);
  assert.equal(drawWar({...war, precision: 'approx'}, day).lines.length, 0);
});
test('the gains sentence names the side that won most first', () => {
  const m = [{days: 30, side: 'A', km2: 117}, {days: 30, side: 'B', km2: 470}, {from: 'x', side: 'A', km2: 9999}];
  assert.equal(gained(war, m, 30).text, 'In 30 days Bee gained about 470 km² and Ay 117 km².'); assert.match(gained(war, m, 7).text, /barely moved/);
});
test('older lines are real dates with a file', () => { const l = oldLines(war, [{date: '2022-03-30', A: 9}, {date: '2026-01-01', A: 5}]); assert.deepEqual(l.map(o => o.date), ['2022-02-23', '2022-03-25', '2025-12-20']); });

test('in a war of armed groups every side gets its own color, and recolored land is no gain', async () => {
  const {tints, drawWar} = await import('./war-layer.js'), war = {id: 'w', defender: 'A', attacker: 'C', precision: 'approx', sides: {A: {tone: 'other'}, B: {tone: 'other'}, C: {tone: 'other'}, D: {tone: 'other'}, E: {tone: 'other'}}};
  assert.equal(new Set(Object.values(tints(war))).size, 6);
  const sq = [[[0, 0], [1, 0], [1, 1], [0, 0]]], patch = {km2: 900, toward: null, polygons: [sq]}, moves = [{side: 'C', km2: 1800, patches: [patch, {...patch, maybeRedrawn: true}]}], d = drawWar(war, {areas: {A: [sq], B: []}}, {moves});
  assert.equal(d.gains.length, 1); assert.equal(d.arrows.length, 0);
  assert.match(gained(war, [{...moves[0], days: 30}], 30).text, /900/);
});

test('a map that is months old says so', async () => {
  const {holds} = await import('./war-view.js'), w = {defender: 'A', attacker: 'B', precision: 'approx', dates: ['2025-05-16'], sides: {A: {name: 'Army'}, B: {name: 'Rebels'}}}, now = Date.parse('2026-12-27');
  assert.equal(holds(w, {B: 12.3}, '2025-05-16', now), 'Held by Rebels: about 12%. Newest map: May 2025.');
  assert.equal(holds({...w, dates: ['2026-12-20']}, {B: 12.3}, '2026-12-20', now), 'Held by Rebels: about 12%.');
});
