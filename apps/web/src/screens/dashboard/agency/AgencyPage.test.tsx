// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AgencyPage } from './AgencyPage';
import { AGENCY_WEEK, LINA } from './fixture';
import { STEERING } from './steering-fixture';

import { apiDashboard, CREATOR, serveDashboard } from '@/test/fakes';
import { OWNER } from '@/test/pay';

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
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
  localStorage.clear();
  vi.unstubAllGlobals();
});

/** The agency's figures on their route, the agent's Dashboard on its own. */
const NO_TODOS = { items: [], creators: [] };

function serve(
  creators: readonly (typeof CREATOR)[] = [CREATOR],
  answers: {
    steering?: { status: number; body: unknown };
    todos?: unknown;
    agency?: unknown;
    burned?: { status: number; body: unknown };
    lyah?: { status: number; body: unknown };
    onDuty?: unknown;
  } = {},
): void {
  serveDashboard((url) => {
    if (url.pathname === '/v1/dashboard/agency') return { status: 200, body: answers.agency ?? AGENCY_WEEK };
    if (url.pathname === '/v1/dashboard/agency/burned-fans')
      return answers.burned ?? { status: 200, body: { from: '2026-12-01', to: '2026-12-07', creators: [] } };
    if (url.pathname === '/v1/dashboard/agency/steering')
      return answers.steering ?? { status: 200, body: STEERING };
    if (url.pathname === '/v1/dashboard/todos') return { status: 200, body: answers.todos ?? NO_TODOS };
    if (url.pathname === '/v1/dashboard/lyah') return answers.lyah ?? { status: 403, body: {} };
    if (url.pathname === '/v1/scheduling/on-duty')
      return { status: 200, body: { onDuty: answers.onDuty ?? [] } };
    return { status: 200, body: apiDashboard() };
  }, creators);
}

const agencyPage = (): ReactNode => (
  <AgencyPage
    opensTracking
    selection={{ unit: 'week' }}
    onSelection={() => undefined}
    onCreator={() => undefined}
    forOwner
    reviewsReports={false}
    canAddCreator
  />
);

function show(page: () => ReactNode): void {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: page }),
      ...[
        '/creatrices',
        '/reglages/ventes',
        '/reglages/telegram',
        '/reglages/sauvegardes',
        '/reglages/modeles-ia',
        '/suivi',
        '/aide/reveal',
        '/lyah',
        '/equipe/planning',
      ].map((path) => createRoute({ getParentRoute: () => root, path })),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    // The account reading, as the app's root gives it: « À toi » names its tabs from it.
    context: { user: OWNER },
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

/** Opens a tile of « Pour creuser » by its title: its body mounts then, under the tiles. */
async function dig(title: string): Promise<HTMLElement> {
  const tile = await screen.findByRole('button', { name: new RegExp(`^${title}`, 'u') });
  fireEvent.click(tile);
  const body = document.getElementById(tile.getAttribute('aria-controls') ?? '');
  if (body === null) throw new Error(title);
  return body;
}

/** The month's light, the figure and its curve. */
const HERO = 'Le chiffre d’affaires de la période';

/** An invented night: no real figure (ADR 0010). */
const NIGHT = {
  readAt: '2026-12-06T22:00:00+01:00',
  window: { from: '2026-12-06T18:00:00+01:00', to: '2026-12-06T22:00:00+01:00' },
  state: 'warn',
  headline: 'Lyah tient la nuit, deux fans attendent.',
  conversations: 12,
  salesMinor: 4500,
  sales: 3,
  aiCostMinor: 150,
  salesPerAiEuro: 30,
  pillars: [
    { key: 'responds', available: true, state: 'warn', value: 2 },
    { key: 'pleases', available: false },
    { key: 'sells', available: true, state: 'ok', value: 4500 },
    { key: 'profitable', available: true, state: 'ok', value: 30 },
    { key: 'safe', available: false },
  ],
};

