// @vitest-environment jsdom
import type { AgeCase } from '@impera/contracts';
import { FanIdSchema } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MinorCases, waitingLongest } from './MinorCases';

// Invented creators, fans and dates (CLAUDE.md rule 8 bis).
const A = { id: '0199f2a0-0000-7000-8000-0000000000d1', displayName: 'Lina Démo' };
const B = { id: '0199f2a0-0000-7000-8000-0000000000d2', displayName: 'Jade Démo' };

const red = (fan: string, pseudo: string, at: string): AgeCase => ({
  fanId: FanIdSchema.parse(fan),
  pseudo,
  accountHandle: 'lina.demo',
  flags: { ageDisputed: { since: at, by: 'policy', strong: true, alert: { reason: 'said_minor', at } } },
});
const amber = (fan: string, pseudo: string): AgeCase => ({
  fanId: FanIdSchema.parse(fan),
  pseudo,
  accountHandle: 'lina.demo',
  flags: { ageDisputed: { since: '2026-12-10T18:00:00.000Z', by: 'human', alert: { reason: 'team' } } },
});

const OLD = red('0199f2a0-0000-7000-8000-0000000000f1', 'fan_ancien', '2026-12-10T17:00:00.000Z');
const NEW = red('0199f2a0-0000-7000-8000-0000000000f2', 'fan_recent', '2026-12-10T19:00:00.000Z');
const LATER = red('0199f2a0-0000-7000-8000-0000000000f3', 'fan_arrive', '2026-12-10T20:00:00.000Z');
const DOUBT = amber('0199f2a0-0000-7000-8000-0000000000f4', 'fan_doute');

/** What the server answers per creator: a list, or 403 for a creator the reader does not decide for. */
let served: Record<string, AgeCase[] | 403> = {};

beforeEach(() => {
  served = {};
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
        'http://x',
      );
      const answer = served[url.searchParams.get('creatorId') ?? ''] ?? [];
      return Promise.resolve(
        answer === 403
          ? new Response('{}', { status: 403 })
          : new Response(JSON.stringify({ cases: answer }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
      );
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(creators: readonly { id: string; displayName: string }[]): QueryClient {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = ({ children }: { children: ReactNode }): ReactNode => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  render(<MinorCases creators={creators} enabled />, { wrapper: wrap });
  return client;
}

const bar = (): HTMLElement => screen.getByRole('button', { name: /Forte suspicion de mineur/ });

describe('the minor banner (Sécurité, 10/12)', () => {
  it('is there, folded, for whoever decides for the creator, and names neither the fan nor his words', async () => {
    served = { [A.id]: [OLD] };
    mount([A]);
    await waitFor(() => {
      expect(bar().getAttribute('aria-expanded')).toBe('false');
    });
    expect(bar().textContent).toContain('Lina Démo');
    expect(bar().textContent).toContain('1');
    expect(bar().textContent).not.toContain('fan_ancien');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stays folded when the list of creators arrives after the page', async () => {
    served = { [A.id]: [OLD] };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = (creators: readonly { id: string; displayName: string }[]): ReactNode => (
      <QueryClientProvider client={client}>
        <MinorCases creators={creators} enabled />
      </QueryClientProvider>
    );
    const { rerender } = render(view([]));
    await act(() => Promise.resolve());
    rerender(view([A]));
    await waitFor(() => {
      expect(bar().getAttribute('aria-expanded')).toBe('false');
    });
  });

  it('is absent for a manager of another creator (the server answers 403)', async () => {
    served = { [A.id]: [OLD], [B.id]: 403 };
    mount([B]);
    await waitFor(() => {
      expect(vi.mocked(fetch)).toHaveBeenCalled();
    });
    await act(() => Promise.resolve());
    expect(screen.queryByRole('button', { name: /Forte suspicion de mineur/ })).toBeNull();
  });

  it('unfolds on a click and folds again, and no state takes it away while the case is open', async () => {
    served = { [A.id]: [OLD] };
    mount([A]);
    await waitFor(() => {
      expect(bar()).toBeTruthy();
    });
    fireEvent.click(bar());
    expect(bar().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('fan_ancien');
    fireEvent.click(bar());
    expect(bar().getAttribute('aria-expanded')).toBe('false');
    expect(bar()).toBeTruthy();
  });

  it('names the case waiting longest, not the latest', async () => {
    served = { [A.id]: [NEW], [B.id]: [OLD] };
    mount([A, B]);
    await waitFor(() => {
      expect(bar().textContent).toContain('2');
    });
    expect(bar().textContent).toContain('2 cas à trancher · le plus ancien : Jade Démo');
    expect(waitingLongest([{ creatorId: A.id, creatorName: A.displayName, item: NEW }])?.item.pseudo).toBe(
      'fan_recent',
    );
  });

  it('unfolds by itself when a red case arrives during the visit, and counts it without a reload', async () => {
    served = { [A.id]: [OLD] };
    const client = mount([A]);
    await waitFor(() => {
      expect(bar().getAttribute('aria-expanded')).toBe('false');
    });
    served = { [A.id]: [OLD, LATER] };
    await act(() => client.refetchQueries());
    await waitFor(() => {
      expect(bar().getAttribute('aria-expanded')).toBe('true');
    });
    expect(bar().textContent).toContain('2');
  });

  it('leaves a doubt outside the banner and its count', async () => {
    served = { [A.id]: [DOUBT] };
    mount([A]);
    await waitFor(() => {
      expect(screen.getByText(/Un doute sur l’âge de fan_doute/)).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: /Forte suspicion de mineur/ })).toBeNull();
  });
});
