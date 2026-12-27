import { expect, it } from 'vitest';

import { quote, unbroken } from './words';

it('keeps each mark with the word it follows', () => {
  expect(quote('Je pars samedi, tu aimes ça ?')).toBe('«\u00a0Je pars samedi, tu aimes ça\u00a0?\u00a0»');
  expect(unbroken('Il a dit : « oui » !')).toBe('Il a dit\u00a0: «\u00a0oui\u00a0»\u00a0!');
  expect(unbroken('Rien à changer')).toBe('Rien à changer');
});
