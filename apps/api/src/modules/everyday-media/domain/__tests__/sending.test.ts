import { describe, expect, it } from 'vitest';

import { mayReceive, NO_SETTINGS, sendingOf } from '../sending';

/** Invented numbers, chosen only to differ: the owner types hers. */
const on = { enabled: true, beforePurchase: 3, perWeek: 5 };

describe('how many everyday photos a fan receives (ADR 0203 § 9)', () => {
  it('sends nothing until the owner turned it on and typed both numbers', () => {
    expect(sendingOf(NO_SETTINGS)).toBe('off');
    expect(sendingOf({ ...on, enabled: false })).toBe('off');
    for (const missing of [
      { ...on, perWeek: null },
      { ...on, beforePurchase: null },
    ]) {
      expect(sendingOf(missing)).toBe('incomplete');
      expect(mayReceive(missing, { inAll: 0, lastWeek: 0 }, false)).toBe(false);
      expect(mayReceive(missing, { inAll: 0, lastWeek: 0 }, true)).toBe(false);
    }
    expect(sendingOf(on)).toBe('on');
  });

  it('counts in all before a first purchase, then by the week', () => {
    expect(mayReceive(on, { inAll: 2, lastWeek: 0 }, false)).toBe(true);
    expect(mayReceive(on, { inAll: 3, lastWeek: 0 }, false)).toBe(false);
    expect(mayReceive(on, { inAll: 40, lastWeek: 4 }, true)).toBe(true);
    expect(mayReceive(on, { inAll: 40, lastWeek: 5 }, true)).toBe(false);
    expect(mayReceive({ ...on, beforePurchase: 0 }, { inAll: 0, lastWeek: 0 }, false)).toBe(false);
  });
});
