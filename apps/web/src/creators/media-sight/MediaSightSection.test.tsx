// @vitest-environment jsdom
import { FanMediaSightBodySchema } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MediaSightSection } from './MediaSightSection';

/* An invented creator: no real person. */
const CREATOR = '0192f3a0-0000-7000-8000-0000000000c1';

/** A fake `/v1/creators/:id/fan-media-sight` that keeps the switch; `fail` refuses every PUT with that status. */
function serve(enabled: boolean, fail?: number): unknown[] {
  let setting = { enabled };
  const puts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      expect(url).toBe(`/v1/creators/${CREATOR}/fan-media-sight`);
      if (init?.method === 'PUT') {
        const body = FanMediaSightBodySchema.parse(
          JSON.parse(typeof init.body === 'string' ? init.body : 'null'),
        );
        puts.push(body);
        if (fail !== undefined) return Promise.resolve(new Response(null, { status: fail }));
        setting = body;
      }
      return Promise.resolve(new Response(JSON.stringify(setting), { status: 200 }));
    }),
  );
  return puts;
}

const checked = (element: HTMLElement): boolean => element instanceof HTMLInputElement && element.checked;
const OFF = { name: 'Analyse des photos et vidéos : désactivée' };
const ON = { name: 'Analyse des photos et vidéos : activée' };

function show(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MediaSightSection creatorId={CREATOR} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Lyah › Selon le fan › Analyse des photos et vidéos (ADR 0199)', () => {
  it('says off that a chatter must answer and what turning it on costs, then saves at once', async () => {
    const puts = serve(false);
    show();
    expect(checked(await screen.findByRole('switch', OFF))).toBe(false);
    expect(screen.getByText(/Un chatteur prend le relais/u)).toBeTruthy();
    const details = screen.getByRole('switch', OFF).getAttribute('aria-describedby');
    expect(document.getElementById(details ?? '')?.textContent).toContain(
      'compte dans ton plafond IA du jour',
    );
    expect(screen.getByRole('status').textContent).toBe('');
    expect(puts).toHaveLength(0);

    fireEvent.click(screen.getByRole('switch', OFF));
    expect(screen.getByRole('status').textContent).toBe('Enregistrement…');
    expect(checked(await screen.findByRole('switch', ON))).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(puts).toEqual([{ enabled: true }]);
    expect(screen.getByText(/média verrouillé, trop lourd ou illisible/u)).toBeTruthy();
    expect(screen.getByText(/compte dans ton plafond IA du jour/u)).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', ON));
    expect(checked(await screen.findByRole('switch', OFF))).toBe(false);
    expect(puts).toEqual([{ enabled: true }, { enabled: false }]);
  });

  it.each([
    [500, 'Rien n’a changé. Le serveur ne répond pas. Réessaie dans un instant.'],
    [403, 'Rien n’a changé. Seul le compte propriétaire règle ce que Lyah voit.'],
  ])('keeps the switch as it was and says why on a %i', async (status, words) => {
    serve(false, status);
    show();
    fireEvent.click(await screen.findByRole('switch', OFF));
    expect((await screen.findByRole('alert')).textContent).toBe(words);
    await waitFor(() => {
      expect(checked(screen.getByRole('switch', OFF))).toBe(false);
    });
  });
});
