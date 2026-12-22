// @vitest-environment jsdom
import { type Me, type PersonaV2 } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import demoYaml from '../../../../personas/demo/v0.3.0.yaml?raw';
import { createAppRouter, type AppRouter } from '../router';

import { parsePersonaYaml } from './persona/source';
import { SCRIPT, viewOf } from './scripts/prepared/fixtures';
import { CREATOR_GONE } from './search';

import { AGENCY_WEEK } from '@/screens/dashboard/agency/fixture';

/** A version stored at format 2: the draft is the version itself, nothing moved (ADR 0079 § 5). */
const asDraft = (persona: PersonaV2) => ({ draft: persona, moved: [] });

/* Invented creators and members: no real data. */
const ANNA = { id: '0192f3a0-0000-7000-8000-0000000000a1', displayName: 'Anna', timezone: 'Europe/Paris' };
const BEA = { id: '0192f3a0-0000-7000-8000-0000000000b2', displayName: 'Bea', timezone: 'Europe/Paris' };
const CLEO = { id: '0192f3a0-0000-7000-8000-0000000000c3', displayName: 'Cleo', timezone: 'Europe/Paris' };
const base = {
  id: 'u1',
  email: 'membre@example.test',
  name: 'Nora',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: null,
};
const owner: Me = { ...base, role: 'owner', team: null, teamScope: 'owner' };
/** Anna herself, in her own space (ADR 0042). */
const anna: Me = { ...base, role: 'creator', creatorIds: [ANNA.id], team: null, teamScope: 'self' };
/** An active manager: Créatrices opens on her agenda alone (Charles, 05/11 17h22). */
const manager: Me = {
  ...base,
  role: 'operator',
  team: { role: 'manager', status: 'active' },
  teamScope: 'agency',
};
const chatter: Me = {
  ...base,
  role: 'operator',
  team: { role: 'chatter', status: 'active' },
  teamScope: 'self',
};

const summary = (n: number) => ({
  id: `0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4${String(n)}`,
  version: '0.2.0',
  contentHash: String(n).repeat(64),
  isActive: true,
  createdAt: '2026-10-28T08:00:00.000Z',
});

/** A card of the list as the owner reads it; Anna's says her fortnight, who is on shift and what she owes. */
const card = (creator: typeof ANNA) =>
  creator.id === ANNA.id
    ? {
        creatorId: creator.id,
        mode: 'copilot',
        revealSession: 'valid',
        sales: {
          from: '2026-11-16',
          to: '2026-11-20',
          sales: 4,
          refunds: 0,
          revenueMinor: 184_650,
          usdLeftOut: false,
        },
        onShift: [
          {
            memberId: '0192f3a0-0000-7000-8000-0000000000d4',
            name: 'Théo',
            endsAt: '2026-11-20T22:00:00.000Z',
          },
        ],
        requests: { open: 2, next: { category: 'feed_video', dueOn: '2000-01-05', late: true } },
      }
    : { creatorId: creator.id, mode: 'stop', sales: null, onShift: [], requests: { open: 0, next: null } };

/** Her week as the register tells it: one creator, whoever the test calls. */
const HER_WEEK = { ...AGENCY_WEEK, creators: AGENCY_WEEK.creators.slice(0, 1) };

/** The creators the list answers (`null`: the list fails), each with the demo persona as her stored one. */
async function serve(creators: readonly (typeof ANNA)[] | null): Promise<void> {
  const persona = await parsePersonaYaml(demoYaml);
  const json = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      // A creation answers the new creator, whatever was typed: the page only needs her summary.
      if (url === '/v1/creators' && init?.method === 'POST') return json(CLEO, 201);
      if (url === '/v1/creators') return creators === null ? json({}, 500) : json({ creators });
      // The cards of the list (« ok liste-créatrices »): Anna on Copilote with her fortnight, the others on Arrêt.
      if (url === '/v1/dashboard/creators') return json({ creators: (creators ?? []).map(card) });
      if (url === '/v1/dashboard/todos') {
        return json({
          items: [],
          creators: (creators ?? []).map((c, i) => ({
            creatorId: c.id,
            name: c.displayName,
            todos: i === 0 ? 3 : 0,
            grave: i === 0 ? 1 : 0,
          })),
        });
      }
      const index = (creators ?? []).findIndex((c) => url === `/v1/creators/${c.id}/persona`);
      const creator = creators?.[index];
      if (creator !== undefined) {
        const latest = { summary: summary(index), persona, ...asDraft(persona) };
        return json({ creatorId: creator.id, latest, versions: [summary(index)] });
      }
      // Her agency percentage (CR-04): none set yet.
      if ((creators ?? []).some((c) => url === `/v1/creators/${c.id}/agency-rates`)) {
        return json({
          today: '2026-11-03',
          current: null,
          rates: [],
          observed: {
            linked: false,
            last30Days: { from: '2026-10-05', to: '2026-11-03', shares: [] },
            fortnights: [],
          },
          alerts: [],
        });
      }
      // Her month in the register, on her Aperçu: hers alone.
      if (url.startsWith('/v1/dashboard/agency?')) return json(HER_WEEK);
      return json({}, 404);
    }),
  );
}

