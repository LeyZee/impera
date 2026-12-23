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
  const playground = createRoute({ getParentRoute: () => root, path: '/lyah/playground' });
  const router = createRouter({
    routeTree: root.addChildren([page, suivi, playground]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const corrected = (): Promise<HTMLElement> =>
  screen.findByRole('region', { name: 'Ce que l’équipe a corrigé' });

describe('Lyah › À relire', () => {
  it('lists each correction by why, and opens it on what the agent wrote beside what left', async () => {
    renderPage();
    const list = await corrected();
    await screen.findByText('Jamais ces 7 derniers jours.');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(asked).toContain(`/v1/creators/${creatorId}/draft-corrections`);
    // On a phone nothing opens by itself: the list, then one correction in its place.
    expect(screen.queryByRole('region', { name: 'La correction' })).toBeNull();

    fireEvent.click(within(list).getByRole('button', { name: /Trop long.*Fan 1/u }));
    const refused = screen.getByRole('region', { name: 'La correction' });
    expect(within(refused).getByText('« Trop de bulles »')).toBeTruthy();
    expect(
      within(within(refused).getByRole('region', { name: 'Avant' })).getByText('Coucou toi'),
    ).toBeTruthy();
    // A refusal says so once, its text full width: nothing left to set beside it (Design 21/11).
    expect(within(refused).getByText(/Refusé, rien n’est parti/u)).toBeTruthy();
    expect(within(refused).queryByRole('region', { name: 'Après' })).toBeNull();
    expect(
      within(refused).getByRole('link', { name: 'Voir la conversation' }).getAttribute('href'),
    ).toContain('/suivi?');

    fireEvent.click(within(refused).getByRole('button', { name: 'Toutes les corrections' }));
    expect(screen.queryByRole('region', { name: 'La correction' })).toBeNull();

    // A retouch lights what it changed on each side.
    fireEvent.click(within(list).getByRole('button', { name: /Retouché.*Fan 2/u }));
    const edited = screen.getByRole('region', { name: 'La correction' });
    const after = within(edited).getByRole('region', { name: 'Après' });
    expect(after.querySelector('ins')?.textContent).toBe('😘');
    expect(within(edited).getByRole('region', { name: 'Avant' }).querySelector('del')?.textContent).toBe(
      'Tu fais quoi ce soir ?',
    );
    expect(within(edited).queryByText(/Refusé/u)).toBeNull();
  });

  it('keeps one reason of the list', async () => {
    renderPage();
    const list = await corrected();
    fireEvent.click(within(list).getByRole('combobox', { name: 'Raison' }));
    fireEvent.click(screen.getByRole('option', { name: 'Retouché (1)' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).queryByRole('button', { name: /Trop long/u })).toBeNull();
  });

  it('says when nothing was corrected, with one thing to do', async () => {
    corrections = { ...VIEW, counts: [], items: [] };
    renderPage();
    expect(await screen.findByText('Aucune réponse refusée ni retouchée depuis 30 jours.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Essayer Lyah' }).getAttribute('href')).toBe('/lyah/playground');
  });

  it('follows the creator of the menu’s selector, without a picker of its own', async () => {
    creators = [NORA, LINA];
    renderPage(LINA.id);
    await corrected();
    expect(asked).toContain(`/v1/creators/${LINA.id}/draft-corrections`);
    expect(screen.queryByRole('combobox', { name: 'Créatrice' })).toBeNull();
  });

  it('on « Toutes », shows the first creator, whom the menu’s selector names: never a second selector here', async () => {
    creators = [NORA, LINA];
    renderPage();
    await corrected();
    expect(asked).toContain(`/v1/creators/${NORA.id}/draft-corrections`);
    expect(screen.queryByRole('combobox', { name: 'Créatrice' })).toBeNull();
  });

  it('lists her cuts by cause, each with his message, and records the owner’s verdict', async () => {
    cuts = [
      cut(1),
      cut(2, { creatorId: CreatorIdSchema.parse(id(2)), conversationId: null }),
      cut(3, { kind: 'retry', codes: ['ai_disclosure'], fanText: null, verdict: 'right' }),
    ];
    renderPage();
    const section = await screen.findByRole('region', { name: 'Quand le code l’a arrêtée' });
    expect(within(section).getByText(/^2 fois en 7 jours/u)).toBeTruthy();
    expect(
      within(section)
        .getAllByText(/à juger|Tout est jugé/u)
        .map((one) => one.textContent),
    ).toEqual(['1 à juger', 'Tout est jugé']);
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
