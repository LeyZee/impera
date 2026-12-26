// @vitest-environment jsdom
import type { DropCategory, StockCategory } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MyStockPage } from './MyStockPage';

const onDrop = vi.fn<(category: DropCategory) => void>();
const onOpen = vi.fn();

const category = (over: Partial<StockCategory> & Pick<StockCategory, 'category'>): StockCategory => ({
  platform: 'reveal',
  mode: 'count',
  unit: 'file',
  stockUnits: 0,
  stockMedia: 0,
  scheduledUnits: 0,
  outUnits7: 0,
  perWeek: null,
  daysAhead: null,
  target: null,
  lacking: 0,
  status: 'ok',
  ...over,
});

async function show(categories: readonly StockCategory[]): Promise<void> {
  vi.stubGlobal('fetch', (input: string) =>
    Promise.resolve(
      input.endsWith('/stock')
        ? new Response(JSON.stringify({ asOf: '2026-11-21T11:00:00.000Z', categories, media: [] }))
        : new Response(null, { status: 404 }),
    ),
  );
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/contenu/coffre',
        component: () => <MyStockPage onDrop={onDrop} opened={null} onOpen={onOpen} />,
      }),
      createRoute({ getParentRoute: () => root, path: '/contenu', component: () => null }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/contenu/coffre'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { name: 'Contenu' });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  onDrop.mockClear();
  onOpen.mockClear();
});

describe('Contenu › Mon coffre', () => {
  it('asks one thing in large, then draws only what she has or what is expected of her', async () => {
    await show([
      category({ category: 'feed_shoot', target: 3, lacking: 2, stockUnits: 1 }),
      category({ category: 'reveal_story', stockUnits: 4 }),
      category({ category: 'sale_video' }),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Déposer' }));
    expect(onDrop).toHaveBeenCalledWith('feed_shoot');
    const rings = within(screen.getByRole('region', { name: 'Ce que tu as d’avance' }));
    expect(rings.getAllByRole('button')).toHaveLength(2);
    expect(rings.queryByText(/Vidéos à vendre/u)).toBeNull();
    fireEvent.click(rings.getByRole('button', { name: /Stories Reveal/u }));
    expect(onOpen).toHaveBeenCalledWith({ kind: 'category', category: 'reveal_story' });
  });

  it('says an empty coffre once, with the way to fill it, and no ring at zero', async () => {
    await show([category({ category: 'feed_shoot' })]);
    expect(await screen.findByText('Ton coffre est vide pour l’instant.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Déposer un contenu' }).getAttribute('href')).toBe('/contenu');
    expect(screen.queryByRole('region', { name: 'Ce que tu as d’avance' })).toBeNull();
  });

  it('is one of the two sub-tabs of Contenu', async () => {
    await show([]);
    const tabs = within(screen.getByRole('navigation', { name: 'Contenu' }));
    expect(tabs.getByRole('link', { name: 'Déposer' }).getAttribute('href')).toBe('/contenu');
    expect(tabs.getByRole('link', { name: 'Mon coffre' }).getAttribute('aria-current')).toBe('page');
  });
});
