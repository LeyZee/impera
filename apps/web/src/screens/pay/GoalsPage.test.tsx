// @vitest-environment jsdom
import type { Me, PayrollPeriod } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GoalsPage } from './GoalsPage';

import { parsePaySearch } from '@/payroll/model';
import {
  BASILE,
  goalOf,
  IRIS_ME,
  MEMBERS,
  NOV1,
  NOV2,
  OCT2,
  OWNER,
  OWNER_USER,
  PAY_RULES,
  periodOf,
  SCHEDULING_SETTINGS,
  statementOf,
  summaryFor,
  THEO,
  tierSetOf,
} from '@/test/pay';

const DEC1 = '2026-12-01';

vi.mock('@/scheduling/time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/scheduling/time')>()),
  readerZone: () => 'Europe/Paris',
}));

const NBSP = /[\u00a0\u202f]/gu;
const text = (element: Element | null | undefined): string => (element?.textContent ?? '').replace(NBSP, ' ');
const refusal = (code: string, details: Record<string, unknown> = {}) => ({
  error: { code, message: code, details, requestId: 'req-1' },
});
/** A goal's or a set's id, made by the screen. */
const AN_ID: unknown = expect.any(String);

let periods: Record<string, PayrollPeriod>;
let answer: (path: string) => { status: number; body: unknown };
const writes: { path: string; body: unknown }[] = [];

const CLOSED = {
  period: OCT2,
  exchangeRates: [],
  closedBy: OWNER_USER,
  closedAt: '2026-11-02T08:41:00.000Z',
};
const TIERS = tierSetOf(1, '2026-10-01');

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
      const period = /^\/v1\/payroll\/periods\/(.+)$/u.exec(url.pathname)?.[1];
      if (period !== undefined) return json(periods[period] ?? periodOf(period, [], { window: null }));
      switch (url.pathname) {
        case '/v1/payroll/periods':
          return json({
            items: Object.values(periods)
              .filter((one) => one.statements.length > 0)
              .toSorted((a, b) => b.period.localeCompare(a.period))
              .map(summaryFor),
            nextCursor: null,
          });
        case '/v1/scheduling/settings':
          return json(SCHEDULING_SETTINGS);
        case '/v1/team/members':
          return json({ members: MEMBERS });
        case '/v1/team/pay-rules':
          return json(PAY_RULES);
        default:
          return json(null, 404);
      }
    }),
  );
}

