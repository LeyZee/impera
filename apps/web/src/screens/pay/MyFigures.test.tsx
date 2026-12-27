// @vitest-environment jsdom
import { MyFiguresSchema, type MyFigures } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MyDaysCard, MyFiguresAside } from './MyFigures';

/** The two columns of Commissions, as the page lays them. */
const MyFiguresBoard = (): JSX.Element => (
  <>
    <MyDaysCard />
    <MyFiguresAside />
  </>
);

import { NOV1, SCHEDULING_SETTINGS } from '@/test/pay';

const NBSP = /[\u00a0\u202f]/gu;
const text = (): string => document.body.textContent.replace(NBSP, ' ');

/** Invented figures only (ADR 0010): Théo's fortnight on the 5th of November. */
const figuresOf = (over: Record<string, unknown> = {}): MyFigures =>
  MyFiguresSchema.parse({
    period: NOV1,
    today: '2026-11-05',
    timeZone: 'Africa/Porto-Novo',
    days: [
      { day: '2026-11-02', sales: 2, refunds: 0, reports: 0, nets: [{ currency: 'EUR', netMinor: 6_000 }] },
      { day: '2026-11-05', sales: 1, refunds: 0, reports: 0, nets: [{ currency: 'EUR', netMinor: 2_000 }] },
    ],
    nets: [{ currency: 'EUR', netMinor: 8_000 }],
    previous: { period: '2026-10-16', days: [], toDateNets: [{ currency: 'EUR', netMinor: 10_000 }] },
    hours: {
      since: '2026-09-10',
      sales: 3,
      enough: false,
      cells: [{ weekday: 2, hour: 21, sales: 3, nets: [{ currency: 'EUR', netMinor: 8_000 }] }],
    },
    records: {
      bestDay: { day: '2026-10-20', currency: 'EUR', netMinor: 9_000 },
      bestPeriod: { period: '2026-10-16', currency: 'EUR', netMinor: 40_000 },
    },
    kinds: { items: [], untyped: 0 },
    ...over,
  });

let figures: MyFigures;
let period: unknown;

function serve(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const url = new URL(input, 'http://localhost');
      const json = (body: unknown, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(body), { status }));
      if (url.pathname === '/v1/payroll/my-figures') return json(figures);
      if (url.pathname === '/v1/scheduling/settings') return json(SCHEDULING_SETTINGS);
      return period === null ? json({ error: { code: 'not_found' } }, 404) : json(period);
      return json({ items: [], nextCursor: null });
    }),
  );
}

