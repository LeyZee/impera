// @vitest-environment jsdom
import { CreatorIdSchema, CustomOrderViewSchema, type CustomOrderView } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CustomOrdersSection } from './CustomOrdersSection';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children }: { to: string; children?: ReactNode }) => <a href={to}>{children}</a>,
}));

/* An invented creator, fan and neutral prices (ADR 0010). */
const CREATOR = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c1');
const ORDER: CustomOrderView = CustomOrderViewSchema.parse({
  id: '0192f3a0-0000-7000-8000-0000000000a1',
  fanId: '0192f3a0-0000-7000-8000-0000000000b1',
  fanName: 'Basile',
  conversationId: null,
  state: 'awaiting_creator',
  format: 'video',
  supplements: [],
  minutes: 3,
  details: { what: 'test' },
  card: {
    format: 'video',
    supplements: [],
    minutes: 3,
    details: { what: 'test' },
    quote: { kind: 'price', totalMinor: 5000, lines: [] },
    to: 'creator',
    missing: [],
  },
  priceMinor: null,
  depositMinor: null,
  createdAt: '2026-11-21T10:00:00.000Z',
  updatedAt: '2026-11-21T10:00:00.000Z',
  decidedAt: null,
});

/** A fake API keeping her orders and the POSTs it is sent. */
function serve(): { url: string; body: unknown }[] {
  const posts: { url: string; body: unknown }[] = [];
  let current = ORDER;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
      if (url.includes('/custom-prices')) return Promise.resolve(new Response('{}', { status: 403 }));
      if (init?.method === 'POST') {
        const body: unknown = JSON.parse(typeof init.body === 'string' ? init.body : 'null');
        posts.push({ url, body });
        current = { ...current, state: 'creator_yes', priceMinor: 5000, depositMinor: 2500 };
        return json(current);
      }
      return json({ orders: [current] });
    }),
  );
  return posts;
}

