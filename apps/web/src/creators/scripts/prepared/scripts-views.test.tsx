// @vitest-environment jsdom
import {
  CreatePreparedScriptBodySchema,
  PreparedScriptIdSchema,
  SavePreparedScriptBodySchema,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SAVE_AFTER_MS } from './PreparedEditor';
import { PreparedScriptsView } from './PreparedScriptsView';
import { TowardsRevealView } from './TowardsRevealView';
import { CHOICES, CONTENT, CREATOR, SCRIPT, VAULT, viewOf } from './fixtures';

const OTHER_SCRIPT = PreparedScriptIdSchema.parse('0192f3a0-0000-7000-8000-0000000000e2');
const RECOGNISED_SCRIPT = PreparedScriptIdSchema.parse('0192f3a0-0000-7000-8000-0000000000e3');

interface Reply {
  readonly status: number;
  readonly body?: unknown;
}

/** A fake `/v1`: each `METHOD path` answered by its route, every call kept with its body. */
function serve(
  routes: Record<string, (body: unknown) => Reply>,
): { method: string; path: string; body: unknown }[] {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = url.replace(/^\/v1/u, '');
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, path, body });
      const reply = routes[`${method} ${path}`]?.(body) ?? { status: 404 };
      return Promise.resolve(
        new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status }),
      );
    }),
  );
  return calls;
}

const BASE = `/creators/${CREATOR}/prepared-scripts`;
const vaultRoutes = {
  [`GET /creators/${CREATOR}/vault`]: () => ({ status: 200, body: VAULT }),
  [`GET /creators/${CREATOR}/vault/choices`]: () => ({ status: 200, body: CHOICES }),
};

