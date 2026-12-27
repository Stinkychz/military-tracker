import test from 'node:test'; import assert from 'node:assert/strict'; import {usual, watch, sharpness, whenSlow} from './pace.js';
const run = (gap, n = 30) => Array.from({length: n}, (_, i) => i * gap);
test('the usual frame time leaves out the first frames and short movements', () => {
  assert.equal(usual([0, 300, 600, 900, ...run(16).map(t => t + 916)]), 16);
  assert.equal(usual(run(16, 6)), null);
});
test('two slow movements in a row make the map coarser and tell those who asked, and one does not', () => {
  const on = {}, set = []; let told = 0, now = 0; const real = performance.now; performance.now = () => now; globalThis.document = {hidden: false}; globalThis.devicePixelRatio = 3;
  watch({on: (k, f) => { on[k] = f; }, setPixelRatio: v => set.push(v)}); whenSlow(() => told++);
  const move = gap => { on.movestart(); for (let i = 0; i < 30; i++) { now += gap; on.render(); } on.moveend(); };
  assert.equal(sharpness(), 2); move(90); move(16); move(90); assert.deepEqual([set, told], [[], 0]);
  move(90); assert.deepEqual([set, told], [[1.5], 1]); move(90); move(90); move(90); move(90); assert.deepEqual([set, told], [[1.5, 1.15], 1]);
  whenSlow(() => told++); assert.equal(told, 2); performance.now = real;
});
