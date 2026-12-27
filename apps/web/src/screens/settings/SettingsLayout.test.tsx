// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppRouter } from '@/router';
import '@/test/screens';

/* Invented members: no real person. */
const base = {
  id: 'u1',
  email: 'membre@example.test',
  name: 'Nora',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: null,
};
const owner: Me = { ...base, role: 'owner', team: null, teamScope: 'owner' };

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  // A computer's width: the list beside the section open.
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
  // The pages stay on their loading state: only the tabs are under test.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => undefined)),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A phone's width: every section in one list, Réglages' screen. */
const onPhone = (): void => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
};

async function settingsTabs(user: Me, at = '/reglages/modeles-ia'): Promise<string[]> {
  const router = createAppRouter(
    { user, onSignOut: () => undefined },
    createMemoryHistory({ initialEntries: [at] }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const nav = await screen.findByRole('navigation', { name: 'Réglages' });
  return within(nav)
    .getAllByRole('link')
    .map((link) => link.querySelector('.rgl-list__label')?.textContent ?? '');
}

describe('Réglages’ list', () => {
  it('gives Bots Telegram to the owner, whom the server serves it to', async () => {
    onPhone();
    expect(await settingsTabs(owner)).toContain('Bots Telegram');
  });

  it('opens the list on the platforms (the sales feeds, CRM-01), then the Telegram bots', async () => {
    onPhone();
    const tabs = await settingsTabs(owner);
    expect(tabs.slice(0, 2)).toEqual(['Plateformes', 'Bots Telegram']);
  });

  it('keeps Apparence and « Se déconnecter » out of the tabs: both live in the account menu (NAV-03)', async () => {
    onPhone();
    const tabs = await settingsTabs(owner);
    expect(tabs).not.toContain('Apparence');
    expect(screen.queryByRole('button', { name: 'Se déconnecter' })).toBeNull();
  });

  it('gives no tab to Appareils nor Mode de Lyah while their screens only say « à venir »', async () => {
    onPhone();
    const tabs = await settingsTabs(owner);
    expect(tabs).not.toContain('Appareils');
    expect(tabs).not.toContain('Mode de Lyah');
  });
});

describe('Réglages as a list (recette visuelle 16/11, GES-04)', () => {
  it('groups its sections in titled groups: Connexions, IA, Argent, Protection (ADR 0134 § 6, names of 06/12)', async () => {
    onPhone();
    const lines = await settingsTabs(owner);
    expect(lines).toEqual([
      'Plateformes',
      'Bots Telegram',
      'Modèles et budget',
      'Assistants connectés',
      'Règles de paie',
      'Facturation',
      'Qui prévenir',
      'Sauvegardes',
      'Sécurité',
    ]);
    const nav = screen.getByRole('navigation', { name: 'Réglages' });
    expect([...nav.querySelectorAll('.rgl-list__group')].map((title) => title.textContent)).toEqual([
      'Connexions',
      'IA',
      'Argent',
      'Protection',
    ]);
  });

  it('keeps the same list on a computer, beside the section on screen: one level, no tabs', async () => {
    expect(await settingsTabs(owner, '/reglages/regles-de-paie')).toHaveLength(9);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Réglages');
    const list = screen.getByRole('navigation', { name: 'Réglages' });
    expect(within(list).getByRole('link', { current: 'page' }).getAttribute('href')).toBe(
      '/reglages/regles-de-paie',
    );
    expect(document.querySelector('.nv-page__tabs')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Règles de paie' })).toBeDefined();
  });

  it('opens a section alone on a phone, its name in title and the way back above it', async () => {
    onPhone();
    await settingsTabs(owner, '/reglages/regles-de-paie');
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Règles de paie');
    const back = document.querySelector('.nv-eyebrow > a');
    expect(back?.textContent).toBe('Réglages');
    expect(back?.getAttribute('href')).toBe('/reglages');
    expect(document.querySelector('.nv-page__tabs')).toBeNull();
  });

  it('is the screen of Réglages on a phone: the list alone, with no section open', async () => {
    onPhone();
    const lines = await settingsTabs(owner, '/reglages');
    expect(lines).toHaveLength(9);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Réglages');
    expect(document.querySelector('.nv-eyebrow a')).toBeNull();
    expect(document.querySelector('.rgl-body')?.hasAttribute('data-open')).toBe(false);
  });

  it('opens on its first section on a computer', async () => {
    const router = createAppRouter(
      { user: owner, onSignOut: () => undefined },
      createMemoryHistory({ initialEntries: ['/reglages'] }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/reglages/ventes');
    });
  });
});

describe('Pages without a screen (recette 05/11, PRO-25)', () => {
  it.each([
    ['/entrainer/tests', '/lyah/playground'],
    ['/reglages/appareils', '/reglages/ventes'],
    ['/reglages/mode', '/reglages/ventes'],
  ])('sends %s to %s instead of an « à venir » page', async (address, home) => {
    const router = createAppRouter(
      { user: owner, onSignOut: () => undefined },
      createMemoryHistory({ initialEntries: [address] }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe(home);
    });
  });
});

describe('Réglages › Plateformes, the creators found and not imported yet (CRM-07 b2, ADR 0069 § 5)', () => {
  const answer = (body: unknown, status = 200): Promise<Response> =>
    Promise.resolve(
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
    );
  const serveNewModels = (reply: () => Promise<Response>): void => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input.endsWith('/v1/settings/sales-feeds/new-models')
          ? reply()
          : new Promise<Response>(() => undefined),
      ),
    );
  };

  it('says them under Plateformes, in amber, from any section', async () => {
    serveNewModels(() => answer({ total: 3, byPlatform: [{ platform: 'reveal', count: 3 }] }));
    await settingsTabs(owner);
    const line = await screen.findByRole('link', {
      name: 'Plateformes, 3 nouvelles créatrices sur Reveal',
    });
    expect(within(line).getByText('3 nouvelles créatrices sur Reveal').getAttribute('data-tone')).toBe(
      'warn',
    );
  });

  it('says what the section holds when none waits or the count cannot be read', async () => {
    onPhone();
    for (const reply of [
      () => answer({ total: 0, byPlatform: [] }),
      () => answer({ error: { code: 'internal', message: 'Erreur' } }, 500),
    ]) {
      serveNewModels(reply);
      await settingsTabs(owner);
      expect(screen.getByRole('link', { name: 'Plateformes, Les ventes, les comptes' })).toBeDefined();
      cleanup();
    }
  });
});
