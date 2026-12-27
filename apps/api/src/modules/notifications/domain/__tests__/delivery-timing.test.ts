import { NOTIFICATION_REASONS } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { DEFAULT_TIMING, timingOf } from '../delivery-timing';

describe('how long a push message is worth delivering', () => {
  it('drops what is about to start well before the default, and wakes the phone for it', () => {
    for (const reason of ['own_cam_start', 'own_shift_start'] as const) {
      expect(timingOf(reason).ttlSeconds).toBeLessThanOrEqual(60 * 60);
      expect(timingOf(reason).urgency).toBe('high');
    }
  });

  it('wakes the phone for what rings at night', () => {
    for (const reason of [
      'safety_alert',
      'agent_stopped',
      'agency_urgent',
      'payout_change',
      'owner_change',
    ] as const)
      expect(timingOf(reason).urgency).toBe('high');
  });

  it('keeps a request for a day, without waking the phone', () => {
    expect(timingOf('decision')).toEqual(DEFAULT_TIMING);
    expect(timingOf('sale').urgency).toBe('normal');
  });

  it('never keeps a message longer than a day', () => {
    for (const reason of NOTIFICATION_REASONS)
      expect(timingOf(reason).ttlSeconds).toBeLessThanOrEqual(DEFAULT_TIMING.ttlSeconds);
  });
});
