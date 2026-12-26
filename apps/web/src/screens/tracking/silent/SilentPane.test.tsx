// @vitest-environment jsdom
import {
  ConversationDetailSchema,
  MessageViewSchema,
  SilentFansSchema,
  type SilentFan,
  type SilentFans,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useSearch,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TrackingPage } from '../TrackingPage';
import { parseTrackingSearch } from '../view';

import { apiDashboard } from '@/test/fakes';

/* Invented creators and fans: no real data. */
const LEA = { id: '0192f3a0-0000-7000-8000-0000000000c1', displayName: 'Léa', timezone: 'Europe/Paris' };
const NINA = { id: '0192f3a0-0000-7000-8000-0000000000c2', displayName: 'Nina', timezone: 'Europe/Paris' };
const DAY = 86_400_000;
const ago = (days: number): string => new Date(Date.now() - days * DAY).toISOString();
const conversationId = (id: number): string => `0192f3a0-0000-7000-8000-00000000000${String(id)}`;

const line = (id: number, more: Record<string, unknown> = {}): unknown => ({
  fanId: `0192f3a0-0000-7000-8000-0000000000f${String(id)}`,
  conversationId: conversationId(id),
  creatorId: LEA.id,
  displayName: `Fan ${String(id)}`,
  subscribedAt: ago(1),
  contactedAt: null,
  heldBy: null,
  ...more,
});

/** Fan 1 arrived yesterday, fan 2 long ago, fan 3 was written to; 25 arrived this week in all. */
const silentOf = (more: Record<string, unknown> = {}): SilentFans =>
  SilentFansSchema.parse({
    creators: [{ creatorId: LEA.id, read: 'ok', unknown: 0 }],
    counts: { recent: 25, older: 1, contacted: 1 },
    recent: [line(1)],
    older: [line(2, { subscribedAt: ago(40) })],
    contacted: [line(3, { contactedAt: ago(1) })],
    ...more,
  });

const NOBODY = silentOf({
  counts: { recent: 0, older: 0, contacted: 0 },
  recent: [],
  older: [],
  contacted: [],
});

interface Server {
  silent: SilentFans | null;
  readonly asked: URLSearchParams[];
  readonly posted: string[];
}

/** `GET /v1/fans/silent` answers `silent` (`null`, it fails); taking a fan marks him as this person's. */
function serve(silent: SilentFans | null, creators: unknown[] = [LEA]): Server {
  const server: Server = { silent, asked: [], posted: [] };
  const welcome = MessageViewSchema.parse({
    id: '0192f3a0-0000-7000-8000-000000000101',
    direction: 'outbound',
    author: 'human',
    text: 'Bienvenue toi',
    media: [],
    priceMinor: null,
    currency: null,
    isPaid: false,
    draftId: null,
    platformCreatedAt: ago(1),
    automatic: true,
  });
  const fans = (): SilentFan[] =>
    server.silent === null
      ? []
      : [...server.silent.recent, ...server.silent.older, ...server.silent.contacted];
  const detailOf = (id: string): unknown => {
    const fan = fans().find((one) => one.conversationId === id);
    return ConversationDetailSchema.parse({
      id,
      fanId: fan?.fanId,
      fanDisplayName: fan?.displayName,
      state: fan?.heldBy == null ? 'idle' : 'human',
      mode: 'copilot',
      lastInboundAt: null,
      lastOutboundAt: ago(1),
      unreadCount: 0,
      updatedAt: ago(1),
      desire: null,
      heldBy: fan?.heldBy == null ? null : fan.heldBy.you ? 'you' : 'other',
      careSince: null,
      openDrafts: [],
      failedDraft: null,
    });
  };
  const answer = (url: URL, post: boolean): unknown => {
    const path = url.pathname;
    if (post) {
      server.posted.push(path);
      if (path.endsWith('/takeover') && server.silent !== null)
        server.silent = {
          ...server.silent,
          recent: server.silent.recent.map((fan) => ({
            ...fan,
            heldBy: { you: true, name: 'Théo', since: new Date().toISOString() },
          })),
        };
      return undefined;
    }
    if (path === '/v1/fans/silent') {
      server.asked.push(url.searchParams);
      return server.silent;
    }
    if (path === '/v1/creators') return { creators };
    if (path === '/v1/conversations')
      return { items: fans().map((fan) => detailOf(fan.conversationId)), nextCursor: null };
    if (path === '/v1/conversations/stop') return { stopped: false };
    if (path === '/v1/dashboard/todos') return { items: [], creators: [] };
    if (path === '/v1/dashboard') return apiDashboard({ todos: [] });
    if (path.endsWith('/messages')) return { items: [welcome], nextCursor: null };
    if (path.endsWith('/events')) return { items: [], nextCursor: null };
    if (path.endsWith('/desire')) return { points: [] };
    const id = /^\/v1\/conversations\/([^/]+)$/u.exec(path)?.[1];
    return id === undefined ? null : detailOf(id);
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const body = answer(new URL(input, 'http://localhost'), init?.method === 'POST');
      return Promise.resolve(
        body === undefined
          ? new Response(null, { status: 204 })
          : new Response(JSON.stringify(body), { status: body === null ? 500 : 200 }),
      );
    }),
  );
  return server;
}

