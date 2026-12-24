// @vitest-environment jsdom
import { ConversationSummarySchema } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatterTrackingPage } from './ChatterTrackingPage';

import type { MyAwayStatus } from '@/scheduling/model';

vi.mock('@/scheduling/time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/scheduling/time')>()),
  readerZone: () => 'Europe/Paris',
}));

/* An invented creator (ADR 0010). Paris is UTC+1 after 25/10: 22:00Z is 23 h. */
const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const USER = id(71);
const tomorrow = {
  id: id(102),
  creatorId: id(1),
  platformAccountId: id(11),
  memberId: id(21),
  startsAt: '2026-10-28T22:00:00Z',
  endsAt: '2026-10-29T04:00:00Z',
  templateId: null,
  stoppedAt: null,
  checkedInAt: null,
  creatorName: 'Nora Vidal',
  platform: 'reveal',
  handle: 'nora',
  accessStartsAt: '2026-10-28T21:45:00Z',
  accessEndsAt: '2026-10-29T04:15:00Z',
};

/** A sale he took before his shift ended: off shift, the one conversation the server still lists (ADR 0025). */
const taken = ConversationSummarySchema.parse({
  id: id(201),
  fanId: id(301),
  fanDisplayName: 'Basile',
  state: 'human',
  mode: 'copilot',
  lastInboundAt: null,
  lastOutboundAt: null,
  unreadCount: 0,
  updatedAt: '2026-10-27T23:50:00Z',
  desire: null,
  heldBy: 'you',
  careSince: null,
});

/**
 * The chatter's shifts and what Suivi lists off shift (ADR 0025): no creator, or only the one whose handover he
 * took, with that conversation alone.
 */
function serve(shifts: unknown, handover = false, members: unknown = null, toTalk: unknown = null): void {
  const creators = handover ? [{ id: id(1), displayName: 'Nora Vidal', timezone: 'Europe/Paris' }] : [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const path = new URL(input, 'http://localhost').pathname;
      const body =
        path === '/v1/scheduling/my-shifts'
          ? shifts
          : path === '/v1/creators'
            ? { creators }
            : path === '/v1/conversations'
              ? { items: [taken], nextCursor: null }
              : path === '/v1/dashboard/todos'
                ? { items: [], creators: [] }
                : path === '/v1/team/members'
                  ? members
                  : path === '/v1/conversations/to-talk'
                    ? toTalk
                    : null;
      return Promise.resolve(new Response(JSON.stringify(body), { status: body === null ? 404 : 200 }));
    }),
  );
}

