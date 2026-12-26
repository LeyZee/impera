// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TodayPage } from './TodayPage';

import { ReopenProvider } from '@/reports/reopen';
import { BENIN_REGIME, CONTRACT_V1, documentOf, fileOf, MANDATE_V1 } from '@/test/contractors';
import { invoiceOf, IRIS, IRIS_ME, LOU, MEMBERS, OCT2, SCHEDULING_SETTINGS, THEO, THEO_ME } from '@/test/pay';

vi.mock('@/scheduling/time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/scheduling/time')>()),
  readerZone: () => 'Europe/Paris',
}));

/* An invented creator (ADR 0010). Paris is UTC+1 after 25/10: 22:00Z is 23 h. */
const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;

const mine = (n: number, startsAt: string, endsAt: string): unknown => ({
  id: id(100 + n),
  creatorId: id(1),
  platformAccountId: id(11),
  memberId: id(21),
  startsAt,
  endsAt,
  templateId: null,
  stoppedAt: null,
  checkedInAt: null,
  creatorName: 'Nora Vidal',
  platform: 'reveal',
  handle: 'nora',
  accessStartsAt: new Date(new Date(startsAt).getTime() - 15 * 60_000).toISOString(),
  accessEndsAt: new Date(new Date(endsAt).getTime() + 15 * 60_000).toISOString(),
});

/** The same shift, taken by its member at 22:58Z (23 h 58 in Paris): « Je prends mon poste » (EQ-12). */
const taken = (shift: unknown): object => ({
  ...(typeof shift === 'object' && shift !== null ? shift : {}),
  checkedInAt: '2026-10-27T21:58:00Z',
});

function serve(body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) =>
      Promise.resolve(
        new URL(input, 'http://localhost').pathname === '/v1/scheduling/my-shifts'
          ? new Response(JSON.stringify(body), { status: 200 })
          : new Response('null', { status: 404 }),
      ),
    ),
  );
}

