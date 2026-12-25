// @vitest-environment jsdom
import { CreatorSummarySchema, MorningBriefSchema, type MorningBrief } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AgencyPage } from '@/screens/dashboard/agency/AgencyPage';
import { AGENCY_WEEK, LINA, MAYA } from '@/screens/dashboard/agency/fixture';
import { STEERING } from '@/screens/dashboard/agency/steering-fixture';
import { apiDashboard, CREATOR, serveDashboard } from '@/test/fakes';
import { OWNER } from '@/test/pay';

/* An invented morning (ADR 0010). */
const DAYS = ['13', '14', '15', '16', '17', '18', '19', '20'].map((day) => `2026-12-${day}`);
const days = (cents: readonly number[]) => DAYS.map((day, i) => ({ day, revenueMinor: cents[i] ?? 0 }));
const MAYA_ROW = {
  creatorId: MAYA,
  name: 'Maya Démo',
  revenueMinor: 0,
  sales: 0,
  agentSales: 0,
  days: days([4000, 4200, 6000, 3000, 5200, 7000, 5600, 0]),
  silent: true,
};
const LINA_ROW = {
  creatorId: LINA,
  name: 'Lina Test',
  revenueMinor: 8900,
  sales: 6,
  agentSales: 1,
  days: days([6400, 6200, 4800, 9000, 7100, 5500, 11_800, 8900]),
  silent: false,
};
const BRIEF: MorningBrief = MorningBriefSchema.parse({
  day: '2026-12-20',
  timeZone: 'Europe/Paris',
  reading: { complete: true, stopped: false, lastReadAt: '2026-12-21T07:55:00.000Z' },
  totalMinor: 8900,
  usual: { averageMinor: 10_400, weeks: 4 },
  pace: { month: '2026-12-01', perDayMinor: 8000 },
  creators: [MAYA_ROW, LINA_ROW],
  since: { revenueMinor: 3800, agent: { conversations: 14, sales: 2, creatorIds: [LINA] } },
});

const waiting = (counts: readonly (readonly [string, number])[]) => ({
  items: [],
  counts: { unanswered: counts.reduce((sum, [, n]) => sum + n, 0), noAi: 0, touched: 0 },
  perCreator: counts.map(([creatorId, unanswered]) => ({ creatorId, unanswered, noAi: 0, touched: 0 })),
});

const CREATORS = [CREATOR, ...[LINA, MAYA].map((id) => CreatorSummarySchema.parse({ ...CREATOR, id }))];

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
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

