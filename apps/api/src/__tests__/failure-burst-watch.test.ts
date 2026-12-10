import { describe, expect, it } from 'vitest';

import { failureBurstWatch } from '../job-failure-alerts';

/** Invented settings: the rule, not a production value. */
const settings = { count: 3, windowMinutes: 10 };
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 10, 20, 0) + minutes * 60_000);

describe('a burst of jobs given up on (bilan robustesse 10/12)', () => {
  it('says how many once they reach the count within the window, then nothing until a window has passed', () => {
    const watch = failureBurstWatch(settings);
    expect(watch(at(0))).toBeNull();
    expect(watch(at(1))).toBeNull();
    expect(watch(at(2))).toBe(3);
    // The same burst goes on: told already.
    expect(watch(at(3))).toBeNull();
    expect(watch(at(11))).toBeNull();
    // A window after the alert, still three within the last ten minutes: a new burst.
    expect(watch(at(12))).toBe(3);
  });

  it('forgets failures older than the window', () => {
    const watch = failureBurstWatch(settings);
    expect(watch(at(0))).toBeNull();
    expect(watch(at(5))).toBeNull();
    expect(watch(at(10))).toBeNull();
    expect(watch(at(14))).toBe(3);
  });
});
