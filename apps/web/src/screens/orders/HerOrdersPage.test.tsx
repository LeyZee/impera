// @vitest-environment jsdom
import { CustomOrderIdSchema, type CreatorCustomOrder, type CustomOrderId } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HerOrdersPage } from './HerOrdersPage';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

/* Invented fans, prices and hours, never a real creator's (ADR 0010). */
const NOW = new Date('2030-03-04T18:00:00.000Z');
const ASK = CustomOrderIdSchema.parse('0192f3a0-0000-7000-8000-000000000001');
const PAID = CustomOrderIdSchema.parse('0192f3a0-0000-7000-8000-000000000002');
const DONE = CustomOrderIdSchema.parse('0192f3a0-0000-7000-8000-000000000003');

const base = {
  details: {},
  suggestedMinor: null,
  priceMinor: null,
  depositMinor: null,
  fanSpentMinor: 0,
  answerBy: null,
  payBy: null,
  shareBps: 5000,
  cam: null,
  deliverBy: null,
  lateTold: false,
  ticket: null,
  drop: null,
  redo: null,
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
} as const;

const ORDERS: CreatorCustomOrder[] = [
  {
    ...base,
    id: ASK,
    fanName: 'Nathan',
    step: 'decide',
    state: 'awaiting_creator',
    format: 'video_call_dressed',
    minutes: 15,
    details: { what: 'Parler de sa journée' },
    suggestedMinor: 7500,
    fanSpentMinor: 21000,
    answerBy: '2030-03-04T21:00:00.000Z',
  },
  {
    ...base,
    id: PAID,
    fanName: 'Hugo',
    step: 'todo',
    state: 'deposit_paid',
    format: 'call',
    minutes: 10,
    priceMinor: 4000,
    depositMinor: 4000,
    cam: { startsAt: '2030-03-04T20:15:00.000Z', endsAt: '2030-03-04T20:25:00.000Z' },
  },
];

function serve(
  orders: readonly CreatorCustomOrder[] = ORDERS,
  after: Partial<CreatorCustomOrder> = {},
): unknown[] {
  const posts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body: unknown = JSON.parse(typeof init.body === 'string' ? init.body : 'null');
        posts.push({ url, body });
        return Promise.resolve(Response.json({ ...orders[0], ...after }));
      }
      return Promise.resolve(
        url === '/v1/creator-space/custom-orders'
          ? Response.json({ orders })
          : new Response('null', { status: 404 }),
      );
    }),
  );
  return posts;
}