function show(
  brief: MorningBrief | null,
  fans: unknown = waiting([[MAYA, 10]]),
  seenStatus = 200,
): { onSelection: ReturnType<typeof vi.fn>; onCreator: ReturnType<typeof vi.fn>; asked: string[] } {
  const asked: string[] = [];
  serveDashboard((url) => {
    asked.push(url.pathname);
    if (url.pathname === '/v1/morning-brief') return { status: 200, body: { brief } };
    if (url.pathname === '/v1/morning-brief/seen') return { status: seenStatus, body: {} };
    if (url.pathname === '/v1/fans/waiting') return { status: 200, body: fans };
    if (url.pathname === '/v1/dashboard/agency') return { status: 200, body: AGENCY_WEEK };
    if (url.pathname === '/v1/dashboard/agency/steering') return { status: 200, body: STEERING };
    if (url.pathname === '/v1/dashboard/todos') return { status: 200, body: { items: [], creators: [] } };
    return { status: 200, body: apiDashboard() };
  }, CREATORS);
  const onSelection = vi.fn();
  const onCreator = vi.fn();
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => (
      <AgencyPage
        opensTracking
        selection={{ unit: 'week' }}
        onSelection={onSelection}
        onCreator={onCreator}
        forOwner
        reviewsReports={false}
        canAddCreator
      />
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([
      page,
      ...['/creatrices', '/reglages/ventes', '/suivi', '/lyah'].map((path) =>
        createRoute({ getParentRoute: () => root, path }),
      ),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    context: { user: OWNER },
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { onSelection, onCreator, asked };
}

const card = (): Promise<HTMLElement> => screen.findByRole('region', { name: 'Ton point du matin' });
const words = (element: HTMLElement): string => element.textContent.replace(/[\u00a0\u202f]/gu, ' ');

describe('« Ton point du matin » on the Dashboard', () => {
  it('says yesterday, who sold nothing and what Lyah did, and the hero does not say yesterday again', async () => {
    show(BRIEF);
    const text = words(await card());
    expect(text).toContain('Hier, dimanche 20 décembre');
    expect(text).toContain('15 € de moins qu’un dimanche moyen');
    expect(text).toContain('Il faut 80 € par jour pour l’objectif de décembre');
    expect(text).toContain('Aucune vente, 10 fans attendent');
    expect(text).toContain('6 ventes, dont 1 de Lyah');
    expect(text).toContain('Depuis minuit, 38 €. Lyah a répondu à 14 fans de Lina et fait 2 ventes.');
    await screen.findByRole('region', { name: 'Le chiffre d’affaires de la période' });
    expect(document.querySelector('.cnl-chart__facts')?.textContent).toBe('');
  });

  it('says on a line that sold how many of her fans wait, since the line opens them', async () => {
    show(BRIEF, waiting([[LINA, 20]]));
    expect(words(await card())).toContain('6 ventes, dont 1 de Lyah, 20 fans attendent');
  });

  it('puts one gesture forward, and opens her yesterday or the day', async () => {
    const { onSelection, onCreator } = show(BRIEF);
    const brief = within(await card());
    expect(brief.getByRole('link', { name: 'Répondre aux fans de Maya' }).getAttribute('href')).toBe(
      '/suivi',
    );
    fireEvent.click(brief.getByRole('button', { name: /Lina Test/u }));
    expect(onCreator).toHaveBeenCalledWith(LINA, '2026-12-20');
    fireEvent.click(brief.getByRole('button', { name: /Hier, dimanche/u }));
    expect(onSelection).toHaveBeenCalledWith({ unit: 'day', at: '2026-12-20' });
  });

  it('reads each of her days from the keyboard', async () => {
    show(BRIEF);
    const columns = within(await card()).getByRole('group', {
      name: /Maya Démo, ventes des 8 derniers jours/u,
    });
    const bars = within(columns).getAllByRole('button');
    expect(bars).toHaveLength(8);
    expect(bars.filter((bar) => bar.tabIndex === 0)).toHaveLength(1);
    expect(bars[7]?.getAttribute('aria-label')?.replace(/\s/gu, ' ')).toBe('dimanche 20 décembre : 0 €');
  });

  it('closes on « C’est vu », says so and goes on from the page’s title', async () => {
    show(BRIEF);
    fireEvent.click(within(await card()).getByRole('button', { name: 'C’est vu' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Ton point du matin' })).toBeNull();
    });
    expect(screen.getByText('Point du matin fermé.').getAttribute('role')).toBe('status');
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Dashboard' }));
  });

  it('stays, and says why, when « C’est vu » is not kept', async () => {
    show(BRIEF, waiting([]), 500);
    fireEvent.click(within(await card()).getByRole('button', { name: 'C’est vu' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Pas enregistré. Réessaie dans un instant.');
    expect(await card()).toBeTruthy();
  });

  it('never says a creator sold nothing before the sales are read', async () => {
    show({
      ...BRIEF,
      reading: { complete: false, stopped: true, lastReadAt: '2026-12-20T20:40:00.000Z' },
      usual: null,
      pace: null,
      since: null,
      creators: [LINA_ROW, { ...MAYA_ROW, silent: false }].map((one) =>
        MorningBriefSchema.shape.creators.element.parse(one),
      ),
    });
    const brief = await card();
    const text = words(brief);
    expect(text).toContain('89 € pour l’instant');
    expect(text).toContain('Les ventes ne remontent plus depuis hier, 21 h 40.');
    expect(text).toContain('pas lu');
    expect(text).not.toContain('Aucune vente');
    expect(within(brief).getByRole('link', { name: 'Remettre la clé' }).getAttribute('href')).toBe(
      '/reglages/ventes',
    );
    expect(within(brief).queryByRole('group')).toBeNull();
  });

  it('with one creator, says her sales and her fans instead of the total twice', async () => {
    show(
      { ...BRIEF, creators: [MorningBriefSchema.shape.creators.element.parse(LINA_ROW)] },
      waiting([[LINA, 3]]),
    );
    const brief = await card();
    const text = words(brief);
    expect(text).toContain('Ventes6dont 1 de Lyah');
    expect(text).toContain('Fans sans réponse3');
    expect(text).toContain('a répondu à 14 fans et fait 2 ventes.');
    expect(within(brief).getByRole('link', { name: /^Répondre à 3\sfans$/u })).toBeTruthy();
    expect(within(brief).queryByRole('list')).toBeNull();
  });

  it('is not there while it is off', async () => {
    const { asked } = show(null);
    await screen.findByRole('region', { name: 'Le chiffre d’affaires de la période' });
    await waitFor(() => {
      expect(asked).toContain('/v1/morning-brief');
    });
    expect(screen.queryByRole('region', { name: 'Ton point du matin' })).toBeNull();
    expect(document.querySelector('.cnl-chart__facts')?.textContent).toContain('aujourd’hui');
  });
});
