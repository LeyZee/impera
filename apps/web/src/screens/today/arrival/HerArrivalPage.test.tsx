// @vitest-environment jsdom
import type { HerArrivalMessage } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { HerArrivalPage } from './HerArrivalPage';

/* Invented texts only. */
const FIRST: HerArrivalMessage = {
  id: '0192f3a0-0000-7000-8000-000000000001',
  slot: 'welcome_1',
  text: 'Bienvenue %NAME%',
  media: 'video',
  mediaSeconds: 12,
  delaySeconds: 60,
  read: false,
};
const SECOND: HerArrivalMessage = {
  ...FIRST,
  id: '0192f3a0-0000-7000-8000-000000000002',
  slot: 'welcome_2',
  text: 'Tu es encore là ?',
  media: 'voice',
  mediaSeconds: 9,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(first: readonly HerArrivalMessage[]): { url: string; body: unknown }[] {
  let messages = first;
  const sent: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === 'POST') {
        sent.push({ url, body: z.unknown().parse(JSON.parse(init.body ?? 'null')) });
        if (url.endsWith('/read')) messages = messages.map((one) => ({ ...one, read: true }));
      }
      return Promise.resolve(Response.json({ messages }));
    }),
  );
  const root = createRootRoute({ component: Outlet });
  const routeTree = root.addChildren([
    createRoute({ getParentRoute: () => root, path: '/', component: HerArrivalPage }),
    createRoute({ getParentRoute: () => root, path: '/aujourdhui', component: () => null }),
    createRoute({ getParentRoute: () => root, path: '/contenu', component: () => null }),
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider
        router={createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) })}
      />
    </QueryClientProvider>,
  );
  return sent;
}

describe('« Tes premiers messages »', () => {
  it('shows each message as he reads it, and her voice to send from Contenu', async () => {
    show([FIRST, SECOND]);
    expect(await screen.findByText('Bienvenue [son prénom]')).toBeDefined();
    const voice = screen.getByRole('link', { name: 'Déposer mon vocal' });
    expect(voice.getAttribute('href')).toBe('/contenu?depot=mass_dm&pour=bienvenue');
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
  });

  it('says she reread the versions she sees, once', async () => {
    const sent = show([FIRST, SECOND]);
    fireEvent.click(await screen.findByRole('button', { name: 'J’ai tout relu' }));
    expect(await screen.findByText('Tu les as relus.')).toBeDefined();
    expect(sent).toEqual([{ url: '/v1/creator-space/arrival/read', body: { ids: [FIRST.id, SECOND.id] } }]);
  });

  it('sends her own words to the agency, naming the message', async () => {
    const sent = show([SECOND]);
    fireEvent.click(await screen.findByRole('button', { name: 'Je dirais autrement' }));
    fireEvent.change(screen.getByLabelText('Ta version'), { target: { value: ' Alors, timide ? ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText(/C’est parti/u)).toBeDefined();
    expect(sent).toMatchObject([
      {
        url: '/v1/creator-space/messages',
        body: { kind: 'idea', body: 'Deuxième message, je dirais plutôt : Alors, timide ?' },
      },
    ]);
  });

  it('says so when there is nothing to reread', async () => {
    show([]);
    expect(await screen.findByText('Rien à relire')).toBeDefined();
  });
});