function show(selected: CustomOrderId | null, now = NOW) {
  const onSelect = vi.fn();
  const onDeposit = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HerOrdersPage selected={selected} onSelect={onSelect} onDeposit={onDeposit} now={() => now} />
    </QueryClientProvider>,
  );
  return { onSelect, onDeposit };
}
/** On a computer, wide enough for the list and an order beside it. */
const onComputer = (): void => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
};
/** Whole words, whatever the kind of space between them. */
const named = (name: string): RegExp =>
  new RegExp(`^${name.replace(/[?.]/gu, '\\$&').replaceAll(' ', '\\s')}$`, 'u');
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name: named(name) }));
};

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Semaine › Commandes de fans (maquette « Suivi »)', () => {
  it('lists what is hers to do, each with its fan, where it stands and her share', async () => {
    serve([
      ...ORDERS,
      { ...base, id: DONE, fanName: 'Tom', step: 'done', state: 'expired', format: 'photo', minutes: null },
    ]);
    const { onSelect } = show(null);
    const rows = within(await screen.findByRole('region', { name: 'À toi' })).getAllByRole('button');
    expect(rows.map((row) => row.textContent.replace(/\s/gu, ' '))).toEqual([
      expect.stringMatching(/^Appel de 10 min Hugo20 €À faire, /u),
      expect.stringMatching(/^Cam de 15 min Nathan38 €À toi de répondre, avant /u),
    ]);
    expect(screen.queryByRole('region', { name: 'Rien à faire pour toi' })).toBeNull();
    expect(screen.getByText('Terminées cette semaine, 1')).toBeDefined();
    expect(screen.getByText(/Fermée, il n’a pas payé/u)).toBeDefined();
    fireEvent.click(rows[0] ?? document.body);
    expect(onSelect).toHaveBeenCalledWith(PAID);
  });

  it('leads back to Semaine from its eyebrow', () => {
    serve();
    show(null);
    expect(screen.getByRole('link', { name: 'Semaine' }).getAttribute('href')).toBe('/agenda');
  });

  it('says in one sentence that nothing was asked yet', async () => {
    serve([]);
    show(null);
    expect(await screen.findByText('Quand un fan te demande quelque chose, ça arrive ici.')).toBeDefined();
  });

  it('opens the first beside the list on a computer, its answer with it', async () => {
    onComputer();
    serve();
    show(null);
    expect(await screen.findByRole('heading', { name: /^Un\sappel\sde\s10\smin, / })).toBeDefined();
    expect(screen.getByRole('region', { name: 'À toi' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Retour aux commandes' })).toBeNull();
  });

  it('opens a request with what he wants and what he spent, and sends her yes at her price', async () => {
    const posts = serve(ORDERS, {
      step: 'payment',
      state: 'creator_yes',
      priceMinor: 8000,
      depositMinor: 8000,
      answerBy: null,
      payBy: '2030-03-05T19:00:00.000Z',
    });
    show(ASK);
    expect(await screen.findByRole('heading', { name: named('Une cam de 15 min ?') })).toBeDefined();
    expect(screen.getByText(named('210 € dépensés'))).toBeDefined();
    expect(screen.getByText('Parler de sa journée')).toBeDefined();
    expect(screen.getByText('Réponse').getAttribute('aria-current')).toBe('step');
    const price = screen.getByLabelText(/^Ton prix/u);
    expect(price).toHaveProperty('value', '75');
    fireEvent.change(price, { target: { value: '80' } });
    expect(screen.getByText(named('Environ 40 € pour toi'))).toBeDefined();
    press('Oui, à 80 €');
    expect(await screen.findByRole('heading', { name: 'C’est noté' })).toBeDefined();
    expect(
      screen.getByText(/^Il paie avant demain .*, sinon la commande se ferme toute seule\.$/u),
    ).toBeDefined();
    expect(posts[0]).toEqual({
      url: `/v1/creator-space/custom-orders/${ASK}/decision`,
      body: { decision: 'yes', priceMinor: 8000 },
    });
  });

  it('says she cannot make a cam to come, twice, and frees its hour', async () => {
    const cam = ORDERS.slice(1);
    const posts = serve(cam, { cam: null });
    show(PAID);
    fireEvent.click(await screen.findByRole('button', { name: named('J’ai un empêchement') }));
    press('Annuler');
    expect(posts).toHaveLength(0);
    press('J’ai un empêchement');
    press('Oui, je ne peux pas');
    expect((await screen.findByRole('status')).textContent).toContain('ton heure est libre');
    expect(posts).toEqual([{ url: `/v1/creator-space/custom-orders/${PAID}/away`, body: null }]);
  });

  it('asks how her cam went only once it is over, and says it', async () => {
    const cam = ORDERS.slice(1);
    const posts = serve(cam);
    show(PAID, new Date('2030-03-04T20:30:00.000Z'));
    expect(await screen.findByRole('heading', { name: named('Il est venu ?') })).toBeDefined();
    expect(screen.queryByRole('button', { name: named('J’ai un empêchement') })).toBeNull();
    press('Non, pas venu');
    press('Annuler');
    expect(posts).toHaveLength(0);
    press('Oui, c’est fait');
    await waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: named('Non, pas venu') })).toHaveProperty('disabled', false);
    });
    press('Non, pas venu');
    press('Oui, il n’est pas venu');
    expect((await screen.findByRole('status')).textContent).toContain('une autre heure, sans remboursement');
    expect(posts).toEqual([
      { url: `/v1/creator-space/custom-orders/${PAID}/cam-outcome`, body: { outcome: 'done' } },
      { url: `/v1/creator-space/custom-orders/${PAID}/cam-outcome`, body: { outcome: 'no_show' } },
    ]);
  });

  it('opens the drop of her video to make, and tells the agency once she cannot make it', async () => {
    const video: CreatorCustomOrder = {
      ...base,
      id: DONE,
      fanName: 'Léo',
      step: 'todo',
      state: 'deposit_paid',
      format: 'video',
      minutes: 3,
      priceMinor: 5000,
      depositMinor: 2500,
      deliverBy: '2030-03-06T18:00:00.000Z',
    };
    const orders = [video];
    const posts = serve(orders);
    const { onDeposit } = show(DONE);
    expect(await screen.findByText(named('25 € payés sur 50 €'))).toBeDefined();
    press('Déposer la vidéo');
    expect(onDeposit).toHaveBeenCalledTimes(1);
    press('Je n’y arriverai pas à temps');
    press('Annuler');
    expect(posts).toHaveLength(0);
    press('Je n’y arriverai pas à temps');
    orders[0] = { ...video, lateTold: true };
    press('Oui, préviens l’agence');
    expect((await screen.findByRole('status')).textContent).toBe(
      'L’agence est prévenue : elle voit avec toi et avec le fan.',
    );
    expect(posts).toEqual([{ url: `/v1/creator-space/custom-orders/${DONE}/late`, body: null }]);
    expect(screen.queryByRole('button', { name: named('Je n’y arriverai pas à temps') })).toBeNull();
  });

  it('ends on what a cam left her', async () => {
    const [, cam] = ORDERS;
    if (cam === undefined) throw new Error('two orders');
    serve([{ ...cam, step: 'done', state: 'delivered' }]);
    show(PAID);
    expect(await screen.findByText('Déjà dans tes gains')).toBeDefined();
    expect(screen.getByText(named('20 €'))).toBeDefined();
  });

  it('says why a video is to make again, in the agency’s words, then drops it anew', async () => {
    const again: CreatorCustomOrder = {
      ...base,
      id: PAID,
      fanName: 'Léo',
      step: 'todo',
      state: 'deposit_paid',
      format: 'video',
      minutes: 3,
      priceMinor: 5000,
      depositMinor: 2500,
      redo: 'Une phrase inventée',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ orders: [again] })))),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <HerOrdersPage selected={again.id} onSelect={vi.fn()} now={() => NOW} />
      </QueryClientProvider>,
    );
    const why = await screen.findByText('Une phrase inventée');
    // It leads the page, in its head, and « À refaire » is said once there.
    expect(why.closest('header')).not.toBeNull();
    expect(screen.getAllByText('À refaire').map((one) => one.className)).toEqual(['nv-note__title']);
    expect(screen.getByRole('button', { name: 'Déposer la vidéo' })).toBeDefined();
  });

  it('keeps what he wants under her eyes once his video is paid', async () => {
    const order: CreatorCustomOrder = {
      ...base,
      id: PAID,
      fanName: 'Léo',
      step: 'todo',
      state: 'deposit_paid',
      format: 'video',
      minutes: 5,
      ticket: {
        content: {
          kind: 'video',
          minutes: 5,
          tone: 'soft',
          story: 'Une histoire inventée',
          outfit: 'Une chemise bleue',
          words: null,
          place: null,
          when: 'week',
        },
        said: [],
        hits: [],
        urgent: false,
        quoteMinor: null,
        infos: [{ question: 'Quel prénom ?', answer: 'Léo' }],
        herStartsAt: null,
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ orders: [order] })))),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <HerOrdersPage selected={PAID} onSelect={vi.fn()} now={() => NOW} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Une histoire inventée')).toBeDefined();
    expect(screen.getByText('Une chemise bleue')).toBeDefined();
    expect(screen.getByText('Quel prénom ?')).toBeDefined();
    // What he spent helped her decide: it is no longer said.
    expect(screen.queryByText('Chez toi')).toBeNull();
    expect(screen.getByRole('button', { name: 'Déposer la vidéo' })).toBeDefined();
  });
});
