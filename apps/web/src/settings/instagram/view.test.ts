import type { InstagramAccountStatus } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { accountLineOf } from './view';

/* An invented account. Paris is UTC+1 in winter. */
const NOW = new Date('2026-12-25T10:00:00.000Z');
const read = (lastReadAt: string): string => {
  const account: InstagramAccountStatus = {
    ready: true,
    state: 'connected',
    username: 'compte.exemple',
    connectedAt: '2026-11-02T13:05:00.000Z',
    expiresAt: null,
    lastReadAt,
    readingAlert: false,
  };
  return accountLineOf(account, NOW).replace(/[\u00a0\u202f]/gu, ' ');
};

describe('accountLineOf', () => {
  it('writes the hour of the last reading as the rest of the CRM does', () => {
    expect(read('2026-12-25T02:00:00.000Z')).toBe('@compte.exemple · lu aujourd’hui à 3 h');
    expect(read('2026-12-24T13:05:00.000Z')).toBe('@compte.exemple · lu le 24 déc. à 14 h 05');
  });

  it('keeps the day of Paris, « 1er » included', () => {
    expect(read('2026-11-30T23:30:00.000Z')).toBe('@compte.exemple · lu le 1er déc. à 0 h 30');
  });
});
