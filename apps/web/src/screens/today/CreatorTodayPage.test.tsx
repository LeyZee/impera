// @vitest-environment jsdom
import { DROP_CATEGORY_LABELS } from '@impera/contracts';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CreatorTodayPage } from './CreatorTodayPage';

import { morningOf } from '@/her-morning/fixtures';
import { agendaOf } from '@/screens/agenda/fixtures';
import { keepSnapshot, rangeKey } from '@/screens/agenda/offline';
import { requestOf } from '@/screens/content/fixtures';

vi.mock('@/scheduling/time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/scheduling/time')>()),
  readerZone: () => 'Europe/Paris',
}));

/* Invented members and account (ADR 0010). Paris is UTC+1 after 25/10: 12:00Z is 13 h. */
const shift = (displayName: string, startsAt: string, endsAt: string) => ({
  displayName,
  handle: 'nora',
  startsAt,
  endsAt,
});

/** Text as the screen writes it, a number and its unit held together (« 5 h »); the queries by text read it with spaces. */
const nb = (text: string): string =>
  text.replace(/(\d) (h|min)/gu, '$1\u00a0$2').replace(/h (\d)/gu, 'h\u00a0$1');

function serve(body: unknown, status = 200, agenda: unknown = null, content: object | null = null): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url === '/v1/creator-space/on-duty'
          ? new Response(JSON.stringify(body), { status })
          : url.startsWith('/v1/creator-space/agenda?') && agenda !== null
            ? new Response(JSON.stringify(agenda), { status: 200 })
            : url === '/v1/creator-space/content' && content !== null
              ? Response.json({ redone: [], ...content })
              : new Response('null', { status: 404 }),
      ),
    ),
  );
}