describe('« Lyah aujourd’hui » on the owner’s Dashboard (Charles, 06/12)', () => {
  it('says her night in one band, her name as its title, a link to Lyah', async () => {
    serve([CREATOR], { lyah: { status: 200, body: NIGHT } });
    show(agencyPage);
    const band = await screen.findByRole('region', { name: 'Lyah' });
    expect(within(band).getByText('Tient la nuit, deux fans attendent.')).toBeDefined();
    expect(within(band).getByText(/^12 conversations, 45 € de ventes, 1,50 € d’IA/u)).toBeDefined();
    expect(within(band).getByRole('link', { name: 'Ouvrir Lyah' }).getAttribute('href')).toBe('/lyah');
    // Never her mascot beside the canal's light (Design, 21/12).
    expect(document.querySelector('.lyah-mascot')).toBeNull();
  });

  it('says « Équipe » in one line: who is on post, the way to the planning', async () => {
    serve([CREATOR], {
      onDuty: [
        {
          creatorId: CREATOR.id,
          platformAccountId: '60000000-0000-4000-8000-000000000001',
          member: { id: '10000000-0000-4000-8000-000000000001', displayName: 'Julien Démo', color: null },
          shiftId: '70000000-0000-4000-8000-000000000001',
          startsAt: '2026-12-06T18:00:00.000Z',
          endsAt: '2026-12-07T00:00:00.000Z',
          checkedInAt: '2026-12-06T18:02:00.000Z',
        },
      ],
    });
    show(agencyPage);
    const now = await screen.findByRole('region', { name: 'L’agence maintenant' });
    const team = within(now).getByRole('link', { name: /Équipe/u });
    expect(within(team).getByText('1 en poste : Julien Démo')).toBeDefined();
    expect(team.getAttribute('href')).toBe('/equipe/planning');
  });

  it('shows nothing when the night cannot be read', async () => {
    serve([CREATOR]);
    show(agencyPage);
    await screen.findByRole('region', { name: HERO });
    expect(screen.queryByRole('region', { name: 'Lyah' })).toBeNull();
  });
});

