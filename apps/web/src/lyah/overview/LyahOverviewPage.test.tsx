// @vitest-environment jsdom
import { LyahOverviewSchema, type LyahOverview } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LyahOverviewPage } from './LyahOverviewPage';

/* Invented creators and figures (CLAUDE.md § 8 bis). */
const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const night = (day: number, salesMinor: number, aiCostMinor: number, capHit = false) => ({
  from: `2026-12-${String(day).padStart(2, '0')}T17:00:00.000Z`,
  salesMinor,
  aiCostMinor,
  capHit,
});
const hours = Array.from({ length: 24 }, (_, i) => ({
  from: new Date(Date.UTC(2026, 11, 6, i)).toISOString(),
  calls: i === 20 ? 4 : 0,
  failed: i === 20 ? 1 : 0,
  fallback: 0,
}));

const VIEW: LyahOverview = LyahOverviewSchema.parse({
  period: 'night',
  summary: {
    readAt: '2026-12-06T22:30:00.000Z',
    window: { from: '2026-12-06T17:00:00.000Z', to: '2026-12-06T22:30:00.000Z' },
    state: 'warn',
    headline: '2 fans attendent une réponse de Lyah depuis plus de 30 minutes.',
    conversations: 6,
    salesMinor: 4_200,
    aiCostMinor: 300,
    salesPerAiEuro: 14,
    pillars: [
      { key: 'responds', available: true, state: 'warn', value: 2 },
      { key: 'pleases', available: false },
      { key: 'sells', available: true, state: 'ok', value: 4_200 },
      { key: 'profitable', available: true, state: 'ok', value: 14 },
      { key: 'safe', available: false },
    ],
  },
  nights: [night(5, 1_000, 200), night(6, 4_200, 300, true)],
  handoffs: [
    { cause: 'meeting', count: 3 },
    { cause: 'budget', count: 1 },
  ],
  creators: [
    {
      creatorId: id(1),
      name: 'Nora',
      conversations: 4,
      salesMinor: 4_000,
      aiCostMinor: 200,
      salesPerAiEuro: 20,
      fansWaiting: 2,
    },
    {
      creatorId: id(2),
      name: 'Lina',
      conversations: 2,
      salesMinor: 200,
      aiCostMinor: 100,
      salesPerAiEuro: 2,
      fansWaiting: 0,
    },
  ],
  team: { ai: { conversations: 6, salesMinor: 4_200 }, human: { conversations: 2, salesMinor: 1_000 } },
  health: hours,
  responders: { lyah: 3, lyah_proposes: 1, chatter: 1, nobody: 2 },
});

let asked: string[];
/** The creators' cards (`GET /v1/dashboard/creators`): what Lyah does for each; none by default. */
let cards: unknown[];
/** Her cuts by code (`GET /v1/lyah/cuts`, ADR 0193 § 2); none by default. */
let byCode: unknown[];

