// @vitest-environment jsdom
import {
  ConversationDetailSchema,
  ConversationIdSchema,
  ConversationSummarySchema,
  DashboardSchema,
  DraftIdSchema,
  FAN_CARD_FIELDS,
  GuardCodeSchema,
  MessageViewSchema,
  type ConversationDetail,
  type ConversationSummary,
  type DashboardTodo,
  type FanCardEntry,
  type FanCardOther,
  type FanFlags,
  type FanSales,
  type TeamQuestions,
} from '@impera/contracts';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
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

import { Reader } from './Reader';
import { TrackingPage } from './TrackingPage';
import { THREE_COLUMNS } from './useThreeColumns';
import { parseTrackingSearch } from './view';

import { team, teamQuestion } from '@/ask-her/__tests__/fixtures';
import { apiDashboard } from '@/test/fakes';

/* Invented creators and fans: no real data. */
const LEA = { id: '0192f3a0-0000-7000-8000-0000000000c1', displayName: 'Léa', timezone: 'Europe/Paris' };
const NINA = { id: '0192f3a0-0000-7000-8000-0000000000c2', displayName: 'Nina', timezone: 'Europe/Paris' };
const DRAFT = DraftIdSchema.parse('0192f3a0-0000-7000-8000-0000000000d1');

function conversation(id: string, patch: Partial<ConversationSummary> = {}): ConversationSummary {
  return ConversationSummarySchema.parse({
    id: `0192f3a0-0000-7000-8000-00000000000${id}`,
    fanId: `0192f3a0-0000-7000-8000-0000000000f${id}`,
    fanDisplayName: `Fan ${id}`,
    state: 'idle',
    mode: 'copilot',
    lastInboundAt: null,
    lastOutboundAt: null,
    unreadCount: 0,
    updatedAt: '2026-10-17T20:00:00Z',
    desire: null,
    heldBy: null,
    careSince: null,
    ...patch,
  });
}

/** Fan 1 waits for a draft: « Coucou toi » then « Tu fais quoi ? ». */
function waiting(patch: Partial<ConversationDetail> = {}): ConversationDetail {
  return ConversationDetailSchema.parse({
    ...conversation('1', { state: 'awaiting_approval' }),
    openDrafts: [
      {
        id: DRAFT,
        status: 'pending',
        bubbles: ['Coucou toi', 'Tu fais quoi ?'],
        finalBubbles: null,
        createdAt: '2026-10-17T20:01:00Z',
      },
    ],
    failedDraft: null,
    ...patch,
  });
}

const FAN_MESSAGE = MessageViewSchema.parse({
  id: '0192f3a0-0000-7000-8000-000000000101',
  direction: 'inbound',
  author: 'fan',
  text: 'Salut, ça va ?',
  media: [],
  priceMinor: null,
  currency: null,
  isPaid: false,
  draftId: null,
  platformCreatedAt: '2026-10-17T20:00:00Z',
});

interface Reply {
  status: number;
  body?: unknown;
}

/** One POST the fake server received: the action (`approve`, `takeover`…) and its JSON body. */
interface Posted {
  readonly action: string;
  readonly body: unknown;
}

/**
 * A fake server: `/v1/creators`, `/v1/conversations` by creator id, `/v1/dashboard`, one conversation's detail,
 * messages and events, and the commands, which answer `command` (204 by default) and are recorded in `posted`.
 */
function serve(routes: {
  creators: Reply | (() => Reply);
  conversations?: Record<string, { items: ConversationSummary[]; nextCursor: string | null }>;
  dashboard?: Reply;
  detail?: () => Reply;
  command?: (action: string) => Reply;
  /** The fan's limits read first, and after a `PUT` (the same when not given). */
  flags?: { before?: FanFlags; after?: FanFlags };
  /** Whether this person may confirm a disputed age (the owner or a manager); not by default. */
  mayConfirmDisputedAge?: boolean;
  /** His desire curve (`/desire`), no point when not given. */
  desire?: Reply;
  /** What is known of him (`/card`), nothing when not given. */
  card?: FanCardEntry[];
  /** What the team or the AI noted outside the card's fields. */
  others?: FanCardOther[];
  /** What the team asked her (`/questions`, ADR 0210); refused, as off shift, when not given. */
  questions?: TeamQuestions;
  /** What he buys (`/sales`); `null`, as for a fragile fan, when not given. */
  sales?: FanSales;
  /** What happened to the conversation, newest first; none when not given. */
  events?: unknown[];
  /** `GET` of his limits answers 403: the server will not show them to this person. */
  flagsRefused?: boolean;
  /** The thread's messages, newest first; one message of his when not given. */
  messages?: unknown[];
  /** « À traiter » across creators; the Dashboard's todos, named after its creator, when not given. */
  todos?: Reply | (() => Reply);
  /** The emergency stop holds her messages (recette CHAT-07); off when not given, unread when `'down'`. */
  stopped?: boolean | 'down';
  /** The cards of Créatrices (`/v1/dashboard/creators`): whose AI is cut, whether the general stop holds. */
  overview?: unknown;
}): Posted[] {
  const posted: Posted[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://localhost');
      const path = url.pathname;
      let reply: Reply;
      const flagsView = (flags: FanFlags = {}): Reply => ({
        status: 200,
        body: {
          fanId: path.split('/')[3],
          flags,
          mayConfirmDisputedAge: routes.mayConfirmDisputedAge ?? false,
        },
      });
      if (init?.method === 'POST' || init?.method === 'PUT') {
        const action = path.split('/').at(-1) ?? '';
        posted.push({ action, body: JSON.parse(typeof init.body === 'string' ? init.body : 'null') });
        reply =
          routes.command?.(action) ??
          (init.method === 'PUT' ? flagsView(routes.flags?.after ?? routes.flags?.before) : { status: 204 });
      } else if (path.startsWith('/v1/fans/') && path.endsWith('/card')) {
        reply = {
          status: 200,
          body: { fanId: path.split('/')[3], fields: routes.card ?? [], others: routes.others ?? [] },
        };
      } else if (path.startsWith('/v1/fans/') && path.endsWith('/sales')) {
        reply = { status: 200, body: { fanId: path.split('/')[3], sales: routes.sales ?? null } };
      } else if (path.startsWith('/v1/fans/')) {
        reply = routes.flagsRefused === true ? { status: 403 } : flagsView(routes.flags?.before);
      } else if (path === '/v1/creators') {
        reply = typeof routes.creators === 'function' ? routes.creators() : routes.creators;
      } else if (path.endsWith('/questions')) {
        reply = routes.questions === undefined ? { status: 403 } : { status: 200, body: routes.questions };
      } else if (path === '/v1/conversations/stop') {
        reply =
          routes.stopped === 'down'
            ? { status: 500 }
            : { status: 200, body: { stopped: routes.stopped ?? false } };
      } else if (path === '/v1/dashboard/creators' && routes.overview !== undefined) {
        reply = { status: 200, body: routes.overview };
      } else if (path === '/v1/conversations') {
        reply = { status: 200, body: routes.conversations?.[url.searchParams.get('creatorId') ?? ''] };
      } else if (path === '/v1/dashboard/todos') {
        const dashboard = DashboardSchema.parse(
          (routes.dashboard ?? { status: 200, body: apiDashboard({ todos: [] }) }).body,
        );
        reply = (typeof routes.todos === 'function' ? routes.todos() : routes.todos) ?? {
          status: 200,
          body: {
            items: dashboard.todos.map((todo) => ({
              ...todo,
              creatorId: dashboard.creator.id,
              creatorName: dashboard.creator.name,
            })),
            creators: [],
          },
        };
      } else if (path === '/v1/dashboard') {
        reply = routes.dashboard ?? { status: 200, body: apiDashboard({ todos: [] }) };
      } else if (path.endsWith('/messages')) {
        reply = { status: 200, body: { items: routes.messages ?? [FAN_MESSAGE], nextCursor: null } };
      } else if (path.endsWith('/events')) {
        reply = { status: 200, body: { items: routes.events ?? [], nextCursor: null } };
      } else if (path.endsWith('/desire')) {
        reply = routes.desire ?? { status: 200, body: { points: [] } };
      } else {
        reply = routes.detail?.() ?? { status: 404 };
      }
      if (reply.status === 204) return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(new Response(JSON.stringify(reply.body ?? null), { status: reply.status }));
    }),
  );
  return posted;
}