function show(
  screenOf: JSX.Element = (
    <PreparedScriptsView creatorId={CREATOR} creatorName="Lina" onCopy={() => undefined} />
  ),
): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true })),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {screenOf}
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Créatrices › Scripts › Scripts (SCB-04 lot 3)', () => {
  it('lists her scripts in preparation with where each stands', async () => {
    serve({
      ...vaultRoutes,
      [`GET ${BASE}`]: () => ({
        status: 200,
        body: [viewOf({ gaps: [{ code: 'media_missing', step: 0, branch: null, term: null }] })],
      }),
    });
    show();
    const row = await screen.findByRole('button', { name: /Soirée inventée/u });
    expect(within(row).getByText('1 manque')).toBeDefined();
    expect(within(row).getByText('Étape 1 : aucun média')).toBeDefined();
    expect(within(row).getByText('Nuit · 2 étapes · jusqu’à 2 branches')).toBeDefined();
  });

  it('says there is none yet, and creates one under its own id', async () => {
    const calls = serve({
      ...vaultRoutes,
      [`GET ${BASE}`]: () => ({ status: 200, body: [] }),
      [`POST ${BASE}`]: (body) => ({
        status: 201,
        body: viewOf({ content: CreatePreparedScriptBodySchema.parse(body).content }),
      }),
    });
    show();
    expect(await screen.findByText('Pas encore de script.')).toBeDefined();
    // One way to begin, never two (avis d'agence, 21/12).
    expect(screen.queryByRole('button', { name: '＋ Nouveau script' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Écrire le premier' }));
    fireEvent.change(await screen.findByLabelText('Nom'), { target: { value: 'Matin inventé' } });
    // Played the day and the night alike: chosen by hand, never read from its media (Charles, 20/11).
    fireEvent.click(screen.getByRole('radio', { name: 'jour et nuit' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Créer le brouillon' }).hasAttribute('disabled')).toBe(false);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    expect(await screen.findByRole('textbox', { name: 'Nom du script' })).toBeDefined();
    const created = calls.find((call) => call.method === 'POST');
    expect(created?.body).toMatchObject({
      platformAccountId: VAULT.folders[0]?.platformAccountId,
      content: { name: 'Matin inventé', moment: 'both', steps: [{ rhythm: 0 }] },
    });
  });

  it('saves a change a moment after it, on the revision read, and shows the server’s gaps', async () => {
    const calls = serve({
      ...vaultRoutes,
      [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }),
      [`PUT ${BASE}/${SCRIPT}`]: (body) => ({
        status: 200,
        body: viewOf({
          revision: 2,
          content: SavePreparedScriptBodySchema.parse(body).content,
          gaps: [{ code: 'name_missing', step: null, branch: null, term: null }],
        }),
      }),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    expect(screen.getByText('Rien ne manque')).toBeDefined();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.change(screen.getByRole('textbox', { name: 'Nom du script' }), { target: { value: '' } });
    expect(screen.getByText('Modifications en cours')).toBeDefined();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS + 50);
    });
    expect(await screen.findByText('Le script : il lui faut un nom')).toBeDefined();
    const saved = calls.filter((call) => call.method === 'PUT');
    expect(saved).toHaveLength(1);
    expect(saved[0]?.body).toMatchObject({ basedOnRevision: 1, content: { name: '' } });
    expect(screen.getByRole('button', { name: /Prêt pour Reveal/u }).hasAttribute('disabled')).toBe(true);
  });

  it('opened by its address, keeps what is typed and the step open while its own save comes back', async () => {
    serve({
      ...vaultRoutes,
      [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }),
      [`PUT ${BASE}/${SCRIPT}`]: (body) => ({
        status: 200,
        body: viewOf({ revision: 2, content: SavePreparedScriptBodySchema.parse(body).content }),
      }),
    });
    show(
      <PreparedScriptsView
        creatorId={CREATOR}
        creatorName="Lina"
        scriptId={SCRIPT}
        onScript={() => undefined}
        onCopy={() => undefined}
      />,
    );
    const step = await screen.findByRole('button', { name: /Étape 2/u });
    fireEvent.click(step);
    expect(step.getAttribute('aria-expanded')).toBe('true');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const name = screen.getByRole('textbox', { name: 'Nom du script' });
    fireEvent.change(name, { target: { value: 'Nom inventé' } });
    await act(async () => {
      // The save leaves on this tick; what follows is typed before its answer.
      vi.advanceTimersByTime(SAVE_AFTER_MS + 1);
      fireEvent.change(name, { target: { value: 'Nom inventé, suite' } });
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByDisplayValue('Nom inventé, suite')).toBe(name);
    expect(step.isConnected && step.getAttribute('aria-expanded')).toBe('true');
  });

  it('says when someone else saved it since, and reads it again', async () => {
    serve({
      ...vaultRoutes,
      [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }),
      [`PUT ${BASE}/${SCRIPT}`]: () => ({
        status: 409,
        body: {
          error: {
            code: 'prepared_script_stale_conflict',
            message: 'Ce script a été enregistré par quelqu’un d’autre depuis ta lecture : recharge-le',
            details: {},
            requestId: 'r1',
          },
        },
      }),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.change(screen.getByRole('textbox', { name: 'Description du script' }), {
      target: { value: 'Autre idée inventée' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS + 50);
    });
    expect(await screen.findByRole('alert')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Recharger' })).toBeDefined();
  });

  it('offers only media imported and described, and adds the ones ticked', async () => {
    serve({ ...vaultRoutes, [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }) });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Choisir des médias' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Déjà dans cette branche')).toBeDefined();
    expect(within(dialog).getByText('Pas décrit : à décrire dans Médias')).toBeDefined();
    expect(within(dialog).queryByRole('checkbox', { name: 'Ce média' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Description inventée m4' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter 1' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getByText('Modifications en cours')).toBeDefined();
  });

  it('says a price typed that is not one, keeps the old one and never says « Enregistré » (PRO1-08)', async () => {
    serve({ ...vaultRoutes, [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }) });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    fireEvent.click(screen.getByRole('button', { name: /Étape 2/u }));
    const [field] = screen.getAllByLabelText(/Prix TTC/u);
    if (field === undefined) throw new Error('price');
    fireEvent.change(field, { target: { value: '-3' } });
    expect(screen.getByText('Un prix comme 12 ou 12,50')).toBeDefined();
    expect(screen.getByText('Un prix n’est pas enregistré')).toBeDefined();
    expect(screen.getByText(/^Étape \d.* : prix à corriger, l’ancien est gardé$/u)).toBeDefined();
    fireEvent.change(field, { target: { value: '12' } });
    expect(screen.queryByText('Un prix comme 12 ou 12,50')).toBeNull();
    expect(screen.queryByText(/prix à corriger/u)).toBeNull();
  });

  it('sets a branch’s condition from the closed list', async () => {
    serve({ ...vaultRoutes, [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }) });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    fireEvent.click(screen.getByRole('button', { name: /Étape 2/u }));
    fireEvent.click(screen.getByRole('button', { name: /^Lu par Lyah\s*S’il aime le rouge$/u }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('radio', { name: /Dépense passée/u }));
    expect(within(dialog).getByRole('button', { name: 'OK' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('A déjà dépensé au moins (€)'), {
      target: { value: '50' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    expect(await screen.findAllByText('A déjà dépensé 50 € ou plus chez elle')).not.toHaveLength(0);
  });

  it('asks before removing a branch, and keeps it on « Annuler »', async () => {
    serve({ ...vaultRoutes, [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }) });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    fireEvent.click(screen.getByRole('button', { name: /Étape 2/u }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Retirer la branche' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getAllByRole('button', { name: 'Retirer la branche' })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Retirer la branche' })[1]!);
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la branche, sûr' }));
    expect(screen.queryByRole('button', { name: 'Retirer la branche' })).toBeNull();
    expect(screen.getByText('Modifications en cours')).toBeDefined();
  });

  it('lets Lyah write a branch’s texts, marks them until changed, and gives the person’s back (ADR 0100)', async () => {
    const calls = serve({
      ...vaultRoutes,
      [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }),
      [`POST ${BASE}/${SCRIPT}/branch-texts`]: () => ({
        status: 200,
        body: {
          teaser: '',
          offerText: 'Une offre écrite par Lyah',
          afterMedia: { justAfter: 'Un après inventé', unread: '', readNotBought: '' },
        },
      }),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    expect(screen.getByText('d’après son média décrit')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Réécrire les textes/u }));
    const offer = await screen.findByDisplayValue('Une offre écrite par Lyah');
    expect(offer.className).toContain('se-text--fresh');
    expect(screen.getByText('Écrit par Lyah dans sa voix, à relire.')).toBeDefined();
    const sent = calls.find((call) => call.path.endsWith('/branch-texts'));
    expect(sent?.body).toMatchObject({
      branchKey: CONTENT.steps[0]?.branches[0]?.key,
      content: { name: 'Soirée inventée' },
    });
    // Changed by the person, a field is hers again: no more mark.
    fireEvent.change(offer, { target: { value: 'Une offre retouchée' } });
    expect(screen.getByDisplayValue('Une offre retouchée').className).not.toContain('se-text--fresh');
    expect(screen.getByDisplayValue('Un après inventé').className).toContain('se-text--fresh');
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre mes textes' }));
    expect(screen.getByDisplayValue('Un texte d’offre inventé')).toBeDefined();
    expect(screen.queryByText('Écrit par Lyah dans sa voix, à relire.')).toBeNull();
  });

  it('never lets Lyah write about a media the vault does not describe, and says why she could not', async () => {
    const content = {
      ...CONTENT,
      steps: [
        {
          key: CONTENT.steps[0]!.key,
          rhythm: 0,
          branches: [{ ...CONTENT.steps[0]!.branches[0]!, media: [{ ref: 'm5' }] }],
        },
        CONTENT.steps[1]!,
      ],
    };
    serve({
      ...vaultRoutes,
      [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf({ content })] }),
      [`POST ${BASE}/${SCRIPT}/branch-texts`]: () => ({
        status: 503,
        body: {
          error: {
            code: 'branch_texts_unavailable',
            message: 'Lyah n’a pas pu écrire maintenant',
            details: {},
            requestId: 'r1',
          },
        },
      }),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    expect(
      screen.getByText('Décris d’abord son média dans le coffre : Lyah n’écrit que ce qu’il montre.'),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: /Réécrire les textes/u }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Étape 2/u }));
    fireEvent.click(screen.getAllByRole('button', { name: /Réécrire les textes/u })[1]!);
    expect(await screen.findByText('Lyah n’a pas pu écrire maintenant.')).toBeDefined();
    expect(screen.queryByText('Écrit par Lyah dans sa voix, à relire.')).toBeNull();
  });

  it('shows what a fan pays on each path', async () => {
    serve({ ...vaultRoutes, [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }) });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    const rail = screen.getByRole('complementary', { name: 'Ce qu’un fan paie' });
    expect(within(rail).getByText('Par défaut')).toBeDefined();
    expect(within(rail).getByText('S’il aime le rouge')).toBeDefined();
    expect(within(rail).getAllByText('15 €')).toHaveLength(2);
  });

  it('keeps the copy by hand under each script: what differs still, and each text to copy', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    serve({
      ...vaultRoutes,
      [`GET ${BASE}`]: () => ({
        status: 200,
        body: [
          viewOf({
            state: 'ready_to_copy',
            copyDifferences: [{ code: 'steps_count', expected: 2, found: 1 }],
            lastImportAt: '2026-11-20T10:00:00.000Z',
          }),
          // Another one, ready after the last import: nothing to say yet but that the next import will.
          viewOf({
            id: OTHER_SCRIPT,
            state: 'ready_to_copy',
            content: { ...CONTENT, name: 'Autre soirée inventée' },
            lastImportAt: '2026-11-20T08:00:00.000Z',
          }),
          // Recognised a moment ago: said below, never in silence.
          viewOf({
            id: RECOGNISED_SCRIPT,
            state: 'matched',
            content: { ...CONTENT, name: 'Soirée reconnue inventée' },
            matchedAt: new Date(Date.now() - 60_000).toISOString(),
          }),
        ],
      }),
    });
    show(
      <TowardsRevealView
        creatorId={CREATOR}
        creatorName="Lina"
        isOwner
        sent={<p>Scripts envoyés</p>}
        onOpen={() => undefined}
      />,
    );
    expect(await screen.findAllByText(/^Pas reconnu à l’import du .+ : .+\.$/u)).toBeDefined();
    expect(
      screen.getByText(
        'Pas encore lu par un import depuis qu’il est prêt : le prochain dira s’il est reconnu.',
      ),
    ).toBeDefined();
    const done = screen.getByRole('region', { name: 'Reconnus ces 7 derniers jours' });
    expect(within(done).getByText('Soirée reconnue inventée')).toBeDefined();
    expect(
      within(done).getByText(/^Reconnu dans Reveal le .+ : ses branches y sont réglées\.$/u),
    ).toBeDefined();
    expect(screen.getByText('Scripts envoyés')).toBeDefined();
    const first = screen.getByRole('region', { name: CONTENT.name });
    const name = within(first).getByText('Nom').closest<HTMLElement>('.se-copy__row');
    if (name === null) throw new Error('no name row');
    fireEvent.click(within(name).getByRole('button', { name: 'Copier' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(CONTENT.name);
    });
    expect(await screen.findByRole('button', { name: 'Copié' })).toBeDefined();
  });
});

