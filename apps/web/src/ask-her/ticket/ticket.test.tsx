// @vitest-environment jsdom
import {
  CustomOrderIdSchema,
  type CreatorCustomOrder,
  type CustomTicket,
  type TeamTicket,
  type TeamTickets,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONVERSATION, CREATOR, team, uuid } from '../__tests__/fixtures';
import { AskHerDrawer } from '../team/AskHerDrawer';

import { TicketNews } from './TicketNews';
import { TicketView } from './TicketView';
import { forgetDraft } from './drafts';

import { TicketDecision } from '@/screens/orders/TicketDecision';

/* Invented words, hours and prices (ADR 0010). */
const NOW = new Date('2030-03-04T15:00:00.000Z');
const TONIGHT = '2030-03-04T20:30:00.000Z';
const TOMORROW = '2030-03-05T20:00:00.000Z';
const ORDER = CustomOrderIdSchema.parse('0192f3a0-0000-7000-8000-000000000001');
const day = (start: string) => ({
  from: start,
  to: new Date(Date.parse(start) + 7_200_000).toISOString(),
  starts: [start],
});

const CAM = {
  kind: 'cam',
  minutes: 60,
  startsAt: TONIGHT,
  tone: 'talk',
  story: 'Tu lui racontes ta journée',
  outfit: null,
  main: 'Un clin d’œil',
} as const;
const ticket = (over: Partial<CustomTicket> = {}): CustomTicket => ({
  content: CAM,
  said: ['1 h ce serait parfait'],
  hits: [],
  urgent: false,
  quoteMinor: 5000,
  infos: [],
  herStartsAt: null,
  ...over,
});
const sentOne = (over: Partial<TeamTicket> = {}): TeamTicket => ({
  id: ORDER,
  state: 'awaiting_creator',
  ticket: ticket(),
  priceMinor: null,
  depositMinor: null,
  askedBy: 'Chatteur Un',
  mine: true,
  askedAt: NOW.toISOString(),
  readAt: '2030-03-04T18:00:00.000Z',
  decidedAt: null,
  cam: null,
  payBy: null,
  deliverBy: null,
  needsHour: false,
  ...over,
});
const tickets = (over: Partial<TeamTickets> = {}): TeamTickets => ({
  creatorId: CREATOR,
  timeZone: 'Europe/Paris',
  nextReadAt: '2030-03-04T18:00:00.000Z',
  tickets: [],
  waiting: false,
  asks: { tone: 'Plutôt doux ?' },
  ...over,
});

interface Sent {
  readonly url: string;
  readonly body: unknown;
}
let sent: Sent[] = [];
const BASE = `/v1/creators/${CREATOR}`;
function serve(read: TeamTickets, answer: unknown = null, status = 200): void {
  const reads: readonly (readonly [string, unknown])[] = [
    [`${BASE}/questions`, team()],
    [`${BASE}/tickets/slots`, { set: true, days: [day(TONIGHT), day(TOMORROW)] }],
    [`${BASE}/tickets/quote`, { declined: false, quoteMinor: 5000 }],
    [`${BASE}/tickets`, read],
    [`${BASE}/persona/chatter`, null],
    ['/v1/creator-space/custom-orders/slots', { set: true, days: [day(TONIGHT), day(TOMORROW)] }],
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        sent.push({ url, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
        return Promise.resolve(Response.json(answer, { status }));
      }
      const found = reads.find(([start]) => url.startsWith(start));
      return Promise.resolve(
        found?.[1] == null ? new Response('null', { status: 404 }) : Response.json(found[1]),
      );
    }),
  );
}
const show = (screenOf: JSX.Element): void => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {screenOf}
    </QueryClientProvider>,
  );
};
/** Whole words, whatever the kind of space between them. */
const named = (name: string): RegExp =>
  new RegExp(`^${name.replace(/[?.]/gu, '\\$&').replaceAll(' ', '\\s')}$`, 'u');
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name: typeof name === 'string' ? named(name) : name }));
};
const write = (label: string, value: string): void => {
  fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });
  press('C’est bon');
};

