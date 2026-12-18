import { describe, expect, it } from 'vitest';

import { shotMoment } from '../shot-moment';

describe('the moment a script is shot as (SC-03, scripts polyvalents 10/12)', () => {
  it('keeps a day, a night or a « jour et nuit » structure as it is: no more alternance', () => {
    expect(shotMoment('day')).toBe('day');
    expect(shotMoment('night')).toBe('night');
    expect(shotMoment('both')).toBe('both');
  });
});
