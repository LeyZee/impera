// @vitest-environment jsdom
import { REAUTHENTICATION_ERROR_CODE, type SalesFeedOverview, type SalesFeedStatus } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';

import { SalesFeedSection } from './SalesFeedSection';

import { choose, openList } from '@/test/select';

/** A refusal in the common body, its kind in `details` (MOT-13). */
const refusalBody = (code: string, kind: string, message: string): object => ({
  error: { code, message, details: { kind }, requestId: 'r' },
});

const ACCOUNT_LUNE = '00000000-0000-4000-8000-00000000000a';
const ACCOUNT_SOLEIL = '00000000-0000-4000-8000-00000000000b';

function status(patch: Partial<SalesFeedStatus> = {}): SalesFeedStatus {
  return {
    platform: 'reveal',
    state: 'connected',
    capabilities: ['sales', 'stats'],
    verifiedAt: new Date().toISOString(),
    lastReadAt: new Date().toISOString(),
    lastErrorKind: null,
    message: 'Les ventes et les remboursements de Reveal remontent chaque minute.',
    quarantined: 0,
    webhook: null,
    ...patch,
  };
}

function overview(patch: Partial<SalesFeedOverview> = {}): SalesFeedOverview {
  return {
    status: status(),
    models: [
      {
        platformModelId: 'm1',
        handle: 'lune',
        displayName: 'Lune',
        platformAccountId: ACCOUNT_LUNE,
        linkedBy: { kind: 'auto' },
        quarantined: 0,
      },
      {
        platformModelId: 'm2',
        handle: 'soleil',
        displayName: 'Soleil',
        platformAccountId: null,
        linkedBy: null,
        quarantined: 3,
      },
    ],
    accounts: [
      {
        platformAccountId: ACCOUNT_LUNE,
        handle: 'lune',
        creatorDisplayName: 'Lune',
        linkedTo: 'm1',
        archived: false,
      },
      {
        platformAccountId: ACCOUNT_SOLEIL,
        handle: 'soleil',
        creatorDisplayName: 'Soleil',
        linkedTo: null,
        archived: false,
      },
    ],
    chatters: [
      {
        platformChatterId: 'c1',
        firstName: 'Ana',
        lastName: 'Test',
        email: null,
        role: 'chatter',
        isBot: false,
        isExternal: false,
        removedAt: null,
        platformModelIds: ['m1'],
        link: null,
      },
    ],
    listError: null,
    candidates: [],
    dismissed: [],
    ...patch,
  };
}

const apiError = (code: string, message: string): object => ({
  error: { code, message, details: {}, requestId: 'req-1' },
});

type Handler = (init: RequestInit | undefined) => { status: number; body: unknown };