function renderAt(user: Me, path: string): AppRouter {
  const router = createAppRouter(
    { user, onSignOut: () => undefined },
    createMemoryHistory({ initialEntries: [path] }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

/** The way back to the list, above her name (the menu has its own « Créatrices »). */
const back = (): HTMLElement => {
  const eyebrow = document.querySelector<HTMLElement>('.nv-page__title .nv-eyebrow');
  if (eyebrow === null) throw new Error('no way back above the title');
  return within(eyebrow).getByRole('link', { name: 'Créatrices' });
};

/** Her sheet on screen, on her Aperçu: her name is the page's title, the list one step back. */
const picked = (name: string): Promise<void> =>
  waitFor(() => {
    expect(screen.getByRole('heading', { level: 1, name })).toBeDefined();
    expect(back()).toBeDefined();
    const views = screen.getByRole('navigation', { name: 'Fiche de la créatrice' });
    expect(within(views).getByRole('link', { name: 'Aperçu' }).getAttribute('aria-current')).toBe('page');
    // Her sheets on the header's row of tabs, never among its buttons (recette visuelle 16/11, T1).
    expect(views.closest('.nv-page__tabs')).not.toBeNull();
    expect(views.closest('.nv-page__actions')).toBeNull();
  });

/** The card of a creator in the list. */
const cardOf = async (name: string): Promise<HTMLElement> => {
  const link = await screen.findByRole('link', { name });
  const item = link.closest('li');
  if (item === null) throw new Error(`no card for ${name}`);
  return item;
};

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true })),
  );
  Element.prototype.scrollIntoView = vi.fn();
  // The shell of a member measures its rail; jsdom has no layout.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Créatrices, the creator in the address (recette 28/10)', () => {
  it('opens on the list, even with one creator, and a card opens her sheet, « Créatrices » going back', async () => {
    await serve([ANNA]);
    const router = renderAt(owner, '/creatrices');
    const anna = await cardOf('Anna');
    expect(screen.getByRole('heading', { level: 1, name: 'Créatrices' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Ajouter une créatrice' })).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'Fiche de la créatrice' })).toBeNull();
    await waitFor(() => {
      expect(within(anna).getByText('1 846,50 €')).toBeDefined();
    });
    // Her AI's switch on her card (ADR 0148 § 1): the state in words, and the owner's gestures.
    expect(within(anna).getByText('Lyah active · Copilote')).toBeDefined();
    expect(within(anna).getByRole('button', { name: 'Pause' })).toBeDefined();
    expect(within(anna).getByRole('button', { name: 'Couper' })).toBeDefined();
    expect(within(anna).getByText('du 16 au 20 nov.')).toBeDefined();
    expect(within(anna).getByText(/^Théo jusqu’à/u)).toBeDefined();
    expect(within(anna).getByText('🎥 Feed · Vidéo short')).toBeDefined();
    expect(within(anna).getByText(/^En retard depuis .* · 1 autre attendu$/u)).toBeDefined();
    expect(within(anna).getByText('3, dont 1 urgent')).toBeDefined();

    fireEvent.click(within(anna).getByRole('link', { name: 'Anna' }));
    await picked('Anna');
    expect(router.state.location.search).toEqual({ creatrice: ANNA.id });
    // The browser tab names her and the tab of her sheet (NAV-06).
    await waitFor(() => {
      expect(document.title).toBe('Aperçu · Anna · Créatrices · Impera');
    });
    // On her sheet, nothing of the list: neither the other creators nor « Ajouter une créatrice ».
    expect(screen.queryByRole('button', { name: 'Ajouter une créatrice' })).toBeNull();

    fireEvent.click(back());
    await cardOf('Anna');
    expect(router.state.location.search).toEqual({});
    expect(document.title).toBe('Créatrices · Impera');
  });

  it('opens the creator the address names, and the list for one it does not hold', async () => {
    await serve([ANNA, BEA]);
    renderAt(owner, `/creatrices?creatrice=${BEA.id}`);
    await picked('Bea');
    cleanup();
    await serve([ANNA, BEA]);
    renderAt(owner, `/creatrices?creatrice=${CLEO.id}`);
    await cardOf('Bea');
    expect(screen.getByRole('link', { name: 'Anna' })).toBeDefined();
  });

  it('says what her agent actually does, not « Lyah active · Copilote » without a script (recette 27/11, G18, PRO-03)', async () => {
    await serve([ANNA]);
    vi.mocked(fetch).mockImplementation((url: string | URL | Request) => {
      const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
      if (url === '/v1/creators') return json({ creators: [ANNA] });
      if (url === '/v1/dashboard/creators') {
        return json({
          creators: [
            {
              creatorId: ANNA.id,
              mode: 'copilot',
              agentStatus: 'no_scripts',
              sales: null,
              onShift: null,
              requests: null,
            },
          ],
        });
      }
      if (url === '/v1/dashboard/todos') return json({ items: [], creators: [] });
      return json({});
    });
    renderAt(manager, '/creatrices');
    const anna = await cardOf('Anna');
    await waitFor(() => {
      expect(within(anna).getByText('Lyah en attente de scripts')).toBeDefined();
    });
    expect(within(anna).queryByText('Lyah active · Copilote')).toBeNull();
  });

  it('says the AI outage on her card and her header, red, an Arrêt staying an Arrêt (recette 27/11, A9)', async () => {
    await serve([ANNA, BEA]);
    const served = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation((url: string | URL | Request, init?: RequestInit) => {
      const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
      if (url === '/v1/dashboard/creators') {
        return json({
          creators: [
            {
              creatorId: ANNA.id,
              mode: 'copilot',
              agentStatus: 'copilot',
              sales: null,
              onShift: null,
              requests: null,
            },
            {
              creatorId: BEA.id,
              mode: 'stop',
              agentStatus: 'stopped',
              sales: null,
              onShift: null,
              requests: null,
            },
          ],
        });
      }
      // 13:05 UTC is 14 h 05 in Paris, where both live.
      if (url === '/v1/dashboard/todos') {
        return json({ items: [], creators: [], aiOutage: { since: '2026-11-27T13:05:00.000Z' } });
      }
      if (served === undefined) throw new Error('serve() stubs fetch');
      return served(url, init);
    });
    const router = renderAt(owner, '/creatrices');
    const anna = await cardOf('Anna');
    await waitFor(() => {
      expect(within(anna).getByText('Lyah indisponible')).toBeDefined();
    });
    expect(within(anna).getByText(/^depuis 14\sh\s05, un humain répond$/u)).toBeDefined();
    expect(within(anna).queryByText('Lyah active · Copilote')).toBeNull();
    expect(anna.querySelector('.ai-switch__dot--outage')).not.toBeNull();
    // Its label is red by its state (switch.css), as the pill's.
    expect(anna.querySelector(".ai-switch[data-state='outage'] .ai-switch__label")?.textContent).toBe(
      'Lyah indisponible',
    );
    // Cut by someone: still said as such during the outage.
    const bea = await cardOf('Bea');
    expect(within(bea).getByText('Lyah coupée')).toBeDefined();
    expect(within(bea).queryByText('Lyah indisponible')).toBeNull();
    // Her sheet's header says it as her card does.
    router.history.push(`/creatrices?creatrice=${ANNA.id}`);
    await waitFor(() => {
      const header = document.querySelector('.ai-switch--header');
      expect(header?.textContent).toContain('Lyah indisponible');
      expect(header?.querySelector('.ai-switch__dot--outage')).not.toBeNull();
    });
  });

  it('says on a card only what the server gives: no figures for a reader whose scope is his own', async () => {
    await serve([ANNA]);
    vi.mocked(fetch).mockImplementation((url: string | URL | Request) => {
      const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
      if (url === '/v1/creators') return json({ creators: [ANNA] });
      if (url === '/v1/dashboard/creators') {
        return json({
          creators: [{ creatorId: ANNA.id, mode: 'auto', sales: null, onShift: null, requests: null }],
        });
      }
      if (url === '/v1/dashboard/todos') return json({ items: [], creators: [] });
      return json({});
    });
    const router = renderAt(manager, '/creatrices');
    const anna = await cardOf('Anna');
    await waitFor(() => {
      expect(within(anna).getByText('Lyah active · Automatique')).toBeDefined();
    });
    // An active manager pauses and cuts her AI here as on the Dashboard (ADR 0148 § 1).
    expect(within(anna).getByRole('button', { name: 'Pause' })).toBeDefined();
    expect(within(anna).getByRole('button', { name: 'Couper' })).toBeDefined();
    expect(within(anna).queryByText('Chiffre d’affaires')).toBeNull();
    expect(within(anna).queryByText('En poste')).toBeNull();
    expect(within(anna).queryByText('Contenu attendu')).toBeNull();
    expect(within(anna).getByText('Rien')).toBeDefined();
    expect(within(anna).queryByText('Mise en route')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ajouter une créatrice' })).toBeNull();
    fireEvent.click(within(anna).getByRole('link', { name: 'Anna' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ creatrice: ANNA.id });
    });
  });

  it('gives the owner her Accès, a card of Compte in the address, and keeps it from anyone else (CR-02)', async () => {
    await serve([ANNA]);
    const router = renderAt(owner, `/creatrices?creatrice=${ANNA.id}`);
    const views = await screen.findByRole('navigation', { name: 'Fiche de la créatrice' });
    fireEvent.click(within(views).getByRole('link', { name: 'Compte' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'compte', creatrice: ANNA.id });
    });
    // Her account: the list answers 404 here, so the card says the server is silent, never a form to fill.
    await waitFor(() => {
      expect(document.getElementById('acces')?.textContent).toContain('Le serveur ne répond pas');
    });
    // The address of before the seven tabs lands on the same card (ADR 0149 § 5).
    router.history.push(`/creatrices?onglet=acces&creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'compte', creatrice: ANNA.id });
    });
    expect(router.state.location.hash).toBe('acces');

    cleanup();
    await serve([ANNA]);
    const other = renderAt(manager, `/creatrices?onglet=acces&creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(other.state.location.search).toEqual({ creatrice: ANNA.id });
    });
    // A sheet asked by name and refused says why, as any page that is not his (recette visuelle 16/11, PIL-26).
    expect(await screen.findByText('Cette page n’est pas dans ton espace.')).toBeDefined();

    // No sheet asked: his first one, without a word.
    cleanup();
    await serve([ANNA]);
    const plain = renderAt(manager, `/creatrices?creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(plain.state.location.search).toEqual({ creatrice: ANNA.id });
    });
    await screen.findByRole('heading', { level: 1, name: 'Anna' });
    expect(screen.queryByText('Cette page n’est pas dans ton espace.')).toBeNull();
  });

  it('gives the owner her Profil, where her name is changed, and keeps it from anyone else (ADR 0071)', async () => {
    await serve([ANNA]);
    const router = renderAt(owner, `/creatrices?creatrice=${ANNA.id}`);
    const views = await screen.findByRole('navigation', { name: 'Fiche de la créatrice' });
    fireEvent.click(within(views).getByRole('link', { name: 'Compte' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'compte', creatrice: ANNA.id });
    });
    expect(await screen.findByText('Nom : Anna')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Renommer' })).toBeDefined();

    cleanup();
    await serve([ANNA]);
    const other = renderAt(manager, `/creatrices?onglet=profil&creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(other.state.location.search).toEqual({ creatrice: ANNA.id });
    });
  });

  it('asks before dropping changes not saved, and stays when told to', async () => {
    await serve([ANNA, BEA]);
    const router = renderAt(owner, `/creatrices?onglet=persona&creatrice=${ANNA.id}`);
    const name = await screen.findByLabelText('Surnom');
    fireEvent.change(name, { target: { value: 'Elenaa' } });

    fireEvent.click(back());
    await screen.findByText('Tes modifications ne sont pas enregistrées.');
    fireEvent.click(screen.getByRole('button', { name: 'Rester' }));
    await waitFor(() => {
      expect(screen.queryByText('Tes modifications ne sont pas enregistrées.')).toBeNull();
    });
    expect(router.state.location.search).toEqual({ onglet: 'persona', creatrice: ANNA.id });
    expect(screen.getByLabelText('Surnom')).toHaveProperty('value', 'Elenaa');

    // « Les abandonner » lets the navigation through, back to the list.
    fireEvent.click(back());
    fireEvent.click(await screen.findByRole('button', { name: 'Les abandonner' }));
    await cardOf('Bea');
    expect(router.state.location.search).toEqual({});
  });

  it('sends the owner to Compte › Profil for her time zone, and asks before leaving changes that wait (audit 10/12)', async () => {
    await serve([ANNA]);
    const router = renderAt(owner, `/creatrices?onglet=persona&creatrice=${ANNA.id}`);
    fireEvent.change(await screen.findByLabelText('Surnom'), { target: { value: 'Elenaa' } });
    expect(screen.getByText(/à changer dans Compte › Profil/u)).toBeDefined();
    expect(screen.queryByRole('tab', { name: /Réglages de Lyah/u })).toBeNull();
    const views = screen.getByRole('navigation', { name: 'Fiche de la créatrice' });
    fireEvent.click(within(views).getByRole('link', { name: 'Lyah' }));
    await screen.findByText('Tes modifications ne sont pas enregistrées.');
    fireEvent.click(screen.getByRole('button', { name: 'Les abandonner' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'lyah', creatrice: ANNA.id });
    });
  });

  it('adds a creator from the list, her sheet opening once she is created, « Annuler » back to the list', async () => {
    await serve([ANNA, BEA]);
    const router = renderAt(owner, '/creatrices');
    await cardOf('Anna');
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une créatrice' }));
    await screen.findByLabelText('Prénom ou pseudo');
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await cardOf('Anna');

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une créatrice' }));
    fireEvent.change(await screen.findByLabelText('Prénom ou pseudo'), { target: { value: 'Cleo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer' }));
    await waitFor(() => {
      // Her persona first: nothing shows on a new creator's Aperçu yet.
      expect(router.state.location.search).toEqual({ onglet: 'persona', creatrice: CLEO.id });
    });
    expect(screen.queryByLabelText('Prénom ou pseudo')).toBeNull();
  });
});