function renderPage(user: Me = THEO_ME): void {
  const root = createRootRoute({
    component: () => (
      <ReopenProvider>
        <Outlet />
      </ReopenProvider>
    ),
  });
  const page = createRoute({
    getParentRoute: () => root,
    path: '/aujourdhui',
    component: () => <TodayPage user={user} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/aujourdhui'] }),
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

/** The card a heading names; its no-break spaces read as plain ones. */
const cardOf = async (name: string): Promise<HTMLElement> => {
  const card = (await screen.findByRole('heading', { name, level: 2 })).closest('section');
  if (card === null) throw new Error(`No card ${name}`);
  return card;
};
const words = (element: Element | null): string => (element?.textContent ?? '').replaceAll('\u00a0', ' ');
/** The words of « À toi »'s first thing. */
const lead = (card: HTMLElement): string => words(card.querySelector('.inb__lead-title'));

describe('Aujourd’hui', () => {
  it('says his shift under way: until when, at whose, how far, and the one after', async () => {
    serve({
      current: { ...taken(mine(1, '2026-10-27T22:00:00Z', '2026-10-28T04:00:00Z')) },
      next: mine(2, '2026-10-29T22:00:00Z', '2026-10-30T04:00:00Z'),
      ended: null,
    });
    renderPage();
    const card = await cardOf('Ton shift');
    expect(words(card)).toContain('En poste');
    expect(words(card.querySelector('.next-card__lead'))).toBe('Jusqu’à 5 h');
    expect(words(card)).toContain('Chez Nora Vidal, encore 4 h');
    expect(screen.getByRole('progressbar', { name: 'Avancée du shift' }).getAttribute('aria-valuenow')).toBe(
      '33',
    );
    expect(words(within(card).getByRole('link', { name: /Demain/u }))).toContain('23 h');
    expect(await screen.findByText('Rien ne t’attend')).toBeTruthy();
  });

  it('reads the shifts on the clock of his record, as Planning, not the device’s (recette EXT-10)', async () => {
    // The device is in Paris (23 h); his record says Reykjavik (UTC), which Planning reads: 22 h – 4 h on both screens.
    const shifts = {
      current: null,
      next: mine(2, '2026-10-28T22:00:00Z', '2026-10-29T04:00:00Z'),
      ended: null,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        const path = new URL(input, 'http://localhost').pathname;
        const body =
          path === '/v1/scheduling/my-shifts'
            ? shifts
            : path === '/v1/team/members'
              ? { members: [{ ...THEO, timeZone: 'Atlantic/Reykjavik' }] }
              : null;
        return Promise.resolve(new Response(JSON.stringify(body), { status: body === null ? 404 : 200 }));
      }),
    );
    renderPage();
    const card = await cardOf('Ton prochain shift');
    await waitFor(() => {
      expect(words(card)).toContain('22 h');
    });
    expect(words(card)).toContain('jusqu’à 4 h');
    expect(words(document.body)).not.toContain('23 h');
  });

  it('says the next shift, with nothing to take nor Messages to open before', async () => {
    serve({ current: null, next: mine(2, '2026-10-28T22:00:00Z', '2026-10-29T04:00:00Z'), ended: null });
    renderPage();
    const card = await cardOf('Ton prochain shift');
    expect(words(card)).toContain('Chez Nora Vidal, jusqu’à 5 h');
    expect(within(card).getByRole('link', { name: 'Voir mon planning' }).getAttribute('href')).toBe(
      '/planning',
    );
    expect(screen.queryByRole('link', { name: /Messages/u })).toBeNull();
  });

  it('asks him to answer a swap a colleague proposed, never one he proposed himself', async () => {
    const swap = (n: number, from: string, to: string): object => ({
      id: `0192f3a0-0000-7000-8000-0000000009${String(n).padStart(2, '0')}`,
      requesterId: from,
      shiftId: '0192f3a0-0000-7000-8000-000000000a01',
      creatorId: '0192f3a0-0000-7000-8000-000000000a02',
      shiftStartsAt: '2026-10-29T22:00:00.000Z',
      shiftEndsAt: '2026-10-30T04:00:00.000Z',
      targetMemberId: to,
      targetShiftId: null,
      targetCreatorId: null,
      targetShiftStartsAt: null,
      targetShiftEndsAt: null,
      message: null,
      status: 'proposed',
      resolvedAt: null,
      revertedAt: null,
      withdrawnByAgency: false,
      createdAt: '2026-10-27T10:00:00.000Z',
    });
    const answers: Record<string, unknown> = {
      '/v1/scheduling/my-shifts': { current: null, next: null, ended: null },
      '/v1/team/members': { members: [THEO] },
      '/v1/scheduling/swap-requests': {
        swapRequests: [swap(1, LOU.id, THEO.id), swap(2, THEO.id, LOU.id)],
        shifts: [],
        accounts: [],
        members: [LOU, THEO].map((one) => ({ id: one.id, displayName: 'Lou', color: one.color })),
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        const body = answers[new URL(input, 'http://localhost').pathname];
        return Promise.resolve(
          new Response(JSON.stringify(body ?? null), { status: body === undefined ? 404 : 200 }),
        );
      }),
    );
    renderPage();
    const line = await screen.findByRole('link', { name: /Répondre/u });
    expect(line.getAttribute('href')).toBe('/planning');
    expect(lead(await cardOf('À toi'))).toBe('Réponds à l’échange de Lou');
    expect(screen.getAllByText(/échange/u)).toHaveLength(1);
    // It lapses when the shift starts: its hour is said.
    expect(screen.getByText(/À répondre avant .+ 23 h/u)).toBeDefined();
  });

  it('says a shift just over', async () => {
    serve({ current: null, next: null, ended: mine(1, '2026-10-27T18:00:00Z', '2026-10-27T23:55:00Z') });
    renderPage();
    const card = await cardOf('Ton shift');
    expect(words(card)).toContain('Shift fini');
    expect(words(card)).toMatch(/Fini à 0 h 55/u);
  });

  it('says first and alone that the member is suspended, never « Aucun shift prévu » (CHAT-09)', async () => {
    serve({ current: null, next: null, ended: null });
    renderPage({ ...THEO_ME, team: { role: 'chatter', status: 'suspended' } });
    const card = (await screen.findByRole('heading', { name: 'Ton accès est suspendu', level: 2 })).closest(
      'section',
    );
    expect(card?.textContent).toContain('Parle à ton responsable.');
    expect(screen.queryByText('Rien pour l’instant')).toBeNull();
    expect(screen.queryByRole('heading', { name: /shift/u })).toBeNull();
  });

  it('says the server does not answer as the Dashboard does, with « Réessayer » (DASH-22)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('null', { status: 500 }))),
    );
    renderPage();
    // One retry first, a second later: then the page says it.
    const silent = await screen.findByRole(
      'heading',
      { name: 'Le serveur ne répond pas', level: 2 },
      { timeout: 4000 },
    );
    expect(silent.closest('[role="alert"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy();
  });

  it('says plainly when nothing is planned', async () => {
    serve({ current: null, next: null, ended: null });
    renderPage();
    expect(words(await cardOf('Ton prochain shift'))).toContain('Rien pour l’instant');
    expect(await screen.findByText('Rien ne t’attend')).toBeTruthy();
  });

  it('puts first the order whose money waits on him, never « Rien ne t’attend » above it', async () => {
    const order = {
      id: '30000000-0000-4000-8000-000000000001',
      state: 'creator_yes',
      ticket: {
        content: {
          kind: 'video',
          minutes: 5,
          tone: 'soft',
          story: 'Une histoire inventée',
          outfit: null,
          words: null,
          place: null,
          when: 'week',
        },
        said: [],
        hits: [],
        urgent: false,
        quoteMinor: null,
        infos: [],
        herStartsAt: null,
      },
      priceMinor: 5000,
      depositMinor: 2500,
      askedBy: 'Théo',
      mine: true,
      askedAt: '2026-10-27T22:00:00.000Z',
      readAt: null,
      decidedAt: '2026-10-27T23:00:00.000Z',
      cam: null,
      payBy: '2026-10-28T01:30:00.000Z',
      deliverBy: null,
      needsHour: false,
      fan: { conversationId: '20000000-0000-4000-8000-000000000001', name: 'Fan demo' },
    };
    const answers: Record<string, unknown> = {
      '/v1/scheduling/my-shifts': {
        current: taken(mine(1, '2026-10-27T22:00:00Z', '2026-10-28T04:00:00Z')),
        next: null,
        ended: null,
      },
      '/v1/creator-questions/mine': {
        creators: [{ creatorId: id(1), creatorName: 'Nora Vidal', reads: true, questions: [] }],
      },
      [`/v1/creators/${id(1)}/tickets/mine`]: { timeZone: 'Europe/Paris', tickets: [order] },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        const body = answers[new URL(input, 'http://localhost').pathname];
        return Promise.resolve(
          new Response(JSON.stringify(body ?? null), { status: body === undefined ? 404 : 200 }),
        );
      }),
    );
    renderPage();
    const card = await cardOf('À toi');
    await waitFor(() => {
      expect(lead(card)).toBe('Fais payer Fan demo');
    });
    expect(words(card.querySelector('.inb__lead-detail'))).toBe('Vidéo de 5 min, avant 2 h 30');
    expect(within(card).getByRole('link', { name: 'Voir sa conversation' }).getAttribute('href')).toContain(
      order.fan.conversationId,
    );
    expect(screen.queryByText('Rien ne t’attend')).toBeNull();
  });

  it('tells an account without a team record that it awaits it, without his reports (recette finale 12/12, RF-50)', async () => {
    serve({ current: null, next: null, ended: null });
    renderPage({ ...THEO_ME, team: null });
    const card = await cardOf('Ton compte');
    expect(words(card)).toContain('En attente');
    expect(words(card)).toContain('Ton compte attend sa fiche d’équipe.');
    expect(screen.queryByRole('region', { name: 'Ta commission' })).toBeNull();
    expect(screen.queryByText(/Mes rapports/u)).toBeNull();
  });

  it('says what waits on his invoices: one to answer, a document to renew (EQ-06 lot 8d)', async () => {
    const pending = invoiceOf(1, THEO, OCT2, {
      acceptance: { state: 'pending', deadline: '2026-11-09T22:59:00.000Z', reason: null },
      inclVatMinor: 71_225,
    });
    const answers: Record<string, unknown> = {
      '/v1/scheduling/my-shifts': { current: null, next: null, ended: null },
      '/v1/team/members': { members: MEMBERS },
      '/v1/scheduling/settings': SCHEDULING_SETTINGS,
      [`/v1/payroll/contractors/${THEO.id}/file`]: fileOf({
        today: '2026-12-02',
        documents: [documentOf(1)],
      }),
      '/v1/payroll/billing-regimes': { regimes: [BENIN_REGIME] },
      '/v1/payroll/invoices': { today: '2026-12-02', documents: [pending] },
    };
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        const url = new URL(input, 'http://localhost');
        if (url.pathname === '/v1/payroll/invoices') asked.push(url.search);
        const body = answers[url.pathname];
        return Promise.resolve(
          body === undefined
            ? new Response('null', { status: 404 })
            : new Response(JSON.stringify(body), { status: 200 }),
        );
      }),
    );
    renderPage();
    const card = await cardOf('À toi');
    await waitFor(() => {
      expect(lead(card)).toBe('Relis ta facture TEST-2026-0001');
    });
    expect(asked).toEqual([`?acceptance=pending&memberId=${THEO.id}`]);
    expect(words(card.querySelector('.inb__lead-detail'))).toMatch(/712,25 €.*réponse avant le/u);
    expect(within(card).getByRole('link', { name: 'Répondre' }).getAttribute('href')).toBe(
      '/commissions/factures',
    );
    fireEvent.click(within(card).getByRole('button', { name: /^Une autre/u }));
    const certificate = within(card).getByRole('link', { name: /Attestation de résidence fiscale/u });
    expect(certificate.textContent).toContain('Ton attestation se termine le 31 décembre.');
    expect(certificate.getAttribute('href')).toBe('/moi/dossier');
  });

  it('asks a chatter with no linked browser to install and link the extension (recette 27/11, G6)', async () => {
    const answers: Record<string, unknown> = {
      '/v1/scheduling/my-shifts': { current: null, next: null, ended: null },
      '/v1/team/members': { members: MEMBERS },
      '/v1/scheduling/settings': SCHEDULING_SETTINGS,
      '/v1/trends/extension-links': { items: [] },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        const body = answers[new URL(input, 'http://localhost').pathname];
        return Promise.resolve(
          body === undefined
            ? new Response('null', { status: 404 })
            : new Response(JSON.stringify(body), { status: 200 }),
        );
      }),
    );
    renderPage();
    const card = await cardOf('À toi');
    await waitFor(() => {
      expect(lead(card)).toBe('Relie l’extension');
    });
    expect(within(card).getByRole('link', { name: 'Installer' }).getAttribute('href')).toBe(
      '/aide/extension',
    );
    // Said the same on his first shift and his tenth: no « premier shift » once he has worked (L03-32).
    expect(words(card)).toContain('à faire une fois sur ton ordinateur');
    expect(words(card)).not.toContain('premier shift');
  });

  it('lists what the file still asks, the texts to accept and a document never filed, beside the reports (D-03)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        const url = new URL(input, 'http://localhost');
        const answers: Record<string, unknown> = {
          '/v1/scheduling/my-shifts': { current: null, next: null, ended: null },
          '/v1/team/members': { members: MEMBERS },
          '/v1/scheduling/settings': SCHEDULING_SETTINGS,
          [`/v1/payroll/contractors/${THEO.id}/file`]: fileOf({ documents: [] }),
          '/v1/payroll/billing-regimes': { regimes: [BENIN_REGIME] },
          '/v1/payroll/contract-texts': { texts: [MANDATE_V1, CONTRACT_V1] },
          '/v1/payroll/invoices': { today: '2026-11-05', documents: [] },
        };
        const body = answers[url.pathname];
        return Promise.resolve(
          body === undefined
            ? new Response('null', { status: 404 })
            : new Response(JSON.stringify(body), { status: 200 }),
        );
      }),
    );
    renderPage();
    const card = await cardOf('À toi');
    await waitFor(() => {
      expect(lead(card)).toBe('Contrat de prestation à accepter');
    });
    expect(within(card).getByRole('link', { name: 'Lire' }).getAttribute('href')).toBe('/moi/dossier');
    fireEvent.click(within(card).getByRole('button', { name: /autres/u }));
    expect(within(card).getByText('Mandat de facturation à accepter')).toBeTruthy();
    expect(
      within(card).getByText('Attestation de résidence fiscale à déposer').closest('a')?.getAttribute('href'),
    ).toBe('/moi/dossier');
  });

  it('asks a manager’s own invoices only, never the team’s (EQ-06 lot 8d)', async () => {
    const theirs = invoiceOf(1, THEO, OCT2, {
      acceptance: { state: 'pending', deadline: '2026-11-09T22:59:00.000Z', reason: null },
    });
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        const url = new URL(input, 'http://localhost');
        const answers: Record<string, unknown> = {
          '/v1/scheduling/my-shifts': { current: null, next: null, ended: null },
          '/v1/team/members': { members: MEMBERS },
          '/v1/scheduling/settings': SCHEDULING_SETTINGS,
          [`/v1/payroll/contractors/${IRIS.id}/file`]: fileOf({
            today: '2026-12-02',
            documents: [documentOf(2, { remindFrom: null })],
          }),
          '/v1/payroll/billing-regimes': { regimes: [BENIN_REGIME] },
          // As the API does for a manager: everyone's documents unless a member is named.
          '/v1/payroll/invoices': {
            today: '2026-12-02',
            documents: url.searchParams.get('memberId') === IRIS.id ? [] : [theirs],
          },
        };
        if (url.pathname === '/v1/payroll/invoices') asked.push(url.search);
        const body = answers[url.pathname];
        return Promise.resolve(
          body === undefined
            ? new Response('null', { status: 404 })
            : new Response(JSON.stringify(body), { status: 200 }),
        );
      }),
    );
    renderPage(IRIS_ME);
    const card = await cardOf('À toi');
    await vi.waitFor(() => {
      expect(asked).toEqual([`?acceptance=pending&memberId=${IRIS.id}`]);
    });
    await waitFor(() => {
      expect(lead(card)).toBe('Rien ne t’attend');
    });
    expect(words(card)).not.toContain('TEST-2026-0001');
  });
});

