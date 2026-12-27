import { describe, expect, it } from 'vitest';

import { anySpeaks, type DigItem } from './Dig';

const item = (key: string, answer: string | null): DigItem => ({
  key,
  title: key,
  answer,
  body: () => null,
});

describe('anySpeaks', () => {
  it('is false while every analysis is silent: no card with its title alone', () => {
    expect(anySpeaks([])).toBe(false);
    expect(anySpeaks([item('sellers', null), item('hours', null)])).toBe(false);
    expect(anySpeaks([item('sellers', null), item('hours', '21 h à 0 h')])).toBe(true);
  });
});
