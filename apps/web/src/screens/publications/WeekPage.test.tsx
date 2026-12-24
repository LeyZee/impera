// @vitest-environment jsdom
import { CreatorIdSchema, type Publication, type PublicationsWeek } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WeekPage } from './WeekPage';

import { dayOf, mondayOf, readerZone } from '@/scheduling/time';

/* Invented creators and posts (ADR 0010). */
const LEA = '0199f2a0-0000-7000-8000-000000000001';

function publication(n: number, at: Date, state: Publication['state']): Publication {
  return {
    id: `telegram:${String(n)}`,
    source: { kind: 'telegram_channel_post', postId: `0199f2a0-0000-7000-8000-00000000aa0${String(n)}` },
    creatorId: CreatorIdSchema.parse(LEA),
    creatorName: 'Léa',
    network: 'telegram',
    kind: 'channel_post',
    at: at.toISOString(),
    day: at.toISOString().slice(0, 10),
    state,
    text: null,
    thumbnail: null,
    reused: n === 2,
    reviewedBy: null,
    reason: null,
  };
}

const asked: string[] = [];

function renderPage(week: PublicationsWeek): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      asked.push(url);
      return Promise.resolve(new Response(JSON.stringify(week), { status: 200 }));
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute();
  const page = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <WeekPage week={null} onWeek={() => undefined} />,
  });
  const sheet = createRoute({ getParentRoute: () => rootRoute, path: '/creatrices', component: () => null });
  const router = createRouter({
    routeTree: rootRoute.addChildren([page, sheet]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Diffusion › Calendrier', () => {
  it('lays the week out by network, says once which ones are not wired yet, and counts', async () => {
    const monday = mondayOf(dayOf(new Date(), readerZone()));
    // Wednesday of this week, at noon UTC: inside the week in any reader's zone.
    const wednesday = Date.parse(`${monday}T12:00:00Z`) + 2 * 86_400_000;
    renderPage({
      week: monday,
      publications: [
        publication(1, new Date(wednesday), 'to_review'),
        publication(2, new Date(wednesday + 3_600_000), 'reviewed'),
        publication(3, new Date(wednesday + 7_200_000), 'removed'),
      ],
      networks: [
        { network: 'reveal', wired: false },
        { network: 'instagram', wired: false },
        { network: 'x', wired: false },
        { network: 'telegram', wired: true },
      ],
    });
    expect(await screen.findByRole('rowheader', { name: /Telegram\s*canal/u })).toBeTruthy();
    expect(asked).toEqual([`/v1/publications/week?week=${monday}`]);
    expect(screen.getAllByRole('rowheader')).toHaveLength(1);
    expect(
      screen.getByText('Reveal, Instagram et X arrivent ici dès que leur publication est branchée.'),
    ).toBeTruthy();
    // A post removed in the review is no slot of the week.
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByText('2 publications')).toBeTruthy();
    expect(screen.getByText('à relire')).toBeTruthy();
  });
});
