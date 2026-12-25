import type { ChatterWorkPeriod } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { durationText, isSilent, percentOf, replyChangeText, shareChangeText } from './model';

const text = (value: string): string => value.replace(/[\u00a0\u202f]/gu, ' ');

/** Invented figures. */
describe('the figures of « Son travail dans Reveal »', () => {
  it('says a share, or nothing when there is nothing to divide by', () => {
    expect(percentOf({ part: 21, whole: 84 })).toBe(25);
    expect(percentOf({ part: 0, whole: 0 })).toBeNull();
    expect(percentOf(null)).toBeNull();
  });

  it('says a duration as it is read', () => {
    expect([8, 60, 190, 3599, 3600, 3900, 7199].map((s) => text(durationText(s)))).toEqual([
      '8 s',
      '1 min',
      '3 min 10',
      '59 min 59',
      '1 h 00',
      '1 h 05',
      '2 h 00',
    ]);
  });

  it('says how a share moved, up being better', () => {
    const said = (by: number) => {
      const change = shareChangeText({ kind: 'change', by, before: 20 });
      return [change?.way, text(change?.text ?? '')];
    };
    expect(said(5)).toEqual(['up', '+5 points']);
    expect(said(-1)).toEqual(['down', '−1 point']);
    expect(said(0)).toEqual([null, 'Comme avant']);
    expect(shareChangeText({ kind: 'few' })?.text).toBe('Trop peu pour comparer');
    expect(shareChangeText({ kind: 'none' })).toBeNull();
  });

  it('reads a shorter reply time as the better one', () => {
    expect(replyChangeText({ kind: 'change', by: -50, before: 240 })?.way).toBe('up');
    expect(text(replyChangeText({ kind: 'change', by: 50, before: 240 })?.text ?? '')).toBe('50 s de plus');
  });

  it('is silent only when both are counted at nothing', () => {
    const none = { part: 0, whole: 0 };
    const period = (buyers: ChatterWorkPeriod['buyers'], ppv: ChatterWorkPeriod['ppv']) =>
      isSilent({ buyers, ppv });
    expect(period(none, none)).toBe(true);
    expect(period(null, none)).toBe(false);
    expect(period({ part: 0, whole: 3 }, none)).toBe(false);
  });
});
