import test from 'node:test';
import assert from 'node:assert/strict';
import {articleOf, typeName, usable} from './photo.js';
test('a type code reads as an aircraft name, and an unknown one stays as it is', () => {
  assert.equal(typeName('K35R'), 'Boeing KC-135 Stratotanker'); assert.equal(typeName('B762', 'US'), 'Boeing KC-46 Pegasus'); assert.equal(typeName('B762', 'IT'), 'Boeing 767'); assert.equal(typeName('ZZZZ'), 'ZZZZ'); assert.equal(typeName(undefined), '');
});
test('a photo is of this very ship only when an article on it is known', () => {
  assert.deepEqual(articleOf({id: 'r', kind: 'surface', name: 'Shandong', country: 'CN'}, {r: 'Chinese aircraft carrier Shandong'}), {title: 'Chinese aircraft carrier Shandong', own: true});
  assert.deepEqual(articleOf({id: 's', kind: 'sub', name: 'USS Delaware', hull: 'SSN-791', country: 'US'}), {title: 'USS Delaware (SSN-791)', own: true});
  assert.deepEqual(articleOf({id: 'q', kind: 'surface', name: 'Rezkiy', type: 'Steregushchiy-class corvette', country: 'RU'}), {title: 'Steregushchiy-class corvette', own: false});
  assert.equal(articleOf({id: 'g', kind: 'ground', name: 'Brigade', type: 'x'}), null); assert.equal(articleOf({id: 'l', live: true, layer: 'ship', name: 'US GOV VESSEL', type: 'Navy ship'}), null);
  assert.deepEqual(articleOf({live: true, layer: 'aircraft', type: 'C17'}), {title: 'Boeing C-17 Globemaster III', own: false});
});
test('a picture needs a photographer, a free license and to be a photo', () => {
  const ok = {thumburl: 'https://upload.wikimedia.org/a.jpg', mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/x', extmetadata: {Artist: {value: 'A. Person'}, LicenseShortName: {value: 'CC BY-SA 4.0'}}}, use = o => usable({...ok, ...o}, s => s || '');
  assert.equal(use({}).by, 'A. Person'); assert.ok(use({thumburl: 'https://thumb.wikimedia.org/a.jpg'})); assert.equal(use({mime: 'image/svg+xml'}), null); assert.equal(use({thumburl: 'https://evil.example/a.jpg'}), null);
  assert.equal(use({extmetadata: {LicenseShortName: {value: 'CC BY 2.0'}}}), null); assert.equal(use({extmetadata: {Artist: {value: 'X'}, LicenseShortName: {value: 'Fair use'}}}), null); assert.ok(use({extmetadata: {LicenseShortName: {value: 'Public domain'}}}));
});
