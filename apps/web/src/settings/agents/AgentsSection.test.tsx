// @vitest-environment jsdom
import { McpGrantSchema, REAUTHENTICATION_ERROR_CODE, type McpGrant } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AgentsSection,
  claudeCodeCommand,
  daysLeft,
  grantState,
  labelProblem,
  serverUrl,
  summarySentence,
} from './AgentsSection';
import { CAPABILITY_CHOICES, GESTURE_CHOICES } from './capabilities';

/** Invented accesses and an invented token: nothing real. */
const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const LIVE = McpGrantSchema.parse({
  id: id(71),
  label: 'Claude du PC',
  creatorId: null,
  capabilities: ['read:status', 'read:sales'],
  createdAt: '2026-11-20T09:00:00Z',
  expiresAt: '2099-12-20T09:00:00Z',
  lastUsedAt: null,
  revokedAt: null,
  suspendedAt: null,
});
const REVOKED = McpGrantSchema.parse({
  ...LIVE,
  id: id(72),
  label: 'Essai',
  revokedAt: '2026-11-21T09:00:00Z',
});
// Shaped like a token (the prefix, then 43 base64url characters), plainly not one.
const TOKEN = `impmcp_${'x'.repeat(43)}`;

interface Reply {
  readonly status: number;
  readonly body?: unknown;
}

const apiError = (code: string): unknown => ({
  error: { code, message: code, details: {}, requestId: 'r1' },
});

/** A fake API, each answer taken in turn for its `METHOD path`. */
function serve(routes: Record<string, Reply[]>): { method: string; path: string; body: unknown }[] {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      calls.push({ method, path: url, body });
      const queue = routes[`${method} ${url}`];
      const reply = (queue !== undefined && queue.length > 1 ? queue.shift() : queue?.[0]) ?? { status: 404 };
      return Promise.resolve(
        new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status }),
      );
    }),
  );
  return calls;
}

const GRANTS = '/v1/settings/mcp-grants';
const CREATORS: Reply = {
  status: 200,
  body: { creators: [{ id: id(2), displayName: 'Lune', timezone: 'Europe/Paris' }] },
};

