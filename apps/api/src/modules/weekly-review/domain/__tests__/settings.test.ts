import { describe, expect, it } from 'vitest';

import { settingsChanged } from '../settings';

const settings = {
  basketBoundsMinor: [700, 2_300],
  basketTargetBand: 1,
  prioritiesMax: 2,
  actionLinesMax: null,
  reviewHour: null,
};

describe('the audit of his settings (ADR 0194)', () => {
  it('names every setting on a first save, the changed ones after, none on a replay', () => {
    expect(settingsChanged(null, settings)).toEqual([
      'basketBoundsMinor',
      'basketTargetBand',
      'prioritiesMax',
      'actionLinesMax',
      'reviewHour',
    ]);
    expect(settingsChanged(settings, { ...settings, basketBoundsMinor: [700, 2_900] })).toEqual([
      'basketBoundsMinor',
    ]);
    expect(settingsChanged(settings, { ...settings, basketTargetBand: 2 })).toEqual(['basketTargetBand']);
    expect(settingsChanged(settings, { ...settings })).toEqual([]);
  });
});
