// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppRouter } from '@/router';
import '@/test/screens';

/* An invented owner: no real person. */
const owner: Me = {
  id: 'u1',
  email: 'membre@example.test',
  name: 'Nora',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  role: 'owner',
  team: null,
  teamScope: 'owner',
  preferences: { sounds: true },
  viewAs: null,
};

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
  // The Playground stays on its loading state: only the header is under test.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => undefined)),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Lyah header (navigation du 06/12, ex Entraîner)', () => {
  it('shows Aperçu, À relire, the Playground and Coût as tabs, and no tab for screens to come (ADR 0024)', async () => {
    const router = createAppRouter(
      { user: owner, onSignOut: () => undefined },
      createMemoryHistory({ initialEntries: ['/lyah/playground'] }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    // The menu's label as the title, the open tab said by the tabs (Nuit pro, L07-06); the tabs on their own row.
    const title = await screen.findByRole('heading', { level: 1, name: 'Lyah' });
    expect(title.parentElement?.querySelector('.nv-eyebrow')).toBeNull();
    const tabs = screen.getByRole('navigation', { name: 'Lyah' });
    expect(tabs.closest('.nv-page__tabs')).not.toBeNull();
    expect(tabs.closest('.nv-page__actions')).toBeNull();
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Aperçu', 'À relire', 'Playground', 'Coût']);
    expect(screen.queryByRole('link', { name: 'Tests' })).toBeNull();
  });

  it('opens a manager the chat alone, without what she wrote in real nor her cost nor any tab bar (ADR 0092 § 8)', async () => {
    const manager: Me = {
      ...owner,
      id: 'u2',
      role: 'operator',
      team: { role: 'manager', status: 'active' },
      teamScope: 'agency',
    };
    const router = createAppRouter(
      { user: manager, onSignOut: () => undefined },
      createMemoryHistory({ initialEntries: ['/lyah/playground'] }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Lyah' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Lyah' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'À relire' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Coût' })).toBeNull();
  });

  it('leads a manager who has the address of À relire to the Playground (ADR 0092 § 8)', async () => {
    const manager: Me = {
      ...owner,
      id: 'u2',
      role: 'operator',
      team: { role: 'manager', status: 'active' },
      teamScope: 'agency',
    };
    const router = createAppRouter(
      { user: manager, onSignOut: () => undefined },
      createMemoryHistory({ initialEntries: ['/lyah/a-relire'] }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Lyah' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/lyah/playground');
  });
});
