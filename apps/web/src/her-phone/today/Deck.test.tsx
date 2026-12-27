// @vitest-environment jsdom
import {
  ContentDropIdSchema,
  CustomOrderIdSchema,
  type CreatorCustomOrder,
  type DropCategory,
} from '@impera/contracts';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { closeDrop, useDropAsk } from '../store';

import { Deck } from './Deck';
import { cardsOf, type Card } from './cards';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

const again = (key: string, category: DropCategory): Card => ({
  kind: 'redo',
  key,
  redone: {
    dropId: ContentDropIdSchema.parse(key),
    category,
    redo: { sentence: 'Plus de lumière', at: '2026-11-05T10:00:00.000Z' },
  },
});

const deck = (cards: readonly Card[]) => (
  <Deck
    cards={cards}
    today="2026-11-05"
    now={new Date('2026-11-05T12:00:00Z')}
    onTick={vi.fn()}
    onEssential={vi.fn()}
    onDecide={vi.fn()}
    onOpenDecisions={vi.fn()}
  />
);

afterEach(cleanup);

it('opens on its first card when an earlier one arrives after the others, until she pushes it herself', () => {
  const late = [
    again('00000000-0000-4000-8000-000000000002', 'reveal_story'),
    again('00000000-0000-4000-8000-000000000003', 'instagram_reel'),
  ];
  const { rerender } = render(deck(late));
  const list = screen.getByRole('list');
  // What a browser does when a card slips in before the one it had snapped on.
  list.scrollLeft = 300;
  rerender(deck([again('00000000-0000-4000-8000-000000000001', 'feed_shoot'), ...late]));
  expect(list.scrollLeft).toBe(0);

  fireEvent.pointerDown(list);
  list.scrollLeft = 300;
  rerender(deck(late));
  expect(list.scrollLeft).toBe(300);
});

describe('her fans’ orders, one card each', () => {
  const NOW = new Date('2026-11-05T12:00:00Z');
  const order = (id: number, patch: Partial<CreatorCustomOrder>): CreatorCustomOrder => ({
    id: CustomOrderIdSchema.parse(`0192f3a0-0000-7000-8000-${String(id).padStart(12, '0')}`),
    fanName: 'Tom',
    step: 'decide',
    state: 'awaiting_creator',
    format: 'video',
    minutes: 3,
    details: {},
    suggestedMinor: null,
    priceMinor: null,
    depositMinor: null,
    fanSpentMinor: 0,
    answerBy: null,
    cam: null,
    deliverBy: null,
    lateTold: false,
    drop: null,
    redo: null,
    ticket: null,
    shareBps: null,
    payBy: null,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...patch,
  });
  const PAID = { step: 'todo', state: 'deposit_paid' } as const;
  const cardsFor = (orders: readonly CreatorCustomOrder[]): Card[] =>
    cardsOf({ lines: [], requests: [], decisions: [], orders, redone: [], essential: undefined, now: NOW });

  it('says the gesture each one waits for: late, then an answer, then what is paid or over', () => {
    const cards = cardsFor([
      order(1, { ...PAID, fanName: 'Léo' }),
      order(2, {
        ...PAID,
        fanName: 'Max',
        format: 'call',
        cam: { startsAt: '2026-11-05T10:00:00.000Z', endsAt: '2026-11-05T10:20:00.000Z' },
      }),
      order(3, {}),
      order(4, { ...PAID, fanName: 'Sam', deliverBy: '2026-11-04T10:00:00.000Z' }),
    ]);
    render(deck(cards));
    expect(screen.getAllByRole('heading', { level: 3 }).map((title) => title.textContent)).toEqual([
      'La commande de Sam',
      'Tom te demande',
      'La commande de Léo',
      'Ta cam avec Max a eu lieu ?',
    ]);
    expect(screen.getByText('En retard')).toBeTruthy();
    expect(screen.getByText('Payé, à faire')).toBeTruthy();
    expect(screen.getByText('La cam est passée')).toBeTruthy();
  });

  it('puts a cam of tonight he pays now first, and keeps quiet on what she asked back', () => {
    const ticket = {
      content: {
        kind: 'cam',
        minutes: 60,
        startsAt: '2026-11-05T20:30:00.000Z',
        tone: 'talk',
        story: 'Une histoire inventée',
        outfit: null,
        main: null,
      },
      said: [],
      hits: [],
      urgent: true,
      quoteMinor: null,
      infos: [],
      herStartsAt: null,
    } satisfies CreatorCustomOrder['ticket'];
    const cards = cardsFor([
      order(1, {}),
      order(2, { fanName: 'Max', ticket }),
      order(3, { fanName: 'Léo', ticket: { ...ticket, infos: [{ question: 'Laquelle ?', answer: null }] } }),
    ]);
    render(deck(cards));
    expect(screen.getAllByRole('heading', { level: 3 }).map((title) => title.textContent)).toEqual([
      'Max te demande',
      'Tom te demande',
    ]);
    expect(screen.getByText('Urgent')).toBeTruthy();
    expect(screen.getByText(/^Une cam de 1.h, ce soir à/u)).toBeTruthy();
  });

  it('opens the drop of a paid order from its card, and says what the agency wants done again', () => {
    const paid = order(1, { ...PAID, redo: 'Plus de lumière, même tenue' });
    render(deck(cardsFor([paid])));
    expect(screen.getByText('À refaire')).toBeTruthy();
    expect(screen.getByText('Plus de lumière, même tenue')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voir la commande de Tom' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Déposer la vidéo' }));
    const { result } = renderHook(useDropAsk);
    expect(result.current).toEqual({ kind: 'order', order: paid.id });
    closeDrop();
  });

  it('keeps quiet on what waits for the fan, for the agency or for its hour', () => {
    expect(
      cardsFor([
        order(1, { step: 'payment', state: 'creator_yes' }),
        order(2, { ...PAID, format: 'call' }),
        order(3, {
          ...PAID,
          format: 'call',
          cam: { startsAt: '2026-11-05T20:00:00.000Z', endsAt: '2026-11-05T20:20:00.000Z' },
        }),
        order(4, { step: 'done', state: 'delivered' }),
        order(5, {
          ...PAID,
          drop: {
            id: ContentDropIdSchema.parse('00000000-0000-4000-8000-000000000009'),
            ready: false,
            at: NOW.toISOString(),
          },
        }),
      ]),
    ).toEqual([]);
  });
});
