// @vitest-environment jsdom
import { ContentDropIdSchema, type DropCategory } from '@impera/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { Deck } from './Deck';
import type { Card } from './cards';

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