describe('Créatrices › Pourcentage, the owner’s alone (CR-04)', () => {
  it('opens as a card of Compte, the creator kept in the address', async () => {
    await serve([ANNA, BEA]);
    const router = renderAt(owner, `/creatrices?creatrice=${BEA.id}`);
    await picked('Bea');
    const views = screen.getByRole('navigation', { name: 'Fiche de la créatrice' });
    fireEvent.click(within(views).getByRole('link', { name: 'Compte' }));
    expect(
      await screen.findByText('À régler : relie Reveal ou règle un pourcentage pour Bea.'),
    ).toBeDefined();
    expect(router.state.location.search).toEqual({ onglet: 'compte', creatrice: BEA.id });
    expect(within(views).getByRole('link', { name: 'Compte' }).getAttribute('aria-current')).toBe('page');
    // One page, a card per subject, in this order (ADR 0149 § 1, audit des onglets du 10/12), one shown at a time:
    // who she is first, what Lyah does in its tab, the archive last.
    expect([...document.querySelectorAll('.cr-account__card')].map((card) => card.id)).toEqual([
      'profil',
      'acces',
      'part',
      'fans-brules',
      // Her words watched, Alertes before the navigation of 06/12.
      'mots-surveilles',
      'telegram',
      'archiver',
    ]);
  });

  it('takes anyone else back to his first tab, never to a page the server would refuse', async () => {
    await serve([ANNA]);
    const router = renderAt(manager, `/creatrices?onglet=pourcentage&creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ creatrice: ANNA.id });
    });
    expect(screen.queryByText(/^À régler/u)).toBeNull();
  });
});

describe('her sheet in seven tabs (navigation du 06/12, « ok maquette fiche » du 12/12)', () => {
  it('opens on Aperçu, then Fans, Lyah, Contenu, Semaine, Persona, Compte, the creator kept in the address', async () => {
    await serve([ANNA]);
    const router = renderAt(owner, `/creatrices?creatrice=${ANNA.id}`);
    const views = await screen.findByRole('navigation', { name: 'Fiche de la créatrice' });
    expect(
      within(views)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Aperçu', 'Fans', 'Lyah', 'Contenu', 'Semaine', 'Persona', 'Compte']);
    // Aperçu: her month, what waits on her, her figures, then Lyah, who answers and her week (maquette du 21/12).
    expect(await screen.findByRole('region', { name: 'Son chiffre d’affaires' })).toBeDefined();
    expect(screen.getByText('1 846 €', { selector: '.ap-month__figure' })).toBeDefined();
    const todo = screen.getByRole('region', { name: 'À traiter' });
    expect(within(todo).getByText('3 conversations à traiter')).toBeDefined();
    expect(within(todo).getAllByText('Urgent')).toHaveLength(1);
    expect(within(todo).getByText(/^🎥 Feed · Vidéo short en retard$/u)).toBeDefined();
    expect([...document.querySelectorAll('.fst dt')].map((one) => one.textContent)).toEqual([
      'Sa part',
      'Part de l’agence',
      'Ventes',
      'Abonnés actifs',
    ]);
    expect([...document.querySelectorAll('.ap-grid h2')].map((title) => title.textContent)).toEqual([
      'Lyah',
      'Qui répond à ses fans',
      'Sa semaine',
    ]);
    expect(screen.getByRole('link', { name: 'Ouvrir ses réglages' })).toBeDefined();
    expect(screen.getByRole('region', { name: 'Pour creuser' })).toBeDefined();
    // Semaine: one page, her week open, the rest folded.
    fireEvent.click(within(views).getByRole('link', { name: 'Semaine' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'semaine', creatrice: ANNA.id });
    });
    expect((await screen.findAllByRole('alert'))[0]?.textContent).toContain('Le serveur ne répond pas');
    expect(screen.getByRole('button', { name: 'Proposer une tâche' })).toBeDefined();
    const parts = [...document.querySelectorAll('.cr-week__part')];
    expect(parts.map((part) => part.querySelector('.nv-disclosure__title')?.textContent)).toEqual([
      'Ce qu’on lui demande',
      'Les idées du jour',
      'Tournage',
    ]);
    expect(parts.map((part) => part.hasAttribute('open'))).toEqual([false, false, false]);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    // An address naming a part opens it.
    router.history.push(`/creatrices?onglet=semaine&vue=idees&creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(document.querySelectorAll('.cr-week__part')[1]?.hasAttribute('open')).toBe(true);
    });
    expect(within(views).getByRole('link', { name: 'Semaine' }).getAttribute('aria-current')).toBe('page');
    // Contenu: four views, a filter under those that hold two.
    fireEvent.click(within(views).getByRole('link', { name: 'Contenu' }));
    const selector = await screen.findByRole('radiogroup', { name: 'Vue de son contenu' });
    expect(
      within(selector)
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['Déposés', 'Coffre', 'Scripts', 'Commandes']);
    fireEvent.click(within(selector).getByRole('radio', { name: 'Coffre' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'contenu', vue: 'coffre', creatrice: ANNA.id });
    });
    fireEvent.click(
      within(await screen.findByRole('radiogroup', { name: 'Quel coffre' })).getByRole('radio', {
        name: 'Impera',
      }),
    );
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'contenu', vue: 'impera', creatrice: ANNA.id });
    });
    // The view stays lit under its filter.
    expect(
      within(screen.getByRole('radiogroup', { name: 'Vue de son contenu' }))
        .getByRole('radio', { name: 'Coffre' })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('opens on Aperçu for an active manager too, with Contenu and Semaine; the other tabs the owner’s', async () => {
    await serve([ANNA]);
    const router = renderAt(manager, `/creatrices?creatrice=${ANNA.id}`);
    const sheets = await screen.findByRole('navigation', { name: 'Fiche de la créatrice' });
    expect(router.state.location.search).toEqual({ creatrice: ANNA.id });
    expect(
      within(sheets)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Aperçu', 'Fans', 'Contenu', 'Semaine', 'Persona']);
    // The manager reads her money and the agency's part too (Charles, 12/12 and 21/12), not the settings.
    expect(await screen.findByText('Part de l’agence')).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Ouvrir ses réglages' })).toBeNull();
    // No « Mise en route »: the owner's.
    expect(screen.queryByRole('region', { name: 'Mise en route de la créatrice' })).toBeNull();
    // Structures and her made-to-measure prices are the owner's; a manager reads her orders and the envies.
    router.history.push(`/creatrices?onglet=contenu&vue=scripts&creatrice=${ANNA.id}`);
    expect(
      within(await screen.findByRole('radiogroup', { name: 'Quels scripts' }))
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['Tous', 'À copier dans Reveal']);
    router.history.push(`/creatrices?onglet=contenu&vue=a-copier&creatrice=${ANNA.id}`);
    await screen.findByText('Scripts envoyés par Anna');
    // The addresses of before lead to their place (ADR 0149 § 5, navigation du 06/12).
    router.history.push(`/creatrices?onglet=idees&creatrice=${ANNA.id}`);
    expect(await screen.findByText('Ses idées du jour')).toBeDefined();
    expect(router.state.location.search).toEqual({ onglet: 'semaine', vue: 'idees', creatrice: ANNA.id });
    router.history.push(`/creatrices?onglet=medias&vue=depots&creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'contenu', creatrice: ANNA.id });
    });
    for (const onglet of ['pourcentage', 'acces', 'heures', 'alertes']) {
      router.history.push(`/creatrices?onglet=${onglet}&creatrice=${ANNA.id}`);
      await waitFor(() => {
        expect(router.state.location.search).toEqual({ creatrice: ANNA.id });
      });
    }
  });

  it('sends her links to Diffusion › Liens, the creator kept', async () => {
    await serve([ANNA]);
    const router = renderAt(owner, `/creatrices?onglet=liens&creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/publications/liens');
    });
    expect(router.state.location.search).toEqual({ creatrice: ANNA.id });
    expect(await screen.findByRole('heading', { level: 1, name: 'Diffusion' })).toBeDefined();
  });

  it('leads an address naming a creator the list does not hold back to the list, and says why (PRO1-16)', async () => {
    await serve([ANNA]);
    const gone = '0192f3a0-0000-7000-8000-0000000000ff';
    const router = renderAt(owner, `/creatrices?onglet=semaine&creatrice=${gone}`);
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'semaine' });
    });
    expect(await screen.findByText(CREATOR_GONE)).toBeDefined();
    // Her links too: never another creator's links in silence.
    router.history.push(`/publications/liens?creatrice=${gone}`);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/publications/liens');
      expect(router.state.location.search).toEqual({});
    });
  });

  it('lets an active manager read her persona, never change it (trou béant 18)', async () => {
    await serve([ANNA]);
    const router = renderAt(manager, `/creatrices?onglet=persona&creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'persona', creatrice: ANNA.id });
    });
    expect(
      await screen.findByText('Lecture seule : seuls le propriétaire et la créatrice modifient sa persona.'),
    ).toBeDefined();
  });
});

describe('Contenu, Semaine and Diffusion (ADR 0149, navigation du 06/12)', () => {
  it('shows the agency’s structures as a filter of Scripts, to the owner', async () => {
    await serve([ANNA]);
    const router = renderAt(owner, `/creatrices?onglet=contenu&vue=scripts&creatrice=${ANNA.id}`);
    const selector = await screen.findByRole('radiogroup', { name: 'Quels scripts' });
    expect(
      within(selector)
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['Tous', 'À copier dans Reveal', 'Structures']);
    fireEvent.click(within(selector).getByRole('radio', { name: 'Structures' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({
        onglet: 'contenu',
        vue: 'structures',
        creatrice: ANNA.id,
      });
    });
    // Inside her sheet: her name stays the page's title, no page nor header of the structures' own. The library
    // answers 404 here, so the view says the server is silent.
    expect((await screen.findByRole('alert')).textContent).toContain('Le serveur ne répond pas');
    expect(screen.getByRole('heading', { level: 1, name: 'Anna' })).toBeDefined();
    expect(screen.queryByRole('heading', { level: 1, name: 'Structures de script' })).toBeNull();
  });

  it('opens in « Scripts » a script picked in « À copier dans Reveal », and forgets it once « Scripts » is left', async () => {
    await serve([ANNA]);
    const served = vi.mocked(fetch).getMockImplementation();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) =>
        url === `/v1/creators/${ANNA.id}/prepared-scripts`
          ? Promise.resolve(
              new Response(JSON.stringify([viewOf({ state: 'ready_to_copy' })]), { status: 200 }),
            )
          : (served?.(url, init) ?? Promise.resolve(new Response('{}', { status: 404 }))),
      ),
    );
    const router = renderAt(owner, `/creatrices?onglet=contenu&vue=a-copier&creatrice=${ANNA.id}`);
    // The filter counts what waits to be copied.
    expect(await screen.findByRole('radio', { name: 'À copier dans Reveal · 1' })).toBeDefined();
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir le script' }));
    await waitFor(() => {
      // The script open is in the address: a reload lands on it, a step back on the list (PRO1-06).
      expect(router.state.location.search).toEqual({
        onglet: 'contenu',
        vue: 'scripts',
        creatrice: ANNA.id,
        script: SCRIPT,
      });
    });
    // The editor, with its way back to the list.
    expect(await screen.findByRole('button', { name: /Ses scripts/u })).toBeDefined();
    // Another tab, then « Scripts » again: the list, not that script.
    router.history.push(`/creatrices?onglet=semaine&creatrice=${ANNA.id}`);
    await screen.findByText('Son agenda');
    router.history.push(`/creatrices?onglet=contenu&vue=scripts&creatrice=${ANNA.id}`);
    expect(await screen.findByRole('button', { name: /Nouveau script/u })).toBeDefined();
    // Its own address opens it again, as a reload does.
    router.history.push(`/creatrices?onglet=contenu&vue=scripts&creatrice=${ANNA.id}&script=${SCRIPT}`);
    expect(await screen.findByRole('button', { name: /Ses scripts/u })).toBeDefined();
  });

  it('reopens her sheet from the menu on her Aperçu, whatever tab was left open', async () => {
    localStorage.clear();
    // Opening her sheet no longer moves the selector (A1, 27/11): she is the one chosen in it.
    localStorage.setItem('impera.creator-scope', ANNA.id);
    await serve([ANNA]);
    renderAt(owner, `/creatrices?onglet=semaine&vue=idees&creatrice=${ANNA.id}`);
    await screen.findByText('Ses idées du jour');
    const menu = await waitFor(() => {
      const link = document.querySelector('.nv-rail__item[data-section="/creatrices"]');
      expect(link?.getAttribute('href')).toContain(ANNA.id);
      return link;
    });
    expect(menu?.getAttribute('href')).not.toContain('onglet=');
  });

  it('opens her sheet without moving the menu’s selector (recette navigation 27/11, A1)', async () => {
    localStorage.clear();
    await serve([ANNA]);
    renderAt(owner, `/creatrices?onglet=semaine&vue=idees&creatrice=${ANNA.id}`);
    await screen.findByText('Ses idées du jour');
    expect(localStorage.getItem('impera.creator-scope')).toBeNull();
  });

  it('gives her links to the owner, in Diffusion, and to nobody else (navigation du 06/12)', async () => {
    localStorage.clear();
    await serve([ANNA]);
    renderAt(owner, `/trafic?creatrice=${ANNA.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Diffusion' })).toBeDefined();
    expect(await screen.findByRole('region', { name: 'Liens' })).toBeDefined();
    // Her links, and the selector left where it was (A1, 27/11).
    expect(localStorage.getItem('impera.creator-scope')).toBeNull();

    for (const user of [manager, chatter]) {
      cleanup();
      await serve([ANNA]);
      const other = renderAt(user, `/publications/liens?creatrice=${ANNA.id}`);
      await waitFor(() => {
        expect(other.state.location.pathname).toBe(user === manager ? '/' : '/aujourdhui');
      });
    }
  });
});

