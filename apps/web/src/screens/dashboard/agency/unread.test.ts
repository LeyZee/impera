import { describe, expect, it } from 'vitest';

import { unreadOf } from './unread';

describe('unreadOf: the sales the revenue does not count (audit UX P1)', () => {
  const feed = (state: 'connected' | 'needs_reconnect', quarantined: number) => ({
    platform: 'reveal' as const,
    state,
    capabilities: [],
    verifiedAt: null,
    lastReadAt: null,
    lastErrorKind: null,
    message: 'Lecture en cours.',
    quarantined,
    firstLineAt: null,
    webhook: null,
  });
  const name = () => 'Reveal';

  it('says a stopped read first, in red', () => {
    expect(unreadOf([feed('connected', 3), feed('needs_reconnect', 0)], name)).toEqual({
      text: 'Les ventes Reveal ne remontent plus',
      tone: 'bad',
    });
  });

  it('counts the sales kept aside, in amber', () => {
    expect(unreadOf([feed('connected', 139)], name)).toEqual({
      text: '139 ventes pas comptées',
      tone: 'warn',
    });
    expect(unreadOf([feed('connected', 1)], name)?.text).toBe('1 vente pas comptée');
  });

  it('is null when all is counted', () => {
    expect(unreadOf([feed('connected', 0)], name)).toBeNull();
    expect(unreadOf([], name)).toBeNull();
  });
});
