// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { JSX, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TodoCard } from './TodoCard';

import { CREATOR, viewOf } from '@/creators/scripts/prepared/fixtures';
import { usePendingLeaves } from '@/scheduling/api';
import { documentOf } from '@/test/contractors';
import { invoiceOf, LOU, MEMBERS, OCT1, OCT2, THEO } from '@/test/pay';
import { PAST, sent, WITHIN } from '@/test/reports';

const reads: string[] = [];

function serve(answers: Record<string, unknown>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const url = new URL(input, 'http://localhost');
      const key = `${url.pathname}${url.search}`;
      reads.push(key);
      // The leaves are read from today on: their dates move, their address does not.
      const body = answers[key] ?? answers[url.pathname];
      return Promise.resolve(
        body === undefined
          ? new Response('null', { status: 404 })
          : new Response(JSON.stringify(body), { status: 200 }),
      );
    }),
  );
}

/** A manager's own list, which reads the leaves beside this card. */
function OwnLines(): JSX.Element | null {
  const leaves = usePendingLeaves(true);
  return leaves === undefined ? null : (
    <p>{`${String(leaves.leaveRequests.length)} congé lu dans sa liste`}</p>
  );
}

function renderCard(forOwner: boolean, reviewsReports = false, beside: ReactNode = null): void {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => (
      <div>
        <p>Dashboard</p>
        {beside}
        <TodoCard forOwner={forOwner} reviewsReports={reviewsReports} />
      </div>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  reads.length = 0;
  vi.unstubAllGlobals();
});

const BACKUP_LATE = {
  state: 'overdue',
  lastSucceededAt: '2026-10-26T02:12:00.000Z',
  overdueAfterHours: 26,
  lastRun: null,
  lastRestoreTest: null,
  restoreTestFresh: true,
};
const BACKUP_OK = { ...BACKUP_LATE, state: 'ok' };
const NOTHING = {
  '/v1/releases': { releases: [] },
  '/v1/payroll/invoices?due=soon%2Coverdue': { today: '2026-11-05', documents: [] },
  '/v1/payroll/invoices?acceptance=contested': { today: '2026-11-05', documents: [] },
  '/v1/payroll/contractors/documents?review=pending': { documents: [], more: false },
  '/v1/backups/status': BACKUP_OK,
  '/v1/creator-messages/waiting': { messages: [] },
  '/v1/dashboard/setup/members': { members: [] },
  '/v1/payroll/payout-destinations': { destinations: [] },
  '/v1/team/members': { members: MEMBERS },
  '/v1/scheduling/on-duty': { onDuty: [] },
  '/v1/scheduling/not-taken-delay': { minutes: 10 },
  '/v1/settings/sales-feeds': { feeds: [] },
  '/v1/settings/ai-sessions': { sessions: [] },
  '/v1/team/pay-rules': { currentPeriod: '2026-11-01', accounts: [] },
  '/v1/creators': { creators: [] },
  '/v1/team/departures': { departures: [] },
  '/v1/payroll/sale-claims': { claims: [] },
  '/v1/scheduling/leave-requests': { leaveRequests: [], members: [] },
};

