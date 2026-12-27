// @vitest-environment jsdom
import { TeamMemberSchema, type TeamMember } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { meScreens } from './MeNav';
import { ProfileFacts } from './ProfileFacts';

import { LEA_ONLYFANS, NORA_REVEAL, THEO } from '@/test/pay';

const NBSP = /[\u00a0\u202f]/gu;

/** Théo, from Porto-Novo, on Nora, at 10 % since the 1st of October. */
const THEO_HERE: TeamMember = TeamMemberSchema.parse({
  ...THEO,
  timeZone: 'Africa/Porto-Novo',
  commission: { rateBps: 1_000, teamShareBps: null, presetId: null, effectiveFrom: '2026-10-01' },
});

function serve(members: readonly TeamMember[], rates: readonly unknown[] = []): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const url = new URL(input, 'http://localhost');
      if (url.pathname === '/v1/team/members') return Promise.resolve(Response.json({ members }));
      if (url.pathname.endsWith('/commission')) return Promise.resolve(Response.json({ rates }));
      // The creators of his account, whatever his shifts (recette 16/11, CHT-31): Léa is not on his list.
      if (url.pathname === '/v1/creators')
        return Promise.resolve(
          Response.json({
            creators: [NORA_REVEAL, LEA_ONLYFANS].map(({ creatorId, creatorName }) => ({
              id: creatorId,
              displayName: creatorName,
              timezone: 'Europe/Paris',
            })),
          }),
        );
      return Promise.resolve(new Response(null, { status: 404 }));
    }),
  );
}

function renderFacts(member: TeamMember): void {
  const root = createRootRoute({ component: () => <ProfileFacts member={member} /> });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/moi/dossier'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('his profile, at the foot of Moi › Dossier (recette 05/11, CHAT-30; names of 06/12)', () => {
  it('says who he is in the team: his creators, his rate and since when, his country and zone', async () => {
    serve([THEO_HERE]);
    renderFacts(THEO_HERE);
    // His place in the team is its title, his name a line of it.
    expect(await screen.findByRole('heading', { level: 2, name: 'Dans l’équipe' })).toBeDefined();
    const facts = await screen.findByText('Nora Vidal');
    const list = facts.closest('dl');
    if (list === null) throw new Error('No facts');
    const text = list.textContent.replace(NBSP, ' ');
    expect(text).toContain('Chatteur');
    expect(text).not.toContain('Léa');
    expect(text).toContain('10 % · depuis le 1er octobre 2026');
    expect(text).toContain('Bénin');
    expect(text).toContain('Porto-Novo · celui de ton téléphone, repris à chaque ouverture');
    expect(text).toContain('1er septembre 2026');
  });

  it('says the rate set ahead of him, as the owner reads it (PRO2-05)', async () => {
    const inForce = THEO_HERE.commission;
    serve(
      [THEO_HERE],
      [inForce, { rateBps: 2_200, teamShareBps: null, presetId: null, effectiveFrom: '2026-12-01' }],
    );
    renderFacts(THEO_HERE);
    const facts = await screen.findByText('Nora Vidal');
    await vi.waitFor(() => {
      expect(facts.closest('dl')?.textContent.replace(NBSP, ' ')).toContain(
        '10 % · depuis le 1er octobre 2026 · 22 % à partir du 1er décembre 2026',
      );
    });
  });
});

describe('Moi’s tabs, in the names validated on 06/12', () => {
  it('gives a chatter Trophées first, then Mon bilan, Dossier and Compte', () => {
    expect(meScreens({ trophies: true })).toEqual([
      '/moi/trophees',
      '/moi/bilan',
      '/moi/dossier',
      '/moi/compte',
    ]);
  });

  it('gives a manager on leave no « Trophées » tab, which his routes would not open (recette 16/11, CHT-05)', () => {
    expect(meScreens({ trophies: false })).toEqual(['/moi/bilan', '/moi/dossier', '/moi/compte']);
  });

  it('gives a manager Mon bilan, Dossier, Mes factures and Compte', () => {
    expect(meScreens({ manager: true })).toEqual([
      '/moi/bilan',
      '/moi/dossier',
      '/moi/factures',
      '/moi/compte',
    ]);
  });

  it('gives a creator Profil, Liens, Trophées and Compte', () => {
    expect(meScreens({ creator: true })).toEqual([
      '/moi/profil',
      '/moi/liens',
      '/moi/trophees',
      '/moi/compte',
    ]);
  });

  it('gives an account without a team record Compte alone (recette finale 12/12, RF-50)', () => {
    expect(meScreens({ trophies: true, member: false })).toEqual(['/moi/compte']);
  });
});
