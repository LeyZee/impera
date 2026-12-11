import { describe, expect, it } from 'vitest';

import { settingsChanged } from '../settings';

const settings = { basketBoundsMinor: [1_000, 2_000], prioritiesMax: 2, actionLinesMax: null };

describe('the audit of his settings (ADR 0194)', () => {
  it('names every setting on a first save, the changed ones after, none on a replay', () => {
    expect(settingsChanged(null, settings)).toEqual(['basketBoundsMinor', 'prioritiesMax', 'actionLinesMax']);
    expect(settingsChanged(settings, { ...settings, basketBoundsMinor: [1_000, 3_000] })).toEqual([
      'basketBoundsMinor',
    ]);
    expect(settingsChanged(settings, { ...settings })).toEqual([]);
  });
});
