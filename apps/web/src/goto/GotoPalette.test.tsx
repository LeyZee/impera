// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppRouter, type AppRouter } from '../router';
import '@/test/screens';

/* Invented accounts: no real data (ADR 0010). */
const base = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'proprio@example.test',
  name: 'Proprio Démo',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: null,
};
const owner: Me = { ...base, role: 'owner', team: null, teamScope: 'owner' };
const chatter: Me = {
  ...base,
  role: 'operator',
  team: { role: 'chatter', status: 'active' },
  teamScope: 'self',
};

const JULIEN = {
  id: '10000000-0000-4000-8000-000000000001',
  userId: '20000000-0000-4000-8000-000000000001',
  email: 'julien@example.test',
  firstName: 'Julien',
  lastName: 'Démo',
  displayName: 'Julien Démo',
  teamRole: 'chatter',
  status: 'active',
  country: 'FR',
  timeZone: 'Europe/Paris',
  color: null,
  joinedOn: '2026-11-01',
  creatorIds: [],
  commission: null,
  invitationPending: false,
  invitationExpiresAt: null,
};

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === '/v1/team/members') return Promise.resolve(json({ members: [JULIEN] }));
      if (url === '/v1/creators') return Promise.resolve(json({ creators: [] }));
      if (url.startsWith('/v1/fans/goto')) return Promise.resolve(json({ items: [], total: 0 }));
      // Every screen behind stays on its loading state: only the palette is under test.
      return new Promise<Response>(() => undefined);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function renderApp(user: Me, path: string): AppRouter {
  const router = createAppRouter(
    { user, onSignOut: () => undefined },
    createMemoryHistory({ initialEntries: [path] }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe('« Aller à… »', () => {
  it('opens with Ctrl K, finds a member, and Entrée opens his sheet', async () => {
    const router = renderApp(owner, '/');
    await screen.findByText('Chatting');
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = await screen.findByRole('dialog', { name: 'Aller à…' });
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'jul' } });
    expect(await within(dialog).findByRole('option', { name: /Julien Démo\s*Chatteur/u })).toBeTruthy();
    // The owner may see any member's screen: the row is there.
    expect(within(dialog).getByRole('option', { name: /Voir comme Julien Démo/u })).toBeTruthy();
    fireEvent.keyDown(within(dialog).getByRole('combobox'), { key: 'Enter' });
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/equipe/membres');
    });
    expect(router.state.location.search).toEqual({ membre: JULIEN.id });
    expect(screen.queryByRole('dialog', { name: 'Aller à…' })).toBeNull();
  });

  it('asks before « Voir comme », and never says the member will be told', async () => {
    renderApp(owner, '/');
    await screen.findByText('Chatting');
    fireEvent.click(screen.getAllByRole('button', { name: /Aller à…/u })[0] ?? document.body);
    const dialog = await screen.findByRole('dialog', { name: 'Aller à…' });
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'jul' } });
    fireEvent.click(await within(dialog).findByRole('option', { name: /Voir comme Julien Démo/u }));
    const confirm = await screen.findByRole('dialog', { name: 'Voir Impera comme Julien Démo ?' });
    expect(within(confirm).getByText(/Rien ne s’envoie, rien ne s’enregistre/u)).toBeTruthy();
    expect(confirm.textContent).not.toMatch(/Moi/u);
    expect(within(confirm).getByRole('button', { name: 'Voir comme Julien' })).toBeTruthy();
  });

  it('is not offered to a chatter', async () => {
    renderApp(chatter, '/aujourdhui');
    await screen.findByRole('navigation', { name: 'Navigation' });
    expect(screen.queryByRole('button', { name: /Aller à…/u })).toBeNull();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(screen.queryByRole('dialog', { name: 'Aller à…' })).toBeNull();
  });
});
