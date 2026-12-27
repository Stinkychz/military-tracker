import test from 'node:test'; import assert from 'node:assert/strict';
import {P, nightText, nightsFor, hiredText, buysFor} from './prep.js';
test('a night is worded without inventing missing values', () => {
  assert.equal(nightText({hours: 11.5, darkHours: 3.25, cloud: 10, waveMax: 1.4}), '3 of 12 hours without moonlight, clear, waves up to 1.4 m');
  assert.equal(nightText({hours: 11.5, darkHours: 11.5, cloud: null, waveMax: null}), 'dark all night, cloud not known');
});
test('an old forecast and past nights are not shown', () => {
  const t = Date.parse('2026-12-27T00:00Z'), n = to => ({from: to, to}); P.nights = {generated: '2026-12-26T20:00Z', places: {cuba: {place: 'x', nights: [n('2026-12-26T12:00Z'), n('2026-12-28T12:00Z')]}}};
  assert.equal(nightsFor('cuba', t).nights.length, 1); assert.equal(nightsFor('cuba', t + 3 * 864e5), null); assert.equal(nightsFor('mali', t), null);
});
test('hired airliners say when the usual level is not known', () => {
  P.flights = {until: '2026-12-25', areas: {iran: {last7: 5, usual: null}, cuba: {last7: null}}};
  assert.match(hiredText('iran'), /not known yet/); assert.equal(hiredText('cuba'), null); assert.equal(hiredText('sudan'), null);
});
test('purchases follow their conflict', () => { P.buys = {items: [{near: ['cuba']}, {near: []}]}; assert.equal(buysFor('cuba').length, 1); });