describe('Créatrices, what a member without the list reads', () => {
  it('tells a member that no creator is entrusted to him, instead of the example', async () => {
    await serve([]);
    renderAt(manager, '/creatrices');
    expect(await screen.findByText('Aucune créatrice ne t’est confiée.')).toBeDefined();
    // Nuit pro: the icon of the subject, no picture (Design, 22/12: a card alone on the screen has one).
    expect(document.querySelectorAll('.nv-empty svg')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Enregistrer une version' })).toBeNull();
  });

  it('tells the owner, before the form, where her first creator leads (CREA-28)', async () => {
    await serve([]);
    renderAt(owner, '/creatrices');
    expect(
      await screen.findByText('Commence par ta première créatrice : son nom, puis sa persona juste après.'),
    ).toBeDefined();
    expect(screen.getByLabelText('Prénom ou pseudo')).toBeDefined();
  });

  it('says the list does not load, with a way to try again', async () => {
    await serve(null);
    renderAt(owner, '/creatrices');
    expect((await screen.findByRole('alert')).textContent).toContain('Le serveur ne répond pas');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined();
  });
});

describe('her persona, in her Moi (CR-02, ADR 0042 § 8)', () => {
  it('opens her Moi on her profile, her persona read in it, never in Créatrices, and keeps a member’s Moi screens from her', async () => {
    await serve([ANNA]);
    const router = renderAt(anna, '/moi');
    // Her profile first (recette visuelle 16/11, CRE-03), her persona under it (names of 06/12: one thing, who she is).
    // The coque names the section, the sub-tab the screen (Nuit pro, lot 1).
    expect(await screen.findByRole('heading', { level: 1, name: 'Moi' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Profil', current: 'page' })).toBeDefined();
    expect(router.state.location.pathname).toBe('/moi/profil');
    expect(await screen.findByText('Dans Impera')).toBeDefined();
    const moi = screen.getByRole('navigation', { name: 'Moi' });
    expect(
      within(moi)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Profil', 'Liens', 'Trophées', 'Compte']);
    cleanup();

    // The old address of her persona leads to her profile, where she reads her sheet; the agency changes it (CREA-01).
    await serve([ANNA]);
    const old = renderAt(anna, '/moi/persona');
    await waitFor(() => {
      expect(old.state.location.pathname).toBe('/moi/profil');
    });
    expect(screen.queryByRole('button', { name: 'Enregistrer une version' })).toBeNull();
    cleanup();

    for (const path of ['/moi/dossier', '/moi/calendrier', '/moi/factures']) {
      await serve([ANNA]);
      const again = renderAt(anna, path);
      await waitFor(() => {
        expect(again.state.location.pathname).toBe('/moi/profil');
      });
      cleanup();
    }

    await serve([ANNA]);
    const away = renderAt(anna, `/creatrices?creatrice=${ANNA.id}`);
    await waitFor(() => {
      expect(away.state.location.pathname).toBe('/aujourdhui');
    });
  });

  it('sends a member who opens it to his own Dossier, where his profile is (names of 06/12)', async () => {
    await serve([ANNA]);
    const router = renderAt(chatter, '/moi/persona');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/moi/dossier');
    });
  });
});

describe('one page per creator (« Oui, une seule page », Charles, 21/12)', () => {
  it('leads the Dashboard’s address of a creator to her page, for the owner and a manager', async () => {
    for (const user of [owner, manager]) {
      await serve([ANNA]);
      const router = renderAt(user, `/?creatrice=${ANNA.id}`);
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/creatrices');
        expect(router.state.location.search).toEqual({ creatrice: ANNA.id });
      });
      cleanup();
    }
  });

  it('says « Pas encore de vente » in the place of her month while the register holds none', async () => {
    await serve([ANNA]);
    const answered = vi.mocked(fetch).getMockImplementation();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.startsWith('/v1/dashboard/agency?'))
          return Promise.resolve(new Response(JSON.stringify({ ...HER_WEEK, registerSince: null })));
        if (answered === undefined) throw new Error('serve() answers first');
        return answered(url, init);
      }),
    );
    renderAt(owner, `/creatrices?creatrice=${ANNA.id}`);
    expect(await screen.findByText('Pas encore de vente')).toBeDefined();
    // No row of zeros under it.
    expect(document.querySelector('.fst')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Pour creuser' })).toBeNull();
  });
});