/** A fake server by « METHOD path »; anything else is a 404 the test would see. */
function serve(
  routes: Record<string, Handler>,
): Mock<(url: string, init?: RequestInit) => Promise<Response>> {
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    const handler = routes[`${init?.method ?? 'GET'} ${url}`];
    const { status: code, body } = handler === undefined ? { status: 404, body: null } : handler(init);
    return Promise.resolve(Response.json(body, { status: code }));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const ok =
  (body: unknown): Handler =>
  () => ({ status: 200, body });

function renderSection(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute();
  const page = createRoute({ getParentRoute: () => rootRoute, path: '/', component: SalesFeedSection });
  const reveal = createRoute({
    getParentRoute: () => rootRoute,
    path: '/equipe/reveal',
    component: () => null,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([page, reveal]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const BASE = '/v1/settings/sales-feeds';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Réglages › Plateformes', () => {
  it('offers to connect the key, and nothing else, while there is none', async () => {
    const none = status({ state: 'not_connected', capabilities: [], lastReadAt: null, message: 'Sans clé.' });
    serve({
      [`GET ${BASE}`]: ok({ feeds: [none] }),
      [`GET ${BASE}/reveal`]: ok(overview({ status: none, models: [], accounts: [], chatters: [] })),
    });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter la clé' }));
    expect(screen.getByLabelText('Clé de l’API CRM de Reveal')).toBeTruthy();
    expect(screen.queryByText('Réception instantanée')).toBeNull();
    expect(screen.queryByText('Modèles Reveal')).toBeNull();
  });

  it('masks the key, and shows it on « Afficher » (recette 05/11, PRO-29)', async () => {
    const none = status({ state: 'not_connected', capabilities: [], lastReadAt: null, message: 'Sans clé.' });
    serve({
      [`GET ${BASE}`]: ok({ feeds: [none] }),
      [`GET ${BASE}/reveal`]: ok(overview({ status: none, models: [], accounts: [], chatters: [] })),
    });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter la clé' }));
    const field = screen.getByLabelText('Clé de l’API CRM de Reveal');
    expect(field.className).toContain('sv-key__secret');
    expect(field.getAttribute('data-shown')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Afficher' }));
    expect(field.getAttribute('data-shown')).toBe('true');
    expect(screen.getByRole('button', { name: 'Masquer' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('says the platform’s refusal under the field, and never keeps a refused key', async () => {
    const none = status({ state: 'not_connected', capabilities: [], lastReadAt: null, message: 'Sans clé.' });
    const fetch = serve({
      [`GET ${BASE}`]: ok({ feeds: [none] }),
      [`GET ${BASE}/reveal`]: ok(overview({ status: none, models: [], accounts: [], chatters: [] })),
      [`PUT ${BASE}/reveal/key`]: () => ({
        status: 422,
        body: refusalBody(
          'sales_feed_platform_unprocessable',
          'unauthorized',
          'Reveal refuse cette clé : elle est inconnue.',
        ),
      }),
    });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter la clé' }));
    const field = screen.getByLabelText('Clé de l’API CRM de Reveal');
    fireEvent.paste(field, { clipboardData: { getData: () => ' rvl_test_key \n' } });
    expect(await screen.findByText('Reveal refuse cette clé : elle est inconnue.')).toBeTruthy();
    const put = fetch.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[1]?.body).toBe(JSON.stringify({ key: 'rvl_test_key' }));
  });

  it('never warns about a quiet webhook: no sale for hours only means no sale', async () => {
    const quiet = status({
      webhook: {
        createdAt: '2026-10-30T08:00:00.000Z',
        lastDeliveryAt: '2026-10-31T08:00:00.000Z',
        lastRejectedAt: null,
      },
    });
    serve({
      [`GET ${BASE}`]: ok({ feeds: [quiet] }),
      [`GET ${BASE}/reveal`]: ok(overview({ status: quiet })),
    });
    renderSection();
    expect(await screen.findByText(/^Active depuis le 30 oct\./u)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Réinscrire' })).toBeNull();
    expect(screen.queryByText(/refusé/u)).toBeNull();
  });

  it('asks to register the webhook again after a refused delivery, through the password and the code', async () => {
    const rejected = status({
      webhook: {
        createdAt: '2026-10-30T08:00:00.000Z',
        lastDeliveryAt: null,
        lastRejectedAt: '2026-11-02T21:30:00.000Z',
      },
    });
    let asked = 0;
    const fetch = serve({
      [`GET ${BASE}`]: ok({ feeds: [rejected] }),
      [`GET ${BASE}/reveal`]: ok(overview({ status: rejected })),
      [`PUT ${BASE}/reveal/webhook`]: () => {
        asked += 1;
        return { status: 403, body: apiError(REAUTHENTICATION_ERROR_CODE, 'Confirme') };
      },
    });
    renderSection();
    expect(await screen.findByText(/Réinscris le webhook/u)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Réinscrire' }));
    expect(
      await screen.findByText('Pour inscrire le webhook, confirme ton mot de passe et ton code.'),
    ).toBeTruthy();
    expect(asked).toBe(1);
    // A bare PUT: the server takes no body there, and Fastify refuses an empty body announced as JSON.
    const put = fetch.mock.calls.find(([url]) => url === `${BASE}/reveal/webhook`);
    expect(put?.[1]).toEqual({ credentials: 'include', method: 'PUT' });
  });

  it('offers the webhook only with a key that reads: none while reading stopped', async () => {
    const stopped = status({ state: 'needs_reconnect', lastErrorKind: 'unauthorized', message: 'Arrêtée.' });
    serve({
      [`GET ${BASE}`]: ok({ feeds: [stopped] }),
      [`GET ${BASE}/reveal`]: ok(overview({ status: stopped })),
    });
    renderSection();
    expect(await screen.findByRole('button', { name: 'Reconnecter la clé' })).toBeTruthy();
    expect(screen.queryByText('Réception instantanée')).toBeNull();
  });

  it('says that removing the key stops the instant reception too, before removing it', async () => {
    serve({
      [`GET ${BASE}`]: ok({ feeds: [status()] }),
      [`GET ${BASE}/reveal`]: ok(overview()),
    });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer' }));
    expect(screen.getByText(/la réception instantanée s’arrête aussi/u)).toBeTruthy();
    expect(screen.getByText(/Les ventes déjà enregistrées restent/u)).toBeTruthy();
  });

  it('asks before cutting the instant reception, and « Garder » cuts nothing (recette L08-M05)', async () => {
    const active = status({
      webhook: { createdAt: '2026-10-30T08:00:00.000Z', lastDeliveryAt: null, lastRejectedAt: null },
    });
    let cuts = 0;
    serve({
      [`GET ${BASE}`]: ok({ feeds: [active] }),
      [`GET ${BASE}/reveal`]: ok(overview({ status: active })),
      [`DELETE ${BASE}/reveal/webhook`]: () => {
        cuts += 1;
        return { status: 200, body: status() };
      },
    });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Couper' }));
    expect(screen.getByText(/dans la minute au lieu de quelques secondes/u)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Garder' }));
    expect(screen.queryByText(/Couper la réception instantanée/u)).toBeNull();
    expect(cuts).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Couper' }));
    const ask = screen.getByText(/Couper la réception instantanée/u).closest('.nv-confirm');
    expect(ask).not.toBeNull();
    if (!(ask instanceof HTMLElement)) return;
    fireEvent.click(within(ask).getByRole('button', { name: 'Couper' }));
    await waitFor(() => {
      expect(cuts).toBe(1);
    });
  });

  it('shows an auto link to check, the quarantined sales, and an account taken elsewhere as not choosable', async () => {
    serve({
      [`GET ${BASE}`]: ok({ feeds: [status({ quarantined: 3 })] }),
      [`GET ${BASE}/reveal`]: ok(overview({ status: status({ quarantined: 3 }) })),
    });
    renderSection();
    expect(await screen.findByText('Relié par pseudo identique')).toBeTruthy();
    expect(screen.getByText(/^3 ventes attendent un modèle relié/u)).toBeTruthy();
    expect(
      screen.getByText('3 ventes en attente : relier ce modèle les fait entrer au registre.'),
    ).toBeTruthy();
    const soleil = screen.getByRole('combobox', { name: 'Compte de Soleil (@soleil)' });
    const taken = within(openList(soleil)).getByRole('option', { name: '@lune · Lune relié à @lune' });
    expect(taken.getAttribute('aria-disabled')).toBe('true');
    expect(document.querySelector('select')).toBeNull();
  });

  it('links a model and lands the server’s answer; a refusal is said under its row', async () => {
    let linked = false;
    const fetch = serve({
      [`GET ${BASE}`]: ok({ feeds: [status()] }),
      [`GET ${BASE}/reveal`]: ok(overview()),
      [`PUT ${BASE}/reveal/models/m2`]: () => {
        if (linked)
          return { status: 409, body: apiError('sales_feed_model_conflict', 'Ce compte est déjà lié') };
        linked = true;
        const after = overview();
        return {
          status: 200,
          body: {
            ...after,
            models: after.models.map((m) =>
              m.platformModelId === 'm2'
                ? {
                    ...m,
                    platformAccountId: ACCOUNT_SOLEIL,
                    linkedBy: { kind: 'member', userId: 'u1' },
                    quarantined: 0,
                  }
                : m,
            ),
          },
        };
      },
    });
    renderSection();
    const soleil = await screen.findByRole('combobox', { name: 'Compte de Soleil (@soleil)' });
    choose(soleil, /^@soleil/u);
    await waitFor(() => {
      expect(screen.queryByText(/ventes en attente/u)).toBeNull();
    });
    const put = fetch.mock.calls.find(([url]) => url === `${BASE}/reveal/models/m2`);
    expect(put?.[1]?.body).toBe(JSON.stringify({ platformAccountId: ACCOUNT_SOLEIL }));

    choose(screen.getByRole('combobox', { name: 'Compte de Soleil (@soleil)' }), 'Aucun compte');
    expect(
      await screen.findByText('Soleil (@soleil) n’a pas été relié. Ce compte est déjà lié.'),
    ).toBeTruthy();
  });

  it('says a model linked to an archived creator’s account, and offers nothing to confirm (recette L01-24)', async () => {
    const before = overview();
    serve({
      [`GET ${BASE}`]: ok({ feeds: [status()] }),
      // Lune's account is no longer offered: her creator is archived.
      [`GET ${BASE}/reveal`]: ok({
        ...before,
        accounts: before.accounts.filter((account) => account.platformAccountId !== ACCOUNT_LUNE),
      }),
    });
    renderSection();
    expect(await screen.findByText('Créatrice archivée')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Confirmer le compte de Lune (@lune)' })).toBeNull();
    expect(screen.queryByText('Relié par pseudo identique')).toBeNull();
  });

  it('confirms a link the handle posed by posing the same account again', async () => {
    const fetch = serve({
      [`GET ${BASE}`]: ok({ feeds: [status()] }),
      [`GET ${BASE}/reveal`]: ok(overview()),
      [`PUT ${BASE}/reveal/models/m1`]: () => {
        const after = overview();
        return {
          status: 200,
          body: {
            ...after,
            models: after.models.map((m) =>
              m.platformModelId === 'm1' ? { ...m, linkedBy: { kind: 'member', userId: 'u1' } } : m,
            ),
          },
        };
      },
    });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmer le compte de Lune (@lune)' }));
    await waitFor(() => {
      expect(screen.queryByText('Relié par pseudo identique')).toBeNull();
    });
    const put = fetch.mock.calls.find(([url]) => url === `${BASE}/reveal/models/m1`);
    expect(put?.[1]?.body).toBe(JSON.stringify({ platformAccountId: ACCOUNT_LUNE }));
  });

  it('sends the team’s links to Équipe › Comptes Reveal, with what waits there (ADR 0076)', async () => {
    serve({
      [`GET ${BASE}`]: ok({ feeds: [status()] }),
      [`GET ${BASE}/reveal`]: ok(overview()),
      [`GET ${BASE}/reveal/team/counts`]: ok({ newCount: 2, removalCount: 1, abnormalRead: false }),
    });
    renderSection();
    const plate = await screen.findByRole('region', { name: 'Équipe Reveal' });
    expect(await within(plate).findByText('2 nouveaux chatteurs sur Reveal.')).toBeTruthy();
    expect(within(plate).getByText('1 retiré de Reveal, toujours dans l’équipe.')).toBeTruthy();
    expect(
      within(plate).getByRole('link', { name: 'Ouvrir Équipe › Comptes Reveal' }).getAttribute('href'),
    ).toBe('/equipe/reveal');
    // The old list of links is gone from here: one place to link, the same for the owner and his managers.
    expect(screen.queryByRole('combobox', { name: 'Lien de Ana Test' })).toBeNull();
  });

  it('tells a member who is not the owner that the page is the owner’s', async () => {
    serve({ [`GET ${BASE}`]: () => ({ status: 403, body: apiError('role_forbidden', 'Non') }) });
    renderSection();
    expect(await screen.findByText('Seul le propriétaire règle la lecture des ventes')).toBeTruthy();
  });
});
