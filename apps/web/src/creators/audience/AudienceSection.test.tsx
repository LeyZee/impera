// @vitest-environment jsdom
import { CreatorIdSchema, FanIdSchema, type AgentAudienceView } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AudienceSection } from './AudienceSection';
import { FanEntrustment } from './FanEntrustment';

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  Link: ({ children }: { children: string }) => <span>{children}</span>,
}));

import type { AgentState } from '@/agent/state';

const confirmIdentity = vi.fn<(password: string, code: string) => Promise<string>>();
vi.mock('@/settings/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/settings/services/api')>()),
  confirmIdentity: (password: string, code: string) => confirmIdentity(password, code),
}));

/* Invented lists, fans and amounts (ADR 0010). */
const CREATOR = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c1');
const FIDELES = '0199f2a0-0000-7000-8000-0000000000a1';
const CURIEUX = '0199f2a0-0000-7000-8000-0000000000a2';
const FAN = '0199f2a0-0000-7000-8000-0000000000f1';
const nothing = { soldMinor: { EUR: 0, USD: 0 }, replied: 0 };
const VIEW: AgentAudienceView = {
  readAt: new Date().toISOString(),
  sessionExpired: false,
  readAsked: false,
  unmatched: false,
  everyone: false,
  lists: [
    {
      id: FIDELES,
      name: 'Fidèles',
      kind: 'automatic',
      fans: 12,
      entrusted: true,
      soldMinor: { EUR: 12_300, USD: 0 },
      replied: 7,
    },
    { id: CURIEUX, name: 'Curieux', kind: 'manual', fans: 80, entrusted: false, ...nothing },
  ],
  noList: { fans: 5, entrusted: false, ...nothing },
  goneLists: [],
  held: 12,
  total: 97,
  waiting: null,
  excluded: [],
  stopAfter: null,
};
const REAUTH = {
  error: { code: 'reauthentication_forbidden', message: 'non', details: {}, requestId: 'r' },
};

let view: AgentAudienceView;
let preview: { held: number; total: number; in: number; out: number };
let asksAgain: boolean;
let writes: { path: string; body: unknown }[];

beforeEach(() => {
  view = VIEW;
  preview = { held: 92, total: 97, in: 80, out: 0 };
  asksAgain = false;
  writes = [];
  confirmIdentity.mockReset();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true })),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));
      const path = url.split('/agent-audience')[1];
      if (path === undefined) return json({ passkeys: [] });
      if (path === '/preview') return json(preview);
      if (init?.method === 'PUT' || init?.method === 'POST') {
        const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
        writes.push({ path, body });
        if (asksAgain) return json(REAUTH, 403);
      }
      return json(view);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(agent: AgentState | null = null) {
  const onDirty = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AudienceSection
        creatorId={CREATOR}
        creatorName="Anna"
        timezone="Europe/Paris"
        agent={agent}
        onDirty={onDirty}
      />
    </QueryClientProvider>,
  );
  return onDirty;
}
const group = (name: string) => screen.findByRole('switch', { name: `Lyah parle à la liste ${name}` });
const save = () =>
  within(screen.getByRole('region', { name: 'Ses fans' })).getByRole('button', { name: 'Enregistrer' });
const ready = () =>
  waitFor(() => {
    expect(save()).toHaveProperty('disabled', false);
  });

