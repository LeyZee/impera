// @vitest-environment jsdom
import {
  PayPeriodSchema,
  type HeldSale,
  type Me,
  type PayrollPeriod,
  type TeamMember,
} from '@impera/contracts';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { PeriodPage } from './PeriodPage';

import { parsePaySearch } from '@/payroll/model';
import { HoldProvider } from '@/reports/Hold';
import {
  adjustmentOf,
  BASILE,
  euroLine,
  goalOf,
  heldSaleOf,
  IRIS,
  IRIS_ME,
  LEA_ONLYFANS,
  LOU,
  MEMBERS,
  NORA_REVEAL,
  NOV1,
  OCT1,
  OCT2,
  OWNER,
  OWNER_USER,
  PAY_RULES,
  payId,
  periodOf,
  SCHEDULING_SETTINGS,
  statementOf,
  summaryFor,
  THEO,
} from '@/test/pay';

const confirmIdentity = vi.fn<(password: string, code: string) => Promise<string>>();
vi.mock('@/settings/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/settings/services/api')>()),
  confirmIdentity: (password: string, code: string) => confirmIdentity(password, code),
}));

vi.mock('@/scheduling/time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/scheduling/time')>()),
  readerZone: () => 'Europe/Paris',
}));

const NBSP = /[\u00a0\u202f]/gu;
const refusal = (code: string) => ({ error: { code, message: code, details: {}, requestId: 'req-1' } });
const text = (element: Element | null | undefined): string => (element?.textContent ?? '').replace(NBSP, ' ');
/** An adjustment's id, made by the screen. */
const AN_ID: unknown = expect.any(String);

let periods: Record<string, PayrollPeriod | 'down'>;
let reports: unknown[];
/** The sales each period holds or a decision settles (CRM-03 lot b4b); `'down'` answers a server error. */
let held: Record<string, HeldSale[] | 'down'>;
/** The sales a validator may give, by period and day (ADR 0101): `'<period> <day>'`. */
let toGive: Record<string, HeldSale[]>;
/** What the conversation says of the sale opened (ADR 0101 §§ 31 to 35); `null` refuses it. */
let proof: unknown;
/** The owner's count of the gives of the month (ADR 0101 § 17). */
let giftCounts: { decidedBy: string; given: number; shared: number }[];
/** The paths read, in order: what the screen asked for. */
const reads: string[] = [];
let rules: unknown;
/** The latest dollar rate the daily job read. */
let usd: unknown;
/** What a `POST` answers, from its path. */
let answer: (path: string) => { status: number; body: unknown };
const writes: { path: string; body: unknown }[] = [];
/** When set, a period is answered only once it resolves: a read the screen waits on. */
let gate: Promise<void> | null;
/** The agency's settings answer a server error (recette EQP-05). */
let settingsDown: boolean;
let team: readonly TeamMember[];
/** The platform's team as Équipe › Comptes Reveal reads it (ADR 0076); `'down'` answers a refused list. */
let revealTeam: { platformChatterId: string; firstName: string; lastName: string }[] | 'down';
/** Until when the session's confirmation holds, as `GET /v1/auth/reauthenticate` says it (recette PARC-02). */
let confirmedUntil: string | null;

function serve(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://localhost');
      const json = (body: unknown, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(body), { status }));
      if (init?.method === 'POST') {
        const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
        writes.push({ path: url.pathname, body });
        const answered = answer(url.pathname);
        return json(answered.body, answered.status);
      }
      if (url.pathname === '/v1/auth/reauthenticate') return json({ confirmedUntil });
      reads.push(`${url.pathname}${url.search}`);
      const giving = /^\/v1\/payroll\/periods\/([^/]+)\/sales-to-give$/u.exec(url.pathname)?.[1];
      if (giving !== undefined) {
        const day = url.searchParams.get('day') ?? '';
        return json({ period: giving, day, sales: toGive[`${giving} ${day}`] ?? [] });
      }
      const gifting = /^\/v1\/payroll\/periods\/([^/]+)\/sale-gifts$/u.exec(url.pathname)?.[1];
      if (gifting !== undefined)
        return json({ period: gifting, monthStart: `${gifting.slice(0, 7)}-01`, counts: giftCounts });
      if (url.pathname.endsWith('/sale-proof'))
        return proof === null ? json(refusal('pay_sale_not_found'), 404) : json(proof);
      const holding = /^\/v1\/payroll\/periods\/([^/]+)\/held-sales$/u.exec(url.pathname)?.[1];
      if (holding !== undefined) {
        const sales = held[holding] ?? [];
        if (sales === 'down') return json({ error: { code: 'internal', message: 'down' } }, 500);
        return json({ period: holding, sales });
      }
      const period = /^\/v1\/payroll\/periods\/(.+)$/u.exec(url.pathname)?.[1];
      if (period !== undefined) {
        const reply = () => {
          const found = periods[period];
          if (found === 'down') return json({ error: { code: 'internal', message: 'down' } }, 500);
          return json(found ?? periodOf(period, [], { window: null }));
        };
        return gate === null ? reply() : gate.then(reply);
      }
      if (url.pathname === '/v1/settings/sales-feeds/reveal/team') {
        if (revealTeam === 'down') return json({ error: { code: 'internal', message: 'down' } }, 500);
        return json({
          rows: revealTeam.map((chatter) => ({
            chatter: {
              ...chatter,
              email: null,
              role: 'chatter',
              isBot: false,
              isExternal: false,
              removedAt: null,
              platformModelIds: [],
            },
            link: null,
            dismissedAt: null,
            suggestion: null,
            preselected: false,
            actions: [],
            models: [],
            modelGap: { inImperaOnly: [], onPlatformOnly: [] },
            removal: null,
          })),
          newCount: revealTeam.length,
          removalCount: 0,
          abnormalRead: false,
          listError: null,
        });
      }
      switch (url.pathname) {
        case '/v1/scheduling/settings':
          if (settingsDown) return json({ error: { code: 'internal', message: 'down' } }, 500);
          return json(SCHEDULING_SETTINGS);
        case '/v1/payroll/periods':
          return json({
            items: Object.values(periods)
              .filter((one): one is PayrollPeriod => one !== 'down' && one.statements.length > 0)
              .toSorted((a, b) => b.period.localeCompare(a.period))
              .map(summaryFor),
            nextCursor: null,
          });
        case '/v1/team/members':
          return json({ members: team });
        case '/v1/team/pay-rules':
          return json(rules);
        case '/v1/payroll/exchange-rates':
          return json({ usd });
        case '/v1/settings/sales-feeds/reveal/next-payout':
          return json(NEXT_PAYOUT);
        case '/v1/scheduling/shift-reports':
          return json({ reports, shifts: [], accounts: [], members: [] });
        default:
          return json(null, 404);
      }
    }),
  );
}