describe('Aujourd’hui, « Je prends mon poste » (EQ-12)', () => {
  /** The member's shifts and the check-in's answer; each POST is kept to be read. */
  function serveCheckIn(
    shifts: () => unknown,
    answer: { readonly status: number; readonly body: unknown },
    toTalk: unknown = null,
  ): { readonly posts: string[] } {
    const posts: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string, init?: RequestInit) => {
        const path = new URL(input, 'http://localhost').pathname;
        if (init?.method === 'POST') {
          posts.push(path);
          return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status }));
        }
        return Promise.resolve(
          path === '/v1/scheduling/my-shifts'
            ? new Response(JSON.stringify(shifts()), { status: 200 })
            : path === '/v1/conversations/to-talk' && toTalk !== null
              ? new Response(JSON.stringify(toTalk), { status: 200 })
              : new Response('null', { status: 404 }),
        );
      }),
    );
    return { posts };
  }

  it('lights one button at a time: the check-in, then the fan to write to (recette 04/12, L03-09)', async () => {
    let checkedIn = false;
    const shift = mine(1, '2026-10-27T22:00:00Z', '2026-10-28T04:00:00Z');
    serveCheckIn(
      () => ({ current: checkedIn ? taken(shift) : shift, next: null, ended: null }),
      { status: 200, body: { shiftId: id(101), checkedInAt: '2026-10-27T21:58:00Z' } },
      {
        creatorId: id(1),
        waiting: [],
        newcomers: [
          {
            conversationId: id(601),
            fanId: id(602),
            fanDisplayName: 'Basile',
            tier: null,
            waitingMinutes: 5,
            spentMinor: 0,
            lastPurchaseAt: null,
            fanSince: '2026-10-27T21:00:00.000Z',
            lastMessageAt: '2026-10-27T21:55:00.000Z',
          },
        ],
        silent: [],
        ageHeld: 0,
      },
    );
    renderPage();
    const post = await screen.findByRole('button', { name: 'Je prends mon poste' });
    expect(post.className).toContain('nv-btn--neon');
    expect(await screen.findByText('Basile')).toBeTruthy();
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
    checkedIn = true;
    post.click();
    const card = await cardOf('À toi');
    await waitFor(() => {
      expect(lead(card)).toBe('Accueille Basile');
    });
    expect(within(card).getByRole('link', { name: 'Voir sa conversation' }).className).toContain(
      'nv-btn--neon',
    );
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
    // Said once: he leads « À toi », so « À qui parler » does not name him again.
    expect(screen.getAllByText(/Basile/u)).toHaveLength(1);
  });

  it('asks a shift under way to be taken, in amber, then says « En poste » and when it was taken', async () => {
    let checkedIn = false;
    const shift = mine(1, '2026-10-27T22:00:00Z', '2026-10-28T04:00:00Z');
    const { posts } = serveCheckIn(
      () => ({ current: checkedIn ? taken(shift) : shift, next: null, ended: null }),
      { status: 200, body: { shiftId: id(101), checkedInAt: '2026-10-27T21:58:00Z' } },
    );
    renderPage();
    const card = await cardOf('Ton shift');
    expect(words(card)).toContain('Poste à prendre');
    const button = await screen.findByRole('button', { name: 'Je prends mon poste' });
    expect(lead(await cardOf('À toi'))).toBe('Prends ton poste chez Nora Vidal');
    checkedIn = true;
    button.click();
    await waitFor(() => {
      expect(words(card)).toContain('En poste');
    });
    expect(posts).toEqual([`/v1/scheduling/shifts/${id(101)}/check-in`]);
    expect(words(card)).toMatch(/Poste pris à 22 h 58/u);
    expect(screen.queryByRole('button', { name: 'Je prends mon poste' })).toBeNull();
  });

  it('offers the shift about to start, and says a refusal in the card, never in silence', async () => {
    serveCheckIn(
      () => ({ current: null, next: mine(2, '2026-10-28T00:10:00Z', '2026-10-28T06:00:00Z'), ended: null }),
      {
        status: 409,
        body: {
          error: {
            code: 'shift_check_in_early_conflict',
            message: 'Pas encore',
            details: {},
            requestId: 'r-1',
          },
        },
      },
    );
    renderPage();
    expect(words(await cardOf('Ton shift'))).toContain('Bientôt en poste');
    (await screen.findByRole('button', { name: 'Je prends mon poste' })).click();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Ton poste n’est pas encore ouvert : il s’ouvre un peu avant le début du shift.',
    );
  });

  it('opens the feedback of his last shift first when the check-in waits for it (retour léger, 26/11)', async () => {
    serveCheckIn(
      () => ({ current: null, next: mine(2, '2026-10-28T00:10:00Z', '2026-10-28T06:00:00Z'), ended: null }),
      {
        status: 409,
        body: {
          error: {
            code: 'shift_check_in_feedback_due_conflict',
            message: 'Retour d’abord',
            details: { shiftId: id(150) },
            requestId: 'r-2',
          },
        },
      },
    );
    renderPage();
    (await screen.findByRole('button', { name: 'Je prends mon poste' })).click();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Fais d’abord le retour de ton shift précédent : 30 secondes, puis ton poste s’ouvre.',
    );
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('offers no gesture on a shift of today not open yet, and says the minute it opens', async () => {
    // 00:00Z is 1 h in Paris: a shift at 10 h opens at 9 h 45, the same day.
    serveCheckIn(
      () => ({ current: null, next: mine(5, '2026-10-28T09:00:00Z', '2026-10-28T15:00:00Z'), ended: null }),
      { status: 200, body: null },
    );
    renderPage();
    const card = await cardOf('Ton prochain shift');
    expect(words(card)).toMatch(/Tu pourras prendre ton poste à 9 h 45/u);
    expect(screen.queryByRole('button', { name: 'Je prends mon poste' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('offers nothing to take on a shift ahead, nor once it has ended', async () => {
    serveCheckIn(
      () => ({
        current: null,
        next: mine(3, '2026-10-29T22:00:00Z', '2026-10-30T04:00:00Z'),
        ended: mine(4, '2026-10-27T18:00:00Z', '2026-10-27T23:55:00Z'),
      }),
      { status: 200, body: null },
    );
    renderPage();
    await cardOf('Ton shift');
    expect(screen.queryByRole('button', { name: 'Je prends mon poste' })).toBeNull();
  });
});
