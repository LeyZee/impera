// @vitest-environment jsdom
import { CustomOrderIdSchema, type CreatorCustomOrder, type CustomOrderId } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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

const base = {
  details: {},
  suggestedMinor: null,
  priceMinor: null,
  depositMinor: null,
  fanSpentMinor: 0,
  answerBy: null,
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

function serve(): unknown[] {
  const posts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(body), { status }));
      if (init?.method === 'POST') {
        const body: unknown = JSON.parse(typeof init.body === 'string' ? init.body : 'null');
        posts.push({ url, body });
        return json({
          ...ORDERS[0],
          step: 'payment',
          state: 'creator_yes',
          priceMinor: 8000,
          answerBy: null,
        });
      }
      if (url === '/v1/creator-space/custom-orders') return json({ orders: ORDERS });
      return json(null, 404);
    }),
  );
  return posts;
}

function show(selected: CustomOrderId | null, onSelect = vi.fn()): void {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HerOrdersPage selected={selected} onSelect={onSelect} now={() => NOW} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Agenda › Commandes de fans (maquette « Commandes de fans »)', () => {
  it('opens on what waits on her first, its answer with it, and groups the others', async () => {
    const posts = serve();
    const onSelect = vi.fn();
    show(null, onSelect);
    expect(await screen.findByText(/^1 réponse à donner, la première avant/u)).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Nathan veut une cam avec toi' })).toBeDefined();
    // It is said once: the group it comes from holds nothing else.
    expect(screen.queryByRole('region', { name: 'À décider' })).toBeNull();
    fireEvent.click(within(screen.getByRole('region', { name: 'À faire' })).getByRole('button'));
    expect(onSelect).toHaveBeenCalledWith(PAID);
    fireEvent.click(screen.getByRole('button', { name: 'Oui, à 75 €' }));
    await waitFor(() => {
      expect(posts).toHaveLength(1);
    });
  });

  it('leads back to Semaine from its eyebrow', () => {
    serve();
    show(null);
    expect(screen.getByRole('link', { name: 'Semaine' }).getAttribute('href')).toBe('/agenda');
  });

  it('says in one sentence that nothing was asked yet', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ orders: [] })))),
    );
    show(null);
    expect(await screen.findByText('Quand un fan te demande quelque chose, ça arrive ici.')).toBeDefined();
    expect(screen.queryByText(/Aucune réponse/u)).toBeNull();
  });

  it('opens a request with what he wants and what he spent, and sends her yes at her price', async () => {
    const posts = serve();
    show(ASK);
    expect(await screen.findByRole('heading', { name: 'Nathan veut une cam avec toi' })).toBeDefined();
    expect(screen.getByText(/210 € dépensés/u)).toBeDefined();
    expect(screen.getByText('Parler de sa journée')).toBeDefined();
    const price = screen.getByLabelText('Ton prix');
    expect(price).toHaveProperty('value', '75');
    fireEvent.change(price, { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: 'Oui, à 80 €' }));
    await waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    expect(posts[0]).toEqual({
      url: `/v1/creator-space/custom-orders/${ASK}/decision`,
      body: { decision: 'yes', priceMinor: 8000 },
    });
  });

  it('asks how her paid cam went only once it has started, and says it', async () => {
    const posts = serve();
    show(PAID);
    // 20:15 is still ahead at 18:00: nothing to say yet.
    expect(await screen.findByRole('heading', { name: /Hugo/u })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'C’est fait' })).toBeNull();
    cleanup();
    vi.unstubAllGlobals();
    const later = serve();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <HerOrdersPage selected={PAID} onSelect={vi.fn()} now={() => new Date('2030-03-04T20:30:00.000Z')} />
      </QueryClientProvider>,
    );
    // Heavy: asked twice in the card, and « Annuler » sends nothing.
    // Over at 20:25: « C'est fait » is offered.
    expect(await screen.findByRole('button', { name: 'C’est fait' })).toBeDefined();
    fireEvent.click(await screen.findByRole('button', { name: 'Il n’est pas venu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(later).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Il n’est pas venu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Oui, il n’est pas venu' }));
    await waitFor(() => {
      expect(later).toHaveLength(1);
    });
    expect((await screen.findByRole('status')).textContent).toBe(
      'Noté : l’agence lui propose un autre créneau.',
    );
    expect(later[0]).toEqual({
      url: `/v1/creator-space/custom-orders/${PAID}/cam-outcome`,
      body: { outcome: 'no_show' },
    });
    expect(posts).toHaveLength(0);
  });

  it('counts down her video to make, opens her drop, and tells the agency once she cannot make it', async () => {
    const VIDEO = CustomOrderIdSchema.parse('0192f3a0-0000-7000-8000-000000000003');
    let told = false;
    const posts: string[] = [];
    const video = (): CreatorCustomOrder => ({
      ...base,
      id: VIDEO,
      fanName: 'Léo',
      step: 'todo',
      state: 'deposit_paid',
      format: 'video',
      minutes: 3,
      details: { what: 'Un message pour son anniversaire' },
      priceMinor: 5000,
      depositMinor: 2500,
      deliverBy: '2030-03-06T18:00:00.000Z',
      lateTold: told,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(url);
          told = true;
          return Promise.resolve(new Response(JSON.stringify(video())));
        }
        return Promise.resolve(new Response(JSON.stringify({ orders: [video()] })));
      }),
    );
    const onDeposit = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <HerOrdersPage selected={VIDEO} onSelect={vi.fn()} onDeposit={onDeposit} now={() => NOW} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { name: /Léo/u })).toBeDefined();
    expect(screen.getAllByText(/· encore 2 jours$/u).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Déposer la vidéo' }));
    expect(onDeposit).toHaveBeenCalledTimes(1);
    // Asked twice; « Annuler » sends nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Je n’y arriverai pas à temps' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(posts).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Je n’y arriverai pas à temps' }));
    fireEvent.click(screen.getByRole('button', { name: 'Oui, préviens l’agence' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      'L’agence est prévenue : elle voit avec toi et avec le fan.',
    );
    expect(posts).toEqual([`/v1/creator-space/custom-orders/${VIDEO}/late`]);
    expect(screen.queryByRole('button', { name: 'Je n’y arriverai pas à temps' })).toBeNull();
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
    // In amber on the row, and as the title of the word itself.
    expect(screen.getAllByText('À refaire').map((one) => one.className)).toEqual([
      'ho-warn',
      'nv-note__title',
    ]);
    // It leads the page, right under the title, and is said once there: the row alone keeps its line.
    expect(why.closest('.nv-note')?.previousElementSibling?.tagName).toBe('HEADER');
    expect(screen.getAllByText(/l’agence t’a laissé un mot/u)).toHaveLength(1);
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