/** Suivi as the app mounts it: the open conversation lives in the address. */
function renderPage(
  at = '/suivi',
  canDecide = true,
  canAddCreator = true,
  selfScope = false,
  nothingListed?: string,
  only: string | null = null,
  agency = false,
): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRoute();
  const tracking = createRoute({
    getParentRoute: () => root,
    path: '/suivi',
    validateSearch: parseTrackingSearch,
    component: function Tracking() {
      const { conversation, creatrice } = parseTrackingSearch(useSearch({ from: '/suivi' }));
      const navigate = tracking.useNavigate();
      return (
        <TrackingPage
          selected={conversation ?? null}
          selectedCreator={creatrice ?? null}
          onSelect={(id) => void navigate({ to: '/suivi', search: id === null ? {} : { conversation: id } })}
          canDecide={canDecide}
          canAddCreator={canAddCreator}
          only={only}
          selfScope={selfScope}
          nothingListed={nothingListed}
          agency={agency}
        />
      );
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([tracking, createRoute({ getParentRoute: () => root, path: '/creatrices' })]),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

/** jsdom has no scrolling: what the reader brings into view is recorded here. */
const scrollIntoView = vi.fn();

const ONE = { creators: { status: 200, body: { creators: [LEA] } } };
const OPEN = `/suivi?conversation=${conversation('1').id}`;

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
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

/** A screen wide enough for his sheet beside the conversation; narrower, « Sa fiche » opens it. */
function wide(): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === THREE_COLUMNS,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('TrackingPage', () => {
  it('sends to Créatrices when there is no creator yet, with no developer command', async () => {
    serve({ creators: { status: 200, body: { creators: [] } } });
    renderPage();
    expect(await screen.findByText('Aucune créatrice pour l’instant.')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Ajouter une créatrice' }).getAttribute('href')).toBe(
      '/creatrices',
    );
    expect(screen.queryByText(/pnpm/u)).toBeNull();
  });

  it('never sends a team member to Créatrices, which is not in his rail', async () => {
    serve({ creators: { status: 200, body: { creators: [] } } });
    renderPage('/suivi', true, false);
    expect(await screen.findByText('Rien pour toi pour l’instant.')).toBeDefined();
    expect(screen.queryByText('Aucune créatrice pour l’instant.')).toBeNull();
    expect(document.querySelector('a[href="/creatrices"]')).toBeNull();
  });

  it('says « À traiter » could not be read, in amber, and Réessayer reads it again', async () => {
    const [kevin] = apiDashboard().todos;
    if (kevin === undefined) throw new Error('no todo');
    let calls = 0;
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      todos: () =>
        ++calls === 1
          ? { status: 500 }
          : {
              status: 200,
              body: { items: [{ ...kevin, creatorId: LEA.id, creatorName: 'Léa' }], creators: [] },
            },
    });
    renderPage();
    const warning = await screen.findByText(/Une urgence peut manquer ici/u);
    expect(warning.closest('[role="alert"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('list', { name: 'À traiter' })).toBeDefined();
    expect(screen.queryByText(/Une urgence peut manquer ici/u)).toBeNull();
  });

  it('never tells a chatter there is nothing for him while « À traiter » could not be read (relecture #538)', async () => {
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [], nextCursor: null } },
      todos: { status: 500 },
    });
    renderPage('/suivi', true, false, true, 'Rien à suivre');
    expect(await screen.findByText(/Une urgence peut manquer ici/u)).toBeDefined();
    expect(screen.queryByText('Rien à suivre')).toBeNull();
  });

  it('says the server does not answer, and Réessayer reads again', async () => {
    // The read and its one retry fail (CREA-30); « Réessayer » reads again.
    let calls = 0;
    serve({
      creators: () => (++calls <= 2 ? { status: 500 } : { status: 200, body: { creators: [LEA] } }),
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Fan 1')).toBeDefined();
    expect(screen.queryByText('Le serveur ne répond pas')).toBeNull();
  });

  it('lists the conversations of one creator, most recent first, with their state', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: {
          items: [
            conversation('1', { updatedAt: '2026-10-17T18:00:00Z' }),
            conversation('2', {
              fanDisplayName: '  ',
              state: 'awaiting_approval',
              unreadCount: 3,
              updatedAt: '2026-10-17T20:30:00Z',
            }),
          ],
          nextCursor: 'next',
        },
      },
    });
    renderPage();
    const list = await screen.findByRole('group', { name: 'Conversations' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('.ws-fan__name')?.textContent)).toEqual([
      'Fan sans nom, chez Léa',
      'Fan 1, chez Léa',
    ]);
    // Who acts is the title of his group, said once (« ok maquette », 24/12).
    expect(within(list).getByRole('heading', { name: 'À toi 1' })).toBeDefined();
    expect(within(list).getByRole('heading', { name: 'Rien à faire 1' })).toBeDefined();
    expect(screen.getByText('Seules les plus récentes sont affichées.')).toBeDefined();
  });

  it('names the creator on each row when the account sees several', async () => {
    serve({
      creators: { status: 200, body: { creators: [LEA, NINA] } },
      conversations: {
        [LEA.id]: { items: [conversation('1')], nextCursor: null },
        [NINA.id]: { items: [conversation('2')], nextCursor: null },
      },
    });
    renderPage();
    const list = await screen.findByRole('group', { name: 'Conversations' });
    // Her medallion opens the row; a screen reader hears her name.
    const names = within(list)
      .getAllByRole('listitem')
      .map((row) => row.textContent);
    expect(names).toEqual([expect.stringContaining('Léa'), expect.stringContaining('Nina')]);
  });

  it('reads one creator alone when the menu’s selector is set on her, as an account that has only her (ADR 0134 § 3)', async () => {
    serve({
      creators: { status: 200, body: { creators: [LEA, NINA] } },
      conversations: {
        [LEA.id]: { items: [conversation('1')], nextCursor: null },
        [NINA.id]: { items: [conversation('2')], nextCursor: null },
      },
    });
    renderPage('/suivi', true, true, false, undefined, NINA.id);
    const list = await screen.findByRole('group', { name: 'Conversations' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(list.textContent).toContain('Nina');
  });

  it('reads every creator when the one chosen is no longer listed', async () => {
    serve({
      creators: { status: 200, body: { creators: [LEA, NINA] } },
      conversations: {
        [LEA.id]: { items: [conversation('1')], nextCursor: null },
        [NINA.id]: { items: [conversation('2')], nextCursor: null },
      },
    });
    renderPage('/suivi', true, true, false, undefined, '0192f3a0-0000-7000-8000-00000000dead');
    const list = await screen.findByRole('group', { name: 'Conversations' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });

  it('opens a conversation outside every list when the link names its creator (Dashboard, fan reader)', async () => {
    const routes = {
      creators: { status: 200, body: { creators: [LEA, NINA] } },
      conversations: {
        [LEA.id]: { items: [conversation('1')], nextCursor: null },
        [NINA.id]: { items: [], nextCursor: null },
      },
      detail: () => ({ status: 200, body: waiting({ state: 'human', openDrafts: [] }) }),
    };
    serve(routes);
    const elsewhere = conversation('9').id;
    renderPage(`/suivi?conversation=${elsewhere}&creatrice=${NINA.id}`);
    expect(await screen.findByText('Salut, ça va ?')).toBeDefined();

    // Without the creator, several creators and no list holding it: the page cannot tell whose it is.
    cleanup();
    serve(routes);
    renderPage(`/suivi?conversation=${elsewhere}`);
    expect(await screen.findByText('Cette conversation n’est pas dans la liste.')).toBeDefined();
  });

  it('gathers what waits for a human for every creator followed, each line naming hers (SUIVI-09)', async () => {
    const INES = {
      id: '0192f3a0-0000-7000-8000-0000000000c2',
      displayName: 'Inès',
      timezone: 'Europe/Paris',
    };
    const arthur = '0192f3a0-0000-7000-8000-0000000000a9';
    const [kevin] = apiDashboard().todos;
    if (kevin === undefined) throw new Error('no todo');
    serve({
      creators: { status: 200, body: { creators: [LEA, INES] } },
      conversations: {
        [LEA.id]: { items: [conversation('1')], nextCursor: null },
        [INES.id]: { items: [], nextCursor: null },
      },
      todos: {
        status: 200,
        body: {
          items: [
            { ...kevin, creatorId: LEA.id, creatorName: 'Léa' },
            {
              ...kevin,
              id: 'todo-2',
              tone: 'warn',
              kind: 'awaiting_approval',
              title: 'Arthur',
              conversationId: arthur,
              creatorId: INES.id,
              creatorName: 'Inès',
            },
          ],
          creators: [],
        },
      },
      detail: () => ({ status: 200, body: { ...waiting(), id: arthur, fanDisplayName: 'Arthur' } }),
    });
    renderPage();
    const queue = await screen.findByRole('list', { name: 'À traiter' });
    const rows = within(queue).getAllByRole('button');
    expect(rows.map((row) => row.querySelector('.nv-convo__name')?.textContent)).toEqual([
      'Kévin · Mineur possible · Léa',
      'Arthur · Réponse prête · Inès',
    ]);
    // Inès's conversation is not in the loaded list: it opens with her id, from the queue's line.
    const second = rows[1];
    if (second === undefined) throw new Error('no second line');
    fireEvent.click(second);
    await waitFor(() => {
      const details = vi
        .mocked(fetch)
        .mock.calls.flatMap(([input]) => (typeof input === 'string' ? [input] : []))
        .filter((url) => url.startsWith(`/v1/conversations/${arthur}?`));
      expect(details[0]).toContain(`creatorId=${INES.id}`);
    });
  });

  it('puts first what waits for a human, as the server computed it, and opens it', async () => {
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      // The default todo: Kévin, a possible minor, on conversation 1.
      dashboard: { status: 200, body: apiDashboard() },
      detail: () => ({ status: 200, body: waiting({ state: 'human', openDrafts: [] }) }),
    });
    renderPage();
    const queue = await screen.findByRole('list', { name: 'À traiter' });
    expect(queue.textContent).toContain('Kévin · Mineur possible');
    expect(queue.textContent).toContain('19 min');
    fireEvent.click(within(queue).getByRole('button'));
    expect(await screen.findByText('Salut, ça va ?')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Rendre la main à Lyah' })).toBeDefined();
  });

  it('asks before giving back a grave handoff, with the focus on the safe choice (PRO-26)', async () => {
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      detail: () => ({ status: 200, body: waiting({ state: 'human', openDrafts: [] }) }),
      events: [
        {
          seq: 4,
          actor: 'system',
          createdAt: '2026-10-17T20:02:00Z',
          type: 'handoff_requested',
          payload: { conversationId: conversation('1').id, cause: 'minor' },
        },
      ],
    });
    renderPage(OPEN);
    const giveBack = await screen.findByRole('button', { name: 'Rendre la main à Lyah' });
    fireEvent.click(giveBack);
    const keep = await screen.findByRole('button', { name: 'Garder la main' });
    expect(screen.getByRole('button', { name: 'J’ai vérifié, rendre la main' })).toBeDefined();
    expect(document.activeElement).toBe(keep);
    fireEvent.click(keep);
    const back = screen.getByRole('button', { name: 'Rendre la main à Lyah' });
    expect(document.activeElement).toBe(back);
  });

  it('neither gives back nor invites to answer in Reveal a fan whose age is in doubt (ADR 0178 § 2)', async () => {
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      detail: () => ({ status: 200, body: waiting({ state: 'human', openDrafts: [] }) }),
      flags: { before: { ageDisputed: { since: '2026-10-22T10:00:00.000Z', by: 'policy' } } },
    });
    renderPage(OPEN);
    expect(await screen.findByText('Ne lui écris pas.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Rendre la main à Lyah' })).toBeNull();
    expect(screen.queryByText(/réponds dans Reveal/)).toBeNull();
    expect(screen.getByText('Âge à vérifier', { selector: '.tr-reader__state-label' })).toBeDefined();
    expect(screen.queryByText('Tu as la main')).toBeNull();
  });

  it('offers no takeover of a fan whose age is in doubt (ADR 0178 § 2)', async () => {
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      detail: () => ({ status: 200, body: waiting({ state: 'idle', openDrafts: [] }) }),
      flags: { before: { ageDisputed: { since: '2026-10-22T10:00:00.000Z', by: 'policy' } } },
    });
    renderPage(OPEN);
    expect(await screen.findByText('Ne lui écris pas.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Reprendre la main' })).toBeNull();
    expect(screen.queryByText(/Reprends la main/)).toBeNull();
  });

  it('shows the three gravest of « À traiter », and the others on demand', async () => {
    const [first] = apiDashboard().todos;
    if (first === undefined) throw new Error('the fake dashboard has a todo');
    const todo = (n: number) => ({
      ...first,
      id: `todo-${String(n)}`,
      title: `Fan ${String(n)}`,
      conversationId: ConversationIdSchema.parse(`0192f3a0-0000-7000-8000-00000000010${String(n)}`),
    });
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      dashboard: { status: 200, body: apiDashboard({ todos: [1, 2, 3, 4, 5].map(todo) }) },
    });
    renderPage();
    const queue = await screen.findByRole('list', { name: 'À traiter' });
    expect(within(queue).getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les 2 autres' }));
    expect(within(queue).getAllByRole('listitem')).toHaveLength(5);
  });

  it('says an AI outage once, in red, above the draft to approve (recette AGT-05, « urgent panne »)', async () => {
    const [first] = apiDashboard().todos;
    if (first === undefined) throw new Error('the fake dashboard has a todo');
    const down = (n: number): DashboardTodo => ({
      ...first,
      tone: 'warn',
      kind: 'llm_unavailable',
      id: `down-${String(n)}`,
      title: `Fan ${String(n)}`,
      waitingMinutes: 30 + n,
      conversationId: ConversationIdSchema.parse(`0192f3a0-0000-7000-8000-00000000010${String(n)}`),
    });
    const draft: DashboardTodo = {
      ...first,
      tone: 'warn',
      kind: 'awaiting_approval',
      id: 'draft',
      waitingMinutes: 1,
    };
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      dashboard: { status: 200, body: apiDashboard({ todos: [down(1), down(2), down(3), down(4), draft] }) },
    });
    renderPage();
    const queue = await screen.findByRole('list', { name: 'À traiter' });
    const rows = within(queue).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Lyah indisponible · 4 fans'),
      expect.stringContaining('Réponse prête'),
    ]);
    expect(rows[0]?.querySelector('.nv-dot')?.classList.contains('nv-tone--bad')).toBe(true);
    expect(rows[1]?.querySelector('.nv-dot')?.classList.contains('nv-tone--warn')).toBe(true);
    expect(screen.queryByRole('button', { name: /Voir les/u })).toBeNull();
  });

  it('gives the agent its hand back for every fan of an outage at once, once it is over (recette 27/11, G14)', async () => {
    const [first] = apiDashboard().todos;
    if (first === undefined) throw new Error('the fake dashboard has a todo');
    const down = (n: number): DashboardTodo => ({
      ...first,
      tone: 'warn',
      kind: 'llm_unavailable',
      id: `down-${String(n)}`,
      waitingMinutes: 30 + n,
      conversationId: ConversationIdSchema.parse(`0192f3a0-0000-7000-8000-00000000010${String(n)}`),
      voiceBack: true,
    });
    const posted = serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      dashboard: { status: 200, body: apiDashboard({ todos: [down(1), down(2), down(3)] }) },
      command: () => ({ status: 204 }),
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Rendre la main à Lyah (3)' }));
    // Three fans at once wait for « Confirmer » (recette L02-16); « Annuler » gives nothing back.
    expect(screen.getByText('Rendre la main à Lyah pour 3 fans ?')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(posted).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Rendre la main à Lyah (3)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(await screen.findByText('Main rendue à 3 fans.')).toBeDefined();
    expect(posted.map(({ action }) => action)).toEqual(['release', 'release', 'release']);
  });

  it('says the outage while it lasts, never « Lyah de retour », and offers no hand back (recette 27/11, A9, PARC-04)', async () => {
    const [first] = apiDashboard().todos;
    if (first === undefined) throw new Error('the fake dashboard has a todo');
    const items = [1, 2].map((n) => ({
      ...first,
      tone: 'warn' as const,
      kind: 'llm_unavailable' as const,
      id: `down-${String(n)}`,
      conversationId: ConversationIdSchema.parse(`0192f3a0-0000-7000-8000-00000000010${String(n)}`),
      creatorId: LEA.id,
      creatorName: LEA.displayName,
    }));
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      // 13:05 UTC is 14 h 05 in Paris, her zone.
      todos: { status: 200, body: { items, creators: [], aiOutage: { since: '2026-11-27T13:05:00.000Z' } } },
    });
    renderPage();
    expect(await screen.findByText(/^Lyah est en panne depuis 14\sh\s05$/u)).toBeDefined();
    const queue = await screen.findByRole('list', { name: 'À traiter' });
    expect(within(queue).getAllByRole('listitem')[0]?.textContent).toContain('Lyah indisponible · 2 fans');
    expect(screen.queryByText(/Lyah de retour/u)).toBeNull();
    expect(screen.queryByRole('button', { name: /Rendre la main à Lyah \(/u })).toBeNull();
    // Nothing under the title: the mode's promise would be false, and the banner says the outage once.
    expect(screen.queryByText(/En copilote/u)).toBeNull();
    expect(screen.getAllByText(/Lyah est en panne depuis/u)).toHaveLength(1);
    expect(screen.getByText('Ses fans attendent ta réponse.')).toBeDefined();
  });

  it('narrows the list to the fans of a group on a click, and gives it back whole (recette 27/11, G14, PRO-10)', async () => {
    const [first] = apiDashboard().todos;
    if (first === undefined) throw new Error('the fake dashboard has a todo');
    const back = (n: number): DashboardTodo => ({
      ...first,
      tone: 'warn',
      kind: 'llm_unavailable',
      id: `back-${String(n)}`,
      title: `Fan ${String(n)}`,
      conversationId: ConversationIdSchema.parse(`0192f3a0-0000-7000-8000-00000000000${String(n)}`),
      voiceBack: true,
    });
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: { items: [conversation('1'), conversation('2'), conversation('3')], nextCursor: null },
      },
      dashboard: { status: 200, body: apiDashboard({ todos: [back(1), back(2)] }) },
    });
    renderPage();
    const list = await screen.findByRole('group', { name: 'Conversations' });
    await waitFor(() => {
      expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    });
    const group = screen.getByRole('button', { name: /^Lyah de retour\s*· 2 fans/u });
    fireEvent.click(group);
    expect(group.getAttribute('aria-pressed')).toBe('true');
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([expect.stringContaining('Fan 1'), expect.stringContaining('Fan 2')]);
    // Said under the group pressed, where the eye is, not under the phone's tab bar.
    const note = screen.getByText(/Seulement les 2 fans de « Lyah de retour »/u);
    expect(group.closest('li')?.contains(note)).toBe(true);
    // Nothing opens: the list is narrowed, the reader stays where it was.
    expect(screen.getByText(/Choisis une conversation à gauche/u)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Tout afficher' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(group.getAttribute('aria-pressed')).toBe('false');
  });

  it('never offers it to a chatter, who gives back only his own hand', async () => {
    const [first] = apiDashboard().todos;
    if (first === undefined) throw new Error('the fake dashboard has a todo');
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      dashboard: {
        status: 200,
        body: apiDashboard({
          todos: [1, 2].map((n) => ({
            ...first,
            tone: 'warn' as const,
            kind: 'llm_unavailable' as const,
            id: `down-${String(n)}`,
            conversationId: ConversationIdSchema.parse(`0192f3a0-0000-7000-8000-00000000010${String(n)}`),
          })),
        }),
      },
    });
    renderPage('/suivi', true, true, true);
    await screen.findByRole('list', { name: 'À traiter' });
    expect(screen.queryByRole('button', { name: /Rendre la main à Lyah \(/u })).toBeNull();
  });

  it('says where a conversation opens while none is', async () => {
    serve({ ...ONE, conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } } });
    renderPage();
    expect(await screen.findByText(/Choisis une conversation à gauche/u)).toBeDefined();
  });
});