function renderPage(user: Me, initial = '/paie/quinzaine'): void {
  const root = createRootRoute({
    component: () => (
      <HoldProvider>
        <Outlet />
      </HoldProvider>
    ),
  });
  const page = createRoute({
    getParentRoute: () => root,
    path: '/paie/quinzaine',
    validateSearch: parsePaySearch,
    component: function Page() {
      // Read again by the page's own parser: alone, this file gives ESLint no type for the route's search.
      const search: unknown = page.useSearch();
      const { quinzaine, membre } = parsePaySearch(z.record(z.string(), z.unknown()).parse(search));
      const navigate = page.useNavigate();
      return (
        <PeriodPage
          user={user}
          chosen={quinzaine ?? null}
          member={membre ?? null}
          onPeriod={(period) => void navigate({ search: period === null ? {} : { quinzaine: period } })}
        />
      );
    },
  });
  const file = createRoute({
    getParentRoute: () => root,
    path: '/equipe/membres/$memberId/dossier',
    component: () => null,
  });
  const billing = createRoute({
    getParentRoute: () => root,
    path: '/reglages/facturation',
    component: () => null,
  });
  const router = createRouter({
    routeTree: root.addChildren([page, file, billing]),
    history: createMemoryHistory({ initialEntries: [initial] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const row = (name: string): HTMLElement => {
  const found = screen.getByRole('button', { name }).closest('li');
  if (found === null) throw new Error(`No row for ${name}`);
  return found;
};

/** What Reveal should send next (ADR 0204), invented. */
const NEXT_PAYOUT = {
  payout: {
    on: '2026-11-14',
    previousOn: '2026-11-01',
    minimumMinor: 10_000,
    holdDays: 15,
    amountMinor: 43_000,
    deferred: false,
    vatMinor: 8_600,
    sales: { count: 3, amountMinor: 43_000, from: '2026-10-18', to: '2026-10-29' },
    salesUntil: '2026-10-30',
    complete: true,
    refundedBefore: { count: 0, amountMinor: 0 },
    refundAsked: { count: 0, amountMinor: 0 },
    refundedAfter: { count: 0, amountMinor: 0, saleDay: null },
    following: { on: '2026-12-01', from: '2026-10-31', amountMinor: 0 },
  },
  reading: 'current',
  lastReadAt: '2026-11-02T08:58:00.000Z',
};

const PAID = {
  status: 'paid',
  canValidate: false,
  paidAt: '2026-10-17T09:00:00.000Z',
  paidBy: OWNER_USER,
  payment: { paidOn: '2026-10-17', method: 'worldremit', reference: null, sentMinor: 2_125 },
};

/** The second half of October, ended, nobody validated yet: Lou is under the minimum. */
const endedOctober = (patch: Partial<Record<keyof PayrollPeriod, unknown>> = {}, irisValidates = true) =>
  periodOf(
    OCT2,
    [
      statementOf(THEO, OCT2, {
        netMinor: 120_000,
        commissionMinor: 30_000,
        totalMinor: 30_000,
        payableMinor: 30_000,
      }),
      statementOf(BASILE, OCT2),
      statementOf(LOU, OCT2, { totalMinor: 1_200, carryOverOutMinor: 1_200, payableMinor: 0 }),
      statementOf(IRIS, OCT2, { canValidate: irisValidates }),
    ],
    patch,
  );

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    // A row opens its statement; beside the list on a wide screen, see « reads one member’s money beside the list ».
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  vi.useFakeTimers({ shouldAdvanceTime: true });
  // Monday 2 November, 10:00 in Paris: the second half of October has ended.
  vi.setSystemTime(new Date('2026-11-02T09:00:00Z'));
  writes.length = 0;
  gate = null;
  confirmedUntil = '2026-11-02T09:09:00.000Z';
  settingsDown = false;
  team = MEMBERS;
  revealTeam = [];
  reports = [];
  held = {};
  toGive = {};
  giftCounts = [];
  proof = null;
  reads.length = 0;
  rules = PAY_RULES;
  periods = {
    [OCT1]: periodOf(OCT1, [statementOf(THEO, OCT1, { netMinor: 100_000, ...PAID })], {
      closing: {
        period: OCT1,
        exchangeRates: [],
        closedBy: OWNER_USER,
        closedAt: '2026-10-16T08:00:00.000Z',
      },
    }),
    [OCT2]: endedOctober(),
    [NOV1]: periodOf(NOV1, [statementOf(THEO, NOV1)]),
  };
  answer = () => ({ status: 200, body: null });
  usd = null;
  serve();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Paie › Quinzaine', () => {
  it('shows the owner the next transfer on the period under way and the last one, never on an older one', async () => {
    for (const period of [OCT2, NOV1]) {
      renderPage(OWNER, `/paie/quinzaine?quinzaine=${period}`);
      expect(await screen.findByText('Prochain virement')).toBeTruthy();
      cleanup();
    }
    reads.length = 0;
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT1}`);
    await screen.findByRole('button', { name: THEO.displayName });
    expect(screen.queryByText('Prochain virement')).toBeNull();
    cleanup();
    // The agency's own money: a manager's screen never even asks for it.
    renderPage(IRIS_ME, `/paie/quinzaine?quinzaine=${OCT2}`);
    await screen.findByRole('button', { name: THEO.displayName });
    expect(screen.queryByText('Prochain virement')).toBeNull();
    expect(reads.filter((path) => path.includes('next-payout'))).toEqual([]);
  });

  it('opens the period to validate, what to pay first, every draft checked, a carry-over its one amber mark', async () => {
    renderPage(OWNER);
    // Nothing validated yet: the amount says it is owed only once validated, never as owed already.
    expect(text(await screen.findByText('À verser une fois validé')).length).toBeGreaterThan(0);
    // The tab is the page's title (recette visuelle 16/11, GES-03); the period sits between its arrows, on the
    // page's left as on the Dashboard (audit du 21/12).
    expect(screen.getByRole('heading', { level: 1, name: 'Quinzaine' })).toBeTruthy();
    expect(within(screen.getByRole('heading', { level: 1 })).queryByRole('button')).toBeNull();
    const arrows = screen.getByRole('group', { name: 'Quinzaine' });
    expect(text(arrows)).toBe('16 – 31 octobre 2026');
    expect(arrows.closest('.nv-page__controls')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Quinzaine précédente' })).toBeTruthy();
    expect(text(screen.getByText('À verser une fois validé').nextElementSibling)).toBe('342,50 €');
    expect(screen.getByRole('button', { name: 'Valider (4)' })).toBeTruthy();
    expect(text(row('Lou'))).toContain(
      'Sous le minimum de 15,00 € : 12,00 € iront sur la quinzaine suivante une fois le relevé validé.',
    );
    // Not « Reporté » before it is validated: under the minimum, amber, its total and where it would go.
    expect(within(row('Lou')).getByText('Sous le minimum').className).toContain('rp-chip--warn');
    expect(within(row('Lou')).queryByText('Reporté')).toBeNull();
    expect(text(row('Lou'))).toContain('total 12,00 € → irait en report');
    // Every row is to validate and to pay, as the amount on top says once: no row repeats it.
    expect(within(row('Théo')).queryByText('À valider')).toBeNull();
    expect(within(row('Théo')).queryByText('à verser')).toBeNull();
    // No change against the period before on a row: the statement says it, with what it compares to.
    expect(row('Théo').querySelector('.nv-delta')).toBeNull();
    expect(screen.getByText(/Le premier relevé validé clôt la quinzaine pour toute l’équipe/u)).toBeTruthy();
  });

  it('reads one member’s money beside the list on a wide screen, and opens the statement from there', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderPage(OWNER);
    // The first member of the list is read at once: never an empty pane.
    expect(await screen.findByRole('region', { name: 'Le relevé de Basile' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Théo' }));
    const pane = screen.getByRole('region', { name: 'Le relevé de Théo' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Théo' }).getAttribute('aria-current')).toBe('true');
    expect(within(pane).getByText(/^Sa commission, /u)).toBeTruthy();
    fireEvent.click(within(pane).getByRole('button', { name: 'Ouvrir le relevé' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('counts a draft under zero apart from one under the minimum, with the words of their chips', async () => {
    periods[OCT2] = periodOf(OCT2, [
      statementOf(THEO, OCT2),
      statementOf(BASILE, OCT2, { totalMinor: 1_200, carryOverOutMinor: 1_200, payableMinor: 0 }),
      statementOf(LOU, OCT2, { totalMinor: -500, carryOverOutMinor: -500, payableMinor: 0 }),
    ]);
    renderPage(OWNER);
    const hero = (await screen.findByText('À verser une fois validé')).closest('.answer');
    expect(text(hero)).toContain('1 sous le minimum');
    expect(text(hero)).toContain('1 sous zéro');
    expect(within(row('Lou')).getByText('Sous zéro')).toBeTruthy();
  });

  it('says of a closed period what is left to send, apart from what went and what waits, each amount named', async () => {
    const validatedAt = '2026-11-02T08:41:00.000Z';
    periods[OCT2] = periodOf(
      OCT2,
      [
        statementOf(THEO, OCT2, {
          status: 'paid',
          payableMinor: 10_000,
          totalMinor: 10_000,
          validatedAt,
          payment: { paidOn: '2026-11-03', method: 'worldremit', reference: null, sentMinor: 10_000 },
        }),
        statementOf(BASILE, OCT2, {
          status: 'validated',
          payableMinor: 20_000,
          totalMinor: 20_000,
          validatedAt,
        }),
        statementOf(LOU, OCT2, { payableMinor: 5_000, totalMinor: 5_000 }),
      ],
      { closing: { period: OCT2, exchangeRates: [], closedBy: OWNER_USER, closedAt: validatedAt } },
    );
    renderPage(OWNER);
    // Only the validated statements not paid yet: never the drafts, never what already went.
    expect(text((await screen.findByText('Reste à envoyer')).nextElementSibling)).toBe('200,00 €');
    expect(text(screen.getByText(/^Déjà versé/u))).toBe(
      'Déjà versé 100,00 € · hors ce montant : 50,00 € encore à valider (1 relevé)',
    );
    expect(text(row('Théo'))).toContain('versé le 3 nov.');
    expect(within(row('Théo')).getByText('Payé').className).toContain('rp-chip--ok');
    // Validated with money still to send waits: not the tone of what is paid.
    expect(within(row('Basile')).getByText('Validé').className).toContain('rp-chip--wait');
    expect(text(row('Basile'))).toContain('à verser');
    expect(text(row('Lou'))).toContain('à verser, une fois validé');
    expect(within(row('Lou')).getByText('À valider')).toBeTruthy();
  });

  it('says how old the last dollar rate is, that the amount is provisional, and to warn once it stops coming', async () => {
    const dollars = euroLine({ currency: 'USD', rateMicros: 861_200 });
    periods[OCT2] = periodOf(OCT2, [statementOf(THEO, OCT2, { lines: [dollars] })]);
    usd = {
      currency: 'USD',
      day: '2026-10-22',
      rateMicros: 861_200,
      source: 'ecb',
      fetchedAt: '2026-10-22T15:00:00.000Z',
    };
    renderPage(OWNER);
    const notice = await screen.findByText(/^Dernier lu/u);
    // Monday 2 November: six working days without a rate since Thursday 22 October.
    expect(text(notice)).toBe(
      'Dernier lu : 1 $ = 0,8612 € le jeu. 22 oct. Le taux n’arrive plus depuis plus de deux jours ouvrés : la lecture des taux de la BCE est en panne.',
    );
    expect(screen.getByText(/^Provisoire : les ventes en dollars/u)).toBeTruthy();
    // A manager cannot repair it: the notice says whom to warn.
    cleanup();
    renderPage(IRIS_ME);
    expect(text(await screen.findByText(/^Dernier lu/u))).toMatch(/en panne\. Préviens le propriétaire\.$/u);
  });

  it('counts in the closing the sales read on the platform’s net, and where one read after it goes (CRM-03)', async () => {
    const onNet = euroLine({
      vatBps: 0,
      platformFeeBps: 0,
      grossMinor: 8_500,
      grossEurMinor: 8_500,
      exclVatMinor: 8_500,
      shiftReportIds: [],
      base: 'platform_net',
      countedSales: { sales: 3, refunds: 1, late: 0, lateNetMinor: 0 },
    });
    periods[OCT2] = periodOf(OCT2, [statementOf(THEO, OCT2, { lines: [onNet] })]);
    renderPage(OWNER);
    expect(text(await screen.findByText(/Le premier relevé validé clôt la quinzaine/u))).toContain(
      'Le premier relevé validé clôt la quinzaine pour toute l’équipe : un rapport validé ou une vente lue ensuite va sur la suivante.',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Valider (1)' }));
    const dialog = await screen.findByRole('dialog');
    expect(text(dialog)).toContain('Ventes comptées');
    expect(text(dialog.querySelector('.py-lines'))).toMatch(/comptés pour un membre4/u);
    // No report on a period on the platform's net alone: no line that says 0 of them.
    expect(text(dialog)).not.toContain('Rapports comptés');
    expect(text(dialog)).toContain(
      'Un rapport validé ou une vente lue après la clôture ira sur la quinzaine du 1er au 15 novembre',
    );
  });

  it('says before the first validation that it closes the period, then validates one by one, a refusal on its row', async () => {
    answer = (path) =>
      path.includes(statementOf(BASILE, OCT2).id)
        ? {
            status: 409,
            body: refusal('commission_statement_changed_conflict'),
          }
        : { status: 200, body: statementOf(THEO, OCT2, { status: 'validated' }) };
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Valider (4)' }));

    const dialog = await screen.findByRole('dialog');
    expect(text(dialog)).toContain('Clore la quinzaine du 16 au 31 octobre ?');
    // Every statement at once: one amount to pay, the team's.
    expect(text(dialog.querySelector('.py-lines__pay'))).toBe('À verser342,50 €');
    expect(text(dialog)).not.toContain('pour l’équipe');
    expect(text(dialog)).toContain(
      'Un rapport validé après la clôture ira sur la quinzaine du 1er au 15 novembre',
    );
    expect(writes).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clore et valider 4 relevés' }));

    // Held like any validation, five seconds to take it back, then sent. The dialog closes at once, the hold only once
    // the confirmation is read (`askFirst`, a request): the island is awaited, never read on the closing's heels.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(text(await screen.findByRole('status'))).toContain('Validation de 4 relevés');
    expect(writes).toEqual([]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await waitFor(() => {
      expect(writes).toHaveLength(4);
    });
    // In the members' order, each with the revision the reader saw.
    expect(writes.map(({ path }) => path)).toEqual(
      [BASILE, IRIS, LOU, THEO].map((one) => `/v1/payroll/statements/${statementOf(one, OCT2).id}/validate`),
    );
    expect(writes.every(({ body }) => JSON.stringify(body) === '{"revision":3}')).toBe(true);
    expect(text(await within(row('Basile')).findByRole('alert'))).toContain(
      'Ce relevé a changé depuis que tu l’as ouvert. Relis la nouvelle version avant de valider.',
    );
    expect(screen.getByRole('button', { name: 'Relire le relevé de Basile' })).toBeTruthy();
    // What passed and what did not, said as for any validation.
    const said = text(screen.getAllByRole('alert').find((one) => one.classList.contains('rp-island')));
    expect(said).toContain('3 validés, 1 non validé');
    expect(said).toContain('Basile : Ce relevé a changé depuis que tu l’as ouvert.');
  });

  it('asks for the password and the code at the click, before the countdown, when the confirmation is old (recette PARC-02)', async () => {
    confirmedUntil = null;
    answer = () => ({ status: 200, body: statementOf(THEO, OCT2, { status: 'validated' }) });
    confirmIdentity.mockImplementation(() => Promise.resolve('ok'));
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Valider (4)' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clore et valider 4 relevés' }),
    );
    // Asked at once: no countdown runs while the password is missing, nothing is written.
    const dialog = await screen.findByRole('dialog', { name: 'Valider les relevés' });
    expect(screen.queryByRole('status')).toBeNull();
    expect(writes).toEqual([]);
    fireEvent.change(within(dialog).getByLabelText('Mot de passe'), {
      target: { value: 'mot-de-passe-invente' },
    });
    fireEvent.change(within(dialog).getByLabelText('Code à 6 chiffres ou de secours'), {
      target: { value: '123456' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer' }));
    // Then the hold, then the four.
    expect(text(await screen.findByRole('status'))).toContain('Validation de 4 relevés');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await waitFor(() => {
      expect(writes).toHaveLength(4);
    });
  });

  it('sends every held validation at once when the tab closes, the count saying what is being validated (recette 27/11, C4)', async () => {
    answer = () => ({ status: 200, body: statementOf(THEO, OCT2, { status: 'validated' }) });
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Valider (4)' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clore et valider 4 relevés' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // Held: never « Tout sélectionner » checked beside « 0 sur 4 ».
    const all = screen.getByRole('checkbox', { name: /Tout sélectionner/u });
    expect(all).toHaveProperty('checked', false);
    expect(text(all.closest('label'))).toContain('4 en validation');
    expect(writes).toEqual([]);
    // The tab closes during the countdown: the four leave together, before the page is gone.
    window.dispatchEvent(new Event('pagehide'));
    expect(writes).toHaveLength(4);
  });

  it('says « Parti » beside a member who left the team, and of no one else (recette EQP-17)', async () => {
    team = MEMBERS.map((one): TeamMember => (one.id === LOU.id ? { ...one, status: 'left' } : one));
    renderPage(OWNER);
    await screen.findByRole('button', { name: 'Lou' });
    expect(await within(row('Lou')).findByText('Parti')).toBeTruthy();
    expect(within(row('Lou')).getByText('Parti').className).toBe('rp-chip rp-chip--neutral');
    expect(within(row('Théo')).queryByText('Parti')).toBeNull();
  });

  it('says what one statement pays apart from the whole team, when it alone closes the period (recette EQP-16)', async () => {
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Basile' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Valider ce relevé' }),
    );
    const dialog = await screen.findByRole('dialog', { name: /^Clore la quinzaine/u });
    expect(text(dialog)).toContain('Tu valides un relevé : il clôt la quinzaine pour toute l’équipe.');
    const lines = [...dialog.querySelectorAll('.py-lines > div')].map((one) => text(one));
    expect(lines.slice(-2)).toEqual([
      'À verser pour l’équipetous les relevés de la quinzaine342,50 €',
      'Ce relevéce que tu valides maintenant21,25 €',
    ]);
    expect(within(dialog).getByRole('button', { name: 'Clore et valider le relevé' })).toBeTruthy();
  });

  it('opens a manager’s fortnight with nothing ticked: the first validation closes it for the team (recette MAN-11)', async () => {
    periods[OCT2] = periodOf(OCT2, [
      statementOf(BASILE, OCT2),
      statementOf(LOU, OCT2),
      statementOf(IRIS, OCT2, { canValidate: false }),
    ]);
    renderPage(IRIS_ME);
    const all = await screen.findByRole('checkbox', { name: /Tout sélectionner/u });
    // Three to validate, his own among them, which another member validates (recette MAN-09).
    expect(document.body.textContent).toContain(
      '3 relevés à valider, dont le tien : un autre membre de l’agence le valide',
    );
    const ticked = (box: HTMLElement): boolean => box instanceof HTMLInputElement && box.checked;
    expect(ticked(all)).toBe(false);
    const ones = screen.getAllByRole('checkbox').filter((box) => box !== all);
    expect(ones.map(ticked)).toEqual([false, false, false]);
    expect(screen.queryByRole('button', { name: /^Valider \(/u })).toBeNull();
    const [first] = ones;
    if (first === undefined) throw new Error('No row to tick');
    fireEvent.click(first);
    expect(await screen.findByRole('button', { name: 'Valider (1)' })).toBeTruthy();
    expect(writes).toEqual([]);
  });

  it('says what blocks the period, and offers nothing to validate meanwhile, the manager’s own row locked', async () => {
    periods[OCT2] = endedOctober({}, false);
    reports = [
      { ...report(1, BASILE.id), status: 'submitted' },
      { ...report(2, LOU.id), status: 'submitted' },
    ];
    renderPage(IRIS_ME);
    expect(await screen.findByText('2 rapports de la quinzaine attendent leur relecture')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Relire les 2 rapports' }).getAttribute('href')).toBe(
      '/equipe/rapports',
    );
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Valider/u })).toBeNull();
    expect(text(row('Iris'))).toContain('Ton relevé : un autre membre de l’agence le valide.');
  });

  it('counts on its button the reports the reader decides, never a manager’s own (recette visuelle 16/11, GES-19)', async () => {
    periods[OCT2] = endedOctober({}, false);
    reports = [
      { ...report(1, BASILE.id), status: 'submitted' },
      { ...report(2, LOU.id), status: 'submitted' },
      { ...report(3, IRIS.id), status: 'submitted', canReview: false },
    ];
    renderPage(IRIS_ME);
    // The gap between the two is the manager's own, said in the title (recette MAN-05, H-13).
    expect(
      await screen.findByText(
        '3 rapports de la quinzaine attendent leur relecture, dont 1 à toi : un autre membre de l’agence le relit',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Relire les 2 rapports' })).toBeTruthy();
    cleanup();
    reports = [{ ...report(3, IRIS.id), status: 'submitted', canReview: false }];
    renderPage(IRIS_ME);
    expect(
      await screen.findByText(
        'Un rapport de la quinzaine attend sa relecture, le tien : un autre membre de l’agence le relit',
      ),
    ).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Voir les rapports' });
    expect(link.className).not.toContain('nv-btn--neon');
  });

  it('says that a gap still waiting for its member holds the period too, and that sending it back frees it (ADR 0073)', async () => {
    periods[OCT2] = endedOctober({}, false);
    reports = [
      { ...report(1, BASILE.id), status: 'submitted' },
      {
        ...report(2, LOU.id),
        status: 'submitted',
        check: {
          state: 'complete',
          readMinor: 17_200,
          gapMinor: 1_200,
          verdict: 'gap',
          explainBy: '2099-01-01T00:00:00.000Z',
        },
      },
    ];
    renderPage(OWNER);
    const title = await screen.findByText('2 rapports de la quinzaine attendent leur relecture');
    expect(text(title.closest('.rp-notice'))).toContain(
      'Un rapport en écart attend l’explication de son membre, 48 h au plus : le renvoyer libère la quinzaine.',
    );
  });

  it('says in amber that pay could not compute the period, who lacks a rate, and never shows its figures as true', async () => {
    const blocked = {
      code: 'commission_rate_missing_conflict',
      memberIds: [LOU.id],
      since: '2026-11-01T23:30:00.000Z',
    };
    periods[OCT2] = endedOctober({ blocked });
    renderPage(OWNER);
    const title = await screen.findByText('Le calcul est bloqué : Lou n’a pas de taux pour cette quinzaine.');
    const notice = title.closest('.rp-notice');
    expect(notice?.getAttribute('data-tone')).toBe('warn');
    expect(text(notice)).toContain(
      'Un rapport validé de Lou tombe sur une quinzaine où son taux n’a pas encore commencé.',
    );
    expect(text(notice)).toContain('elle se corrige dans la base, puis le calcul reprend seul.');
    expect(text(notice)).toContain('ils ne sont plus à jour');
    expect(text(notice)).toContain('Bloqué depuis le lundi 2 novembre à 0 h 30.');
    // No gesture of the screen lifts it: no button reads as one.
    expect(screen.queryByRole('link', { name: /^Ouvrir (sa fiche|les membres)$/u })).toBeNull();
    // The stale figures say so, and nothing validates on them.
    expect(screen.queryByText('À verser une fois validé')).toBeNull();
    expect(screen.getByText('À verser une fois validé, au dernier calcul réussi')).toBeTruthy();
    expect(screen.getByText('Plus à jour : le calcul est bloqué.')).toBeTruthy();
    expect(screen.getByText('Calcul bloqué').className).toContain('rp-chip--warn');
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Valider/u })).toBeNull();
    expect(screen.queryByText(/Le premier relevé validé clôt la quinzaine/u)).toBeNull();
  });

  it('tells a manager the owner is told, with no record to open', async () => {
    periods[OCT2] = endedOctober({
      blocked: {
        code: 'commission_rate_missing_conflict',
        memberIds: [LOU.id],
        since: '2026-11-01T23:30:00.000Z',
      },
    });
    renderPage(IRIS_ME);
    const title = await screen.findByText('Le calcul est bloqué : Lou n’a pas de taux pour cette quinzaine.');
    expect(text(title.closest('.rp-notice'))).toContain(
      'Le propriétaire est prévenu ; le calcul reprendra seul',
    );
    expect(screen.queryByRole('link', { name: 'Ouvrir sa fiche' })).toBeNull();
  });

  it('lets the owner mark a validated statement paid in two steps, the amount to pay and none other', async () => {
    const closed = {
      period: OCT2,
      exchangeRates: [],
      closedBy: OWNER_USER,
      closedAt: '2026-11-02T08:41:00.000Z',
    };
    periods[OCT2] = periodOf(
      OCT2,
      [
        statementOf(THEO, OCT2, {
          status: 'validated',
          payableMinor: 28_840,
          totalMinor: 28_840,
          canValidate: false,
        }),
      ],
      { closing: closed },
    );
    renderPage(OWNER);
    fireEvent.click(
      await within(await waitFor(() => row('Théo'))).findByRole('button', { name: 'Marquer payé' }),
    );
    const dialog = await screen.findByRole('dialog');
    const amount = within(dialog).getByLabelText('Montant envoyé, en euros');
    fireEvent.change(amount, { target: { value: '200' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(text(within(dialog).getByText(/Celui à verser/u))).toContain('288,40 €');
    expect(within(dialog).queryByText(/versés à/u)).toBeNull();

    fireEvent.change(amount, { target: { value: '288,40' } });
    // Never before the period's first day, never an IBAN in the reference (an invented one, its check digits right).
    const day = within(dialog).getByLabelText('Payé le');
    fireEvent.change(day, { target: { value: '2026-10-15' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(within(dialog).getByText('Un jour du vendredi 16 octobre à aujourd’hui.')).toBeTruthy();
    expect(within(dialog).queryByText(/versés à/u)).toBeNull();

    fireEvent.change(day, { target: { value: '2026-11-02' } });
    const reference = within(dialog).getByLabelText('Référence WorldRemit, facultative');
    fireEvent.change(reference, { target: { value: 'FR62 1234 5678 9000 00AB C123 456' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(within(dialog).getByText(/Ceci contient un IBAN/u)).toBeTruthy();
    expect(within(dialog).queryByText(/versés à/u)).toBeNull();
    // Nor a phone number (COUV-07).
    fireEvent.change(reference, { target: { value: '+33 6 12 34 56 78' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(within(dialog).getByText(/Ceci ressemble à un numéro de téléphone/u)).toBeTruthy();
    expect(within(dialog).queryByText(/versés à/u)).toBeNull();

    fireEvent.change(reference, { target: { value: 'WR-4E7F2C1A' } });
    // WorldRemit pays the chatters, and nothing else: no method to choose.
    expect(within(dialog).queryByRole('radiogroup')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(text(await within(dialog).findByText(/versés à/u))).toBe(
      '288,40 € versés à Théo le lundi 2 novembre par WorldRemit, référence WR-4E7F2C1A, pour la quinzaine du 16 au 31 octobre.',
    );
    // What it is worth in CFA francs, a guide only: the euro stays what is sent.
    expect(text(within(dialog).getByText(/FCFA/u))).toBe(
      '≈ 189 178 FCFA, avant frais WorldRemit (1 € = 655,957 FCFA, parité fixe). Indicatif : le montant envoyé reste en euros.',
    );
    answer = () => ({ status: 200, body: statementOf(THEO, OCT2, { status: 'paid' }) });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Marquer payé' }));
    await waitFor(() => {
      expect(writes).toEqual([
        {
          path: `/v1/payroll/statements/${statementOf(THEO, OCT2).id}/pay`,
          body: {
            revision: 3,
            paidOn: '2026-11-02',
            method: 'worldremit',
            sentMinor: 28_840,
            reference: 'WR-4E7F2C1A',
          },
        },
      ]);
    });
  });

  it.each([
    ['Lou', LOU, 'Madagascar'],
    ['Basile', BASILE, 'France'],
  ])('gives no amount in CFA francs to pay %s, who lives in %s', async (name, who) => {
    periods[OCT2] = periodOf(OCT2, [statementOf(who, OCT2, { status: 'validated', canValidate: false })], {
      closing: {
        period: OCT2,
        exchangeRates: [],
        closedBy: OWNER_USER,
        closedAt: '2026-11-02T08:41:00.000Z',
      },
    });
    renderPage(OWNER);
    fireEvent.click(
      await within(await waitFor(() => row(name))).findByRole('button', { name: 'Marquer payé' }),
    );
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(await within(dialog).findByText(/versés à/u)).toBeTruthy();
    expect(within(dialog).queryByText(/FCFA/u)).toBeNull();
  });

  it('keeps « Marquer payé » busy until the period is read again, and reads a statement paid meanwhile without a word', async () => {
    const closed = {
      period: OCT2,
      exchangeRates: [],
      closedBy: OWNER_USER,
      closedAt: '2026-11-02T08:41:00.000Z',
    };
    const validated = statementOf(THEO, OCT2, { status: 'validated', canValidate: false });
    const paid = statementOf(THEO, OCT2, {
      ...PAID,
      payment: { ...PAID.payment, paidOn: '2026-11-02', sentMinor: validated.payableMinor },
    });
    const pay = async () => {
      fireEvent.click(
        await within(await waitFor(() => row('Théo'))).findByRole('button', { name: 'Marquer payé' }),
      );
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
      fireEvent.click(await within(dialog).findByRole('button', { name: 'Marquer payé' }));
      return dialog;
    };
    periods[OCT2] = periodOf(OCT2, [validated], { closing: closed });
    renderPage(OWNER);
    await waitFor(() => row('Théo'));
    // Paid, but the period is not read again yet: the button stays busy, and a second click sends nothing.
    let release = (): void => undefined;
    gate = new Promise((resolve) => {
      release = resolve;
    });
    answer = () => ({ status: 200, body: paid });
    periods[OCT2] = periodOf(OCT2, [paid], { closing: closed });
    let dialog = await pay();
    const busy = await within(dialog).findByRole('button', { name: 'Enregistrement…' });
    expect(busy.hasAttribute('disabled')).toBe(true);
    fireEvent.click(busy);
    expect(writes).toHaveLength(1);
    gate = null;
    release();
    // Read again, paid, in the same dialog: the page stays on the period it opened, though none is left to pay there.
    expect(text(await within(dialog).findByText(/^Payé le/u))).toBe(
      'Payé le lundi 2 novembre par WorldRemit, marqué par Charles.',
    );
    expect(writes).toHaveLength(1);

    // Paid meanwhile from another tab: the refusal reads the period again and says nothing, the statement is paid.
    cleanup();
    writes.length = 0;
    periods[OCT2] = periodOf(OCT2, [validated], { closing: closed });
    renderPage(OWNER);
    await waitFor(() => row('Théo'));
    periods[OCT2] = periodOf(OCT2, [paid], { closing: closed });
    answer = () => ({ status: 409, body: refusal('commission_statement_status_conflict') });
    dialog = await pay();
    expect(text(await within(dialog).findByText(/^Payé le/u))).toBe(
      'Payé le lundi 2 novembre par WorldRemit, marqué par Charles.',
    );
    expect(within(dialog).queryByRole('alert')).toBeNull();

    // The server gone with it: the refusal is said as it is, never « pas encore validé ».
    cleanup();
    periods[OCT2] = periodOf(OCT2, [validated], { closing: closed });
    renderPage(OWNER);
    await waitFor(() => row('Théo'));
    periods[OCT2] = 'down';
    dialog = await pay();
    expect(text(await within(dialog).findByRole('alert'))).toBe(
      'Ce relevé n’est plus à payer : il a déjà été marqué payé.',
    );
  });

  it('says in a statement’s foot where it stands: a draft follows the reports, a paid one how it was paid', async () => {
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Basile' }));
    let dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('À valider : il suit chaque rapport validé jusqu’à sa validation.'),
    ).toBeTruthy();
    // The engine's revision stays in « Règles et calcul »: the gesture validates this statement, as shown.
    expect(within(dialog).getByRole('button', { name: 'Valider ce relevé' })).toBeTruthy();
    expect(text(within(dialog).getByRole('heading').parentElement)).not.toMatch(/révision/u);
    expect(text(within(dialog).getByText('Règles et calcul').nextElementSibling)).toMatch(
      /^révision 3 · calculé /u,
    );
    // The change against the period before is said in French, with what it compares to (recette EQP-13):
    // Basile had no statement then, which « nouveau » says.
    expect(text(within(dialog).getByText(/^net /u))).toBe(
      'net 85,00 € nouveau : rien sur la quinzaine du 1er au 15 octobre',
    );
    fireEvent.click(within(dialog).getByText('Fermer', { selector: '.py-dialog__foot button' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Théo' }));
    dialog = await screen.findByRole('dialog');
    expect(text(within(dialog).getByText(/^net /u))).toMatch(
      /^net .+ € [+−]\d+ % par rapport à la quinzaine du 1er au 15 octobre$/u,
    );
    fireEvent.click(within(dialog).getByText('Fermer', { selector: '.py-dialog__foot button' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    periods[OCT1] = periodOf(
      OCT1,
      [statementOf(THEO, OCT1, { ...PAID, payment: { ...PAID.payment, reference: 'WR-1' } })],
      {
        closing: {
          period: OCT1,
          exchangeRates: [],
          closedBy: OWNER_USER,
          closedAt: '2026-10-16T08:00:00.000Z',
        },
      },
    );
    cleanup();
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT1}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Théo' }));
    dialog = await screen.findByRole('dialog');
    expect(text(within(dialog).getByText(/^Payé le/u))).toBe(
      'Payé le samedi 17 octobre par WorldRemit, référence WR-1, marqué par Charles.',
    );
  });

  it('opens a member’s statement from his record in Équipe, or says he has none on the period (EQ-11)', async () => {
    renderPage(OWNER, `/paie/quinzaine?membre=${BASILE.id}`);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading').textContent).toContain('Basile');
    cleanup();
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT1}&membre=${BASILE.id}`);
    expect(text(await screen.findByText(/^Pas de relevé de/u))).toBe(
      'Pas de relevé de Basile sur cette quinzaine.',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers « Ajuster » to the owner alone: a manager reads a validated statement, and corrects nothing (SEC-15)', async () => {
    const validated = statementOf(THEO, OCT2, { status: 'validated', canValidate: false });
    periods[OCT2] = periodOf(OCT2, [validated], {
      closing: {
        period: OCT2,
        exchangeRates: [],
        closedBy: OWNER_USER,
        closedAt: '2026-11-02T08:41:00.000Z',
      },
    });
    renderPage(IRIS_ME, `/paie/quinzaine?quinzaine=${OCT2}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Théo' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByRole('button', { name: 'Fermer' }).length).toBeGreaterThan(0);
    expect(within(dialog).queryByRole('button', { name: 'Ajuster' })).toBeNull();
  });

  it('adjusts a validated statement on the member’s next period to validate, which it says before sending', async () => {
    const validated = statementOf(THEO, OCT2, { status: 'validated', canValidate: false });
    periods[OCT2] = periodOf(OCT2, [validated], {
      closing: {
        period: OCT2,
        exchangeRates: [],
        closedBy: OWNER_USER,
        closedAt: '2026-11-02T08:41:00.000Z',
      },
    });
    answer = () => ({
      status: 201,
      body: adjustmentOf(9, THEO, NOV1, { amountMinor: 500, correctsStatementId: validated.id }),
    });
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Théo' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajuster' }));
    expect(text(await within(dialog).findByText(/^Il va sur la quinzaine/u))).toBe(
      'Il va sur la quinzaine du 1er au 15 novembre : la prochaine de Théo à valider.',
    );
    fireEvent.change(within(dialog).getByLabelText('Montant'), { target: { value: '5' } });
    fireEvent.change(within(dialog).getByLabelText('Motif'), {
      target: { value: 'Rapport du 28 oct. oublié.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(text(await within(dialog).findByText(/^Il corrige/u))).toBe(
      'Il corrige son relevé du 16 au 31 octobre, qui ne change plus. Un ajustement ne s’annule pas : une erreur se corrige par un autre. Théo le lira avec son relevé.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter l’ajustement' }));
    expect(text(await within(dialog).findByRole('status'))).toBe(
      'Ajustement de +5,00 € pour Théo ajouté sur la quinzaine du 1er au 15 novembre.',
    );
    expect(writes).toEqual([
      {
        path: '/v1/payroll/adjustments',
        body: {
          id: AN_ID,
          memberId: THEO.id,
          amountMinor: 500,
          reason: 'Rapport du 28 oct. oublié.',
          correctsStatementId: validated.id,
        },
      },
    ]);
  });

  it('says to a withdrawal on a member who left that it never brings his total below zero, and never that he will read it (ADR 0072 § 5)', async () => {
    team = MEMBERS.map((one): TeamMember => (one.id === LOU.id ? { ...one, status: 'left' } : one));
    const validated = statementOf(LOU, OCT2, { status: 'validated', canValidate: false });
    periods[OCT2] = periodOf(OCT2, [validated], {
      closing: {
        period: OCT2,
        exchangeRates: [],
        closedBy: OWNER_USER,
        closedAt: '2026-11-02T08:41:00.000Z',
      },
    });
    answer = () => ({
      status: 409,
      body: {
        error: {
          code: 'pay_adjustment_below_zero_conflict',
          message: 'x',
          details: { totalMinor: -1_250, memberId: LOU.id },
          requestId: 'req-1',
        },
      },
    });
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Lou' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajuster' }));
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Retirer' }));
    fireEvent.change(within(dialog).getByLabelText('Montant'), { target: { value: '20' } });
    expect(text(within(dialog).getByText(/^Retiré de son total/u))).toBe(
      'Retiré de son total, −20,00 €. Lou a quitté l’équipe : un retrait qui mettrait son total sous zéro est refusé.',
    );
    expect(
      within(dialog).getByText('Gardé sur son relevé. Jamais le message ni le nom d’un fan.'),
    ).toBeTruthy();
    expect(within(dialog).queryByText(/Lu par le membre/u)).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Motif'), {
      target: { value: 'Pack remboursé après son départ.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    const summary = text(await within(dialog).findByText(/^Il corrige/u));
    expect(summary).toContain('Le motif reste sur son relevé.');
    expect(summary).not.toContain('le lira');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter l’ajustement' }));
    expect(text(await within(dialog).findByRole('alert'))).toBe(
      'Ce retrait ferait passer le total de Lou, qui a quitté l’équipe, à −12,50 € : un membre parti ne finit jamais sous zéro, rien n’a été enregistré.',
    );
  });

  it('says a transfer that waits for a tax residence certificate apart, and offers no « Marquer payé » for it (ADR 0041)', async () => {
    const validatedAt = '2026-11-02T08:41:00.000Z';
    periods[OCT2] = periodOf(
      OCT2,
      [
        statementOf(THEO, OCT2, {
          status: 'validated',
          payableMinor: 10_000,
          totalMinor: 10_000,
          validatedAt,
          payoutBlock: { reason: 'tax_residence_missing', year: '2026' },
        }),
        statementOf(BASILE, OCT2, {
          status: 'validated',
          payableMinor: 20_000,
          totalMinor: 20_000,
          validatedAt,
        }),
        statementOf(LOU, OCT2, { payableMinor: 5_000, totalMinor: 5_000 }),
      ],
      { closing: { period: OCT2, exchangeRates: [], closedBy: OWNER_USER, closedAt: validatedAt } },
    );
    renderPage(OWNER);
    expect(text((await screen.findByText('Reste à envoyer')).nextElementSibling)).toBe('300,00 €');
    // « Dont » right after the amount; what waits for a validation is said apart from it (COUV-01).
    expect(text(screen.getByText(/^Dont/u))).toBe(
      'Dont 100,00 € au versement bloqué (1 relevé) · hors ce montant : 50,00 € encore à valider (1 relevé)',
    );
    expect(text(row('Théo'))).toContain('Versement bloqué : attestation de résidence 2026 absente.');
    expect(within(row('Théo')).getByText('Versement bloqué').className).toContain('rp-chip--warn');
    expect(within(row('Théo')).queryByRole('button', { name: 'Marquer payé' })).toBeNull();
    expect(within(row('Basile')).getByRole('button', { name: 'Marquer payé' })).toBeTruthy();
    // Its statement says why in its foot, with nothing to mark paid.
    fireEvent.click(within(row('Théo')).getByRole('button', { name: 'Théo' }));
    const dialog = await screen.findByRole('dialog');
    expect(text(dialog)).toContain('Versement bloqué : attestation de résidence 2026 absente.');
    expect(within(dialog).queryByRole('button', { name: 'Marquer payé' })).toBeNull();
  });

  it('names what holds an invoice back, and leads the owner to where it is settled (recette EQP-04)', async () => {
    const validatedAt = '2026-11-02T08:41:00.000Z';
    const held = (reason: 'no_mandate' | 'agency_missing') => ({
      status: 'validated' as const,
      payableMinor: 10_000,
      totalMinor: 10_000,
      validatedAt,
      payoutBlock: { reason: 'documents_not_issued' as const, year: null },
      notIssuedReason: reason,
    });
    periods[OCT2] = periodOf(
      OCT2,
      [statementOf(THEO, OCT2, held('no_mandate')), statementOf(BASILE, OCT2, held('agency_missing'))],
      { closing: { period: OCT2, exchangeRates: [], closedBy: OWNER_USER, closedAt: validatedAt } },
    );
    renderPage(OWNER);
    await waitFor(() => row('Théo'));
    expect(text(row('Théo'))).toContain(
      'Versement bloqué : facture pas encore émise, le membre n’a pas encore accepté son mandat de facturation.',
    );
    expect(within(row('Théo')).getByRole('link', { name: 'Ouvrir son dossier' }).getAttribute('href')).toBe(
      `/equipe/membres/${THEO.id}/dossier`,
    );
    // What is the agency's is settled in Réglages › Facturation.
    expect(
      within(row('Basile')).getByRole('link', { name: 'Ouvrir Réglages › Facturation' }).getAttribute('href'),
    ).toBe('/reglages/facturation');
    // The statement says it in its foot, with the same way to settle it.
    fireEvent.click(within(row('Théo')).getByRole('button', { name: 'Théo' }));
    const dialog = await screen.findByRole('dialog');
    expect(text(dialog)).toContain('le membre n’a pas encore accepté son mandat de facturation.');
    expect(within(dialog).getByRole('link', { name: 'Ouvrir son dossier' })).toBeTruthy();
  });

  it('says the server does not answer when the agency’s settings cannot be read, and reads them again (recette EQP-05)', async () => {
    settingsDown = true;
    renderPage(OWNER);
    const said = await screen.findByText(
      'La quinzaine en cours n’a pas pu être lue : réessaie dans un instant.',
    );
    settingsDown = false;
    fireEvent.click(
      within(said.closest('.sc-empty') ?? document.body).getByRole('button', { name: 'Réessayer' }),
    );
    await waitFor(() => row('Théo'));
    expect(screen.queryByText(/Le serveur ne répond pas/u)).toBeNull();
  });

  it('tells a manager why a transfer waits, the way to settle it being the owner’s (recette EQP-04)', async () => {
    periods[OCT2] = periodOf(
      OCT2,
      [
        statementOf(THEO, OCT2, {
          status: 'validated',
          canValidate: false,
          payableMinor: 10_000,
          totalMinor: 10_000,
          validatedAt: '2026-11-02T08:41:00.000Z',
          payoutBlock: { reason: 'documents_not_issued', year: null },
          notIssuedReason: 'identity_unverified',
        }),
      ],
      {
        closing: {
          period: OCT2,
          exchangeRates: null,
          closedBy: OWNER_USER,
          closedAt: '2026-11-02T08:41:00.000Z',
        },
      },
    );
    renderPage(IRIS_ME, `/paie/quinzaine?quinzaine=${OCT2}`);
    await waitFor(() => row('Théo'));
    expect(text(row('Théo'))).toContain(
      'Versement bloqué : facture pas encore émise, son identité attend la vérification du propriétaire dans son dossier.',
    );
    expect(within(row('Théo')).queryByRole('link')).toBeNull();
  });

  it('never offers a manager to mark a statement paid', async () => {
    periods[OCT2] = periodOf(OCT2, [statementOf(THEO, OCT2, { status: 'validated', canValidate: false })], {
      closing: {
        period: OCT2,
        exchangeRates: null,
        closedBy: OWNER_USER,
        closedAt: '2026-11-02T08:41:00.000Z',
      },
    });
    renderPage(IRIS_ME, `/paie/quinzaine?quinzaine=${OCT2}`);
    await waitFor(() => row('Théo'));
    expect(screen.queryByRole('button', { name: 'Marquer payé' })).toBeNull();
    expect(text(screen.getByText(/^Close le/u))).toBe(
      'Close le lundi 2 novembre à 9 h 41 par le propriétaire',
    );
  });

  it('holds a validation five seconds once the period is closed, and reads a statement validated meanwhile again without a word', async () => {
    periods[OCT2] = periodOf(OCT2, [statementOf(BASILE, OCT2)], {
      closing: {
        period: OCT2,
        exchangeRates: [],
        closedBy: OWNER_USER,
        closedAt: '2026-11-02T08:41:00.000Z',
      },
    });
    answer = () => ({ status: 409, body: refusal('commission_statement_status_conflict') });
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Valider (1)' }));
    expect(text(await screen.findByRole('status'))).toContain('Validation du relevé de Basile');
    expect(writes).toEqual([]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(within(row('Basile')).queryByRole('alert')).toBeNull();
    // Recette L08-E08 : said as another validator's, and the period read once more a few seconds later, without a
    // reload, for what he validated just after.
    await waitFor(() => {
      expect(text(screen.getByRole('status'))).toContain('1 relevé était déjà validé par un autre valideur.');
    });
    const periodReads = () => reads.filter((one) => one.includes(OCT2)).length;
    const before = periodReads();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    await waitFor(() => {
      expect(periodReads()).toBeGreaterThan(before);
    });
  });

  it('asks for the password and the code when the confirmation is old, then validates the same statement (EQ-15)', async () => {
    periods[OCT2] = periodOf(OCT2, [statementOf(BASILE, OCT2)], {
      closing: {
        period: OCT2,
        exchangeRates: [],
        closedBy: OWNER_USER,
        closedAt: '2026-11-02T08:41:00.000Z',
      },
    });
    let fresh = false;
    answer = () =>
      fresh
        ? { status: 200, body: statementOf(BASILE, OCT2, { status: 'validated', canValidate: false }) }
        : { status: 403, body: refusal('reauthentication_forbidden') };
    confirmIdentity.mockImplementation(() => {
      fresh = true;
      return Promise.resolve('ok');
    });
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Valider (1)' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    // The island says it first, alone: a dialog opened beside it would sit under it on a phone.
    const island = (await screen.findByText('Pas encore validé')).closest('.rp-island');
    if (!(island instanceof HTMLElement)) throw new Error('no island');
    expect(screen.queryByRole('dialog', { name: 'Valider les relevés' })).toBeNull();
    fireEvent.click(within(island).getByRole('button', { name: 'Confirmer' }));
    const dialog = await screen.findByRole('dialog', { name: 'Valider les relevés' });
    expect(screen.queryByText('Pas encore validé')).toBeNull();
    expect(
      within(dialog).getByText('Ce geste touche à l’argent : confirme ton mot de passe et ton code.'),
    ).toBeTruthy();
    // Never a stop: nothing was refused, the password and the code are asked.
    expect(screen.queryAllByRole('alert').some((one) => one.classList.contains('rp-notice'))).toBe(false);
    fireEvent.change(within(dialog).getByLabelText('Mot de passe'), {
      target: { value: 'mot-de-passe-invente' },
    });
    fireEvent.change(within(dialog).getByLabelText('Code à 6 chiffres ou de secours'), {
      target: { value: '123456' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer' }));
    // Held again as any validation, then sent.
    expect(text(await screen.findByRole('status'))).toContain('Validation du relevé de Basile');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await waitFor(() => {
      expect(writes).toHaveLength(2);
    });
    expect(writes[1]).toEqual(writes[0]);
  });

  it('keeps saying a stop after a validation that passed: the server down after Basile, the others wait', async () => {
    const closing = {
      period: OCT2,
      exchangeRates: [],
      closedBy: OWNER_USER,
      closedAt: '2026-11-02T08:41:00.000Z',
    };
    periods[OCT2] = endedOctober({ closing });
    answer = (path) => {
      if (!path.includes(statementOf(BASILE, OCT2).id)) return { status: 503, body: null };
      const validated = statementOf(BASILE, OCT2, { status: 'validated', canValidate: false });
      const october = periods[OCT2];
      if (october !== undefined && october !== 'down')
        periods[OCT2] = {
          ...october,
          statements: october.statements.map((one) => (one.id === validated.id ? validated : one)),
        };
      return { status: 200, body: validated };
    };
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Valider (4)' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await waitFor(() => {
      expect(text(screen.getAllByRole('alert').find((one) => one.classList.contains('rp-island')))).toContain(
        '1 validé, 3 non validés',
      );
    });
    // The period read again shows Basile validated, and the stop still holds: nothing more is offered to validate.
    expect(within(row('Basile')).getByText('Validé')).toBeTruthy();
    const stop = screen.getAllByRole('alert').find((one) => one.classList.contains('rp-notice'));
    expect(text(stop)).toContain('Le serveur ne répond pas : rien n’a été enregistré.');
    expect(screen.queryByRole('button', { name: /^Valider/u })).toBeNull();
  });

  it('exports the period, its file kept a minute for the browser to save it', async () => {
    const files: Blob[] = [];
    const revoked: string[] = [];
    const saved = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL(file: Blob): string {
          files.push(file);
          return 'blob:releves';
        }
        static override revokeObjectURL(url: string): void {
          revoked.push(url);
        }
      },
    );
    try {
      renderPage(OWNER);
      fireEvent.click(await screen.findByRole('button', { name: 'Exporter (CSV)' }));
      expect(saved).toHaveBeenCalledTimes(1);
      // UTF-8 with its mark, for the spreadsheet: « Théo » stays « Théo ».
      const bytes = new Uint8Array((await files[0]?.arrayBuffer()) ?? new ArrayBuffer(0));
      expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect(new TextDecoder().decode(bytes).startsWith('Membre;Compte;Devise')).toBe(true);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(59_000);
      });
      expect(revoked).toEqual([]);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(revoked).toEqual(['blob:releves']);
    } finally {
      saved.mockRestore();
    }
  });

  it('splits the sales in the design system’s bar, each creator in a colour of her own, in the bar and its legend', async () => {
    const accounts = ['Mia', 'Zoé', 'Ana'].map((creatorName, index) => ({
      id: payId(21 + index),
      creatorId: payId(31 + index),
      creatorName,
      platform: 'reveal',
      handle: creatorName.toLowerCase(),
      archived: false,
    }));
    rules = {
      ...PAY_RULES,
      accounts: [
        ...PAY_RULES.accounts,
        ...accounts.map((account) => ({ account, rules: [], checkedPeriod: null })),
      ],
    };
    const lines = [NORA_REVEAL.id, LEA_ONLYFANS.id, ...accounts.map((account) => account.id)].map(
      (id, index) => euroLine({ platformAccountId: id, netMinor: (5 - index) * 1_000 }),
    );
    periods[OCT2] = periodOf(OCT2, [statementOf(THEO, OCT2, { lines })]);
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const fold = (await screen.findByText('Par créatrice')).parentElement;
    const parts = [...(fold?.querySelectorAll('.nv-split__part') ?? [])];
    const keys = [...(fold?.querySelectorAll('.nv-legend__key') ?? [])];
    const colour = (element: Element) =>
      element instanceof HTMLElement ? element.style.getPropertyValue('--_c') : '';
    // Five creators, four parts: the two smallest in « Autres ».
    expect([...(fold?.querySelectorAll('.nv-legend__item') ?? [])].map((item) => text(item))).toEqual([
      'Nora Vidal 33 %',
      'Léa 27 %',
      'Mia 20 %',
      'Autres 20 %',
    ]);
    expect(new Set(parts.map(colour)).size).toBe(4);
    expect(keys.map(colour)).toEqual(parts.map(colour));
    expect(
      parts.map((part) => (part instanceof HTMLElement ? part.style.getPropertyValue('--nv-w') : '')),
    ).toEqual(['33.33%', '26.67%', '20%', '20%']);
  });

  it('says the server does not answer, never an empty period', async () => {
    periods[OCT2] = 'down';
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    expect(
      await screen.findByText('La quinzaine n’a pas pu être lue : réessaie dans un instant.'),
    ).toBeTruthy();
  });

  it('says a period before the team’s first closing is closed without a statement, never paid', async () => {
    // Pay never wrote it: no window, so the server never says it has ended either.
    periods[OCT1] = periodOf(OCT1, [], { window: null, ended: false, beforeFirstClosing: true });
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT1}`);
    expect(
      await screen.findByText('Avant la première clôture de l’équipe : la quinzaine est close sans relevé.'),
    ).toBeTruthy();
    expect(screen.getByText('Aucun relevé avant la première clôture.')).toBeTruthy();
    expect(screen.queryByText('Payée')).toBeNull();
    // No sum, ended or running: there is nothing to sum, ever.
    expect(screen.queryByText(/pour la quinzaine|Net de l’équipe/u)).toBeNull();
    expect(screen.queryByText('À ce jour, membre par membre')).toBeNull();
  });

  it('shows a running period’s net and where its pace leads, with nothing to validate', async () => {
    // Thursday 5 November at midnight in Paris: five days of fifteen gone.
    vi.setSystemTime(new Date('2026-11-05T23:00:00Z'));
    // The server's forecast: 500 € in five days, three times as much at the end.
    periods[NOV1] = periodOf(NOV1, [statementOf(THEO, NOV1, { netMinor: 50_000 })], {
      pace: { lateNetMinor: 0, forecastNetMinor: 150_000, goal: null },
    });
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${NOV1}`);
    expect(await screen.findByText('Net de l’équipe à ce jour')).toBeTruthy();
    // The forecast is a figure of its own, in whole euros, said once.
    expect(text(screen.getByText('Prévision de fin').nextElementSibling)).toBe('1 500 €');
    expect(screen.queryByText(/À ce rythme/u)).toBeNull();
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Valider/u })).toBeNull();
  });

  it('says a running period follows the sales read once a statement counts them, the reports alone otherwise (recette paie)', async () => {
    vi.setSystemTime(new Date('2026-11-05T23:00:00Z'));
    periods[NOV1] = periodOf(NOV1, [statementOf(THEO, NOV1, { netMinor: 50_000 })]);
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${NOV1}`);
    expect(await screen.findByText(/^Les relevés se calculent à chaque rapport validé\./u)).toBeTruthy();
    cleanup();
    const onNet = euroLine({
      vatBps: 0,
      platformFeeBps: 0,
      grossMinor: 8_500,
      grossEurMinor: 8_500,
      exclVatMinor: 8_500,
      shiftReportIds: [],
      base: 'platform_net',
      countedSales: { sales: 3, refunds: 1, late: 0, lateNetMinor: 0 },
    });
    periods[NOV1] = periodOf(NOV1, [statementOf(THEO, NOV1, { lines: [onNet] })]);
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${NOV1}`);
    expect(
      await screen.findByText(/^Les relevés se calculent à chaque vente lue et à chaque rapport validé\./u),
    ).toBeTruthy();
  });

  it('reads the share of the goal and where it heads from the server, never from the net', async () => {
    vi.setSystemTime(new Date('2026-11-05T23:00:00Z'));
    // The server's shares on a 1 500 € goal: 33 % reached, 100 % forecast; the screen recomputes neither.
    periods[NOV1] = periodOf(NOV1, [statementOf(THEO, NOV1, { netMinor: 50_000 })], {
      collectiveGoal: goalOf(NOV1),
      pace: {
        lateNetMinor: 0,
        forecastNetMinor: 150_000,
        goal: { reachedBps: 3_333, forecastReachedBps: 10_000 },
      },
    });
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${NOV1}`);
    const goal = (await screen.findByText('Objectif collectif')).closest('.py-fig');
    expect(text(goal?.querySelector('.py-fig__value'))).toBe('33 %');
    expect(text(goal?.querySelector('.py-fig__note'))).toBe(
      'prévu 100 % : palier 100 %, +25,00 € par chatteur',
    );
  });
});

