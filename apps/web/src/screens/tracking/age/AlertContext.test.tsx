// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { AlertContext } from './AlertContext';

// Invented messages and ids (CLAUDE.md rule 8 bis).
const message = (id: string, direction: string, text: string, platformCreatedAt: string): unknown => ({
  id,
  direction,
  author: direction === 'inbound' ? 'fan' : 'human',
  text,
  media: [],
  priceMinor: null,
  currency: null,
  isPaid: false,
  draftId: null,
  platformCreatedAt,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('closes the excerpt before the whole conversation, which says the same messages again', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const at = '2026-12-10T17:00:00.000Z';
  const items = [
    message('0199f2a0-0000-7000-8000-0000000000a2', 'inbound', 'Message du fan', at),
    message('0199f2a0-0000-7000-8000-0000000000a1', 'outbound', 'Bonjour', '2026-12-10T16:58:00.000Z'),
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify({ items }), { status: 200 }))),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AlertContext creatorId="creator" conversationId="conversation" at={at} strong />
    </QueryClientProvider>,
  );

  const end = await screen.findByText('Toute la conversation');
  const excerpt = screen.getByRole('region', { name: 'Le message qui a alerté, avec son contexte' });
  expect(excerpt.lastElementChild).toBe(end);
  expect(screen.getByText('Message du fan').closest('li')?.className).toContain('is-hit');
});
