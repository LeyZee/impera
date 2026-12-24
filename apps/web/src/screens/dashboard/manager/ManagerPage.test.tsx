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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AGENCY_WEEK } from '../agency/fixture';

import { ManagerPage } from './ManagerPage';
import { calendar, DEUX, id, LINA, MAYA, NOW, UN } from './fixture';

import { HoldProvider } from '@/reports/Hold';
import { apiDashboard, CREATOR, serveDashboard } from '@/test/fakes';
import { OWNER } from '@/test/pay';
import { PAST, sent } from '@/test/reports';

const CREATORS = [
  { ...CREATOR, id: LINA, displayName: 'Lina' },
  { ...CREATOR, id: MAYA, displayName: 'Maya' },
];

const fan = (n: number, away: boolean): unknown => ({
  fanId: id(100 + n),
  displayName: `fan_${String(n)}`,
  firstSeenAt: '2026-10-01T10:00:00.000Z',
  lastMessageAt: '2026-10-27T15:40:00.000Z',
  lastPaidAt: null,
  paidPeriod: { eurMinor: 0, usdMinor: 0 },
  paidEver: { eurMinor: 0, usdMinor: 0 },
  holder: 'human',
  holderName: 'Chatteur Un',
  conversationId: id(200 + n),
  unanswered: true,
  waitingSince: '2026-10-27T15:40:00.000Z',
  lastPurchase: null,
  hold: { by: 'member', since: '2026-10-27T15:40:00.000Z', away },
  scripts: { played: 0, bought: 0 },
  touched: false,
  states: [],
  creatorId: MAYA,
});

const refused = { status: 403, body: { error: { code: 'role_forbidden', message: '', requestId: 'x' } } };

function serve(answers: Record<string, { status: number; body: unknown }> = {}): void {
  const report = sent(PAST);
  const plain = sent(null);
  const bodies: Record<string, { status: number; body: unknown }> = {
    '/v1/scheduling/calendar': { status: 200, body: calendar() },
    '/v1/scheduling/on-duty': { status: 200, body: { onDuty: [] } },
    '/v1/scheduling/swap-requests': {
      status: 200,
      body: { swapRequests: [], shifts: [], accounts: [], members: [] },
    },
    '/v1/scheduling/leave-requests': { status: 200, body: { leaveRequests: [], members: [] } },
    '/v1/scheduling/shift-reports': {
      status: 200,
      body: {
        reports: [report, plain],
        shifts: [],
        accounts: [],
        members: [{ id: report.memberId, displayName: 'Chatteur Un', color: null }],
      },
    },
    '/v1/dashboard/agency': { status: 200, body: AGENCY_WEEK },
    '/v1/dashboard/todos': { status: 200, body: { items: [], creators: [] } },
    '/v1/fans/waiting': {
      status: 200,
      body: {
        items: [fan(1, false), fan(2, true), fan(3, true)],
        counts: { unanswered: 3, noAi: 3, touched: 0 },
        perCreator: [{ creatorId: MAYA, unanswered: 3, noAi: 3, touched: 0 }],
      },
    },
    ...answers,
  };
  serveDashboard(
    (url) =>
      bodies[url.pathname] ??
      (url.pathname.startsWith('/v1/dashboard') ? { status: 200, body: apiDashboard() } : refused),
    CREATORS,
  );
}

function show(): void {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        component: () => (
          <HoldProvider>
            <ManagerPage userId={id(90)} reviewsReports opensTracking />
          </HoldProvider>
        ),
      }),
      ...['/creatrices', '/suivi', '/equipe/planning', '/equipe/rapports'].map((path) =>
        createRoute({ getParentRoute: () => root, path }),
      ),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    context: { user: { ...OWNER, role: 'manager' } },
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const card = async (name: string | RegExp): Promise<HTMLElement> => screen.findByRole('region', { name });

/** The agency's cards are named by their title alone. */
const plate = async (name: string): Promise<HTMLElement> => {
  const section = (await screen.findByRole('heading', { name })).closest('section');
  if (section === null) throw new Error(`no card around « ${name} »`);
  return section;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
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
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the Dashboard of a manager', () => {
  it('answers first who is on the fans, and offers to fill the hole', async () => {
    serve();
    show();
    const tonight = await card(/^Personne sur Maya jusqu’à 22\sh$/);
    const todo = await card('À toi');
    expect(await within(todo).findByText('Trouve quelqu’un pour ce soir')).toBeTruthy();
    expect(within(todo).getByRole('button', { name: 'Voir qui est libre' })).toBeTruthy();
    // Each row is said in words: the bars are a drawing.
    expect(within(tonight).getByText('personne de 18 h à 22 h, Chatteur Deux de 22 h à 2 h')).toBeTruthy();
  });

  it('says all is covered, and offers nothing then', async () => {
    const all = calendar({
      shifts: [
        {
          memberId: UN,
          creatorId: LINA,
          startsAt: '2026-10-27T17:00:00.000Z',
          endsAt: '2026-10-28T01:00:00.000Z',
        },
        {
          memberId: DEUX,
          creatorId: MAYA,
          startsAt: '2026-10-27T17:00:00.000Z',
          endsAt: '2026-10-28T01:00:00.000Z',
        },
      ],
    });
    serve({ '/v1/scheduling/calendar': { status: 200, body: all } });
    show();
    const tonight = await card(/^Tout est couvert jusqu’à 2\sh$/);
    expect(tonight).toBeTruthy();
    expect(screen.queryByText(/^Trouve quelqu’un/)).toBeNull();
  });

  it('says who comes next', async () => {
    serve();
    show();
    const next = await card('Ensuite');
    expect(within(next).getByText(/^Aujourd’hui, 22\sh$/)).toBeTruthy();
    expect(within(next).getByText('Chatteur Deux chez Lina')).toBeTruthy();
  });

  it('keeps the fans in sight as urgent, and folds the reports', async () => {
    serve();
    show();
    const todo = await card('À toi');
    const fans = await within(todo).findByRole('link', { name: /Réponds à 3 fans/ });
    expect(fans.getAttribute('href')).toBe('/suivi');
    expect(within(fans).getByText('Urgent')).toBeTruthy();
    expect(within(todo).queryByRole('link', { name: /rapports/ })).toBeNull();
    fireEvent.click(await within(todo).findByRole('button', { name: /rien ne presse/ }));
    expect(
      within(todo)
        .getByRole('link', { name: /Valide 2 rapports/ })
        .getAttribute('href'),
    ).toBe('/equipe/rapports');
  });

  it('shows the month with the agency’s share, and leads each creator to her page', async () => {
    serve();
    show();
    expect(await screen.findByText('Qui a vendu ce mois-ci')).toBeTruthy();
    expect(screen.getByText('pour l’agence')).toBeTruthy();
    const link = within(await plate('Créatrices')).getAllByRole('link')[0];
    expect(link?.getAttribute('href')).toContain('/creatrices');
  });

  it('keeps who answers and who waits when the figures are not his to read', async () => {
    serve({ '/v1/dashboard/agency': refused });
    show();
    expect(await screen.findByText('Réponds à 3 fans')).toBeTruthy();
    const link = within(await plate('Créatrices')).getByRole('link', { name: /Maya/ });
    expect(link.textContent).toContain('3 fans attendent');
    expect(screen.queryByText('pour l’agence')).toBeNull();
    expect(screen.queryByText('Qui a vendu ce mois-ci')).toBeNull();
  });
});