describe('Paie › Quinzaine › Ventes en attente (CRM-03 lot b4b)', () => {
  const panel = async (): Promise<HTMLElement> => {
    const found = (await screen.findByText('Ventes en attente')).closest('section');
    if (found === null) throw new Error('No panel of held sales');
    return found;
  };
  const card = (inside: HTMLElement, what: RegExp): HTMLElement => {
    const found = within(inside).getByText(what).closest('li');
    if (found === null) throw new Error(`No card for ${String(what)}`);
    return found;
  };

  it('shows nothing while the period holds no sale', async () => {
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    await screen.findByRole('button', { name: 'Théo' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(screen.queryByText('Ventes en attente')).toBeNull();
  });

  it('lists what waits and what was decided, why, and the gestures each one offers', async () => {
    held[OCT2] = [
      heldSaleOf(),
      heldSaleOf({
        platformSaleId: 'vente-2',
        memberId: null,
        platformChatterId: 'chatter-new',
        reason: 'chatter_unlinked',
        outcomes: ['exclude'],
        netMinor: 2_500,
      }),
      heldSaleOf({ platformSaleId: 'vente-3', reason: null, decision: 'exclude', outcomes: ['withdraw'] }),
    ];
    revealTeam = [{ platformChatterId: 'chatter-new', firstName: 'Camille', lastName: 'Essai' }];
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panel();
    expect(text(list)).toContain('2 attendent une décision · 1 décidée');
    expect(text(list)).toContain('Elles n’empêchent pas la clôture');

    const offShift = card(list, /^Théo n’était ni en poste/u);
    expect(text(offShift)).toContain('Nora Vidal · @nora sur Reveal');
    expect(text(offShift)).toContain('Vente du mercredi 28 octobre à 22 h · chatteur Théo');
    expect(text(offShift)).toContain('+42,00 €');
    expect(within(offShift).getByText('En attente').className).toContain('rp-chip--warn');
    expect(within(offShift).getByRole('button', { name: 'Compter pour Théo' })).toBeTruthy();
    expect(within(offShift).getByRole('button', { name: 'Écarter' })).toBeTruthy();

    const unlinked = card(list, /^Son chatteur sur Reveal n’est relié à aucun membre/u);
    await waitFor(() => {
      expect(text(unlinked)).toContain(
        'Vente du mercredi 28 octobre à 22 h · chatteur non relié · Camille Essai',
      );
    });
    expect(text(unlinked)).toContain('relie-le dans Équipe › Comptes Reveal');
    expect(within(unlinked).queryByRole('button', { name: /^Compter/u })).toBeNull();

    const excluded = card(list, /^Écartée$/u);
    expect(within(excluded).getByRole('button', { name: 'Retirer la décision' })).toBeTruthy();
  });

  it('says the Reveal account of a sale not linked when the team does not name it, and no account for none', async () => {
    held[OCT2] = [
      heldSaleOf({
        platformSaleId: 'vente-2',
        memberId: null,
        platformChatterId: 'chatter-gone',
        reason: 'chatter_unlinked',
        outcomes: ['exclude'],
      }),
      heldSaleOf({
        platformSaleId: 'vente-4',
        memberId: null,
        platformChatterId: null,
        reason: 'chatter_unlinked',
        outcomes: ['exclude'],
      }),
    ];
    revealTeam = [{ platformChatterId: 'chatter-new', firstName: 'Camille', lastName: 'Essai' }];
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panel();
    await waitFor(() => {
      expect(text(list)).toContain('· compte Reveal non relié');
    });
    expect(text(list)).toContain('· chatteur non relié');
    expect(text(list)).not.toContain('Camille Essai');
  });

  it('says the Reveal account of a sale not linked when the team list is refused', async () => {
    held[OCT2] = [
      heldSaleOf({
        platformSaleId: 'vente-2',
        memberId: null,
        platformChatterId: 'chatter-new',
        reason: 'chatter_unlinked',
        outcomes: ['exclude'],
      }),
    ];
    revealTeam = 'down';
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panel();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(text(list)).toContain('Vente du mercredi 28 octobre à 22 h · compte Reveal non relié');
  });

  it('reads the Reveal team once to name an account, not again on each return to the tab (relecture Équipe de #695)', async () => {
    held[OCT2] = [
      heldSaleOf({
        platformSaleId: 'vente-2',
        memberId: null,
        platformChatterId: 'chatter-new',
        reason: 'chatter_unlinked',
        outcomes: ['exclude'],
      }),
    ];
    revealTeam = [{ platformChatterId: 'chatter-new', firstName: 'Camille', lastName: 'Essai' }];
    const teamReads = () =>
      vi
        .mocked(fetch)
        .mock.calls.filter(
          ([input]) => typeof input === 'string' && input.includes('/v1/settings/sales-feeds/reveal/team'),
        ).length;
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panel();
    await waitFor(() => {
      expect(text(list)).toContain('chatteur non relié · Camille Essai');
    });
    expect(teamReads()).toBe(1);
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(teamReads()).toBe(1);
    focusManager.setFocused(undefined);
  });

  it('says the day a member left on a sale made after it, which still waits for a decision (Charles, 11/11)', async () => {
    held[OCT2] = [heldSaleOf({ memberLeftOn: '2026-10-26' })];
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panel();
    const departed = card(list, /^Théo a quitté l’équipe le lundi 26 octobre, avant cette vente/u);
    expect(text(departed)).toContain('Comptée, elle va sur son relevé final, sans minimum de versement.');
    expect(within(departed).getByRole('button', { name: 'Compter pour Théo' })).toBeTruthy();
    expect(within(departed).getByRole('button', { name: 'Écarter' })).toBeTruthy();
  });

  it('counts a sale for its member after reading it again, with a note, then reads the list again', async () => {
    held[OCT2] = [heldSaleOf()];
    answer = () => ({
      status: 201,
      body: {
        id: payId(900),
        platform: 'reveal',
        platformSaleId: 'vente-1',
        revision: 1,
        platformAccountId: payId(11),
        outcome: 'count',
        reason: 'off_shift',
        memberId: THEO.id,
        recipientMemberId: null,
        shareBp: null,
        excludeReason: null,
        note: 'Shift prolongé d’une heure.',
        decidedBy: OWNER_USER,
        createdAt: '2026-11-02T09:00:00.000Z',
      },
    });
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Compter pour Théo' }));
    const dialog = await screen.findByRole('dialog');
    expect(text(dialog)).toContain('Compter cette vente pour Théo ?');
    expect(text(dialog)).toContain('Elle va sur son relevé, ses remboursements avec elle.');
    expect(writes).toEqual([]);

    fireEvent.change(within(dialog).getByLabelText('Note (facultatif)'), {
      target: { value: '  Shift prolongé d’une heure.  ' },
    });
    held[OCT2] = [heldSaleOf({ decision: 'count', outcomes: ['exclude', 'withdraw'] })];
    fireEvent.click(within(dialog).getByRole('button', { name: 'Compter pour Théo' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(writes).toEqual([
      {
        path: '/v1/payroll/sale-decisions',
        body: {
          id: AN_ID,
          period: OCT2,
          platform: 'reveal',
          platformSaleId: 'vente-1',
          outcome: 'count',
          note: 'Shift prolongé d’une heure.',
          recipientMemberId: null,
          shareBp: null,
          excludeReason: null,
        },
      },
    ]);
    expect(await within(await panel()).findByText('Comptée pour Théo')).toBeTruthy();
  });

  it('says a refusal in the dialog, keeps the same id to send again, and reads the list again when it moved', async () => {
    held[OCT2] = [heldSaleOf()];
    answer = () => ({ status: 404, body: refusal('pay_sale_not_found') });
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Écarter' }));
    const dialog = await screen.findByRole('dialog');
    // ADR 0101 § 8: « Écarter » asks why first, the agent decisive or another reason.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Écarter' }));
    expect(text(dialog)).toContain('Choisis une raison.');
    expect(writes).toEqual([]);
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Lyah a été décisive' }));
    expect(text(dialog)).toContain('La vente comptera pour Lyah dans le Dashboard, jamais en paie');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Écarter' }));
    expect(text(await within(dialog).findByRole('alert'))).toBe(
      'Cette vente n’attend plus de décision dans cette quinzaine : la liste est relue.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Écarter' }));
    await waitFor(() => {
      expect(writes).toHaveLength(2);
    });
    const [first, second] = writes.map((one) => JSON.stringify(one.body));
    expect(second).toBe(first);
    expect(writes[0]?.body).toMatchObject({
      outcome: 'exclude',
      note: null,
      excludeReason: 'agent_decisive',
    });
  });

  it('says a list it could not read, never an empty one, and reads it again on « Réessayer »', async () => {
    held[OCT2] = 'down';
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panel();
    expect(
      await within(list).findByText(
        'La liste des ventes en attente n’a pas pu être lue : réessaie dans un instant.',
      ),
    ).toBeTruthy();
    held[OCT2] = [heldSaleOf()];
    fireEvent.click(within(list).getByRole('button', { name: 'Réessayer' }));
    expect(await within(await panel()).findByText('1 attend une décision')).toBeTruthy();
  });

  it('never asks for the list for a member the server would refuse, a manager on leave', async () => {
    held[OCT2] = [heldSaleOf()];
    renderPage(
      { ...IRIS_ME, team: { role: 'manager', status: 'on_leave' }, teamScope: 'self' },
      `/paie/quinzaine?quinzaine=${OCT2}`,
    );
    await screen.findByRole('button', { name: 'Théo' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    const asked = vi
      .mocked(fetch)
      .mock.calls.map(([input]) =>
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      );
    expect(asked.some((one) => one.endsWith('/held-sales'))).toBe(false);
    expect(screen.queryByText('Ventes en attente')).toBeNull();
  });

  it('names its sale to each gesture, for a screen reader out of the list', async () => {
    held[OCT2] = [heldSaleOf()];
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const count = within(await panel()).getByRole('button', { name: 'Compter pour Théo' });
    const described = (count.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => text(document.getElementById(id)));
    expect(described).toEqual([
      'Nora Vidal · @nora sur Reveal',
      'Vente du mercredi 28 octobre à 22 h · chatteur Théo',
      '+42,00 €',
    ]);
  });

  it('shows a paid line its chatter signalled, with their note, and only « Écarter » (CRM-03 lot b4c)', async () => {
    held[OCT2] = [
      heldSaleOf({
        reason: null,
        outcomes: ['exclude'],
        signal: {
          memberId: THEO.id,
          note: 'Vendue pendant le shift de Lou',
          signalledAt: '2026-10-29T08:00:00.000Z',
        },
      }),
    ];
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panel();
    expect(text(list)).toContain(
      'Une vente signalée par son chatteur compte pour lui tant qu’elle n’est pas écartée.',
    );
    const signalled = card(list, /^Signalée par Théo/u);
    expect(text(signalled)).toContain(
      'Signalée par Théo : ce n’est pas sa vente. « Vendue pendant le shift de Lou »',
    );
    expect(within(signalled).getByText('Signalée').className).toContain('rp-chip--warn');
    expect(within(signalled).getAllByRole('button').map(text)).toEqual(['D’où elle vient', 'Écarter']);
  });

  it('leaves a sale of the reader’s own chatter to another member', async () => {
    held[OCT2] = [heldSaleOf({ memberId: IRIS.id })];
    renderPage(IRIS_ME, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panel();
    expect(text(list)).toContain('C’est une vente de ton chatteur : un autre membre en décide.');
    expect(within(list).queryByRole('button', { name: /^Compter|^Écarter/u })).toBeNull();
  });

  it('says a refund line in its own words: its chip, its gesture and the reader’s own chatter', async () => {
    const refund = {
      event: 'refund' as const,
      occurredAt: '2026-10-30T09:15:00.000Z',
      netMinor: -4_200,
    };
    held[OCT2] = [
      heldSaleOf({ ...refund, reason: null, decision: 'exclude', outcomes: ['withdraw'] }),
      heldSaleOf({ ...refund, platformSaleId: 'vente-2', memberId: IRIS.id }),
    ];
    renderPage(IRIS_ME, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panel();
    expect(text(list)).toContain('C’est un remboursement de ton chatteur : un autre membre en décide.');
    const excluded = card(list, /^Écarté$/u);
    fireEvent.click(within(excluded).getByRole('button', { name: 'Retirer la décision' }));
    const dialog = await screen.findByRole('dialog');
    expect(text(dialog)).toContain(
      'Le remboursement suit de nouveau les règles : il se déduit des ventes de Théo.',
    );
  });
});

describe('Paie › Quinzaine › Donner une vente (ADR 0101)', () => {
  const NOTE = 'Il a relancé le fan et l’a convaincu';
  const panelNamed = async (name: string): Promise<HTMLElement> => {
    const found = (await screen.findByText(name)).closest('details, section');
    if (!(found instanceof HTMLElement)) throw new Error(`No panel ${name}`);
    return found;
  };
  const given = (shareBp: number) => ({ recipientMemberId: BASILE.id, shareBp, note: NOTE });

  it('gives a held sale to the member on shift, whole by default, or shared on one bar with its parts', async () => {
    held[OCT2] = [heldSaleOf({ outcomes: ['count', 'exclude', 'give'], recipients: [BASILE.id] })];
    answer = () => ({
      status: 201,
      body: {
        id: payId(901),
        platform: 'reveal',
        platformSaleId: 'vente-1',
        revision: 1,
        platformAccountId: payId(11),
        outcome: 'give',
        reason: 'off_shift',
        memberId: THEO.id,
        recipientMemberId: BASILE.id,
        shareBp: 4_000,
        excludeReason: null,
        note: NOTE,
        decidedBy: OWNER_USER,
        createdAt: '2026-11-02T09:00:00.000Z',
      },
    });
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    fireEvent.click(within(await panelNamed('Ventes en attente')).getByRole('button', { name: 'Donner à…' }));
    const dialog = await screen.findByRole('dialog');
    expect(text(dialog)).toContain('Donner cette vente');
    expect(text(dialog)).toContain('vendue par Théo');
    // The one member on shift is chosen, the whole sale by default.
    expect(within(dialog).getByRole('radio', { name: 'Basile' }).getAttribute('aria-checked')).toBe('true');
    expect(within(dialog).getByRole('radio', { name: 'Toute la vente' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    // Why is required: nothing is sent without it.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Donner à Basile' }));
    expect(text(dialog)).toContain('Obligatoire : les deux membres la liront sur leur relevé.');
    expect(writes).toEqual([]);

    fireEvent.change(within(dialog).getByLabelText('Pourquoi ce membre a été décisif'), {
      target: { value: `  ${NOTE}  ` },
    });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Partager' }));
    const bar = within(dialog).getByRole('slider');
    expect(bar.getAttribute('aria-valuetext')?.replace(NBSP, ' ')).toBe('Basile 50 %, Théo 50 %');
    expect(text(dialog)).toContain('Basile 50 %21,00 €');
    fireEvent.keyDown(bar, { key: 'ArrowLeft' });
    expect(bar.getAttribute('aria-valuetext')?.replace(NBSP, ' ')).toBe('Basile 40 %, Théo 60 %');
    expect(text(dialog)).toContain('Basile 40 %16,80 €');
    expect(text(dialog)).toContain('Théo 60 %25,20 €');
    fireEvent.keyDown(bar, { key: 'Home' });
    expect(bar.getAttribute('aria-valuenow')).toBe('10');
    fireEvent.click(within(dialog).getByRole('button', { name: '50/50' }));
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    fireEvent.keyDown(bar, { key: 'ArrowDown' });

    held[OCT2] = [
      heldSaleOf({
        decision: 'give',
        given: given(4_000),
        outcomes: ['count', 'exclude', 'give', 'withdraw'],
        recipients: [BASILE.id],
      }),
    ];
    fireEvent.click(within(dialog).getByRole('button', { name: 'Partager avec Basile' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(writes).toEqual([
      {
        path: '/v1/payroll/sale-decisions',
        body: {
          id: AN_ID,
          period: OCT2,
          platform: 'reveal',
          platformSaleId: 'vente-1',
          outcome: 'give',
          note: NOTE,
          recipientMemberId: BASILE.id,
          shareBp: 4_000,
          excludeReason: null,
        },
      },
    ]);
    const list = await panelNamed('Ventes en attente');
    expect(text(await within(list).findByText(/Partagée avec Basile/u))).toBe('Partagée avec Basile : 40 %');
    expect(text(list)).toContain(`Pourquoi : « ${NOTE} »`);
  });

  it('opens where a sale comes from, reads it then only, and goes from there to « Donner à… »', async () => {
    held[OCT2] = [heldSaleOf({ outcomes: ['count', 'exclude', 'give'], recipients: [BASILE.id] })];
    proof = {
      platform: 'reveal',
      platformSaleId: 'vente-1',
      saleType: 'ppv',
      paidAt: '2026-10-20T20:47:00.000Z',
      missing: null,
      conversation: { id: payId(700), creatorId: payId(701), fanName: 'Fan inventé' },
      talks: [
        {
          by: { kind: 'member', memberId: BASILE.id },
          messages: 12,
          from: '2026-10-20T19:10:00.000Z',
          to: '2026-10-20T20:28:00.000Z',
        },
      ],
      send: null,
      onShift: [BASILE.id],
    };
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const panel = await panelNamed('Ventes en attente');
    expect(reads.some((one) => one.includes('sale-proof'))).toBe(false);
    fireEvent.click(within(panel).getByRole('button', { name: 'D’où elle vient' }));
    const dialog = await screen.findByRole('dialog', { name: /D’où vient cette vente/u });
    expect(await within(dialog).findByText('Basile lui parle')).toBeTruthy();
    expect(text(dialog)).toContain('Message introuvable');
    expect(text(dialog)).toContain('Fan inventé paie');
    expect(text(dialog)).toContain('Dans la paieÀ décider sur sa carte');
    expect(reads).toContain(`/v1/payroll/periods/${OCT2}/sale-proof?platform=reveal&platformSaleId=vente-1`);
    expect(within(dialog).getByRole('link', { name: 'Voir la conversation' }).getAttribute('href')).toContain(
      payId(700),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Donner à…' }));
    expect(await screen.findByRole('dialog', { name: /Donner cette vente/u })).toBeTruthy();
    expect(writes).toEqual([]);
  });

  it('hides « Donner à… » while nobody may receive the sale', async () => {
    held[OCT2] = [heldSaleOf({ outcomes: ['count', 'exclude', 'give'], recipients: [] })];
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    const list = await panelNamed('Ventes en attente');
    expect(within(list).getAllByRole('button').map(text)).toEqual([
      'D’où elle vient',
      'Compter pour Théo',
      'Écarter',
    ]);
  });

  it('shows in the open sheet the sale read again after a refusal, its recipients as they are now', async () => {
    held[OCT2] = [heldSaleOf({ outcomes: ['count', 'exclude', 'give'], recipients: [BASILE.id] })];
    answer = () => {
      // Basile's shift was moved meanwhile: only Lou was on shift at the sale's instant.
      held[OCT2] = [heldSaleOf({ outcomes: ['count', 'exclude', 'give'], recipients: [LOU.id] })];
      return { status: 409, body: refusal('pay_sale_recipient_conflict') };
    };
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT2}`);
    fireEvent.click(within(await panelNamed('Ventes en attente')).getByRole('button', { name: 'Donner à…' }));
    const dialog = await screen.findByRole('dialog');
    const group = within(dialog).getByRole('radiogroup', { name: 'À qui' });
    // The hint, and the error it turns into, is read with the choice.
    expect(document.getElementById(group.getAttribute('aria-describedby') ?? '')?.textContent).toContain(
      'Seuls les membres en poste',
    );
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: NOTE } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Donner à Basile' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    await waitFor(() => {
      expect(within(dialog).queryByRole('radio', { name: 'Basile' })).toBeNull();
    });
    expect(within(dialog).getByRole('radio', { name: 'Lou' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Donner' }));
    expect(text(dialog)).toContain('Choisis le membre qui a convaincu le fan.');
  });

  it('finds a sale by its day, the agent’s too, gives it whole, and goes no further than the period and today', async () => {
    const bot = heldSaleOf({
      platformSaleId: 'vente-ia',
      occurredAt: '2026-11-02T07:30:00.000Z',
      saleOccurredAt: '2026-11-02T07:30:00.000Z',
      salePeriod: PayPeriodSchema.parse(NOV1),
      memberId: null,
      platformChatterId: 'chatter-bot',
      byAgent: true,
      reason: null,
      outcomes: ['give'],
      recipients: [BASILE.id, LOU.id],
    });
    toGive[`${NOV1} 2026-11-02`] = [bot];
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${NOV1}`);
    const panel = await panelNamed('Donner une vente');
    expect(text(within(panel).getByText(/Aujourd’hui/u))).toBe('Aujourd’hui · lundi 2 novembre');
    expect(within(panel).getByRole('button', { name: 'Jour suivant' })).toHaveProperty('disabled', true);
    const card = await within(panel).findByText(/vendue par/u);
    expect(text(card)).toContain('vendue par Lyah');
    // In a list of sales the gesture stays plain: red is for the one a held line waits for.
    expect(within(panel).getByRole('button', { name: 'Donner à…' }).className).toContain('nv-btn--plain');
    fireEvent.click(within(panel).getByRole('button', { name: 'Donner à…' }));
    const dialog = await screen.findByRole('dialog');
    // Two members on shift: none is chosen for the validator; an agent's sale is never shared.
    expect(
      within(dialog)
        .getAllByRole('radio')
        .map((one) => one.getAttribute('aria-checked')),
    ).toEqual(['false', 'false']);
    expect(within(dialog).queryByRole('radio', { name: 'Partager' })).toBeNull();
    expect(text(dialog)).toContain('Une vente de Lyah se donne entière : elle ne se partage pas.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Donner' }));
    expect(text(dialog)).toContain('Choisis le membre qui a convaincu le fan.');
    expect(text(dialog)).toContain('Obligatoire : le membre la lira sur son relevé.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));

    fireEvent.click(within(panel).getByRole('button', { name: 'Jour précédent' }));
    expect(await within(panel).findByText('Aucune vente à donner ce jour-là.')).toBeTruthy();
    expect(text(panel)).toContain('Dimanche 1er novembre');
    expect(within(panel).getByRole('button', { name: 'Jour précédent' })).toHaveProperty('disabled', true);
    expect(reads).toContain(`/v1/payroll/periods/${NOV1}/sales-to-give?day=2026-11-01`);
  });

  it('tells a Mass DM from an ordinary sale of the same day, and counts it by hand only', async () => {
    const at = {
      occurredAt: '2026-11-02T07:30:00.000Z',
      saleOccurredAt: '2026-11-02T07:30:00.000Z',
      salePeriod: PayPeriodSchema.parse(NOV1),
      reason: null,
    };
    toGive[`${NOV1} 2026-11-02`] = [
      heldSaleOf({
        ...at,
        platformSaleId: 'vente-ppv',
        outcomes: ['exclude', 'give'],
        recipients: [LOU.id],
      }),
      heldSaleOf({ ...at, platformSaleId: 'vente-dm', saleType: 'mass_dm', outcomes: ['count'] }),
    ];
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${NOV1}`);
    const panel = await panelNamed('Donner une vente');
    const said = await within(panel).findAllByText('Mass DM : ne compte pour personne.');
    expect(said).toHaveLength(1);
    const count = within(panel).getByRole('button', { name: 'Compter pour Théo' });
    expect(said[0]?.closest('li')?.contains(count)).toBe(true);
    expect(count.className).toContain('nv-btn--plain');
  });

  it('shows the owner how many sales each validator gave in the month, never a manager', async () => {
    giftCounts = [
      { decidedBy: IRIS.userId, given: 3, shared: 2 },
      { decidedBy: OWNER.id, given: 1, shared: 0 },
    ];
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${NOV1}`);
    const panel = await panelNamed('Donner une vente');
    expect(await within(panel).findByText('Ventes données en novembre')).toBeTruthy();
    expect(within(panel).getAllByRole('listitem').map(text)).toEqual([
      'Iris : 3 ventes données, dont 2 partagées',
      'Toi : 1 vente donnée',
    ]);
    cleanup();
    reads.length = 0;
    renderPage(IRIS_ME, `/paie/quinzaine?quinzaine=${NOV1}`);
    const forIris = await panelNamed('Donner une vente');
    await within(forIris).findByText('Aucune vente à donner ce jour-là.');
    expect(within(forIris).queryByText('Ventes données en novembre')).toBeNull();
    expect(reads.some((path) => path.endsWith('/sale-gifts'))).toBe(false);
  });

  it('shows no panel on a closed period', async () => {
    renderPage(OWNER, `/paie/quinzaine?quinzaine=${OCT1}`);
    await screen.findByRole('button', { name: 'Théo' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(screen.queryByText('Donner une vente')).toBeNull();
  });
});

function report(n: number, memberId: string) {
  return {
    id: payId(500 + n),
    shiftId: payId(600 + n),
    creatorId: payId(2),
    platformAccountId: payId(11),
    memberId,
    period: OCT2,
    correctsId: null,
    amount: { amountMinor: 10_000, currency: 'EUR' },
    comment: null,
    incident: null,
    version: 1,
    byAgency: false,
    reviewKind: null,
    earningsSource: 'declared',
    explanation: null,
    check: null,
    canReview: true,
    submittedAt: '2026-10-31T22:00:00.000Z',
    reviewedAt: null,
    reviewNote: null,
    createdAt: '2026-10-31T22:00:00.000Z',
  };
}
