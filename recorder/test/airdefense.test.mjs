import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { codeOf, operators } from '../airdefense/parse.mjs';
import { SYSTEMS } from '../airdefense/systems.mjs';

const page = (body) => `Intro\n==Operators==\n${body}\n==References==\n* {{flag|France}} not an operator`;
const read = (body) => operators(page(body)).operators;

test('reads the country and its text from each way pages write them', () => {
  assert.deepEqual(read("* {{flag|Egypt}} – [[Egyptian Air Force]]: 4 batteries<ref>x</ref>\n;{{IND}}\n* 3 squadrons delivered\n* [[Flag of Burkina Faso|Burkina Faso]]\n** [[Army]] – LY-80\n* {{flagicon|ESP}} [[Spain]]"), [
    { country: 'EG', text: 'Egyptian Air Force: 4 batteries' },
    { country: 'IN', text: '3 squadrons delivered' },
    { country: 'BF', text: 'Army – LY-80' },
    { country: 'ES', text: '' },
  ]);
});

test("a country's name is only dropped as a whole word", () => {
  assert.equal(read('* {{AZE}} Azerbaijan – 25 launchers')[0].text, '25 launchers');
  assert.equal(read('* {{flag|Iran}} Iranian Army')[0].text, 'Iranian Army');
});

test('former and possible operators are left out, with the headings under them', () => {
  assert.deepEqual(read('===Current===\n* {{flag|Poland}}\n===Former operators===\n* {{flag|Cuba}}\n====Asia====\n* {{flag|Japan}}\n===Service===\n* {{flag|Peru}}').map((o) => o.country), ['PL', 'PE']);
});

test('long text is cut at a sentence, or at a word when the first sentence is too long', () => {
  assert.equal(read(`* {{flag|Peru}} 4 batteries. ${'Very long words '.repeat(30)}`)[0].text, '4 batteries.');
  const t = read(`* {{flag|Peru}} ${'some word '.repeat(45)}`)[0].text;
  assert.ok(t.length <= 260 && /(some|word)\.\.\.$/.test(t), t);
  assert.match(read('* {{flag|Turkey}} 20. Füze Command')[0].text, /^20\. Füze Command$/);
});

test('names that are no country are handed back, and a page without operators fails', () => {
  assert.deepEqual(operators(page('* {{flag|Hezbollah}}\n** rockets\n* {{flag|Peru}}')), { operators: [{ country: 'PE', text: '' }], unknown: ['Hezbollah'] });
  assert.throws(() => operators('==History==\ntext'), /no operators/);
  assert.equal(codeOf('north korea'), 'KP');
});

test('the saved list covers every followed system with known countries', async () => {
  const list = JSON.parse(await readFile(new URL('../../data/missile-systems.json', import.meta.url), 'utf8'));
  assert.deepEqual(list.map((s) => s.id), SYSTEMS.map((s) => s.id));
  assert.equal(new Set(SYSTEMS.map((s) => s.id)).size, SYSTEMS.length);
  for (const s of list) {
    assert.ok(s.operators.length && /^\d{4}-\d\d-\d\d$/.test(s.asOf) && s.url.startsWith('https://en.wikipedia.org/wiki/'), s.id);
    for (const o of s.operators) { assert.match(o.country, /^[A-Z]{2}$/); assert.doesNotMatch(o.text, /[{}[\]<>]/, `${s.id} ${o.country}`); }
  }
});
