import { describe, expect, it } from 'vitest';

import { unseen } from './NotificationBell';

describe('the bell of the menu (L07-15)', () => {
  it('counts what came after the last visit to the notifications', () => {
    const items = [
      { at: '2026-12-04T10:00:00Z' },
      { at: '2026-12-04T12:00:00Z' },
      { at: '2026-12-04T14:00:00Z' },
    ];
    expect(unseen(items, Date.parse('2026-12-04T11:00:00Z'))).toBe(2);
    expect(unseen(items, Date.parse('2026-12-04T15:00:00Z'))).toBe(0);
    expect(unseen(items, 0)).toBe(3);
  });
});
