// @vitest-environment jsdom
import { MyFiguresSchema } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SoldCard } from './SoldCard';

import { NOV1 } from '@/test/pay';

/** An invented fortnight (ADR 0010), whose sales wait for their type. */
function show(untyped: number): void {
  const figures = MyFiguresSchema.parse({
    period: NOV1,
    today: '2026-11-05',
    timeZone: 'Africa/Porto-Novo',
    days: [],
    nets: [],
    previous: { period: '2026-10-16', days: [], toDateNets: [] },
    hours: { since: '2026-09-10', sales: 0, enough: false, cells: [] },
    records: { bestDay: null, bestPeriod: null },
    kinds: { items: [], untyped },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(figures), { status: 200 }))),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SoldCard />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('what a chatter sold, before any slice', () => {
  it('says the sales are not read while none is', async () => {
    show(0);
    expect(await screen.findByText('Tes ventes s’affichent ici dès qu’elles sont relevées.')).toBeDefined();
  });

  it('says they wait for their type once read, never that they are not (recette 24/12)', async () => {
    show(2);
    expect(await screen.findByText('2 ventes attendent encore leur type.')).toBeDefined();
    expect(screen.queryByText(/dès qu’elles sont relevées/u)).toBeNull();
  });
});
