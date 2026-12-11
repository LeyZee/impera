import { describe, expect, it } from 'vitest';

import { clearedOf } from '../rows';

describe('the codes a second look cleared on a draft (avenant du 10/12/2026 à l’ADR 0193)', () => {
  it('reads them from its guard trace', () => {
    expect(clearedOf({ softViolations: [], cleared: ['waiting_bubble'] })).toEqual(['waiting_bubble']);
  });

  it('says none for a trace without them, unreadable, or a code no longer known', () => {
    expect(clearedOf({ softViolations: [] })).toEqual([]);
    expect(clearedOf(null)).toEqual([]);
    expect(clearedOf({ cleared: 'waiting_bubble' })).toEqual([]);
    expect(clearedOf({ cleared: ['not_a_guard', 'contempt'] })).toEqual(['contempt']);
  });
});
