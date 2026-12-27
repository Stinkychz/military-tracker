import test from 'node:test';
import assert from 'node:assert/strict';
import { build, page } from '../pages/build.mjs';

const now = Date.parse('2026-12-27T09:00:00Z');
const c = { id: 'ukraine', name: 'Russia–Ukraine war', status: 'war', summary: 'A "truce" <ended>.', reviewed: '2026-12-26', source: 'AJ', url: 'https://a.example/1' };
const d = { conflicts: [c], outlook: [{ conflictId: 'ukraine', gravity: { word: 'Extreme fighting', level: 5, of: 5 }, windowEnds: '2027-03-27', basisNote: 'Tested.', outcomes: [{ label: 'Eases', p: 0.2 }, { label: 'Goes on', p: 0.65 }, { label: 'Ends', p: 0.02 }] }], buildups: [], analysis: {}, news: [], events: [] };

test('a page says how serious it is beside the odds, likeliest first', () => {
  const h = page(c, d, now);
  assert.match(h, /level 5 of 5/); assert.ok(h.indexOf('Goes on') < h.indexOf('>Eases')); assert.match(h, /under 5%/);
  assert.match(h, /og:title" content="Russia–Ukraine war: /); assert.match(h, /href="\.\.\/#ukraine"/);
});
test('text from other sites can never become code', () => {
  const h = page(c, { ...d, news: [{ conflictId: 'ukraine', t: now - 1000, title: '<script>alert(1)</script>', url: 'javascript:alert(1)', site: '"><img src=x>' }] }, now);
  assert.doesNotMatch(h, /<script|javascript:|<img/); assert.doesNotMatch(h, /<ended>/);
});
test('events show their real day, newest first, and never one from the future or without a day', () => {
  const e = (title, date, time) => ({ conflictId: 'ukraine', title, date, time, source: 'S', url: 'https://s.example' });
  const h = page(c, { ...d, events: [e('older', '2026-12-20', ''), e('newer', '2026-12-26', '16:34'), e('later', '2026-12-28', ''), e('undated', '', '')] }, now);
  assert.ok(h.indexOf('newer') < h.indexOf('older')); assert.match(h, /26 Dec 2026/); assert.doesNotMatch(h, /later|undated|Invalid/);
});
test('the part written by rules comes first, and a judgment that is out of date is left out', () => {
  const a = (more, asOf = '2026-12-27T08:00:00Z') => page(c, { ...d, analysis: { ukraine: { written: '2026-12-26', bottomLine: 'Judged.', confidence: 'low', now: { asOf, lead: 'Attacks on <7> days.' }, ...more } } }, now);
  const h = a({}); assert.ok(h.indexOf('Attacks on &#60;7&#62;') > 0 && h.indexOf('<p>Attacks') < h.indexOf('Judged.')); assert.ok(h.indexOf('Judged.') < h.indexOf('About this conflict'));
  assert.doesNotMatch(a({ stale: 'Old.' }), /Judged|Our read/);
  assert.doesNotMatch(a({}, '2026-12-24T08:00:00Z'), /Attacks on/);
});
test('missing odds, analysis and news leave out their parts, and a conflict that is a buildup opens the buildup', () => {
  const h = page(c, { ...d, outlook: [] }, now); assert.doesNotMatch(h, /likely next<\/h2>|undefined|NaN|Invalid/);
  assert.match(page(c, { ...d, outlook: [{ conflictId: 'ukraine', buildupId: 'buildup-x', outcomes: [] }], buildups: [{ id: 'buildup-x' }] }, now), /#buildup-x"/);
});
test('every conflict is in the list and the sitemap, and an odd id cannot name a file', () => {
  const out = build({ ...d, conflicts: [c, { ...c, id: '../x' }] }, now);
  assert.deepEqual(Object.keys(out), ['conflict/ukraine.html', 'conflict/index.html', 'sitemap.xml']); assert.match(out['sitemap.xml'], /conflict\/ukraine\.html/);
});
test('an unusual movement the system found itself is on the page of its conflict, marked as unreviewed', () => {
  const b = { id: 'auto-tanker_surge-ukraine-2026-12-27', conflictId: 'ukraine', title: '11 tankers arrived', signals: [{ observed: 'Normal is 2.' }] };
  assert.match(page(c, { ...d, buildups: [b] }, now), /11 tankers arrived.*Normal is 2\. Found automatically, not reviewed/); assert.doesNotMatch(page({ ...c, id: 'iran' }, { ...d, buildups: [b] }, now), /tankers/);
});