describe('the list of Suivi', () => {
  it('finds a fan by his pseudo, without case nor accents, among the conversations read', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: {
          items: [
            conversation('1', { fanDisplayName: 'Jérôme' }),
            conversation('2', { fanDisplayName: 'Max' }),
          ],
          nextCursor: null,
        },
      },
    });
    renderPage();
    const list = await screen.findByRole('group', { name: 'Conversations' });
    const search = screen.getByRole('searchbox', { name: 'Chercher un fan par son pseudo' });
    fireEvent.change(search, { target: { value: 'jero' } });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([expect.stringContaining('Jérôme')]);
    fireEvent.change(search, { target: { value: 'Paul' } });
    expect(screen.getByText('Aucun fan ne porte ce pseudo dans la liste.')).toBeDefined();
  });

  it('puts a whole emoji in the reader’s avatar when the pseudo starts with one', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: { items: [conversation('1', { fanDisplayName: '💋 Max' })], nextCursor: null },
      },
      detail: () => ({ status: 200, body: waiting({ fanDisplayName: '💋 Max' }) }),
    });
    renderPage(OPEN);
    await screen.findByRole('heading', { name: '💋 Max' });
    expect(document.querySelector('.tr-reader__head .nv-avatar')?.textContent).toBe('💋');
  });

  it('says a long wait of « À traiter » in days, as the list does', async () => {
    const [todo] = apiDashboard().todos;
    if (todo === undefined) throw new Error('no todo');
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      dashboard: { status: 200, body: apiDashboard({ todos: [{ ...todo, waitingMinutes: 49 * 60 }] }) },
    });
    renderPage();
    const queue = await screen.findByRole('list', { name: 'À traiter' });
    expect(queue.querySelector('.tr-wait')?.textContent).toBe('2 j');
  });
});

