// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { LYAH_MASCOT_KEY, parseLyahMascot, setLyahMascot } from './preference';

describe('Lyah’s face, a choice of this browser', () => {
  it('stays hidden unless turned on', () => {
    expect(parseLyahMascot(null)).toBe(false);
    expect(parseLyahMascot('off')).toBe(false);
    expect(parseLyahMascot('yes')).toBe(false);
    expect(parseLyahMascot('on')).toBe(true);
  });

  it('is remembered', () => {
    setLyahMascot(true);
    expect(localStorage.getItem(LYAH_MASCOT_KEY)).toBe('on');
    setLyahMascot(false);
    expect(localStorage.getItem(LYAH_MASCOT_KEY)).toBe('off');
  });
});
