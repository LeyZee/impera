// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TeamAsksCard } from '../agency/TeamAsksCard';
import { HerKnownPage } from '../her/HerKnownPage';
import { HerQuestionsPage } from '../her/HerQuestionsPage';
import { AskHerDrawer } from '../team/AskHerDrawer';
import { HerAnswer } from '../team/HerAnswer';
import { MyAsksCards } from '../team/MyAsksCard';

import { agency, CONVERSATION, CREATOR, hers, mine, myQuestion, team, teamQuestion, uuid } from './fixtures';

interface Sent {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}
let sent: Sent[] = [];

/** Reads answer by the start of their address; a gesture is kept, then answered `status`. */
function serve(reads: Readonly<Record<string, unknown>>, status = 200, refusal: unknown = null): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method !== undefined && init.method !== 'GET') {
        const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
        sent.push({ method: init.method, url, body });
        return Promise.resolve(Response.json(refusal, { status }));
      }
      const key = Object.keys(reads).find((start) => url.startsWith(start));
      return Promise.resolve(
        key === undefined ? new Response('null', { status: 404 }) : Response.json(reads[key]),
      );
    }),
  );
}

function show(Screen: () => JSX.Element | null): void {
  const root = createRootRoute({ component: Outlet });
  const to = (path: string, component: () => JSX.Element | null) =>
    createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    routeTree: root.addChildren([
      to('/', Screen),
      to('/aujourdhui', () => null),
      to('/suivi', () => null),
      to('/aujourdhui/ce-que-ton-equipe-sait', () => null),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const type = (field: HTMLElement, value: string): void => {
  fireEvent.change(field, { target: { value } });
};

beforeEach(() => {
  sent = [];
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TEAM = `/v1/creators/${CREATOR}/questions`;
const drawer = (lastFanLine: string | null = null): void => {
  show(() => (
    <AskHerDrawer
      creatorId={CREATOR}
      creatorName="Demo"
      conversationId={CONVERSATION}
      lastFanLine={lastFanLine}
      onClose={vi.fn()}
    />
  ));
};

describe('« Demander », the chatter’s', () => {
  it('searches first, and sends the question only when nothing answers it', async () => {
    serve({ [TEAM]: team() });
    drawer();
    type(await screen.findByRole('textbox'), 'tu as des tatouages');
    expect(screen.getByText('On ne le sait pas encore')).toBeTruthy();
    press('Poser la question à Demo');
    press('Envoyer à Demo');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]).toMatchObject({
      method: 'POST',
      url: TEAM,
      body: { question: 'Tu as des tatouages ?', conversationId: CONVERSATION },
    });
  });

  it('opens the question already asked when his joins it (recette 25/12)', async () => {
    const asked = teamQuestion(1, {
      question: 'Tu as des tatouages ?',
      mine: false,
      askedBy: 'Chatteur Deux',
    });
    serve({ [TEAM]: team({ questions: [asked] }) }, 200, asked);
    drawer();
    type(await screen.findByRole('textbox'), 'tatouages');
    press('Le demander aussi pour ce fan');
    press('Envoyer à Demo');
    expect(await screen.findByText('C’est demandé')).toBeTruthy();
    expect(screen.getByText(/Demandé par Chatteur Deux/u)).toBeTruthy();
  });

  it('says once what she told unasked (recette 25/12)', async () => {
    const told = 'Je dors le matin';
    serve({
      [TEAM]: team({
        questions: [
          teamQuestion(1, {
            question: told,
            answer: told,
            state: 'answered',
            audience: 'team',
            lasts: 'week',
            herself: true,
          }),
        ],
      }),
    });
    drawer();
    type(await screen.findByRole('textbox'), 'le matin');
    expect(screen.getAllByText((_, node) => node?.className === 'ah-value')).toHaveLength(1);
    expect(screen.getByText('D’elle-même')).toBeTruthy();
  });

  it('searches what the fan just asked in one touch', async () => {
    serve({ [TEAM]: team() });
    drawer('T’as des tatouages ?');
    fireEvent.click(await screen.findByRole('button', { name: /T’as des tatouages/u }));
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('T’as des tatouages ?');
  });

  it('says how long her answer holds: only a lasting one is never asked again', async () => {
    const answered = { state: 'answered', answer: 'Deux vagues', audience: 'fans' } as const;
    serve({
      [TEAM]: team({
        questions: [
          teamQuestion(1, { ...answered, lasts: 'week' }),
          teamQuestion(2, { ...answered, question: 'Ton plat préféré ?', lasts: 'always' }),
        ],
        stories: [1, 2].map((n) => ({
          questionId: uuid(n),
          askedBy: 'Chatteur Un',
          askedAt: '2026-12-20T10:00:00.000Z',
          fanSaid: null,
          toldSince: null,
          saidAt: null,
        })),
      }),
    });
    drawer();
    fireEvent.click(await screen.findByRole('button', { name: /^Tu as des tatouages/u }));
    expect(screen.getByText('Vrai cette semaine. Ensuite, on pourra lui redemander.')).toBeTruthy();
    press('Revenir');
    fireEvent.click(screen.getByRole('button', { name: /^Ton plat préféré/u }));
    expect(screen.getByText('Gardé avec sa fiche. Personne ne le lui redemandera.')).toBeTruthy();
  });

  it('copies what is for the fans, never what is for the team', async () => {
    serve({
      [TEAM]: team({
        questions: [
          teamQuestion(1, { state: 'answered', answer: 'Deux vagues', audience: 'fans' }),
          teamQuestion(2, {
            question: 'Tu as un rendez-vous ?',
            state: 'answered',
            answer: 'Le dentiste jeudi',
            audience: 'team',
          }),
        ],
      }),
    });
    drawer();
    type(await screen.findByRole('textbox'), 'tatouages');
    expect(screen.getByRole('button', { name: 'Copier' })).toBeTruthy();
    type(screen.getByRole('textbox'), 'dentiste');
    expect(screen.queryByRole('button', { name: 'Copier' })).toBeNull();
    expect(screen.getByText('Pour l’équipe, ne le dis pas au fan')).toBeTruthy();
  });

  it('offers no question on a subject she closed, nor before the agency opened them', async () => {
    serve({
      [TEAM]: team({
        open: false,
        questions: [teamQuestion(1, { question: 'Ma famille', state: 'refused' })],
      }),
    });
    drawer();
    type(await screen.findByRole('textbox'), 'sa famille');
    expect(screen.getByText('Elle n’en parle pas')).toBeTruthy();
    type(screen.getByRole('textbox'), 'pointure');
    expect(screen.getByText(/L’agence n’a pas encore ouvert les questions/u)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Poser la question/u })).toBeNull();
  });
});

describe('her answer, in the conversation', () => {
  const story = {
    questionId: uuid(1),
    askedBy: 'Chatteur Un',
    askedAt: '2026-12-20T10:00:00.000Z',
    fanSaid: 'T’as des tatouages ?',
    toldSince: 'Devine un peu',
    saidAt: null,
  };

  it('comes with what happened to whoever took the fan over, and leaves once he is told', async () => {
    serve({
      [TEAM]: team({
        questions: [
          teamQuestion(1, { mine: false, state: 'answered', answer: 'Deux vagues', audience: 'fans' }),
        ],
        stories: [story],
      }),
    });
    show(() => <HerAnswer creatorId={CREATOR} creatorName="Demo" conversationId={CONVERSATION} />);
    expect(await screen.findByText('Deux vagues')).toBeTruthy();
    const told = screen.getByText(/^Demandé par Chatteur Un, /u).closest('details');
    expect(told?.open).toBe(true);
    expect(told?.textContent).toContain('«\u00a0T’as des tatouages\u00a0?\u00a0»');
    expect(told?.textContent).toContain('«\u00a0Devine un peu\u00a0»');
    press('Je lui ai dit');
    await waitFor(() => {
      expect(sent).toEqual([
        { method: 'POST', url: `${TEAM}/${uuid(1)}/said`, body: { conversationId: CONVERSATION } },
      ]);
    });
  });

  it('leaves the messages their room in a short window: the story waits behind who asked', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-height') }));
    serve({
      [TEAM]: team({
        questions: [
          teamQuestion(1, { mine: false, state: 'answered', answer: 'Deux vagues', audience: 'team' }),
        ],
        stories: [story],
      }),
    });
    show(() => <HerAnswer creatorId={CREATOR} creatorName="Demo" conversationId={CONVERSATION} />);
    expect(await screen.findByText('Deux vagues')).toBeTruthy();
    expect(screen.getByText(/^Demandé par/u).closest('details')?.open).toBe(false);
    expect(screen.queryByRole('button', { name: 'Copier sa réponse' })).toBeNull();
    expect(screen.getByRole('button', { name: 'J’ai lu' })).toBeTruthy();
  });

  it('is nothing while she has not answered', async () => {
    serve({ [TEAM]: team({ questions: [teamQuestion(1)], stories: [story] }) });
    show(() => (
      <>
        <p>là</p>
        <HerAnswer creatorId={CREATOR} creatorName="Demo" conversationId={CONVERSATION} />
      </>
    ));
    await screen.findByText('là');
    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
    expect(screen.queryByRole('region')).toBeNull();
  });
});