describe('the agency’s Dashboard (ADR 0078)', () => {
  it('opens on the agency’s figures, the choice of a creator left to the menu’s selector (ADR 0134 § 3)', async () => {
    serve();
    show(() => (
      <AgencyPage
        opensTracking
        selection={{ unit: 'week' }}
        onSelection={() => undefined}
        onCreator={() => undefined}
        forOwner
        reviewsReports={false}
        canAddCreator
      />
    ));
    expect(await screen.findByRole('region', { name: HERO })).toBeTruthy();
    // The menu's word titles the page; the answer is the figure, in ink, and its change beside it (22/12).
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Dashboard');
    expect(within(screen.getByRole('region', { name: HERO })).getByText('en hausse de')).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: HERO })).getByText(/^sur la semaine passée/u),
    ).toBeTruthy();
    // No chips of its own any more: one selector, in the menu.
    expect(screen.queryByRole('radio', { name: /Toute l’agence/u })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Ce que montre le Dashboard' })).toBeNull();
  });

  it('says the AI budget of the day on its door, to the models (ADM-26)', async () => {
    serve();
    show(() => (
      <AgencyPage
        opensTracking
        selection={{ unit: 'week' }}
        onSelection={() => undefined}
        onCreator={() => undefined}
        forOwner
        reviewsReports={false}
        canAddCreator
      />
    ));
    const budget = await screen.findByRole('link', { name: /Budget IA du jour/u });
    expect(budget.textContent).toMatch(/ sur .*€/u);
    expect(budget.getAttribute('href')).toBe('/reglages/modeles-ia');
  });

  it('asks for a first creator before any, never empty charts (DASH-13)', async () => {
    serve([]);
    show(() => (
      <AgencyPage
        opensTracking
        selection={{ unit: 'week' }}
        onSelection={() => undefined}
        onCreator={() => undefined}
        forOwner
        reviewsReports={false}
        canAddCreator
      />
    ));
    expect(await screen.findByRole('link', { name: 'Ajouter une créatrice' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: HERO })).toBeNull();
  });

  it('puts the figures before what the agency runs, the AI budget last (PIL-04)', async () => {
    serve();
    show(() => (
      <AgencyPage
        opensTracking
        selection={{ unit: 'week' }}
        onSelection={() => undefined}
        onCreator={() => undefined}
        forOwner
        reviewsReports={false}
        canAddCreator
      />
    ));
    const budget = await screen.findByRole('link', { name: /Budget IA du jour/u });
    const figures = await screen.findByRole('region', { name: HERO });
    expect(figures.compareDocumentPosition(budget) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says the money first, then the rest on tiles that already answer (« ok maquette », 23/12)', async () => {
    serve();
    show(agencyPage);
    const money = await screen.findByRole('region', { name: HERO });
    const folds = await screen.findByRole('heading', { name: /Pour creuser/u });
    expect(money.compareDocumentPosition(folds) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Today read in the steering, not a second objective of the day.
    expect(screen.queryByRole('heading', { name: /Objectif du jour/u })).toBeNull();
    expect((await within(money).findByText('aujourd’hui')).textContent).toMatch(/€ aujourd’hui$/u);
    // Each tile answers without opening; its body mounts on demand.
    expect(document.querySelector('.stg-traffic')).toBeNull();
    const traffic = await dig('Du trafic à l’argent');
    const path = traffic.querySelector('.stg-traffic');
    expect(Array.from(path?.querySelectorAll('.nv-funnel__name') ?? [], (name) => name.textContent)).toEqual([
      'Nouveaux abonnés',
      'Ont écrit',
      '1er achat',
      'Payeurs réguliers',
    ]);
    // Five fans make 51 %: fairly concentrated; never a ten that would say 100 %.
    await dig('Gros fans');
    expect(
      screen.getByRole('heading', { name: '51 % du chiffre vient de cinq fans : assez concentré.' }),
    ).toBeTruthy();
    expect(screen.getByText('14 fans')).toBeTruthy();
    expect(screen.queryByText(/Les 10 fans/u)).toBeNull();
  });

  it('leaves out a card with nothing to say, without a line about it (Design, 22/12)', async () => {
    serve();
    show(agencyPage);
    await screen.findByText('Pour creuser');
    expect(screen.queryByText(/fans brûlés/iu)).toBeNull();
    expect(screen.queryByText(/Se montreront/u)).toBeNull();
  });

  it('draws no « Pour creuser » when no analysis has an answer yet', async () => {
    const { current } = AGENCY_WEEK.totals;
    const nothing = { ...current, sales: 0, revenueMinor: 0, netMinor: 0, refunds: 0 };
    serve([CREATOR], {
      steering: { status: 500, body: { error: 'internal' } },
      agency: {
        ...AGENCY_WEEK,
        totals: { ...AGENCY_WEEK.totals, current: nothing },
        sellers: [],
        refundsArrived: [],
        subscribers: null,
      },
    });
    show(agencyPage);
    await vi.waitFor(() => {
      expect(document.querySelector('.ovw-row__figures')).not.toBeNull();
    });
    expect(screen.queryByText('Pour creuser')).toBeNull();
  });

  it('never says « règle à saisir » when the fans brûlés could not be read (Design, #1176)', async () => {
    serve([CREATOR], { burned: { status: 500, body: { error: 'internal' } } });
    show(agencyPage);
    await screen.findByText('Pour creuser');
    // Past its one retry: the read has failed for good.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(screen.queryByText(/règle à saisir/u)).toBeNull();
  });

  it('says no pace without an objective, and offers to set the month’s on the money itself (audit 27/11)', async () => {
    serveDashboard(
      (url) => {
        if (url.pathname === '/v1/dashboard/agency')
          return {
            status: 200,
            body: {
              ...AGENCY_WEEK,
              span: { ...AGENCY_WEEK.span, unit: 'month' },
              objectives: {
                month: '2026-11-01',
                daysGone: 6,
                days: 30,
                creators: [],
                objectiveMinor: null,
                revenueMinor: 184_600,
                projectedMinor: null,
              },
            },
          };
        if (url.pathname === '/v1/dashboard/agency/steering') return { status: 200, body: STEERING };
        if (url.pathname === '/v1/dashboard/todos') return { status: 200, body: NO_TODOS };
        return { status: 200, body: apiDashboard() };
      },
      [CREATOR],
    );
    show(agencyPage);
    const set = await screen.findByRole('button', { name: 'Fixer les objectifs' });
    // Never « Dans les clous » or « En retard » against nothing.
    expect(screen.queryByText(/Dans les clous|En retard/u)).toBeNull();
    expect(screen.queryByText(/de l’objectif$/u)).toBeNull();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    expect(document.getElementById('creuser-creators')).toBeNull();
    fireEvent.click(set);
    // The editor opens under the creators' table, and the page leads there.
    expect(document.getElementById('creuser-creators')).not.toBeNull();
    await vi.waitFor(() => {
      expect(scrolled).toHaveBeenCalled();
    });
  });

  it('folds the period into one row that says what is read, and opens it (Design, maquette du 04/12)', async () => {
    serve();
    show(agencyPage);
    const row = await screen.findByRole('button', { name: /Changer la période$/u });
    expect(row.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /Fermer$/u })).toBe(row);
  });

  it('keeps one period control while no creator is linked to the register yet (recette L08-M07)', async () => {
    serveDashboard(
      (url) => {
        if (url.pathname === '/v1/dashboard/agency')
          return { status: 200, body: { ...AGENCY_WEEK, creators: [] } };
        if (url.pathname === '/v1/dashboard/agency/steering') return { status: 200, body: STEERING };
        if (url.pathname === '/v1/dashboard/todos') return { status: 200, body: NO_TODOS };
        return { status: 200, body: apiDashboard() };
      },
      [CREATOR],
    );
    show(agencyPage);
    expect(await screen.findByText(/Aucune créatrice n’est encore reliée au registre/u)).toBeTruthy();
    expect(screen.getAllByRole('radiogroup', { name: 'Période' })).toHaveLength(1);
  });

  it('reads the month against its objective: hung at the month’s end, and no verdict beside it', async () => {
    const objectives = {
      month: '2026-11-01',
      daysGone: 6,
      days: 30,
      creators: [],
      objectiveMinor: 600_000,
      revenueMinor: 184_600,
      projectedMinor: 923_000,
    };
    serveDashboard(
      (url) => {
        if (url.pathname === '/v1/dashboard/agency')
          return {
            status: 200,
            body: {
              ...AGENCY_WEEK,
              span: { ...AGENCY_WEEK.span, unit: 'month' },
              objectives,
              trend: { ...AGENCY_WEEK.trend, aim: { ...AGENCY_WEEK.trend.aim, goalMinor: 600_000 } },
            },
          };
        if (url.pathname === '/v1/dashboard/agency/steering') return { status: 200, body: STEERING };
        if (url.pathname === '/v1/dashboard/todos') return { status: 200, body: NO_TODOS };
        return { status: 200, body: apiDashboard() };
      },
      [CREATOR],
    );
    show(agencyPage);
    const hero = await screen.findByRole('region', { name: HERO });
    expect(within(hero).getByText('Objectif 6 000 €')).toBeTruthy();
    expect(screen.queryByText(/Dans les clous|En retard/u)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Fixer l/u })).toBeNull();
    expect(screen.getByRole('button', { name: 'Modifier les objectifs' })).toBeTruthy();
  });

  it('says a cut read of Reveal in red above the money, with the gesture (Design 03/12)', async () => {
    const body = apiDashboard();
    serveDashboard(
      (url) => {
        if (url.pathname === '/v1/dashboard/agency') return { status: 200, body: AGENCY_WEEK };
        if (url.pathname === '/v1/dashboard/agency/steering') return { status: 200, body: STEERING };
        if (url.pathname === '/v1/dashboard/todos') return { status: 200, body: NO_TODOS };
        return { status: 200, body: { ...body, reveal: { ...body.reveal, connected: false } } };
      },
      [CREATOR],
    );
    show(agencyPage);
    const cut = await screen.findByRole('alert');
    expect(cut.textContent).toMatch(/La lecture de Reveal est coupée/u);
    expect(within(cut).getByRole('link', { name: 'Reconnecter Reveal' })).toBeTruthy();
    const money = await screen.findByRole('region', { name: HERO });
    expect(cut.compareDocumentPosition(money) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says nothing of Reveal while it is read', async () => {
    serve();
    show(agencyPage);
    await screen.findByRole('region', { name: HERO });
    expect(screen.queryByText(/La lecture de Reveal est/u)).toBeNull();
  });

  it('never says a share above 100 % when the buyers outnumber the new subscribers read (recette 27/11, C1)', async () => {
    serve([CREATOR], {
      steering: {
        status: 200,
        body: {
          ...STEERING,
          traffic: {
            newSubscribers: 1,
            wrote: 20,
            firstPurchase: 15,
            regular: 0,
            previous: { newSubscribers: 0, wrote: 0, firstPurchase: 0, regular: 0 },
          },
        },
      },
    });
    show(agencyPage);
    const traffic = await dig('Du trafic à l’argent');
    await screen.findByText('fans ont acheté pour la première fois');
    const path = traffic.querySelector('.stg-traffic');
    expect(Array.from(path?.querySelectorAll('.nv-funnel__rate') ?? [], (rate) => rate.textContent)).toEqual([
      '',
      '',
      '75 %',
      '0 %',
    ]);
    expect(screen.getByText(/ce ne sont pas les mêmes/u)).toBeTruthy();
  });

  it('names the payers who stopped, and opens the conversation of one Impera reads (ADR 0092 § 3)', async () => {
    serve();
    show(agencyPage);
    await dig('Gros fans');
    const lapsed = (await screen.findByRole('heading', { name: /Ont décroché/u })).closest('article');
    // Euros without cents, the thousands apart as the app writes them.
    expect(lapsed?.textContent).toMatch(/1\s840\u00a0€/u);
    if (lapsed === null) throw new Error('lapsed');
    expect(within(lapsed).getByText('fan_demo_baleine')).toBeTruthy();
    // Without his conversation, a line to read, not to open.
    expect(within(lapsed).queryByRole('button', { name: /fan_demo_nuit/u })).toBeNull();
    fireEvent.click(
      within(lapsed).getByRole('button', { name: 'Ouvrir la conversation de fan_demo_baleine' }),
    );
    await vi.waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Ont décroché/u })).toBeNull();
    });
  });

  it('says nothing of the steering to an account whose scope is its own', async () => {
    serve([CREATOR], { steering: { status: 403, body: { error: 'creator_forbidden' } } });
    show(agencyPage);
    await screen.findByRole('region', { name: HERO });
    await screen.findByRole('heading', { name: /Pour creuser/u });
    expect(screen.queryByText('Du trafic à l’argent')).toBeNull();
    expect(screen.queryByText('Gros fans')).toBeNull();
  });

  it('opens on the fans who wait, a grave one on its own urgent line (ADR 0188)', async () => {
    const todo = {
      id: 'todo-demo-1',
      kind: 'distress',
      tone: 'bad',
      title: 'fan_demo_doute',
      why: 'Il ne va pas bien : Lyah n’écrit plus.',
      at: '2026-11-21T12:00:00.000Z',
      waitingMinutes: 14,
      conversationId: '00000000-0000-4000-8000-00000000c009',
      fanId: '00000000-0000-4000-8000-00000000d009',
      creatorId: LINA,
      creatorName: 'Lina Test',
    };
    serve([CREATOR], { todos: { items: [todo], creators: [] } });
    show(agencyPage);
    const card = await screen.findByRole('region', { name: 'À toi' });
    await within(card).findByText('fan_demo_doute');
    // Named « Urgent » beside the title, never by its colour alone.
    expect(within(card).getByText('Urgent')).toBeTruthy();
    expect(within(card).getByText(/depuis 14 min/u)).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Voir la conversation' })).toBeTruthy();
    // A grave fan is never summed up with the others, and holds no « Plus tard ».
    expect(within(card).queryByText(/Réponds à/u)).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Plus tard' })).toBeNull();
  });

  it('says nothing of a doubt on a fan’s age, which waits on his own conversation (Charles, 24/12)', async () => {
    const todo = {
      id: 'todo-demo-2',
      kind: 'minor',
      tone: 'bad',
      title: 'fan_demo_age',
      why: 'Doute sur son âge : Lyah n’écrit plus.',
      at: '2026-11-21T12:00:00.000Z',
      waitingMinutes: 14,
      conversationId: '00000000-0000-4000-8000-00000000c010',
      fanId: '00000000-0000-4000-8000-00000000d010',
      creatorId: LINA,
      creatorName: 'Lina Test',
    };
    const other = {
      ...todo,
      id: 'todo-demo-3',
      kind: 'distress',
      title: 'fan_demo_grave',
      conversationId: '00000000-0000-4000-8000-00000000c011',
      fanId: '00000000-0000-4000-8000-00000000d011',
    };
    serve([CREATOR], { todos: { items: [todo, other], creators: [] } });
    show(agencyPage);
    await screen.findByText('fan_demo_grave');
    expect(screen.queryByText('fan_demo_age')).toBeNull();
    expect(screen.queryByText(/Réponds à/u)).toBeNull();
  });

  it('says a failing server once, at the top, and never that nobody waits (recette L05-241)', async () => {
    serveDashboard((url) => {
      if (url.pathname === '/v1/dashboard/agency') return { status: 503 };
      // The whole server down: « À toi »'s own read fails too, and keeps quiet under the page's failure (Design 04/12).
      if (url.pathname.startsWith('/v1/dashboard/todos')) return { status: 503 };
      if (url.pathname === '/v1/dashboard/agency/steering') return { status: 503 };
      return { status: 200, body: apiDashboard() };
    });
    show(agencyPage);
    const failure = await screen.findByRole('heading', { name: 'Le serveur ne répond pas' });
    expect(failure).toBeTruthy();
    // Nothing is known of who waits: the card stays out rather than say « Aucun fan ne t’attend ».
    expect(screen.queryByText('Aucun fan ne t’attend')).toBeNull();
    expect(screen.getAllByRole('heading', { name: 'Le serveur ne répond pas' })).toHaveLength(1);
    expect(screen.queryByText('Impossible de lire qui t’attend')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Réessayer' })).toHaveLength(1);
    expect(screen.queryByRole('region', { name: HERO })).toBeNull();
  });
});