describe('Créatrices, her « Mise en route » (pilotage plan W1)', () => {
  const step = (key: string, state: 'done' | 'todo' | 'waiting', note: unknown = null) => ({
    key,
    state,
    note,
  });
  const ALL_DONE = [
    'platform_account',
    'persona',
    'agency_rate',
    'access',
    'pay_rules',
    'night_alerts',
    'agent_hours',
    'shifts',
    'agent_mode',
    'reliability_check',
  ].map((key) => step(key, 'done'));

  /** `serve`, with her « Mise en route » answered as given. */
  async function serveSetup(steps: readonly unknown[]): Promise<void> {
    await serve([ANNA]);
    const inner = vi.mocked(fetch);
    const answered = inner.getMockImplementation();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
        if (url === '/v1/dashboard/setup/creators')
          return json({ creators: [{ creatorId: ANNA.id, steps }] });
        if (answered === undefined) throw new Error('serve() answers first');
        return answered(url, init);
      }),
    );
  }

  it('says on her card how far she is, her next step opening where it is done', async () => {
    await serveSetup(
      ALL_DONE.map((one) =>
        one.key === 'agency_rate'
          ? step('agency_rate', 'todo')
          : one.key === 'access'
            ? step('access', 'waiting')
            : one,
      ),
    );
    const router = renderAt(owner, '/creatrices');
    const anna = await cardOf('Anna');
    await within(anna).findByText('Mise en route');
    expect(within(anna).getByText('8 sur 10')).toBeDefined();
    // What is to do comes before what waits on her.
    fireEvent.click(within(anna).getByRole('link', { name: 'Prochaine étape : La part de l’agence' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ onglet: 'compte', creatrice: ANNA.id });
    });
    // On the card of the page of Compte where it is done.
    expect(router.state.location.hash).toBe('part');
    // That card alone shows; the others stay mounted, hidden.
    await waitFor(() => {
      expect(
        [...document.querySelectorAll('.cr-account__card:not([hidden])')].map((card) => card.id),
      ).toEqual(['part']);
    });
  });

  it('lays out every step on her Aperçu, the next one first, and on no other tab', async () => {
    await serveSetup(
      ALL_DONE.map((one) =>
        one.key === 'pay_rules' ? step('pay_rules', 'todo', { kind: 'accounts', done: 1, total: 2 }) : one,
      ),
    );
    const router = renderAt(owner, `/creatrices?creatrice=${ANNA.id}`);
    const card = await screen.findByRole('region', { name: 'Mise en route de la créatrice' });
    expect(within(card).getByText('9 sur 10')).toBeDefined();
    // One line at the foot of the page, until it is unfolded (maquette du 21/12).
    expect(within(card).queryAllByRole('listitem')).toHaveLength(0);
    fireEvent.click(within(card).getByRole('button', { name: /^Mise en route/u }));
    expect(within(card).getByText('Les règles de paie de ses comptes')).toBeDefined();
    expect(
      within(card).getByRole('link', { name: 'Régler : Les règles de paie de ses comptes' }),
    ).toBeDefined();
    expect(
      within(card).getByText('1 compte sur 2 · Sans elles, les rapports de fin de shift sont refusés.'),
    ).toBeDefined();
    fireEvent.click(within(card).getByRole('button', { name: 'Voir les 9 étapes faites' }));
    // Ten steps under their groups' names (Design, #1213), which are not steps.
    expect(within(card).getAllByRole('listitem')).toHaveLength(10);
    expect(within(card).getAllByText('Argent').length).toBeGreaterThan(0);
    router.history.push(`/creatrices?onglet=compte&creatrice=${ANNA.id}`);
    await screen.findByText('Nom : Anna');
    expect(screen.queryByRole('region', { name: 'Mise en route de la créatrice' })).toBeNull();
  });

  it('is gone once all is done, and never asked for anyone but the owner', async () => {
    await serveSetup(ALL_DONE);
    renderAt(owner, '/creatrices');
    await cardOf('Anna');
    await waitFor(() => {
      expect(vi.mocked(fetch).mock.calls.some(([url]) => url === '/v1/dashboard/setup/creators')).toBe(true);
    });
    expect(screen.queryByText('Mise en route')).toBeNull();
    cleanup();

    await serveSetup(ALL_DONE.map((one) => ({ ...one, state: 'todo' })));
    renderAt(manager, '/creatrices');
    await cardOf('Anna');
    expect(screen.queryByText('Mise en route')).toBeNull();
    expect(vi.mocked(fetch).mock.calls.some(([url]) => url === '/v1/dashboard/setup/creators')).toBe(false);
  });
});
