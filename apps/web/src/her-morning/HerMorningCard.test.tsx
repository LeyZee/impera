// @vitest-environment jsdom
import type { CreatorMorning } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HerMorningCard } from './HerMorningCard';
import { morningOf } from './fixtures';

vi.mock('@/scheduling/time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/scheduling/time')>()),
  readerZone: () => 'Europe/Paris',
}));

async function show(morning: CreatorMorning): Promise<string> {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        component: () => <HerMorningCard morning={morning} now={new Date('2026-12-23T08:30:00Z')} />,
      }),
      createRoute({ getParentRoute: () => root, path: '/chiffres', component: () => null }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const card = await screen.findByRole('region', { name: 'Hier, mardi 22 décembre' });
  return card.textContent.replace(/[\u00a0\u202f]/gu, ' ');
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('« Ton matin », the card', () => {
  it('says what yesterday left her, what she sold, and the night, over eight days', async () => {
    const said = await show(morningOf({ sinceMidnightMinor: 1200 }));
    for (const part of [
      '33 € pour toi',
      '16 € de plus qu’un mardi moyen',
      '2 médias et 1 pourboire',
      'Cette nuit, déjà 12 € pour toi',
    ])
      expect(said).toContain(part);
    expect(document.querySelectorAll('.nv-col')).toHaveLength(8);
    expect(screen.getByRole('link', { name: 'Hier, mardi 22 décembre' }).getAttribute('href')).toBe(
      '/chiffres',
    );
  });

  it('never says zero: a day without a sale is a calm one', async () => {
    const said = await show(morningOf({ creatorMinor: 0, sold: [] }));
    expect(said).toContain('Un jour calme');
    expect(said).not.toMatch(/(^|\D)0 €/u);
  });

  it('shows no comparison, no column and no night while yesterday is not read to its end', async () => {
    const said = await show(
      morningOf({ complete: false, lastReadAt: '2026-12-22T21:10:00.000Z', sinceMidnightMinor: 1200 }),
    );
    expect(said).toContain('33 € pour toi, pour l’instant');
    expect(said).toContain('Ventes lues jusqu’à 22 h 10. La suite arrive.');
    expect(said).not.toMatch(/moyen|nuit/u);
    expect(document.querySelectorAll('.nv-col')).toHaveLength(0);
  });

  it('stays, and says so, when « C’est vu » is refused', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 503 }))),
    );
    await show(morningOf());
    fireEvent.click(screen.getByRole('button', { name: 'C’est vu' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Pas enregistré. Réessaie dans un instant.');
    expect(screen.getByRole('button', { name: 'C’est vu' })).toBeTruthy();
  });
});