function renderSection(canAnswer: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CustomOrdersSection
        creatorId={CREATOR}
        creatorName="Nora"
        timezone="Europe/Paris"
        canAnswer={canAnswer}
      />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Créatrices › Sur mesure › Commandes en cours', () => {
  it('the owner accepts at the price her grid proposes, then sees the deposit', async () => {
    const posts = serve();
    renderSection(true);
    const card = await screen.findByRole('article', { name: 'Basile' });
    expect(within(card).getByText('Attend sa réponse')).toBeTruthy();
    expect(screen.getByRole('heading', { name: '1 demande attend la réponse de Nora' })).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Elle accepte à 50 €' }));
    await waitFor(() => {
      expect(posts).toEqual([
        {
          url: `/v1/creators/${CREATOR}/custom-orders/${ORDER.id}/decision`,
          body: { decision: 'yes', priceMinor: 5000 },
        },
      ]);
    });
    expect(await screen.findByText('50 € · acompte 25 €')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Acompte reçu' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Rien n’attend, 1 commande avance' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Étapes de la commande : 2 sur 4' })).toBeDefined();
  });

  it('puts what is ready to send first, says it, and lights that one gesture alone', async () => {
    const drop = { id: '0192f3a0-0000-7000-8000-0000000000d1', at: '2026-11-22T10:00:00.000Z', ready: true };
    const paid = { ...ORDER, state: 'deposit_paid', priceMinor: 5000, depositMinor: 2500, drop };
    const orders = [
      ORDER,
      { ...paid, id: '0192f3a0-0000-7000-8000-0000000000a2', fanName: 'Côme' },
      {
        ...paid,
        id: '0192f3a0-0000-7000-8000-0000000000a3',
        fanName: 'Denis',
        updatedAt: '2026-11-20T10:00:00.000Z',
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.includes('/custom-prices')
            ? new Response('{}', { status: 403 })
            : new Response(JSON.stringify({ orders }), { status: 200 }),
        ),
      ),
    );
    renderSection(true);
    expect(await screen.findByRole('heading', { name: '2 commandes à envoyer aux fans' })).toBeTruthy();
    const cards = screen.getAllByRole('article');
    expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual([
      'Côme',
      'Denis',
      'Basile',
    ]);
    const lit = screen.getAllByRole('button').filter((button) => button.classList.contains('nv-btn--neon'));
    expect(lit.map((button) => button.textContent)).toEqual(['Marquer envoyée']);
    expect(cards[0]?.contains(lit[0] ?? null)).toBe(true);
  });

  it('the owner notes the hour agreed for a paid cam, and reads why it is not kept', async () => {
    vi.useFakeTimers({ now: new Date('2030-03-04T12:00:00Z'), toFake: ['Date'] });
    const cam: CustomOrderView = {
      ...ORDER,
      state: 'deposit_paid',
      format: 'video_call_talk',
      minutes: 30,
      priceMinor: 5000,
      depositMinor: 5000,
    };
    const posts: { url: string; body: unknown }[] = [];
    let current = cam;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const json = (body: unknown, status = 200) =>
          Promise.resolve(new Response(JSON.stringify(body), { status }));
        if (url.includes('/custom-prices')) return json({}, 403);
        if (init?.method !== 'POST') return json({ orders: [current] });
        posts.push({ url, body: JSON.parse(typeof init.body === 'string' ? init.body : 'null') });
        if (posts.length === 1)
          return json(
            { error: { code: 'custom_order_cam_time_conflict', message: 'x', details: { why: 'taken' } } },
            409,
          );
        if (posts.length === 3) return json({}, 503);
        current = {
          ...cam,
          cam: { startsAt: '2030-03-05T21:15:00.000Z', endsAt: '2030-03-05T21:45:00.000Z' },
        };
        return json(current);
      }),
    );
    renderSection(true);
    const card = await screen.findByRole('article', { name: 'Basile' });
    expect(screen.getByRole('heading', { name: '1 cam payée attend son heure' })).toBeTruthy();
    expect(within(card).getByText('Payée, pas encore d’heure convenue')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Noter l’heure convenue' }));
    const form = within(card).getByRole('form', { name: 'Heure convenue avec Basile' });
    // Nothing to keep before a day is typed.
    expect(within(form).getByRole<HTMLButtonElement>('button', { name: 'Noter l’heure' }).disabled).toBe(
      true,
    );
    fireEvent.change(within(form).getByLabelText('Jour'), { target: { value: '05/03/2030' } });
    // No hour nobody chose: the field starts empty.
    expect(within(form).getByLabelText<HTMLInputElement>('Heure').value).toBe('');
    fireEvent.change(within(form).getByLabelText('Heure'), { target: { value: '21h' } });
    fireEvent.click(within(form).getByRole('button', { name: /^Noter demain à 21\sh$/u }));
    expect((await within(form).findByRole('alert')).textContent).toBe(
      'Une autre de ses cams est déjà à cette heure.',
    );
    // The same hour again would be refused again.
    const keep = (): HTMLButtonElement => within(form).getByRole('button', { name: /^Noter demain/u });
    expect(keep().disabled).toBe(true);
    fireEvent.change(within(form).getByLabelText('Heure'), { target: { value: '22h15' } });
    expect(keep().disabled).toBe(false);
    expect(within(form).queryByRole('alert')).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: /^Noter demain à 22\sh\s15$/u }));
    expect(await screen.findByText(/^Demain · 22\sh\s15 – 22\sh\s45$/u)).toBeTruthy();
    const url = `/v1/creators/${CREATOR}/custom-orders/${ORDER.id}/cam-time`;
    // In her time (Paris), sent as an instant.
    expect(posts).toEqual([
      { url, body: { startsAt: '2030-03-05T20:00:00.000Z' } },
      { url, body: { startsAt: '2030-03-05T21:15:00.000Z' } },
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Changer l’heure' }));
    const again = screen.getByRole('form', { name: 'Heure convenue avec Basile' });
    expect(within(again).getByRole<HTMLButtonElement>('button', { name: 'Changer l’heure' }).disabled).toBe(
      true,
    );
    fireEvent.change(within(again).getByLabelText('Heure'), { target: { value: '23h' } });
    fireEvent.click(within(again).getByRole('button', { name: /^Changer pour demain à 23\sh$/u }));
    // A server that does not answer refused nothing: the same hour can be sent again.
    expect((await within(again).findByRole('alert')).textContent).toContain('Le serveur ne répond pas');
    expect(within(again).getByRole<HTMLButtonElement>('button', { name: /^Changer pour/u }).disabled).toBe(
      false,
    );
  });

  it('says a paid cam is paused and what the owner can do, never that it waits for its hour', async () => {
    const paused: CustomOrderView = {
      ...ORDER,
      state: 'deposit_paid',
      format: 'video_call_talk',
      minutes: 30,
      priceMinor: 5000,
      depositMinor: 5000,
      paused: true,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.includes('/custom-prices')
            ? new Response('{}', { status: 403 })
            : new Response(JSON.stringify({ orders: [paused] }), { status: 200 }),
        ),
      ),
    );
    renderSection(true);
    const card = await screen.findByRole('article', { name: 'Basile' });
    expect(screen.getByRole('heading', { name: '1 cam payée est en pause' })).toBeTruthy();
    expect(within(card).getByText('Payée, en pause : plus personne ne lui écrit')).toBeTruthy();
    expect(
      within(card).getByText(/^À toi de décider : rembourse-le dans Reveal puis annule ici/u),
    ).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Noter l’heure convenue' })).toBeNull();
    expect(within(card).getByRole('button', { name: 'Annuler' })).toBeTruthy();
  });

  it('a manager reads the same card without a button', async () => {
    serve();
    renderSection(false);
    const card = await screen.findByRole('article', { name: 'Basile' });
    expect(within(card).queryAllByRole('button')).toEqual([]);
  });
});