/** Messages as the app mounts it: « Jamais écrit » and the fan read live in the address. */
function show(at = '/suivi?filtre=jamais', { chatter = false, offShift = false } = {}): void {
  const root = createRootRoute();
  const tracking = createRoute({
    getParentRoute: () => root,
    path: '/suivi',
    validateSearch: parseTrackingSearch,
    component: function Tracking() {
      const { conversation, chez, filtre } = parseTrackingSearch(useSearch({ from: '/suivi' }));
      const navigate = tracking.useNavigate();
      return (
        <TrackingPage
          selected={conversation ?? null}
          onSelect={(id) =>
            void navigate({
              search: {
                ...(id === null ? {} : { conversation: id }),
                ...(filtre === undefined ? {} : { filtre }),
              },
            })
          }
          silent={filtre === 'jamais' ? { creatorId: chez ?? null } : null}
          onSilent={(silent) => void navigate({ search: silent === null ? {} : { filtre: 'jamais' } })}
          canDecide
          canAddCreator={!chatter}
          selfScope={chatter}
          agency={!chatter}
          offShift={offShift ? () => <p>Tu n’es pas en shift</p> : undefined}
        />
      );
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([tracking, createRoute({ getParentRoute: () => root, path: '/creatrices' })]),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('« Jamais écrit »', () => {
  it('is a third choice of Messages, and leaves with « Tous »', async () => {
    serve(silentOf());
    show('/suivi');
    fireEvent.click(await screen.findByRole('radio', { name: 'Jamais écrit' }));
    expect(await screen.findByRole('heading', { name: '27 fans n’ont jamais écrit' })).toBeDefined();
    fireEvent.click(screen.getByRole('radio', { name: 'Tous' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /jamais écrit/u })).toBeNull();
    });
  });

  it('opens one group at a time, the latest arrived first', async () => {
    serve(silentOf());
    show();
    const recent = await screen.findByRole('button', { name: /Arrivés cette semaine/u });
    expect(recent.getAttribute('aria-expanded')).toBe('true');
    expect(within(recent).getByText('25')).toBeDefined();
    expect(screen.getByText('Arrivé hier')).toBeDefined();
    expect(screen.queryByText('Fan 2')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Plus anciens/u }));
    expect(await screen.findByText('Fan 2')).toBeDefined();
    expect(screen.queryByText('Fan 1')).toBeNull();
  });

  it('asks for twenty more of the group read, and only of it', async () => {
    const server = serve(silentOf());
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'En voir 20 de plus' }));
    await waitFor(() => {
      expect(Object.fromEntries(server.asked.at(-1) ?? [])).toEqual({
        creatorId: LEA.id,
        recent: '40',
        older: '20',
        contacted: '20',
      });
    });
  });

  it('looks a fan up by his name, and says when no one has it', async () => {
    const server = serve(silentOf());
    show();
    await screen.findByText('Arrivé hier');
    server.silent = NOBODY;
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' zoé ' } });
    expect(await screen.findByText('Aucun fan ne porte ce pseudo dans la liste.')).toBeDefined();
    expect(server.asked.at(-1)?.get('q')).toBe('zoé');
  });

  it('never gives a number it does not have', async () => {
    serve(silentOf({ creators: [{ creatorId: LEA.id, read: 'stale', unknown: 0 }] }));
    show();
    expect(
      await screen.findByText('Reveal n’a pas répondu, on ne sait pas qui n’a jamais écrit'),
    ).toBeDefined();
    expect(screen.queryByRole('heading', { name: /jamais écrit$/u, level: 2 })).toBeNull();
    expect(screen.queryByText('Fan 1')).toBeNull();
  });

  it('says that a creator was never read, then that everyone wrote', async () => {
    serve(silentOf({ creators: [{ creatorId: LEA.id, read: 'never', unknown: 0 }] }));
    show();
    expect(await screen.findByText('Impera n’a pas encore lu ses abonnés dans Reveal')).toBeDefined();
    cleanup();
    serve(NOBODY);
    show();
    expect(await screen.findByText('Tous les abonnés ont écrit au moins une fois')).toBeDefined();
  });

  it('comes from her page narrowed to her, one gesture from everyone', async () => {
    const server = serve(silentOf(), [LEA, NINA]);
    show(`/suivi?filtre=jamais&chez=${LEA.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Chez Léa : voir toutes les créatrices' }));
    await waitFor(() => {
      expect(server.asked.at(-1)?.get('creatorId')).toBeNull();
    });
    expect(server.asked[0]?.get('creatorId')).toBe(LEA.id);
  });
});

describe('a fan who never wrote, read', () => {
  const OPEN = `/suivi?filtre=jamais&conversation=${conversationId(1)}`;

  it('takes him as the person leaves for Reveal, then says so', async () => {
    const server = serve(silentOf());
    show(OPEN);
    expect(await screen.findByText('Il n’a jamais écrit')).toBeDefined();
    expect(screen.getByText('Il a reçu le message de bienvenue, personne ne lui a écrit.')).toBeDefined();
    expect(screen.getByText(/Envoyé tout seul par Reveal/u)).toBeDefined();
    fireEvent.click(screen.getByRole('link', { name: /Lui écrire dans Reveal/u }));
    const leave = await screen.findByRole('button', { name: 'Le laisser' });
    expect(screen.getAllByText('Tu t’en occupes')).toHaveLength(2);
    expect(server.posted).toEqual([`/v1/conversations/${conversationId(1)}/takeover`]);
    await waitFor(() => {
      expect(leave).toHaveProperty('disabled', false);
    });
    fireEvent.click(leave);
    await waitFor(() => {
      expect(server.posted.at(-1)).toMatch(/release$/u);
    });
  });

  it('tells a chatter that a colleague has him, with nothing to press', async () => {
    serve(silentOf({ recent: [line(1, { heldBy: { you: false, name: 'Inès', since: ago(0) } })] }));
    show(OPEN, { chatter: true });
    expect(await screen.findByText('Inès s’en occupe')).toBeDefined();
    expect(screen.queryByRole('link', { name: /Reveal/u })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reprendre la main' })).toBeNull();
  });

  it('says when he was written to without an answer', async () => {
    serve(silentOf());
    show(`/suivi?filtre=jamais&conversation=${conversationId(3)}`);
    expect(await screen.findByText('Il n’a pas répondu')).toBeDefined();
    expect(screen.getByText('On lui a écrit hier.')).toBeDefined();
  });
});

describe('a chatter', () => {
  it('has the third choice beside « Attendent » and « Tous », without a search', async () => {
    serve(silentOf());
    show('/suivi?filtre=jamais', { chatter: true });
    expect(await screen.findByText('Arrivé hier')).toBeDefined();
    expect(screen.getAllByRole('radio').map((one) => one.textContent)).toEqual([
      'Attendent',
      'Tous',
      'Jamais écrit',
    ]);
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('is not offered new fans to write to off his shift', async () => {
    const server = serve(silentOf());
    show('/suivi?filtre=jamais', { chatter: true, offShift: true });
    expect(await screen.findByText('Tu n’es pas en shift')).toBeDefined();
    expect(screen.queryByRole('radio', { name: 'Jamais écrit' })).toBeNull();
    expect(server.asked).toEqual([]);
  });
});
