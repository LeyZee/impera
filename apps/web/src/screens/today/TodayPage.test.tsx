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
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TodayPage } from './TodayPage';

import { ReopenProvider } from '@/reports/reopen';
import { BENIN_REGIME, CONTRACT_V1, documentOf, fileOf, MANDATE_V1 } from '@/test/contractors';
import { invoiceOf, IRIS, IRIS_ME, MEMBERS, OCT2, SCHEDULING_SETTINGS, THEO, THEO_ME } from '@/test/pay';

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

describe('Aujourd’hui', () => {
  it('puts the shift under way first: where, until when, and what arrives in Suivi', async () => {
    serve({
      current: { ...taken(mine(1, '2026-10-27T22:00:00Z', '2026-10-28T04:00:00Z')) },
      next: mine(2, '2026-10-29T22:00:00Z', '2026-10-30T04:00:00Z'),
      ended: null,
    });
    renderPage();
    const hero = (await screen.findByRole('heading', { name: 'Nora Vidal', level: 2 })).closest('section');
    expect(hero?.textContent).toContain('En poste');
    expect(hero?.textContent).toContain('encore 4 h');
    expect(hero?.textContent).toContain('23 h – 5 h');
    // No window of Suivi is promised while EQ-13 is not built: only the passations arrive there (CHAT-02).
    expect(hero?.textContent).toContain('Les passations qu’on te confie arrivent dans Messages.');
    expect(hero?.textContent).not.toMatch(/reste ouvert|restent ouvertes/u);
    expect(screen.getByRole('progressbar', { name: 'Avancée du shift' }).getAttribute('aria-valuenow')).toBe(
      '33',
    );
    expect(screen.getByRole('link', { name: 'Ouvrir Messages' })).toBeTruthy();
    expect(screen.getByText('Ensuite').closest('section')?.textContent).toContain('Demain · 23 h – 5 h');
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
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Nora Vidal', level: 2 }).closest('section')?.textContent,
      ).toContain('22 h – 4 h');
    });
    expect(document.body.textContent).not.toContain('23 h – 5 h');
  });

  it('says what the next shift brings to Suivi, and offers no Suivi before', async () => {
    serve({ current: null, next: mine(2, '2026-10-28T22:00:00Z', '2026-10-29T04:00:00Z'), ended: null });
    renderPage();
    const hero = (await screen.findByRole('heading', { name: 'Nora Vidal', level: 2 })).closest('section');
    expect(hero?.textContent).toContain('Prochain shift');
    expect(hero?.textContent).toContain('dans 22 h');
    // A shift ahead says nothing of the passations: the whole card opens Planning (CHA-23).
    expect(hero?.textContent).not.toContain('passations');
    expect(hero?.querySelector('a')?.getAttribute('href')).toBe('/planning');
    expect(screen.getByRole('link', { name: 'Voir mon planning' })).toBeTruthy();
    expect(screen.queryByText('Tout mon planning')).toBeNull();
    expect(hero?.textContent).not.toMatch(/s’ouvrir/u);
    expect(screen.queryByRole('link', { name: 'Ouvrir Messages' })).toBeNull();
  });

  it('says a shift just over without promising Suivi a window', async () => {
    serve({ current: null, next: null, ended: mine(1, '2026-10-27T18:00:00Z', '2026-10-27T23:55:00Z') });
    renderPage();
    const hero = (await screen.findByRole('heading', { name: 'Nora Vidal', level: 2 })).closest('section');
    expect(hero?.textContent).toContain('Shift fini');
    expect(hero?.textContent).not.toMatch(/Suivi ouvert/u);
    expect(hero?.textContent).toContain('Les passations qu’on t’a confiées restent dans Messages.');
    expect(screen.getByRole('link', { name: 'Ouvrir Messages' })).toBeTruthy();
  });

  it('says first and alone that the member is suspended, never « Aucun shift prévu » (CHAT-09)', async () => {
    serve({ current: null, next: null, ended: null });
    renderPage({ ...THEO_ME, team: { role: 'chatter', status: 'suspended' } });
    const card = (await screen.findByRole('heading', { name: 'Ton accès est suspendu', level: 2 })).closest(
      'section',
    );
    expect(card?.textContent).toContain('Parle à ton responsable.');
    expect(screen.queryByText('Aucun shift prévu')).toBeNull();
    expect(screen.queryByText('Rien pour l’instant')).toBeNull();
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
    expect(await screen.findByRole('heading', { name: 'Rien pour l’instant' })).toBeTruthy();
  });

  it('tells an account without a team record that it awaits it, without his reports (recette finale 12/12, RF-50)', async () => {
    serve({ current: null, next: null, ended: null });
    renderPage({ ...THEO_ME, team: null });
    expect(await screen.findByRole('heading', { name: 'Bienvenue dans l’équipe' })).toBeTruthy();
    expect(screen.getByText(/Ton compte attend sa fiche d’équipe/u)).toBeTruthy();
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
    const card = (await screen.findByText('À faire', { selector: '.nv-eyebrow' })).closest('section');
    if (card === null) throw new Error('No card');
    expect(asked).toEqual([`?acceptance=pending&memberId=${THEO.id}`]);
    const invoice = (await within(card).findByText('TEST-2026-0001')).closest('a');
    if (invoice === null) throw new Error('No invoice');
    expect(invoice.textContent).toContain('à accepter');
    expect(invoice.textContent).toContain('quinzaine du');
    expect(invoice.textContent).toMatch(/réponse avant le/u);
    expect(invoice.textContent).toContain('Répondre');
    expect(invoice.getAttribute('href')).toBe('/commissions/factures');
    const certificate = (await within(card).findByText('Attestation de résidence fiscale')).closest('a');
    expect(certificate?.getAttribute('data-tone')).toBe('quiet');
    expect(certificate?.textContent).toContain('Ton attestation se termine le 31 décembre.');
    expect(certificate?.getAttribute('href')).toBe('/moi/dossier');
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
    const line = (await screen.findByText('Installer et relier l’extension')).closest('a');
    expect(line?.getAttribute('href')).toBe('/aide/extension');
    // Said the same on his first shift and his tenth: no « premier shift » once he has worked (L03-32).
    expect(line?.textContent).toContain('à faire une fois sur ton ordinateur.');
    expect(line?.textContent).not.toContain('premier shift');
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
    const card = (await screen.findByText('À faire', { selector: '.nv-eyebrow' })).closest('section');
    if (card === null) throw new Error('No card');
    await within(card).findByText('Contrat de prestation à accepter');
    expect(within(card).getByText('Mandat de facturation à accepter').closest('a')?.textContent).toContain(
      'Lire',
    );
    expect(
      within(card).getByText('Attestation de résidence fiscale à déposer').closest('a')?.getAttribute('href'),
    ).toBe('/moi/dossier');
  });

  it('shows no invoices’ card while nothing waits', async () => {
    serve({ current: null, next: null, ended: null });
    renderPage();
    await screen.findByRole('heading', { name: 'Rien pour l’instant' });
    expect(screen.queryByText('À faire', { selector: '.nv-eyebrow' })).toBeNull();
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
    await screen.findByRole('heading', { name: 'Rien pour l’instant' });
    await vi.waitFor(() => {
      expect(asked).toEqual([`?acceptance=pending&memberId=${IRIS.id}`]);
    });
    expect(screen.queryByText('TEST-2026-0001')).toBeNull();
    expect(screen.queryByText('À faire', { selector: '.nv-eyebrow' })).toBeNull();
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

  it('lights one button at a time: the check-in, then the fan to write to, Suivi last (recette 04/12, L03-09)', async () => {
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
    const go = await screen.findByRole('link', { name: 'Voir sa conversation' });
    expect(go.className).toContain('nv-btn--soft');
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
    checkedIn = true;
    screen.getByRole('button', { name: 'Je prends mon poste' }).click();
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Voir sa conversation' }).className).toContain('nv-btn--neon');
    });
    expect(screen.getByRole('link', { name: 'Ouvrir Messages' }).className).toContain('nv-btn--soft');
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
  });

  it('asks a shift under way to be taken, in amber, then says « En poste » and when it was taken', async () => {
    let checkedIn = false;
    const shift = mine(1, '2026-10-27T22:00:00Z', '2026-10-28T04:00:00Z');
    const { posts } = serveCheckIn(
      () => ({ current: checkedIn ? taken(shift) : shift, next: null, ended: null }),
      { status: 200, body: { shiftId: id(101), checkedInAt: '2026-10-27T21:58:00Z' } },
    );
    renderPage();
    const hero = (await screen.findByRole('heading', { name: 'Nora Vidal', level: 2 })).closest('section');
    expect(hero?.textContent).toContain('Poste à prendre');
    expect(hero?.querySelector('.sc-state .nv-dot')?.className).toContain('nv-tone--warn');
    const button = screen.getByRole('button', { name: 'Je prends mon poste' });
    // The check-in takes the light; Suivi steps back until it is done.
    expect(button.className).toContain('nv-btn--neon');
    expect(screen.getByRole('link', { name: 'Ouvrir Messages' }).className).toContain('nv-btn--soft');
    checkedIn = true;
    button.click();
    await waitFor(() => {
      expect(hero?.textContent).toContain('En poste');
    });
    expect(posts).toEqual([`/v1/scheduling/shifts/${id(101)}/check-in`]);
    expect(hero?.textContent).toMatch(/Poste pris à 22\s?h\s?58/u);
    expect(screen.queryByRole('button', { name: 'Je prends mon poste' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ouvrir Messages' }).className).toContain('nv-btn--neon');
  });

  it('offers the shift about to start, and says a refusal under the button, never in silence', async () => {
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
    const hero = (await screen.findByRole('heading', { name: 'Nora Vidal', level: 2 })).closest('section');
    expect(hero?.textContent).toContain('Bientôt en poste');
    screen.getByRole('button', { name: 'Je prends mon poste' }).click();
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
    await screen.findByRole('heading', { name: 'Nora Vidal', level: 2 });
    screen.getByRole('button', { name: 'Je prends mon poste' }).click();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Fais d’abord le retour de ton shift précédent : 30 secondes, puis ton poste s’ouvre.',
    );
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('holds the gesture on a shift of today not open yet, and says the minute it opens, in grey', async () => {
    // 00:00Z is 1 h in Paris: a shift at 10 h opens at 9 h 45, the same day.
    serveCheckIn(
      () => ({ current: null, next: mine(5, '2026-10-28T09:00:00Z', '2026-10-28T15:00:00Z'), ended: null }),
      { status: 200, body: null },
    );
    renderPage();
    await screen.findByRole('heading', { name: 'Nora Vidal', level: 2 });
    const held = screen.getByRole('button', { name: 'Je prends mon poste' });
    expect(held.hasAttribute('disabled')).toBe(true);
    expect(held.className).toContain('nv-btn--soft');
    expect(screen.getByText(/Tu pourras prendre ton poste à 9\s?h\s?45\./u)).toBeTruthy();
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
    await screen.findByRole('heading', { name: 'Nora Vidal', level: 2 });
    expect(screen.queryByRole('button', { name: 'Je prends mon poste' })).toBeNull();
  });
});