const HERS = '/v1/creator-space/questions';
describe('hers, one question at a time', () => {
  it('answers, says no after a word, and is told what it changed', async () => {
    serve({ [HERS]: hers() });
    show(HerQuestionsPage);
    expect(await screen.findByRole('heading', { name: 'Tu as des tatouages ?' })).toBeTruthy();
    expect(screen.getByText('3 fans te l’ont demandé')).toBeTruthy();
    type(screen.getByRole('textbox', { name: 'Ta réponse' }), 'Deux vagues');
    fireEvent.click(screen.getByRole('radio', { name: 'L’équipe seulement' }));
    press('Envoyer');
    expect(await screen.findByRole('heading', { name: 'Tu fumes ?' })).toBeTruthy();
    expect(sent[0]).toEqual({
      method: 'POST',
      url: `${HERS}/${uuid(1)}/answer`,
      body: { answer: 'Deux vagues', audience: 'team', lasts: 'always', correctsSheet: false },
    });
    // Nothing leaves before she confirms: a refusal closes the subject for good.
    press('Je préfère ne pas répondre');
    expect(sent).toHaveLength(1);
    press('D’accord');
    expect(await screen.findByRole('heading', { name: 'C’est fait, merci' })).toBeTruthy();
    expect(sent[1]?.url).toBe(`${HERS}/${uuid(2)}/refuse`);
    expect(screen.getByText(/ont servi 12 fois/u)).toBeTruthy();
  });

  it('says when a question put off comes back: at her moment, or tomorrow when she chose none', async () => {
    for (const [moments, words] of [
      [[720], 'Elle reviendra à ton prochain moment.'],
      [[], 'Elle reviendra demain.'],
    ] as const) {
      const [first] = hers().toAnswer;
      serve({ [HERS]: hers({ moments: [...moments], toAnswer: first === undefined ? [] : [first] }) });
      show(HerQuestionsPage);
      await screen.findByRole('heading', { name: 'Tu as des tatouages ?' });
      press('Plus tard');
      expect(await screen.findByText(words)).toBeTruthy();
      cleanup();
    }
  });

  it('keeps what she wrote when the server refuses', async () => {
    serve({ [HERS]: hers() }, 503);
    show(HerQuestionsPage);
    type(await screen.findByRole('textbox', { name: 'Ta réponse' }), 'Deux vagues');
    press('Envoyer');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('Deux vagues');
  });

  it('lets her choose her moments and reopen a subject', async () => {
    serve({ [HERS]: hers() });
    show(HerKnownPage);
    fireEvent.click(await screen.findByRole('button', { name: /Tes moments/u }));
    press('Enlever le moment 2');
    press('Enregistrer');
    await waitFor(() => {
      expect(sent[0]).toEqual({ method: 'PUT', url: `${HERS}/moments`, body: { moments: [720] } });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    press('Ma famille');
    press('Rouvrir le sujet');
    await waitFor(() => {
      expect(sent[1]?.url).toBe(`${HERS}/${uuid(4)}/reopen`);
    });
  });
});

const AGENCY = '/v1/creator-questions/agency';
describe('the agency’s card', () => {
  it('says nothing leaves until the owner has set it', async () => {
    serve({
      [AGENCY]: {
        creators: [agency({ settings: { dailyMax: null, lateAfterHours: null, waitingPhrases: [] } })],
      },
    });
    show(() => <TeamAsksCard creatorId={CREATOR} isOwner />);
    expect(await screen.findByText(/ne reçoit rien tant que tu n’as pas réglé/u)).toBeTruthy();
    press('Régler');
    const dialog = within(screen.getByRole('dialog'));
    type(dialog.getByRole('textbox', { name: /Questions par jour/u }), '4');
    type(dialog.getByRole('textbox', { name: /le chatteur peut dire/u }), 'Devine un peu\n\nPatience');
    fireEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(sent[0]).toEqual({
        method: 'PUT',
        url: `${TEAM}/settings`,
        body: { dailyMax: 4, lateAfterHours: null, waitingPhrases: ['Devine un peu', 'Patience'] },
      });
    });
  });

  const toSettle = {
    id: uuid(5),
    question: 'Tu fumes ?',
    askedBy: 'Chatteur Un',
    askedAt: '2026-12-20T10:00:00.000Z',
    fans: 1,
    sheetSays: 'Tabac : jamais',
    answer: 'En soirée',
    refused: false,
  };

  it('settles her answer against her sheet', async () => {
    serve({ [AGENCY]: { creators: [agency({ toSettle: [toSettle] })] } });
    show(() => <TeamAsksCard creatorId={CREATOR} isOwner />);
    fireEvent.click(await screen.findByRole('button', { name: /Tu fumes/u }));
    press('Garder sa réponse');
    await waitFor(() => {
      expect(sent[0]).toMatchObject({ url: `${TEAM}/${uuid(5)}/settle`, body: { keep: 'answer' } });
    });
  });

  it('gives a manager the words and no gesture', async () => {
    serve({ [AGENCY]: { creators: [agency({ toSettle: [toSettle] })] } });
    show(() => <TeamAsksCard creatorId={CREATOR} isOwner={false} />);
    expect(await screen.findByText('Tu fumes ?')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('« Tes demandes », on his « Aujourd’hui »', () => {
  const card = (shift: string | null = CREATOR) =>
    function Card(): JSX.Element {
      return <MyAsksCards shiftCreatorId={shift} enabled />;
    };
  const answered = (n: number) =>
    myQuestion(n, {
      state: 'answered',
      answer: `Réponse ${String(n)}`,
      audience: 'fans',
      answeredAt: '2026-12-20T12:00:00.000Z',
    });

  it('shows every answer that arrived and folds what waits beyond three lines', async () => {
    const asks = [answered(1), answered(2), answered(3), answered(4), myQuestion(5), myQuestion(6)];
    serve({ '/v1/creator-questions/mine': mine(asks) });
    show(card());
    expect(await screen.findByText('Réponse 4')).toBeTruthy();
    const fold = screen.getByText('Voir les 2 autres').closest('details');
    if (fold === null) throw new Error('no fold');
    expect(within(fold).getAllByRole('listitem', { hidden: true })).toHaveLength(2);
    expect(within(fold).queryByText(/Réponse/)).toBeNull();
    expect(screen.getByRole('link', { name: /Réponse 1/ }).getAttribute('href')).toContain(CONVERSATION);
  });

  it('keeps « Demander » at its place with nothing asked, and only on his shift', async () => {
    serve({ '/v1/creator-questions/mine': mine([]) });
    show(card());
    expect(await screen.findByRole('button', { name: 'Demander à Demo' })).toBeTruthy();
    cleanup();
    show(card(null));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByText('Tes demandes à Demo')).toBeNull();
  });

  it('only says what waits off his shift: no door, no « Demander »', async () => {
    serve({ '/v1/creator-questions/mine': mine([myQuestion(1, { fan: null })], false) });
    show(card(null));
    expect(await screen.findByText('La réponse ira à qui a le fan.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    // The server keeps her requests to his shift: they are not even asked for.
    expect(
      vi.mocked(fetch).mock.calls.filter(([url]) => typeof url === 'string' && url.includes('/tickets')),
    ).toEqual([]);
  });

  it('asks for no fan in particular, and closes what he read', async () => {
    const own = { ...answered(1), fan: null };
    serve({
      '/v1/creator-questions/mine': mine([own]),
      [`/v1/creators/${CREATOR}/questions`]: team({
        questions: [teamQuestion(1, { state: 'answered', answer: 'Réponse 1', audience: 'fans' })],
      }),
    });
    show(card());
    fireEvent.click(await screen.findByRole('button', { name: /Réponse 1/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'J’ai lu' }));
    await waitFor(() => {
      expect(sent.at(-1)).toMatchObject({
        url: `/v1/creators/${CREATOR}/questions/${uuid(1)}/said`,
        body: { conversationId: null },
      });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Demander à Demo' }));
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'une moto' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Poser la question à Demo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer à Demo' }));
    await waitFor(() => {
      expect(sent.at(-1)).toMatchObject({ method: 'POST', body: { conversationId: null } });
    });
    expect(sent.at(-1)?.url).toBe(`/v1/creators/${CREATOR}/questions`);
  });
});
