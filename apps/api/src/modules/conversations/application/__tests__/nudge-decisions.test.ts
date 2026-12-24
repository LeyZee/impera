import { DEFAULT_AGENT_HOURS, type AgentHours } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { nextLook } from '../nudge-decisions';

/** A Tuesday, 15 h 04 in Paris. */
const NOW = new Date('2026-11-10T14:04:00.000Z');
const her = (hours: AgentHours) => ({ hours, timeZone: 'Europe/Paris', exceptions: [] });
/** Tuesday alone, from 18 h to 20 h. */
const TUESDAY_EVENING: AgentHours = {
  ...DEFAULT_AGENT_HOURS,
  reply: { mode: 'slots', slots: [{ day: 2, startMinute: 18 * 60, endMinute: 20 * 60, enabled: true }] },
};

describe('nextLook (ADR 0208)', () => {
  it('is the next round of the hour, the one after once it went by', () => {
    expect(nextLook(NOW, her(DEFAULT_AGENT_HOURS))?.toISOString()).toBe('2026-11-10T14:10:00.000Z');
    expect(nextLook(new Date('2026-11-10T14:10:00.000Z'), null)?.toISOString()).toBe(
      '2026-11-10T15:10:00.000Z',
    );
  });

  it('waits for her hours to open', () => {
    expect(nextLook(NOW, her(TUESDAY_EVENING))?.toISOString()).toBe('2026-11-10T17:10:00.000Z');
  });
});
