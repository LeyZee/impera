// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HerProfilePage } from './HerProfilePage';

import { THEO_ME } from '@/test/pay';

// Invented (ADR 0010).
const NORA_ME: Me = {
  ...THEO_ME,
  id: 'creator-user-nora',
  name: 'Nora',
  email: 'nora@example.test',
  role: 'creator',
  team: null,
  teamScope: 'self',
  creatorIds: ['00000000-0000-4000-8000-0000000000aa'],
};
function renderPage(): void {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/moi/profil',
    component: () => <HerProfilePage user={NORA_ME} />,
  });
  const others = ['/moi/liens', '/moi/trophees', '/moi/compte'].map((path) =>
    createRoute({ getParentRoute: () => root, path, component: () => null }),
  );
  const router = createRouter({
    routeTree: root.addChildren([page, ...others]),
    history: createMemoryHistory({ initialEntries: ['/moi/profil'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Moi › Profil, the creator’s (recette visuelle 16/11, CRE-03)', () => {
  it('says who she is in Impera in a few lines, from what her screens already read', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Profil' })).toBeDefined();
    const card = screen.getByRole('heading', { level: 2, name: 'Nora' }).closest('section');
    if (card === null) throw new Error('no card');
    expect(within(card).getByText('nora@example.test')).toBeDefined();
    expect(within(card).getByText('Créatrice')).toBeDefined();
  });

  it('holds her persona under her account, one thing: who she is (names of 06/12)', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Profil' });
    // Her sheet is read from her creators' list, below the card (ex Moi › Persona).
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
    expect(
      vi.mocked(fetch).mock.calls.some(([url]) => typeof url === 'string' && url.includes('/v1/creators')),
    ).toBe(true);
    const tabs = screen.getByRole('navigation', { name: 'Moi' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Profil', 'Liens', 'Trophées', 'Compte']);
  });
});
