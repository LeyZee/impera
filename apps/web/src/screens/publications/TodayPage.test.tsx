// @vitest-environment jsdom
import { CreatorIdSchema, type Publication, type PublicationsToday, type Release } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TodayPage } from './TodayPage';

import { release } from '@/screens/releases/fixture';

/* Invented creators and posts (ADR 0010). */
const LEA = '0199f2a0-0000-7000-8000-000000000001';
const POST = '0199f2a0-0000-7000-8000-00000000aa01';
const HOUR = 3_600_000;

function publication(at: Date, extra: Partial<Publication> = {}): Publication {
  return {
    id: `telegram:${POST}`,
    source: { kind: 'telegram_channel_post', postId: POST },
    creatorId: CreatorIdSchema.parse(LEA),
    creatorName: 'Léa',
    network: 'telegram',
    kind: 'channel_post',
    at: at.toISOString(),
    day: at.toISOString().slice(0, 10),
    state: 'to_review',
    text: 'Ce soir je teste une nouvelle tenue, tu me dis ?',
    thumbnail: null,
    reused: false,
    reviewedBy: null,
    reason: null,
    ...extra,
  };
}

const NETWORKS: PublicationsToday['networks'] = [
  { network: 'reveal', wired: false },
  { network: 'instagram', wired: false },
  { network: 'x', wired: false },
  { network: 'telegram', wired: true },
];

interface Call {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}

function serve(views: PublicationsToday[], releases: readonly Release[] = []): Call[] {
  const calls: Call[] = [];
  let read = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, url, body });
      if (url === '/v1/release-days')
        return Promise.resolve(new Response(JSON.stringify({ creators: [] }), { status: 200 }));
      if (url === '/v1/publications') {
        const view = views[Math.min(read, views.length - 1)];
        read += 1;
        return Promise.resolve(new Response(JSON.stringify(view), { status: 200 }));
      }
      if (url === '/v1/releases')
        return Promise.resolve(new Response(JSON.stringify({ releases }), { status: 200 }));
      if (url === `/v1/creators/${LEA}/telegram-channel/posts/${POST}` && method === 'POST') {
        return Promise.resolve(new Response(JSON.stringify({}), { status: 500 }));
      }
      return Promise.resolve(new Response(null, { status: 404 }));
    }),
  );
  return calls;
}

function renderPage(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute();
  const page = createRoute({ getParentRoute: () => rootRoute, path: '/', component: TodayPage });
  const sheet = createRoute({ getParentRoute: () => rootRoute, path: '/creatrices', component: () => null });
  const week = createRoute({
    getParentRoute: () => rootRoute,
    path: '/publications/semaine',
    component: () => null,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([page, sheet, week]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Diffusion › À publier', () => {
  it('shows what leaves soon without a read, its hour in amber, and validates it in one gesture through its network', async () => {
    const soon = publication(new Date(Date.now() + HOUR));
    const urgent: PublicationsToday = {
      verdict: { tone: 'urgent', reason: 'leaves_soon_unread', focusId: soon.id, toReview: 1 },
      toReview: [soon],
      upcoming: [],
      today: [],
      networks: NETWORKS,
    };
    const calm: PublicationsToday = {
      verdict: { tone: 'calm', reason: 'all_read', focusId: null, toReview: 0 },
      toReview: [],
      upcoming: [{ ...soon, state: 'reviewed', reviewedBy: 'Charles' }],
      today: [],
      networks: NETWORKS,
    };
    const calls = serve([urgent, calm]);
    renderPage();

    expect(await screen.findByText('Une publication part d’ici demain soir')).toBeTruthy();
    expect(document.querySelector('.pb-card')?.getAttribute('data-soon')).toBe('true');
    expect(screen.getByText('Ce soir je teste une nouvelle tenue, tu me dis ?')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Retoucher' }).getAttribute('href')).toContain('/creatrices');
    expect(screen.getByText('Telegram · canal')).toBeTruthy();
    expect(
      screen.getByText('Instagram et X arrivent ici dès que leur publication est branchée.'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Valider/u }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === 'POST')).toBe(true);
    });
    const gesture = calls.find((call) => call.method === 'POST');
    expect(gesture).toEqual({
      method: 'POST',
      url: `/v1/creators/${LEA}/telegram-channel/posts/${POST}`,
      body: { gesture: 'validate' },
    });
    // Whatever the network answered, the screen reads again what it now holds.
    expect(
      await screen.findByText('Tout est relu jusqu’à demain soir, une publication part seule'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Valider/u })).toBeNull();
  });

  it('says a failure of the day above what leaves within the hour: both are seen', async () => {
    const soon = publication(new Date(Date.now() + HOUR));
    const failed = {
      ...publication(new Date(Date.now() - HOUR)),
      id: 'telegram:failed',
      state: 'failed' as const,
      reason: 'Telegram a refusé le message',
    };
    serve([
      {
        verdict: { tone: 'urgent', reason: 'leaves_soon_unread', focusId: soon.id, toReview: 1 },
        toReview: [soon],
        upcoming: [],
        today: [failed],
        networks: NETWORKS,
      },
    ]);
    renderPage();
    await screen.findByText('Telegram a refusé le message', { exact: false });
    const trouble = screen.getByRole('status');
    expect(trouble.className).toContain('nv-note--danger');
    expect(trouble.textContent).toMatch(/n’a pas pu partir\.Telegram a refusé le message$/u);
    expect(document.querySelector('.pb-card')?.getAttribute('data-soon')).toBe('true');
  });

  it('validates them all in one gesture, and stops at the first refusal, said on the screen', async () => {
    const two = [
      publication(new Date(Date.now() + 5 * HOUR)),
      publication(new Date(Date.now() + 6 * HOUR), { id: 'telegram:other' }),
    ];
    const calls = serve([
      {
        verdict: { tone: 'warning', reason: 'unread_ahead', focusId: null, toReview: 2 },
        toReview: two,
        upcoming: [],
        today: [],
        networks: NETWORKS,
      },
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Valider les deux' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
  });

  it('says calmly when there is nothing to read', async () => {
    serve([
      {
        verdict: { tone: 'calm', reason: 'all_read', focusId: null, toReview: 0 },
        toReview: [],
        upcoming: [],
        today: [],
        networks: NETWORKS,
      },
    ]);
    renderPage();
    // Nothing planned is never said as all read (recette finale 12/12, RF-11).
    expect(await screen.findByText('Rien ne part d’ici demain soir')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Valider/u })).toBeNull();
  });

  it('does not say that nothing leaves under a release that does', async () => {
    serve(
      [
        {
          verdict: { tone: 'calm', reason: 'all_read', focusId: null, toReview: 0 },
          toReview: [],
          upcoming: [],
          today: [],
          networks: NETWORKS,
        },
      ],
      [release()],
    );
    renderPage();
    expect(await screen.findByRole('button', { name: 'Valider les trois' })).toBeTruthy();
    expect(await screen.findByText(/^Instagram et X arrivent ici/u)).toBeTruthy();
    expect(screen.queryByText('Rien ne part d’ici demain soir')).toBeNull();
  });

  it('says that no publication is wired yet', async () => {
    serve([
      {
        verdict: { tone: 'calm', reason: 'all_read', focusId: null, toReview: 0 },
        toReview: [],
        upcoming: [],
        today: [],
        networks: NETWORKS.map((one) => ({ ...one, wired: false })),
      },
    ]);
    renderPage();
    expect(await screen.findByText('Aucune publication n’est encore branchée')).toBeTruthy();
  });
});