beforeEach(() => {
  asked = [];
  cards = [];
  byCode = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
      if (input === '/v1/dashboard/creators') return json({ creators: cards });
      if (input === '/v1/creators') return json({ creators: [] });
      if (input.startsWith('/v1/lyah/cuts'))
        return json({
          from: '2026-12-01T17:00:00.000Z',
          to: '2026-12-02T05:00:00.000Z',
          cuts: [],
          truncated: false,
          byCode,
        });
      asked.push(input);
      return json(VIEW);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderPage(): void {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: LyahOverviewPage });
  const suivi = createRoute({ getParentRoute: () => root, path: '/suivi' });
  const relire = createRoute({ getParentRoute: () => root, path: '/lyah/a-relire' });
  const router = createRouter({
    routeTree: root.addChildren([page, suivi, relire]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const plain = (text: string | null): string => (text ?? '').replace(/[\u00a0\u202f]/gu, ' ');

describe('Lyah › Aperçu (« ok maquette moniteur », 06/12)', () => {
  it('leads with her verdict, and who answers the fans now, nobody linked to what waits', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: '2 fans attendent une réponse de Lyah depuis plus de 30 minutes.',
      }),
    ).toBeTruthy();
    expect(asked).toEqual(['/v1/lyah/overview?period=night']);
    const who = screen.getByLabelText('Qui répond maintenant aux fans de la période');
    expect(
      within(who)
        .getAllByRole('listitem')
        .map((item) => plain(item.textContent)),
    ).toEqual(['Lyah3 fans', 'Lyah propose1 fan', 'Un chatteur1 fan', 'Personne2 fans']);
    expect(within(who).getByRole('link', { name: 'Voir qui attend' }).getAttribute('href')).toBe('/suivi');
  });

  it('shows her five lights, the ones not read yet in grey', async () => {
    renderPage();
    const lights = await screen.findByRole('list', { name: 'Ses cinq voyants' });
    const items = within(lights).getAllByRole('listitem');
    expect(items.map((item) => item.getAttribute('data-read'))).toEqual(['yes', 'no', 'yes', 'yes', 'no']);
    expect(plain(items[1]?.textContent ?? '')).toBe('Plaîtpas encore mesuré');
  });

  it('draws one column per night, the cap named in its reading', async () => {
    renderPage();
    const chart = await screen.findByRole('group', { name: /Ventes de Lyah et coût de l’IA sur 2 nuits/u });
    const columns = within(chart).getAllByRole('button');
    expect(columns).toHaveLength(2);
    expect(plain(columns[1]?.getAttribute('aria-label') ?? '')).toMatch(
      /42 € vendus, 3 € d’IA, plafond atteint$/u,
    );
    expect(screen.getByText('plafond atteint')).toBeTruthy();
  });

  it('never writes « 0 € » twice on the axis of empty nights (Design, 12/12)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ ...VIEW, nights: [night(5, 0, 0), night(6, 0, 0)] }), {
            status: 200,
          }),
        ),
      ),
    );
    renderPage();
    const chart = await screen.findByRole('group', { name: /Ventes de Lyah et coût de l’IA sur 2 nuits/u });
    const axis = [...(chart.closest('.lyo-card')?.querySelectorAll('.nv-cols__grid i') ?? [])].map((tick) =>
      plain(tick.textContent),
    );
    expect(axis).toEqual(['0 €', '1 €', '2 €', '3 €', '4 €']);
  });

  it('says why she handed over, her against the chatters, and each creator', async () => {
    renderPage();
    expect(await screen.findByText('Demande de rencontre')).toBeTruthy();
    expect(screen.getByText('Plafond IA atteint')).toBeTruthy();
    const creators = screen.getByRole('region', { name: 'Par créatrice' });
    expect(within(creators).getByText('2 fans attendent Lyah')).toBeTruthy();
    expect(within(creators).getByText('personne n’attend Lyah')).toBeTruthy();
    const team = screen.getByRole('region', { name: 'Lyah face aux chatteurs' });
    expect(plain(team.textContent)).toContain('Chatteurs 10 €');
  });

  it('never says green that nobody waits for her while she runs for no creator (recette finale 12/12, RF-10)', async () => {
    const card = (n: number) => ({
      creatorId: id(n),
      mode: 'copilot',
      agentStatus: 'no_scripts',
      sales: null,
      onShift: null,
      requests: null,
    });
    cards = [card(1), card(2)];
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Lyah en attente de scripts' })).toBeTruthy();
    const lights = screen.getByRole('list', { name: 'Ses cinq voyants' });
    const responds = within(lights).getAllByRole('listitem')[0];
    expect(plain(responds?.textContent ?? '')).toBe('Répondne répond à personne');
    expect(responds?.querySelector('.nv-dot')?.className).toContain('nv-tone--warn');
    const creators = screen.getByRole('region', { name: 'Par créatrice' });
    expect(within(creators).queryByText('personne n’attend Lyah')).toBeNull();
    expect(within(creators).getAllByText('En attente de scripts')).toHaveLength(2);
  });

  // ADR 0193 § 2: the code's cuts counted by guard, a code said once whatever its kind, the dumb share where judged.
  it('counts her cuts by guard, the most cut first, with the owner’s verdicts', async () => {
    byCode = [
      { kind: 'retry', code: 'ai_disclosure', cuts: 2, dumb: 0, right: 0 },
      { kind: 'handoff', code: 'minor', cuts: 3, dumb: 1, right: 1 },
      { kind: 'care', code: 'self_harm', cuts: 1, dumb: 0, right: 0 },
      { kind: 'handoff', code: 'self_harm', cuts: 1, dumb: 1, right: 0 },
    ];
    renderPage();
    const card = await screen.findByRole('region', { name: 'Ses coupures, par garde' });
    await within(card).findByText('Mineur possible');
    const items = within(card)
      .getAllByRole('listitem')
      .map((item) => plain(item.textContent));
    // At equal counts, the guard judged dumber first.
    expect(items).toEqual([
      'Mineur possible1 bête sur 2 jugées3',
      'Détresse1 bête sur 1 jugée2',
      'Un aveu d’IA2',
    ]);
    expect(within(card).getByRole('link', { name: 'Juger dans À relire' }).getAttribute('href')).toBe(
      '/lyah/a-relire',
    );
  });

  it('asks the server again for another period', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('radio', { name: '7 nuits' }));
    expect(asked).toContain('/v1/lyah/overview?period=week');
  });
});
