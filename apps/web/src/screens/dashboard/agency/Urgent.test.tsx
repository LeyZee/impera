// @vitest-environment jsdom
/*
 * The fans who wait, in « À toi » (ADR 0188): a read that fails must never look like « nobody waits » (grande recette
 * 04/12).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

const owner = {
  id: 'owner-1',
  email: 'owner@recette.test',
  name: 'Owner',
  role: 'owner',
  creatorIds: [],
  team: null,
  teamScope: 'agency',
};

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useNavigate: () => () => undefined,
  useRouterState: () => undefined,
  useRouteContext: () => ({ user: owner }),
}));

const { Inbox } = await import('@/inbox/Inbox');

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCard(response: Response): QueryClient {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(response)),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Inbox forOwner={false} reviewsReports={false} opensTracking creators={[]} quiet={false} />
    </QueryClientProvider>,
  );
  return client;
}

it('says the queue could not be read when the server fails, with « Réessayer »', async () => {
  renderCard(new Response('{}', { status: 500 }));
  expect(await screen.findByText('Impossible de lire qui t’attend')).toBeTruthy();
  expect(screen.getByText('Ouvre À répondre ou réessaie dans un instant.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy();
});

it('shows nothing when the queue is read and empty', async () => {
  const client = renderCard(
    new Response(JSON.stringify({ items: [], creators: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
  await vi.waitFor(() => {
    expect(client.getQueryState(['dashboard', 'todos-across'])?.status).toBe('success');
  });
  expect(screen.queryByText('Impossible de lire qui t’attend')).toBeNull();
});
