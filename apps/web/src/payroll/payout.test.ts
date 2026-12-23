import { describe, expect, it } from 'vitest';

import { phoneLine } from './payout';

describe('phoneLine', () => {
  it('reads a phone by twos after its country code, an odd digit first', () => {
    expect(phoneLine('+33600000000', 'FR')).toBe('+33 6 00 00 00 00');
    expect(phoneLine('+2290100000000', 'BJ')).toBe('+229 01 00 00 00 00');
  });
});