beforeEach(() => {
  sent = [];
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  forgetDraft(CONVERSATION);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const LINES = [
  { id: uuid(11), text: 'On se fait une cam ?' },
  { id: uuid(12), text: '1 h ce serait parfait' },
];
const drawer = async (): Promise<void> => {
  show(
    <AskHerDrawer
      creatorId={CREATOR}
      creatorName="Demo"
      conversationId={CONVERSATION}
      fanLines={LINES}
      onClose={vi.fn()}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: /Une photo, une vidéo ou une cam/u }));
};
const fillCam = async (): Promise<void> => {
  press(/Mettre 1\sh/u);
  fireEvent.click((await screen.findAllByRole('button', { name: named('21 h 30') }))[0] ?? document.body);
  press('Discuter');
  write('Comment ça se passe', 'Tu lui racontes ta journée');
  press('Peu importe pour lui');
  write('Ce qui compte le plus pour lui', 'Un clin d’œil');
};

describe('a ticket, the chatter’s', () => {
  it('is filled box by box from what the fan said, then sent whole', async () => {
    serve(tickets(), sentOne());
    await drawer();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Demander à Demo' }).disabled).toBe(true);
    await fillCam();
    expect(await screen.findByText('50 €')).toBeTruthy();
    // Taken off, put back, taken off: the line stays where it is, struck out.
    press('Retirer : On se fait une cam ?');
    press('Remettre : On se fait une cam ?');
    press('Retirer : On se fait une cam ?');
    fireEvent.click(screen.getByRole('switch'));
    press('Demander à Demo');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]).toMatchObject({
      url: `${BASE}/tickets`,
      body: {
        conversationId: CONVERSATION,
        content: { kind: 'cam', minutes: 60, startsAt: TONIGHT, tone: 'talk', outfit: null },
        messageIds: [uuid(12)],
        cleared: [],
        payNow: true,
      },
    });
  });

  it('shows what to ask the fan, in the agency’s words, and nothing where it typed none', async () => {
    serve(tickets());
    await drawer();
    press(/^Quel genre/u);
    expect(screen.getByText('Plutôt doux ?')).toBeTruthy();
    press(/^La tenue/u);
    expect(screen.queryByText('Il ne l’a pas dit ? Demande-lui')).toBeNull();
  });

  it('keeps everything and opens the hours again when the slot was taken meanwhile', async () => {
    serve(
      tickets(),
      { error: { code: 'ticket_slot_conflict', message: 'taken', details: {}, requestId: 'r1' } },
      409,
    );
    await drawer();
    await fillCam();
    press('Demander à Demo');
    expect(await screen.findByText(/Ce créneau vient d’être pris/u)).toBeTruthy();
    expect(screen.getByText('une case')).toBeTruthy();
    expect(screen.getByText('Tu lui racontes ta journée')).toBeTruthy();
  });

  it('sends no cam she would read of once over, unless her phone rings for it now', async () => {
    serve(tickets({ nextReadAt: '2030-03-05T08:00:00.000Z' }), sentOne());
    await drawer();
    await fillCam();
    expect(screen.getByText('Elle la lirait après l’heure. Choisis un autre créneau.')).toBeTruthy();
    const go = screen.getByRole<HTMLButtonElement>('button', { name: 'Demander à Demo' });
    expect(go.disabled).toBe(true);
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.queryByText(/Elle la lirait après l’heure/u)).toBeNull();
    expect(go.disabled).toBe(false);
  });

  it('offers his « 1 h » for a cam, never for a video', async () => {
    serve(tickets({ asks: { minutes: 'Combien de temps ?' } }));
    await drawer();
    expect(screen.getByRole('button', { name: /Mettre 1\sh/u })).toBeTruthy();
    fireEvent.click(screen.getByText('Une vidéo'));
    expect(screen.queryByRole('button', { name: /Mettre 1\sh/u })).toBeNull();
    expect(screen.getByText('Combien de temps ?')).toBeTruthy();
  });

  it('opens the box the server found a limit in, and takes his word for that one alone', async () => {
    serve(
      tickets(),
      {
        error: {
          code: 'ticket_limit_conflict',
          message: 'limit',
          details: { hits: [{ box: 'story', word: 'journée', limit: 'Ses journées' }] },
          requestId: 'r1',
        },
      },
      409,
    );
    await drawer();
    await fillCam();
    press('Demander à Demo');
    fireEvent.click(await screen.findByRole('button', { name: named('Ce n’est pas de ça qu’il parle') }));
    press('Demander à Demo');
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });
    expect(sent[1]?.body).toMatchObject({ cleared: [{ box: 'story', word: 'journée' }] });
  });

  it('is kept when he closes, and says so where he comes back to it', async () => {
    serve(tickets());
    await drawer();
    press(/Mettre 1\sh/u);
    press('Revenir');
    expect(screen.getByText('Commencée, encore 5 à remplir')).toBeTruthy();
  });

  it('is news at the foot of the conversation until it is opened, a missing detail until it is given', async () => {
    serve(tickets({ tickets: [sentOne({ state: 'creator_yes', priceMinor: 5000, depositMinor: 5000 })] }));
    const onOpen = vi.fn();
    show(<TicketNews creatorId={CREATOR} creatorName="Demo" conversationId={CONVERSATION} onOpen={onOpen} />);
    expect(await screen.findByText('Demo dit oui, 50 €')).toBeTruthy();
    press('Voir');
    expect(onOpen).toHaveBeenCalledWith(ORDER);
    expect(screen.queryByText('Demo dit oui, 50 €')).toBeNull();
    cleanup();
    serve(
      tickets({
        tickets: [sentOne({ ticket: ticket({ infos: [{ question: 'Quel morceau ?', answer: null }] }) })],
      }),
    );
    show(<TicketNews creatorId={CREATOR} creatorName="Demo" conversationId={CONVERSATION} onOpen={onOpen} />);
    fireEvent.click(await screen.findByRole('button', { name: named('Lui répondre') }));
    expect(screen.getByText('Demo demande une précision')).toBeTruthy();
  });
});