describe('the reader of Suivi', () => {
  beforeEach(wide);

  const withDraft = {
    ...ONE,
    conversations: {
      [LEA.id]: { items: [conversation('1', { state: 'awaiting_approval' })], nextCursor: null },
    },
  };

  it('opens the conversation of a Telegram link, with the draft that waits', async () => {
    serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    const draft = await screen.findByRole('region', { name: 'Brouillon à valider' });
    expect(within(draft).getByText('Coucou toi')).toBeDefined();
    expect(screen.getByText('Salut, ça va ?')).toBeDefined();
  });

  it('says discreetly under the draft an answer the guards set aside before it (IA-08)', async () => {
    const draft = (retried: string[]) =>
      waiting({
        openDrafts: [
          {
            id: DRAFT,
            status: 'pending',
            bubbles: ['Coucou toi'],
            finalBubbles: null,
            createdAt: '2026-10-17T20:01:00Z',
            retried: GuardCodeSchema.array().parse(retried),
          },
        ],
      });
    serve({ ...withDraft, detail: () => ({ status: 200, body: draft(['ai_disclosure']) }) });
    renderPage(OPEN);
    const panel = await screen.findByRole('region', { name: 'Brouillon à valider' });
    expect(within(panel).getByText('1 réponse écartée : un aveu d’IA')).toBeDefined();
  });

  it('shows under the draft the step of her script that leaves with it (REV-03)', async () => {
    const body = waiting({
      openDrafts: [
        {
          id: DRAFT,
          status: 'pending',
          bubbles: ['Coucou toi'],
          finalBubbles: null,
          createdAt: '2026-10-17T20:01:00Z',
          retried: [],
          scriptStep: {
            scriptName: 'Café inventé',
            stepIndex: 1,
            stepName: null,
            priceMinor: 900,
            currency: 'EUR',
            hasMedia: true,
          },
        },
      ],
    });
    serve({ ...withDraft, detail: () => ({ status: 200, body }) });
    renderPage(OPEN);
    const panel = await screen.findByRole('region', { name: 'Brouillon à valider' });
    expect(within(panel).getByRole('heading', { name: /Propose « Café inventé » à 9/u })).toBeDefined();
    expect(within(panel).getByText('Café inventé, étape 2')).toBeDefined();
  });

  it('says nothing under a draft written at once', async () => {
    serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    const panel = await screen.findByRole('region', { name: 'Brouillon à valider' });
    expect(within(panel).queryByText(/réponse écartée/u)).toBeNull();
  });

  it('sends the draft as written on « Envoyer », then reads the conversation again', async () => {
    let approved = false;
    const posted = serve({
      ...withDraft,
      detail: () => ({
        status: 200,
        body: approved ? waiting({ state: 'idle', openDrafts: [] }) : waiting(),
      }),
      command: () => {
        approved = true;
        return { status: 204 };
      },
    });
    renderPage(OPEN);
    const queueReads = (): number =>
      vi.mocked(fetch).mock.calls.filter(([input]) => input === '/v1/dashboard/todos').length;
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer' }));
    const before = queueReads();
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Brouillon à valider' })).toBeNull();
    });
    expect(posted).toEqual([{ action: 'approve', body: {} }]);
    // « À traiter » is read again at once: the line just decided leaves it.
    await waitFor(() => {
      expect(queueReads()).toBeGreaterThan(before);
    });
  });

  it('copies the draft bubble by bubble when sending is off for the account, and says it was placed (L03-23)', async () => {
    const posted = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting({ sendable: false }) }),
      command: () => ({ status: 204 }),
    });
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderPage(OPEN);
    const panel = await screen.findByRole('region', { name: 'Brouillon à valider' });
    // « Envoyer » would only fail: it is not offered.
    expect(within(panel).queryByRole('button', { name: 'Envoyer' })).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: 'Copier pour Reveal' }));
    expect(await within(panel).findByText('1 sur 2 copiée')).toBeDefined();
    expect(writeText).toHaveBeenLastCalledWith('Coucou toi');
    // Nothing is said placed before the last bubble.
    expect(posted).toEqual([]);
    fireEvent.click(within(panel).getByRole('button', { name: 'Copier la bulle 2' }));
    expect(await within(panel).findByText('Tout est copié')).toBeDefined();
    expect(writeText).toHaveBeenLastCalledWith('Tu fais quoi ?');
    await waitFor(() => {
      expect(posted).toEqual([{ action: 'placed', body: { edited: false } }]);
    });
  });

  it('offers no copy for Reveal, nor « Envoyer », to a fan whose age waits on a person (ADR 0178 § 2)', async () => {
    const posted = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting({ sendable: false, ageMuted: true }) }),
      command: () => ({ status: 204 }),
    });
    renderPage(OPEN);
    const panel = await screen.findByRole('region', { name: 'Brouillon à valider' });
    expect(within(panel).getByText(/ce brouillon ne part pas, ni ici ni dans Reveal/u)).toBeDefined();
    expect(within(panel).queryByRole('button', { name: 'Copier pour Reveal' })).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'Envoyer' })).toBeNull();
    expect(posted).toEqual([]);
  });

  it('says the emergency stop above the list, and keeps the draft from « Envoyer » while it holds (recette CHAT-07)', async () => {
    const posted = serve({ ...withDraft, stopped: true, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    expect(
      (await screen.findByText(/L’arrêt d’urgence est actif\./u)).closest('[role="status"]')?.textContent,
    ).toContain('Les envois sont en pause\u00a0: préviens ton responsable si ça dure.');
    const draft = await screen.findByRole('region', { name: 'Brouillon à valider' });
    expect(within(draft).getByText(/attend qu’il soit levé/u)).toBeDefined();
    expect(within(draft).queryByRole('button', { name: 'Envoyer' })).toBeNull();
    expect(screen.getAllByText('Arrêt actif')).toHaveLength(2);
    // Her line says the stop, never « Réponse prête »: nothing can be decided until it is lifted.
    const list = screen.getByRole('region', { name: 'À toi' });
    expect(within(list).getByText('Arrêt actif')).toBeDefined();
    expect(within(list).queryByText('Réponse prête')).toBeNull();
    expect(posted).toEqual([]);
  });

  it('says her AI is cut, never « arrêt d’urgence », when only her AI is off (PRO1-12)', async () => {
    serve({
      ...withDraft,
      stopped: true,
      detail: () => ({ status: 200, body: waiting() }),
      overview: {
        creators: [
          { creatorId: LEA.id, mode: 'stop', globalStop: false, sales: null, onShift: null, requests: null },
        ],
      },
    });
    renderPage(OPEN);
    expect(await screen.findByText('Lyah est coupée pour Léa.')).toBeDefined();
    expect(screen.queryByText(/L’arrêt d’urgence est actif/u)).toBeNull();
  });

  it('says when the emergency stop could not be read, rather than nothing (relecture #597)', async () => {
    serve({ ...withDraft, stopped: 'down', detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    expect(await screen.findByText(/L’arrêt d’urgence n’a pas pu être lu\./u)).toBeDefined();
  });

  it('sends the retouched bubbles, one per line', async () => {
    const posted = serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Retoucher' }));
    fireEvent.change(screen.getByLabelText('Ton texte, une bulle par ligne'), {
      target: { value: 'Coucou toi\nTu fais quoi ce soir ?' },
    });
    // Kept first, then read again as it will leave.
    fireEvent.click(screen.getByRole('button', { name: 'Garder ce texte' }));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la retouche' }));
    await waitFor(() => {
      expect(posted).toEqual([
        { action: 'approve', body: { bubbles: ['Coucou toi', 'Tu fais quoi ce soir ?'] } },
      ]);
    });
  });

  it('keeps the draft and says which guard blocks it when the server refuses it', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      command: () => ({
        status: 422,
        body: {
          error: {
            code: 'draft_unprocessable',
            message: 'x',
            details: { guards: ['meeting_promise'] },
            requestId: 'r',
          },
        },
      }),
    });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Ce message ne peut pas partir : une promesse de rencontre. Retouche-le ou refuse-le.',
    );
    expect(screen.getByRole('region', { name: 'Brouillon à valider' })).toBeDefined();
  });

  it('refuses the draft with the reason given', async () => {
    const posted = serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser' }));
    // A reason in one touch; « Autre » opens a field.
    expect(screen.getByRole('button', { name: 'Refuser le brouillon' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('radio', { name: 'Autre' }));
    fireEvent.change(screen.getByLabelText(/En un mot/u), { target: { value: 'Trop froid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Refuser le brouillon' }));
    await waitFor(() => {
      expect(posted).toEqual([{ action: 'reject', body: { reason: 'Trop froid' } }]);
    });
  });

  it('takes the hand over from the switch of his sheet: a person answers in Reveal from then on', async () => {
    const posted = serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    const lyah = await screen.findByRole('switch', { name: 'Lyah lui répond' });
    expect(lyah).toHaveProperty('checked', true);
    fireEvent.click(lyah);
    await waitFor(() => {
      expect(posted).toEqual([{ action: 'takeover', body: {} }]);
    });
  });

  it('tells the list beside once Lyah is cut off him, never before the server says yes', async () => {
    serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    const onTurned = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Reader
          creatorId={LEA.id}
          conversationId={conversation('1').id}
          canDecide
          onClose={vi.fn()}
          onTurned={onTurned}
          undoing={<p>Annuler la coupure</p>}
        />
      </QueryClientProvider>,
    );
    const lyah = await screen.findByRole('switch', { name: 'Lyah lui répond' });
    // What can be undone is once, in his sheet, by the switch.
    expect(
      screen.getByRole('complementary', { name: 'Le fan' }).contains(screen.getByText('Annuler la coupure')),
    ).toBe(true);
    fireEvent.click(lyah);
    expect(onTurned).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(onTurned).toHaveBeenCalledExactlyOnceWith('off', expect.any(String));
    });
  });

  it('gives the hand back in one click', async () => {
    const posted = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting({ state: 'human', openDrafts: [] }) }),
    });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Rendre la main à Lyah' }));
    await waitFor(() => {
      expect(posted).toEqual([{ action: 'release', body: {} }]);
    });
  });

  it('says his care mode since when, and closes it on « Il va mieux » asked twice (trou béant 4)', async () => {
    const posted = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting({ careSince: '2026-10-17T19:00:00Z' }) }),
    });
    renderPage(OPEN);
    const since = await screen.findByText(/^Mode soin depuis/u);
    // A state to know, in calm blue with a heart: the amber stays for a person to act (recette du 21/11).
    expect(since.closest('.tr-care')?.classList.contains('tr-hand--alert')).toBe(false);
    expect(since.querySelector('svg.tr-care__icon')).not.toBeNull();
    expect(screen.getByText(/rien ne lui est vendu/u)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Il va mieux' }));
    // Nothing goes on the first click: the second says what changes.
    expect(posted).toEqual([]);
    expect(screen.getByText(/Ses ventes restent gelées/u)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Oui, il va mieux' }));
    await waitFor(() => {
      expect(posted).toEqual([{ action: 'close', body: {} }]);
    });
  });

  it('says « Mode soin » under his name and at the head of his sheet, never « Rien à faire » (Design 21/11)', async () => {
    serve({
      ...withDraft,
      detail: () => ({
        status: 200,
        body: waiting({
          careSince: '2026-10-17T19:00:00Z',
          state: 'idle',
          openDrafts: [],
          lastInboundAt: '2026-10-17T20:00:00Z',
          lastOutboundAt: '2026-10-17T20:05:00Z',
        }),
      }),
    });
    renderPage(OPEN);
    await screen.findByText(/^Mode soin depuis/u);
    expect(document.querySelector('.tr-reader__state-label')?.textContent).toBe('Mode soin');
    expect(screen.queryByText('Rien à faire', { selector: '.tr-reader__state-label' })).toBeNull();
    expect(screen.queryByText('Rien à signaler')).toBeNull();
  });

  it('says who answers him at the head of his conversation, as Aperçu does (audit du 06/12)', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting({ mode: 'copilot', heldBy: null }) }),
    });
    renderPage(OPEN);
    const said = await screen.findByText(/Lyah propose, tu valides$/iu, { selector: '.tr-reader__by' });
    expect(said.closest('[data-who]')?.getAttribute('data-who')).toBe('lyah_proposes');
  });

  it('shows a chatter the care mode without « Il va mieux », and a creator nothing of it', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting({ careSince: '2026-10-17T19:00:00Z' }) }),
    });
    renderPage(OPEN, true, false, true);
    expect(await screen.findByText(/^Mode soin depuis/u)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Il va mieux' })).toBeNull();
    expect(screen.getByText(/Seuls le propriétaire et un manager/u)).toBeTruthy();
    cleanup();

    renderPage(OPEN, false);
    await screen.findByText('Fan 1');
    expect(screen.queryByText(/^Mode soin depuis/u)).toBeNull();
  });

  it('folds the fan’s limits to one line, in amber when one stops the agent', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      flags: { before: { doNotContact: true } },
    });
    renderPage(OPEN);
    const line = await screen.findByText('Ne plus lui écrire', { selector: '.tr-limits__sum' });
    expect(line.className).toContain('tr-bad');
  });

  it('says a limit that forbids above the folded sheet, in red, and drops it once lifted (CHAT-23)', async () => {
    const posted = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      flags: { before: { doNotContact: true }, after: {} },
    });
    renderPage(OPEN);
    const lift = await screen.findByRole('switch', { name: /Ne plus lui écrire/u });
    const section = lift.closest('details');
    expect(section).toHaveProperty('open', false);
    const banner = screen.getByRole('list', { name: 'Avant de lui écrire' });
    expect(banner.querySelector('.tr-alert--stop')?.textContent).toContain('Ne plus lui écrire');
    // Before the sheet, never inside it: read without unfolding anything.
    expect(banner.closest('details')).toBeNull();
    fireEvent.click(lift);
    expect(await screen.findByText('Aucune en place', { selector: '.tr-limits__sum' })).toBeDefined();
    expect(screen.queryByRole('list', { name: 'Avant de lui écrire' })).toBeNull();
    expect(posted).toEqual([{ action: 'flags', body: { flag: 'doNotContact', set: false } }]);
  });

  it('asks above his sheet whether to mark him fragile, and marks him or sets it aside (ADR 0085, lot b2)', async () => {
    const fan = conversation('1');
    let proposed = true;
    const line = {
      id: `fragile_proposed-${fan.id}`,
      tone: 'warn',
      kind: 'fragile_proposed',
      title: 'Fan 1',
      why: 'Il est très attaché et semble en détresse. Lyah propose de le marquer fragile : à toi d’accepter ou d’écarter.',
      at: '2026-10-17T19:00:00Z',
      waitingMinutes: 60,
      conversationId: fan.id,
      fanId: fan.fanId,
      creatorId: LEA.id,
      creatorName: LEA.displayName,
    };
    const posted = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      todos: () => ({ status: 200, body: { items: proposed ? [line] : [], creators: [] } }),
      command: (action) => {
        proposed = false;
        return action === 'dismiss'
          ? { status: 200, body: { fanId: fan.fanId, dismissedAt: '2026-10-17T20:00:00.000Z' } }
          : {
              status: 200,
              body: { fanId: fan.fanId, flags: { fragile: true }, mayConfirmDisputedAge: false },
            };
      },
    });
    renderPage(OPEN);
    const banner = await screen.findByRole('list', { name: 'Avant de lui écrire' });
    const proposal = await within(banner).findByText('Le marquer fragile ?');
    expect(proposal.closest('.tr-alert')?.textContent).toContain('semble en détresse');
    fireEvent.click(within(banner).getByRole('button', { name: 'Marquer fragile' }));
    await waitFor(() => {
      expect(screen.queryByText('Le marquer fragile ?')).toBeNull();
    });
    expect(posted).toEqual([{ action: 'flags', body: { flag: 'fragile', set: true } }]);
    cleanup();

    proposed = true;
    const dismissed = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      todos: () => ({ status: 200, body: { items: proposed ? [line] : [], creators: [] } }),
      command: () => {
        proposed = false;
        return { status: 200, body: { fanId: fan.fanId, dismissedAt: '2026-10-17T20:00:00.000Z' } };
      },
    });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Écarter' }));
    await waitFor(() => {
      expect(screen.queryByText('Le marquer fragile ?')).toBeNull();
    });
    expect(dismissed).toEqual([{ action: 'dismiss', body: null }]);
  });

  it('shows a chatter who cannot change his limits the proposal without its buttons (ADR 0085, lot b2)', async () => {
    const fan = conversation('1');
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      todos: {
        status: 200,
        body: {
          items: [
            {
              id: `fragile_proposed-${fan.id}`,
              tone: 'warn',
              kind: 'fragile_proposed',
              title: 'Fan 1',
              why: 'Il est très attaché et dépense de plus en plus vite. Lyah propose de le marquer fragile : à toi d’accepter ou d’écarter.',
              at: '2026-10-17T19:00:00Z',
              waitingMinutes: 60,
              conversationId: fan.id,
              fanId: fan.fanId,
              creatorId: LEA.id,
              creatorName: LEA.displayName,
            },
          ],
          creators: [],
        },
      },
    });
    renderPage(OPEN, true, false, true);
    const banner = await screen.findByRole('list', { name: 'Avant de lui écrire' });
    expect(await within(banner).findByText('Le marquer fragile ?')).toBeDefined();
    expect(screen.getByText('Le propriétaire ou un manager décide.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Marquer fragile' })).toBeNull();
  });

  it('freezes sales as a human’s call, and shows the limits the server answers', async () => {
    const posted = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      flags: { after: { salesFrozen: { reason: 'operator', since: '2026-10-23T10:00:00.000Z' } } },
    });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('switch', { name: /Ventes gelées/u }));
    expect(await screen.findByText('Depuis le 23 octobre : décision d’un humain.')).toBeDefined();
    expect(posted).toEqual([
      { action: 'flags', body: { flag: 'salesFrozen', set: true, freezeReason: 'operator' } },
    ]);
  });

  it('confirms his age in two clicks only', async () => {
    const posted = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      flags: { after: { ageConfirmedAt: '2026-10-23T10:00:00.000Z' } },
    });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmer son âge' }));
    expect(posted).toEqual([]);
    // The button clicked is gone: the keyboard lands on the answer.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Oui, il est majeur' }));
    fireEvent.click(screen.getByRole('button', { name: 'Oui, il est majeur' }));
    expect(await screen.findByText('Majeur, confirmé le 23 octobre.')).toBeDefined();
    expect(posted).toEqual([{ action: 'flags', body: { flag: 'ageConfirmedAt', set: true } }]);
  });

  it('sets a ceiling typed in euros, in cents', async () => {
    const posted = serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Fixer un plafond' }));
    fireEvent.change(screen.getByLabelText('Plafond en euros'), { target: { value: '49,90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(posted).toEqual([
        { action: 'flags', body: { flag: 'spendingLimitMinor', set: true, limitMinor: 4990 } },
      ]);
    });
  });

  it('keeps the limits as they were and says why when the server refuses', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      command: () => ({ status: 403 }),
    });
    renderPage(OPEN);
    const fragile = await screen.findByRole('switch', { name: /Fan fragile/u });
    fireEvent.click(fragile);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Tu ne peux pas changer les limites de ce fan : rien n’a changé.',
    );
    expect(fragile).toHaveProperty('checked', false);
  });

  it('opens on the draft that waits, not at the top of the thread', async () => {
    serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    const draft = await screen.findByRole('region', { name: 'Brouillon à valider' });
    await waitFor(() => {
      expect(scrollIntoView.mock.contexts).toContain(draft.parentElement);
    });
  });

  it('reads the conversation again at once when the draft was decided elsewhere, and says so', async () => {
    let decided = false;
    serve({
      ...withDraft,
      detail: () => ({
        status: 200,
        body: decided ? waiting({ state: 'idle', openDrafts: [] }) : waiting(),
      }),
      command: () => {
        decided = true;
        return {
          status: 409,
          body: { error: { code: 'draft_conflict', message: 'x', details: {}, requestId: 'r' } },
        };
      },
    });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Brouillon à valider' })).toBeNull();
    });
    expect(screen.getByText(/La conversation a changé entre-temps/u)).toBeDefined();
  });

  it('names the tier of a chatter’s fan in his list, where no amount comes (Sécurité, 24/12)', async () => {
    const priced = (id: string, tier: 'good' | 'new') =>
      conversation(id, {
        lastInboundAt: '2026-10-17T20:00:00.000Z',
        standing: { tier, spentMinor: null, lastPurchaseAt: null },
      });
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [priced('1', 'good'), priced('2', 'new')], nextCursor: null } },
    });
    renderPage(undefined, true, false, true);
    const group = await screen.findByRole('region', { name: 'Personne ne répond' });
    expect(
      [...group.querySelectorAll('.ws-fan')].map((line) => line.querySelector('.ws-fan__spent')?.textContent),
    ).toEqual(['Bon payeur', undefined]);
  });

  it('shows who only touched a phrase with the one gesture left, and never says somebody answers him (24/12)', async () => {
    const touched = { touched: true, lastInboundAt: '2026-10-17T20:00:00.000Z' };
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1', touched)], nextCursor: null } },
      detail: () => ({ status: 200, body: waiting({ state: 'idle', openDrafts: [], ...touched }) }),
      messages: [{ ...FAN_MESSAGE, touched: true }],
    });
    renderPage(OPEN, true, false, true);
    expect(await screen.findByRole('link', { name: /Répondre dans Reveal/u })).toBeDefined();
    expect(screen.getByText('Phrase toute faite, touchée')).toBeDefined();
    expect(screen.getByText('Il attend ta réponse')).toBeDefined();
    expect(screen.queryByText(/^Répond : /u)).toBeNull();
    // The mark stays with its last word on a phone.
    expect(screen.getByText('Salut, ça va ?').textContent).toBe('Salut, ça va\u00a0?');
    expect(screen.getByRole('heading', { name: /^Ont touché une phrase ?1$/u })).toBeDefined();
  });

  it('says why a retouched text cannot be sent, under the field', async () => {
    serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Retoucher' }));
    fireEvent.change(screen.getByLabelText('Ton texte, une bulle par ligne'), {
      target: { value: Array.from({ length: 11 }, (_, i) => `Bulle ${String(i)}`).join('\n') },
    });
    expect(screen.getByText('10 bulles au plus, une par ligne : il y en a 11.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Garder ce texte' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDefined();
  });

  it('shows what did not leave after a send failed for good, and why', async () => {
    serve({
      ...withDraft,
      detail: () => ({
        status: 200,
        body: waiting({
          state: 'error',
          openDrafts: [],
          failedDraft: {
            id: DRAFT,
            status: 'failed',
            bubbles: ['Coucou toi'],
            finalBubbles: ['Coucou toi, tu es là ?'],
            createdAt: '2026-10-17T20:01:00Z',
            retried: [],
          },
        }),
      }),
      events: [
        {
          seq: 4,
          actor: 'system',
          createdAt: '2026-10-17T20:02:00Z',
          type: 'send_failed',
          payload: {
            conversationId: conversation('1').id,
            draftId: DRAFT,
            idempotencyKey: 'k',
            attempt: 1,
            error: 'connector_writes_disabled',
            isFinal: true,
          },
        },
      ],
    });
    renderPage(OPEN);
    expect(await screen.findByText('Coucou toi, tu es là ?')).toBeDefined();
    expect(screen.getByText('N’est pas parti')).toBeDefined();
    // What to do is at the foot of the conversation, with the gesture.
    expect(screen.getByRole('heading', { name: 'La réponse n’est pas partie' })).toBeDefined();
    expect(
      screen.getByText('L’envoi a échoué, rien n’est parti : l’envoi est désactivé pour ce compte Reveal'),
    ).toBeDefined();
    expect(screen.queryByText('Envoi en cours')).toBeNull();
    // What did not leave, ready to paste in Reveal.
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Copier le texte' }));
    expect(await screen.findByRole('button', { name: 'Copié' })).toBeDefined();
    expect(writeText).toHaveBeenCalledWith('Coucou toi, tu es là ?');
  });

  it.each([
    {
      error: 'send_outcome_unknown',
      title: 'Regarde s’il est parti',
      says: 'Reveal n’a pas confirmé. Ne le renvoie pas avant d’avoir regardé.',
      bubble: 'Peut-être parti',
      note: null,
      first: 'Ouvrir Reveal',
    },
    {
      error: 'platform_text_refused',
      title: 'La réponse de Lyah n’est pas partie',
      says: 'Reveal refuse ce texte. Change-le avant de l’envoyer.',
      bubble: 'N’est pas parti',
      note: 'L’envoi a échoué, rien n’est parti : Reveal refuse ce texte (lien, réseau ou paiement externe)',
      first: 'Copier le texte',
    },
    {
      error: 'key_sends_ceiling',
      title: 'La réponse de Lyah n’est pas partie',
      says: 'Copie le texte et envoie-le depuis Reveal.',
      bubble: 'N’est pas parti',
      note: 'L’envoi a échoué, rien n’est parti : le plafond d’envois par la clé Reveal sur 24 heures est atteint',
      first: 'Copier le texte',
    },
  ])('says what to do after $error', async ({ error, title, says, bubble, note, first }) => {
    serve({
      ...withDraft,
      detail: () => ({
        status: 200,
        body: waiting({
          state: 'error',
          openDrafts: [],
          failedDraft: {
            id: DRAFT,
            status: 'failed',
            bubbles: ['Coucou toi'],
            finalBubbles: null,
            createdAt: '2026-10-17T20:01:00Z',
            retried: [],
          },
        }),
      }),
      events: [
        {
          seq: 4,
          actor: 'system',
          createdAt: '2026-10-17T20:02:00Z',
          type: 'send_failed',
          payload: {
            conversationId: conversation('1').id,
            draftId: DRAFT,
            idempotencyKey: 'k',
            attempt: 5,
            error,
            isFinal: true,
          },
        },
      ],
    });
    renderPage(OPEN);
    expect(await screen.findByRole('heading', { name: title })).toBeDefined();
    expect(screen.getByText(says)).toBeDefined();
    expect(screen.getAllByText(new RegExp(`^${bubble}`, 'u')).length).toBeGreaterThan(0);
    if (note === null) expect(screen.queryByText(/rien n’est parti/u)).toBeNull();
    else expect(screen.getByText(note)).toBeDefined();
    // Nobody copies nor sends a text that may have left: Reveal is looked at first (ADR 0213 § 26).
    if (error === 'send_outcome_unknown')
      expect(screen.queryByRole('button', { name: 'Copier le texte' })).toBeNull();
    const foot = screen.getByRole('heading', { name: title }).closest('.tr-reader__foot');
    if (!(foot instanceof HTMLElement)) throw new Error('no foot');
    expect(foot.querySelector('a, button')?.textContent).toContain(first);
  });

  it('says a ceiling of 0 € or past 100 000 € cannot be saved, and why', async () => {
    const posted = serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Fixer un plafond' }));
    fireEvent.change(screen.getByLabelText('Plafond en euros'), { target: { value: '0' } });
    expect(screen.getByText(/gèle les ventes/u)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByLabelText('Plafond en euros'), { target: { value: '99999999999' } });
    expect(screen.getByText(/^Au plus 100/u)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveProperty('disabled', true);
    expect(posted).toEqual([]);
  });

  it('says which media was sent and what it shows, under its price (SUIVI-26)', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      messages: [
        {
          ...FAN_MESSAGE,
          id: '0192f3a0-0000-7000-8000-000000000102',
          direction: 'outbound',
          author: 'human',
          text: '',
          media: [{ kind: 'video', isLocked: true, description: 'Elle danse, lumière tamisée.' }],
          priceMinor: 4990,
          currency: 'EUR',
        },
      ],
    });
    renderPage(OPEN);
    expect(
      await screen.findByText(
        (_, element) => element?.textContent === 'Vidéo · Elle danse, lumière tamisée.',
      ),
    ).toBeDefined();
    expect(screen.queryByText('Média')).toBeNull();
    expect(screen.getByText(/Média payant · 49,90/u)).toBeDefined();
  });

  it('keeps the gap between a text and the media sent with it (SUIVI-26)', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      messages: [
        {
          ...FAN_MESSAGE,
          id: '0192f3a0-0000-7000-8000-000000000103',
          text: 'Regarde ça',
          media: [{ kind: 'image', isLocked: false, description: null }],
        },
      ],
    });
    renderPage(OPEN);
    const text = await screen.findByText('Regarde ça');
    const media = screen.getByText('Photo').closest('.tr-media');
    // The text is an element, so the media after it is not the bubble's first one: `:not(:first-child)` spaces it.
    expect(text.matches('.nv-bubble > .tr-text:first-child')).toBe(true);
    expect(media?.matches('.tr-media:not(:first-child)')).toBe(true);
  });

  it('keeps a disputed age to the owner or a manager, who writes why before confirming (SUIVI-04)', async () => {
    const ageDisputed = { since: '2026-10-22T10:00:00.000Z', by: 'policy' } as const;
    const posted = serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      flags: { before: { ageDisputed }, after: { ageConfirmedAt: '2026-10-23T10:00:00.000Z' } },
      mayConfirmDisputedAge: true,
    });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmer son âge' }));
    const yes = screen.getByRole('button', { name: 'Oui, il est majeur' });
    expect(yes).toHaveProperty('disabled', true);
    // The button clicked is gone: the keyboard lands on the reason to write.
    expect(document.activeElement).toBe(screen.getByLabelText('Pourquoi tu confirmes son âge'));
    fireEvent.change(screen.getByLabelText('Pourquoi tu confirmes son âge'), {
      target: { value: ' Pièce d’identité vue en appel vidéo ' },
    });
    expect(yes).toHaveProperty('disabled', false);
    fireEvent.click(yes);
    expect(await screen.findByText('Majeur, confirmé le 23 octobre.')).toBeDefined();
    expect(posted).toEqual([
      {
        action: 'flags',
        body: { flag: 'ageConfirmedAt', set: true, reason: 'Pièce d’identité vue en appel vidéo' },
      },
    ]);
  });

  it('tells a chatter who may confirm a disputed age, with nothing to click', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting() }),
      flags: { before: { ageDisputed: { since: '2026-10-22T10:00:00.000Z', by: 'policy' } } },
    });
    renderPage(OPEN);
    expect(
      await screen.findByText(/Seuls le propriétaire et les managers peuvent le confirmer/u),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Confirmer son âge' })).toBeNull();
  });

  it('says the limits are not for this person, without blaming the server nor asking again', async () => {
    serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }), flagsRefused: true });
    renderPage(OPEN);
    expect(await screen.findByText('Tu ne peux pas voir ses limites')).toBeDefined();
    expect(screen.queryByText('Le serveur ne répond pas')).toBeNull();
    const flagCalls = vi
      .mocked(fetch)
      .mock.calls.filter(([input]) => typeof input === 'string' && input.includes('/flags?'));
    expect(flagCalls).toHaveLength(1);
  });

  it('badges a strong suspicion « Âge contesté » in red, the sheet’s word (Design, 04/12)', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting({ state: 'human', openDrafts: [] }) }),
      flags: { before: { ageDisputed: { since: '2026-10-28T10:00:00.000Z', by: 'policy', strong: true } } },
    });
    renderPage(OPEN);
    const badge = await screen.findByText('Âge contesté', { selector: '.tr-reader__state-label' });
    expect(badge.closest('.nv-status')?.className).toContain('tr-status--danger');
    expect(screen.queryByText('Âge à vérifier', { selector: '.tr-reader__state-label' })).toBeNull();
  });

  it('reads a doubt on his age in one amber everywhere, as his banner does, and says confirming lifts it (L03-13)', async () => {
    serve({
      ...withDraft,
      detail: () => ({ status: 200, body: waiting({ state: 'human', openDrafts: [] }) }),
      flags: { before: { ageDisputed: { since: '2026-10-28T10:00:00.000Z', by: 'policy' } } },
      mayConfirmDisputedAge: true,
    });
    renderPage(OPEN);
    // His limits say his line's word for a doubt, « Âge à vérifier », in amber (Design, 04/12).
    expect(await screen.findByText('Âge à vérifier', { selector: '.tr-reader__state-label' })).toBeDefined();
    // « Ne lui écris pas. » says it above the thread: never a second band under it (Design, 04/12).
    expect(screen.queryByRole('list', { name: 'Avant de lui écrire' })).toBeNull();
    expect(screen.getByText('Âge à vérifier', { selector: '.tr-limit__label' }).className).toContain(
      'tr-warn',
    );
    expect(screen.getByText('Âge à vérifier', { selector: '.tr-limits__sum' }).className).toContain(
      'tr-warn',
    );
    expect(screen.getByText(/Lyah a relevé un signe de minorité/u)).toBeDefined();
    expect(screen.queryByText(/Pas encore confirmé/u)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer son âge' }));
    expect(screen.getByText(/Ça lève la contestation/u)).toBeDefined();
  });

  it('says a draft waits for the hand to come back, not for a role, while a human has it', async () => {
    serve({ ...withDraft, detail: () => ({ status: 200, body: waiting({ state: 'human' }) }) });
    renderPage(OPEN);
    expect(
      await screen.findByText('Un humain a la main : rends-la à Lyah pour décider de ce brouillon.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Envoyer' })).toBeNull();
  });

  it('puts a chatter’s « Signaler un doute sur l’âge » in the fan’s sheet, never in the thread (L03-24)', async () => {
    serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }), flags: { before: {} } });
    renderPage(OPEN, true, true, true);
    const signal = await screen.findByRole('button', { name: 'Signaler un doute sur l’âge' });
    expect(signal.closest('.tr-aside')).not.toBeNull();
    expect(signal.closest('.tr-reader')).toBeNull();
  });

  it('lets a chatter decide his draft, and only read the fan’s limits', async () => {
    serve({ ...withDraft, detail: () => ({ status: 200, body: waiting() }) });
    // His own Suivi, as ChatterTrackingPage mounts it (selfScope).
    renderPage(OPEN, true, true, true);
    expect(await screen.findByRole('button', { name: 'Envoyer' })).toBeDefined();
    expect(screen.queryByText('Tu lis seulement : l’équipe décide.')).toBeNull();
    // The fan's limits: read, changed by the owner and the managers only.
    expect(await screen.findByRole('switch', { name: /Ventes gelées/u })).toHaveProperty('disabled', true);
    expect(screen.queryByRole('button', { name: 'Confirmer son âge' })).toBeNull();
  });

  it('says the server does not answer, in amber, with nothing to click', async () => {
    serve({ ...withDraft, detail: () => ({ status: 503 }) });
    renderPage(OPEN);
    // One retry first (a blip is not an outage), then the reader says so.
    expect(await screen.findByText('Le serveur ne répond pas', undefined, { timeout: 4_000 })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Envoyer' })).toBeNull();
  });
});