/** The quinzaine these tests read, chosen as the tabs carry it: what opens without a choice is tested on its own. */
function renderPage(user: Me, initial = `/paie/objectifs?quinzaine=${NOV1}`): void {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/paie/objectifs',
    validateSearch: parsePaySearch,
    component: function Page() {
      const { quinzaine } = parsePaySearch(page.useSearch());
      const navigate = page.useNavigate();
      return (
        <GoalsPage
          user={user}
          chosen={quinzaine ?? null}
          onPeriod={(period) => void navigate({ search: period === null ? {} : { quinzaine: period } })}
        />
      );
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [initial] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const valueOf = (element: HTMLElement): string => (element instanceof HTMLInputElement ? element.value : '');

const ticks = (): string[] =>
  [...document.querySelectorAll('.py-goal__tiers li')].map(
    (one) => `${text(one)}${one.getAttribute('data-reached') === 'true' ? ' (atteint)' : ''}`,
  );

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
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
  // Thursday 5 November at midnight in Paris: five days of fifteen gone.
  vi.setSystemTime(new Date('2026-11-05T23:00:00Z'));
  writes.length = 0;
  periods = {
    [OCT2]: periodOf(
      OCT2,
      [
        statementOf(THEO, OCT2, {
          status: 'validated',
          canValidate: false,
          netMinor: 127_500,
          team: {
            netMinor: 127_500,
            collective: { reachedBps: 8_500, tier: { reachedBps: 8_000, bonusMinor: 1_000 } },
          },
        }),
      ],
      {
        closing: CLOSED,
        collectiveGoal: goalOf(OCT2),
        bonusTiers: TIERS,
        // The share frozen in the statements, as the server reads it: once ended, it is the forecast too.
        pace: {
          lateNetMinor: 0,
          forecastNetMinor: 127_500,
          goal: { reachedBps: 8_500, forecastReachedBps: 8_500 },
        },
      },
    ),
    [NOV1]: periodOf(
      NOV1,
      [statementOf(THEO, NOV1, { netMinor: 30_000 }), statementOf(BASILE, NOV1, { netMinor: 20_000 })],
      {
        collectiveGoal: goalOf(NOV1),
        bonusTiers: TIERS,
        // The server's pace after five days of fifteen: 500 € made, three times as much at the end.
        pace: {
          lateNetMinor: 0,
          forecastNetMinor: 150_000,
          goal: { reachedBps: 3_333, forecastReachedBps: 10_000 },
        },
      },
    ),
    [NOV2]: periodOf(NOV2, [], {
      window: null,
      bonusTiers: tierSetOf(2, NOV2, {
        tiers: [{ label: 'Bronze', thresholdMinor: 60_000, bonusMinor: 1_200 }],
      }),
    }),
  };
  answer = () => ({ status: 200, body: null });
  serve();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Paie › Objectifs', () => {
  it('shows where the team is on its goal and where its pace leads, its tiers, then the tiers in force and each chatter’s way to the next one', async () => {
    renderPage(OWNER);
    await screen.findByText(/^Encore/u);
    expect(text(document.querySelector('.py-goal__value'))).toBe('Encore 1 000,00 €');
    expect(
      screen.getByRole('img', { name: /^33\s% de l’objectif à ce jour$/u }).hasAttribute('data-glow'),
    ).toBe(true);
    expect(text(screen.getByText(/de net sur/u))).toBe('500,00 € de net sur 1 500,00 €');
    expect(text(screen.getByText(/^prévu le/u))).toBe(
      'prévu le dimanche 15 novembre : 1 500,00 €, 100 %, +25,00 € par chatteur',
    );
    expect(ticks()).toEqual(['80 %+10 €', '100 %+25 €']);
    expect(text(screen.getByText(/^Posé le/u))).toBe('Posé le vendredi 30 octobre à 18 h par Charles.');

    expect(text(screen.getByText(/^En vigueur/u))).toContain(
      'En vigueur depuis la quinzaine du 1er au 15 octobre. ',
    );
    expect([...document.querySelectorAll('.py-tier')].map((one) => text(one))).toEqual([
      'Bronze+10,00 €à 500,00 € de net',
      'Argent+25,00 €à 1 000,00 € de net',
    ]);
    expect(text(screen.getByText(/^À partir de la quinzaine/u))).toBe(
      'À partir de la quinzaine du 16 au 30 novembre : Bronze à 600,00 €, +12,00 €.',
    );
    expect(text(screen.getByText('Quinzaine du 16 au 30 novembre').closest('summary'))).toBe(
      'Quinzaine du 16 au 30 novembrepas encore d’objectif',
    );
  });

  it('lets the owner change the goal in two steps until its 3rd day, and warns that the period has begun', async () => {
    // Monday 2 November in Paris: the period has begun, its goal may still change (PAIE-22).
    vi.setSystemTime(new Date('2026-11-02T08:00:00Z'));
    answer = () => ({ status: 201, body: goalOf(NOV1, { targetMinor: 160_000 }) });
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Changer' }));
    const dialog = await screen.findByRole('dialog');
    expect(text(dialog.querySelector('.tm-warn'))).toBe(
      'La quinzaine a commencé : l’équipe y travaille déjà. Son objectif change encore jusqu’au mardi 3 novembre, puis plus du tout ; préviens l’équipe de ce qui change.',
    );
    const target = within(dialog).getByLabelText('Net de l’équipe à atteindre');
    expect(valueOf(target)).toBe('1500,00');
    expect(
      within(dialog)
        .getAllByLabelText(/^Atteint à/u)
        .map((one) => valueOf(one)),
    ).toEqual(['80', '100']);
    fireEvent.change(target, { target: { value: '1 600' } });
    // A higher tier that pays less is refused before anything is sent (COUV-03).
    const bonuses = within(dialog).getAllByLabelText(/^Prime par chatteur/u);
    const [, high] = bonuses;
    if (high === undefined) throw new Error('two tiers');
    fireEvent.change(high, { target: { value: '5' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(within(dialog).getByText('Un palier plus haut donne une prime plus haute.')).toBeTruthy();
    fireEvent.change(high, { target: { value: '25' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(text(await within(dialog).findByText(/de net pour l’équipe sur la quinzaine/u))).toBe(
      '1 600,00 € de net pour l’équipe sur la quinzaine du 1er au 15 novembre : à 80 %, +10,00 € par chatteur ; à 100 %, +25,00 €.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Changer l’objectif' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(writes).toEqual([
      {
        path: '/v1/payroll/collective-goals',
        body: {
          id: AN_ID,
          period: NOV1,
          targetMinor: 160_000,
          tiers: [
            { reachedBps: 8_000, bonusMinor: 1_000 },
            { reachedBps: 10_000, bonusMinor: 2_500 },
          ],
        },
      },
    ]);
  });

  it('sets new tiers from a period that has not begun, and says why one that just began refuses them', async () => {
    let refuse = true;
    answer = () => {
      if (refuse) {
        refuse = false;
        return { status: 400, body: refusal('pay_rule_started_invalid', { period: NOV2 }) };
      }
      return { status: 201, body: tierSetOf(3, DEC1) };
    };
    renderPage(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Nouveaux paliers' }));
    const dialog = await screen.findByRole('dialog');
    // The period under way has begun: the tiers start with the next one at the earliest (PAIE-22).
    expect(
      within(dialog)
        .getAllByRole('radio')
        .map((one) => [text(one), one.getAttribute('aria-checked')]),
    ).toEqual([
      ['16 – 30 novembre', 'true'],
      ['1er – 15 décembre', 'false'],
      ['16 – 31 décembre', 'false'],
      ['1er – 15 janvier', 'false'],
    ]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retirer le palier 2' }));
    fireEvent.change(within(dialog).getByLabelText('Prime, palier 1'), { target: { value: '12' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    expect(text(await within(dialog).findByText(/^À partir de la quinzaine/u))).toBe(
      'À partir de la quinzaine du 16 au 30 novembre : Bronze à 500,00 € de net, +12,00 €.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer les paliers' }));
    expect(text(await within(dialog).findByRole('alert'))).toBe(
      'La quinzaine du 16 au 30 novembre a commencé : une règle de paie part d’une quinzaine qui n’a pas commencé.',
    );

    fireEvent.click(within(dialog).getByRole('radio', { name: '1er – 15 décembre' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vérifier' }));
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Enregistrer les paliers' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(writes.map(({ body }) => body)).toEqual([
      {
        id: AN_ID,
        fromPeriod: NOV2,
        tiers: [{ label: 'Bronze', thresholdMinor: 50_000, bonusMinor: 1_200 }],
      },
      {
        id: AN_ID,
        fromPeriod: DEC1,
        tiers: [{ label: 'Bronze', thresholdMinor: 50_000, bonusMinor: 1_200 }],
      },
    ]);
  });

  it('lets a manager read, never change', async () => {
    periods[NOV1] = periodOf(NOV1, [statementOf(THEO, NOV1)], { bonusTiers: TIERS });
    renderPage(IRIS_ME);
    expect(await screen.findByText('Pas d’objectif sur la quinzaine du 1er au 15 novembre.')).toBeTruthy();
    // Its 3rd day is gone: no goal any more this period, whoever reads.
    expect(screen.getByText('Il se posait au plus tard le 3e jour.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Poser|Changer|Nouveaux paliers/u })).toBeNull();
    // Nothing set for the next period: nothing to read there.
    expect(screen.queryByText('Quinzaine du 16 au 30 novembre')).toBeNull();
  });

  it('lets the owner set a goal no more once its period’s 3rd day is gone', async () => {
    renderPage(OWNER);
    await screen.findByText(/de net sur/u);
    expect(screen.queryByRole('button', { name: 'Changer' })).toBeNull();
  });

  it('measures everyone on one scale, the best first, each tier at the same place on every line', async () => {
    renderPage(OWNER);
    const list = await screen.findByRole('list', { name: 'Où en est chacun' });
    const lines = within(list).getAllByRole('listitem');
    expect(lines.map((line) => line.querySelector('.py-each__who')?.textContent)).toEqual(['Théo', 'Basile']);
    const marks = lines.map((line) =>
      [...line.querySelectorAll<HTMLElement>('.nv-meter__mark')].map((mark) => mark.getAttribute('style')),
    );
    expect(marks[0]).toHaveLength(TIERS.tiers.length);
    expect(marks[1]).toEqual(marks[0]);
  });

  it('freezes a closed period’s goal as the statements reached it, and says so', async () => {
    renderPage(OWNER, `/paie/objectifs?quinzaine=${OCT2}`);
    expect(text(await screen.findByText(/^Close le/u))).toBe(
      'Close le lundi 2 novembre à 9 h 41 : l’objectif de cette quinzaine ne change plus.',
    );
    expect(text(document.querySelector('.py-goal__value'))).toBe('225,00 € ont manqué');
    // A goal missed is never lit; the one still running is (nuit-pro.md).
    expect(
      screen.getByRole('img', { name: /^85\s% de l’objectif atteint$/u }).hasAttribute('data-glow'),
    ).toBe(false);
    expect(ticks()).toEqual(['80 %+10 € (atteint)', '100 %+25 €']);
    expect(screen.queryByRole('button', { name: 'Changer' })).toBeNull();
  });
});