describe('Créatrices › Scripts, each view standing alone (for the creator sheet)', () => {
  it('« Scripts » lists her scripts, and opens at once the script it is given', async () => {
    serve({ ...vaultRoutes, [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }) });
    const onCopy = vi.fn();
    show(<PreparedScriptsView creatorId={CREATOR} creatorName="Lina" onCopy={onCopy} />);
    expect(await screen.findByRole('button', { name: /Soirée inventée/u })).toBeDefined();
    expect(screen.getByRole('button', { name: /Nouveau script/u })).toBeDefined();
    expect(screen.queryByRole('tab')).toBeNull();
    cleanup();
    show(<PreparedScriptsView creatorId={CREATOR} creatorName="Lina" opening={viewOf()} onCopy={onCopy} />);
    expect(await screen.findByRole('button', { name: /Ses scripts/u })).toBeDefined();
  });

  it('opens the script the address names, and writes the address on opening one or going back (PRO1-06)', async () => {
    serve({ ...vaultRoutes, [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf()] }) });
    const onScript = vi.fn();
    show(
      <PreparedScriptsView
        creatorId={CREATOR}
        creatorName="Lina"
        scriptId={SCRIPT}
        onScript={onScript}
        onCopy={() => undefined}
      />,
    );
    // A reload on the script's address opens it once the list is read.
    fireEvent.click(await screen.findByRole('button', { name: /Ses scripts/u }));
    expect(onScript).toHaveBeenLastCalledWith(null);
    cleanup();
    show(
      <PreparedScriptsView
        creatorId={CREATOR}
        creatorName="Lina"
        scriptId={null}
        onScript={onScript}
        onCopy={() => undefined}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Soirée inventée/u }));
    expect(onScript).toHaveBeenLastCalledWith(SCRIPT);
    // The address still names none (the page has not followed yet): the list stays, never an editor of its own.
    expect(screen.getByRole('button', { name: /Nouveau script/u })).toBeDefined();
  });

  it('« Vers Reveal » shows what is ready, then what she sent, and hands back a script to open', async () => {
    serve({
      ...vaultRoutes,
      [`GET ${BASE}`]: () => ({ status: 200, body: [viewOf({ state: 'ready_to_copy' })] }),
    });
    const onOpen = vi.fn();
    show(
      <TowardsRevealView
        creatorId={CREATOR}
        creatorName="Lina"
        isOwner
        sent={<p>Scripts envoyés</p>}
        onOpen={onOpen}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ state: 'ready_to_copy' }));
    expect(screen.getByText('Scripts envoyés')).toBeDefined();
    expect(screen.queryByRole('tab')).toBeNull();
  });
});