function renderIn(Part: () => JSX.Element | null): void {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: Part });
  const commissions = createRoute({
    getParentRoute: () => root,
    path: '/commissions',
    component: () => null,
  });
  const router = createRouter({
    routeTree: root.addChildren([page, commissions]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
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
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-11-05T09:00:00Z'));
  figures = figuresOf();
  period = null;
  serve();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Commissions › Mes chiffres (CHF-01, ADR 0104 § A)', () => {
  it('montre la quinzaine jour par jour, les records et quand il vend, avec ses seuls chiffres', async () => {
    renderIn(MyFiguresBoard);
    await waitFor(() => {
      expect(screen.getByText('Ma quinzaine, jour par jour')).toBeTruthy();
    });
    expect(text()).toContain('80,00 € de net · 3 ventes');
    // Fifteen days, the ten ahead as a floor nobody reads.
    const bars = document.querySelectorAll('.mf-bar');
    expect(bars).toHaveLength(15);
    expect(document.querySelectorAll('.mf-bar[data-ahead="true"]')).toHaveLength(10);
    expect(document.querySelectorAll('.mf-bar[data-today="true"]')).toHaveLength(1);
    // Net sold, said on each record: never read as what he earned (recette L05-182).
    expect(text()).toContain('Meilleur jour, en net vendu');
    expect(text()).toContain('90,00 €');
    expect(text()).toContain('encore 70,00 € pour battre ton meilleur jour');
    expect(text()).toContain('Meilleure quinzaine, en net vendu');
    expect(text()).toContain('Heures de ton fuseau (Porto-Novo)');
  });

  it('dit d’où vient son argent par type de vente, et ce qui n’est pas encore compté sans le dessiner à zéro (§ 6)', async () => {
    const net = (netMinor: number) => [{ currency: 'EUR', netMinor }];
    figures = figuresOf({
      kinds: {
        untyped: 2,
        items: [
          { type: 'ppv', sales: 2, nets: net(6_000) },
          { type: 'tip', sales: 1, nets: net(2_000) },
        ],
      },
    });
    renderIn(MyFiguresBoard);
    await waitFor(() => {
      expect(screen.getByText('D’où vient mon argent')).toBeTruthy();
    });
    expect(document.querySelectorAll('.nv-donut__arc')).toHaveLength(2);
    const rows = [...document.querySelectorAll('.nv-breakdown__row')].map((row) =>
      row.textContent.replace(NBSP, ' '),
    );
    expect(rows).toEqual(['PPV en privé60 €75 %', 'Tips20 €25 %']);
    expect(text()).toContain('2 ventes pas encore comptées par type');
    expect(document.querySelector('.nv-donut__middle')?.textContent.replace(NBSP, ' ')).toBe(
      '80 €de net réparti',
    );
    // A slice lit by the keyboard shows in the middle of the ring.
    const [first] = screen.getAllByRole('button', { name: /PPV en privé/u });
    first?.focus();
    await waitFor(() => {
      expect(document.querySelector('.nv-donut__middle')?.textContent.replace(NBSP, ' ')).toBe(
        '75 %PPV en privé2 ventes',
      );
    });
  });

  it('avant tout type gardé, dit « pas encore compté » sans anneau ; sans vente, ne montre pas la carte (§ 6)', async () => {
    figures = figuresOf({ kinds: { items: [], untyped: 3 } });
    renderIn(MyFiguresBoard);
    await waitFor(() => {
      expect(text()).toContain('Pas encore compté : la répartition arrive avec ta prochaine vente relevée.');
    });
    expect(document.querySelector('.nv-donut')).toBeNull();
    cleanup();
    figures = figuresOf();
    renderIn(MyFiguresBoard);
    await waitFor(() => {
      expect(screen.getByText('Mes records')).toBeTruthy();
    });
    expect(screen.queryByText('D’où vient mon argent')).toBeNull();
  });

  it('dit une baisse en encre neutre, sans rouge ni alerte (§ 10)', async () => {
    renderIn(MyFiguresBoard);
    await waitFor(() => {
      expect(text()).toContain('20 % de net vendu en moins qu’au même jour de ta quinzaine d’avant');
    });
    expect(document.querySelector('[data-tone="danger"], [data-tone="warn"], [role="alert"]')).toBeNull();
  });

  it('ne conclut pas sur trop peu de ventes, et conclut à partir de trente (§ 9)', async () => {
    renderIn(MyFiguresBoard);
    await waitFor(() => {
      expect(text()).toContain('Pas encore assez de ventes pour conclure : 3 ventes sur les 30 qu’il faut.');
    });
    cleanup();
    figures = figuresOf({ hours: { ...figures.hours, sales: 30, enough: true } });
    renderIn(MyFiguresBoard);
    await waitFor(() => {
      expect(text()).toContain('Tu vends le plus le mardi de 21 h à minuit : 100 % de ton net.');
    });
  });

  it('ne montre rien avant la première ligne', async () => {
    figures = figuresOf({
      days: [],
      nets: [],
      previous: null,
      hours: { since: '2026-09-10', sales: 0, enough: false, cells: [] },
      records: { bestDay: null, bestPeriod: null },
    });
    renderIn(MyFiguresBoard);
    await waitFor(() => {
      expect(vi.mocked(fetch)).toHaveBeenCalled();
    });
    await vi.advanceTimersByTimeAsync(50);
    expect(document.querySelector('.mf')).toBeNull();
  });

  it('fête le record du jour sans rien demander', async () => {
    figures = figuresOf({
      records: {
        bestDay: { day: '2026-11-05', currency: 'EUR', netMinor: 2_000 },
        bestPeriod: { period: NOV1, currency: 'EUR', netMinor: 8_000 },
      },
    });
    renderIn(MyFiguresBoard);
    await waitFor(() => {
      expect(text()).toContain('Aujourd’hui, et ça continue');
    });
    expect(text()).toContain('Celle-ci, en cours');
    expect(text()).not.toContain('pour battre ton meilleur jour');
  });

  it('nomme les rapports validés pour ce qu’ils sont, à côté des ventes relevées (ADR 0118 § 10)', async () => {
    figures = figuresOf({
      days: [
        {
          day: '2026-11-02',
          sales: 2,
          refunds: 0,
          reports: 1,
          nets: [{ currency: 'EUR', netMinor: 14_000 }],
        },
        { day: '2026-11-04', sales: 0, refunds: 0, reports: 1, nets: [{ currency: 'EUR', netMinor: 8_000 }] },
      ],
      nets: [{ currency: 'EUR', netMinor: 22_000 }],
    });
    renderIn(() => <MyDaysCard />);
    await waitFor(() => {
      expect(text()).toContain('220,00 € de net · 2 ventes · 2 rapports validés');
    });
    expect(document.querySelectorAll('.mf-bar')).toHaveLength(15);
    // Under the pointer or the keyboard: the figures first, how to read a report last, only on a day that has one.
    const bars = [...document.querySelectorAll<HTMLElement>('.mf-bar')];
    bars[3]?.focus();
    await waitFor(() => {
      expect(document.querySelector('.nv-tip')?.textContent.replace(NBSP, ' ')).toBe(
        'Mercredi 4 novembreNet80,00 €Rapports validés1Un rapport validé compte au jour de son shift, pour son total.',
      );
    });
    bars[2]?.focus();
    await waitFor(() => {
      expect(document.querySelector('.nv-tip')?.textContent).not.toContain('Un rapport validé compte');
    });
  });

  it('ne compte aucune vente à qui n’a que des rapports validés', async () => {
    figures = figuresOf({
      days: [
        { day: '2026-11-04', sales: 0, refunds: 0, reports: 1, nets: [{ currency: 'EUR', netMinor: 8_000 }] },
      ],
      nets: [{ currency: 'EUR', netMinor: 8_000 }],
    });
    renderIn(() => <MyDaysCard />);
    await waitFor(() => {
      expect(text()).toContain('80,00 € de net · 1 rapport validé');
    });
    expect(text()).not.toContain('vente');
  });
});
