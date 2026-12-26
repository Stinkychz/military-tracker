// The hand-kept files in data/ go out with the site, so a broken one must not reach main.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../../data/', import.meta.url);
for (const f of fs.existsSync(root) ? fs.readdirSync(root, { recursive: true }).filter((n) => n.endsWith('.json')) : [])
  test(`data/${f} is readable`, () => { assert.equal(typeof JSON.parse(fs.readFileSync(new URL(f, root), 'utf8')), 'object'); });
