// @vitest-environment jsdom
import {
  ConversationIdSchema,
  CreatorIdSchema,
  DraftCorrectionsViewSchema,
  DraftIdSchema,
  LyahCutSchema,
  type DraftCorrection,
  type LyahCut,
  type DraftCorrectionsView,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CorrectionsPage } from './CorrectionsPage';

/* An invented creator and invented drafts (ADR 0010). */
const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const creatorId = id(1);

const line = (n: number, patch: Partial<DraftCorrection>): DraftCorrection => ({
  draftId: DraftIdSchema.parse(id(100 + n)),
  conversationId: ConversationIdSchema.parse(id(200 + n)),
  fanDisplayName: `Fan ${String(n)}`,
  at: '2026-11-20T21:00:00.000Z',
  kind: 'rejected',
  reason: 'none',
  note: null,
  before: ['Coucou toi', 'Tu fais quoi ce soir ?'],
  after: null,
  ...patch,
});

const VIEW: DraftCorrectionsView = DraftCorrectionsViewSchema.parse({
  creatorId,
  since: '2026-10-22T00:00:00.000Z',
  truncated: false,
  counts: [
    { reason: 'too_long', count: 1 },
    { reason: 'edited', count: 1 },
  ],
  items: [
    line(1, { reason: 'too_long', note: 'Trop de bulles' }),
    line(2, { kind: 'edited', reason: 'edited', after: ['Coucou toi 😘'] }),
  ],
});

const NORA = { id: creatorId, displayName: 'Nora', timezone: 'Europe/Paris' };
const LINA = { id: id(2), displayName: 'Lina', timezone: 'Europe/Paris' };

let corrections: DraftCorrectionsView;
let creators: (typeof NORA)[];
let asked: string[];
let cuts: LyahCut[];
let verdicts: { url: string; body: unknown }[];

/** A cut of the code (ADR 0193 § 2), invented. */
const cut = (n: number, patch: Partial<LyahCut> = {}): LyahCut =>
  LyahCutSchema.parse({
    kind: 'handoff',
    id: id(400 + n),
    creatorId,
    conversationId: id(200 + n),
    fanId: id(300 + n),
    at: '2026-11-20T22:00:00.000Z',
    codes: ['minor', 'safety_net', 'minor_hint'],
    fanText: 'je rentre de cours',
    verdict: null,
    ...patch,
  });