describe('a cam he paid that has no hour any more', () => {
  const lost = tickets({
    tickets: [sentOne({ state: 'deposit_paid', priceMinor: 5000, depositMinor: 5000, needsHour: true })],
  });
  it('stays at the foot of his conversation until another one is found', async () => {
    serve(lost);
    const onOpen = vi.fn();
    show(<TicketNews creatorId={CREATOR} creatorName="Demo" conversationId={CONVERSATION} onOpen={onOpen} />);
    fireEvent.click(await screen.findByRole('button', { name: named('Choisir l’heure') }));
    expect(onOpen).toHaveBeenCalledWith(ORDER);
    expect(screen.getByText('Trouve une autre heure avec lui')).toBeTruthy();
  });

  it('is put among her free hours by whoever has the fan', async () => {
    serve(lost, sentOne({ state: 'deposit_paid' }));
    show(
      <TicketView
        creatorId={CREATOR}
        creatorName="Demo"
        one={sentOne({ state: 'deposit_paid', needsHour: true })}
        zone="Europe/Paris"
        onWithdrawn={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: named('21 h') }));
    press('Caler demain à 21 h');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]).toEqual({ url: `${BASE}/tickets/${ORDER}/hour`, body: { startsAt: TOMORROW } });
  });
});

describe('a ticket, hers', () => {
  const order = (over: Partial<CustomTicket> = {}): CreatorCustomOrder => ({
    id: ORDER,
    fanName: 'Nathan',
    step: 'decide',
    state: 'awaiting_creator',
    format: 'video_call_talk',
    minutes: 60,
    details: {},
    suggestedMinor: 5000,
    priceMinor: null,
    depositMinor: null,
    fanSpentMinor: 21000,
    answerBy: null,
    cam: null,
    payBy: null,
    shareBps: 5000,
    deliverBy: null,
    lateTold: false,
    drop: null,
    redo: null,
    ticket: ticket(over),
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  });
  const hers = (over: Partial<CustomTicket> = {}): void => {
    const one = order(over);
    show(
      <TicketDecision
        order={one}
        ticket={ticket(over)}
        zone="Europe/Paris"
        now={NOW}
        place="page"
        onAnswered={vi.fn()}
        onClose={vi.fn()}
      />,
    );
  };

  it('says yes at the price she sets', async () => {
    serve(tickets(), {
      ...order(),
      step: 'payment',
      state: 'creator_yes',
      priceMinor: 5500,
      depositMinor: 5500,
      payBy: '2030-03-04T19:30:00.000Z',
    });
    hers();
    expect(await screen.findByText('Libre jusqu’à 23 h 30')).toBeTruthy();
    expect(screen.getByText(named('Environ 25 € pour toi'))).toBeTruthy();
    press('Monter le prix');
    press('Oui, à 55 €');
    expect(await screen.findByRole('heading', { name: 'C’est noté' })).toBeTruthy();
    // The steps to come, under the names the order keeps.
    expect(screen.getByText(named('Oui, à 55 €. Environ 28 € pour toi.'))).toBeTruthy();
    expect(screen.getByText(named('On lui garde ton heure jusqu’à 20 h 30.'))).toBeTruthy();
    expect(screen.getByText(named('Ce soir à 21 h 30, posée toute seule dans ta semaine.'))).toBeTruthy();
    expect(sent[0]?.body).toEqual({ decision: 'yes', priceMinor: 5500 });
  });

  it('proposes another hour, never the one she is asked', async () => {
    serve(tickets(), order());
    hers();
    press('Une autre heure');
    fireEvent.click(await screen.findByRole('button', { name: named('21 h') }));
    expect(screen.queryByRole('button', { name: named('21 h 30') })).toBeNull();
    press('Proposer demain à 21 h');
    await screen.findByRole('heading', { name: 'C’est noté' });
    expect(sent[0]?.body).toEqual({ decision: 'yes', priceMinor: 5000, startsAt: TOMORROW });
  });

  it('says why an hour she writes herself cannot be proposed', async () => {
    serve(tickets());
    hers();
    press('Une autre heure');
    press('Un autre jour');
    fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: '04/03/2030' } });
    fireEvent.change(screen.getByLabelText('Heure'), { target: { value: '8 h' } });
    fireEvent.blur(screen.getByLabelText('Heure'));
    expect(await screen.findByText('Cette heure est déjà passée.')).toBeTruthy();
    const propose = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Proposer/u });
    expect(propose().disabled).toBe(true);
    // « 21 h 15 » is seven signs long, and an hour half erased is never the one proposed.
    const hour = screen.getByLabelText<HTMLInputElement>('Heure');
    expect(hour.maxLength).toBe('21 h 15'.length);
    fireEvent.change(hour, { target: { value: '21 h 15' } });
    expect(propose().textContent).toMatch(/21\sh\s15/u);
    fireEvent.change(hour, { target: { value: '21 h 1' } });
    expect(await screen.findByText('Écris l’heure comme 21 h 30.')).toBeTruthy();
    expect(propose().disabled).toBe(true);
  });

  it('asks for her price first where she has none', () => {
    serve(tickets());
    hers();
    fireEvent.change(screen.getByLabelText(/Ton prix/u), { target: { value: '' } });
    expect(screen.getByText('Écris ton prix pour dire oui')).toBeTruthy();
    expect(screen.queryByText(/Il paie/u)).toBeNull();
  });

  it('leads with another hour once his is taken', async () => {
    serve(tickets(), order());
    hers({ content: { ...CAM, startsAt: '2030-03-04T21:15:00.000Z' } });
    expect(await screen.findByText(/Cette heure n’est plus libre/u)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Oui/u })).toBeNull();
    press('Une autre heure');
    expect(await screen.findByRole('heading', { name: 'Quelle heure t’arrange ?' })).toBeTruthy();
  });

  it('says so when another yes of hers took the hour meanwhile', async () => {
    serve(
      tickets(),
      { error: { code: 'custom_order_cam_time_conflict', message: 'taken', details: {}, requestId: 'r1' } },
      409,
    );
    hers();
    press('Oui, à 50 €');
    expect(await screen.findByText('Cette heure n’est plus libre. Choisis-en une autre.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'C’est noté' })).toBeNull();
  });

  it('asks for what she misses before she answers', async () => {
    serve(tickets());
    hers();
    press('Il me manque une info');
    fireEvent.change(screen.getByLabelText('Ce qu’il te manque'), { target: { value: 'Quel morceau ?' } });
    press('Le lui faire demander');
    expect(await screen.findByRole('heading', { name: 'On lui demande' })).toBeTruthy();
    expect(sent[0]).toEqual({
      url: `/v1/creator-space/custom-orders/${ORDER}/info`,
      body: { question: 'Quel morceau ?' },
    });
  });

  it('is told of the words close to her limits, and never who wrote it', () => {
    serve(tickets());
    hers({ hits: [{ box: 'story', word: 'journée', limit: 'Ses journées' }] });
    expect(
      screen.getByText(/« journée », dans « Comment ça se passe », ressemble à ta limite « Ses journées »/u),
    ).toBeTruthy();
    expect(screen.queryByText(/Chatteur/u)).toBeNull();
  });
});
