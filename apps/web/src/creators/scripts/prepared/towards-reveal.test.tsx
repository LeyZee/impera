// @vitest-environment jsdom
import type { PreparedScriptCreation, PreparedScriptView } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { TowardsRevealView } from './TowardsRevealView';
import { CHOICES, CREATOR, SCRIPT, VAULT, viewOf } from './fixtures';

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  Link: ({ to, className, children }: { to: string; className: string; children: ReactNode }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

const AT = '2026-12-24T13:10:00.000Z';
const BASE = `/v1/creators/${CREATOR}/prepared-scripts`;
const ready = (creation: PreparedScriptCreation | null = null, extra: Partial<PreparedScriptView> = {}) =>
  viewOf({ state: 'ready_to_copy', creation, ...extra });
const CREATED: PreparedScriptCreation = {
  state: 'created',
  createdAt: AT,
  activatedAt: null,
  changed: false,
  changedSteps: [],
  missing: false,
};

interface Reply {
  readonly status: number;
  readonly body: unknown;
}

/** Her scripts as the server lists them, and what each gesture answers; every POST kept with its body. */
function show(
  views: readonly PreparedScriptView[],
  gestures: Record<string, () => Reply | Promise<Reply>> = {},
  isOwner = true,
) {
  const posts: { path: string; body: unknown; type: string | null }[] = [];
  const onOpen = vi.fn();
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const answer = (body: unknown, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(body), { status }));
      if (init?.method === 'POST') {
        const path = url.replace(`${BASE}/${SCRIPT}/`, '');
        posts.push({
          path,
          body: typeof init.body === 'string' ? z.unknown().parse(JSON.parse(init.body)) : null,
          type: new Headers(init.headers).get('content-type'),
        });
        return Promise.resolve(gestures[path]?.() ?? { status: 500, body: {} }).then((reply) =>
          answer(reply.body, reply.status),
        );
      }
      if (url === BASE) return answer(views);
      return answer(url.endsWith('/choices') ? CHOICES : VAULT);
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TowardsRevealView
        creatorId={CREATOR}
        creatorName="Lina"
        isOwner={isOwner}
        sent={<p>Scripts envoyés</p>}
        onOpen={onOpen}
      />
    </QueryClientProvider>,
  );
  return { posts, onOpen };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = () => screen.findByRole('region', { name: 'Soirée inventée' });