function show(): void {
  const root = createRootRoute({ component: Outlet });
  const page = createRoute({ getParentRoute: () => root, path: '/', component: CreatorTodayPage });
  const agenda = createRoute({ getParentRoute: () => root, path: '/semaine', component: () => null });
  const content = createRoute({ getParentRoute: () => root, path: '/contenu', component: () => null });
  const router = createRouter({
    routeTree: root.addChildren([page, agenda, content]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

/** « Pour toi » as she reads it, its fold open: the first in large, then its lines; what, and when. */
const todo = (): (readonly (string | null)[])[] => {
  const card = document.querySelector('.inb');
  const fold = card?.querySelector('.inb__more[aria-expanded="false"]');
  if (fold !== null && fold !== undefined) fireEvent.click(fold);
  const words = (box: Element): (string | null)[] => [...box.children].map((word) => word.textContent);
  const lead = [...(card?.querySelectorAll('.inb__lead-words') ?? [])].map(words);
  return [...lead, ...[...(card?.querySelectorAll('.wl-text') ?? [])].map(words)];
};

/** « Tes fans », in large, its sentence, then who follows. */
const fans = (): { lead: string | null; note: string | null; next: (string | null)[] } => {
  const card = document.querySelector('.next-card');
  return {
    lead: card?.querySelector('.next-card__lead')?.textContent ?? null,
    note: card?.querySelector('.next-card__note')?.textContent ?? null,
    next: [...(card?.querySelectorAll('.wl-text') ?? [])].map((line) => line.textContent),
  };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Aujourd’hui, the creator’s (CR-02)', () => {
  it('opens on yesterday until « C’est vu », then on her month (ADR 0202)', async () => {
    let waits = true;
    const seen: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/v1/creator-space/morning')
          return Promise.resolve(Response.json({ morning: waits ? morningOf() : null }));
        if (url === '/v1/creator-space/morning/seen') {
          waits = false;
          seen.push(typeof init?.body === 'string' ? JSON.parse(init.body) : null);
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        return Promise.resolve(new Response('null', { status: 404 }));
      }),
    );
    show();
    const card = await screen.findByRole('region', { name: 'Hier, mardi 22 décembre' });
    expect(card.textContent.replace(/[\u00a0\u202f]/gu, ' ')).toContain('33 € pour toi');
    // Quiet: « Déposer » keeps the one lit place of the page.
    const done = screen.getByRole('button', { name: 'C’est vu' });
    expect(done.className).not.toContain('neon');
    fireEvent.click(done);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'C’est vu' })).toBeNull();
    });
    expect(seen).toEqual([{ day: '2026-12-22' }]);
  });

  it('names what the agency asked her that is due today or late, the late first, and « Déposer » opens it (CRE-01)', async () => {
    serve({ current: [], next: [] }, 200, null, {
      requests: [
        requestOf({ dueOn: '2026-10-30', reason: 'Pour vendredi' }),
        requestOf({ dueOn: '2026-10-28', category: 'reveal_story', reason: 'Pour ce soir' }),
        requestOf({ dueOn: '2026-10-25', reason: 'La séance promise' }),
      ],
      drops: [],
    });
    show();
    await screen.findByRole('heading', { level: 2, name: 'Pour toi' });
    await waitFor(() => {
      expect(todo()).toEqual([
        [DROP_CATEGORY_LABELS.feed_shoot, 'En retard depuis dim. 25 oct.'],
        [DROP_CATEGORY_LABELS.reveal_story, 'Pour aujourd’hui'],
      ]);
    });
    expect(document.querySelector('.inb__lead-detail[data-late]')?.textContent).toBe(
      'En retard depuis dim. 25 oct.',
    );
    // The page's one neon button is the first thing's.
    const go = document.querySelector('.inb__lead-act');
    expect(go?.textContent).toBe('Déposer');
    expect(go?.className).toContain('nv-btn--neon');
    expect(go?.getAttribute('href')).toMatch(/^\/contenu\?demande=/u);
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
  });

  it('asks her to reread what each new fan receives in her name, while she has not (24/12)', async () => {
    const message = (n: number, read: boolean) => ({
      id: `01936f00-0000-7000-8000-00000000000${String(n)}`,
      slot: `welcome_${String(n)}`,
      text: 'Un texte inventé',
      media: 'none',
      mediaSeconds: null,
      delaySeconds: 60,
      read,
      inPlace: true,
      since: '2026-10-20T10:00:00.000Z',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url === '/v1/creator-space/arrival'
            ? Response.json({ messages: [message(1, true), message(2, false)] })
            : url === '/v1/creator-space/on-duty'
              ? Response.json({ current: [], next: [] })
              : new Response('null', { status: 404 }),
        ),
      ),
    );
    show();
    await waitFor(() => {
      expect(todo()).toEqual([['Relis un de tes premiers messages', 'Chaque nouveau fan les reçoit']]);
    });
    const go = document.querySelector('.inb__lead-act');
    expect(go?.textContent).toBe('Relire');
    expect(go?.getAttribute('href')).toBe('/aujourdhui/premiers-messages');
  });

  it('keeps the voice her welcome lacks until she drops it, one line at a time (24/12)', async () => {
    const voice = (read: boolean) => ({
      id: '01936f00-0000-7000-8000-000000000002',
      slot: 'welcome_2',
      text: 'Un texte inventé',
      media: 'voice',
      mediaSeconds: 9,
      delaySeconds: 60,
      read,
      inPlace: false,
      since: '2026-10-20T10:00:00.000Z',
    });
    const dropped = (state: string, file: object) => ({
      id: '01936f00-0000-4000-8000-0000000000d1',
      category: 'mass_dm',
      correctedFrom: null,
      sentence: 'Mon vocal pour le deuxième message de bienvenue',
      state,
      blockedReason: null,
      requestId: null,
      files: [
        {
          id: '01936f00-0000-4000-8000-0000000000f1',
          position: 0,
          kind: 'audio',
          mime: 'audio/mp4',
          bytes: 9,
          state: 'received',
          refusal: null,
          slotKey: null,
          redo: null,
          ...file,
        },
      ],
      scriptNumber: null,
      exportedAt: null,
      createdAt: '2026-10-28T10:00:00.000Z',
    });
    const open = async (read: boolean, drops: readonly object[]): Promise<void> => {
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) =>
          Promise.resolve(
            url === '/v1/creator-space/arrival'
              ? Response.json({ messages: [voice(read)] })
              : url === '/v1/creator-space/content'
                ? Response.json({ requests: [], drops, redone: [] })
                : url === '/v1/creator-space/on-duty'
                  ? Response.json({ current: [], next: [] })
                  : url.startsWith('/v1/creator-space/agenda?')
                    ? Response.json(agendaOf({ today: '2026-10-28', tasks: [], suggestions: [] }))
                    : new Response('null', { status: 404 }),
          ),
        ),
      );
      show();
      await screen.findByRole('heading', { level: 2, name: 'Pour toi' });
    };
    const missing = [['Il manque ton vocal de bienvenue', 'À enregistrer pour tes nouveaux fans']];

    await open(false, []);
    await waitFor(() => {
      expect(todo()).toEqual([['Relis un de tes premiers messages', 'Chaque nouveau fan les reçoit']]);
    });
    // Reread, and nothing dropped, or what she dropped refused or cut: the way to the page stays.
    for (const drops of [
      [],
      [dropped('received', { refusal: 'Fichier illisible' })],
      [dropped('uploading', { state: 'awaiting' })],
    ]) {
      cleanup();
      await open(true, drops);
      await waitFor(() => {
        expect(todo()).toEqual(missing);
      });
      const go = document.querySelector('.inb__lead-act');
      expect(go?.textContent).toBe('Déposer');
      expect(go?.getAttribute('href')).toBe('/aujourdhui/premiers-messages');
    }
    cleanup();
    await open(true, [dropped('received', {})]);
    // Every read has landed: the line does not come late.
    await new Promise((done) => setTimeout(done, 100));
    expect(screen.getByText('Rien ne t’attend aujourd’hui')).toBeDefined();
  });

  it('puts what waits on her answer on top, and sends her answer (ADR 0164)', async () => {
    const decision = {
      id: '01936f00-0000-7000-8000-000000000001',
      kind: 'publish_time',
      category: 'post',
      question: 'Je publie ton Reel à 18 h 30 ?',
      context: 'C’est l’heure où tes abonnés sont le plus là.',
      layout: 'buttons',
      answers: [
        { key: 'yes', label: 'Oui, à 18 h 30', text: null, noted: 'Je publie à 18 h 30.' },
        { key: 'change', label: 'Changer l’heure', text: null, noted: 'On change l’heure.' },
      ],
      otherIdeasLeft: 0,
      expiresAt: '2026-11-21T17:30:00.000Z',
    };
    const sent: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/v1/creator-space/decisions')
          return Promise.resolve(Response.json({ decisions: sent.length === 0 ? [decision] : [] }));
        if (url === `/v1/creator-space/decisions/${decision.id}/answer`) {
          sent.push(typeof init?.body === 'string' ? init.body : '');
          return Promise.resolve(Response.json({ noted: 'Je publie à 18 h 30.' }));
        }
        return Promise.resolve(
          url === '/v1/creator-space/on-duty'
            ? Response.json({ current: [], next: [] })
            : new Response('null', { status: 404 }),
        );
      }),
    );
    show();
    const question = await screen.findByRole('heading', { level: 2, name: decision.question });
    const team = screen.getByRole('region', { name: 'Ton équipe' });
    expect(question.compareDocumentPosition(team)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.click(screen.getByRole('button', { name: 'Oui, à 18 h 30' }));
    expect(await screen.findByText('Je publie à 18 h 30.')).toBeTruthy();
    expect(sent).toEqual([JSON.stringify({ answer: 'yes' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    await waitFor(() => {
      expect(screen.queryByText('À décider')).toBeNull();
    });
  });

  it('says nothing of her content while nothing is due', async () => {
    serve({ current: [], next: [] }, 200, null, {
      requests: [requestOf({ dueOn: '2026-10-30', reason: 'Pour vendredi' })],
      drops: [],
    });
    show();
    await screen.findByText('Personne en poste');
    await waitFor(() => {
      expect(vi.mocked(fetch).mock.calls.some(([url]) => url === '/v1/creator-space/content')).toBe(true);
    });
    // Her agenda is not read either: « Rien ne t'attend » would be made up.
    expect(todo()).toEqual([]);
  });

  it('names tomorrow’s request the evening before, so she can shoot it in time (L04-03)', async () => {
    serve({ current: [], next: [] }, 200, null, {
      requests: [requestOf({ dueOn: '2026-10-29', category: 'reveal_story', reason: 'Pour demain' })],
      drops: [],
    });
    show();
    await waitFor(() => {
      expect(todo()).toEqual([[DROP_CATEGORY_LABELS.reveal_story, 'Pour demain']]);
    });
  });

  it('says no network in « Tes fans », never an endless skeleton (L04-12)', async () => {
    serve({ current: [], next: [] });
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    onlineManager.setOnline(false);
    try {
      show();
      expect(await screen.findByText('Tu verras qui leur répond dès qu’il revient.')).toBeDefined();
      expect(screen.queryByLabelText('Chargement de qui répond à tes fans…')).toBeNull();
    } finally {
      offline.mockRestore();
      onlineManager.setOnline(true);
    }
  });

  it('says in one quiet card who answers her fans now, and who takes over', async () => {
    serve({
      current: [shift('Iris', '2026-10-28T11:00:00.000Z', '2026-10-28T17:00:00.000Z')],
      next: [
        shift('Théo', '2026-10-28T17:00:00.000Z', '2026-10-28T23:00:00.000Z'),
        shift('Iris', '2026-10-28T23:00:00.000Z', '2026-10-29T05:00:00.000Z'),
      ],
    });
    show();
    expect(await screen.findByText('Iris leur répond')).toBeDefined();
    expect(fans()).toEqual({
      lead: 'Iris leur répond',
      note: nb('Jusqu’à 18 h'),
      next: [nb('ThéoAujourd’hui, 18 h – 0 h'), nb('IrisDemain, 0 h – 6 h')],
    });
    // One account goes without saying; no gauge, no hero: the chatter is never the point of her day.
    expect(screen.queryByText(/@nora/u)).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('names her account when several are on shift for her', async () => {
    serve({
      current: [shift('Iris', '2026-10-28T11:00:00.000Z', '2026-10-28T17:00:00.000Z')],
      next: [
        { ...shift('Théo', '2026-10-28T17:00:00.000Z', '2026-10-28T23:00:00.000Z'), handle: 'nora_vip' },
      ],
    });
    show();
    expect(await screen.findByText(/sur @nora_vip/u)).toBeDefined();
    expect(screen.getByText(/sur @nora$/u)).toBeDefined();
  });

  it('says nobody answers now in one sentence: who starts, when, and until when (CREA-26)', async () => {
    serve({
      current: [],
      next: [
        shift('Théo', '2026-10-28T14:30:00.000Z', '2026-10-28T20:00:00.000Z'),
        shift('Iris', '2026-10-28T23:00:00.000Z', '2026-10-29T05:00:00.000Z'),
      ],
    });
    show();
    await screen.findByText('Personne en poste');
    // Théo is said once: the lines only have who comes after him.
    expect(fans()).toEqual({
      lead: 'Personne en poste',
      note: nb('Théo arrive à 15 h 30 (dans 2 h 30), jusqu’à 21 h'),
      next: [nb('IrisDemain, 0 h – 6 h')],
    });

    cleanup();
    serve({ current: [], next: [shift('Théo', '2026-10-29T08:00:00.000Z', '2026-10-29T12:00:00.000Z')] });
    show();
    await screen.findByText('Personne en poste');
    expect(fans().note).toBe(nb('Théo arrive demain à 9 h (dans 20 h), jusqu’à 13 h'));

    cleanup();
    serve({ current: [], next: [] });
    show();
    expect(await screen.findByText('Personne n’est prévu dans les prochaines 24 heures.')).toBeDefined();
    expect(fans().next).toEqual([]);
  });

  it('says the planning does not load, with a way to try again', async () => {
    serve({}, 500);
    show();
    expect((await screen.findByRole('alert')).textContent).toContain('Le serveur ne répond pas');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined();
  });
});

describe('Aujourd’hui, her day (CREA-19)', () => {
  beforeEach(() => {
    // Wednesday 4 November, 9 h 10 in Paris: the week of the fixtures.
    vi.setSystemTime(new Date('2026-11-04T08:10:00Z'));
  });

  it('lists what waits on her: her tasks, those with an hour first, then the agency’s proposals', async () => {
    serve({ current: [], next: [] }, 200, agendaOf());
    show();
    await screen.findByRole('heading', { level: 2, name: 'Pour toi' });
    const lines = todo();
    expect(lines.length).toBeGreaterThan(2);
    const titles = lines.map(([title]) => title);
    expect(titles.indexOf('Tournage tenue rouge')).toBeLessThan(titles.indexOf('Story du matin'));
  });

  it('puts what she owes late first, and never calls an empty agenda a day off while she owes (CRE-01)', async () => {
    serve({ current: [], next: [] }, 200, agendaOf(), {
      requests: [requestOf({ dueOn: '2026-11-01', reason: 'La séance promise' })],
      drops: [],
    });
    show();
    await waitFor(() => {
      expect(todo()[0]?.[1]).toBe('En retard depuis dim. 1 nov.');
    });
    expect(screen.queryByText('Rien ne t’attend aujourd’hui')).toBeNull();
  });

  it('says nothing waits in one sentence, with « Déposer » for her advance', async () => {
    serve({ current: [], next: [] }, 200, agendaOf({ tasks: [], suggestions: [] }));
    show();
    expect(await screen.findByText('Rien ne t’attend aujourd’hui')).toBeDefined();
    const drop = document.querySelector('.inb__lead-act');
    expect([drop?.textContent, drop?.getAttribute('href')]).toEqual(['Déposer', '/contenu']);
  });

  it('ticks a task of her agenda from the list: it leaves it at once', async () => {
    serve({ current: [], next: [] }, 200, agendaOf());
    show();
    await screen.findByRole('heading', { level: 2, name: 'Pour toi' });
    todo();
    fireEvent.click(screen.getByRole('button', { name: 'Cocher Story du matin' }));
    await waitFor(() => {
      expect(todo().map(([title]) => title)).not.toContain('Story du matin');
    });
    // The first in large is settled the same way, by its button.
    const [first] = todo().map(([title]) => title);
    fireEvent.click(screen.getByRole('button', { name: `C’est fait : ${first ?? ''}` }));
    await waitFor(() => {
      expect(todo().map(([title]) => title)).not.toContain(first);
    });
  });

  it('says her essentials once: no third card when nothing else is at the agenda (audit 27/11)', async () => {
    const essential = (item: string, label: string) => ({
      item,
      platform: 'reveal',
      label,
      sheet: `${label} : une phrase.`,
      target: 1,
      done: 0,
      essential: true,
      // Her video of the day is done by her coffre (ADR 0140, avenant du 27/11).
      source: item === 'reveal_video' ? 'drop' : 'tick',
    });
    const agenda = agendaOf({ tasks: [], suggestions: [] });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url === '/v1/creator-space/on-duty'
            ? Response.json({ current: [], next: [] })
            : url.startsWith('/v1/creator-space/agenda?')
              ? Response.json(agenda)
              : url === '/v1/creator-space/day'
                ? Response.json({
                    day: agenda.today,
                    today: agenda.today,
                    lines: [
                      essential('reveal_video', 'Ta vidéo du jour sur Reveal'),
                      essential('insta_cta_story', 'Ta story qui mène à Reveal'),
                    ],
                  })
                : new Response('null', { status: 404 }),
        ),
      ),
    );
    show();
    expect((await screen.findAllByText('Ta vidéo du jour sur Reveal')).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(screen.queryByText('Rien ne t’attend aujourd’hui')).toBeNull();
    });
    // Nothing else waits: her first essential leads, and opens its tile.
    expect(todo()[0]?.[0]).toBe('Ta vidéo du jour sur Reveal');
    expect(document.querySelector('.inb__lead-act')?.getAttribute('href')).toBe('/contenu?depot=feed_video');
    expect(screen.queryByText(/juste au-dessus/u)).toBeNull();
    expect(screen.queryByText(/puis tes chiffres/u)).toBeNull();
  });

  it('counts what the agency proposes, and takes her to her week to answer', async () => {
    serve({ current: [], next: [] }, 200, agendaOf({ tasks: [] }));
    show();
    await screen.findByText('2 propositions de l’agence');
    expect(todo()[0]).toEqual(['2 propositions de l’agence', 'dont 1 pour aujourd’hui']);
    const line = document.querySelector('.inb__lead-act');
    expect(line?.textContent).toBe('Répondre');
    expect(line?.getAttribute('href')).toBe('/semaine?vue=semaine');
  });

  it('keeps who answers her fans when her agenda cannot be read', async () => {
    serve({ current: [], next: [] });
    show();
    expect((await screen.findByRole('alert')).textContent).toContain('Le serveur ne répond pas');
    expect(screen.getByText('Personne n’est prévu dans les prochaines 24 heures.')).toBeDefined();
  });
});

