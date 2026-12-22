// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { RailCount } from './RailCount';
import { markNotificationsSeen, unseen } from './unseen-notifications';

import { inboxQuery } from '@/pwa/inbox';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Moi’s count on a phone (audit du 21/12)', () => {
  it('says what came since the last visit, and nothing once the notifications are read', () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    // Only the hour of each is read here.
    client.setQueryData(inboxQuery.queryKey, {
      items: [{ at: '2026-12-04T12:00:00Z' }, { at: '2026-12-04T14:00:00Z' }],
    });
    markNotificationsSeen(Date.parse('2026-12-04T11:00:00Z'));
    render(
      <QueryClientProvider client={client}>
        <RailCount section="/moi" />
      </QueryClientProvider>,
    );
    expect(screen.getByText('2').getAttribute('title')).toBe('2 nouvelles notifications');
    act(() => {
      markNotificationsSeen(Date.parse('2026-12-04T15:00:00Z'));
    });
    expect(screen.queryByText('2')).toBeNull();
  });
});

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
