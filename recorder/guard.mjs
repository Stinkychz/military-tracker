#!/usr/bin/env node
// Keeps the last good copy of any data file that a run left missing, unreadable, emptied or in another shape.
// Usage: node recorder/guard.mjs --before <last saved folder> --after <folder this run changed>
import fs from 'node:fs';
import path from 'node:path';

const DAILY = /(^|\/)\d{4}-\d\d-\d\d(\/|\.json$)/; // dated files are removed on purpose when they get old
const shape = (v) => (Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v);

/** Why the new file can't replace the old one, or '' if it can. */
export function problem(oldText, newText) {
  if (newText === null) return 'missing';
  let v; try { v = JSON.parse(newText); } catch { return 'unreadable'; }
  if (shape(v) !== 'object' && shape(v) !== 'list') return 'not an object or a list';
  if (oldText === null) return '';
  let o; try { o = JSON.parse(oldText); } catch { return ''; } // the old one was bad, so anything readable is better
  if (shape(o) !== shape(v)) return `was ${shape(o)}, now ${shape(v)}`;
  if (shape(v) === 'object') {
    if (Object.keys(o).length && !Object.keys(v).length) return 'emptied';
    // A top-level field that changes type would break whoever reads it. null is allowed both ways.
    for (const k of Object.keys(o)) if (k in v && o[k] !== null && v[k] !== null && shape(o[k]) !== shape(v[k])) return `"${k}" was ${shape(o[k])}, now ${shape(v[k])}`;
  }
  return '';
}

const files = (d, r = '') => (fs.existsSync(path.join(d, r)) ? fs.readdirSync(path.join(d, r), { withFileTypes: true }) : [])
  .filter((e) => e.name !== '.git')
  .flatMap((e) => (e.isDirectory() ? files(d, path.join(r, e.name)) : [path.join(r, e.name)]));
const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

export function guard(before, after) {
  const notes = [];
  for (const f of new Set([...files(before), ...files(after)])) {
    if (!f.endsWith('.json')) continue;
    const a = path.join(after, f), old = text(path.join(before, f)), now = text(a);
    if (now === old || (now === null && DAILY.test(f))) continue;
    const why = problem(old, now);
    if (!why) continue;
    if (old !== null) { fs.mkdirSync(path.dirname(a), { recursive: true }); fs.writeFileSync(a, old); } else fs.rmSync(a, { force: true });
    notes.push(`${f}: ${why}, ${old === null ? 'left out' : 'kept the last good copy'}`);
  }
  return notes;
}

if (import.meta.url === 'file://' + path.resolve(process.argv[1] || '')) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1];
  for (const n of guard(arg('before'), arg('after'))) console.log('::warning::' + n);
}
