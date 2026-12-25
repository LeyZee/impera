// @vitest-environment jsdom
import { TeamMemberSchema, type TeamMember } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  type AnyRouter,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MembersPage } from './MembersPage';
import { parseTeamSearch } from './model';

import { chooseValue } from '@/test/select';
import { settingsOf } from '@/test/settings';

const confirmIdentity = vi.fn<(password: string, code: string) => Promise<string>>();
/** Only the sellers are read here: the rest of the figures is the Dashboard's to check. */
let sellers: readonly unknown[] | undefined;
vi.mock('@/screens/dashboard/agency/api', () => ({
  useAgencyInsights: () => ({ data: sellers === undefined ? undefined : { sellers } }),
}));
vi.mock('@/settings/services/api', () => ({
  confirmIdentity: (password: string, code: string) => confirmIdentity(password, code),
}));

/* Invented members and creators: no real data (ADR 0010). */
const LEA = { id: '0192f3a0-0000-7000-8000-0000000000c1', displayName: 'Léa', timezone: 'Europe/Paris' };
const PRESET = '0199f2a0-0000-7000-8000-0000000000b1';
const PRESETS = [{ id: PRESET, name: 'Confirmé', rateBps: 1500, effectiveFrom: '2026-10-01' }];
const id = (n: number): string => `0199f2a0-0000-7000-8000-0000000000${String(n)}`;

function member(n: number, patch: Partial<TeamMember> = {}): TeamMember {
  return TeamMemberSchema.parse({
    id: id(n),
    userId: id(n + 50),
    email: 'membre@example.test',
    firstName: 'Théo',
    lastName: 'Martin',
    displayName: 'Théo',
    teamRole: 'chatter',
    status: 'active',
    country: 'BJ',
    timeZone: 'Africa/Porto-Novo',
    color: null,
    joinedOn: '2026-09-01',
    creatorIds: [LEA.id],
    commission: { rateBps: 1500, teamShareBps: null, presetId: PRESET, effectiveFrom: '2026-09-01' },
    invitationPending: false,
    invitationExpiresAt: null,
    ...patch,
  });
}

const THEO = member(11);

const isChecked = (element: Element | undefined): boolean =>
  element instanceof HTMLInputElement && element.checked;
const BASILE = member(12, {
  displayName: 'Basile',
  firstName: 'Basile',
  status: 'on_leave',
  commission: null,
});
const JULES = member(13, { displayName: 'Jules', firstName: 'Jules', status: 'left' });
const INES = member(14, { displayName: 'Inès', firstName: 'Inès', teamRole: 'manager', country: 'FR' });
const TEAM = [THEO, BASILE, JULES, INES];

/** An agency far ahead of the browser: its day is the one the server checks a rate's start against (#290). */
const SETTINGS = settingsOf({ timeZone: 'Pacific/Kiritimati' });

interface Reply {
  readonly status: number;
  readonly body?: unknown;
}
interface Posted {
  readonly path: string;
  readonly body: unknown;
}

/** The text of an element with its narrow spaces read as spaces: « 30 % » is written with one. */
const text = (element: Element): string => element.textContent.replace(/[\u00a0\u202f]/gu, ' ');

/** Picks a status in the dialog's list, which opens outside the dialog (a portal). */
function choose(panel: HTMLElement, label: string): void {
  fireEvent.click(within(panel).getByRole('combobox', { name: 'Statut' }));
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: label }));
}

const apiError = (code: string): unknown => ({
  error: { code, message: code, details: {}, requestId: 'r1' },
});

/** A fake `/v1/team`: the list, the presets, the notes, and every POST answered by `post` and kept in `posted`. */
const departureOf = (state: 'scheduled' | 'applied', endsAt: string): object => ({
  id: '0192f3a0-0000-7000-8000-000000000d01',
  memberId: THEO.id,
  state,
  endsAt,
  createdAt: '2026-11-05T12:00:00.000Z',
  appliedAt: state === 'applied' ? endsAt : null,
  revealRemovedAt: null,
  revealRemovedBy: null,
  late: false,
});

function serve(
  routes: {
    members?: Reply;
    afterPost?: Reply;
    post?: (path: string, body: unknown) => Reply;
    rates?: readonly unknown[];
    shifts?: readonly unknown[];
    planningDown?: boolean;
    removals?: readonly unknown[];
    setups?: readonly unknown[];
    presets?: readonly unknown[];
    /** Each member's extension version, the CRM serving 0.1.3. */
    versions?: readonly unknown[];
    /** Who sold this month in the register; the figures are refused without it. */
    sellers?: readonly unknown[];
    /** The trace of Théo's zone: the newest page, then the one before `before`. */
    zones?: readonly { readonly changes: readonly unknown[]; readonly nextBefore: string | null }[];
  } = {},
): Posted[] {
  const posted: Posted[] = [];
  sellers = routes.sellers;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const path = new URL(input, 'http://localhost').pathname;
      let reply: Reply;
      if (init?.method !== undefined && init.method !== 'GET') {
        const body: unknown = JSON.parse(typeof init.body === 'string' ? init.body : 'null');
        posted.push({ path, body });
        reply = routes.post?.(path, body) ?? { status: 500 };
      } else if (path === '/v1/team/members')
        reply = (posted.length > 0 ? routes.afterPost : undefined) ??
          routes.members ?? { status: 200, body: { members: TEAM } };
      else if (path === '/v1/team/commission-presets')
        reply = { status: 200, body: { presets: routes.presets ?? PRESETS } };
      else if (path === '/v1/creators') reply = { status: 200, body: { creators: [LEA] } };
      else if (path === '/v1/team/platform-removals')
        reply = { status: 200, body: { removals: routes.removals ?? [] } };
      else if (path === '/v1/scheduling/settings') reply = { status: 200, body: SETTINGS };
      else if (path === '/v1/trends/extension-links/versions' && routes.versions !== undefined)
        reply = { status: 200, body: { items: routes.versions } };
      else if (path === '/extension/version.json' && routes.versions !== undefined)
        reply = { status: 200, body: { version: '0.1.3' } };
      else if (path.endsWith('/commission')) reply = { status: 200, body: { rates: routes.rates ?? [] } };
      else if (path === '/v1/scheduling/planning')
        reply =
          routes.planningDown === true
            ? { status: 503 }
            : {
                status: 200,
                body: {
                  settings: SETTINGS,
                  accounts: [],
                  members: [],
                  shifts: routes.shifts ?? [],
                  conflicts: [],
                  away: [],
                },
              };
      else if (path === '/v1/dashboard/setup/members' && routes.setups !== undefined)
        reply = { status: 200, body: { members: routes.setups } };
      else if (path.endsWith('/notes')) reply = { status: 200, body: { notes: [] } };
      else if (path === `/v1/team/members/${THEO.id}/time-zones` && routes.zones !== undefined) {
        const before = new URL(input, 'http://localhost').searchParams.get('before');
        const page = routes.zones.findIndex(
          (one, i) => i > 0 && routes.zones?.[i - 1]?.nextBefore === before,
        );
        reply = { status: 200, body: before === null ? routes.zones[0] : routes.zones[page] };
      } else if (path === `/v1/team/members/${THEO.id}`) reply = { status: 200, body: THEO };
      else reply = { status: 404 };
      return Promise.resolve(new Response(JSON.stringify(reply.body ?? null), { status: reply.status }));
    }),
  );
  return posted;
}

