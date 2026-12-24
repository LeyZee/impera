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
    sales: 3,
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
  tonight: [
    { from: '2026-12-06T17:00:00.000Z', salesMinor: 0 },
    { from: '2026-12-06T18:00:00.000Z', salesMinor: 4_200 },
  ],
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
/** What the server answers for the period. */
let view: LyahOverview;
/** The creators' cards (`GET /v1/dashboard/creators`): what Lyah does for each; none by default. */
let cards: unknown[];
/** Her cuts one by one, judged or not; none by default. */
let cuts: unknown[];
const cut = (n: number, creator: number, verdict: 'right' | null) => ({
  kind: 'handoff',
  id: id(100 + n),
  creatorId: id(creator),
  conversationId: null,
  fanId: null,
  at: new Date(Date.now() - n * 3_600_000).toISOString(),
  codes: ['meeting'],
  fanText: null,
  verdict,
});
/** Her cuts by code (`GET /v1/lyah/cuts`, ADR 0193 § 2); none by default. */
let byCode: unknown[];
/** The cuts themselves, of the same read. */
let cuts: unknown[];

beforeEach(() => {
  asked = [];
  view = VIEW;
  cards = [];
  byCode = [];
  cuts = [];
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
          cuts,
          truncated: false,
          byCode,
        });
      asked.push(input);
      return json(view);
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
  const creatrices = createRoute({ getParentRoute: () => root, path: '/creatrices' });
  const relire = createRoute({ getParentRoute: () => root, path: '/lyah/a-relire' });
  const router = createRouter({
    routeTree: root.addChildren([page, suivi, creatrices, relire]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const plain = (text: string | null): string => (text ?? '').replace(/[\u00a0\u202f]/gu, ' ');

/** Opens a line of « Pour creuser » and gives it back. */
async function open(title: string): Promise<HTMLElement> {
  const word = await screen.findByText(title);
  const fold = word.closest('details');
  if (fold === null) throw new Error(`${title}: no fold`);
  fold.open = true;
  fireEvent(fold, new Event('toggle'));
  return fold;
}
const card = (n: number, agentStatus: string) => ({
  creatorId: id(n),
  mode: 'copilot',
  agentStatus,
  sales: null,
  onShift: null,
  requests: null,
});

describe('Lyah › Aperçu (« ok maquette », 22/12)', () => {
  it('leads with what she sold over seven nights, what it cost and what is left', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Ce qu’elle a vendu cette nuit' })).toBeTruthy();
    expect(asked).toEqual(['/v1/lyah/overview?period=week']);
    expect(screen.getByText('3 € d’IA').parentElement?.textContent).not.toMatch(/gagnés|remboursés/u);
    expect(screen.getByText('6 conversations')).toBeTruthy();
    expect(screen.getByRole('img', { name: /^Ventes de Lyah cumulées, cette nuit : 42/u })).toBeTruthy();
  });

  it('says nothing is missing while she runs, and asks for her cuts to be judged', async () => {
    cuts = [cut(1, 1, null), cut(2, 2, null), cut(3, 1, 'right')];
    renderPage();
    expect(await screen.findByText('Juge 2 de ses coupures')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Juger' }).getAttribute('href')).toContain(
      '/lyah/a-relire?creatrice=',
    );
    cleanup();
    cuts = [];
    renderPage();
    expect(await screen.findByText('Elle a tout ce qu’il lui faut')).toBeTruthy();
  });

  it('says who answers the fans now, nobody linked to what waits', async () => {
    renderPage();
    const who = await screen.findByRole('region', { name: 'Qui répond maintenant' });
    expect(
      within(who)
        .getAllByRole('listitem')
        .map((line) => plain(line.textContent)),
    ).toEqual(['Lyah seule343 %', 'Lyah propose114 %', 'Un chatteur114 %', 'Personne229 %']);
    expect(within(who).getByText('7')).toBeTruthy();
    // In ink: red is for an urgency, and nothing here says that one is.
    expect(within(who).getByText('2 fans sans personne').tagName).toBe('STRONG');
    expect(within(who).getByRole('link', { name: 'Ouvrir Messages' }).getAttribute('href')).toBe('/suivi');
  });

  it('shows her five lights, the ones not read yet in grey', async () => {
    renderPage();
    const lights = await screen.findByRole('list', { name: 'Comment elle va' });
    const items = within(lights).getAllByRole('listitem');
    expect(items.map((item) => item.getAttribute('data-read'))).toEqual(['yes', 'no', 'yes', 'yes', 'no']);
    expect(plain(items[1]?.textContent ?? '')).toBe('Plaîtpas encore mesuré');
  });

  it('draws one column per night, the cap named in its reading', async () => {
    view = { ...VIEW, period: 'week' };
    renderPage();
    await open('Nuit par nuit');
    const chart = await screen.findByRole('group', { name: /Ventes de Lyah et coût de l’IA sur 2 nuits/u });
    const columns = within(chart).getAllByRole('button');
    expect(columns).toHaveLength(2);
    expect(plain(columns[1]?.getAttribute('aria-label') ?? '')).toMatch(
      /42 € vendus, 3 € d’IA, plafond atteint$/u,
    );
    expect(screen.getByText('plafond atteint')).toBeTruthy();
  });

  it('never writes « 0 € » twice on the axis of nights that sold a few cents (Design, 12/12)', async () => {
    view = { ...VIEW, period: 'week', nights: [night(5, 10, 0), night(6, 0, 0)] };
    renderPage();
    const fold = await open('Nuit par nuit');
    await screen.findByRole('group', { name: /Ventes de Lyah et coût de l’IA sur 2 nuits/u });
    const axis = [...fold.querySelectorAll('.nv-cols__grid i')].map((tick) => plain(tick.textContent));
    expect(axis).toEqual(['0 €', '1 €', '2 €', '3 €', '4 €']);
  });

  it('names no best night of a single one, and counts her sales (Design, 22/12)', async () => {
    renderPage();
    expect(await screen.findByText('Par créatrice')).toBeTruthy();
    expect(screen.queryByText('Nuit par nuit')).toBeNull();
    expect(screen.getByText('3 ventes')).toBeTruthy();
  });

  it('says why she handed over, her against the chatters, and each creator', async () => {
    renderPage();
    expect(await screen.findByText('Demande de rencontre')).toBeTruthy();
    expect(screen.getByText('Plafond IA atteint')).toBeTruthy();
    const creators = await open('Par créatrice');
    expect(await within(creators).findByText('2 fans attendent Lyah')).toBeTruthy();
    expect(within(creators).getByText('personne n’attend Lyah')).toBeTruthy();
    const team = await open('Face aux chatteurs');
    await within(team).findByText('Conversations');
    expect(plain(team.textContent)).toContain('Chatteurs 10 €');
  });

  it('never says green that nobody waits for her while she runs for no creator (recette finale 12/12, RF-10)', async () => {
    cards = [card(1, 'no_scripts'), card(2, 'no_scripts')];
    renderPage();
    expect(await screen.findByText('Il lui manque deux choses pour prendre la nuit')).toBeTruthy();
    // Both stay in sight while she stands still: neither « ne presse pas ».
    expect(screen.queryByText(/rien ne presse/u)).toBeNull();
    const lights = screen.getByRole('list', { name: 'Comment elle va' });
    const responds = within(lights).getAllByRole('listitem')[0];
    expect(plain(responds?.textContent ?? '')).toBe('Répondne répond à personne');
    expect(responds?.querySelector('.nv-dot')?.className).toContain('nv-tone--warn');
    // The ring tells the same: the conversations left to her have nobody.
    const who = screen.getByRole('region', { name: 'Qui répond maintenant' });
    expect(
      within(who)
        .getAllByRole('listitem')
        .map((line) => plain(line.textContent)),
    ).toEqual(['Un chatteur114 %', 'Personne686 %']);
    const creators = await open('Par créatrice');
    expect(await within(creators).findAllByText('En attente de scripts')).toHaveLength(2);
    expect(within(creators).queryByText('personne n’attend Lyah')).toBeNull();
  });

  it('before her first night, shows her name and what she lacks, never a row of zeros', async () => {
    cards = [card(1, 'no_scripts'), card(2, 'no_persona')];
    view = { ...VIEW, nights: [night(5, 0, 0), night(6, 0, 0)] };
    renderPage();
    const sign = await screen.findByRole('region', { name: 'Lyah' });
    const gestures = within(sign).getAllByRole('link');
    expect(gestures.map((link) => link.textContent)).toEqual(['Donner', 'Active la persona de Créatrice']);
    expect(gestures.map((link) => link.classList.contains('nv-btn--neon'))).toEqual([true, false]);
    expect(screen.getByRole('region', { name: 'Qui répond maintenant' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Comment elle va' })).toBeNull();
    expect(screen.queryByText('Pour creuser')).toBeNull();
  });

  // ADR 0193 § 2: the code's cuts counted by guard, a code said once whatever its kind, the dumb share where judged.
  it('counts her cuts by guard, the most cut first, with the owner’s verdicts', async () => {
    byCode = [
      { kind: 'retry', code: 'ai_disclosure', cuts: 2, dumb: 0, right: 0 },
      { kind: 'handoff', code: 'minor', cuts: 3, dumb: 1, right: 1 },
      { kind: 'care', code: 'self_harm', cuts: 1, dumb: 0, right: 0 },
      { kind: 'handoff', code: 'self_harm', cuts: 1, dumb: 1, right: 0 },
    ];
    // Five cuts for seven counts: one cut may carry several codes, and is said once in the total.
    cuts = [1, 2, 3, 4, 5].map((n) => ({
      kind: 'handoff',
      id: `0199f2a0-0000-7000-8000-00000000000${String(n)}`,
      creatorId: '0199f2a0-0000-7000-8000-0000000000aa',
      conversationId: null,
      fanId: null,
      at: '2026-12-01T20:00:00.000Z',
      codes: ['minor', 'self_harm'],
      fanText: null,
      verdict: null,
    }));
    renderPage();
    const fold = await open('Ses coupures');
    expect(within(fold).getByText('5 coupures sur la période')).toBeTruthy();
    await within(fold).findByText('Mineur possible');
    const items = within(fold)
      .getAllByRole('listitem')
      .map((item) => plain(item.textContent));
    // At equal counts, the guard judged dumber first.
    expect(items).toEqual([
      'Mineur possible1 bête sur 2 jugées3',
      'Détresse1 bête sur 1 jugée2',
      'Un aveu d’IA2',
    ]);
    expect(within(fold).getByRole('link', { name: 'Juger dans À relire' }).getAttribute('href')).toBe(
      '/lyah/a-relire',
    );
  });

  it('asks the server again for another period', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('radio', { name: '30 nuits' }));
    expect(asked).toContain('/v1/lyah/overview?period=month');
  });
});