describe('« Vers Reveal » (ADR 0161 § 13)', () => {
  it('creates a script after asking, once, and shows where it stands', async () => {
    let answered: (reply: Reply) => void = () => undefined;
    const reveal = new Promise<Reply>((resolve) => {
      answered = resolve;
    });
    const { posts } = show([ready()], { creation: () => reveal });
    const plate = await card();
    expect(within(plate).getByText('Prêt à partir')).toBeDefined();
    expect(within(plate).getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
    fireEvent.click(within(plate).getByRole('button', { name: 'Créer dans Reveal' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Ses 3 scripts y sont créés d’un coup/u)).toBeDefined();
    expect(posts).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Créer dans Reveal' }));
    // Held while it goes: a second click asks nothing.
    const busy = await within(plate).findByRole('button', { name: 'Création…' });
    expect(busy.hasAttribute('disabled')).toBe(true);
    fireEvent.click(busy);
    answered({ status: 200, body: ready(CREATED) });
    expect(await screen.findByRole('button', { name: 'Activer pour Lyah' })).toBeDefined();
    expect(posts).toEqual([{ path: 'creation', body: { basedOnRevision: 1 }, type: 'application/json' }]);
  });

  it('activates it, then folds it with those Lyah offers', async () => {
    const { posts } = show([ready(CREATED)], {
      'creation/activate': () => ({ status: 200, body: ready({ ...CREATED, activatedAt: AT }) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Activer pour Lyah' }));
    expect(await screen.findByRole('region', { name: 'Dans Reveal, proposés par Lyah' })).toBeDefined();
    expect(screen.getByText('Aucun script à envoyer dans Reveal.')).toBeDefined();
    // No body, so no type said: the server refuses an empty JSON.
    expect(posts).toEqual([{ path: 'creation/activate', body: null, type: null }]);
  });

  it('asks before taking it back', async () => {
    const { posts } = show([ready(CREATED)], {
      'creation/retire': () => ({ status: 200, body: ready({ state: 'retiring', since: AT, held: null }) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer de Reveal' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Retirer' }));
    expect(await screen.findByText('Retrait en cours')).toBeDefined();
    expect(posts.map((one) => one.path)).toEqual(['creation/retire']);
  });

  it('says what changed since, and replaces or undoes', async () => {
    const changed = ready(
      { ...CREATED, activatedAt: AT, changed: true, changedSteps: [1] },
      { state: 'editing', revision: 4 },
    );
    const { posts } = show([changed], { 'creation/undo': () => ({ status: 200, body: ready(CREATED) }) });
    expect(await screen.findByText(/^Tu as changé l’étape 2\. Lyah ne le propose plus/u)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Remplacer dans Reveal' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler ma modification' }));
    expect(await screen.findByRole('button', { name: 'Activer pour Lyah' })).toBeDefined();
    expect(posts).toEqual([
      { path: 'creation/undo', body: { basedOnRevision: 4 }, type: 'application/json' },
    ]);
  });

  it('sends back to the editor a change that misses something', async () => {
    const { onOpen } = show([
      ready(
        { ...CREATED, changed: true, changedSteps: [0] },
        { state: 'editing', gaps: [{ code: 'media_missing', step: 0, branch: null, term: null }] },
      ),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Finir ma modification' }));
    expect(onOpen).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Remplacer dans Reveal' })).toBeNull();
  });

  it('names the step Reveal refused, and opens the script there', async () => {
    const { onOpen } = show([ready({ state: 'refused', step: 1, code: 'x', replacing: false })]);
    const plate = await card();
    expect(within(plate).getByText('Rien n’a été créé')).toBeDefined();
    expect(within(plate).getAllByText(/^Reveal refuse cette étape/u)).toHaveLength(1);
    fireEvent.click(within(plate).getByRole('button', { name: 'Corriger l’étape 2' }));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('asks nothing of anyone while Impera checks an answer lost', async () => {
    show([ready({ state: 'checking', problem: 'unconfirmed', since: AT, sentAt: AT, replacing: false })]);
    const plate = await card();
    expect(within(plate).getByText(/Tu n’as rien à faire\.$/u)).toBeDefined();
    expect(within(plate).queryByRole('button')).toBeNull();
  });

  it('lets a person stop the tries once it is copied by hand', async () => {
    const { posts } = show(
      [ready({ state: 'checking', problem: 'unreachable', since: AT, sentAt: AT, replacing: false })],
      {
        'creation/stop': () => ({ status: 200, body: ready({ state: 'stopped', replacing: false }) }),
      },
    );
    expect(await screen.findByText(/^Reveal ne répond pas depuis /u)).toBeDefined();
    fireEvent.click(screen.getByText('Je l’ai recopié'));
    expect(await screen.findByText('Recopié à la main')).toBeDefined();
    expect(posts.map((one) => one.path)).toEqual(['creation/stop']);
  });

  it('sends the owner to the key, and a manager to the owner', async () => {
    const blocked = ready({ state: 'blocked', problem: 'missing_access', replacing: false });
    show([blocked]);
    const link = await screen.findByRole('link', { name: 'Changer la clé' });
    expect(link.getAttribute('href')).toBe('/reglages/ventes');
    cleanup();
    show([blocked], {}, false);
    expect(await screen.findByText(/demande au propriétaire de la changer/u)).toBeDefined();
    expect(screen.queryByRole('link')).toBeNull();
    // The key is the agency's, not his.
    expect(screen.getByText('Il manque un droit à la clé de l’agence')).toBeDefined();
    expect(document.body.textContent).not.toMatch(/ta clé/iu);
  });

  it('has only what this creation made deleted, never the version a fan is finishing', async () => {
    const unclear = { state: 'checking', problem: 'unclear', since: AT, sentAt: AT } as const;
    show([ready({ ...unclear, replacing: true })]);
    const plate = await card();
    expect(plate.textContent).toMatch(/efface seulement ceux .* et créés .* vers \d+ h 10/u);
    expect(within(plate).getByText(/^Garde l’ancienne version : elle porte les mêmes noms/u)).toBeDefined();
    cleanup();
    show([ready({ ...unclear, replacing: false })]);
    expect(await screen.findByText(/^Garde ceux créés à un autre moment/u)).toBeDefined();
  });

  it('goes back to the version still at Reveal when its replacement is refused, too big or blocked', async () => {
    for (const creation of [
      { state: 'refused', step: 1, code: 'x', replacing: true },
      { state: 'refused', step: null, code: 'too_many', replacing: true },
      { state: 'blocked', problem: 'unauthorized', replacing: true },
    ] as const) {
      const { posts } = show([ready(creation)], {
        'creation/undo': () => ({ status: 200, body: ready(CREATED) }),
      });
      expect(await screen.findByText(/^L’ancienne version est toujours dans Reveal/u)).toBeDefined();
      // Too many scripts would be refused again.
      const again = creation.state === 'blocked' || creation.code !== 'too_many';
      expect(screen.queryByRole('button', { name: 'Réessayer' }) !== null).toBe(again);
      fireEvent.click(screen.getByRole('button', { name: 'Annuler ma modification' }));
      expect(await screen.findByRole('button', { name: 'Activer pour Lyah' })).toBeDefined();
      expect(posts.map((one) => one.path)).toEqual(['creation/undo']);
      cleanup();
    }
  });

  it('says what Reveal does not take away, once it lasts', async () => {
    show([
      ready({
        state: 'retiring',
        since: AT,
        held: { problem: 'unreachable', since: '2026-01-02T10:00:00.000Z' },
      }),
    ]);
    expect(await screen.findByText(/^Reveal ne l’efface pas depuis /u)).toBeDefined();
    expect(screen.getByText(/Impera réessaie toutes les heures/u)).toBeDefined();
  });

  it('offers the copy by hand alone while the creation is closed at the server', async () => {
    show([ready(null, { creationOpen: false })]);
    const plate = await card();
    expect(within(plate).getByText(/^La création dans Reveal n’est pas encore ouverte/u)).toBeDefined();
    expect(within(plate).queryByRole('button', { name: 'Créer dans Reveal' })).toBeNull();
    // Copied by hand it is one script: how the key would split it would have the person make three.
    expect(plate.textContent).toContain('crée un seul script au même nom : 2 étapes, dont une à 2 branches');
    expect(plate.textContent).not.toContain('3 scripts');
    cleanup();
    show([ready(CREATED, { creationOpen: false })]);
    expect(await screen.findByText(/^La création dans Reveal est fermée/u)).toBeDefined();
    expect(screen.getByText(/Lyah ne le propose pas encore\.$/u)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Activer pour Lyah' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retirer de Reveal' })).toBeNull();
  });

  it('says a refusal of the server and reads the scripts again', async () => {
    show([ready(CREATED)], {
      'creation/activate': () => ({
        status: 409,
        body: {
          error: {
            code: 'prepared_script_creation_conflict',
            message: 'Ce script a changé d’état',
            details: {},
            requestId: 'r1',
          },
        },
      }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Activer pour Lyah' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Ce script a changé d’état.');
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === BASE)).toHaveLength(2);
  });
});
