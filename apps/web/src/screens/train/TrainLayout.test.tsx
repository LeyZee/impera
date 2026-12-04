// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppRouter } from '@/router';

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

describe('Entraîner header', () => {
  it('shows Chatting, the post of her channel and the corrections as tabs, and no tab for screens to come (ADR 0024)', async () => {
    const router = createAppRouter(
      { user: owner, onSignOut: () => undefined },
      createMemoryHistory({ initialEntries: ['/entrainer/playground'] }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    // The section above, the open tab as the title (recette visuelle 16/11, T2); the tabs on their own row.
    const title = await screen.findByRole('heading', { level: 1, name: 'Chatting' });
    expect(title.parentElement?.querySelector('.nv-eyebrow')?.textContent).toBe('Entraîner');
    const tabs = screen.getByRole('navigation', { name: 'Entraîner' });
    expect(tabs.closest('.nv-page__tabs')).not.toBeNull();
    expect(tabs.closest('.nv-page__actions')).toBeNull();
    expect(within(tabs).getByRole('link', { name: 'Chatting' })).toBeTruthy();
    expect(within(tabs).getByRole('link', { name: 'Post du canal' })).toBeTruthy();
    expect(within(tabs).getByRole('link', { name: 'Corrections' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Tests' })).toBeNull();
  });

  it('opens a manager the chat alone, without her channel’s posts nor any tab bar (ADR 0092 § 8)', async () => {
    const manager: Me = {
      ...owner,
      id: 'u2',
      role: 'operator',
      team: { role: 'manager', status: 'active' },
      teamScope: 'agency',
    };
    const router = createAppRouter(
      { user: manager, onSignOut: () => undefined },
      createMemoryHistory({ initialEntries: ['/entrainer/playground'] }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Chatting' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Entraîner' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Post du canal' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Corrections' })).toBeNull();
  });

  it('leads a manager who has the corrections’ address to the Playground (ADR 0092 § 8)', async () => {
    const manager: Me = {
      ...owner,
      id: 'u2',
      role: 'operator',
      team: { role: 'manager', status: 'active' },
      teamScope: 'agency',
    };
    const router = createAppRouter(
      { user: manager, onSignOut: () => undefined },
      createMemoryHistory({ initialEntries: ['/entrainer/corrections'] }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Chatting' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/entrainer/playground');
  });
});