describe('Lyah › Avec qui elle parle (ADR 0209)', () => {
  it('says how many fans she has, what each list holds and what she sold there', async () => {
    show();
    expect(await screen.findByText('Lyah s’occupe de 12 fans')).toBeDefined();
    expect(screen.getByText('Les 85 autres restent aux chatteurs')).toBeDefined();
    expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('12');
    expect(screen.getByRole('meter').getAttribute('aria-valuemax')).toBe('97');
    expect(screen.getAllByText(/^0\s€$/u)).toHaveLength(2);
    expect(screen.getByText('12 fans, automatique')).toBeDefined();
    expect(screen.getByText('80 fans, à la main')).toBeDefined();
    expect(screen.getByText(/^123\s€$/u)).toBeDefined();
    expect(save()).toHaveProperty('disabled', true);
  });

  it('counts a list as it is ticked, and asks before it saves', async () => {
    const onDirty = show();
    fireEvent.click(await group('Curieux'));
    expect(await screen.findByText('Lyah s’occupera de 92 fans')).toBeDefined();
    expect(onDirty).toHaveBeenLastCalledWith(true);
    await ready();
    fireEvent.click(save());
    const dialog = screen.getByRole('dialog', { name: 'Combien de fans confier à Lyah ?' });
    expect(dialog.textContent).toContain(
      'Lyah accompagne déjà 12 fans. Tu peux lui en confier jusqu’à 80 de plus.',
    );
    expect(screen.queryByRole('button', { name: 'Confier 80 fans' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Les 80 fans' }));
    expect(dialog.textContent).toContain('80 fans de plus pour Lyah');
    expect(dialog.textContent).toContain('92 fans au total');
    expect(writes).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confier 80 fans' }));
    await screen.findByText('Enregistré.');
    expect(writes).toEqual([
      { path: '', body: { everyone: false, noList: false, listIds: [FIDELES, CURIEUX], startWith: null } },
    ]);
  });

  it('starts with a few when many come in, never more than come in', async () => {
    show();
    fireEvent.click(await group('Curieux'));
    await ready();
    fireEvent.click(save());
    fireEvent.click(screen.getByRole('button', { name: 'Choisir un nombre' }));
    const input = screen.getByLabelText('Nouveaux fans sur 80');
    for (const value of ['1,5', '1.5', '-5', '−5', '0', '81', '500', '1e2', '123456789']) {
      fireEvent.change(input, { target: { value } });
      expect(input).toHaveProperty('value', value);
      expect(screen.getByRole('alert').textContent).toContain('de 1 à 80');
      expect(screen.getByRole('button', { name: 'Confier' })).toHaveProperty('disabled', true);
      fireEvent.submit(input);
      expect(writes).toEqual([]);
    }
    fireEvent.change(input, { target: { value: '5' } });
    expect(screen.getByRole('dialog', { name: 'Combien de fans ?' })).toBeDefined();
    for (const [label, number] of [
      ['Déjà confiés à Lyah', '12'],
      ['Nouveaux', '+5'],
      ['Total pour Lyah', '17'],
      ['Aux chatteurs dans ce groupe', '75'],
    ] as const) {
      expect(screen.getByText(label).nextElementSibling?.textContent).toBe(number);
    }
    fireEvent.change(input, { target: { value: '81' } });
    expect(screen.queryByText('Total pour Lyah')).toBeNull();
    fireEvent.change(input, { target: { value: '80' } });
    expect(screen.getByText('Aux chatteurs dans ce groupe').nextElementSibling?.textContent).toBe('0');
    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confier 5 fans' }));
    await waitFor(() => {
      expect(writes[0]?.body).toMatchObject({ startWith: 5 });
    });
  });

  it('keeps outgoing fans visible when only a few come in', async () => {
    preview = { held: 80, total: 97, in: 80, out: 12 };
    show();
    fireEvent.click(await group('Curieux'));
    fireEvent.click(await group('Fidèles'));
    await ready();
    fireEvent.click(save());
    fireEvent.click(screen.getByRole('button', { name: 'Choisir un nombre' }));
    fireEvent.change(screen.getByLabelText('Nouveaux fans sur 80'), { target: { value: '5' } });
    expect(screen.getByRole('dialog').textContent).toContain('12 fans reviennent aux chatteurs');
    expect(screen.getByText('Total pour Lyah').nextElementSibling?.textContent).toBe('5');
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.queryByRole('button', { name: 'Confier 5 fans' })).toBeNull();
    expect(writes).toEqual([]);
  });

  it.each([
    [true, 'not_started', 'Aux chatteurs', 'Pas encore'],
    [false, 'list_unticked', 'Aux chatteurs', 'n’est pas cochée'],
    [true, 'list', 'Confié à Lyah', 'Fidèles'],
  ] as const)(
    'shows the confirmed assignment atFoot=%s after lifting an exclusion (%s)',
    async (atFoot, why, title, reason) => {
      let excluded = true;
      vi.stubGlobal(
        'fetch',
        vi.fn((_url: string, init?: RequestInit) => {
          if (init?.method === 'PUT') {
            expect(init.body).toBe(JSON.stringify({ excluded: false }));
            excluded = false;
          }
          return Promise.resolve(
            Response.json(
              excluded
                ? { entrusted: false, why: 'excluded', listName: null }
                : { entrusted: why === 'list', why, listName: why === 'not_started' ? null : 'Fidèles' },
            ),
          );
        }),
      );
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <FanEntrustment creatorId={CREATOR} fanId={FAN} atFoot={atFoot} />
        </QueryClientProvider>,
      );
      expect(await screen.findByText('Lyah ne répond pas à ce fan')).toBeDefined();
      expect(screen.queryByText('Confié à Lyah')).toBeNull();
      expect(screen.getByText(/Il figure dans « Jamais avec eux »/u)).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Lever l’exclusion' }));
      expect(await screen.findByText(title)).toBeDefined();
      expect(screen.getByText((text) => text.includes(reason))).toBeDefined();
    },
  );

  it('says who goes back when a list is unticked, and offers no small start', async () => {
    preview = { held: 0, total: 97, in: 0, out: 12 };
    show();
    fireEvent.click(await group('Fidèles'));
    await ready();
    fireEvent.click(save());
    const dialog = screen.getByRole('dialog', { name: 'Rendre ces fans aux chatteurs ?' });
    expect(dialog.textContent).toContain('12 fans reviennent aux chatteurs');
    expect(screen.queryByRole('button', { name: 'Choisir un nombre' })).toBeNull();
  });

  it('asks for the password and the code when the server wants them, then saves the same', async () => {
    asksAgain = true;
    confirmIdentity.mockImplementation(() => {
      asksAgain = false;
      return Promise.resolve('ok');
    });
    show();
    fireEvent.click(await group('Curieux'));
    await ready();
    fireEvent.click(save());
    fireEvent.click(screen.getByRole('button', { name: 'Les 80 fans' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confier 80 fans' }));
    fireEvent.change(await screen.findByLabelText('Mot de passe'), { target: { value: 'inventé' } });
    fireEvent.change(screen.getByLabelText('Code à 6 chiffres ou de secours'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => {
      expect(writes).toHaveLength(2);
    });
    expect(writes[1]).toEqual(writes[0]);
  });

  it('entrusts the rest of a small start', async () => {
    view = { ...VIEW, held: 4, waiting: 8 };
    preview = { held: 12, total: 97, in: 8, out: 0 };
    show();
    expect(await screen.findByText('Lyah s’occupe de 4 fans sur 12')).toBeDefined();
    const rest = screen.getByRole('button', { name: 'Confier le reste' });
    await waitFor(() => {
      expect(rest).toHaveProperty('disabled', false);
    });
    fireEvent.click(rest);
    const dialog = screen.getByRole('dialog', { name: 'Confier les 8 autres ?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confier le reste' }));
    await waitFor(() => {
      expect(writes[0]?.body).toMatchObject({ listIds: [FIDELES], startWith: null });
    });
  });

  it('asks for a read when her lists were never read, everyone still at hand', async () => {
    view = { ...VIEW, readAt: null, lists: [], held: 0, total: 0 };
    show();
    expect(await screen.findByText('Choisis les fans de Lyah')).toBeDefined();
    const read = screen.getByRole('button', { name: 'Lire mes listes Reveal' });
    fireEvent.click(read);
    expect(read).toHaveProperty('disabled', true);
    fireEvent.click(read);
    await waitFor(() => {
      expect(writes).toEqual([{ path: '/read', body: null }]);
    });
    expect(screen.getByRole('radio', { name: 'Tout le monde' })).toBeDefined();
  });

  it('keeps the first read neutral and prevents another request while pending', async () => {
    view = { ...VIEW, readAt: null, lists: [], held: 0, readAsked: true };
    show();
    expect(await screen.findByText(/Lecture demandée/u)).toBeDefined();
    expect(screen.queryByText(/s’occupe de personne/u)).toBeNull();
    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lire mes listes Reveal' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Tout le monde' }));
    await ready();
    expect(screen.getByText('Futurs abonnés compris.')).toBeDefined();
    expect(writes).toEqual([]);
  });

  it('says her lists were read and hold none of her fans, the ones before kept or not', async () => {
    view = { ...VIEW, readAt: null, unmatched: true, held: 0 };
    show();
    expect(await screen.findByText(/ne reconnaît aucun de tes fans dans tes listes Reveal/)).toBeDefined();
    expect(screen.queryByRole('switch', { name: /Dans aucune liste/ })).toBeNull();
    cleanup();
    view = { ...VIEW, unmatched: true };
    show();
    expect(await screen.findByText(/Impera garde tes listes d’avant/)).toBeDefined();
    expect(await group('Dans aucune liste')).toBeDefined();
  });

  it('says a list gone from the platform and a read that is old', async () => {
    view = {
      ...VIEW,
      readAt: '2026-01-02T10:00:00.000Z',
      goneLists: [{ id: FAN, name: 'Été', fans: 14 }],
    };
    show();
    expect(await screen.findByText(/« Été » n’existe plus dans Reveal/u)).toBeDefined();
    expect(screen.getByText(/Tes listes datent un peu/u)).toBeDefined();
  });

  it('says her fans are back with the chatters while she is cut', async () => {
    show({ kind: 'off', label: 'Lyah coupée', detail: null, tone: 'warn' });
    expect(await screen.findByText('12 fans reviennent aux chatteurs')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Couper maintenant' })).toBeNull();
  });

  it('keeps when she stops by herself: never until a number is set', async () => {
    show();
    expect(await screen.findByText('Jamais d’elle-même')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Fans avant de tout couper : plus' }));
    const card = screen.getByRole('region', { name: 'Quand elle s’arrête' });
    fireEvent.click(within(card).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(writes).toEqual([{ path: '/stop', body: { stopAfter: 1 } }]);
    });
  });

  it('gives back a fan of « Jamais avec eux » in one gesture', async () => {
    view = {
      ...VIEW,
      excluded: [
        { fanId: FanIdSchema.parse(FAN), displayName: 'fan_08', excludedAt: '2026-12-12T10:00:00.000Z' },
      ],
    };
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Lever l’exclusion de fan_08' }));
    await waitFor(() => {
      expect(writes).toEqual([{ path: `/fans/${FAN}`, body: { excluded: false } }]);
    });
  });
});