describe('« À faire » on the Dashboard (pilotage 12/11, W3)', () => {
  it('gathers what waits in one card, the red first, each line leading where it is settled', async () => {
    serve({
      '/v1/payroll/invoices?due=soon%2Coverdue': {
        today: '2026-11-05',
        documents: [invoiceOf(1, THEO, OCT1, { due: 'overdue' }), invoiceOf(2, LOU, OCT2, { due: 'soon' })],
      },
      '/v1/payroll/invoices?acceptance=contested': {
        today: '2026-11-05',
        documents: [
          invoiceOf(3, LOU, OCT2, {
            acceptance: {
              state: 'contested',
              deadline: '2026-11-09T22:59:00.000Z',
              reason: 'Il manque un rapport.',
            },
          }),
        ],
      },
      '/v1/payroll/contractors/documents?review=pending': {
        documents: [{ ...documentOf(5, { review: null, remindFrom: null }), displayName: 'Théo' }],
        more: false,
      },
      '/v1/backups/status': BACKUP_LATE,
    });
    renderCard(true);
    const card = (await screen.findByRole('heading', { name: 'À faire' })).closest('section');
    if (card === null) throw new Error('No card');
    await within(card).findByText('1 facture en retard');
    await within(card).findByText(/^Aucune sauvegarde réussie depuis le 26 octobre/u);
    // The four most pressing first; the rest opens in place.
    expect(within(card).getAllByRole('listitem')).toHaveLength(4);
    fireEvent.click(await within(card).findByRole('button', { name: 'Et 1 autre' }));
    await within(card).findByText('1 pièce à examiner');
    await within(card).findByText(/^Aucune sauvegarde réussie depuis le 26 octobre/u);
    const lines = within(card).getAllByRole('listitem');
    expect(lines.map((line) => line.dataset['tone'])).toEqual(['danger', 'warn', 'warn', 'warn', 'neutral']);
    expect(lines[0]?.textContent).toContain('L’échéance est passée sans règlement.');
    expect(within(card).getByLabelText('5 à traiter').textContent).toBe('5');
    // The whole line is the link: no banner, no button of its own.
    expect(
      within(card)
        .getByRole('link', { name: /^1 facture en retard/u })
        .getAttribute('href'),
    ).toBe('/paie/factures');
    expect(
      within(card)
        .getByRole('link', { name: /^1 contestation à trancher/u })
        .getAttribute('href'),
    ).toBe('/paie/factures');
    expect(
      within(card)
        .getByRole('link', { name: /^Aucune sauvegarde réussie/u })
        .getAttribute('href'),
    ).toBe('/reglages/sauvegardes');
    expect(within(card).getByRole('link', { name: 'Théo' }).getAttribute('href')).toBe(
      `/equipe/membres/${THEO.id}/dossier`,
    );
  });

  it('shows no card while nothing waits, and asks nothing for an account that settles none of it', async () => {
    serve(NOTHING);
    renderCard(true);
    await screen.findByText('Dashboard');
    await vi.waitFor(() => {
      expect(reads).toHaveLength(18);
    });
    expect(screen.queryByRole('heading', { name: 'À faire' })).toBeNull();
    cleanup();
    reads.length = 0;
    renderCard(false);
    await screen.findByText('Dashboard');
    expect(reads).toEqual([]);
  });

  it('says what would hold the first transfer back in one amber line, then who else has some (recette PARC-01)', async () => {
    serve({
      ...NOTHING,
      '/v1/dashboard/setup/members': {
        members: [
          {
            memberId: THEO.id,
            teamRole: 'chatter',
            steps: [
              {
                key: 'billing',
                state: 'todo',
                note: {
                  kind: 'billing',
                  reason: 'mandate_unpublished',
                  reasons: ['mandate_unpublished', 'prefix_missing'],
                },
              },
            ],
          },
        ],
      },
      '/v1/payroll/payout-destinations': {
        destinations: [{ memberId: THEO.id, method: null, changedAt: null }],
      },
    });
    renderCard(true);
    const card = (await screen.findByRole('heading', { name: 'À faire' })).closest('section');
    if (card === null) throw new Error('No card');
    const line = await within(card).findByRole('link', {
      name: /^Avant ton premier versement : 3 choses à régler/u,
    });
    expect(line.getAttribute('href')).toBe('/paie/quinzaine');
    expect(line.closest('li')?.dataset['tone']).toBe('warn');
    // The first gap with whose it is, then how many are left for whom (Design, 27/11).
    expect(line.textContent).toContain('L’agence : le mandat de facturation n’est pas publié · 2 pour Théo');
  });

  it('says first, in red, that a platform refused the key and the sales stopped (recette L08-D02)', async () => {
    serve({
      ...NOTHING,
      '/v1/settings/sales-feeds': {
        feeds: [
          {
            platform: 'reveal',
            state: 'needs_reconnect',
            capabilities: [],
            verifiedAt: null,
            lastReadAt: null,
            lastErrorKind: null,
            message: 'La lecture des ventes est arrêtée : reconnecte la clé.',
            quarantined: 0,
            webhook: null,
          },
        ],
      },
    });
    renderCard(true);
    const card = (await screen.findByRole('heading', { name: 'À faire' })).closest('section');
    if (card === null) throw new Error('No card');
    const line = await within(card).findByRole('link', { name: /^Les ventes Reveal ne remontent plus/u });
    expect(line.getAttribute('href')).toBe('/reglages/ventes');
    expect(line.textContent).toContain('La lecture des ventes est arrêtée : reconnecte la clé.');
    expect(within(card).getAllByRole('listitem')[0]?.dataset['tone']).toBe('danger');
  });

  it('says in red that Lyah’s session of an account is dead, leading to « Reconnecter Reveal » (audit 06/12)', async () => {
    serve({
      ...NOTHING,
      '/v1/settings/ai-sessions': {
        sessions: [
          {
            platformAccountId: '00000000-0000-4000-8000-0000000000a1',
            platform: 'reveal',
            creatorName: 'Démo',
            state: 'expired',
            expiresAt: null,
            endsSoon: false,
          },
        ],
      },
    });
    renderCard(true);
    const card = (await screen.findByRole('heading', { name: 'À faire' })).closest('section');
    if (card === null) throw new Error('No card');
    const line = await within(card).findByRole('link', {
      name: /^Session Reveal de Lyah pour Démo : expirée/u,
    });
    expect(line.getAttribute('href')).toBe('/aide/reveal');
    expect(line.closest('li')?.dataset['tone']).toBe('danger');
  });

  it('gives the reviewer of the reports their lines only, without reading the owner’s lists (ADR 0073)', async () => {
    serve({
      ...NOTHING,
      '/v1/scheduling/shift-reports': {
        reports: [sent(PAST), sent(null), sent(WITHIN)],
        shifts: [],
        accounts: [],
        members: [],
      },
    });
    renderCard(false, true);
    const card = (await screen.findByRole('heading', { name: 'À faire' })).closest('section');
    if (card === null) throw new Error('No card');
    const lines = within(card).getAllByRole('listitem');
    expect(lines.map((line) => [line.textContent, line.dataset['tone']])).toEqual([
      ['1 écart à trancherRapports', 'warn'],
      ['1 rapport à validerRapports', 'neutral'],
    ]);
    expect(
      within(card)
        .getByRole('link', { name: /^1 écart à trancher/u })
        .getAttribute('href'),
    ).toBe('/equipe/rapports');
    // What her creators wrote is read too: the reviewer is an active manager, who reads it without answering; and who
    // is on shift now, to say who has not taken his post (recette MAN-02).
    expect(reads.filter((read) => !read.startsWith('/v1/scheduling/shift-reports'))).toEqual([
      '/v1/creator-messages/waiting',
      '/v1/scheduling/on-duty',
      '/v1/scheduling/not-taken-delay',
      // Her scripts to copy, which an active manager copies too (audit métier 06/12): none here.
      '/v1/creators',
      // Her releases, which he reads over and schedules (ADR 0205): none here.
      '/v1/releases',
      // The sales a chatter says he decided, which an active manager answers too (ADR 0101 § 19).
      '/v1/payroll/sale-claims',
    ]);
  });

  it('raises a paid cam with no hour agreed to the owner, to her Commandes (Charles, 23/12)', async () => {
    serve({
      ...NOTHING,
      '/v1/creators': { creators: [{ id: CREATOR, displayName: 'Lina', timezone: 'Europe/Paris' }] },
      [`/v1/creators/${CREATOR}/custom-orders?scope=active`]: {
        orders: [
          {
            id: '0192f3a0-0000-7000-8000-0000000000a1',
            fanId: '0192f3a0-0000-7000-8000-0000000000b1',
            fanName: 'Basile',
            conversationId: null,
            state: 'deposit_paid',
            format: 'video_call_talk',
            supplements: [],
            minutes: 30,
            details: {},
            card: null,
            priceMinor: 5000,
            depositMinor: 5000,
            createdAt: '2026-11-21T10:00:00.000Z',
            updatedAt: '2026-11-21T10:00:00.000Z',
            decidedAt: null,
          },
        ],
      },
    });
    renderCard(true);
    const line = await screen.findByRole('link', { name: /^Cam payée de Basile avec Lina/u });
    expect(line.getAttribute('href')).toContain(`creatrice=${CREATOR}`);
    expect(line.getAttribute('href')).toContain('vue=commandes');
  });

  it('never asks for her orders for a manager: the owner alone notes the hour', async () => {
    serve({
      ...NOTHING,
      '/v1/creators': { creators: [{ id: CREATOR, displayName: 'Lina', timezone: 'Europe/Paris' }] },
      [`/v1/creators/${CREATOR}/prepared-scripts`]: [],
    });
    renderCard(false, true);
    await waitFor(() => {
      expect(reads).toContain(`/v1/creators/${CREATOR}/prepared-scripts`);
    });
    expect(reads.filter((read) => read.includes('custom-orders'))).toEqual([]);
  });

  it('raises a script that waits for Reveal for more than a day, to her « Vers Reveal » (audit métier 06/12)', async () => {
    serve({
      ...NOTHING,
      '/v1/creators': { creators: [{ id: CREATOR, displayName: 'Lina', timezone: 'Europe/Paris' }] },
      [`/v1/creators/${CREATOR}/prepared-scripts`]: [
        viewOf({ state: 'ready_to_copy', updatedAt: '2026-01-01T09:00:00.000Z' }),
      ],
    });
    renderCard(true);
    const line = await screen.findByRole('link', { name: /^1 script de Lina en attente pour Reveal/u });
    expect(line.getAttribute('href')).toContain(`creatrice=${CREATOR}`);
    expect(line.getAttribute('href')).toContain('vue=a-copier');
    expect(line.textContent).toContain('Soirée inventée : prêt à partir');
  });

  const started = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const lateShift = (id: string, minutes: number, checkedInAt: string | null) => ({
    creatorId: '0199f2a0-0000-4000-8000-000000000001',
    platformAccountId: '0199f2a0-0000-4000-8000-000000000011',
    member: { id: THEO.id, displayName: 'Théo', color: null },
    shiftId: id,
    startsAt: started(minutes),
    endsAt: started(-120),
    checkedInAt,
  });

  it('says nothing of a late member while the agency has set no delay of « chatteur pas là » (ADR 0094 § 1)', async () => {
    serve({
      ...NOTHING,
      '/v1/scheduling/not-taken-delay': { minutes: null },
      '/v1/scheduling/on-duty': { onDuty: [lateShift('0199f2a0-0000-4000-8000-000000000101', 90, null)] },
    });
    renderCard(false, true);
    await waitFor(() => {
      expect(reads).toContain('/v1/scheduling/not-taken-delay');
    });
    expect(screen.queryByRole('heading', { name: 'À faire' })).toBeNull();
  });

  it('says a planned member not on post past the agency’s delay, in amber, leading to the planning (recette MAN-02)', async () => {
    const started = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    const shift = (id: string, minutes: number, checkedInAt: string | null) => ({
      creatorId: '0199f2a0-0000-4000-8000-000000000001',
      platformAccountId: '0199f2a0-0000-4000-8000-000000000011',
      member: { id: THEO.id, displayName: 'Théo', color: null },
      shiftId: id,
      startsAt: started(minutes),
      endsAt: started(-120),
      checkedInAt,
    });
    serve({
      ...NOTHING,
      '/v1/scheduling/on-duty': {
        onDuty: [
          shift('0199f2a0-0000-4000-8000-000000000101', 25, null),
          // Five minutes late is not yet a line; on post is never one.
          shift('0199f2a0-0000-4000-8000-000000000102', 5, null),
          shift('0199f2a0-0000-4000-8000-000000000103', 25, started(24)),
        ],
      },
    });
    renderCard(false, true);
    const card = (await screen.findByRole('heading', { name: 'À faire' })).closest('section');
    if (card === null) throw new Error('No card');
    const line = within(card).getByRole('link', {
      name: /^Théo : prévu, pas encore en poste depuis 25\smin/u,
    });
    expect(line.getAttribute('href')).toBe('/equipe/planning');
    expect(line.closest('li')?.dataset['tone']).toBe('warn');
    expect(within(card).getAllByRole('listitem')).toHaveLength(1);
  });

  it('puts what a creator wrote to the agency in « À faire », with the owner’s answer box (trous béants n° 13)', async () => {
    const message = {
      id: '0199f2a0-0000-4000-8000-000000000901',
      creatorId: '0199f2a0-0000-7000-8000-000000000001',
      creatorName: 'Nora Vidal',
      kind: 'idea',
      body: 'Une séance au bord du lac ?',
      createdAt: '2026-11-04T09:00:00.000Z',
      answer: null,
      answeredAt: null,
    };
    serve({ ...NOTHING, '/v1/creator-messages/waiting': { messages: [message] } });
    renderCard(true);
    const card = (await screen.findByRole('heading', { name: 'À faire' })).closest('section');
    if (card === null) throw new Error('No card');
    expect(within(card).getByText('Une créatrice t’a écrit')).toBeTruthy();
    expect(within(card).getByText('Nora Vidal')).toBeTruthy();
    expect(within(card).getByText('Une idée')).toBeTruthy();
    expect(within(card).getByText('Une séance au bord du lac ?')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Répondre' }));
    expect(within(card).getByRole('form', { name: 'Répondre à Nora Vidal' })).toBeTruthy();
    cleanup();
    serve({ '/v1/creator-messages/waiting': { messages: [message] } });
    renderCard(false, true);
    const read = (await screen.findByRole('heading', { name: 'À faire' })).closest('section');
    if (read === null) throw new Error('No card');
    expect(within(read).queryByRole('button', { name: 'Répondre' })).toBeNull();
    expect(within(read).getByText('Le propriétaire répond.')).toBeTruthy();
  });

  it('never tells a manager a leave his own list already says', async () => {
    const leave = {
      id: '0199f2a0-0000-7000-8000-000000000061',
      memberId: THEO.id,
      firstDay: '2026-11-26',
      lastDay: '2026-11-26',
      timeZone: 'Europe/Paris',
      startsAt: '2026-11-25T23:00:00.000Z',
      endsAt: '2026-11-26T23:00:00.000Z',
      note: null,
      status: 'pending',
      decidedAt: null,
      cancelledAt: null,
      decisionNote: null,
      createdAt: '2026-11-04T09:00:00.000Z',
    };
    const leaves = { leaveRequests: [leave], members: MEMBERS };
    serve({ ...NOTHING, '/v1/scheduling/leave-requests': leaves });
    renderCard(true);
    expect(await screen.findByText(/^Congé demandé par/u)).toBeTruthy();
    cleanup();
    // The read is shared: his own lines keep it warm, and this card must still leave it to them.
    renderCard(false, true, <OwnLines />);
    await screen.findByText('1 congé lu dans sa liste');
    expect(screen.queryByText(/^Congé demandé par/u)).toBeNull();
  });
});