/** The page as the app mounts it: the tab and the open member live in the address. */
function renderPage(at = '/equipe/membres', canManage = true, viewerId = id(99)): AnyRouter {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRoute();
  const team = createRoute({
    getParentRoute: () => root,
    path: '/equipe/membres',
    validateSearch: parseTeamSearch,
    component: function Team() {
      const { membre } = team.useSearch();
      const navigate = team.useNavigate();
      return (
        <MembersPage
          selected={membre ?? null}
          canManage={canManage}
          // As the router mounts it: only the owner and an active manager open Membres, and both see the setup.
          seesSetup
          viewerId={viewerId}
          onSelect={(memberId) => void navigate({ search: { membre: memberId ?? undefined } })}
        />
      );
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([team]),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const names = (list: string): string[] =>
  within(screen.getByRole('list', { name: list }))
    .getAllByRole('button')
    .map((row) => row.querySelector('.nv-convo__name')?.firstChild?.textContent ?? '');

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  // Équipe's tabs watch their own width.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  confirmIdentity.mockReset();
});

describe('Équipe › Membres', () => {
  it('lists the chatters at work first, then the managers, and folds those who left', async () => {
    serve();
    renderPage();
    await screen.findByRole('list', { name: 'L’équipe' });
    expect(names('L’équipe')).toEqual(['Théo', 'Basile', 'Inès']);
    expect(names('Partis')).toEqual(['Jules']);
  });

  it('keeps each member’s extension version whole, and says the one that is behind', async () => {
    serve({
      versions: [
        { userId: THEO.userId, version: '0.1.3', seenAt: '2026-12-10T09:00:00.000Z' },
        { userId: BASILE.userId, version: '0.1.2', seenAt: '2026-12-09T22:00:00.000Z' },
      ],
    });
    renderPage();
    // His version is in his details; only the one that is behind says so on the list.
    expect(await screen.findByText('Version 0.1.3, à jour')).toBeDefined();
    expect(await screen.findByText('Extension à mettre à jour')).toBeDefined();
    expect(screen.getAllByText('Extension à mettre à jour')).toHaveLength(1);
  });

  it('shows what each one sold this month in the register, and nothing where it cannot be read', async () => {
    serve({
      sellers: [{ seller: { kind: 'member', memberId: THEO.id, name: 'Théo' }, revenueMinor: 12_300 }],
    });
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    const sheet = await screen.findByRole('region', { name: 'Théo' });
    expect((await within(sheet).findByText('Vendu ce mois-ci')).nextElementSibling?.textContent).toMatch(
      /^123\s€$/u,
    );
    const row = within(screen.getByRole('list', { name: 'L’équipe' })).getByRole('button', {
      name: /^Théo/u,
    });
    expect(row.querySelector('.tm-row__sold')?.textContent).toMatch(/^123\s€$/u);
    cleanup();
    serve();
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    await screen.findByText('Commission');
    expect(screen.queryByText('Vendu ce mois-ci')).toBeNull();
  });

  it('searches by name and says when nobody answers', async () => {
    serve();
    renderPage();
    const search = await screen.findByLabelText('Chercher un membre');
    fireEvent.change(search, { target: { value: 'basi' } });
    expect(names('L’équipe')).toEqual(['Basile']);
    fireEvent.change(search, { target: { value: 'Zoé' } });
    expect(screen.getByText('Personne ne répond à « Zoé ».')).toBeDefined();
  });

  it('opens a member on the right, with his rate, his creators and his notes', async () => {
    serve({
      post: () => ({
        status: 201,
        body: { id: id(90), body: 'À suivre', authorName: 'Nora', createdAt: '2026-10-27T10:00:00.000Z' },
      }),
    });
    const router = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /^Théo/u }));
    const sheet = await screen.findByRole('region', { name: 'Théo' });
    expect(router.state.location.search).toEqual({ membre: THEO.id });
    expect(within(sheet).getByText(/Confirmé · depuis le/u)).toBeDefined();
    expect(within(sheet).getByText(/^Chatteur, chez Léa$/u)).toBeDefined();
    expect(within(sheet).getByText('Lues par toi et les managers, jamais par Théo.')).toBeDefined();
    // Where his work is, from his record (EQ-11).
    const work = within(sheet).getByRole('navigation', { name: 'Le travail de Théo' });
    expect(
      within(work)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Ses shifts', `/equipe/planning?membre=${THEO.id}`],
      ['Ses rapports', `/equipe/rapports?membre=${THEO.id}`],
      ['Son relevé', `/paie/quinzaine?membre=${THEO.id}`],
      ['Son dossier', `/equipe/membres/${THEO.id}/dossier`],
    ]);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Équipe' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Théo' })).toBeNull();
    });
  });

  it('shows the owner where his phone took a member’s hours, a page at a time (recette CHT-01)', async () => {
    const change = (n: number, from: string, to: string, at: string) => ({ id: id(70 + n), from, to, at });
    serve({
      zones: [
        {
          changes: [change(1, 'Africa/Porto-Novo', 'Europe/Paris', '2026-11-16T16:02:00.000Z')],
          nextBefore: id(71),
        },
        {
          changes: [change(2, 'Europe/Paris', 'Africa/Porto-Novo', '2026-11-01T09:30:00.000Z')],
          nextBefore: null,
        },
      ],
    });
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    const sheet = await screen.findByRole('region', { name: 'Théo' });
    const block = await within(sheet).findByRole('region', { name: 'Fuseau du téléphone' });
    expect(within(block).getByText(/Sa paie reste à l’heure de l’agence/u)).toBeDefined();
    const rows = () =>
      within(block)
        .getAllByRole('listitem')
        .map((row) => row.textContent);
    expect(rows()).toEqual([expect.stringMatching(/^Porto-Novoà Paris16 nov\. à \d{1,2}\u00a0h\u00a002$/u)]);
    fireEvent.click(within(block).getByRole('button', { name: 'Changements plus anciens' }));
    await waitFor(() => {
      expect(rows()).toHaveLength(2);
    });
    expect(rows()[1]).toMatch(/^Parisà Porto-Novo1er nov\. à \d{1,2}\u00a0h\u00a030$/u);
    expect(within(block).queryByRole('button', { name: 'Changements plus anciens' })).toBeNull();
  });

  it('shows no zone block while the phone never moved it, nor to a manager', async () => {
    serve({ zones: [{ changes: [], nextBefore: null }] });
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    const sheet = await screen.findByRole('region', { name: 'Théo' });
    await within(sheet).findByText('Lues par toi et les managers, jamais par Théo.');
    expect(within(sheet).queryByRole('region', { name: 'Fuseau du téléphone' })).toBeNull();
  });

  it('says in words that a member has no rate yet, never with a dash drawn as a figure', async () => {
    serve();
    renderPage(`/equipe/membres?membre=${BASILE.id}`);
    const sheet = await screen.findByRole('region', { name: 'Basile' });
    const figure = within(sheet).getByText('Commission').parentElement;
    if (figure === null) throw new Error('no figure');
    const value = within(figure).getByText('Pas encore de taux');
    expect(value.className).toContain('tm-figure__value--none');
    expect(figure.textContent).not.toContain('—');
  });

  it('gives the owner his « Mise en route », ticked by the server, gone once all is done', async () => {
    const step = (key: string, state: string) => ({ key, state, note: null });
    serve({
      setups: [
        {
          memberId: THEO.id,
          teamRole: 'chatter',
          steps: [
            step('invitation', 'waiting'),
            step('second_factor', 'done'),
            step('extension', 'todo'),
            step('platform_account', 'done'),
            step('creators', 'done'),
            step('first_shift', 'todo'),
          ],
        },
        {
          memberId: INES.id,
          teamRole: 'manager',
          steps: [step('invitation', 'done'), step('second_factor', 'done'), step('creators', 'done')],
        },
      ],
    });
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    const card = await screen.findByRole('region', { name: 'Mise en route du membre' });
    expect(within(card).getByText('3 sur 6')).toBeDefined();
    expect(within(card).getByText('Son extension')).toBeDefined();
    expect(within(card).getByRole('link', { name: 'Le guide : Son extension' }).getAttribute('href')).toBe(
      '/aide/extension',
    );
    fireEvent.click(within(card).getByRole('button', { name: 'Tout voir' }));
    expect(within(card).getByRole('link', { name: 'Régler : Son premier shift' }).getAttribute('href')).toBe(
      '/equipe/planning',
    );
    // His invitation waits on him: nothing for the agency to set, its line only says so.
    expect(
      within(card).getByText('Son lien n’est pas encore ouvert : il se gère plus bas, avec son accès.'),
    ).toBeDefined();
    cleanup();

    renderPage(`/equipe/membres?membre=${INES.id}`);
    await screen.findByRole('region', { name: 'Inès' });
    expect(screen.queryByRole('region', { name: 'Mise en route du membre' })).toBeNull();
  });

  it('gives an active manager a chatter’s « Mise en route », never a manager’s', async () => {
    const step = (key: string, state: string) => ({ key, state, note: null });
    serve({
      setups: [
        {
          memberId: THEO.id,
          teamRole: 'chatter',
          steps: [step('invitation', 'done'), step('second_factor', 'todo'), step('creators', 'done')],
        },
      ],
    });
    renderPage(`/equipe/membres?membre=${THEO.id}`, false);
    const card = await screen.findByRole('region', { name: 'Mise en route du membre' });
    expect(within(card).getByText('2 sur 3')).toBeDefined();
    cleanup();

    renderPage(`/equipe/membres?membre=${INES.id}`, false);
    await screen.findByRole('region', { name: 'Inès' });
    expect(screen.queryByRole('region', { name: 'Mise en route du membre' })).toBeNull();
  });

  it('adds an internal note', async () => {
    const posted = serve({
      post: () => ({
        status: 201,
        body: { id: id(90), body: 'À suivre', authorName: 'Nora', createdAt: '2026-10-27T10:00:00.000Z' },
      }),
    });
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    fireEvent.change(await screen.findByLabelText('Nouvelle note'), { target: { value: '  À suivre  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la note' }));
    await waitFor(() => {
      expect(posted).toEqual([{ path: `/v1/team/members/${THEO.id}/notes`, body: { body: 'À suivre' } }]);
    });
  });

  it('tells a manager whose access changed, not that the server is down', async () => {
    serve({ post: () => ({ status: 403, body: apiError('role_forbidden') }) });
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    fireEvent.change(await screen.findByLabelText('Nouvelle note'), { target: { value: 'À suivre' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la note' }));
    expect(await screen.findByText('Ton accès à l’équipe a changé. Recharge la page.')).toBeTruthy();
  });

  it('lets a manager read the team, never add a member nor make a link', async () => {
    serve();
    renderPage(`/equipe/membres?membre=${THEO.id}`, false);
    await screen.findByRole('region', { name: 'Théo' });
    expect(screen.queryByRole('button', { name: 'Ajouter un membre' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lien de nouveau mot de passe' })).toBeNull();
    // A member's file is the owner's to read and check.
    expect(screen.queryByRole('link', { name: 'Son dossier' })).toBeNull();
    // Nothing promises him a gesture he does not have.
    expect(screen.getByText(/le propriétaire peut lui créer un lien/u)).toBeDefined();
  });

  it('shows a share of the team’s net on a manager only, never one a former manager kept', async () => {
    const share = { rateBps: 1500, teamShareBps: 300, presetId: null, effectiveFrom: '2026-09-01' };
    const demoted = member(15, { displayName: 'Maël', firstName: 'Maël', commission: share });
    const manager = member(16, {
      displayName: 'Rose',
      firstName: 'Rose',
      teamRole: 'manager',
      commission: share,
    });
    serve({ members: { status: 200, body: { members: [demoted, manager] } } });
    renderPage(`/equipe/membres?membre=${demoted.id}`);
    await screen.findByRole('region', { name: 'Maël' });
    expect(screen.queryByText('Part de l’équipe')).toBeNull();
    cleanup();
    serve({ members: { status: 200, body: { members: [demoted, manager] } } });
    renderPage(`/equipe/membres?membre=${manager.id}`);
    await screen.findByRole('region', { name: 'Rose' });
    expect(screen.getByText('Part de l’équipe')).toBeDefined();
  });

  it('offers the first member to an empty team, and says when the server does not answer', async () => {
    serve({ members: { status: 200, body: { members: [] } } });
    renderPage();
    expect(await screen.findByText('Ajoute ton premier chatteur ou manager.')).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Ajouter un membre' })).toHaveLength(1);
    cleanup();
    serve({ members: { status: 503 } });
    renderPage();
    expect(
      await screen.findByText('Le serveur ne répond pas', undefined, {
        timeout: 4000,
      }),
    ).toBeDefined();
    // No « Ajouter un membre » above a team that could not be read (EQ-22).
    expect(screen.queryByRole('button', { name: 'Ajouter un membre' })).toBeNull();
  });
});

describe('adding a member', () => {
  const fill = (label: string, value: string): void => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  };
  const open = async (): Promise<void> => {
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un membre' }));
    await screen.findByRole('dialog', { name: 'Nouveau membre' });
  };
  const who = (): void => {
    fill('Prénom', 'Kofi');
    fill('Nom', 'Agbo');
    fill('E-mail', 'kofi@example.test');
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
  };
  const KOFI = member(20, { displayName: 'Kofi', firstName: 'Kofi', invitationPending: true });

  it('stops a step on what is missing, in words', async () => {
    serve();
    renderPage();
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(screen.getByText('Indique son prénom.')).toBeDefined();
    expect(screen.getByText('Une adresse e-mail complète.')).toBeDefined();
    expect(screen.getByLabelText('Prénom').getAttribute('aria-invalid')).toBe('true');
  });

  it('comes with no country and asks for one (Charles, 27/11: a chatter may live anywhere)', async () => {
    serve();
    renderPage();
    await open();
    who();
    const country = await screen.findByRole('combobox', { name: 'Pays' });
    expect(country.textContent).toContain('Choisir son pays');
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(await screen.findByText('Choisis son pays.')).toBeDefined();
  });

  it('goes through the three steps, creates the member, then hands over his link', async () => {
    const posted = serve({
      post: (path) =>
        path === '/v1/team/members'
          ? { status: 201, body: KOFI }
          : {
              status: 201,
              body: {
                url: 'https://impera.example.test/bienvenue#t=lien-invente-0001',
                expiresAt: '2026-10-30T12:00:00.000Z',
              },
            },
    });
    const router = renderPage();
    await open();
    who();
    // The team name followed the first name; the zone follows the country.
    chooseValue(await screen.findByRole('combobox', { name: 'Pays' }), 'MG');
    // The zone named by its city, never its IANA name (EQ-08).
    expect(screen.getByText(/là-bas en ce moment · Antananarivo/u)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Confirmé/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Léa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter Kofi' }));

    expect(await screen.findByRole('heading', { name: 'Kofi est dans l’équipe' })).toBeDefined();
    expect(screen.getByLabelText<HTMLInputElement>('Son lien').value).toBe(
      'https://impera.example.test/bienvenue#t=lien-invente-0001',
    );
    expect(posted[0]).toMatchObject({
      path: '/v1/team/members',
      body: {
        email: 'kofi@example.test',
        firstName: 'Kofi',
        displayName: 'Kofi',
        teamRole: 'chatter',
        country: 'MG',
        timeZone: 'Indian/Antananarivo',
        commission: { presetId: PRESET },
        creatorIds: [LEA.id],
        teamShareBps: null,
      },
    });
    expect(posted[1]).toEqual({
      path: `/v1/team/members/${KOFI.id}/invitation-link`,
      body: { purpose: 'invitation' },
    });

    // The gesture expected next comes first: the welcome and the link copied together (EQ-12).
    const copy = screen.getByRole('button', { name: 'Copier le message' });
    expect(document.activeElement).toBe(copy);
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    fireEvent.click(copy);
    expect(await screen.findByRole('button', { name: 'Message copié' })).toBeDefined();
    expect(writeText).toHaveBeenCalledWith(
      expect.stringMatching(/^Bienvenue dans l’équipe, Kofi ! Choisis ton mot de passe ici : http/u),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Voir sa fiche' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ membre: KOFI.id });
    });
  });

  it('asks for the password of the link with the common prompt, « Voir sa fiche » set aside meanwhile (GES-13)', async () => {
    serve({
      post: (path) =>
        path === '/v1/team/members'
          ? { status: 201, body: KOFI }
          : { status: 403, body: apiError('reauthentication_forbidden') },
    });
    renderPage();
    await open();
    who();
    chooseValue(await screen.findByRole('combobox', { name: 'Pays' }), 'BJ');
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Confirmé/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter Kofi' }));
    expect(await screen.findByRole('heading', { name: 'Kofi est dans l’équipe' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Créer son lien' }));
    expect(
      await screen.findByText('Pour créer un lien d’accès, confirme ton mot de passe et ton code.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Voir sa fiche' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(await screen.findByRole('button', { name: 'Voir sa fiche' })).toBeDefined();
  });

  it('sends a rate typed by hand under « Autre »', async () => {
    const posted = serve({ post: () => ({ status: 500 }) });
    renderPage();
    await open();
    who();
    chooseValue(await screen.findByRole('combobox', { name: 'Pays' }), 'BJ');
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Autre/u }));
    fill('Taux à la main, en %', '12,5');
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter Kofi' }));
    expect(await screen.findByText(/Personne n’a été ajouté/u)).toBeDefined();
    expect(posted[0]?.body).toMatchObject({ commission: { rateBps: 1250 } });
  });

  it('takes the owner back to the e-mail when an account already has it', async () => {
    serve({ post: () => ({ status: 409, body: apiError('member_conflict') }) });
    renderPage();
    await open();
    who();
    chooseValue(await screen.findByRole('combobox', { name: 'Pays' }), 'BJ');
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Confirmé/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter Kofi' }));
    expect(await screen.findByText('Un compte utilise déjà cet e-mail.')).toBeDefined();
    expect(screen.getByLabelText('E-mail').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('changing a member once added (EQ-10)', () => {
  const sheet = async (): Promise<HTMLElement> => {
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    return screen.findByRole('region', { name: 'Théo' });
  };

  it('changes the team name and the creators, sending only what changed', async () => {
    const posted = serve({ post: () => ({ status: 200, body: { ...THEO, displayName: 'Théo M.' } }) });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Modifier' }));
    const panel = await screen.findByRole('dialog', { name: 'Modifier Théo' });
    const save = within(panel).getByRole('button', { name: 'Enregistrer' });
    expect(save.hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(panel).getByLabelText('Nom dans l’équipe'), { target: { value: 'Théo M.' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Léa', pressed: true }));
    fireEvent.click(save);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(posted).toEqual([
      { path: `/v1/team/members/${THEO.id}`, body: { displayName: 'Théo M.', creatorIds: [] } },
    ]);
  });

  it('says the shifts left on a creator taken off his list before saving, and takes her off all the same (recette EQU-01)', async () => {
    const at = (hours: number): string => new Date(Date.now() + hours * 3_600_000).toISOString();
    const shift = (n: number, from: number, memberId: string = THEO.id): unknown => ({
      id: id(60 + n),
      creatorId: LEA.id,
      platformAccountId: id(50),
      memberId,
      startsAt: at(from),
      endsAt: at(from + 6),
      templateId: null,
      stoppedAt: null,
      checkedInAt: null,
    });
    // One under way, one tomorrow, one gone by and Basile's: two left on his name.
    const posted = serve({
      shifts: [shift(1, -2), shift(2, 24), shift(3, -30), shift(4, 48, BASILE.id)],
      post: () => ({ status: 200, body: { ...THEO, creatorIds: [] } }),
    });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Modifier' }));
    const panel = await screen.findByRole('dialog', { name: 'Modifier Théo' });
    expect(within(panel).queryByText(/restent à son nom/u)).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: 'Léa', pressed: true }));
    const left = await within(panel).findByRole('status');
    expect(left.textContent).toContain(
      '1 shift en cours et 1 à venir sur Léa restent à son nom. Sans Léa dans ses créatrices, personne ne les tiendra et le planning les montre à pourvoir : donne-les à un autre membre ou annule-les.',
    );
    expect(within(left).getByRole('link', { name: 'Voir ses shifts' }).getAttribute('href')).toBe(
      `/equipe/planning?membre=${THEO.id}`,
    );
    // Léa back on his list: nothing to say.
    fireEvent.click(within(panel).getByRole('button', { name: 'Léa', pressed: false }));
    expect(within(panel).queryByRole('status')).toBeNull();
    // Taken off again and saved: the access goes at once, the shifts are the planning's to give.
    fireEvent.click(within(panel).getByRole('button', { name: 'Léa', pressed: true }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(posted).toEqual([{ path: `/v1/team/members/${THEO.id}`, body: { creatorIds: [] } }]);
  });

  it('asks for the password and the code before a change of a member, then sends the same change again (EQ-15)', async () => {
    let fresh = false;
    const posted = serve({
      post: () =>
        fresh
          ? { status: 200, body: { ...THEO, displayName: 'Théo M.' } }
          : { status: 403, body: apiError('reauthentication_forbidden') },
    });
    confirmIdentity.mockImplementation(() => {
      fresh = true;
      return Promise.resolve('ok');
    });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Modifier' }));
    const panel = await screen.findByRole('dialog', { name: 'Modifier Théo' });
    fireEvent.change(within(panel).getByLabelText('Nom dans l’équipe'), { target: { value: 'Théo M.' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Enregistrer' }));
    // Never « le serveur ne répond pas »: the password and the code, in place of the fields.
    expect(
      await within(panel).findByText('Ce geste touche à un membre : confirme ton mot de passe et ton code.'),
    ).toBeDefined();
    expect(within(panel).queryByRole('alert')).toBeNull();
    fireEvent.change(within(panel).getByLabelText('Mot de passe'), {
      target: { value: 'mot-de-passe-invente' },
    });
    fireEvent.change(within(panel).getByLabelText('Code à 6 chiffres ou de secours'), {
      target: { value: '123456' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(posted).toEqual([
      { path: `/v1/team/members/${THEO.id}`, body: { displayName: 'Théo M.' } },
      { path: `/v1/team/members/${THEO.id}`, body: { displayName: 'Théo M.' } },
    ]);
  });

  it('keeps the fields of a change given up at the password, nothing sent again (EQ-15)', async () => {
    const posted = serve({ post: () => ({ status: 403, body: apiError('reauthentication_forbidden') }) });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Modifier' }));
    const panel = await screen.findByRole('dialog', { name: 'Modifier Théo' });
    fireEvent.change(within(panel).getByLabelText('Nom dans l’équipe'), { target: { value: 'Théo M.' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Enregistrer' }));
    await within(panel).findByLabelText('Mot de passe');
    fireEvent.click(within(panel).getByRole('button', { name: 'Annuler' }));
    expect(await within(panel).findByLabelText('Nom dans l’équipe')).toHaveProperty('value', 'Théo M.');
    expect(posted).toHaveLength(1);
  });

  it('picks the planning colour among the palette’s twelve shades, keeping one saved before it until another is chosen', async () => {
    const posted = serve({ post: () => ({ status: 200, body: { ...THEO, color: '#0a6fa3' } }) });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Modifier' }));
    const panel = await screen.findByRole('dialog', { name: 'Modifier Théo' });
    const group = within(panel).getByRole('group', { name: 'Couleur du planning' });
    const shades = within(group).getAllByRole('radio');
    expect(shades).toHaveLength(12);
    expect(shades.some((shade) => isChecked(shade))).toBe(false);
    expect(within(group).getByText('Aucune pour l’instant.')).toBeDefined();
    fireEvent.click(within(group).getByRole('radio', { name: 'Acier' }));
    expect(isChecked(within(group).getByRole('radio', { name: 'Acier' }))).toBe(true);
    expect(within(group).getByText('Acier')).toBeDefined();
    fireEvent.click(within(panel).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(posted).toEqual([{ path: `/v1/team/members/${THEO.id}`, body: { color: '#0a6fa3' } }]);
  });

  it('keeps a colour saved before the palette, first and chosen, sending nothing while it stays', async () => {
    serve({
      members: {
        status: 200,
        body: { members: TEAM.map((one) => (one.id === THEO.id ? { ...one, color: '#c2410c' } : one)) },
      },
    });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Modifier' }));
    const panel = await screen.findByRole('dialog', { name: 'Modifier Théo' });
    const group = within(panel).getByRole('group', { name: 'Couleur du planning' });
    const shades = within(group).getAllByRole('radio');
    expect(shades).toHaveLength(13);
    expect(shades[0]?.getAttribute('aria-label')).toBe('Couleur actuelle');
    expect(isChecked(shades[0])).toBe(true);
    expect(within(group).getByText(/^Couleur d’avant la palette/u)).toBeDefined();
    expect(within(panel).getByRole('button', { name: 'Enregistrer' }).hasAttribute('disabled')).toBe(true);
  });

  it('gives a new rate from the 1st or the 16th ahead of the agency’s day, chosen by hand, and words a refusal', async () => {
    // 1 November, noon in London: already the 2nd at the agency, so the 1st has gone by and the 16th comes first.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
    const posted = serve({ post: () => ({ status: 409, body: apiError('commission_rate_conflict') }) });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Changer le taux' }));
    const panel = await screen.findByRole('dialog', { name: 'Changer le taux' });
    const save = within(panel).getByRole('button', { name: 'Enregistrer le taux' });
    // Nothing chosen, neither the rate nor its day: a rate never changes by a stray tap.
    expect(save.hasAttribute('disabled')).toBe(true);
    fireEvent.click(within(panel).getByRole('radio', { name: /Confirmé/u }));
    const days = await within(panel).findAllByRole('radio', { name: /\d{4}$/u });
    expect(days.map((day) => day.textContent)).toEqual([
      '16 novembre 2026',
      '1er décembre 2026',
      '16 décembre 2026',
      '1er janvier 2027',
    ]);
    expect(days.some((day) => day.getAttribute('aria-checked') === 'true')).toBe(false);
    expect(save.hasAttribute('disabled')).toBe(true);
    // The greyed button has its reason in words (recette PRO2-04), gone once a day is chosen.
    expect(within(panel).getByText('Choisis la date de départ.')).toBeDefined();
    fireEvent.click(days[0] ?? panel);
    expect(save.hasAttribute('disabled')).toBe(false);
    expect(within(panel).queryByText('Choisis la date de départ.')).toBeNull();
    fireEvent.click(save);
    expect(await within(panel).findByText('Ce membre a déjà un taux à partir de ce jour.')).toBeDefined();
    expect(posted).toEqual([
      {
        path: `/v1/team/members/${THEO.id}/commission`,
        body: { commission: { presetId: PRESET }, teamShareBps: null, effectiveFrom: '2026-11-16' },
      },
    ]);
  });

  it('goes straight to the typed rate when the agency has no preset: no lone « Autre » to pick (GES-24)', async () => {
    serve({ presets: [] });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Changer le taux' }));
    const panel = await screen.findByRole('dialog', { name: 'Changer le taux' });
    expect(within(panel).queryByRole('radiogroup', { name: 'Préréglage de commission' })).toBeNull();
    expect(within(panel).queryByRole('radio', { name: /Autre/u })).toBeNull();
    expect(within(panel).getByLabelText('Nouveau taux, en %')).toBeDefined();
  });

  it('marks a departure only after a confirmation that says what it does', async () => {
    const posted = serve({
      post: () => ({ status: 201, body: departureOf('applied', '2026-11-05T12:00:00.000Z') }),
    });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Changer le statut' }));
    const panel = await screen.findByRole('dialog', { name: 'Statut de Théo' });
    // Title, then the explanation before any choice (EQP-06).
    expect(panel.textContent).toContain('Choisis où en est Théo.');
    // Six statuses: a list under its label, never six chips.
    expect(within(panel).queryByRole('radio')).toBeNull();
    choose(panel, 'Parti');
    // A group inside the dialog, not a second modal; the box reads what it confirms.
    const confirm = within(panel).getByRole('group', { name: 'Confirmer le départ' });
    expect(confirm.textContent).toContain('Ce changement est définitif.');
    expect(
      within(confirm).getByRole('checkbox', { description: /Ce changement est définitif\./u }),
    ).toBeDefined();
    const leave = within(panel).getByRole('button', { name: 'Confirmer le départ' });
    expect(leave.hasAttribute('disabled')).toBe(true);
    fireEvent.click(within(confirm).getByRole('checkbox'));
    fireEvent.click(leave);
    await waitFor(() => {
      expect(posted).toEqual([
        { path: `/v1/team/members/${THEO.id}/departure`, body: { endsAt: null, reason: null } },
      ]);
    });
  });

  it('plans a departure at a day and an hour, with nothing to confirm since nothing changes yet', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-05T12:00:00Z'));
    const posted = serve({
      post: () => ({ status: 201, body: departureOf('scheduled', '2026-11-20T17:00:00.000Z') }),
    });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Changer le statut' }));
    const panel = await screen.findByRole('dialog', { name: 'Statut de Théo' });
    choose(panel, 'Parti');
    fireEvent.click(within(panel).getByRole('radio', { name: 'Plus tard' }));
    expect(within(panel).queryByRole('group', { name: 'Confirmer le départ' })).toBeNull();
    const plan = within(panel).getByRole('button', { name: 'Prévoir le départ' });
    expect(plan.hasAttribute('disabled')).toBe(true);
    for (const [label, typed] of [
      ['Son dernier jour', '20/11'],
      ['Heure du départ', '18:00'],
    ] as const) {
      const field = within(panel).getByLabelText(label);
      fireEvent.change(field, { target: { value: typed } });
      fireEvent.blur(field);
    }
    fireEvent.click(plan);
    await waitFor(() => {
      expect(posted).toHaveLength(1);
    });
    expect(posted[0]?.path).toBe(`/v1/team/members/${THEO.id}/departure`);
    expect(JSON.stringify(posted[0]?.body)).toMatch(/^\{"endsAt":"2026-11-20T[^"]+","reason":null\}$/u);
  });

  it('shows a rate set ahead on the sheet and in the panel, offers the share set last, and says the rate before it is sent', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
    const inForce = { rateBps: 3000, teamShareBps: 300, presetId: null, effectiveFrom: '2026-10-01' };
    const ahead = { rateBps: 4000, teamShareBps: 500, presetId: null, effectiveFrom: '2026-11-16' };
    const rose = member(16, {
      displayName: 'Rose',
      firstName: 'Rose',
      teamRole: 'manager',
      commission: inForce,
    });
    serve({ members: { status: 200, body: { members: [rose] } }, rates: [ahead, inForce] });
    renderPage(`/equipe/membres?membre=${rose.id}`);
    const region = await screen.findByRole('region', { name: 'Rose' });
    expect(await within(region).findByText('40 % à partir du 16 novembre 2026')).toBeDefined();
    fireEvent.click(within(region).getByRole('button', { name: 'Changer le taux' }));
    const panel = await screen.findByRole('dialog', { name: 'Changer le taux' });
    expect(text(panel)).toContain(
      'Aujourd’hui 30 %, depuis le 1er octobre 2026. 40 % prévu à partir du 16 novembre 2026.',
    );
    expect(within(panel).getByLabelText<HTMLInputElement>('Part du net de l’équipe').value).toBe('5');
    expect(within(panel).queryByRole('status')).toBeNull();
    fireEvent.click(within(panel).getByRole('radio', { name: /Autre/u }));
    // Named with its unit, the « % » beside it hidden from a screen reader (recette EQP-15).
    fireEvent.change(within(panel).getByLabelText('Nouveau taux, en %'), { target: { value: '45' } });
    fireEvent.click(within(panel).getByRole('radio', { name: '1er décembre 2026' }));
    // A day that already has a rate is closed and says it.
    const set = within(panel).getByRole('radio', { name: /^16 novembre 2026 · 40\s%\sprévu$/u });
    expect(set.hasAttribute('disabled')).toBe(true);
    expect(text(within(panel).getByRole('status'))).toBe(
      'À partir du 1er décembre 2026 : 45 %, part de l’équipe 5 % (aujourd’hui 30 %). Un taux enregistré ne se modifie plus.',
    );
  });

  it('says what an away status leaves and counts the shifts still on the planning', async () => {
    const shift = (n: number, startsAt: string, memberId: string = THEO.id): unknown => ({
      id: id(60 + n),
      creatorId: LEA.id,
      platformAccountId: id(50),
      memberId,
      startsAt,
      endsAt: new Date(new Date(startsAt).getTime() + 6 * 3_600_000).toISOString(),
      templateId: null,
      stoppedAt: null,
      checkedInAt: null,
    });
    const soon = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString();
    serve({
      shifts: [shift(1, soon(1)), shift(2, soon(2)), shift(3, soon(3), BASILE.id)],
    });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Changer le statut' }));
    const panel = await screen.findByRole('dialog', { name: 'Statut de Théo' });
    choose(panel, 'Suspendu');
    expect(panel.textContent).toContain('Théo garde sa connexion et ne voit plus que ses propres shifts');
    const left = await within(panel).findByText(/2 shifts à venir restent à son nom/u);
    // Nobody holds them: the planning shows them to fill, no longer as filled (EQP-03).
    expect(left.textContent).toContain('personne ne les tiendra, et le planning les montre à pourvoir.');
    expect(within(left).getByRole('link', { name: 'Voir ses shifts' }).getAttribute('href')).toBe(
      `/equipe/planning?membre=${THEO.id}`,
    );
    // Gone, the same count sits in the confirmation, beside what Impera does not do yet.
    choose(panel, 'Parti');
    const confirm = within(panel).getByRole('group', { name: 'Confirmer le départ' });
    expect(await within(confirm).findByText(/2 shifts à venir restent à son nom/u)).toBeDefined();
    expect(confirm.textContent).toContain('À faire à la main : retirer son compte dans Reveal.');
    // Pay settles his last fortnight now (EQ-14 lot 1): a carry-over is no longer left waiting.
    expect(confirm.textContent).toContain(
      'Son relevé final, celui de la quinzaine de son départ, lui verse tout ce qui lui reste dû',
    );
    expect(confirm.textContent).not.toContain('il n’est pas versé');
  });

  it('sends the owner to the planning when his shifts ahead cannot be read', async () => {
    serve({ planningDown: true });
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Changer le statut' }));
    const panel = await screen.findByRole('dialog', { name: 'Statut de Théo' });
    choose(panel, 'Malade');
    const unread = await within(panel).findByText(
      /Ses shifts à venir n’ont pas pu être lus/u,
      {},
      { timeout: 4_000 },
    );
    expect(within(unread).getByRole('link', { name: 'Vérifier au planning' }).getAttribute('href')).toBe(
      `/equipe/planning?membre=${THEO.id}`,
    );
  });

  it('offers nothing to change to a manager', async () => {
    serve();
    renderPage(`/equipe/membres?membre=${THEO.id}`, false);
    const region = await screen.findByRole('region', { name: 'Théo' });
    expect(within(region).queryByRole('button', { name: 'Modifier' })).toBeNull();
    expect(within(region).queryByRole('button', { name: 'Changer le taux' })).toBeNull();
  });
});

describe('a link from the sheet', () => {
  it('asks for the password when the sign-in is old, then makes the link', async () => {
    let calls = 0;
    serve({
      post: () => {
        calls += 1;
        return calls === 1
          ? { status: 403, body: apiError('reauthentication_forbidden') }
          : {
              status: 201,
              body: {
                url: 'https://impera.example.test/nouveau-mot-de-passe#t=lien-invente-0002',
                expiresAt: '2026-10-30T12:00:00.000Z',
              },
            };
      },
    });
    confirmIdentity.mockResolvedValue('ok');
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Lien de nouveau mot de passe' }));
    const password = await screen.findByLabelText('Mot de passe');
    fireEvent.change(password, { target: { value: 'mot-de-passe-invente' } });
    fireEvent.change(screen.getByLabelText('Code à 6 chiffres ou de secours'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(await screen.findByLabelText('Son lien')).toBeDefined();
    expect(confirmIdentity).toHaveBeenCalledWith('mot-de-passe-invente', '123456');
  });

  it('keeps the link on screen when the list, read again, carries its end', async () => {
    const until = new Date(Date.now() + 2 * 86_400_000).toISOString();
    serve({
      post: () => ({
        status: 200,
        body: {
          url: 'https://impera.example.test/nouveau-mot-de-passe#t=lien-invente-0003',
          expiresAt: until,
        },
      }),
      afterPost: {
        status: 200,
        body: { members: [{ ...THEO, invitationExpiresAt: until }, BASILE, JULES, INES] },
      },
    });
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Lien de nouveau mot de passe' }));
    // The list re-read says a link is out; the one just made is still there to send.
    expect(await screen.findByText(/Un lien pour en choisir un nouveau a été créé/u)).toBeDefined();
    expect(screen.getByLabelText('Son lien')).toBeDefined();
  });

  it('calls « Invité » only one still to choose his password, and offers to replace a live link', async () => {
    const until = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const reset = { ...THEO, invitationExpiresAt: until };
    const invited = member(15, {
      displayName: 'Mialy',
      firstName: 'Mialy',
      invitationPending: true,
      invitationExpiresAt: until,
    });
    serve({ members: { status: 200, body: { members: [reset, invited] } } });
    renderPage(`/equipe/membres?membre=${invited.id}`);
    const list = await screen.findByRole('list', { name: 'L’équipe' });
    const invitedOf = (name: string): boolean =>
      within(list)
        .getAllByRole('button')
        .find((row) => row.textContent.includes(name))
        ?.textContent.includes('Invitation envoyée') ?? false;
    expect(invitedOf('Théo')).toBe(false);
    expect(invitedOf('Mialy')).toBe(true);
    expect(screen.getByRole('button', { name: 'Remplacer le lien' })).toBeDefined();
  });

  it('pills only what is not the rule: no « Actif », one « Invité » or « Lien expiré » (EQ-05, EQ-06)', async () => {
    const live = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const dead = new Date(Date.now() - 86_400_000).toISOString();
    const invited = member(15, { displayName: 'Mialy', invitationPending: true, invitationExpiresAt: live });
    const expired = member(16, { displayName: 'Koffi', invitationPending: true, invitationExpiresAt: dead });
    serve({ members: { status: 200, body: { members: [THEO, BASILE, invited, expired] } } });
    renderPage();
    const list = await screen.findByRole('list', { name: 'L’équipe' });
    const side = (name: string): string =>
      within(list)
        .getAllByRole('button')
        .find((row) => row.querySelector('.nv-convo__name')?.textContent === name)
        ?.querySelector('.tm-row__pills')?.textContent ?? '';
    expect(side('Théo')).toBe('');
    // A status that lasts sits on the line of his role, not on one of its own (Design, 23/12).
    expect(side('Basile')).toBe('');
    expect(within(list).getByText('En congé').parentElement?.textContent).toBe('Chatteur · En congé');
    expect(side('Mialy')).toBe('Invitation envoyée');
    expect(side('Koffi')).toBe('Lien expiré');
  });

  it('says a status under the name, without a flag (GES-21)', async () => {
    serve();
    renderPage();
    const list = await screen.findByRole('list', { name: 'L’équipe' });
    const basile = within(list)
      .getAllByRole('button')
      .find((row) => row.querySelector('.nv-convo__name')?.textContent === 'Basile');
    const main = basile?.querySelector('.nv-convo__main');
    // Name, then what he does here and where he stands, on one line.
    expect([...(main?.children ?? [])].map((one) => one.className)).toEqual([
      'nv-convo__name tm-name',
      'nv-convo__preview',
    ]);
    expect(basile?.querySelector('.nv-convo__side')).toBeNull();
    expect(list.textContent).not.toMatch(/\p{Regional_Indicator}/u);
    expect(main?.querySelector('.nv-convo__preview')?.textContent).toBe('Chatteur · En congé');
  });

  it('opens the first member on a wide screen, and leaves the hint once his sheet is closed (GES-21)', async () => {
    serve();
    const router = renderPage();
    const sheet = await screen.findByRole('region', { name: 'Théo' });
    // The address stays the list's: nothing was chosen.
    expect(router.state.location.search).toEqual({});
    expect(
      within(screen.getByRole('list', { name: 'L’équipe' }))
        .getAllByRole('button')
        .find((row) => row.getAttribute('aria-current') === 'true')?.textContent,
    ).toContain('Théo');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Équipe' }));
    await screen.findByText('Aucune fiche ouverte');
    expect(screen.queryByRole('region', { name: 'Théo' })).toBeNull();
  });

  it('opens nothing by itself on a phone, where the sheet takes the list’s place (GES-21)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: !query.includes('900px'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    serve();
    renderPage();
    await screen.findByRole('list', { name: 'L’équipe' });
    expect(screen.getByText('Aucune fiche ouverte')).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Théo' })).toBeNull();
  });

  it('says the member’s city and hour on the line of his details, never an IANA zone (EQ-07, EQ-08)', async () => {
    serve();
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    const sheet = await screen.findByRole('region', { name: 'Théo' });
    expect(within(sheet).getByText(/^Porto-Novo, \d+\sh\s\d{2}$/u)).toBeDefined();
    expect(sheet.textContent).not.toContain('Africa/');
    expect(sheet.textContent).not.toContain('Chez lui');
    expect(within(sheet).getByText('Dans l’équipe depuis')).toBeDefined();
  });

  it('shows a manager his own record without the notes about him', async () => {
    serve();
    renderPage(`/equipe/membres?membre=${INES.id}`, false, INES.userId);
    expect(await screen.findByRole('region', { name: 'Inès' })).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Notes internes' })).toBeNull();
  });

  it('shows a manager a colleague’s record without his rate, his share nor the notes about him', async () => {
    const share = { rateBps: 1500, teamShareBps: 300, presetId: null, effectiveFrom: '2026-09-01' };
    const colleague = member(17, {
      displayName: 'Rose',
      firstName: 'Rose',
      teamRole: 'manager',
      commission: share,
    });
    serve({ members: { status: 200, body: { members: [INES, colleague] } } });
    renderPage(`/equipe/membres?membre=${colleague.id}`, false, INES.userId);
    const sheet = await screen.findByRole('region', { name: 'Rose' });
    expect(within(sheet).queryByText('Commission')).toBeNull();
    // Her rate is never shown. Her local hour under the name may hold « 15 », so the rate is looked for as a rate.
    expect(sheet.textContent).not.toMatch(/\b15(?:[.,]\d+)?\s?%/u);
    expect(within(sheet).queryByText('Part de l’équipe')).toBeNull();
    expect(within(sheet).queryByRole('link', { name: 'Son relevé' })).toBeNull();
    expect(within(sheet).getByRole('link', { name: 'Ses shifts' })).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Notes internes' })).toBeNull();
    // Nor on his line of the list.
    const row = screen.getByRole('button', { name: /Rose/u });
    expect(row.textContent).not.toContain('%');
  });

  it('opens the fold of those who left when the search finds only them', async () => {
    serve();
    renderPage();
    fireEvent.change(await screen.findByLabelText('Chercher un membre'), { target: { value: 'jules' } });
    expect(await screen.findByText(/Aucun membre actuel ne répond à « jules »/u)).toBeDefined();
    expect(screen.getByRole('group').hasAttribute('open')).toBe(true);
  });

  it('says why a member who left gets no link', async () => {
    serve({ post: () => ({ status: 409, body: apiError('member_left_conflict') }) });
    renderPage(`/equipe/membres?membre=${BASILE.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Lien de nouveau mot de passe' }));
    expect(await screen.findByText('Ce membre est parti : sa fiche ne change plus.')).toBeDefined();
  });
});

describe('a member removed from a platform (ADR 0076 § 5)', () => {
  it('says who is still here though removed from Reveal, in amber, on his line and his sheet (ADR 0076 § 5)', async () => {
    serve({
      removals: [
        {
          memberId: THEO.id,
          platform: 'reveal',
          platformChatterId: 'rv-11',
          removedAt: '2026-11-05T12:00:00.000Z',
          absent: true,
        },
        {
          memberId: BASILE.id,
          platform: 'reveal',
          platformChatterId: 'rv-12',
          removedAt: null,
          absent: true,
        },
      ],
    });
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    const sheet = await screen.findByRole('region', { name: 'Théo' });
    const list = screen.getByRole('list', { name: 'L’équipe' });
    const side = (name: string): string =>
      within(list)
        .getAllByRole('button')
        .find((row) => row.querySelector('.nv-convo__name')?.textContent === name)
        ?.querySelector('.tm-row__pills')?.textContent ?? '';
    await waitFor(() => {
      expect(side('Théo')).toBe('Retiré de Reveal');
    });
    // Beside his status, never in its place: the removal turns nothing off here.
    expect(side('Basile')).toBe('Retiré de Reveal');
    expect(text(within(sheet).getByRole('status'))).toBe(
      'Retiré de Reveal le 5 nov., toujours actif chez Impera. Son lien reste, ses ventes passées lui restent ' +
        'attribuées ; son départ se fait par « Changer le statut ».',
    );
  });

  it('tells a manager a removal without a date, never « actif » for one on leave, and no gesture (ADR 0076 § 5)', async () => {
    serve({
      removals: [
        {
          memberId: BASILE.id,
          platform: 'reveal',
          platformChatterId: 'rv-12',
          removedAt: null,
          absent: true,
        },
      ],
    });
    renderPage(`/equipe/membres?membre=${BASILE.id}`, false);
    const sheet = await screen.findByRole('region', { name: 'Basile' });
    expect(text(await within(sheet).findByRole('status'))).toBe(
      'Plus dans l’équipe Reveal, toujours membre chez Impera. Son lien reste, ses ventes passées lui restent attribuées.',
    );
  });

  it('drops a removal once the member has left, and reads the removals again (ADR 0076 § 5)', async () => {
    const left = { ...THEO, status: 'left', creatorIds: [] };
    serve({
      // The list still read before the departure: the screen never says « toujours » of one who left.
      removals: [
        {
          memberId: THEO.id,
          platform: 'reveal',
          platformChatterId: 'rv-11',
          removedAt: '2026-11-05T12:00:00.000Z',
          absent: false,
        },
      ],
      post: () => ({ status: 201, body: departureOf('applied', '2026-11-05T12:00:00.000Z') }),
      afterPost: { status: 200, body: { members: [left, BASILE, JULES, INES] } },
    });
    renderPage(`/equipe/membres?membre=${THEO.id}`);
    const sheet = await screen.findByRole('region', { name: 'Théo' });
    await within(sheet).findByText(/toujours actif chez Impera/u);
    const reads = (): number =>
      vi
        .mocked(fetch)
        .mock.calls.filter(
          ([input]) => typeof input === 'string' && input.includes('/v1/team/platform-removals'),
        ).length;
    const before = reads();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Changer le statut' }));
    const panel = await screen.findByRole('dialog', { name: 'Statut de Théo' });
    choose(panel, 'Parti');
    fireEvent.click(
      within(within(panel).getByRole('group', { name: 'Confirmer le départ' })).getByRole('checkbox'),
    );
    fireEvent.click(within(panel).getByRole('button', { name: 'Confirmer le départ' }));
    await waitFor(() => {
      expect(reads()).toBeGreaterThan(before);
    });
    await waitFor(() => {
      expect(screen.queryByText(/toujours (actif|membre) chez Impera/u)).toBeNull();
    });
    expect(screen.queryByText('Retiré de Reveal')).toBeNull();
  });
});