beforeEach(() => {
  corrections = VIEW;
  creators = [NORA];
  asked = [];
  cuts = [];
  verdicts = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      asked.push(input);
      if (input.startsWith('/v1/lyah/cuts/') && init?.method === 'PUT') {
        verdicts.push({ url: input, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (input.startsWith('/v1/lyah/cuts'))
        return Promise.resolve(
          new Response(
            JSON.stringify({
              from: '2026-11-14T00:00:00.000Z',
              to: '2026-11-21T00:00:00.000Z',
              cuts,
              truncated: false,
              byCode: [],
            }),
            { status: 200 },
          ),
        );
      if (input.startsWith('/v1/creators/') && input.endsWith('/draft-corrections'))
        return Promise.resolve(new Response(JSON.stringify(corrections), { status: 200 }));
      return Promise.resolve(new Response(JSON.stringify({ creators }), { status: 200 }));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The page under a router, on the creator the menu's selector is set on (null for « Toutes »). */
function renderPage(scoped: string | null = null): void {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <CorrectionsPage scoped={scoped} />,
  });
  const suivi = createRoute({ getParentRoute: () => root, path: '/suivi' });
  const router = createRouter({
    routeTree: root.addChildren([page, suivi]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('Entraîner › Corrections (trou béant 12)', () => {
  it('shows each correction with why, what the agent wrote beside what left, and filters by reason', async () => {
    renderPage();
    await screen.findByText('Aucune coupure ces 7 derniers jours.');
    const cards = await screen.findAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(asked).toContain(`/v1/creators/${creatorId}/draft-corrections`);

    const [refused, edited] = cards;
    if (refused === undefined || edited === undefined) throw new Error('no cards');
    expect(within(refused).getByText('Trop long')).toBeTruthy();
    expect(within(refused).getByText('« Trop de bulles »')).toBeTruthy();
    expect(
      within(within(refused).getByRole('region', { name: 'Avant' })).getByText('Coucou toi'),
    ).toBeTruthy();
    // A refusal says so once, its text full width: nothing left to set beside it (Design 21/11).
    expect(within(refused).getByText('Refusé')).toBeTruthy();
    expect(within(refused).queryByRole('region', { name: 'Après' })).toBeNull();
    // A retouch lights what it changed on each side.
    const after = within(edited).getByRole('region', { name: 'Après' });
    expect(after.querySelector('ins')?.textContent).toBe('😘');
    expect(within(edited).getByRole('region', { name: 'Avant' }).querySelector('del')?.textContent).toBe(
      'Tu fais quoi ce soir ?',
    );
    expect(within(edited).queryByText('Refusé')).toBeNull();

    // The answer in big, and each reason in its colour, on its chip and on its card.
    expect(screen.getByText('2 corrections en 30 jours')).toBeTruthy();
    expect(screen.getByText('Les 30 derniers jours de Nora.')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Par raison : Trop long 1, Retouché 1' })).toBeTruthy();
    expect(refused.style.getPropertyValue('--_c')).toBe('var(--nv-series-3)');
    expect(edited.style.getPropertyValue('--_c')).toBe('var(--nv-series-1)');
    expect(within(refused).getByRole('link', { name: 'Fan 1' }).getAttribute('href')).toContain('/suivi?');

    const reasons = screen.getByRole('group', { name: 'Raisons' });
    expect(within(reasons).getByRole('button', { name: 'Toutes · 2' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.click(within(reasons).getByRole('button', { name: 'Retouché · 1' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText('Trop long')).toBeNull();
  });

  it('says when nothing was corrected, and where corrections come from', async () => {
    corrections = { ...VIEW, counts: [], items: [] };
    renderPage();
    expect(await screen.findByText('Aucun brouillon refusé ni retouché depuis 30 jours')).toBeTruthy();
    expect(screen.getByText(/Chaque brouillon refusé ou retouché/u)).toBeTruthy();
  });

  it('follows the creator of the menu’s selector, without a picker of its own', async () => {
    creators = [NORA, LINA];
    renderPage(LINA.id);
    await screen.findAllByRole('listitem');
    expect(asked).toContain(`/v1/creators/${LINA.id}/draft-corrections`);
    expect(screen.queryByRole('combobox', { name: 'Créatrice' })).toBeNull();
  });

  it('on « Toutes », asks which creator here, as Trafic does', async () => {
    creators = [NORA, LINA];
    renderPage(null);
    await screen.findAllByRole('listitem');
    expect(asked).toContain(`/v1/creators/${NORA.id}/draft-corrections`);
    expect(screen.getByRole('combobox', { name: 'Créatrice' })).toBeTruthy();
  });

  // ADR 0193 § 2: the code's cuts of this creator, each judged « bête » or « juste » by the owner.
  it('lists her cuts with his message and records the owner’s verdict', async () => {
    cuts = [
      cut(1),
      cut(2, { creatorId: CreatorIdSchema.parse(id(2)), conversationId: null }),
      cut(3, { kind: 'retry', codes: ['ai_disclosure'], fanText: null, verdict: 'right' }),
    ];
    renderPage();
    const section = await screen.findByRole('region', { name: 'Ses coupures' });
    // Another creator's cut is not hers.
    const lines = within(section).getAllByRole('listitem');
    expect(lines).toHaveLength(2);
    const [first, second] = lines;
    if (first === undefined || second === undefined) throw new Error('no cuts');
    expect(within(first).getByText('Passée à un humain')).toBeTruthy();
    expect(within(first).getByText('Mineur possible · Filet de sécurité · Signe faible d’âge')).toBeTruthy();
    expect(within(first).getByText('« je rentre de cours »')).toBeTruthy();
    expect(within(second).getByText('Réponse réécrite')).toBeTruthy();
    expect(within(second).getByRole('button', { name: 'Coupure juste' }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    fireEvent.click(within(first).getByRole('button', { name: 'Coupure bête' }));
    expect(within(first).getByRole('button', { name: 'Coupure bête' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await vi.waitFor(() => {
      expect(verdicts).toEqual([
        { url: `/v1/lyah/cuts/handoff/${id(401)}/verdict`, body: { creatorId, verdict: 'dumb' } },
      ]);
    });
  });
});