function show(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AgentsSection />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the rules of the screen', () => {
  it('asks for a name of 40 characters at most', () => {
    expect(labelProblem('  ')).toBe('Donne un nom à cet assistant.');
    expect(labelProblem('x'.repeat(41))).toBe('40 caractères au plus.');
    expect(labelProblem('Claude du PC')).toBeNull();
  });

  it('gives the server’s address and the line for Claude Code', () => {
    const url = serverUrl('http://localhost:5173');
    expect(url).toBe('http://localhost:5173/v1/mcp');
    expect(claudeCodeCommand(url, TOKEN)).toBe(
      `claude mcp add --transport http impera http://localhost:5173/v1/mcp --header "Authorization: Bearer ${TOKEN}"`,
    );
  });

  it('counts the days left on the calendar: 30 the day a 30-day token is made, 0 on its last (recette L08-D16)', () => {
    const now = new Date(2026, 10, 20, 9, 0);
    const at = (days: number, hour: number): McpGrant =>
      McpGrantSchema.parse({ ...LIVE, expiresAt: new Date(2026, 10, 20 + days, hour, 0).toISOString() });
    expect(daysLeft(at(30, 9), new Date(now.getTime() + 60_000))).toBe(30);
    expect(daysLeft(at(0, 18), now)).toBe(0);
    expect(daysLeft(at(1, 1), now)).toBe(1);
  });

  it('stops the name where the server would refuse it', async () => {
    serve({
      [`GET ${GRANTS}`]: [{ status: 200, body: { items: [], gestures: false } }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter un assistant' }));
    expect(screen.getByLabelText('Nom de l’assistant').getAttribute('maxlength')).toBe('40');
  });

  it('tells a live access from a revoked or an expired one', () => {
    const now = new Date('2026-11-26T12:00:00Z');
    expect(grantState(LIVE, now)).toBe('live');
    expect(grantState(REVOKED, now)).toBe('revoked');
    expect(grantState(McpGrantSchema.parse({ ...LIVE, expiresAt: '2026-11-25T00:00:00Z' }), now)).toBe(
      'expired',
    );
  });

  it('offers reads, and the simulated fans alone beside them: no gesture toward a fan is ever ticked here', () => {
    expect(
      CAPABILITY_CHOICES.every(
        (choice) => choice.capability.startsWith('read:') || choice.capability === 'run:fan_sim',
      ),
    ).toBe(true);
    expect(GESTURE_CHOICES.map((choice) => choice.capability)).toEqual([
      'write:brakes',
      'write:drafts',
      'write:tasks',
    ]);
  });

  it('tells an access the server suspended, until it is revoked or expired', () => {
    const now = new Date('2026-11-26T12:00:00Z');
    const suspended = McpGrantSchema.parse({ ...LIVE, suspendedAt: '2026-11-26T10:00:00Z' });
    expect(grantState(suspended, now)).toBe('suspended');
    expect(grantState({ ...suspended, revokedAt: '2026-11-26T11:00:00Z' }, now)).toBe('revoked');
  });
});

describe('Réglages › Assistants connectés', () => {
  it('says the simulated fans run and write nothing, for one creator only', async () => {
    expect(summarySentence('Claude du PC', ['read:status', 'run:fan_sim'], 'Lune', 7)).toBe(
      'Claude du PC lira «\u00a0Chiffres et état\u00a0» et pourra lancer des fans simulés, pour Lune, pendant 7 jours. Il n’écrira rien vers un fan ni dans ses données.',
    );
    expect(summarySentence('Claude du PC', ['read:sales'], 'toute l’agence', 30)).toBe(
      'Claude du PC lira «\u00a0Ventes\u00a0», pour toute l’agence, pendant 30 jours. Il ne pourra rien écrire.',
    );
    serve({
      [`GET ${GRANTS}`]: [{ status: 200, body: { items: [], gestures: false } }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter un assistant' }));
    fireEvent.click(screen.getByRole('switch', { name: /Fans simulés/u }));
    expect(screen.getByText(/ne tournent que pour une créatrice/u)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Créer le jeton' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Lune' }));
    expect(screen.queryByText(/ne tournent que pour une créatrice/u)).toBeNull();
    expect(screen.getByRole('button', { name: 'Créer le jeton' }).hasAttribute('disabled')).toBe(false);
  });

  it('shows no gesture while the server serves none', async () => {
    serve({
      [`GET ${GRANTS}`]: [{ status: 200, body: { items: [], gestures: false } }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter un assistant' }));
    expect(screen.queryByText('Ce qu’il peut faire')).toBeNull();
    expect(screen.queryByRole('switch', { name: /Freiner Lyah/u })).toBeNull();
  });

  it('offers the gestures unticked, for one creator, never a task beside a fan’s words', async () => {
    const calls = serve({
      [`GET ${GRANTS}`]: [{ status: 200, body: { items: [], gestures: true } }],
      [`POST ${GRANTS}`]: [{ status: 201, body: { ...LIVE, token: TOKEN } }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter un assistant' }));
    const create = () => screen.getByRole('button', { name: 'Créer le jeton' });
    for (const one of screen.getAllByRole('switch')) expect(one.matches(':checked')).toBe(false);
    fireEvent.change(screen.getByLabelText('Nom de l’assistant'), { target: { value: 'Veilleur' } });
    fireEvent.click(screen.getByRole('switch', { name: /^Freiner Lyah/u }));
    expect(screen.getByText(/n’agit que pour une créatrice/u)).toBeTruthy();
    expect(create().hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Lune' }));
    expect(create().hasAttribute('disabled')).toBe(false);
    expect(screen.getByLabelText('Résumé').textContent).toBe(
      'Veilleur pourra freiner Lyah, pour Lune, pendant 30 jours. Il n’écrira jamais à un fan et ne touchera aucun prix.',
    );

    // The brakes go with the messages; a task does not.
    fireEvent.click(screen.getByRole('switch', { name: /^Messages et brouillons/u }));
    expect(create().hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('switch', { name: /^Proposer une tâche/u }));
    // The refusal alone: neither the summary that promises it, nor the warning.
    expect(screen.getByText(/ne propose pas de tâche/u)).toBeTruthy();
    expect(screen.queryByLabelText('Résumé')).toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
    expect(create().hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: /^Proposer une tâche/u }));
    fireEvent.click(create());
    expect(await screen.findByLabelText('Jeton de l’assistant')).toBeTruthy();
    expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
      creatorId: id(2),
      capabilities: ['write:brakes', 'read:conversation_content'],
    });
  });

  it('says an access was suspended, and lets it be revoked', async () => {
    serve({
      [`GET ${GRANTS}`]: [
        {
          status: 200,
          body: {
            items: [
              { ...LIVE, capabilities: ['read:status', 'write:brakes'], suspendedAt: '2026-11-26T10:00:00Z' },
            ],
            gestures: true,
          },
        },
      ],
      'GET /v1/creators': [CREATORS],
    });
    show();
    const live = await screen.findByRole('list', { name: 'Assistants connectés' });
    expect(within(live).getByText(/Suspendu par Impera/u)).toBeTruthy();
    const does = within(live).getByRole('group', { name: 'Peut faire' });
    expect(within(does).getByText(/Freiner Lyah/u)).toBeTruthy();
    expect(within(does).queryByText(/Chiffres et état/u)).toBeNull();
    expect(within(live).getByRole('button', { name: /Révoquer/u })).toBeTruthy();
  });

  it('lists the live accesses and keeps the revoked ones folded apart', async () => {
    serve({
      [`GET ${GRANTS}`]: [{ status: 200, body: { items: [LIVE, REVOKED], gestures: false } }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    const live = await screen.findByRole('list', { name: 'Assistants connectés' });
    expect(within(live).getByText('Claude du PC')).toBeTruthy();
    const reads = within(live).getByRole('group', { name: 'Peut lire' });
    expect(reads.textContent).toContain('Chiffres et état');
    expect(reads.textContent).toContain('Ventes');
    expect(within(live).queryByRole('group', { name: 'Peut faire' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Assistants révoqués ou expirés' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir les révoqués ou expirés (1)' }));
    const past = screen.getByRole('list', { name: 'Assistants révoqués ou expirés' });
    expect(within(past).getByText(/Essai · révoqué le/u)).toBeTruthy();
  });

  it('ticks the accounting reads in one tap, and names the agent', async () => {
    const calls = serve({
      [`GET ${GRANTS}`]: [{ status: 200, body: { items: [], gestures: false } }],
      [`POST ${GRANTS}`]: [{ status: 201, body: { ...LIVE, token: TOKEN } }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter un assistant' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Comptabilité/u }));
    expect(screen.getByLabelText('Résumé').textContent).toBe(
      'Comptabilité lira «\u00a0Ventes\u00a0» et «\u00a0Chiffres et état\u00a0», pour toute l’agence, pendant 30 jours. Il ne pourra rien écrire.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Créer le jeton' }));
    expect(await screen.findByLabelText('Jeton de l’assistant')).toBeTruthy();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      label: 'Comptabilité',
      creatorId: null,
      capabilities: ['read:sales', 'read:status'],
      days: 30,
    });
  });

  it('ticks nothing by default and sends only what the owner ticked', async () => {
    const calls = serve({
      [`GET ${GRANTS}`]: [{ status: 200, body: { items: [], gestures: false } }],
      [`POST ${GRANTS}`]: [{ status: 201, body: { ...LIVE, capabilities: ['read:sales'], token: TOKEN } }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter un assistant' }));
    const switches = screen.getAllByRole('switch');
    expect(
      switches.every((one) => one.getAttribute('aria-checked') !== 'true' && !one.matches(':checked')),
    ).toBe(true);
    fireEvent.change(screen.getByLabelText('Nom de l’assistant'), { target: { value: 'Clairière' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer le jeton' }));
    expect(await screen.findByText('Active au moins un droit.')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: /^Ventes/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Créer le jeton' }));
    expect(await screen.findByLabelText('Jeton de l’assistant')).toBeTruthy();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      label: 'Clairière',
      creatorId: null,
      capabilities: ['read:sales'],
      days: 30,
    });
    expect(screen.getByLabelText('Commande pour Claude Code').textContent).toContain(`Bearer ${TOKEN}`);
  });

  it('says in amber what leaves for the agent’s provider when a text is ticked', async () => {
    serve({
      [`GET ${GRANTS}`]: [{ status: 200, body: { items: [], gestures: false } }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter un assistant' }));
    expect(screen.queryByRole('note')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: /^Messages et brouillons/u }));
    expect(screen.getByRole('note').textContent).toContain(
      'ne le relie ni à ta boîte mail, ni à un outil qui agit pour toi.',
    );
  });

  it('asks for the password and a code when the sign-in is old', async () => {
    serve({
      [`GET ${GRANTS}`]: [{ status: 200, body: { items: [], gestures: false } }],
      [`POST ${GRANTS}`]: [{ status: 403, body: apiError(REAUTHENTICATION_ERROR_CODE) }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter un assistant' }));
    fireEvent.change(screen.getByLabelText('Nom de l’assistant'), { target: { value: 'Claude du PC' } });
    fireEvent.click(screen.getByRole('switch', { name: /^Chiffres et état/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Créer le jeton' }));
    expect(
      await screen.findByText('Pour créer ce jeton, confirme ton mot de passe et ton code.'),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Jeton de l’assistant')).toBeNull();
  });

  it('creates the token once the password and the code are confirmed (recette L08-D01)', async () => {
    const calls = serve({
      [`GET ${GRANTS}`]: [
        { status: 200, body: { items: [], gestures: false } },
        { status: 200, body: { items: [LIVE], gestures: false } },
      ],
      [`POST ${GRANTS}`]: [
        { status: 403, body: apiError(REAUTHENTICATION_ERROR_CODE) },
        { status: 201, body: { ...LIVE, token: TOKEN } },
      ],
      'POST /v1/auth/reauthenticate': [{ status: 204 }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter un assistant' }));
    fireEvent.change(screen.getByLabelText('Nom de l’assistant'), { target: { value: 'Claude du PC' } });
    fireEvent.click(screen.getByRole('switch', { name: /^Chiffres et état/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Créer le jeton' }));
    const confirm = await screen.findByRole('button', { name: 'Confirmer' });
    // The prompt's form stands on its own: inside the creation form, the browser would drop it and « Confirmer »
    // would submit the creation natively, reloading the page.
    expect(confirm.closest('form')?.parentElement?.closest('form') ?? null).toBeNull();
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'staple battery horse' } });
    fireEvent.change(screen.getByLabelText('Code à 6 chiffres ou de secours'), {
      target: { value: '123456' },
    });
    fireEvent.click(confirm);
    expect(await screen.findByLabelText('Jeton de l’assistant')).toBeTruthy();
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual([
      GRANTS,
      '/v1/auth/reauthenticate',
      GRANTS,
    ]);
  });

  it('revokes after a confirmation', async () => {
    const calls = serve({
      [`GET ${GRANTS}`]: [
        { status: 200, body: { items: [LIVE], gestures: false } },
        { status: 200, body: { items: [{ ...LIVE, revokedAt: '2026-11-26T10:00:00Z' }], gestures: false } },
      ],
      [`DELETE ${GRANTS}/${LIVE.id}`]: [{ status: 204 }],
      'GET /v1/creators': [CREATORS],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Révoquer' }));
    expect(screen.getByText('Révoquer pour de bon ?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Révoquer' }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
    });
    expect(await screen.findByText('Claude du PC est révoqué : son jeton n’ouvre plus rien.')).toBeTruthy();
  });
});
