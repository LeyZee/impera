// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppRouter } from '../router';

import { audienceOf, GUIDES_BESIDE, guidesBeside } from './beside';
import { HELP, type HelpAudience } from './guides';
import '@/test/screens';

const base: Omit<Me, 'role' | 'team' | 'teamScope'> = {
  id: 'u1',
  email: 'membre@example.test',
  name: 'Théo',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: null,
};
const AUDIENCES: readonly HelpAudience[] = ['owner', 'manager', 'chatter', 'creator'];
const PEOPLE: Readonly<Record<HelpAudience, Me>> = {
  owner: { ...base, role: 'owner', team: null, teamScope: 'owner' },
  manager: { ...base, role: 'operator', team: { role: 'manager', status: 'active' }, teamScope: 'agency' },
  chatter: { ...base, role: 'operator', team: { role: 'chatter', status: 'active' }, teamScope: 'self' },
  creator: {
    ...base,
    role: 'creator',
    creatorIds: ['00000000-0000-4000-8000-000000000001'],
    team: null,
    teamScope: 'self',
  },
};

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true })),
  );
  // The screens stay on their loading state: only the shell and the page's header are under test.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => undefined)),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderApp(user: Me, path: string): void {
  const router = createAppRouter(
    { user, onSignOut: () => undefined },
    createMemoryHistory({ initialEntries: [path] }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('the guides beside their screen', () => {
  it('name only screens that exist and guides of the reader’s own book', () => {
    const router = createAppRouter({ user: PEOPLE.owner, onSignOut: () => undefined });
    const paths = new Set(Object.keys(router.routesByPath).map((path) => path.replace(/(.)\/$/u, '$1')));
    for (const [path, byAudience] of Object.entries(GUIDES_BESIDE)) {
      expect(paths.has(path), path).toBe(true);
      for (const audience of AUDIENCES) {
        const ids = byAudience[audience] ?? [];
        for (const id of ids) {
          expect(
            HELP[audience].guides.some((guide) => guide.id === id),
            `${audience} ${id}`,
          ).toBe(true);
        }
      }
    }
  });

  it('give each person the guides of their own book, the address read with or without its last slash', () => {
    expect(guidesBeside('/moi/compte/', 'chatter').map((guide) => guide.id)).toEqual([
      'ton-code-a-deux-facteurs',
    ]);
    expect(guidesBeside('/moi/compte', 'creator')).toEqual([]);
    expect(guidesBeside('/moi/aide', 'chatter')).toEqual([]);
    expect(audienceOf(PEOPLE.manager)).toBe('manager');
  });

  it('wait behind a « ? » of the header, and open under it, each folded (audit du 21/12)', async () => {
    renderApp(PEOPLE.chatter, '/planning');
    await screen.findByRole('heading', { level: 1, name: 'Planning' });
    const help = screen.getByRole('button', { name: 'Pas à pas' });
    expect(help.title).toBe(
      'Pas à pas : Tes dispos · Échanger un shift · Demander un congé · Tes shifts dans ton calendrier',
    );
    expect(document.querySelector('.nv-page__guides')).toBeNull();
    fireEvent.click(help);
    expect(help.getAttribute('aria-expanded')).toBe('true');
    const panel = screen.getByRole('region', { name: 'Pas à pas' });
    const guides = [...panel.querySelectorAll<HTMLDetailsElement>('details.nv-guide')];
    expect(guides.map((guide) => guide.open)).toEqual([false, false, false, false]);
    expect(guides[0]?.style.getPropertyValue('--_c')).toBe('var(--nv-content-5)');
    fireEvent.click(help);
    expect(screen.queryByRole('region', { name: 'Pas à pas' })).toBeNull();
  });

  it('show nothing on a screen without a guide', async () => {
    renderApp(PEOPLE.chatter, '/moi/dossier');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: 'Pas à pas' })).toBeNull();
  });
});
