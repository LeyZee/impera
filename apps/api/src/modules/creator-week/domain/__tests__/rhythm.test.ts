import { describe, expect, it } from 'vitest';

import { DEMO_RHYTHM } from '../../../../__tests__/support/rhythm';
import { rhythmOfStored } from '../rhythm';

describe('her rhythm as stored (audit du 03/12)', () => {
  it('reads a rhythm entered with the retired gifts per session, dropping it', () => {
    expect(rhythmOfStored({ ...DEMO_RHYTHM, giftsPerSession: 2 })).toEqual(DEMO_RHYTHM);
    expect(rhythmOfStored(DEMO_RHYTHM)).toEqual(DEMO_RHYTHM);
  });

  it('refuses anything else that no longer reads: never a guessed rhythm', () => {
    expect(() => rhythmOfStored({ ...DEMO_RHYTHM, unknownKey: 1 })).toThrow();
    const lacking = Object.fromEntries(Object.entries(DEMO_RHYTHM).filter(([key]) => key !== 'giftsInStock'));
    expect(() => rhythmOfStored(lacking)).toThrow();
    expect(() => rhythmOfStored('rhythm')).toThrow();
  });
});
