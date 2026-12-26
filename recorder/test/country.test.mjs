import test from 'node:test';
import assert from 'node:assert/strict';
import { countryOf } from '../lib/country.mjs';
test('countries match registrations seen in the archive', () => {
  for (const [hex, c] of Object.entries({ '70c07c': 'OM', '70a550': 'NP', '4d03c4': 'LU', '683251': 'KZ', e84834: 'EC', e88102: 'PY', e90f05: 'UY', '4c80bc': 'CY', '506f67': 'SI', '4d403f': 'MC', '601861': 'TM', ae0506: 'US', 249249: '' })) assert.equal(countryOf(hex), c, hex);
});
