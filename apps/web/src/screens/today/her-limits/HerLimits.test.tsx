// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HerLimits } from './HerLimits';

/* Invented creator (ADR 0010). */
const LIMITS = {
  creatorId: '00000000-0000-4000-8000-0000000000c1',
  today: '2026-11-21',
  absences: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      startsOn: '2026-11-24',
      endsOn: '2026-11-26',
      note: 'Voyage',
      createdAt: '2026-11-20T10:00:00.000Z',
    },
  ],
  stops: [
    {
      id: '00000000-0000-4000-8000-0000000000a1',
      what: 'les vidéos en extérieur',
      createdAt: '2026-11-20T10:00:00.000Z',
    },
  ],
};

function show(only?: 'absence' | 'stop') {
  const fetchMock = vi.fn((url: string, init?: RequestInit) =>
    Promise.resolve(
      init?.method === 'POST'
        ? new Response(JSON.stringify({}), { status: 201 })
        : url === '/v1/creator-space/limits'
          ? Response.json(LIMITS)
          : new Response('null', { status: 404 }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HerLimits today="2026-11-21" {...(only === undefined ? {} : { only })} />
    </QueryClientProvider>,
  );
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('« Signaler une absence ou une limite » (Charles, 21/11)', () => {
  it('lists what she told, with a way to take each back', async () => {
    show();
    // On the line itself, then in the list it opens.
    expect(await screen.findAllByText(/^Absente du mar\. 24 nov\./u)).toHaveLength(1);
    expect(screen.getByText('les vidéos en extérieur')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Je le refais' })).toBeDefined();
  });

  it('holds one of the two alone in the windows of her phone (recette 25/12)', async () => {
    show('stop');
    expect(await screen.findByText('les vidéos en extérieur')).toBeDefined();
    expect(screen.queryByText(/^Absente du/u)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Je serai absente' })).toBeNull();
    cleanup();
    show('absence');
    expect(await screen.findByText(/^Absente du mar\. 24 nov\./u)).toBeDefined();
    expect(screen.getByRole('form', { name: 'Je serai absente' })).toBeDefined();
    expect(screen.queryByText('les vidéos en extérieur')).toBeNull();
  });

  it('asks once before taking back an absence, and sends nothing on « Garder » (L04-14)', async () => {
    const fetchMock = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }));
    expect(screen.getByText('Ton équipe ne te comptera plus absente.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Garder' }));
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDefined();
    const writes = (): number =>
      fetchMock.mock.calls.filter(([, init]) => init?.method !== undefined && init.method !== 'GET').length;
    expect(writes()).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Oui, annuler l’absence' }));
    await waitFor(() => {
      expect(writes()).toBe(1);
    });
  });

  it('sends what she no longer does, in her words, once', async () => {
    const fetchMock = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Je ne fais plus quelque chose' }));
    const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Prévenir' });
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Ce que tu ne fais plus'), { target: { value: 'les pieds' } });
    fireEvent.click(send);
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([url]) => url === '/v1/creator-space/stops')).toBe(true);
    });
    const call = fetchMock.mock.calls.find(([url]) => url === '/v1/creator-space/stops');
    const sent = call?.[1]?.body;
    expect(typeof sent === 'string' ? JSON.parse(sent) : null).toMatchObject({ what: 'les pieds' });
    expect(await screen.findByRole('status')).toBeDefined();
  });

  it('ends every refusal of the form with a point (L04-26)', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Je serai absente' }));
    fireEvent.change(screen.getByLabelText('Au (inclus)'), { target: { value: '2026-11-21' } });
    expect((await screen.findByText(/^Le retour vient après le départ/u)).textContent).toBe(
      'Le retour vient après le départ.',
    );
  });

  it('opens her absence on tomorrow, both days included', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Je serai absente' }));
    expect(screen.getByLabelText<HTMLInputElement>('Du').value).toBe('22/11/2026');
    expect(screen.getByLabelText('Au (inclus)')).toBeDefined();
  });
});
