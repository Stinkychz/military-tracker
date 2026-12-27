import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import {stamps, mayReload, keepCurrent} from './update.js';
const page = v => `<link rel="stylesheet" href="app.css?v=${v}"><script src="js/app.js?v=1">`;
test('the real page has stamps to compare', () => assert.ok(stamps(fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8')).split(',').length > 10));
test('a page is only reloaded when nothing would be lost', () => {
  assert.equal(mayReload({busy: true, back: true, idle: 9e9}), false); assert.equal(mayReload({busy: false, back: true, idle: 0}), true);
  assert.equal(mayReload({busy: false, back: false, idle: 5e3}), false); assert.equal(mayReload({busy: false, back: false, idle: 7e4}), true);
});
test('a newer version is loaded once, after a minute without a touch', async () => {
  let t = 0, n = 0, busy = true, v = 'a'; const doc = {hidden: false, documentElement: {outerHTML: page('a')}, addEventListener() {}};
  const k = keepCurrent({doc, busy: () => busy, now: () => t, reload: () => n++, get: async () => ({ok: true, text: async () => page(v)})});
  t = 9e4; busy = false; await k.look(); assert.equal(n, 0); // same version
  v = 'b'; busy = true; await k.look(); assert.equal(n, 0); busy = false; await k.look(); assert.equal(n, 1); k.stop();
});
