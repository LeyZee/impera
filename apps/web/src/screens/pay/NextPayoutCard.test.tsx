// @vitest-environment jsdom
import type { NextPayout } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NextPayoutCard } from './NextPayoutCard';
import type { Payout } from './next-payout';

const NBSP = /[\u00a0\u202f]/gu;
const NONE = { count: 0, amountMinor: 0 };
// Invented amounts (ADR 0010).
const PAYOUT: Payout = {
  on: '2027-01-01',
  previousOn: '2026-12-14',
  minimumMinor: 10_000,
  holdDays: 15,
  amountMinor: 43_000,
  deferred: false,
  vatMinor: 8_600,
  sales: { count: 63, amountMinor: 46_840, from: '2026-11-30', to: '2026-12-17' },
  salesUntil: '2026-12-17',
  complete: true,
  refundedBefore: { count: 2, amountMinor: 1_820 },
  refundAsked: { count: 1, amountMinor: 800 },
  refundedAfter: { count: 1, amountMinor: 1_220, saleDay: '2026-11-21' },
  following: { on: '2027-01-14', from: '2026-12-18', amountMinor: 10_400 },
};

/** The card as text, lines apart; `null` when nothing is drawn. */
async function drawn(payout: Partial<Payout> | null, rest: Partial<NextPayout> = {}): Promise<string | null> {
  const body: NextPayout = {
    payout: payout === null ? null : { ...PAYOUT, ...payout },
    reading: 'current',
    lastReadAt: '2026-12-24T08:58:00.000Z',
    ...rest,
  };
  const fetched = vi.fn(() => Promise.resolve(new Response(JSON.stringify(body))));
  vi.stubGlobal('fetch', fetched);
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <NextPayoutCard zone="Europe/Paris" />,
  });
  const sales = createRoute({ getParentRoute: () => root, path: '/reglages/ventes', component: () => null });
  const router = createRouter({
    routeTree: root.addChildren([page, sales]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await waitFor(() => {
    expect(fetched).toHaveBeenCalledOnce();
  });
  await new Promise((done) => setTimeout(done, 20));
  const card = container.querySelector('.py-next');
  if (card === null) return null;
  return [...card.querySelectorAll('span, small, b, h3, p, strong')]
    .filter((one) => one.querySelector('span, small, b') === null || one.className === 'fold__note')
    .map((one) => one.textContent.replace(NBSP, ' '))
    .join('\n');
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('« Prochain virement » (ADR 0204)', () => {
  it('stays folded on one estimate, then says what was taken off and why', async () => {
    const text = await drawn({});
    expect(document.querySelector('details')?.open).toBe(false);
    expect(text).toContain('De Reveal, le 1er janvier. Estimation hors TVA');
    expect(document.querySelector('.py-next__sum')?.textContent.replace(NBSP, ' ')).toBe('environ 430 €');
    expect(text).toContain('Ta part des ventes validées\n468,40 €\n63 ventes, du 30 novembre au 17 décembre');
    expect(text).toContain('Remboursées avant le virement\n−18,20 €');
    expect(text).toContain('Remboursement en cours d’étude\n−8,00 €');
    expect(text).toContain('Si la demande est refusée, elle revient après 15 jours');
    expect(text).toContain('Remboursée après le virement du 14 décembre\n−12,20 €');
    expect(text).toContain('1 vente du 21 novembre, déjà versée : Reveal la reprend sur celui-ci');
    expect(text).toContain('Hors TVA. Reveal ajoute environ 86 € de TVA, à reverser à l’État');
    expect(text).toContain('Le suivant, le 14 janvier\nDéjà environ 104 €');
    expect(text).toContain('Paramètres › Virements');
    expect(text).not.toContain('Ventes lues jusqu’au');
  });

  it('names a month once when both days are in it', async () => {
    expect(await drawn({ sales: { ...PAYOUT.sales, from: '2026-12-02' } })).toContain(
      '63 ventes, du 2 au 17 décembre',
    );
  });

  it('leaves out what took nothing off', async () => {
    const text = await drawn({
      refundedBefore: NONE,
      refundAsked: NONE,
      refundedAfter: { ...NONE, saleDay: null },
    });
    expect(text).not.toContain('Rembours');
    expect(document.querySelectorAll('.py-next__lines li')).toHaveLength(2);
  });

  it('says more sales are coming while the window is open', async () => {
    const text = await drawn({
      complete: false,
      sales: { ...PAYOUT.sales, to: '2026-12-15' },
      following: { ...PAYOUT.following, amountMinor: 0 },
    });
    expect(text).toContain('du 30 novembre au 15 décembre. Celles d’ici au 17 décembre s’ajouteront');
    expect(text).toContain('Rien pour l’instant');
    expect(text).toContain('Les ventes à partir du 18 décembre');
  });

  it('says « Reporté » under the minimum, never rounded up to it', async () => {
    const text = await drawn({ amountMinor: 9_990, deferred: true, vatMinor: 1_998 });
    expect(document.querySelector('.py-next__sum')?.textContent).toBe('Reporté');
    expect(text).toContain('Rien le 1er janvier : 99 € sur les 100 € que Reveal demande');
    expect(text).toContain('Mis de côté\nenviron 99 €');
    expect(text).toContain('cette somme s’ajoute au virement suivant, le 14 janvier s’il atteint le minimum');
    expect(text).not.toContain('TVA');
  });

  it('says it when refunds take more than the sales bring', async () => {
    const text = await drawn({ amountMinor: -1_200, deferred: true, vatMinor: 0 });
    // Nothing waits for later: « Reporté » would promise it.
    expect(document.querySelector('.py-next__sum')?.textContent).toBe('Rien');
    expect(text).toContain('Rien le 1er janvier : les remboursements dépassent les ventes');
    expect(text).toContain('À rattraper\nenviron 12 €');
    expect(text).not.toContain('Rien n’est perdu');
  });

  it('dates the sales when the key is refused, with the one way to repair it', async () => {
    const text = await drawn(
      { refundAsked: null },
      { reading: 'refused', lastReadAt: '2026-12-21T10:00:00.000Z' },
    );
    expect(text).toContain('Ventes lues jusqu’au 21 décembre : il peut manquer un remboursement');
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/reglages/ventes');
    expect(text).toContain('Les ventes depuis le 18 décembre, lues jusqu’au 21 décembre');
  });

  it('has nothing to repair when Reveal only does not answer', async () => {
    const text = await drawn({}, { reading: 'late', lastReadAt: '2026-12-21T10:00:00.000Z' });
    expect(text).toContain('Reveal ne répond pas');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says the refunds being decided are unknown, and draws nothing without an estimate', async () => {
    expect(await drawn({ refundAsked: null })).toContain('Reveal n’a pas dit s’il étudie des remboursements');
    cleanup();
    expect(await drawn(null)).toBeNull();
  });
});