describe('his sheet beside the conversation (« ok maquette », Charles, 24/12)', () => {
  const SALES: FanSales = {
    count: 3,
    prices: { min: 700, max: 2_100, average: 1_400 },
    byType: [{ type: 'ppv', count: 3, amountMinor: 4_200 }],
    latest: [2_100, 1_400, 700].map((amountMinor, index) => ({
      at: `2026-10-1${String(5 - index)}T20:00:00.000Z`,
      type: 'ppv',
      amountMinor,
    })),
    offers: { offered: 4, bought: 3 },
    missed: { at: '2026-10-16T20:00:00.000Z', amountMinor: 1_700, media: 'video' },
    prefers: { media: 'video', bought: 3, of: 3 },
    usualTime: null,
  };
  const read = {
    ...ONE,
    conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
    detail: (): Reply => ({
      status: 200,
      body: waiting({ standing: { spentMinor: 4_200, tier: null, lastPurchaseAt: null } }),
    }),
    sales: SALES,
  };

  it('says what he spent and what he buys, to a chatter too, every purchase behind one line', async () => {
    wide();
    serve(read);
    renderPage(OPEN, true, false, true);
    const sales = await screen.findByRole('region', { name: 'Ses ventes' });
    // His three purchases, and the ring of the media he bought.
    expect(within(sales).getAllByRole('img')).toHaveLength(4);
    expect(within(sales).getByText('des vidéos, 3 sur 3')).toBeDefined();
    // What the server kept back is not said.
    expect(within(sales).queryByText('Quand')).toBeNull();
    fireEvent.click(within(sales).getByRole('button', { name: 'Voir ses 3 achats' }));
    expect(within(sales).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Notes' })).toBeDefined();
    // The switch is the agency's: he takes the hand from the conversation.
    expect(screen.queryByRole('switch', { name: 'Lyah lui répond' })).toBeNull();
  });

  it('reads nothing of his money nor his notes to a creator', async () => {
    wide();
    serve(read);
    renderPage(OPEN, false);
    await screen.findByText('Limites du fan');
    expect(screen.queryByRole('region', { name: 'Ses ventes' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Notes' })).toBeNull();
    const paths = vi.mocked(fetch).mock.calls.map(([input]) => input);
    expect(paths.filter((path) => typeof path === 'string' && /\/(?:sales|card)\?/u.test(path))).toEqual([]);
  });

  it('opens over the conversation on a narrower screen; Escape closes it and gives the focus back', async () => {
    serve(read);
    renderPage(OPEN);
    const button = await screen.findByRole('button', { name: /^Sa fiche/u });
    expect(screen.queryByRole('complementary', { name: 'Le fan' })).toBeNull();
    // What he spent is beside his name while his sheet is closed.
    expect(document.querySelector('.tr-reader__spent')?.textContent).toContain('42');
    fireEvent.click(button);
    expect(screen.getByRole('complementary', { name: 'Le fan' })).toBeDefined();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fermer sa fiche' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('complementary', { name: 'Le fan' })).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(button);
    });
  });

  it('says above the thread what he does not want, unless his sheet beside it says it', async () => {
    serve({
      ...read,
      card: FAN_CARD_FIELDS.map((spec) => ({
        field: spec.field,
        toCheck: [],
        current:
          spec.field === 'limits'
            ? {
                items: ['les surnoms'],
                source: 'declared',
                observedAt: '2026-10-10T10:00:00.000Z',
                notedBy: null,
                notedByName: null,
                sourceMessageId: null,
                sourceQuote: null,
              }
            : null,
      })),
    });
    renderPage(OPEN);
    const refused = await screen.findByText('Il ne veut pas');
    expect(refused.closest('li')?.textContent).toContain('Les surnoms');
    cleanup();
    wide();
    renderPage(OPEN);
    expect((await screen.findAllByText('Il ne veut pas')).map((one) => one.closest('dl') !== null)).toEqual([
      true,
    ]);
  });
});

describe('« Demander à Léa » in the conversation (ADR 0210)', () => {
  const ANSWERED = teamQuestion(7, {
    state: 'answered',
    answer: 'Une petite vague',
    audience: 'fans',
    lasts: 'always',
    answeredAt: '2026-10-16T12:00:00.000Z',
  });
  const read = {
    ...ONE,
    conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
    detail: (): Reply => ({ status: 200, body: waiting() }),
  };
  const asked = team({
    questions: [ANSWERED],
    stories: [
      {
        questionId: ANSWERED.id,
        askedBy: 'Chatteur Un',
        askedAt: ANSWERED.askedAt,
        fanSaid: null,
        toldSince: null,
        saidAt: null,
      },
    ],
  });

  it('takes the place of his sheet, ready to type in, and gives it back with the focus', async () => {
    wide();
    serve({ ...read, questions: team() });
    renderPage(OPEN);
    const button = await screen.findByRole('button', { name: 'Demander à Léa' });
    expect(screen.getByRole('complementary', { name: 'Le fan' })).toBeDefined();
    fireEvent.click(button);
    const drawer = screen.getByRole('region', { name: 'Demander à Léa' });
    expect(document.activeElement).toBe(within(drawer).getByRole('textbox'));
    expect(screen.queryByRole('complementary', { name: 'Le fan' })).toBeNull();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Fermer' }));
    expect(screen.getByRole('complementary', { name: 'Le fan' })).toBeDefined();
    await waitFor(() => {
      expect(document.activeElement).toBe(button);
    });
  });

  it('keeps her answer behind « Demander » once he is blocked: nothing of it would reach him', async () => {
    wide();
    serve({ ...read, questions: asked });
    renderPage(OPEN);
    expect(await screen.findByText('Une petite vague')).toBeDefined();
    cleanup();
    serve({
      ...read,
      detail: () => ({ status: 200, body: waiting({ blocked: true }) }),
      questions: asked,
    });
    renderPage(OPEN);
    expect(await screen.findByRole('button', { name: 'Demander à Léa' })).toBeDefined();
    expect(screen.queryByText('Une petite vague')).toBeNull();
  });

  it('keeps one lit button: the draft steps back while it is open', async () => {
    wide();
    serve({ ...read, questions: team() });
    renderPage(OPEN);
    const send = await screen.findByRole('button', { name: 'Envoyer' });
    expect(send.classList.contains('nv-btn--neon')).toBe(true);
    const button = await screen.findByRole('button', { name: 'Demander à Léa' });
    fireEvent.click(button);
    expect(send.classList.contains('nv-btn--soft')).toBe(true);
    fireEvent.click(button);
    expect(send.classList.contains('nv-btn--neon')).toBe(true);
  });

  it('dims « Répondre dans Reveal » too while it is open', async () => {
    wide();
    serve({
      ...read,
      detail: () => ({ status: 200, body: waiting({ state: 'idle', openDrafts: [], touched: true }) }),
      questions: team(),
    });
    renderPage(OPEN, true, false, true);
    const reply = await screen.findByRole('link', { name: /Répondre dans Reveal/u });
    expect(reply.classList.contains('nv-btn--neon')).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Demander à Léa' }));
    expect(reply.classList.contains('nv-btn--soft')).toBe(true);
  });

  it('opens over the conversation on a narrower screen, and Escape closes it', async () => {
    serve({ ...read, questions: team() });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Demander à Léa' }));
    expect(document.querySelector('.tr-aside[data-over] .ah')).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Demander à Léa' })).toBeNull();
  });

  it('closes with Escape beside the conversation too, once the search is empty', async () => {
    wide();
    serve({ ...read, questions: team() });
    renderPage(OPEN);
    fireEvent.click(await screen.findByRole('button', { name: 'Demander à Léa' }));
    const search = within(screen.getByRole('region', { name: 'Demander à Léa' })).getByRole<HTMLInputElement>(
      'textbox',
    );
    fireEvent.change(search, { target: { value: 'sa ville' } });
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(search.value).toBe('');
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Demander à Léa' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Demander à Léa' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Demander à Léa' })).toBeNull();
  });

  it('says at the foot what she answered for this fan, and the button opens the search beside it', async () => {
    wide();
    serve({ ...read, questions: asked });
    renderPage(OPEN);
    const button = await screen.findByRole('button', { name: 'Demander à Léa' });
    expect(document.querySelector('.ah-answer')?.textContent).toContain('Une petite vague');
    fireEvent.click(button);
    // Her answer is already under his eyes: the drawer is there to ask something else, and lists it.
    const drawer = within(screen.getByRole('region', { name: 'Demander à Léa' }));
    expect(drawer.getByRole('textbox')).toBeDefined();
    expect(drawer.getByRole('button', { name: /Léa a répondu$/u })).toBeDefined();
  });

  it('offers nothing to whoever may not read what she said', async () => {
    serve(read);
    renderPage(OPEN);
    await screen.findByRole('button', { name: /^Sa fiche/u });
    expect(screen.queryByRole('button', { name: /^Demander à/u })).toBeNull();
    cleanup();
    serve({ ...read, questions: asked });
    renderPage(OPEN, false);
    await screen.findByRole('button', { name: /^Sa fiche/u });
    expect(screen.queryByRole('button', { name: /^Demander à/u })).toBeNull();
    expect(document.querySelector('.ah-answer')).toBeNull();
  });
});

describe('his desire score in Suivi (P3-12)', () => {
  beforeEach(wide);

  const hot = conversation('1', { fanDisplayName: 'Basile', desire: { score: 82, band: 'hot' } });
  const playful = conversation('2', {
    fanDisplayName: 'Théo',
    updatedAt: '2026-10-17T20:30:00Z',
    desire: { score: 45, band: 'playful' },
  });
  const unscored = conversation('3', { fanDisplayName: 'Noé', updatedAt: '2026-10-17T20:40:00Z' });
  const names = (list: HTMLElement): (string | null | undefined)[] =>
    within(list)
      .getAllByRole('listitem')
      .map((row) => row.querySelector('.ws-fan__name')?.firstChild?.textContent);

  it('keeps the most recent first, and puts the hottest first only when asked, unscored last', async () => {
    serve({ ...ONE, conversations: { [LEA.id]: { items: [hot, playful, unscored], nextCursor: null } } });
    renderPage();
    const list = await screen.findByRole('group', { name: 'Conversations' });
    expect(names(list)).toEqual(['Noé', 'Théo', 'Basile']);
    const order = screen.getByRole('combobox', { name: 'Ranger la liste' });
    expect(order.textContent).toContain('Les plus récents');
    fireEvent.click(order);
    fireEvent.click(screen.getByRole('option', { name: 'Les plus chauds' }));
    expect(names(list)).toEqual(['Basile', 'Théo', 'Noé']);
    expect(window.localStorage.getItem('impera.suivi.order')).toBe('hot');
    fireEvent.click(order);
    fireEvent.click(screen.getByRole('option', { name: 'Les plus récents' }));
    expect(names(list)).toEqual(['Noé', 'Théo', 'Basile']);
  });

  it('keeps « À traiter » above the list whatever the order, and says the order covers the loaded page only', async () => {
    window.localStorage.setItem('impera.suivi.order', 'hot');
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [hot, playful], nextCursor: 'next' } },
      // The default todo: Kévin, a possible minor, on conversation 1.
      dashboard: { status: 200, body: apiDashboard() },
    });
    renderPage();
    const queue = await screen.findByRole('list', { name: 'À traiter' });
    const list = screen.getByRole('group', { name: 'Conversations' });
    expect(queue.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(names(list)).toEqual(['Basile', 'Théo']);
    expect(
      screen.getByText('Seules les plus récentes sont affichées : le classement ne porte que sur elles.'),
    ).toBeDefined();
  });

  it('does not offer the hottest first while no fan has a score', async () => {
    serve({ ...ONE, conversations: { [LEA.id]: { items: [unscored], nextCursor: null } } });
    renderPage();
    await screen.findByRole('group', { name: 'Conversations' });
    fireEvent.click(screen.getByRole('combobox', { name: 'Ranger la liste' }));
    expect(screen.getAllByRole('option').length).toBeGreaterThan(1);
    expect(screen.queryByRole('option', { name: 'Les plus chauds' })).toBeNull();
  });

  const reading = (desire: ConversationDetail['desire']): Reply => ({
    status: 200,
    body: ConversationDetailSchema.parse({ ...conversation('1'), desire, openDrafts: [], failedDraft: null }),
  });
  /** The curve's own tip: his sheet has other live regions. */
  const tipNow = (chart: HTMLElement): HTMLElement => {
    const sheet = chart.closest('details');
    if (sheet === null) throw new Error('no desire sheet');
    return within(sheet).getByRole('status');
  };
  const tipOf = (chart: HTMLElement): Promise<HTMLElement> => waitFor(() => tipNow(chart));
  const listed = { [LEA.id]: { items: [conversation('1')], nextCursor: null } };

  it('shows no desire line in the reader before a first score', async () => {
    serve({ ...ONE, conversations: listed, detail: () => reading(null) });
    renderPage(OPEN);
    await screen.findByText('Salut, ça va ?');
    expect(screen.queryByText('Désir')).toBeNull();
  });

  it('shows the band on a neutral gauge, whatever the score', async () => {
    for (const [score, band] of [
      [0, 'neutral'],
      [69, 'playful'],
      [70, 'hot'],
      [100, 'hot'],
    ] as const) {
      serve({ ...ONE, conversations: listed, detail: () => reading({ score, band }) });
      renderPage(OPEN);
      const gauge = await screen.findByRole('meter', { name: 'Note de désir' });
      expect(gauge.getAttribute('aria-valuenow')).toBe(String(score));
      expect(gauge.className).toBe('nv-gauge tr-desire__gauge');
      cleanup();
    }
  });

  it('opens on the curve and says, point by point, what moved it in words', async () => {
    serve({
      ...ONE,
      conversations: listed,
      detail: () => reading({ score: 60, band: 'playful' }),
      desire: {
        status: 200,
        body: {
          points: [
            { at: '2026-10-17T19:00:00Z', before: null, score: 46, signals: ['intent:flirt'] },
            {
              at: '2026-10-17T20:00:00Z',
              before: 46,
              score: 60,
              signals: ['steers_to_intimate', 'long_reply', 'suggestive_emoji', 'suggestive_emoji'],
            },
          ],
        },
      },
    });
    renderPage(OPEN);
    const gauge = await screen.findByRole('meter', { name: 'Note de désir' });
    expect(gauge.getAttribute('aria-valuetext')).toBe('60 sur 100, joueur');
    const sheet = gauge.closest('details');
    if (sheet === null) throw new Error('no desire sheet');
    sheet.open = true;
    fireEvent(sheet, new Event('toggle'));
    const chart = await screen.findByLabelText(/Note de désir au fil de ses messages/u);
    fireEvent.focus(chart);
    const tip = await tipOf(chart);
    expect(tip.textContent).toContain('+14');
    expect(tip.textContent).toContain('Il ramène vers l’intime, réponse longue, emoji suggestif ×2');
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(tipNow(chart).textContent).toContain('Première note : 46');
    expect(tipNow(chart).textContent).toContain('Il flirte');
  });

  it('ends the curve on the score the gauge shows, after a silence', async () => {
    serve({
      ...ONE,
      conversations: listed,
      detail: () => reading({ score: 62, band: 'playful' }),
      desire: {
        status: 200,
        body: {
          points: [
            { at: '2026-10-17T19:00:00Z', before: null, score: 46, signals: ['intent:flirt'] },
            { at: '2026-10-17T20:00:00Z', before: 46, score: 78, signals: ['intent:sexting'] },
          ],
        },
      },
    });
    renderPage(OPEN);
    const sheet = (await screen.findByRole('meter', { name: 'Note de désir' })).closest('details');
    if (sheet === null) throw new Error('no desire sheet');
    sheet.open = true;
    fireEvent(sheet, new Event('toggle'));
    const chart = await screen.findByLabelText(/Note de désir au fil de ses messages/u);
    fireEvent.focus(chart);
    const tip = await tipOf(chart);
    expect(tip.textContent).toContain('Maintenant');
    expect(tip.textContent).toContain('−16');
    expect(tip.textContent).toContain('Retombée depuis son dernier message : 78 → 62');
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(tipNow(chart).textContent).toContain('+32');
    expect(tipNow(chart).textContent).toContain('Sexto');
  });

  it('leaves no empty line in the tip of a point with no signal', async () => {
    serve({
      ...ONE,
      conversations: listed,
      detail: () => reading({ score: 20, band: 'neutral' }),
      desire: {
        status: 200,
        body: {
          points: [
            { at: '2026-10-17T19:00:00Z', before: null, score: 10, signals: [] },
            { at: '2026-10-17T20:00:00Z', before: 10, score: 20, signals: ['long_reply'] },
          ],
        },
      },
    });
    renderPage(OPEN);
    const sheet = (await screen.findByRole('meter', { name: 'Note de désir' })).closest('details');
    if (sheet === null) throw new Error('no desire sheet');
    sheet.open = true;
    fireEvent(sheet, new Event('toggle'));
    const chart = await screen.findByLabelText(/Note de désir au fil de ses messages/u);
    fireEvent.focus(chart);
    expect((await tipOf(chart)).querySelector('.tr-desire__signals')).not.toBeNull();
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    const tip = tipNow(chart);
    expect(tip.textContent).toContain('Première note : 10');
    expect(tip.querySelector('.tr-desire__signals')).toBeNull();
  });

  it('says when there is not enough for a curve yet', async () => {
    serve({
      ...ONE,
      conversations: listed,
      detail: () => reading({ score: 46, band: 'playful' }),
      desire: {
        status: 200,
        body: {
          points: [{ at: '2026-10-17T19:00:00Z', before: null, score: 46, signals: ['intent:flirt'] }],
        },
      },
    });
    renderPage(OPEN);
    const sheet = (await screen.findByRole('meter', { name: 'Note de désir' })).closest('details');
    if (sheet === null) throw new Error('no desire sheet');
    sheet.open = true;
    fireEvent(sheet, new Event('toggle'));
    expect(await screen.findByText('Pas encore assez de messages pour une courbe.')).toBeDefined();
  });
});

