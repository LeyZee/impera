// @vitest-environment jsdom
import type { MorningBriefSettings as Settings } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MorningBriefSettings } from './MorningBriefSettings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The server keeps what it is given, or refuses it with `status`. */
function show(first: Settings, status = 200): unknown[] {
  let kept: unknown = first;
  const written: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT' && typeof init.body === 'string') {
        const body: unknown = JSON.parse(init.body);
        written.push(body);
        if (status !== 200) return Promise.resolve(new Response('{}', { status }));
        kept = body;
      }
      return Promise.resolve(new Response(JSON.stringify(kept), { status: 200 }));
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MorningBriefSettings />
    </QueryClientProvider>,
  );
  return written;
}

const OFF: Settings = { enabled: false, hour: 9, silentFromDays: null };

describe('« Ton point du matin », its setting', () => {
  it('is one switch while off, and opens its two choices once on', async () => {
    const written = show(OFF);
    const toggle = await screen.findByRole('switch', { name: 'Ton point du matin' });
    expect(screen.queryByText('Son heure')).toBeNull();
    fireEvent.click(toggle);
    expect(await screen.findByText('Son heure')).toBeTruthy();
    expect(screen.getByText('vide')).toBeTruthy();
    await waitFor(() => {
      expect(written).toEqual([{ ...OFF, enabled: true }]);
    });
  });

  it('counts the days from empty, and goes back to empty under one', async () => {
    const written = show({ ...OFF, enabled: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Jours avec une vente : plus' }));
    await waitFor(() => {
      expect(written).toEqual([{ enabled: true, hour: 9, silentFromDays: 1 }]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Jours avec une vente : moins' }));
    expect(await screen.findByText('vide')).toBeTruthy();
    await waitFor(() => {
      expect(written.at(-1)).toEqual({ enabled: true, hour: 9, silentFromDays: null });
    });
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Jours avec une vente : moins' }).disabled,
    ).toBe(true);
  });

  it('goes back to what is kept when a choice is refused, and says so', async () => {
    show(OFF, 500);
    fireEvent.click(await screen.findByRole('switch', { name: 'Ton point du matin' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Pas enregistré. Réessaie dans un instant.');
    await waitFor(() => {
      expect(screen.getByRole<HTMLInputElement>('switch').checked).toBe(false);
    });
  });
});