describe('Aujourd’hui, her kept copy (CRE-02)', () => {
  beforeEach(() => {
    vi.setSystemTime(new Date('2026-11-04T08:10:00Z'));
    // Her phone's copy of the week, read on Tuesday at 21 h: nothing to do then.
    keepSnapshot(
      rangeKey('2026-11-02', '2026-11-08'),
      agendaOf({ tasks: [], suggestions: [] }),
      Date.parse('2026-11-03T20:00:00.000Z'),
    );
  });

  it('says the copy is being updated while the server is asked', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url.startsWith('/v1/creator-space/agenda?')
          ? new Promise<Response>(() => undefined)
          : Promise.resolve(new Response(JSON.stringify({ current: [], next: [] }), { status: 200 })),
      ),
    );
    show();
    expect(await screen.findByText('Rien ne t’attend aujourd’hui')).toBeDefined();
    expect(screen.getByText('Mise à jour…')).toBeDefined();
  });

  it('says the server is silent, with the copy’s age and « Réessayer », never silently', async () => {
    serve({ current: [], next: [] }, 200, null);
    show();
    expect(await screen.findByText(/^Tu vois ta dernière lecture, hier à 21\sh\.$/u)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined();
    expect(screen.queryByText(/Hors ligne/u)).toBeNull();
  });
});