describe('Suivi says who acts, and a chatter reads what concerns him (recette 05/11)', () => {
  beforeEach(wide);

  const waitsAt = { lastInboundAt: '2026-10-17T20:10:00Z', lastOutboundAt: '2026-10-17T20:00:00Z' };
  const fanWaiting = {
    ...ONE,
    conversations: {
      [LEA.id]: {
        items: [
          conversation('1', { state: 'idle', ...waitsAt, unreadCount: 2 }),
          conversation('2', { state: 'drafting' }),
          conversation('3', { state: 'idle' }),
        ],
        nextCursor: null,
      },
    },
  };

  it('groups the list by who acts and never says « Rien à faire » while a fan waits (CHAT-22, PRO-03)', async () => {
    serve(fanWaiting);
    renderPage();
    const mine = await screen.findByRole('region', { name: 'À toi' });
    expect(mine.textContent).toContain('Fan 1');
    // How long he has waited, at the end of his line: nobody answers him.
    expect(mine.querySelector('.ws-fan__when')?.getAttribute('data-tone')).toBe('strong');
    expect(screen.getByRole('region', { name: 'Lyah s’en occupe' }).textContent).toContain('Fan 2');
    const quiet = screen.getByRole('region', { name: 'Rien à faire' });
    expect(quiet.textContent).toContain('Fan 3');
    // The group says the state: no pill repeats it on its lines.
    expect(quiet.querySelector('.nv-status')).toBeNull();
  });

  it('says his age on his line in the reader’s word and tint: « Âge contesté » in red (Design, 04/12)', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: {
          items: [conversation('1', { state: 'human', ageMuted: true, ageState: 'disputed' })],
          nextCursor: null,
        },
      },
    });
    renderPage();
    const pill = await screen.findByText('Âge contesté', { selector: '.ws-fan__words--reason' });
    expect(pill.dataset['tone']).toBe('danger');
  });

  it('says « À l’arrêt », never since when he waits, on the agency’s line of a fan nobody writes to (ADR 0178 § 8)', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: {
          items: [
            conversation('1', {
              state: 'human',
              ageMuted: true,
              ageState: 'doubt',
              lastInboundAt: '2026-10-22T10:00:00.000Z',
            }),
          ],
          nextCursor: null,
        },
      },
    });
    renderPage('/suivi', true, true, false, undefined, null, true);
    const when = await screen.findByText('À l’arrêt', { selector: '.ws-fan__when' });
    expect(when.getAttribute('data-tone')).toBeNull();
    expect(screen.getByText('Âge à vérifier', { selector: '.ws-fan *' })).toBeDefined();
  });

  it('says in the reader that nobody will answer him, and offers to take the hand (CHAT-25, PRO-03)', async () => {
    serve({
      ...fanWaiting,
      detail: () => ({ status: 200, body: waiting({ state: 'idle', ...waitsAt, openDrafts: [] }) }),
    });
    renderPage(OPEN);
    expect(await screen.findByText(/Lyah n’écrira qu’à son prochain message/u)).toBeDefined();
    expect(document.querySelector('.tr-reader__head .tr-reader__answers')?.textContent).toBe(
      'Personne ne lui répond',
    );
    expect(screen.getAllByRole('button', { name: 'Reprendre la main' })).toHaveLength(1);
  });

  it('closes the reader of a chatter off shift once he gave the hand back, and says it went through (CHAT-08)', async () => {
    let released = false;
    serve({
      ...ONE,
      // Off shift, the conversation was his only by his hand: given back, the server no longer opens it (EQ-13).
      detail: () =>
        released
          ? { status: 403 }
          : { status: 200, body: waiting({ state: 'human', heldBy: 'you', openDrafts: [] }) },
      command: (action: string) => {
        if (action === 'release') released = true;
        return { status: 204 };
      },
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'human', heldBy: 'you' })], nextCursor: null },
      },
    });
    renderPage(OPEN, true, false, true);
    fireEvent.click(await screen.findByRole('button', { name: 'Rendre la main à Lyah' }));
    // A non-breaking space keeps « : » on its word's line (the matcher reads it as a space).
    const gone = await screen.findByText('Main rendue à Lyah pour Fan 1 : ta note est gardée.');
    expect(gone.textContent).toContain('Fan 1\u00a0:');
    expect(screen.queryByText('Cette conversation n’est pas dans la liste.')).toBeNull();
    expect(screen.queryByText(/n’est plus ouverte pour toi/u)).toBeNull();
    expect(released).toBe(true);
  });

  it('keeps the reader of a chatter open in his shift once he gave the hand back (EQ-13)', async () => {
    let released = false;
    serve({
      ...ONE,
      detail: () => ({
        status: 200,
        body: released
          ? waiting({ state: 'idle', openDrafts: [] })
          : waiting({ state: 'human', heldBy: 'you', openDrafts: [] }),
      }),
      command: (action: string) => {
        if (action === 'release') released = true;
        return { status: 204 };
      },
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'human', heldBy: 'you' })], nextCursor: null },
      },
    });
    renderPage(OPEN, true, false, true);
    // His own hand is said to him.
    expect(await screen.findByText('Tu as la main')).toBeDefined();
    fireEvent.click(await screen.findByRole('button', { name: 'Rendre la main à Lyah' }));
    expect(await screen.findByRole('button', { name: 'Reprendre la main' })).toBeDefined();
    expect(screen.queryByText(/Main rendue à Lyah pour/u)).toBeNull();
    expect(released).toBe(true);
  });

  it('tells a chatter the hand he holds is his, in its own group (EQ-13)', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'human', heldBy: 'you' })], nextCursor: null },
      },
    });
    renderPage('/suivi', true, false, true);
    expect((await screen.findByRole('region', { name: 'Tu as la main' })).textContent).toContain('Fan 1');
  });

  it('shows a chatter another person’s hand without a way to give it back (EQ-13)', async () => {
    serve({
      ...ONE,
      detail: () => ({ status: 200, body: waiting({ state: 'human', heldBy: 'other', openDrafts: [] }) }),
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'human', heldBy: 'other' })], nextCursor: null },
      },
    });
    renderPage(OPEN, true, false, true);
    expect(await screen.findByText(/C’est à lui de rendre la main\./u)).toBeDefined();
    expect(screen.queryByRole('button', { name: /Rendre la main/u })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reprendre la main' })).toBeNull();
    // Nothing for him to do: out of « Attendent », with the quiet ones in « Tous ».
    expect(screen.getByRole('heading', { name: 'Personne n’attend' })).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Quelqu’un a la main' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Tous' }));
    expect(screen.getByRole('region', { name: 'Quelqu’un a la main' }).textContent).toContain('Fan 1');
  });

  it('lets a chatter give back a handoff nobody took: he is the one on shift (EQ-13)', async () => {
    serve({
      ...ONE,
      detail: () => ({ status: 200, body: waiting({ state: 'human', heldBy: null, openDrafts: [] }) }),
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'human', heldBy: null })], nextCursor: null },
      },
    });
    renderPage(OPEN, true, false, true);
    expect(await screen.findByRole('button', { name: 'Rendre la main à Lyah' })).toBeDefined();
    expect(screen.queryByText(/C’est à lui de rendre la main/u)).toBeNull();
  });

  it('says after a refusal that Lyah proposes again once he is answered, never that she stepped back (ADR 0086)', async () => {
    const refusal = {
      seq: 1,
      actor: 'human:0192f3a0-0000-4000-8000-0000000000e1',
      createdAt: '2026-10-17T19:05:00Z',
      type: 'draft_rejected',
      payload: {
        draftId: '0192f3a0-0000-7000-8000-0000000000d1',
        status: 'rejected',
        reason: 'Trop tôt',
      },
    };
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'human', heldBy: null })], nextCursor: null },
      },
      detail: () => ({
        status: 200,
        body: waiting({ state: 'human', heldBy: null, openDrafts: [], mode: 'copilot' }),
      }),
      events: [refusal],
    });
    renderPage(OPEN);
    expect(
      await screen.findByText(/Réponds-lui, et Lyah proposera de nouveau à son prochain message\./u),
    ).toBeDefined();
    expect(screen.queryByText(/Lyah ne lui écrit plus/u)).toBeNull();
    expect(screen.queryByText('Non, elle t’a passé la main')).toBeNull();
  });

  it.each([
    ['stopped', { stopped: true }, /Rien ne part tant|Ses envois sont en pause|Les envois sont en pause/u],
    [
      'down',
      {
        todos: {
          status: 200,
          body: { items: [], creators: [], aiOutage: { since: '2026-11-27T13:05:00.000Z' } },
        },
      },
      /Lyah est en panne depuis/u,
    ],
  ])('promises no new draft after a refusal while Lyah is %s (Design, 25/12)', async (_, state, banner) => {
    serve({
      ...ONE,
      ...state,
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'human', heldBy: null })], nextCursor: null },
      },
      detail: () => ({
        status: 200,
        body: waiting({ state: 'human', heldBy: null, openDrafts: [], mode: 'copilot' }),
      }),
      events: [
        {
          seq: 1,
          actor: 'human:0192f3a0-0000-4000-8000-0000000000e1',
          createdAt: '2026-10-17T19:05:00Z',
          type: 'draft_rejected',
          payload: { draftId: '0192f3a0-0000-7000-8000-0000000000d1', status: 'rejected' },
        },
      ],
    });
    renderPage(OPEN);
    expect(await screen.findByText(banner)).toBeDefined();
    expect(await screen.findByText(/Lyah ne lui écrit plus/u)).toBeDefined();
    expect(screen.queryByText(/Lyah proposera de nouveau/u)).toBeNull();
  });

  it('keeps « Lyah ne lui écrit plus » after a refusal outside Copilote: only the hand given back brings her (ADR 0086)', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'human', heldBy: null })], nextCursor: null },
      },
      detail: () => ({
        status: 200,
        body: waiting({ state: 'human', heldBy: null, openDrafts: [], mode: 'auto' }),
      }),
      events: [
        {
          seq: 1,
          actor: 'human:0192f3a0-0000-4000-8000-0000000000e1',
          createdAt: '2026-10-17T19:05:00Z',
          type: 'draft_rejected',
          payload: {
            draftId: '0192f3a0-0000-7000-8000-0000000000d1',
            status: 'rejected',
          },
        },
      ],
    });
    renderPage(OPEN);
    expect(await screen.findByText(/Lyah ne lui écrit plus/u)).toBeDefined();
  });

  it('says a conversation is no longer open to a chatter once his shift ended, and stops reading it (EQ-13)', async () => {
    serve({
      ...ONE,
      detail: () => ({ status: 403 }),
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'awaiting_approval' })], nextCursor: null },
      },
    });
    renderPage(OPEN, true, false, true);
    // Said once above his list, the reader closed: never a reader without its way back on a phone.
    const closed = await screen.findByText(
      'Cette conversation n’est plus ouverte pour toi : hors de ton shift, seules celles dont tu as la main restent ici.',
    );
    expect(closed.textContent).toContain('toi\u00a0:');
    expect(screen.queryByText('Le serveur ne répond pas')).toBeNull();
    expect(document.querySelector('.tr-is-reading')).toBeNull();
    expect(screen.getByText(/Choisis une conversation à gauche/u)).toBeDefined();
  });

  it('closes the reader when a chatter’s shift ends while he reads, back to his list with the page’s title (EQ-13)', async () => {
    let shiftOver = false;
    serve({
      ...ONE,
      detail: () => (shiftOver ? { status: 403 } : { status: 200, body: waiting() }),
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'awaiting_approval' })], nextCursor: null },
      },
    });
    renderPage(OPEN, true, false, true);
    expect(await screen.findByRole('button', { name: 'Envoyer' })).toBeDefined();
    expect(document.querySelector('.tr-is-reading')).not.toBeNull();
    // His shift ends: the next read of the conversation is refused.
    shiftOver = true;
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    expect(await screen.findByText(/Cette conversation n’est plus ouverte pour toi/u)).toBeDefined();
    focusManager.setFocused(undefined);
    await waitFor(() => {
      expect(document.querySelector('.tr-is-reading')).toBeNull();
    });
    expect(screen.getByRole('heading', { name: 'Messages' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Envoyer' })).toBeNull();
  });

  it('says the emergency stop at the top, in a chatter’s words, and offers to try again (CHAT-07)', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'awaiting_approval' })], nextCursor: null },
      },
      detail: () => ({ status: 200, body: waiting() }),
      command: () => ({
        status: 409,
        body: { error: { code: 'kill_switch_conflict', message: 'x', details: {}, requestId: 'r' } },
      }),
    });
    renderPage(OPEN, true, false, true);
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer' }));
    expect(
      // The matcher reads the no-break space before « : » as a space.
      await screen.findByText(
        'L’arrêt d’urgence est actif : rien ne part pour l’instant. Préviens ton responsable si ça dure.',
      ),
    ).toBeDefined();
    expect(screen.queryByText(/sur le Dashboard/u)).toBeNull();
    // Only the server knows when the stop is lifted: the same button tries again.
    expect(screen.getByRole('button', { name: 'Réessayer' })).toHaveProperty('disabled', false);
  });

  it('shows a chatter the limits of his fan without a switch to change them (CHAT-03)', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'awaiting_approval' })], nextCursor: null },
      },
      detail: () => ({ status: 200, body: waiting() }),
      flags: { before: { doNotContact: true, fragile: true } },
    });
    renderPage(OPEN, true, false, true);
    const banner = await screen.findByRole('list', { name: 'Avant de lui écrire' });
    expect(banner.textContent).toContain('Ne plus lui écrire');
    expect(banner.textContent).toContain('Fan fragile');
    expect(screen.getByRole('switch', { name: /Ne plus lui écrire/u })).toHaveProperty('disabled', true);
  });

  it('says before anything else that he is blocked on the platform', async () => {
    serve({
      ...ONE,
      conversations: { [LEA.id]: { items: [conversation('1')], nextCursor: null } },
      detail: () => ({ status: 200, body: waiting({ blocked: true, state: 'human', heldBy: 'you' }) }),
    });
    renderPage(OPEN, true, false, true);
    const banner = await screen.findByRole('list', { name: 'Avant de lui écrire' });
    expect(banner.querySelector('.tr-alert--stop')?.textContent).toContain('Bloqué sur Reveal');
    // The hand he had before is not said any more, and a draft written before is not offered.
    expect(document.querySelector('.tr-reader__answers')?.textContent).toMatch(/personne ne lui répond$/iu);
    expect(screen.queryByText(/a la main|as la main/u)).toBeNull();
    expect(screen.queryByText('Brouillon de')).toBeNull();
    expect(screen.queryByRole('button', { name: /Copier|Valider|Retoucher/u })).toBeNull();
  });

  it('says on his line that he is blocked, without a wait in bold', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'error', blocked: true })], nextCursor: null },
      },
    });
    renderPage('/suivi');
    const said = await screen.findByText('Bloqué sur Reveal');
    expect(said.dataset['tone']).toBe('danger');
    expect(said.closest('.ws-fan')?.querySelector('.ws-fan__when')?.getAttribute('data-tone')).toBeNull();
    expect(screen.getByRole('region', { name: 'Rien à faire' }).contains(said)).toBe(true);
  });

  it('never says « Rien à signaler » when his limits cannot be read (CHAT-03)', async () => {
    serve({
      ...ONE,
      conversations: {
        [LEA.id]: { items: [conversation('1', { state: 'awaiting_approval' })], nextCursor: null },
      },
      detail: () => ({ status: 200, body: waiting() }),
      flagsRefused: true,
    });
    renderPage(OPEN, true, false, true);
    expect(
      await screen.findByText('Limites non lisibles', { selector: '.tr-alert--care strong' }),
    ).toBeDefined();
    expect(screen.queryByText('Rien à signaler')).toBeNull();
    expect(screen.getByRole('list', { name: 'Avant de lui écrire' }).textContent).toContain(
      'Demande à ton responsable',
    );
  });
});