function renderPage(away: MyAwayStatus | null = null): void {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/suivi',
    component: () => (
      <ChatterTrackingPage
        selected={null}
        onSelect={() => undefined}
        canDecide
        canAddCreator={false}
        userId={USER}
        away={away}
      />
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/suivi'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T00:00:00Z'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** When his conversations open, as the page says it. */
const said = (when: string, start: string): string =>
  `Tes conversations s’ouvrent ${when}, pour ton shift de ${start} chez Nora Vidal.`;

describe('Suivi of a chatter (EQ-13)', () => {
  it('says he is not on shift, with his next shift, instead of an empty list', async () => {
    serve({ current: null, next: tomorrow, ended: null });
    renderPage();
    expect(await screen.findByText(said('aujourd’hui à 22 h 45', '23 h'))).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voir mon planning' }).getAttribute('href')).toBe('/planning');
    expect(screen.queryByText('Rien pour toi pour l’instant.')).toBeNull();
  });

  it('says one hour when his access opens with his shift, and the day his access opens', async () => {
    serve({ current: null, next: { ...tomorrow, accessStartsAt: tomorrow.startsAt }, ended: null });
    renderPage();
    expect(
      await screen.findByText(
        'Tes conversations s’ouvrent aujourd’hui à 23 h, avec ton shift chez Nora Vidal.',
      ),
    ).toBeTruthy();
    cleanup();

    // Starting at midnight, his access opens the evening before.
    serve({
      current: null,
      next: { ...tomorrow, startsAt: '2026-10-28T23:00:00Z', accessStartsAt: '2026-10-28T22:45:00Z' },
      ended: null,
    });
    renderPage();
    expect(await screen.findByText(said('aujourd’hui à 23 h 45', '0 h'))).toBeTruthy();
  });

  it('reads his next shift in his record’s zone, as Aujourd’hui does, not the device’s (CHAT-01)', async () => {
    const me = {
      id: id(21),
      userId: USER,
      email: 'theo@example.test',
      firstName: 'Théo',
      lastName: 'Martin',
      displayName: 'Théo',
      teamRole: 'chatter',
      status: 'active',
      country: 'IS',
      timeZone: 'Atlantic/Reykjavik',
      color: '#c2410c',
      joinedOn: '2026-09-01',
      creatorIds: [id(1)],
      commission: null,
      invitationPending: false,
      invitationExpiresAt: null,
    };
    serve({ current: null, next: tomorrow, ended: null }, false, { members: [me] });
    renderPage();
    expect(await screen.findByText(said('aujourd’hui à 21 h 45', '22 h'))).toBeTruthy();
  });

  it('promises nothing to read, unless he took a handover he has not given back', async () => {
    serve({ current: null, next: null, ended: null });
    renderPage();
    expect(
      await screen.findByText('Aucun shift prévu. Tes conversations s’ouvriront avec le prochain.'),
    ).toBeTruthy();
    cleanup();

    serve({ current: null, next: null, ended: null }, true);
    renderPage();
    await screen.findByText('Basile');
    expect(
      screen.getByText(
        'Tu n’es plus en poste. La passation que tu as prise reste ici jusqu’à ce que tu rendes la main.',
      ),
    ).toBeTruthy();
  });

  it('says nothing of the kind while his access is open', async () => {
    serve({
      current: null,
      next: { ...tomorrow, startsAt: '2026-10-28T00:10:00Z', accessStartsAt: '2026-10-27T23:55:00Z' },
      ended: null,
    });
    renderPage();
    expect(await screen.findByText('Aucune conversation pour l’instant.')).toBeTruthy();
    expect(screen.queryByText(/Tes conversations s’ouvr/u)).toBeNull();
  });
  it('says plainly, on shift with nothing listed, what arrives here and what to do (CHAT-14, EQ-13)', async () => {
    serve({ current: null, next: { ...tomorrow, accessStartsAt: '2026-10-27T23:55:00Z' }, ended: null });
    renderPage();
    const empty = (
      await screen.findByRole('heading', { name: 'Aucune conversation pour l’instant.' })
    ).closest('div');
    // The access is built: never « not open yet » again (CHAT-02).
    expect(empty?.textContent).not.toContain('pas encore ouvert');
    expect(screen.getByRole('link', { name: 'Voir mon shift' }).getAttribute('href')).toBe('/aujourdhui');
  });

  it('says the same, never the owner’s notice, when his creator has no conversation yet', async () => {
    const creators = [{ id: id(1), displayName: 'Nora Vidal', timezone: 'Europe/Paris' }];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        const path = new URL(input, 'http://localhost').pathname;
        const body =
          path === '/v1/scheduling/my-shifts'
            ? { current: null, next: { ...tomorrow, accessStartsAt: '2026-10-27T23:55:00Z' }, ended: null }
            : path === '/v1/creators'
              ? { creators }
              : path === '/v1/conversations'
                ? { items: [], nextCursor: null }
                : path === '/v1/dashboard/todos'
                  ? { items: [], creators: [] }
                  : null;
        return Promise.resolve(new Response(JSON.stringify(body), { status: body === null ? 404 : 200 }));
      }),
    );
    renderPage();
    expect(await screen.findByRole('link', { name: 'Voir mon shift' })).toBeTruthy();
    expect(screen.queryByText(/dès que le premier fan écrit/u)).toBeNull();
  });

  it('tells him the hand he holds is his, in « À toi » (CHAT-22)', async () => {
    serve(
      { current: null, next: { ...tomorrow, accessStartsAt: '2026-10-27T23:55:00Z' }, ended: null },
      true,
    );
    renderPage();
    const mine = await screen.findByRole('list', { name: 'À toi' });
    expect(mine.textContent).toContain('Basile');
    expect(mine.textContent).toContain('Tu as la main');
  });

  it('says first and alone that he is suspended, never when his conversations open (CHAT-09)', async () => {
    serve({ current: null, next: tomorrow, ended: null });
    renderPage('suspended');
    const card = await screen.findByRole('heading', { name: 'Ton accès est suspendu' });
    expect(card.closest('section')?.textContent).toContain(
      'Tu n’as plus accès aux conversations de tes créatrices. Parle à ton responsable.',
    );
    expect(screen.queryByText(/Tes conversations s’ouvr/u)).toBeNull();
    expect(screen.queryByText('Rien pour toi pour l’instant.')).toBeNull();
  });

  it('names « Maintenant » the fan Aujourd’hui names, first in « À toi », without one creator’s tag (L03-11, L03-12)', async () => {
    serve(
      { current: null, next: { ...tomorrow, accessStartsAt: '2026-10-27T23:55:00Z' }, ended: null },
      true,
      null,
      {
        creatorId: id(1),
        waiting: [
          {
            conversationId: taken.id,
            fanId: taken.fanId,
            fanDisplayName: 'Basile',
            tier: null,
            waitingMinutes: 12,
            spentMinor: 0,
            lastPurchaseAt: null,
            fanSince: '2026-10-01T10:00:00.000Z',
            lastMessageAt: '2026-10-27T23:40:00.000Z',
          },
        ],
        newcomers: [],
        silent: [],
        ageHeld: 0,
      },
    );
    renderPage();
    const mine = await screen.findByRole('list', { name: 'À toi' });
    expect(await within(mine).findByText('Maintenant')).toBeTruthy();
    expect(mine.textContent).not.toContain('Nora Vidal');
  });
});
